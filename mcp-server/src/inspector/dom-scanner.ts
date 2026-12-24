import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type {
  CoverProps,
  EpisodeConfig,
  Storyboard,
  TimelineData,
} from "@bentoreel/engine";
import * as esbuild from "esbuild";
import { chromium, type Browser, type Page } from "playwright";
import { createSharedDepsPlugin } from "../http/bundler.js";
import { LoopbackBundleServer } from "../http/server.js";
import { resolveBrowserExecutable } from "../renderer/browser-finder.js";
import type {
  CapturedFrameTile,
  CoverSafeAreaViolation,
  DomViolation,
  SampledFrameSpec,
} from "./types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MCP_SERVER_ROOT = path.resolve(__dirname, "../..");

let cachedInspectRuntimeJs: string | null = null;

async function getInspectRuntimeJs(): Promise<string> {
  if (cachedInspectRuntimeJs) {
    return cachedInspectRuntimeJs;
  }

  const runtimeSource = `
import * as ReactMod from "react";
import * as JsxRuntime from "react/jsx-runtime";
import * as JsxDevRuntime from "react/jsx-dev-runtime";
import * as ReactDom from "react-dom";
import * as ReactDomClient from "react-dom/client";
import * as Remotion from "remotion";
import * as RemotionMedia from "@remotion/media";
import * as RemotionPlayer from "@remotion/player";
import * as RemotionTransitions from "@remotion/transitions";
import * as RemotionTransitionsFade from "@remotion/transitions/fade";
import * as RemotionTransitionsSlide from "@remotion/transitions/slide";
import * as RemotionTransitionsWipe from "@remotion/transitions/wipe";
import * as RemotionPaths from "@remotion/paths";
import * as RemotionShapes from "@remotion/shapes";
import * as RemotionFonts from "@remotion/fonts";
import * as RemotionMotionBlur from "@remotion/motion-blur";
import * as BentoEngine from "@bentoreel/engine";

const React = (ReactMod as any).default ?? ReactMod;
const { createRoot } = (ReactDomClient as any).default ?? ReactDomClient;
const { Thumbnail } = RemotionPlayer as any;
const {
  AssetProvider,
  TimelineProvider,
  EpisodePlayerComposition,
  BilibiliCover16x9,
  BilibiliCover4x3,
  loadEditorialFonts,
} = BentoEngine as any;

const deps = {
  "react": ReactMod,
  "react/jsx-runtime": JsxRuntime,
  "react/jsx-dev-runtime": {
    ...(JsxDevRuntime as any),
    jsxDEV: (JsxDevRuntime as any).jsxDEV ?? (JsxRuntime as any).jsx,
    Fragment: (JsxRuntime as any).Fragment,
  },
  "react-dom": ReactDom,
  "react-dom/client": ReactDomClient,
  "remotion": Remotion,
  "@remotion/media": RemotionMedia,
  "@remotion/transitions": RemotionTransitions,
  "@remotion/transitions/fade": RemotionTransitionsFade,
  "@remotion/transitions/slide": RemotionTransitionsSlide,
  "@remotion/transitions/wipe": RemotionTransitionsWipe,
  "@remotion/paths": RemotionPaths,
  "@remotion/shapes": RemotionShapes,
  "@remotion/fonts": RemotionFonts,
  "@remotion/motion-blur": RemotionMotionBlur,
  "@bentoreel/engine": BentoEngine,
};
(globalThis as any).__BENTOREEL_DEPS__ = deps;

let rootInstance: any = null;
let loadedEpisode: {
  scenes: Record<string, any>;
  storyboard: any;
  timeline: any;
  episodeConfig?: any;
  coverConfig?: any;
  cover16x9Comp?: any;
  cover4x3Comp?: any;
  assetBaseUrl: string;
} | null = null;

function ensureRoot() {
  const container = document.getElementById("root");
  if (!container) {
    throw new Error("Missing #root container");
  }
  if (!rootInstance) {
    rootInstance = createRoot(container);
  }
  return rootInstance;
}

const errorFallback = ({ error }: { error: Error }) =>
  React.createElement(
    "div",
    {
      "data-bentoreel-render-error": error?.message || String(error),
      style: {
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#111827",
        color: "#FCA5A5",
        fontSize: 28,
        padding: 40,
      },
    },
    error?.message || String(error),
  );

const CompositionStageWrapper: React.FC<{ children: React.ReactNode; width: number; height: number }> = ({
  children,
  width,
  height,
}) =>
  React.createElement(
    "div",
    {
      id: "bentoreel-stage-root",
      style: {
        position: "relative",
        width,
        height,
        overflow: "hidden",
      },
    },
    children,
  );

async function loadEpisode(payload: {
  bundleUrl: string;
  coversBundleUrl?: string | null;
  assetBaseUrl: string;
  storyboard: any;
  timeline: any;
  episodeConfig?: any;
  coverConfig?: any;
}) {
  const mod = await import(/* @vite-ignore */ payload.bundleUrl);
  const scenes = mod.scenes || mod.default || {};

  let cover16x9Comp = BilibiliCover16x9;
  let cover4x3Comp = BilibiliCover4x3;
  if (payload.coversBundleUrl) {
    const covMod = await import(/* @vite-ignore */ payload.coversBundleUrl);
    cover16x9Comp =
      covMod.BilibiliCover16x9 || covMod.Cover16x9 || cover16x9Comp;
    cover4x3Comp =
      covMod.BilibiliCover4x3 || covMod.Cover4x3 || cover4x3Comp;
  }

  if (typeof loadEditorialFonts === "function") {
    try {
      await loadEditorialFonts({
        fontUrls: payload.episodeConfig?.fonts,
      });
    } catch {
      // ignore optional font loading errors
    }
  }

  loadedEpisode = {
    scenes,
    storyboard: payload.storyboard,
    timeline: payload.timeline,
    episodeConfig: payload.episodeConfig,
    coverConfig: payload.coverConfig,
    cover16x9Comp,
    cover4x3Comp,
    assetBaseUrl: payload.assetBaseUrl,
  };
}

function renderVideoFrame(frame: number) {
  if (!loadedEpisode) {
    throw new Error("Episode not loaded in inspect harness");
  }
  const ep = loadedEpisode;
  const fps = ep.storyboard?.fps || ep.timeline?.fps || 60;
  const durationInFrames = Math.max(1, ep.timeline?.totalFrames || 1);

  const VideoWrapper = () =>
    React.createElement(
      CompositionStageWrapper,
      { width: 1920, height: 1080 },
      React.createElement(EpisodePlayerComposition, {
        storyboard: ep.storyboard,
        timeline: ep.timeline,
        scenes: ep.scenes,
        episodeConfig: ep.episodeConfig,
        assetBaseUrl: ep.assetBaseUrl,
      }),
    );

  // Also mount Remotion Internals providers cleanly via Thumbnail (which mounts CompositionManager + TimelineContext)
  const root = ensureRoot();
  root.render(
    React.createElement(Thumbnail, {
      component: VideoWrapper,
      compositionWidth: 1920,
      compositionHeight: 1080,
      durationInFrames,
      fps,
      frameToDisplay: frame,
      noSuspense: true,
      overflowVisible: false,
      errorFallback,
      style: { width: 1920, height: 1080 },
    }),
  );
}

function renderCover(variant: "16x9" | "4x3") {
  if (!loadedEpisode) {
    throw new Error("Episode not loaded in inspect harness");
  }
  const ep = loadedEpisode;
  const width = variant === "16x9" ? 2560 : 1920;
  const height = 1440;
  const CoverComp = variant === "16x9" ? ep.cover16x9Comp : ep.cover4x3Comp;
  const props = {
    ...(ep.coverConfig || {}),
    showSafeAreaOverlay: false,
  };

  const CoverWrapper = () =>
    React.createElement(
      AssetProvider,
      { assetBaseUrl: ep.assetBaseUrl },
      React.createElement(
        TimelineProvider,
        { timeline: ep.timeline },
        React.createElement(
          CompositionStageWrapper,
          { width, height },
          React.createElement(CoverComp, props),
        ),
      ),
    );

  const root = ensureRoot();
  root.render(
    React.createElement(Thumbnail, {
      component: CoverWrapper,
      compositionWidth: width,
      compositionHeight: height,
      durationInFrames: 1,
      fps: 60,
      frameToDisplay: 0,
      noSuspense: true,
      overflowVisible: false,
      errorFallback,
      style: { width, height },
    }),
  );
}

(globalThis as any).__BENTOREEL_INSPECT__ = {
  loadEpisode,
  renderVideoFrame,
  renderCover,
};
`;

  const res = await esbuild.build({
    stdin: {
      contents: runtimeSource,
      resolveDir: MCP_SERVER_ROOT,
      sourcefile: "bentoreel-inspect-runtime.tsx",
      loader: "tsx",
    },
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
    target: ["es2022"],
    jsx: "automatic",
    jsxImportSource: "react",
    define: {
      "process.env.NODE_ENV": '"production"',
    },
    logLevel: "silent",
  });

  const out = res.outputFiles?.[0];
  if (!out) {
    throw new Error("Failed to bundle inspect runtime script");
  }
  cachedInspectRuntimeJs = out.text;
  return cachedInspectRuntimeJs;
}

