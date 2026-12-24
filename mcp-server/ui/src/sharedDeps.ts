import * as reactNs from "react";
import * as reactJsxRuntimeNs from "react/jsx-runtime";
import * as reactJsxDevRuntimeNs from "react/jsx-dev-runtime";
import * as reactDomNs from "react-dom";
import * as reactDomClientNs from "react-dom/client";
import * as remotionNs from "remotion";
import * as remotionMediaNs from "@remotion/media";
import * as remotionTransitionsNs from "@remotion/transitions";
import * as remotionTransitionsFadeNs from "@remotion/transitions/fade";
import * as remotionTransitionsSlideNs from "@remotion/transitions/slide";
import * as remotionTransitionsWipeNs from "@remotion/transitions/wipe";
import * as remotionPathsNs from "@remotion/paths";
import * as remotionShapesNs from "@remotion/shapes";
import * as remotionFontsNs from "@remotion/fonts";
import * as remotionMotionBlurNs from "@remotion/motion-blur";
import * as bentoreelEngineNs from "@bentoreel/engine";

export const SHARED_DEP_SPECIFIERS = [
  "react",
  "react/jsx-runtime",
  "react/jsx-dev-runtime",
  "react-dom",
  "react-dom/client",
  "remotion",
  "@remotion/media",
  "@remotion/transitions",
  "@remotion/transitions/fade",
  "@remotion/transitions/slide",
  "@remotion/transitions/wipe",
  "@remotion/paths",
  "@remotion/shapes",
  "@remotion/fonts",
  "@remotion/motion-blur",
  "@bentoreel/engine",
] as const;

export type SharedDepSpecifier = (typeof SHARED_DEP_SPECIFIERS)[number];

declare global {
  // eslint-disable-next-line no-var
  var __BENTOREEL_DEPS__: Record<string, unknown> | undefined;
}

function toDepRecord(ns: Record<string, unknown>): Record<string, unknown> {
  const record: Record<string, unknown> = { ...ns };
  const def = ns.default;
  if (def && (typeof def === "object" || typeof def === "function")) {
    record.default = def;
  }
  return record;
}

export function registerSharedDeps(): Record<string, unknown> {
  const existing = globalThis.__BENTOREEL_DEPS__ ?? {};
  const jsxRuntime = toDepRecord(reactJsxRuntimeNs as Record<string, unknown>);
  const jsxDevRuntimeRaw = toDepRecord(
    reactJsxDevRuntimeNs as Record<string, unknown>,
  );

  // In production builds react/jsx-dev-runtime leaves jsxDEV undefined;
  // fall back to jsxRuntime.jsx if any dev-transformed module asks for it.
  const jsxDevRuntime: Record<string, unknown> = {
    ...jsxDevRuntimeRaw,
    Fragment: jsxDevRuntimeRaw.Fragment ?? jsxRuntime.Fragment,
    jsxDEV: jsxDevRuntimeRaw.jsxDEV ?? jsxRuntime.jsx,
  };

  const deps: Record<string, unknown> = {
    ...existing,
    react: toDepRecord(reactNs as Record<string, unknown>),
    "react/jsx-runtime": jsxRuntime,
    "react/jsx-dev-runtime": jsxDevRuntime,
    "react-dom": toDepRecord(reactDomNs as Record<string, unknown>),
    "react-dom/client": toDepRecord(reactDomClientNs as Record<string, unknown>),
    remotion: toDepRecord(remotionNs as Record<string, unknown>),
    "@remotion/media": toDepRecord(remotionMediaNs as Record<string, unknown>),
    "@remotion/transitions": toDepRecord(
      remotionTransitionsNs as Record<string, unknown>,
    ),
    "@remotion/transitions/fade": toDepRecord(
      remotionTransitionsFadeNs as Record<string, unknown>,
    ),
    "@remotion/transitions/slide": toDepRecord(
      remotionTransitionsSlideNs as Record<string, unknown>,
    ),
    "@remotion/transitions/wipe": toDepRecord(
      remotionTransitionsWipeNs as Record<string, unknown>,
    ),
    "@remotion/paths": toDepRecord(remotionPathsNs as Record<string, unknown>),
    "@remotion/shapes": toDepRecord(remotionShapesNs as Record<string, unknown>),
    "@remotion/fonts": toDepRecord(remotionFontsNs as Record<string, unknown>),
    "@remotion/motion-blur": toDepRecord(
      remotionMotionBlurNs as Record<string, unknown>,
    ),
    "@bentoreel/engine": toDepRecord(
      bentoreelEngineNs as Record<string, unknown>,
    ),
  };

  globalThis.__BENTOREEL_DEPS__ = deps;
  return deps;
}

registerSharedDeps();
