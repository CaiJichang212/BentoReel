import React from "react";
import { evolvePath } from "@remotion/paths";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CameraRig,
  FONT_STACKS,
  KineticTypography,
  MotionSfx,
  SPRING_PRESETS,
  StageCanvas,
  getTheme,
  useAnchorFrame,
  type SceneProps,
} from "@bentoreel/engine";

const COMPENSATORY_PATH =
  "M 140 250 C 360 205, 560 230, 740 335 C 920 440, 1180 545, 1460 590";
const CONTRACTUAL_PATH =
  "M 140 325 C 380 305, 620 260, 820 190 C 1040 110, 1260 60, 1460 35";

export const Ch05MinimalBoundary: React.FC<SceneProps> = ({ tone }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = getTheme(tone);

  const zeroAt = useAnchorFrame("跌破零轴", 640);
  const slopeAt = zeroAt + 220;
  const boundaryAt = useAnchorFrame("失效边界", 1280);
  const ruleAt = useAnchorFrame("黄金法则", 2250);
  const truthAt = ruleAt + 420;

  const compProg = interpolate(
    frame,
    [0, Math.max(180, zeroAt + 60)],
    [0.12, 1],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );
  const infraProg = interpolate(
    frame,
    [15, Math.max(240, slopeAt + 60)],
    [0.08, 1],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  const evolvedComp = evolvePath(compProg, COMPENSATORY_PATH);
  const evolvedInfra = evolvePath(infraProg, CONTRACTUAL_PATH);

  const rule1 = spring({
    frame: Math.max(0, frame - 18),
    fps,
    config: SPRING_PRESETS.crisp,
  });
  const rule2 = spring({
    frame: Math.max(0, frame - 30),
    fps,
    config: SPRING_PRESETS.crisp,
  });
  const rule3 = spring({
    frame: Math.max(0, frame - 42),
    fps,
    config: SPRING_PRESETS.crisp,
  });

  return (
    <StageCanvas tone={tone} showGrid>
      <MotionSfx at={0} kind="chapter" volume={0.34} />
      <MotionSfx at={zeroAt} kind="tactile" volume={0.32} />
      <MotionSfx at={boundaryAt} kind="whoosh" volume={0.3} />
      <MotionSfx at={ruleAt} kind="glass" volume={0.34} />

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
            border: `1.5px solid ${theme.accents.cyan}`,
            fontFamily: FONT_STACKS.mono,
            fontSize: 15,
            fontWeight: 700,
            letterSpacing: "0.06em",
            color: theme.accents.cyan,
          }}
        >
          CH 05 · SECOND-ORDER PHASE BOUNDARY
        </div>

        <KineticTypography
          tone={tone}
          startFrame={8}
          fontSize={46}
          lines={[
            {
              text: "演化相图与工程铁律：收敛到 Minimal Necessary Harness",
              highlightWords: ["Minimal Necessary Harness"],
              weight: 800,
            },
          ]}
        />
      </div>

      <CameraRig
        keyframes={[
          { frame: 0, x: 1920, y: 1080, zoom: 1.0, preset: "cinematic" },
          { frame: zeroAt, x: 1520, y: 940, zoom: 1.28, preset: "crisp" },
          { frame: boundaryAt, x: 1920, y: 1060, zoom: 1.04, preset: "gentle" },
          { frame: ruleAt, x: 2320, y: 940, zoom: 1.28, preset: "crisp" },
          { frame: truthAt, x: 1920, y: 1080, zoom: 1.0, preset: "cinematic" },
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
          }}
        >
          {/* Left: Phase Bifurcation Curve */}
          <div
            style={{
              flex: 1.2,
              padding: 40,
              borderRadius: 36,
              backgroundColor: theme.surface.background,
              border: `1.5px solid ${theme.surface.border}`,
              borderTop: `2px solid ${theme.surface.topSpecularBorder}`,
              boxShadow: theme.surface.shadow,
              boxSizing: "border-box",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: 18,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <span style={{ fontSize: 36, fontWeight: 800, color: theme.ink.primary }}>
                净收益 ΔU 随基座能力 C 的分化曲线
              </span>
              <span
                style={{
                  fontFamily: FONT_STACKS.mono,
                  fontSize: 22,
                  fontWeight: 700,
                  color: theme.accents.amber,
                }}
              >
                PHASE BIFURCATION
              </span>
            </div>

            <svg
              width="100%"
              viewBox="0 0 1600 660"
              style={{ display: "block", overflow: "visible" }}
            >
              <line
                x1={120}
                y1={335}
                x2={1500}
                y2={335}
                stroke={theme.ink.muted}
                strokeWidth={2.5}
                strokeDasharray="10 10"
              />
              <text
                x={120}
                y={318}
                fontSize={22}
                fontFamily={FONT_STACKS.mono}
                fill={theme.ink.muted}
              >
                ΔU = 0（正负收益分界线）
              </text>

              <line
                x1={140}
                y1={25}
                x2={140}
                y2={625}
                stroke={theme.ink.muted}
                strokeOpacity={0.5}
                strokeWidth={2}
              />
              <text
                x={160}
                y={48}
                fontSize={22}
                fontFamily={FONT_STACKS.mono}
                fill={theme.accents.emerald}
              >
                + 正收益（能力放大）
              </text>
              <text
                x={160}
                y={615}
                fontSize={22}
                fontFamily={FONT_STACKS.mono}
                fill={theme.accents.vermilion}
              >
                - 负收益（压制与噪声）
              </text>
              <text
                x={1320}
                y={375}
                fontSize={24}
                fontWeight={700}
                fontFamily={FONT_STACKS.mono}
                fill={theme.ink.secondary}
              >
                模型能力 C →
              </text>

              <line
                x1={740}
                y1={65}
                x2={740}
                y2={615}
                stroke={theme.accents.amber}
                strokeOpacity={0.55}
                strokeWidth={2}
                strokeDasharray="8 8"
              />
              <text
                x={740}
                y={45}
                textAnchor="middle"
                fontSize={22}
                fontWeight={700}
                fontFamily={FONT_STACKS.mono}
                fill={theme.accents.amber}
              >
                拐点 C*（原生规划超越人工规则）
              </text>

              {compProg > 0.01 && (
                <path
                  d={COMPENSATORY_PATH}
                  fill="none"
                  stroke={theme.accents.vermilion}
                  strokeWidth={7}
                  strokeLinecap="round"
                  strokeDasharray={evolvedComp.strokeDasharray}
                  strokeDashoffset={evolvedComp.strokeDashoffset}
                />
              )}
              {compProg > 0.85 && (
                <g>
                  <circle cx={740} cy={335} r={10} fill={theme.accents.vermilion} />
                  <text
                    x={1060}
                    y={555}
                    fontSize={26}
                    fontWeight={800}
                    fill={theme.accents.vermilion}
                  >
                    补偿性脚手架（∂U/∂C &lt; 0，跌破零轴）
                  </text>
                </g>
              )}

              {infraProg > 0.01 && (
                <path
                  d={CONTRACTUAL_PATH}
                  fill="none"
                  stroke={theme.accents.cyan}
                  strokeWidth={7}
                  strokeLinecap="round"
                  strokeDasharray={evolvedInfra.strokeDasharray}
                  strokeDashoffset={evolvedInfra.strokeDashoffset}
                />
              )}
              {infraProg > 0.85 && (
                <g>
                  <circle cx={1460} cy={35} r={10} fill={theme.accents.emerald} />
                  <text
                    x={960}
                    y={105}
                    fontSize={26}
                    fontWeight={800}
                    fill={theme.accents.cyan}
                  >
                    契约性底座（∂U/∂C &gt; 0，超线性拉升）
                  </text>
                </g>
              )}
            </svg>

            <div
              style={{
                display: "flex",
                gap: 20,
                opacity: interpolate(
                  frame,
                  [boundaryAt, boundaryAt + 30],
                  [0.45, 1],
                  { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
                ),
              }}
            >
              <div
                style={{
                  flex: 1,
                  padding: "16px 22px",
                  borderRadius: 18,
                  backgroundColor: "rgba(100, 116, 139, 0.14)",
                  border: `1px solid ${theme.ink.muted}`,
                  fontSize: 24,
                  color: theme.ink.secondary,
                }}
              >
                边界 A：封闭单轮数学/文本推演 → 零外环最优
              </div>
              <div
                style={{
                  flex: 1,
                  padding: "16px 22px",
                  borderRadius: 18,
                  backgroundColor: "rgba(56, 189, 248, 0.12)",
                  border: `1.5px solid ${theme.accents.cyan}`,
                  fontSize: 24,
                  fontWeight: 700,
                  color: theme.ink.primary,
                }}
              >
                边界 B：多步不可逆环境交互 → 必留最小必要护栏
              </div>
            </div>
          </div>

          {/* Right: 3 Golden Engineering Rules */}
          <div
            style={{
              flex: 0.85,
              padding: 40,
              borderRadius: 36,
              backgroundColor: theme.surface.background,
              border: `1.5px solid ${theme.surface.border}`,
              borderTop: `2px solid ${theme.surface.topSpecularBorder}`,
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
                  color: theme.accents.emerald,
                }}
              >
                ACTIONABLE HEURISTICS
              </span>
              <span style={{ fontSize: 38, fontWeight: 800, color: theme.ink.primary }}>
                下一代 Agent 架构三条铁律
              </span>
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 20,
                flex: 1,
                justifyContent: "center",
              }}
            >
              <div
                style={{
                  padding: "22px 26px",
                  borderRadius: 22,
                  backgroundColor: "rgba(224, 90, 58, 0.1)",
                  borderLeft: `8px solid ${theme.accents.vermilion}`,
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                  opacity: Math.min(1, rule1),
                }}
              >
                <span style={{ fontSize: 30, fontWeight: 800, color: theme.ink.primary }}>
                  01 · 删掉所有“替模型思考”的拐杖
                </span>
                <span style={{ fontSize: 24, color: theme.ink.secondary, lineHeight: 1.38 }}>
                  移除硬编码 CoT、静态 DAG 路由与万字 Few-Shot 补丁，释放原生全局搜索。
                </span>
              </div>

              <div
                style={{
                  padding: "22px 26px",
                  borderRadius: 22,
                  backgroundColor: "rgba(56, 189, 248, 0.1)",
                  borderLeft: `8px solid ${theme.accents.cyan}`,
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                  opacity: Math.min(1, rule2),
                }}
              >
                <span style={{ fontSize: 30, fontWeight: 800, color: theme.ink.primary }}>
                  02 · 死守“不可逆物理边界”护栏
                </span>
                <span style={{ fontSize: 24, color: theme.ink.secondary, lineHeight: 1.38 }}>
                  保留沙盒隔离、最小权限契约、上下文压缩总线与幂等事务回滚。
                </span>
              </div>

              <div
                style={{
                  padding: "22px 26px",
                  borderRadius: 22,
                  backgroundColor: "rgba(52, 211, 153, 0.12)",
                  borderLeft: `8px solid ${theme.accents.emerald}`,
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                  opacity: Math.min(1, rule3),
                }}
              >
                <span style={{ fontSize: 30, fontWeight: 800, color: theme.ink.primary }}>
                  03 · 把校验交给“代码级即时真相”
                </span>
                <span style={{ fontSize: 24, color: theme.ink.secondary, lineHeight: 1.38 }}>
                  用 AST 扫描、编译器与单元测试把高熵生成拉回确定性闭环，越强越放大。
                </span>
              </div>
            </div>
          </div>
        </div>
      </CameraRig>
    </StageCanvas>
  );
};
