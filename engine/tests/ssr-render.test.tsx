import React from "react";
import { describe, expect, it } from "vitest";
import {
  AssetProvider,
  BilibiliCover16x9,
  BilibiliCover4x3,
  CameraRig,
  CausalLoop,
  ChapterProgressRail,
  CodeAndFormulaBlock,
  DataStage,
  EditorialMediaFrame,
  EditorialSubtitleBar,
  EpisodePlayerComposition,
  KineticTypography,
  MotionSfx,
  StageCanvas,
  TopologyFlow,
  createEpisodeRegistry,
  useAnchorFrame,
  type SceneProps,
} from "../src/index.js";
import {
  createValidCoverProps,
  createValidEpisodeConfig,
  createValidStoryboard,
  createValidTimeline,
  renderInRemotionSsr,
} from "./fixtures.js";

function assertNoNaN(html: string, label: string): void {
  expect(html.length, `${label} rendered empty HTML`).toBeGreaterThan(0);
  expect(html, `${label} contained NaN`).not.toMatch(/\bNaN\b/);
  expect(html, `${label} contained NaN CSS/SVG value`).not.toMatch(
    /NaN(px|%|\)|;|,|\s)/,
  );
}

describe("SSR smoke tests for all 10 primitives", () => {
  const timeline = createValidTimeline();

  it("renders StageCanvas in dark and light modes with grid", () => {
    for (const tone of ["dark", "light"] as const) {
      const html = renderInRemotionSsr(
        <StageCanvas tone={tone} showGrid={true}>
          <div>Stage Child</div>
        </StageCanvas>,
      );
      assertNoNaN(html, `StageCanvas(${tone})`);
      expect(html).toContain(`data-bentoreel-stage="${tone}"`);
      expect(html).toContain("Stage Child");
    }
  });

  it("renders CameraRig with keyframes and motionBlur across frames without NaN", () => {
    const keyframes = [
      { frame: 0, x: 1920, y: 1080, zoom: 1.0 },
      { frame: 30, x: 1600, y: 920, zoom: 1.45, preset: "cinematic" as const },
      { frame: 60, x: 2200, y: 1120, zoom: 1.2 },
    ];
    for (const frame of [0, 15, 30, 45, 70]) {
      const html = renderInRemotionSsr(
        <CameraRig keyframes={keyframes} motionBlur={true}>
          <div>World Content</div>
        </CameraRig>,
        { frame },
      );
      assertNoNaN(html, `CameraRig@f${frame}`);
      expect(html).toContain('data-bentoreel-camera-rig="true"');
      expect(html).toContain("World Content");
    }
  });

  it("renders KineticTypography with CJK + ASCII highlightWords", () => {
    const html = renderInRemotionSsr(
      <KineticTypography
        lines={[
          {
            text: "Agent Harness 决定收敛上限",
            highlightWords: ["Harness", "收敛"],
            weight: 800,
          },
          { text: "第二行对比描述", weight: 400 },
        ]}
        startFrame={0}
        align="center"
        tone="dark"
      />,
      { frame: 24 },
    );
    assertNoNaN(html, "KineticTypography");
    expect(html).toContain("Harness");
  });

  it("renders TopologyFlow with nodes, activeNodeId, and pulsing edges", () => {
    const html = renderInRemotionSsr(
      <TopologyFlow
        nodes={[
          {
            id: "model",
            label: "LLM Core",
            sublabel: "Reasoning",
            x: 260,
            y: 260,
            status: "active",
          },
          {
            id: "verifier",
            label: "Verifier",
            sublabel: "AST + DOM",
            x: 760,
            y: 260,
            status: "success",
          },
          { id: "fallback", label: "Retry", x: 520, y: 520, status: "warn" },
        ]}
        edges={[
          {
            from: "model",
            to: "verifier",
            label: "proposal",
            startFrame: 0,
            pulse: true,
          },
          { from: "verifier", to: "fallback", label: "reject", startFrame: 5 },
        ]}
        activeNodeId="verifier"
        tone="light"
      />,
      { frame: 40 },
    );
    assertNoNaN(html, "TopologyFlow");
    expect(html).toContain("LLM Core");
    expect(html).toContain("Verifier");
    expect(html).toContain("proposal");
  });

  it("renders CausalLoop in reinforcing and balancing modes", () => {
    for (const polarity of ["reinforcing", "balancing"] as const) {
      const html = renderInRemotionSsr(
        <CausalLoop
          title="反馈收敛回路"
          polarity={polarity}
          activeIndex={1}
          tone={polarity === "reinforcing" ? "dark" : "light"}
          nodes={[
            { id: "a", label: "工具调用", polarity: "+" },
            { id: "b", label: "环境状态检查", polarity: "+" },
            { id: "c", label: "误差衰减", polarity: "-" },
          ]}
        />,
        { frame: 36 },
      );
      assertNoNaN(html, `CausalLoop(${polarity})`);
      expect(html).toContain("反馈收敛回路");
    }
  });

  it.each(["bars", "scale", "line"] as const)(
    "renders DataStage in %s mode without NaN",
    (mode) => {
      const html = renderInRemotionSsr(
        <DataStage
          mode={mode}
          title={`DataStage ${mode}`}
          items={[
            { label: "Baseline", value: 42, unit: "%" },
            { label: "Harness v2", value: 78, unit: "%" },
            { label: "Harness v3", value: 96, unit: "%" },
          ]}
          startFrame={0}
          durationFrames={30}
          tone="dark"
        />,
        { frame: 25 },
      );
      assertNoNaN(html, `DataStage(${mode})`);
      expect(html).toContain(`DataStage ${mode}`);
      expect(html).toContain("Baseline");
    },
  );

  it("renders CodeAndFormulaBlock with activeLines highlighting", () => {
    const html = renderInRemotionSsr(
      <CodeAndFormulaBlock
        title="Transition Arithmetic"
        language="ts"
        activeLines={[2]}
        code={[
          "const start = chapter.startFrame - overlap;",
          "const duration = baseDuration + overlap;",
          "const total = sum(durations) - sum(overlaps);",
        ].join("\n")}
        tone="light"
      />,
      { frame: 18 },
    );
    assertNoNaN(html, "CodeAndFormulaBlock");
    expect(html).toContain("Transition Arithmetic");
    expect(html).toContain("opacity:0.38");
  });

  it("renders EditorialMediaFrame with objectFit:contain and parallax transform without NaN", () => {
    const html = renderInRemotionSsr(
      <AssetProvider assetBaseUrl="http://127.0.0.1:43210/ep/1">
        <EditorialMediaFrame
          src="assets/architecture.png"
          caption="Figure 1 · Harness State Machine"
          tone="light"
        />
      </AssetProvider>,
      { frame: 30 },
    );
    assertNoNaN(html, "EditorialMediaFrame");
    expect(html).toContain("<img");
    expect(html).toContain("object-fit:contain");
    expect(html).toContain("translateY(");
    expect(html).toContain("Figure 1");
  });

  it("renders EditorialSubtitleBar with active beat and highlighted spoken word", () => {
    const html = renderInRemotionSsr(
      <EditorialSubtitleBar timeline={timeline} tone="dark" />,
      { frame: 35 },
    );
    assertNoNaN(html, "EditorialSubtitleBar");
    expect(html).toContain('data-bentoreel-hud="subtitle"');
    expect(html).toContain("外围框架真的多余了吗");
    expect(html).toContain("模型");
  });

  it("renders ChapterProgressRail across chapters with MM:SS label and ticks", () => {
    const html = renderInRemotionSsr(
      <ChapterProgressRail timeline={timeline} tone="dark" />,
      { frame: 300 },
    );
    assertNoNaN(html, "ChapterProgressRail");
    expect(html).toContain('data-bentoreel-hud="chapter-label"');
    expect(html).toContain('data-bentoreel-hud="progress-rail"');
    expect(html).toContain("00:04 · 底层约束");
    expect(html).toContain("2/3");
  });
});