const INSPECT_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>BentoReel Inspector</title>
  <style>
    * { box-sizing: border-box; }
    html, body, #root {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #0B0F17;
    }
  </style>
</head>
<body>
  <div id="root"></div>
  <script type="module" src="/inspect-runtime.mjs"></script>
</body>
</html>`;

async function fileExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function compileOptionalCoversBundle(
  episodeDir: string,
): Promise<string | null> {
  const candidates = [
    path.join(episodeDir, "covers", "index.ts"),
    path.join(episodeDir, "covers", "index.tsx"),
  ];
  let entryPath: string | null = null;
  for (const c of candidates) {
    if (await fileExists(c)) {
      entryPath = c;
      break;
    }
  }
  if (!entryPath) return null;

  const res = await esbuild.build({
    entryPoints: [entryPath],
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
    target: ["es2022"],
    jsx: "automatic",
    jsxImportSource: "react",
    plugins: [createSharedDepsPlugin()],
    logLevel: "silent",
  });
  return res.outputFiles?.[0]?.text ?? null;
}

function formatMmSs(frame: number, fps: number): string {
  const sec = Math.max(0, Math.floor(frame / Math.max(1, fps)));
  return `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
}

export function buildSampledFramePlan(
  timeline: TimelineData,
  extraFrames?: number[],
): SampledFrameSpec[] {
  const totalFrames = Math.max(1, timeline.totalFrames);
  const fps = Math.max(1, timeline.fps || 60);
  const byFrame = new Map<number, SampledFrameSpec>();

  const add = (
    rawFrame: number,
    chapterId: string | undefined,
    label: string,
    reason: string,
  ) => {
    const frame = Math.max(0, Math.min(totalFrames - 1, Math.round(rawFrame)));
    const existing = byFrame.get(frame);
    if (existing) {
      if (!existing.reason.includes(reason)) {
        existing.reason = `${existing.reason}, ${reason}`;
      }
      return;
    }
    byFrame.set(frame, {
      frame,
      chapterId,
      label,
      mmss: formatMmSs(frame, fps),
      reason,
    });
  };

  for (const ch of timeline.chapters) {
    const start = Math.max(0, Math.min(totalFrames - 1, ch.startFrame));
    const end = Math.max(start, Math.min(totalFrames - 1, ch.endFrame - 1));
    const entry = Math.min(end, start + 15);
    const mid = Math.round((start + end) / 2);
    const exit = Math.max(start, end - 15);

    add(entry, ch.id, `${ch.id} · entry`, "chapter-entry");
    add(mid, ch.id, `${ch.id} · mid`, "chapter-mid");
    add(exit, ch.id, `${ch.id} · exit`, "chapter-exit");
  }

  for (const anchor of Object.values(timeline.anchors ?? {})) {
    add(
      anchor.startFrame,
      anchor.chapterId,
      `${anchor.chapterId} · ${anchor.word}`,
      `anchor:${anchor.key}`,
    );
  }

  for (const f of extraFrames ?? []) {
    if (Number.isFinite(f)) {
      add(f, undefined, `extra · f${Math.round(f)}`, "extra");
    }
  }

  if (byFrame.size === 0) {
    add(0, undefined, "f0", "fallback");
  }

  return Array.from(byFrame.values()).sort((a, b) => a.frame - b.frame);
}

