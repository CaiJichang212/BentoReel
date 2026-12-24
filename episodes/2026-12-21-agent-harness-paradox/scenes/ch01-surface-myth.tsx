import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CameraRig,
  DataStage,
  FONT_STACKS,
  KineticTypography,
  MotionSfx,
  SPRING_PRESETS,
  StageCanvas,
  TopologyFlow,
  getTheme,
  useAnchorFrame,
  type SceneProps,
} from "@bentoreel/engine";

export const Ch01SurfaceMyth: React.FC<SceneProps> = ({ tone }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = getTheme(tone);

  const paradoxAt = useAnchorFrame("反直觉", 120);
  const dropAt = useAnchorFrame("反而掉了下去", 480);
  const bitterAt = useAnchorFrame("苦涩的教训", 840);
  const codingAt = useAnchorFrame("编码智能体", 1400);

  const cardEnter = spring({
    frame: Math.max(0, frame - 16),
    fps,
    config: SPRING_PRESETS.crisp,
  });

  const activeTopoNode =
    frame >= codingAt
      ? "coding-agent"
      : frame >= bitterAt
        ? "bitter-lesson"
        : frame >= dropAt
          ? "legacy-harness"
          : "strong-model";

  const insightReveal = interpolate(
    frame,
    [codingAt, codingAt + 24],
    [0, 1],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  return (
    <StageCanvas tone={tone} showGrid>
      <MotionSfx at={0} kind="chapter" volume={0.34} />
      <MotionSfx at={dropAt} kind="tactile" volume={0.32} />
      <MotionSfx at={codingAt} kind="glass" volume={0.32} />

      {/* Fixed Stationary Editorial Header (never sliced by CameraRig pans) */}
      <div
        style={{
          position: "absolute",
          left: 110,
          top: 44,
          width: 1700,
          zIndex: 2,
          display: "flex",
          flexDirection: "column",
          gap: 12,
          fontFamily: FONT_STACKS.body,
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            alignSelf: "flex-start",
            padding: "6px 16px",
            borderRadius: 999,
            backgroundColor: theme.surface.elevatedBackground,
            border: `1.5px solid ${theme.accents.cyan}`,
            fontFamily: FONT_STACKS.mono,
            fontSize: 15,
            fontWeight: 700,
            letterSpacing: "0.06em",
            color: theme.accents.cyan,
          }}
        >
          CH 01 · THE HARNESS PARADOX
        </div>

        <KineticTypography
          tone={tone}
          startFrame={8}
          fontSize={46}
          lines={[
            {
              text: "加上 Agent Harness 后，强模型为什么反而掉分了？",
              highlightWords: ["反而掉分"],
              weight: 800,
            },
          ]}
        />
      </div>

      {/* Edge-to-edge clamped CameraRig (x in [1500, 2340], y in [844, 1316] at zoom=1.28) */}
      <CameraRig
        keyframes={[
          { frame: 0, x: 1920, y: 1080, zoom: 1.0, preset: "cinematic" },
          { frame: paradoxAt, x: 1920, y: 1060, zoom: 1.04, preset: "gentle" },
          { frame: dropAt, x: 1520, y: 940, zoom: 1.28, preset: "crisp" },
          { frame: bitterAt, x: 2320, y: 940, zoom: 1.28, preset: "crisp" },
          { frame: codingAt, x: 1920, y: 1080, zoom: 1.0, preset: "cinematic" },
        ]}
      >
        <div
          style={{
            position: "absolute",
            left: 220,
            top: 470,
            width: 3400,
            height: 1100,
            display: "flex",
            flexDirection: "row",
            gap: 64,
            alignItems: "stretch",
            fontFamily: FONT_STACKS.body,
            opacity: Math.min(1, cardEnter),
            transform: `translateY(${interpolate(cardEnter, [0, 1], [24, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }).toFixed(2)}px)`,
          }}
        >
          {/* Left Column: Benchmark Paradox */}
          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: 24,
              padding: 40,
              borderRadius: 36,
              backgroundColor: theme.surface.background,
              border: `1.5px solid ${theme.surface.border}`,
              borderTop: `2px solid ${theme.surface.topSpecularBorder}`,
              boxShadow: theme.surface.shadow,
              boxSizing: "border-box",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <span
                style={{
                  fontSize: 36,
                  fontWeight: 700,
                  color: theme.ink.primary,
                }}
              >
                实验反常：同一套旧编排框架的收益反转
              </span>
              <span
                style={{
                  fontFamily: FONT_STACKS.mono,
                  fontSize: 24,
                  fontWeight: 700,
                  color: theme.accents.vermilion,
                }}
              >
                BENCHMARK DELTA
              </span>
            </div>

            <div style={{ zoom: 1.32 }}>
              <DataStage
                tone={tone}
                mode="bars"
                startFrame={Math.max(20, dropAt - 30)}
                durationFrames={45}
                title="复杂任务通过率对照（示意量级）"
                items={[
                  {
                    label: "弱基座模型（裸跑）",
                    value: 38,
                    unit: "%",
                    accent: theme.ink.muted,
                  },
                  {
                    label: "弱基座 + 复杂编排 Harness",
                    value: 54,
                    unit: "% (+16%)",
                    accent: theme.accents.emerald,
                  },
                  {
                    label: "旗舰推理模型（Minimal 裸跑）",
                    value: 81,
                    unit: "%",
                    accent: theme.accents.cyan,
                  },
                  {
                    label: "旗舰推理模型 + 同一套旧 Harness",
                    value: 69,
                    unit: "% (-12% 退化)",
                    accent: theme.accents.vermilion,
                  },
                ]}
              />
            </div>

            <div
              style={{
                padding: "20px 26px",
                borderRadius: 20,
                backgroundColor: "rgba(224, 90, 58, 0.12)",
                border: `1px solid ${theme.accents.vermilion}`,
                fontSize: 28,
                lineHeight: 1.4,
                color: theme.ink.secondary,
              }}
            >
              表面现象：弱模型靠框架“提分”，强模型套上同一套框架却出现显著退化。
            </div>
          </div>

          {/* Right Column: Cognitive Paradox Topology */}
          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: 24,
              padding: 40,
              borderRadius: 36,
              backgroundColor: theme.surface.background,
              border: `1.5px solid ${theme.surface.border}`,
              borderTop: `2px solid ${theme.surface.topSpecularBorder}`,
              boxShadow: theme.surface.shadow,
              boxSizing: "border-box",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <span
                style={{
                  fontSize: 36,
                  fontWeight: 700,
                  color: theme.ink.primary,
                }}
              >
                现实矛盾：Bitter Lesson 推论与生产现实冲突
              </span>
              <span
                style={{
                  fontFamily: FONT_STACKS.mono,
                  fontSize: 24,
                  fontWeight: 700,
                  color: theme.accents.amber,
                }}
              >
                PARADOX SPLIT
              </span>
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                flex: 1,
              }}
            >
              <div style={{ zoom: 1.05 }}>
                <TopologyFlow
                  tone={tone}
                  activeNodeId={activeTopoNode}
                  nodes={[
                    {
                      id: "strong-model",
                      label: "旗舰推理大模型",
                      sublabel: "原生全局规划与长程推理",
                      x: 520,
                      y: 100,
                      status: "active",
                    },
                    {
                      id: "legacy-harness",
                      label: "旧式编排脚手架",
                      sublabel: "硬编码流程 · 冗余模板",
                      x: 240,
                      y: 295,
                      status: "warn",
                    },
                    {
                      id: "bitter-lesson",
                      label: "直觉推论：负收益",
                      sublabel: "脚手架终将被模型吞噬",
                      x: 240,
                      y: 490,
                      status: "warn",
                    },
                    {
                      id: "coding-agent",
                      label: "生产级编码智能体",
                      sublabel: "沙盒 · 编译器 · 压缩总线",
                      x: 800,
                      y: 390,
                      status: "success",
                    },
                  ]}
                  edges={[
                    {
                      from: "strong-model",
                      to: "legacy-harness",
                      label: "约束冲突",
                      startFrame: Math.max(15, dropAt - 20),
                      pulse: true,
                    },
                    {
                      from: "legacy-harness",
                      to: "bitter-lesson",
                      label: "掉分误判",
                      startFrame: Math.max(30, bitterAt - 20),
                    },
                    {
                      from: "strong-model",
                      to: "coding-agent",
                      label: "精密底座放大",
                      startFrame: Math.max(45, codingAt - 30),
                      pulse: true,
                    },
                  ]}
                />
              </div>
            </div>

            <div
              style={{
                padding: "20px 26px",
                borderRadius: 20,
                backgroundColor: "rgba(52, 211, 153, 0.12)",
                border: `1px solid ${theme.accents.emerald}`,
                fontSize: 28,
                lineHeight: 1.4,
                color: theme.ink.primary,
                opacity: insightReveal,
              }}
            >
              关键反例：顶尖生产级编码 Agent 外围工程并未消失，反而变得比过去更加精密。
            </div>
          </div>
        </div>
      </CameraRig>
    </StageCanvas>
  );
};
