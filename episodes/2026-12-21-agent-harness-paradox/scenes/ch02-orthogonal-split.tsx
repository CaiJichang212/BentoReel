import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CameraRig,
  CodeAndFormulaBlock,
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

export const Ch02OrthogonalSplit: React.FC<SceneProps> = ({ tone }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = getTheme(tone);

  const splitAt = useAnchorFrame("截然相反", 120);
  const compAt = useAnchorFrame("补偿性脚手架", 390);
  const lockAt = useAnchorFrame("替弱模型思考", 820);
  const infraAt = useAnchorFrame("契约性基础设施", 1240);
  const brakeAt = useAnchorFrame("防抱死刹车", 1900);

  const leftEnter = spring({
    frame: Math.max(0, frame - 16),
    fps,
    config: SPRING_PRESETS.crisp,
  });

  const rightEnter = spring({
    frame: Math.max(0, frame - 28),
    fps,
    config: SPRING_PRESETS.crisp,
  });

  const activeCodeLines =
    frame >= lockAt ? [2, 3, 5, 6] : [1, 2, 3];

  const activeInfraNode =
    frame >= brakeAt
      ? "rollback"
      : frame >= infraAt + 200
        ? "test-gate"
        : "sandbox";

  return (
    <StageCanvas tone={tone} showGrid>
      <MotionSfx at={0} kind="chapter" volume={0.32} />
      <MotionSfx at={compAt} kind="tactile" volume={0.3} />
      <MotionSfx at={infraAt} kind="tactile" volume={0.3} />
      <MotionSfx at={brakeAt} kind="glass" volume={0.32} />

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
            alignItems: "center",
            alignSelf: "flex-start",
            padding: "6px 16px",
            borderRadius: 999,
            backgroundColor: theme.surface.elevatedBackground,
            border: `1.5px solid ${theme.accents.vermilion}`,
            fontFamily: FONT_STACKS.mono,
            fontSize: 15,
            fontWeight: 700,
            letterSpacing: "0.06em",
            color: theme.accents.vermilion,
          }}
        >
          CH 02 · ORTHOGONAL DECOMPOSITION
        </div>

        <KineticTypography
          tone={tone}
          startFrame={8}
          fontSize={46}
          lines={[
            {
              text: "一刀劈开 Agent Harness：拐杖 vs 刹车与仪表盘",
              highlightWords: ["拐杖", "刹车与仪表盘"],
              weight: 800,
            },
          ]}
        />
      </div>

      <CameraRig
        keyframes={[
          { frame: 0, x: 1920, y: 1080, zoom: 1.0, preset: "cinematic" },
          { frame: splitAt, x: 1920, y: 1060, zoom: 1.03, preset: "gentle" },
          { frame: compAt, x: 1520, y: 940, zoom: 1.28, preset: "crisp" },
          { frame: infraAt, x: 2320, y: 940, zoom: 1.28, preset: "crisp" },
          { frame: brakeAt, x: 1920, y: 1080, zoom: 1.0, preset: "cinematic" },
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
          {/* Left: Compensatory Scaffolding */}
          <div
            style={{
              flex: 1,
              padding: 40,
              borderRadius: 36,
              backgroundColor: theme.surface.background,
              border: `2px solid ${theme.accents.vermilion}`,
              boxShadow: theme.surface.shadow,
              boxSizing: "border-box",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: 20,
              opacity: Math.min(1, leftEnter),
              transform: `translateY(${interpolate(leftEnter, [0, 1], [20, 0], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              }).toFixed(2)}px)`,
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span
                  style={{
                    fontSize: 40,
                    fontWeight: 800,
                    color: theme.ink.primary,
                  }}
                >
                  A. 补偿性脚手架
                </span>
                <span
                  style={{
                    padding: "6px 18px",
                    borderRadius: 999,
                    backgroundColor: "rgba(224, 90, 58, 0.12)",
                    color: theme.accents.vermilion,
                    fontFamily: FONT_STACKS.mono,
                    fontSize: 22,
                    fontWeight: 700,
                  }}
                >
                  COMPENSATORY · 替模型思考
                </span>
              </div>

              <div style={{ fontSize: 28, color: theme.ink.secondary, lineHeight: 1.4 }}>
                本质动机：用人类先验替弱模型做微观认知决策，将推理路径逐帧锁死。
              </div>
            </div>

            <div style={{ zoom: 1.32 }}>
              <CodeAndFormulaBlock
                tone={tone}
                title="hardcoded_cognitive_scaffolding.py"
                language="PYTHON"
                startFrame={Math.max(10, compAt - 20)}
                activeLines={activeCodeLines}
                code={[
                  "# 1. 硬编码思考链 & 强制输出表格",
                  "prompt += MANDATORY_COT_SCHEMA_V4",
                  "# 2. 写死的线性状态机路由",
                  "next_step = STATIC_DAG_ROUTER[state]",
                  "# 3. 冗长 Few-Shot 补丁",
                  "context.prepend(LEGACY_FEW_SHOT_8K)",
                ].join("\n")}
              />
            </div>

            <div
              style={{
                padding: "18px 24px",
                borderRadius: 18,
                backgroundColor: "rgba(224, 90, 58, 0.08)",
                borderLeft: `6px solid ${theme.accents.vermilion}`,
                fontSize: 28,
                fontWeight: 700,
                color: theme.accents.vermilion,
              }}
            >
              模型越强 → 木头拐杖越绊倒奔跑者（负收益）
            </div>
          </div>

          {/* Right: Contractual Infrastructure */}
          <div
            style={{
              flex: 1,
              padding: 40,
              borderRadius: 36,
              backgroundColor: theme.surface.background,
              border: `2px solid ${theme.accents.cyan}`,
              boxShadow: theme.surface.shadow,
              boxSizing: "border-box",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: 20,
              opacity: Math.min(1, rightEnter),
              transform: `translateY(${interpolate(rightEnter, [0, 1], [20, 0], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              }).toFixed(2)}px)`,
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span
                  style={{
                    fontSize: 40,
                    fontWeight: 800,
                    color: theme.ink.primary,
                  }}
                >
                  B. 契约性基础设施
                </span>
                <span
                  style={{
                    padding: "6px 18px",
                    borderRadius: 999,
                    backgroundColor: "rgba(2, 132, 199, 0.12)",
                    color: theme.accents.cyan,
                    fontFamily: FONT_STACKS.mono,
                    fontSize: 22,
                    fontWeight: 700,
                  }}
                >
                  CONTRACTUAL · 定边界与验证
                </span>
              </div>

              <div style={{ fontSize: 28, color: theme.ink.secondary, lineHeight: 1.4 }}>
                本质动机：不替模型思考，而是提供不可逆物理边界、并发契约与真实反馈。
              </div>
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
              }}
            >
              <div style={{ zoom: 1.15 }}>
                <TopologyFlow
                  tone={tone}
                  activeNodeId={activeInfraNode}
                  nodes={[
                    {
                      id: "sandbox",
                      label: "物理沙盒隔离",
                      sublabel: "权限边界与资源限额",
                      x: 240,
                      y: 120,
                      status: "active",
                    },
                    {
                      id: "context-bus",
                      label: "上下文压缩总线",
                      sublabel: "高信噪比状态传递",
                      x: 760,
                      y: 120,
                      status: "active",
                    },
                    {
                      id: "test-gate",
                      label: "确定性门禁校验",
                      sublabel: "AST · 编译器 · 单元测试",
                      x: 240,
                      y: 340,
                      status: "success",
                    },
                    {
                      id: "rollback",
                      label: "并发协议与回滚",
                      sublabel: "原子事务 · 零灾难恢复",
                      x: 760,
                      y: 340,
                      status: "success",
                    },
                  ]}
                  edges={[
                    {
                      from: "sandbox",
                      to: "test-gate",
                      label: "执行校验",
                      startFrame: Math.max(20, infraAt - 20),
                      pulse: true,
                    },
                    {
                      from: "context-bus",
                      to: "rollback",
                      label: "状态契约",
                      startFrame: Math.max(35, infraAt + 40),
                      pulse: true,
                    },
                    {
                      from: "test-gate",
                      to: "rollback",
                      label: "失败回退",
                      startFrame: Math.max(50, brakeAt - 40),
                    },
                  ]}
                />
              </div>
            </div>

            <div
              style={{
                padding: "18px 24px",
                borderRadius: 18,
                backgroundColor: "rgba(5, 150, 105, 0.1)",
                borderLeft: `6px solid ${theme.accents.emerald}`,
                fontSize: 28,
                fontWeight: 700,
                color: theme.accents.emerald,
              }}
            >
              模型越强 → 跑车 ABS 刹车与仪表盘越关键（超线性正收益）
            </div>
          </div>
        </div>
      </CameraRig>
    </StageCanvas>
  );
};