describe("SSR smoke tests for BilibiliCover16x9 and BilibiliCover4x3", () => {
  it.each(["dark", "light"] as const)(
    "renders BilibiliCover16x9 and BilibiliCover4x3 (%s) with data-safe-area='bottom-right' and zero NaN",
    (tone) => {
      const props = createValidCoverProps({
        tone,
        showSafeAreaOverlay: true,
        backgroundImageSrc: "data:image/png;base64,iVBORw0KGgo=",
      });

      const html16x9 = renderInRemotionSsr(<BilibiliCover16x9 {...props} />, {
        id: "Cover16x9",
        width: 2560,
        height: 1440,
        durationInFrames: 1,
      });
      assertNoNaN(html16x9, `BilibiliCover16x9(${tone})`);
      expect(html16x9).toContain('data-bentoreel-cover="16x9"');
      expect(html16x9).toContain('data-safe-area="bottom-right"');
      expect(html16x9).toContain("SAFE AREA");

      const html4x3 = renderInRemotionSsr(<BilibiliCover4x3 {...props} />, {
        id: "Cover4x3",
        width: 1920,
        height: 1440,
        durationInFrames: 1,
      });
      assertNoNaN(html4x3, `BilibiliCover4x3(${tone})`);
      expect(html4x3).toContain('data-bentoreel-cover="4x3"');
      expect(html4x3).toContain('data-safe-area="bottom-right"');
    },
  );
});