interface RawDomAuditResult {
  domViolations: Array<{
    type: DomViolation["type"];
    selector: string;
    message: string;
    bounds?: DomViolation["bounds"];
    details?: Record<string, unknown>;
  }>;
  coverSafeAreaViolations: Array<{
    selector: string;
    message: string;
    elementBounds: { left: number; top: number; right: number; bottom: number };
    safeAreaBounds: { left: number; top: number; right: number; bottom: number };
  }>;
}

async function waitForFrameSettle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;

    const deadline = performance.now() + 4500;
    const waitFrame = () =>
      new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    while (performance.now() < deadline) {
      const pendingHandles = Array.isArray(
        (window as any).remotion_delayRenderHandles,
      )
        ? (window as any).remotion_delayRenderHandles.length
        : 0;
      const imgs = Array.from(document.querySelectorAll("img"));
      const pendingImgs = imgs.some((img) => !img.complete);
      if (pendingHandles === 0 && !pendingImgs) {
        break;
      }
      await new Promise((r) => setTimeout(r, 40));
    }

    await waitFrame();
    await waitFrame();
  });
}

async function auditCurrentDom(
  page: Page,
  width: number,
  height: number,
  isCover: boolean,
): Promise<RawDomAuditResult> {
  return page.evaluate(
    ({
      W,
      H,
      checkCoverSafeArea,
    }: {
      W: number;
      H: number;
      checkCoverSafeArea: boolean;
    }) => {
      const domViolations: Array<{
        type:
          | "text-truncation"
          | "viewport-overflow"
          | "camera-rig-overflow"
          | "sibling-overlap"
          | "broken-image"
          | "render-error";
        selector: string;
        message: string;
        bounds?: {
          left: number;
          top: number;
          right: number;
          bottom: number;
          width: number;
          height: number;
        };
        details?: Record<string, unknown>;
      }> = [];

      const coverSafeAreaViolations: Array<{
        selector: string;
        message: string;
        elementBounds: {
          left: number;
          top: number;
          right: number;
          bottom: number;
        };
        safeAreaBounds: {
          left: number;
          top: number;
          right: number;
          bottom: number;
        };
      }> = [];

      const describeEl = (el: Element): string => {
        const tag = el.tagName.toLowerCase();
        const hud = el.getAttribute("data-bentoreel-hud");
        if (hud) return `${tag}[data-bentoreel-hud="${hud}"]`;
        const layer = el.getAttribute("data-bentoreel-layer");
        if (layer) return `${tag}[data-bentoreel-layer="${layer}"]`;
        const id = el.id ? `#${el.id}` : "";
        const cls =
          typeof (el as HTMLElement).className === "string" &&
          (el as HTMLElement).className.trim()
            ? "." +
              (el as HTMLElement).className
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .join(".")
            : "";
        return `${tag}${id}${cls}`;
      };

      const shortText = (el: Element): string => {
        const txt = ((el as HTMLElement).innerText || "").trim().replace(/\s+/g, " ");
        return txt.length > 36 ? `${txt.slice(0, 33)}...` : txt;
      };

      const isVisible = (el: Element): boolean => {
        const cs = getComputedStyle(el);
        if (
          cs.display === "none" ||
          cs.visibility === "hidden" ||
          Number.parseFloat(cs.opacity || "1") <= 0.01
        ) {
          return false;
        }
        const r = el.getBoundingClientRect();
        return r.width > 0.5 && r.height > 0.5;
      };

      const isExcludedSubtree = (el: Element): boolean => {
        return Boolean(
          el.closest(
            '[data-bentoreel-layer="background"], [data-bentoreel-layer="overlay"], [data-safe-area]',
          ),
        );
      };

      const isSvgInner = (el: Element): boolean => {
        return el.tagName.toLowerCase() !== "svg" && Boolean(el.closest("svg"));
      };

      const stageRoot =
        document.getElementById("bentoreel-stage-root") || document.body;

      // 0. Render error boundary
      const renderErr = stageRoot.querySelector(
        "[data-bentoreel-render-error]",
      );
      if (renderErr) {
        const msg =
          renderErr.getAttribute("data-bentoreel-render-error") ||
          "Render error";
        domViolations.push({
          type: "render-error",
          selector: describeEl(renderErr),
          message: `Remotion render error: ${msg}`,
        });
        return { domViolations, coverSafeAreaViolations };
      }

      // 1. Image readiness check
      for (const img of Array.from(stageRoot.querySelectorAll("img"))) {
        const cs = getComputedStyle(img);
        if (cs.display === "none" || cs.visibility === "hidden") continue;
        if (!img.complete || img.naturalWidth === 0) {
          const r = img.getBoundingClientRect();
          domViolations.push({
            type: "broken-image",
            selector: describeEl(img),
            message: `Broken or unloaded image: src="${img.getAttribute("src") || ""}"`,
            bounds: {
              left: r.left,
              top: r.top,
              right: r.right,
              bottom: r.bottom,
              width: r.width,
              height: r.height,
            },
          });
        }
      }

      // 2. Text truncation check
      const allElements = Array.from(stageRoot.querySelectorAll("*"));
      for (const el of allElements) {
        if (!(el instanceof HTMLElement)) continue;
        if (isExcludedSubtree(el) || isSvgInner(el)) continue;
        if (
          el.hasAttribute("data-bentoreel-stage") ||
          el.hasAttribute("data-bentoreel-cover") ||
          el.hasAttribute("data-bentoreel-camera-rig")
        ) {
          continue;
        }
        if (
          el.querySelector(
            "[data-bentoreel-stage], [data-bentoreel-camera-rig]",
          )
        ) {
          continue;
        }
        if (!isVisible(el)) continue;
        if (el.clientWidth === 0 || el.clientHeight === 0) continue;

        const cs = getComputedStyle(el);
        const text = (el.innerText || "").trim();
        if (!text) continue;

        // Skip full-stage wrappers
        if (el.clientWidth >= W - 4 && el.clientHeight >= H - 4 && cs.textOverflow !== "ellipsis") {
          continue;
        }

        // Skip pure image bezel containers (e.g. EditorialMediaFrame parallax box)
        const hasChildImg = el.querySelector("img") !== null;
        if (hasChildImg) {
          const directNonEmptyText = Array.from(el.childNodes).some(
            (n) => n.nodeType === Node.TEXT_NODE && (n.textContent || "").trim().length > 0,
          );
          if (!directNonEmptyText && el.children.length === 1) {
            continue;
          }
        }

        const xClipped =
          cs.overflowX === "hidden" ||
          cs.overflowX === "clip" ||
          cs.overflowX === "scroll" ||
          cs.overflowX === "auto" ||
          cs.textOverflow === "ellipsis";
        const yClipped =
          cs.overflowY === "hidden" ||
          cs.overflowY === "clip" ||
          cs.overflowY === "scroll" ||
          cs.overflowY === "auto" ||
          (cs.webkitLineClamp !== "none" && cs.webkitLineClamp !== "");

        const hasExplicitBox =
          el.style.width !== "" ||
          el.style.maxWidth !== "" ||
          el.style.height !== "" ||
          el.style.maxHeight !== "" ||
          cs.whiteSpace === "nowrap";
        const isLeafText = el.children.length === 0 && hasExplicitBox;

        const overflowX =
          (xClipped || isLeafText) && el.scrollWidth > el.clientWidth + 2;
        const overflowY =
          (yClipped || isLeafText) && el.scrollHeight > el.clientHeight + 2;

        if (overflowX || overflowY) {
          const r = el.getBoundingClientRect();
          domViolations.push({
            type: "text-truncation",
            selector: describeEl(el),
            message: `Text/card truncation on ${describeEl(el)} ("${shortText(el)}"): scroll ${el.scrollWidth}x${el.scrollHeight} > client ${el.clientWidth}x${el.clientHeight}`,
            bounds: {
              left: r.left,
              top: r.top,
              right: r.right,
              bottom: r.bottom,
              width: r.width,
              height: r.height,
            },
            details: {
              scrollWidth: el.scrollWidth,
              clientWidth: el.clientWidth,
              scrollHeight: el.scrollHeight,
              clientHeight: el.clientHeight,
            },
          });
        }
      }

      // 3A. CameraRig world-space overflow ([0, 0, 3840, 2160])
      const reportedCameraOverflow = new Set<Element>();
      const cameraRigs = Array.from(
        stageRoot.querySelectorAll('[data-bentoreel-camera-rig="true"]'),
      );
      for (const rig of cameraRigs) {
        if (!(rig instanceof HTMLElement)) continue;
        const rigRect = rig.getBoundingClientRect();
        const logicalW = rig.offsetWidth || 3840;
        const logicalH = rig.offsetHeight || 2160;
        const scale = rigRect.width / logicalW;
        if (!(scale > 0)) continue;

        const descendants = Array.from(rig.querySelectorAll("*"));
        for (const child of descendants) {
          if (isExcludedSubtree(child) || isSvgInner(child)) continue;
          if (!isVisible(child)) continue;

          // Avoid duplicate child reports if ancestor already reported
          let hasReportedAnc = false;
          let p: Element | null = child.parentElement;
          while (p && p !== rig) {
            if (reportedCameraOverflow.has(p)) {
              hasReportedAnc = true;
              break;
            }
            p = p.parentElement;
          }
          if (hasReportedAnc) continue;

          const r = child.getBoundingClientRect();
          const wl = (r.left - rigRect.left) / scale;
          const wt = (r.top - rigRect.top) / scale;
          const wr = (r.right - rigRect.left) / scale;
          const wb = (r.bottom - rigRect.top) / scale;

          if (
            wl < -2 ||
            wt < -2 ||
            wr > logicalW + 2 ||
            wb > logicalH + 2
          ) {
            reportedCameraOverflow.add(child);
            domViolations.push({
              type: "camera-rig-overflow",
              selector: describeEl(child),
              message: `CameraRig child ${describeEl(child)} ("${shortText(child)}") overflows logical ${logicalW}x${logicalH} stage: [${wl.toFixed(1)}, ${wt.toFixed(1)}, ${wr.toFixed(1)}, ${wb.toFixed(1)}]`,
              bounds: {
                left: wl,
                top: wt,
                right: wr,
                bottom: wb,
                width: wr - wl,
                height: wb - wt,
              },
            });
          }
        }
      }

      // 3B. Non-CameraRig foreground viewport overflow ([0, 0, W, H])
      const reportedViewportOverflow = new Set<Element>();
      const findTransitionFrameOffset = (el: Element): DOMRect | null => {
        let curr: Element | null = el.parentElement;
        while (curr && curr !== stageRoot) {
          if (curr instanceof HTMLElement) {
            if (
              curr.offsetWidth === W &&
              curr.offsetHeight === H &&
              !curr.hasAttribute("data-bentoreel-stage") &&
              !curr.hasAttribute("data-bentoreel-cover")
            ) {
              const r = curr.getBoundingClientRect();
              const cs = getComputedStyle(curr);
              if (
                Math.abs(r.left) > 2 ||
                Math.abs(r.top) > 2 ||
                (cs.clipPath && cs.clipPath !== "none")
              ) {
                return r;
              }
            }
          }
          curr = curr.parentElement;
        }
        return null;
      };

      for (const el of allElements) {
        if (isExcludedSubtree(el) || isSvgInner(el)) continue;
        if (el.closest('[data-bentoreel-camera-rig="true"]')) continue;
        if (
          el.hasAttribute("data-bentoreel-stage") ||
          el.hasAttribute("data-bentoreel-cover") ||
          el.querySelector(
            "[data-bentoreel-stage], [data-bentoreel-camera-rig]",
          )
        ) {
          continue;
        }
        if (!isVisible(el)) continue;

        let hasReportedAnc = false;
        let p: Element | null = el.parentElement;
        while (p && p !== stageRoot) {
          if (reportedViewportOverflow.has(p)) {
            hasReportedAnc = true;
            break;
          }
          p = p.parentElement;
        }
        if (hasReportedAnc) continue;

        const r = el.getBoundingClientRect();
        // Skip full-stage TransitionSeries/Sequence wrappers themselves
        if (
          el instanceof HTMLElement &&
          el.offsetWidth === W &&
          el.offsetHeight === H &&
          !(el.getAttribute("data-bentoreel-hud"))
        ) {
          continue;
        }

        const transRect = findTransitionFrameOffset(el);
        const relLeft = transRect ? r.left - transRect.left : r.left;
        const relTop = transRect ? r.top - transRect.top : r.top;
        const relRight = transRect ? r.right - transRect.left : r.right;
        const relBottom = transRect ? r.bottom - transRect.top : r.bottom;

        if (
          relLeft < -2 ||
          relTop < -2 ||
          relRight > W + 2 ||
          relBottom > H + 2
        ) {
          reportedViewportOverflow.add(el);
          domViolations.push({
            type: "viewport-overflow",
            selector: describeEl(el),
            message: `Element ${describeEl(el)} ("${shortText(el)}") overflows ${W}x${H} viewport: [${relLeft.toFixed(1)}, ${relTop.toFixed(1)}, ${relRight.toFixed(1)}, ${relBottom.toFixed(1)}]`,
            bounds: {
              left: relLeft,
              top: relTop,
              right: relRight,
              bottom: relBottom,
              width: relRight - relLeft,
              height: relBottom - relTop,
            },
          });
        }
      }

      // 4. Foreground sibling overlap (> 4 px^2 within same parent layer)
      const containers: Element[] = [stageRoot, ...allElements];
      for (const parent of containers) {
        if (isExcludedSubtree(parent) || isSvgInner(parent)) continue;
        if (parent.tagName.toLowerCase() === "svg") continue;
        if (!isVisible(parent)) continue;

        const parentRect = parent.getBoundingClientRect();
        const parentCs = getComputedStyle(parent);
        const isTextLineParent =
          parentCs.display.includes("flex") && parentCs.flexWrap === "wrap";

        const fgChildren: Array<{ el: Element; rect: DOMRect }> = [];
        for (const child of Array.from(parent.children)) {
          if (isExcludedSubtree(child)) continue;
          if (!isVisible(child)) continue;

          const cs = getComputedStyle(child);
          const rect = child.getBoundingClientRect();
          if (rect.width <= 2 || rect.height <= 2) continue;

          const isHud = child.hasAttribute("data-bentoreel-hud");
          // Skip full-stage wrapper containers (e.g. TransitionSeries wrapper sitting behind HUD)
          if (!isHud && rect.width >= W - 4 && rect.height >= H - 4) {
            continue;
          }
          // Skip absolute connector SVG canvases (e.g. TopologyFlow / CausalLoop edge SVG)
          if (
            child.tagName.toLowerCase() === "svg" &&
            cs.position === "absolute" &&
            rect.width >= parentRect.width * 0.8 &&
            rect.height >= parentRect.height * 0.8
          ) {
            continue;
          }
          // Skip empty pointer-events:none full-parent backdrops
          if (
            cs.pointerEvents === "none" &&
            rect.width >= parentRect.width * 0.9 &&
            rect.height >= parentRect.height * 0.9 &&
            ((child as HTMLElement).innerText || "").trim() === ""
          ) {
            continue;
          }
          // Skip non-positioned inline text runs (e.g. KineticTypography token spans or subtitle word spans)
          if (
            cs.display === "inline" ||
            (child.tagName.toLowerCase() === "span" &&
              cs.position !== "absolute" &&
              cs.position !== "fixed" &&
              (isTextLineParent || parent.hasAttribute("data-bentoreel-hud")))
          ) {
            continue;
          }

          fgChildren.push({ el: child, rect });
        }

        for (let i = 0; i < fgChildren.length; i++) {
          for (let j = i + 1; j < fgChildren.length; j++) {
            const a = fgChildren[i];
            const b = fgChildren[j];
            const ix = Math.max(
              0,
              Math.min(a.rect.right, b.rect.right) -
                Math.max(a.rect.left, b.rect.left),
            );
            const iy = Math.max(
              0,
              Math.min(a.rect.bottom, b.rect.bottom) -
                Math.max(a.rect.top, b.rect.top),
            );
            const area = ix * iy;
            if (ix > 0.5 && iy > 0.5 && area > 4) {
              domViolations.push({
                type: "sibling-overlap",
                selector: `${describeEl(a.el)} <> ${describeEl(b.el)}`,
                message: `Sibling foreground overlap (${area.toFixed(1)} px²) between ${describeEl(a.el)} ("${shortText(a.el)}") and ${describeEl(b.el)} ("${shortText(b.el)}")`,
                bounds: {
                  left: Math.max(a.rect.left, b.rect.left),
                  top: Math.max(a.rect.top, b.rect.top),
                  right: Math.min(a.rect.right, b.rect.right),
                  bottom: Math.min(a.rect.bottom, b.rect.bottom),
                  width: ix,
                  height: iy,
                },
                details: { overlapAreaPx2: Number(area.toFixed(2)) },
              });
            }
          }
        }
      }

      // 5. Cover bottom-right safe area check ([0.72 * W, 0.78 * H, W, H])
      if (checkCoverSafeArea) {
        const safeLeft = 0.72 * W;
        const safeTop = 0.78 * H;
        const safeRight = W;
        const safeBottom = H;
        const coverRoot =
          stageRoot.querySelector("[data-bentoreel-cover]") || stageRoot;
        const reportedSafeArea = new Set<Element>();

        for (const el of Array.from(coverRoot.querySelectorAll("*"))) {
          if (isExcludedSubtree(el) || isSvgInner(el)) continue;
          if (!isVisible(el)) continue;

          let hasReportedAnc = false;
          let p: Element | null = el.parentElement;
          while (p && p !== coverRoot) {
            if (reportedSafeArea.has(p)) {
              hasReportedAnc = true;
              break;
            }
            p = p.parentElement;
          }
          if (hasReportedAnc) continue;

          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          // Skip full-canvas transparent wrappers without own content/border/fill
          const isFullCanvas = r.width >= W - 4 && r.height >= H - 4;
          if (isFullCanvas) continue;

          const hasDirectVisual =
            el.hasAttribute("data-bentoreel-layer") ||
            el.tagName.toLowerCase() === "img" ||
            el.tagName.toLowerCase() === "svg" ||
            cs.backgroundColor !== "rgba(0, 0, 0, 0)" ||
            Number.parseFloat(cs.borderTopWidth || "0") > 0 ||
            Array.from(el.childNodes).some(
              (n) =>
                n.nodeType === Node.TEXT_NODE &&
                (n.textContent || "").trim().length > 0,
            );
          if (!hasDirectVisual) continue;

          const ix = Math.max(
            0,
            Math.min(r.right, safeRight) - Math.max(r.left, safeLeft),
          );
          const iy = Math.max(
            0,
            Math.min(r.bottom, safeBottom) - Math.max(r.top, safeTop),
          );

          if (ix > 1 && iy > 1) {
            reportedSafeArea.add(el);
            coverSafeAreaViolations.push({
              selector: describeEl(el),
              message: `Cover foreground element ${describeEl(el)} ("${shortText(el)}") intersects bottom-right 22%x28% Bilibili safe area [${safeLeft.toFixed(0)}, ${safeTop.toFixed(0)}, ${W}, ${H}]`,
              elementBounds: {
                left: r.left,
                top: r.top,
                right: r.right,
                bottom: r.bottom,
              },
              safeAreaBounds: {
                left: safeLeft,
                top: safeTop,
                right: safeRight,
                bottom: safeBottom,
              },
            });
          }
        }
      }

      return { domViolations, coverSafeAreaViolations };
    },
    { W: width, H: height, checkCoverSafeArea: isCover },
  );
}

