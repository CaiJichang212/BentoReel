import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CameraRig,
  CausalLoop,
  CodeAndFormulaBlock,
  DataStage,
  FONT_STACKS,
  KineticTypography,
  MotionSfx,
  SPRING_PRESETS,
  StageCanvas,
  getTheme,
  useAnchorFrame,
  type SceneProps,
} from "@bentoreel/engine";

export const Ch04ContractualLeverage: React.FC<SceneProps> = ({ tone }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = getTheme(tone);

  const p95At = useAnchorFrame("百分之九十五", 720);
  const p36At = p95At + 360;
  const sandboxAt = useAnchorFrame("沙盒隔离", 1680);
  const astAt = useAnchorFrame("抽象语法树", 2100);
  const loopAt = astAt + 240;
  const leverAt = useAnchorFrame("超线性杠杆", 3300);

  const cardEnter = spring({
    frame: Math.max(0, frame - 16),
    fps,
    config: SPRING_PRESETS.crisp,
  });

  const activeLoopIdx =
    frame >= leverAt
      ? 4
      : frame >= loopAt
        ? 3
        : frame >= astAt
          ? 2
          : frame >= sandboxAt
            ? 1
            : 0;

  return (
    <StageCanvas tone={tone} showGrid>
      <MotionSfx at={0} kind="chapter" volume={0.32} />
      <MotionSfx at={p36At} kind="tactile" volume={0.32} />
      <MotionSfx at={loopAt} kind="glass" volume={0.32} />
      <MotionSfx at={leverAt} kind="tactile" volume={0.3} />

      {/* Fixed Stationary Editorial Header */}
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
            alignSelf: "flex-start",
            padding: "6px 16px",
            borderRadius: 999,
            backgroundColor: theme.surface.elevatedBackground,
            border: `1.5px solid ${theme.accents.emerald}`,
            fontFamily: FONT_STACKS.mono,
            fontSize: 15,
            fontWeight: 700,
            letterSpacing: "0.06em",
            color: theme.accents.emerald,
          }}
        >
          CH 04 · SUPERLINEAR CONTRACTUAL LEVERAGE
        </div>

        <KineticTypography
          tone={tone}
          startFrame={8}
          fontSize={46}
          lines={[
            {
              text: "正收益真相：误差累乘约束 × 确定性自愈闭环",
              highlightWords: ["误差累乘", "确定性自愈闭环"],
              weight: 800,
            },
          ]}
        />
      </div>

      <CameraRig
        keyframes={[
          { frame: 0, x: 1920, y: 1080, zoom: 1.0, preset: "cinematic" },
          { frame: p95At, x: 1520, y: 940, zoom: 1.28, preset: "crisp" },
          { frame: sandboxAt, x: 2320, y: 940, zoom: 1.28, preset: "crisp" },
          { frame: leverAt, x: 1920, y: 1080, zoom: 1.0, preset: "cinematic" },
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
          }}
        >
          {/* Left: Exponential Compounding Error Decay */}
          <div
            style={{
              flex: 1,
              padding: 40,
              borderRadius: 36,
              backgroundColor: theme.surface.background,
              border: `1.5px solid ${theme.surface.border}`,
              boxShadow: theme.surface.shadow,
              boxSizing: "border-box",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: 20,
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <span
                style={{
                  fontFamily: FONT_STACKS.mono,
                  fontSize: 24,
                  fontWeight: 700,
                  color: theme.accents.vermilion,
                }}
              >
                PHYSICAL CONSTRAINT · 长链乘数定律
              </span>
              <span style={{ fontSize: 38, fontWeight: 800, color: theme.ink.primary }}>
                单步 95% 精度 × 20 步 = 35.8% 成功率
              </span>
            </div>

            <div style={{ zoom: 1.28 }}>
              <DataStage
                tone={tone}
                mode="line"
                title="无外部校验长链的端到端成功率塌缩 (p = 0.95)"
                startFrame={Math.max(25, p95At - 40)}
                durationFrames={75}
                items={[
                  { label: "1 步", value: 95.0, unit: "%", accent: theme.accents.cyan },
                  { label: "5 步", value: 77.4, unit: "%", accent: theme.accents.cyan },
                  { label: "10 步", value: 59.9, unit: "%", accent: theme.accents.amber },
                  { label: "15 步", value: 46.3, unit: "%", accent: theme.accents.vermilion },
                  { label: "20 步", value: 35.8, unit: "%", accent: theme.accents.vermilion },
                ]}
              />
            </div>

            <div style={{ zoom: 1.22 }}>
              <CodeAndFormulaBlock
                tone={tone}
                title="blast_radius_and_reliability.math"
                language="LAW"
                startFrame={Math.max(35, p36At - 40)}
                activeLines={[1, 2]}
                code={[
                  "P_open_loop(k=20) = 0.95 ^ 20 = 35.8%   // 无校验长链必崩",
                  "BlastRadius(C)    ~ Calls/min * MutScope // 强模型破坏半径指数放大",
                ].join("\n")}
              />
            </div>
          </div>

          {/* Right: Deterministic Verification Feedback Loop */}
          <div
            style={{
              flex: 1,
              padding: 40,
              borderRadius: 36,
              backgroundColor: theme.surface.background,
              border: `1.5px solid ${theme.surface.border}`,
              boxShadow: theme.surface.shadow,
              boxSizing: "border-box",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: 16,
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <span
                style={{
                  fontFamily: FONT_STACKS.mono,
                  fontSize: 24,
                  fontWeight: 700,
                  color: theme.accents.emerald,
                }}
              >
                SUPERLINEAR AMPLIFIER · 确定性反馈闭环
              </span>
              <span style={{ fontSize: 38, fontWeight: 800, color: theme.ink.primary }}>
                门禁报错 + 强模型自愈 = 超线性收敛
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
              <div style={{ zoom: 0.95 }}>
                <CausalLoop
                  tone={tone}
                  title="契约性验证闭环"
                  polarity="balancing"
                  startFrame={Math.max(25, sandboxAt - 120)}
                  activeIndex={activeLoopIdx}
                  nodes={[
                    { id: "act", label: "强模型生成动作", polarity: "+" },
                    { id: "sandbox", label: "沙盒物理隔离", polarity: "+" },
                    { id: "gate", label: "AST / 编译器 / 单测", polarity: "-" },
                    { id: "signal", label: "真实报错高信噪回传", polarity: "+" },
                    { id: "heal", label: "两步精准收敛修复", polarity: "+" },
                  ]}
                />
              </div>
            </div>

            <div
              style={{
                display: "flex",
                gap: 20,
                opacity: interpolate(frame, [loopAt, loopAt + 30], [0.45, 1], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                }),
              }}
            >
              <div
                style={{
                  flex: 1,
                  padding: "16px 20px",
                  borderRadius: 18,
                  backgroundColor: "rgba(224, 90, 58, 0.08)",
                  border: `1px solid ${theme.accents.vermilion}`,
                  fontSize: 24,
                  color: theme.ink.secondary,
                }}
              >
                弱模型读同一句报错：原地死循环
              </div>
              <div
                style={{
                  flex: 1,
                  padding: "16px 20px",
                  borderRadius: 18,
                  backgroundColor: "rgba(5, 150, 105, 0.1)",
                  border: `1.5px solid ${theme.accents.emerald}`,
                  fontSize: 24,
                  fontWeight: 700,
                  color: theme.accents.emerald,
                }}
              >
                强模型吸收确定性报错：两步收敛
              </div>
            </div>
          </div>
        </div>
      </CameraRig>
    </StageCanvas>
  );
};