describe("SSR smoke tests for EpisodePlayerComposition and createEpisodeRegistry", () => {
  const storyboard = createValidStoryboard();
  const timeline = createValidTimeline();
  const episodeConfig = createValidEpisodeConfig();

  const CustomScene1: React.FC<SceneProps> = ({ chapter, tone }) => {
    const modelAt = useAnchorFrame("模型", 10);
    return (
      <StageCanvas tone={tone}>
        <CameraRig keyframes={[{ frame: 0, x: 1920, y: 1080, zoom: 1.1 }]}>
          <KineticTypography
            lines={[{ text: chapter.title, highlightWords: ["表象"] }]}
            tone={tone}
          />
        </CameraRig>
        <MotionSfx at={modelAt} kind="whoosh" />
      </StageCanvas>
    );
  };

  const CustomScene2: React.FC<SceneProps> = ({ chapter, tone }) => {
    const verifyAt = useAnchorFrame("状态验证", 10);
    return (
      <StageCanvas tone={tone}>
        <div data-scene2-anchor={verifyAt}>{chapter.title}</div>
      </StageCanvas>
    );
  };

  const scenes = {
    "ch01-surface-myth": CustomScene1,
    "ch02-constraint": CustomScene2,
  };

  it("renders EpisodePlayerComposition at Chapter 1, transition overlap, Chapter 2, and Chapter 3 fallback", () => {
    for (const frame of [35, 228, 300, 550]) {
      const html = renderInRemotionSsr(
        <EpisodePlayerComposition
          storyboard={storyboard}
          timeline={timeline}
          scenes={scenes}
          episodeConfig={episodeConfig}
          assetBaseUrl="http://127.0.0.1:43210/ep/1"
        />,
        {
          id: "MainVideo",
          frame,
          fps: 60,
          durationInFrames: timeline.totalFrames,
        },
      );
      assertNoNaN(html, `EpisodePlayerComposition@f${frame}`);
      expect(html).toContain('data-bentoreel-hud="progress-rail"');
    }

    const ch2Html = renderInRemotionSsr(
      <EpisodePlayerComposition
        storyboard={storyboard}
        timeline={timeline}
        scenes={scenes}
        episodeConfig={episodeConfig}
      />,
      {
        id: "MainVideo",
        frame: 300,
        fps: 60,
        durationInFrames: timeline.totalFrames,
      },
    );
    expect(ch2Html).toContain('data-scene2-anchor="48"');
    expect(ch2Html).toContain('data-bentoreel-stage="light"');

    const ch3Html = renderInRemotionSsr(
      <EpisodePlayerComposition
        storyboard={storyboard}
        timeline={timeline}
        scenes={scenes}
        episodeConfig={episodeConfig}
      />,
      {
        id: "MainVideo",
        frame: 550,
        fps: 60,
        durationInFrames: timeline.totalFrames,
      },
    );
    expect(ch3Html).toContain("收益与退化拐点曲线");
  });

  it("createEpisodeRegistry registers MainVideo, Cover16x9, and Cover4x3 with expected geometry", () => {
    const registry = createEpisodeRegistry({
      storyboard,
      timeline,
      scenes,
      coverConfig: createValidCoverProps(),
      episodeConfig,
    });

    expect(registry.compositions).toEqual([
      {
        id: "MainVideo",
        width: 1920,
        height: 1080,
        fps: 60,
        durationInFrames: 720,
      },
      { id: "Cover16x9", width: 2560, height: 1440 },
      { id: "Cover4x3", width: 1920, height: 1440 },
    ]);
    expect(registry.layout.totalFrames).toBe(720);
    expect(typeof registry.EpisodeRoot).toBe("function");
  });

  it("preserves custom chapter scenes after JSON round-trip of MainVideo defaultProps (regression)", () => {
    const registry = createEpisodeRegistry({
      storyboard,
      timeline,
      scenes,
      coverConfig: createValidCoverProps(),
      episodeConfig,
    });

    const rootTree = registry.EpisodeRoot({}) as React.ReactElement<{
      children?: React.ReactNode;
    }>;
    const children = React.Children.toArray(rootTree.props.children).filter(
      (node): node is React.ReactElement<Record<string, unknown>> =>
        React.isValidElement(node),
    );
    const mainComp = children.find((el) => el.props.id === "MainVideo");
    expect(mainComp).toBeDefined();

    const MainComponent = mainComp!.props.component as React.ComponentType<
      Record<string, unknown>
    >;
    const roundTrippedDefaultProps = JSON.parse(
      JSON.stringify(mainComp!.props.defaultProps),
    ) as Record<string, unknown>;

    // Chapter 2 (frame 300) must render CustomScene2, NOT DefaultFallbackScene
    const htmlFromDefaultProps = renderInRemotionSsr(
      <MainComponent {...roundTrippedDefaultProps} />,
      {
        id: "MainVideo",
        frame: 300,
        fps: 60,
        durationInFrames: timeline.totalFrames,
      },
    );
    assertNoNaN(htmlFromDefaultProps, "BoundMainVideo(defaultProps round-trip)");
    expect(htmlFromDefaultProps).toContain('data-scene2-anchor="48"');
    expect(htmlFromDefaultProps).not.toContain("因果回路与状态机收敛");

    // Also verify when props.scenes is stripped to undefined or {} via JSON round-trip
    const strippedMainProps = JSON.parse(
      JSON.stringify(registry.mainVideoProps),
    ) as Record<string, unknown>;
    const htmlFromStripped = renderInRemotionSsr(
      <MainComponent {...strippedMainProps} scenes={{}} />,
      {
        id: "MainVideo",
        frame: 35,
        fps: 60,
        durationInFrames: timeline.totalFrames,
      },
    );
    assertNoNaN(htmlFromStripped, "BoundMainVideo(empty scenes after JSON)");
    expect(htmlFromStripped).toContain("表象误区");
    expect(htmlFromStripped).not.toContain("单步高精度与多步误差雪崩的对照");
  });
});