async function launchInspectorBrowser(): Promise<Browser> {
  const exe = await resolveBrowserExecutable();
  if (exe) {
    try {
      return await chromium.launch({
        headless: true,
        executablePath: exe,
      });
    } catch {
      // Fallback to Playwright default launch if resolved executable failed
    }
  }
  return await chromium.launch({ headless: true });
}

export async function scanEpisodeDom(options: {
  episodeDir: string;
  storyboard: Storyboard;
  timeline: TimelineData;
  episodeConfig?: EpisodeConfig;
  coverConfig?: CoverProps;
  includeCovers?: boolean;
  extraFrames?: number[];
}): Promise<{
  domViolations: DomViolation[];
  coverSafeAreaViolations: CoverSafeAreaViolation[];
  sampledFrames: SampledFrameSpec[];
  tiles: CapturedFrameTile[];
  browser: Browser;
  warnings: string[];
  closeResources: () => Promise<void>;
}> {
  const resolvedDir = path.resolve(options.episodeDir);
  const warnings: string[] = [];

  const bundleServer = new LoopbackBundleServer();
  let inspectServer: http.Server | null = null;
  let browser: Browser | null = null;

  const closeResources = async () => {
    if (browser) {
      await browser.close().catch(() => undefined);
      browser = null;
    }
    if (inspectServer) {
      const srv = inspectServer;
      inspectServer = null;
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
    await bundleServer.close().catch(() => undefined);
  };

  try {
    await bundleServer.start();
    const bundleInfo = await bundleServer.registerEpisode(resolvedDir);
    warnings.push(...bundleInfo.warnings);

    const runtimeJs = await getInspectRuntimeJs();
    const customCoversCode = await compileOptionalCoversBundle(resolvedDir);

    inspectServer = http.createServer((req, res) => {
      const urlPath = (req.url ?? "/").split("?")[0];
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Cache-Control", "no-store");

      if (urlPath === "/inspect.html") {
        const buf = Buffer.from(INSPECT_HTML, "utf-8");
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Length": String(buf.length),
        });
        res.end(buf);
        return;
      }
      if (urlPath === "/inspect-runtime.mjs") {
        const buf = Buffer.from(runtimeJs, "utf-8");
        res.writeHead(200, {
          "Content-Type": "application/javascript; charset=utf-8",
          "Content-Length": String(buf.length),
        });
        res.end(buf);
        return;
      }
      if (urlPath === "/covers.mjs" && customCoversCode) {
        const buf = Buffer.from(customCoversCode, "utf-8");
        res.writeHead(200, {
          "Content-Type": "application/javascript; charset=utf-8",
          "Content-Length": String(buf.length),
        });
        res.end(buf);
        return;
      }
      res.writeHead(404);
      res.end("Not Found");
    });

    const inspectOrigin = await new Promise<string>((resolve, reject) => {
      inspectServer!.once("error", reject);
      inspectServer!.listen(0, "127.0.0.1", () => {
        const addr = inspectServer!.address();
        if (!addr || typeof addr === "string") {
          reject(new Error("Failed to bind inspect HTTP server"));
          return;
        }
        resolve(`http://127.0.0.1:${addr.port}`);
      });
    });

    browser = await launchInspectorBrowser();
    const page = await browser.newPage({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 1,
    });
    await page.addInitScript("globalThis.__name = globalThis.__name || ((t) => t);");

    const pageErrors: string[] = [];
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    const bundleOrigin = bundleServer.getOrigin();
    const attachLoopbackRouteBridge = async () => {
      const mimeByExt: Record<string, string> = {
        ".mjs": "application/javascript; charset=utf-8",
        ".js": "application/javascript; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".wav": "audio/wav",
        ".mp3": "audio/mpeg",
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
        ".svg": "image/svg+xml",
        ".woff2": "font/woff2",
        ".ttf": "font/ttf",
      };
      const rootWithSep = resolvedDir.endsWith(path.sep)
        ? resolvedDir
        : resolvedDir + path.sep;

      await page.route(
        (url) => {
          const href = url.href;
          return (
            href.startsWith(inspectOrigin) || href.startsWith(bundleOrigin)
          );
        },
        async (route) => {
          const url = new URL(route.request().url());
          const pathname = decodeURIComponent(url.pathname);
          const cors = {
            "Access-Control-Allow-Origin": "*",
            "Cache-Control": "no-store",
          };

          if (url.origin === inspectOrigin) {
            if (pathname === "/inspect.html") {
              await route.fulfill({
                status: 200,
                headers: { ...cors, "Content-Type": "text/html; charset=utf-8" },
                body: Buffer.from(INSPECT_HTML, "utf-8"),
              });
              return;
            }
            if (pathname === "/inspect-runtime.mjs") {
              await route.fulfill({
                status: 200,
                headers: {
                  ...cors,
                  "Content-Type": "application/javascript; charset=utf-8",
                },
                body: Buffer.from(runtimeJs, "utf-8"),
              });
              return;
            }
            if (pathname === "/covers.mjs" && customCoversCode) {
              await route.fulfill({
                status: 200,
                headers: {
                  ...cors,
                  "Content-Type": "application/javascript; charset=utf-8",
                },
                body: Buffer.from(customCoversCode, "utf-8"),
              });
              return;
            }
            await route.fulfill({ status: 404, headers: cors, body: "Not Found" });
            return;
          }

          const match = /^\/ep\/([^/]+)\/(.+)$/.exec(pathname);
          if (!match) {
            await route.fulfill({ status: 404, headers: cors, body: "Not Found" });
            return;
          }
          const subPath = match[2];
          if (subPath === "bundle.mjs" || subPath === "entry.mjs") {
            await route.fulfill({
              status: 200,
              headers: {
                ...cors,
                "Content-Type": "application/javascript; charset=utf-8",
              },
              body: Buffer.from(bundleInfo.bundleCode, "utf-8"),
            });
            return;
          }

          const relPath = subPath.startsWith("assets/")
            ? subPath.slice("assets/".length)
            : subPath;
          const targetPath = path.resolve(resolvedDir, relPath);
          if (!targetPath.startsWith(rootWithSep)) {
            await route.fulfill({ status: 403, headers: cors, body: "Forbidden" });
            return;
          }
          try {
            const data = await fs.readFile(targetPath);
            const ext = path.extname(targetPath).toLowerCase();
            await route.fulfill({
              status: 200,
              headers: {
                ...cors,
                "Content-Type": mimeByExt[ext] ?? "application/octet-stream",
              },
              body: data,
            });
          } catch {
            await route.fulfill({ status: 404, headers: cors, body: "Not Found" });
          }
        },
      );
    };

    try {
      await page.goto(`${inspectOrigin}/inspect.html`, {
        waitUntil: "domcontentloaded",
      });
    } catch (navErr) {
      const msg = navErr instanceof Error ? navErr.message : String(navErr);
      if (msg.includes("ERR_ACCESS_DENIED")) {
        await attachLoopbackRouteBridge();
        await page.goto(`${inspectOrigin}/inspect.html`, {
          waitUntil: "domcontentloaded",
        });
      } else {
        throw navErr;
      }
    }

    await page.waitForFunction(
      () => Boolean((window as any).__BENTOREEL_INSPECT__),
      undefined,
      { timeout: 15000 },
    );

    await page.evaluate(
      async (payload) => {
        await (window as any).__BENTOREEL_INSPECT__.loadEpisode(payload);
      },
      {
        bundleUrl: bundleInfo.bundleUrl,
        coversBundleUrl: customCoversCode
          ? `${inspectOrigin}/covers.mjs`
          : null,
        assetBaseUrl: bundleInfo.assetBaseUrl,
        storyboard: options.storyboard,
        timeline: options.timeline,
        episodeConfig: options.episodeConfig,
        coverConfig: options.coverConfig,
      },
    );

    const sampledFrames = buildSampledFramePlan(
      options.timeline,
      options.extraFrames,
    );

    const domViolations: DomViolation[] = [];
    const coverSafeAreaViolations: CoverSafeAreaViolation[] = [];
    const tiles: CapturedFrameTile[] = [];

    for (const spec of sampledFrames) {
      await page.evaluate(
        (frame) => (window as any).__BENTOREEL_INSPECT__.renderVideoFrame(frame),
        spec.frame,
      );
      await waitForFrameSettle(page);

      const audit = await auditCurrentDom(page, 1920, 1080, false);
      for (const v of audit.domViolations) {
        domViolations.push({
          frame: spec.frame,
          target: "video",
          label: spec.label,
          ...v,
        });
      }

      const pngBuffer = await page.screenshot({ type: "png" });
      tiles.push({
        label: `f${spec.frame} (${spec.mmss})`,
        sublabel: spec.label,
        width: 1920,
        height: 1080,
        pngBuffer,
        hasViolation: audit.domViolations.length > 0,
      });
    }

    const shouldInspectCovers =
      options.includeCovers !== false &&
      (options.coverConfig !== undefined || customCoversCode !== null);

    if (shouldInspectCovers) {
      const coverVariants: Array<{
        variant: "16x9" | "4x3";
        target: "cover16x9" | "cover4x3";
        coverName: "Cover16x9" | "Cover4x3";
        width: number;
        height: number;
      }> = [
        {
          variant: "16x9",
          target: "cover16x9",
          coverName: "Cover16x9",
          width: 2560,
          height: 1440,
        },
        {
          variant: "4x3",
          target: "cover4x3",
          coverName: "Cover4x3",
          width: 1920,
          height: 1440,
        },
      ];

      for (const cov of coverVariants) {
        await page.setViewportSize({
          width: cov.width,
          height: cov.height,
        });
        await page.evaluate(
          (variant) =>
            (window as any).__BENTOREEL_INSPECT__.renderCover(variant),
          cov.variant,
        );
        await waitForFrameSettle(page);

        const audit = await auditCurrentDom(
          page,
          cov.width,
          cov.height,
          true,
        );

        for (const v of audit.domViolations) {
          domViolations.push({
            frame: 0,
            target: cov.target,
            label: cov.coverName,
            ...v,
          });
        }
        for (const sv of audit.coverSafeAreaViolations) {
          coverSafeAreaViolations.push({
            cover: cov.coverName,
            width: cov.width,
            height: cov.height,
            ...sv,
          });
        }

        const pngBuffer = await page.screenshot({ type: "png" });
        tiles.push({
          label: `${cov.coverName} (${cov.width}x${cov.height})`,
          sublabel:
            audit.coverSafeAreaViolations.length > 0
              ? "Safe-area violation"
              : "Cover safe-area OK",
          width: cov.width,
          height: cov.height,
          pngBuffer,
          hasViolation:
            audit.domViolations.length > 0 ||
            audit.coverSafeAreaViolations.length > 0,
        });
      }
    }

    if (pageErrors.length > 0) {
      for (const msg of pageErrors) {
        domViolations.push({
          frame: 0,
          target: "video",
          label: "pageerror",
          type: "render-error",
          selector: "window",
          message: `Uncaught browser page error: ${msg}`,
        });
      }
    }

    await page.close().catch(() => undefined);

    return {
      domViolations,
      coverSafeAreaViolations,
      sampledFrames,
      tiles,
      browser,
      warnings,
      closeResources,
    };
  } catch (err) {
    await closeResources();
    throw err;
  }
}
