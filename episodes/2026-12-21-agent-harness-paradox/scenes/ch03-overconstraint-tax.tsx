import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CameraRig,
  CodeAndFormulaBlock,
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

export const Ch03OverconstraintTax: React.FC<SceneProps> = ({ tone }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = getTheme(tone);

  const lockAt = useAnchorFrame("策略锁死", 420);
  const taxAt = useAnchorFrame("上下文税", 1180);
  const oodAt = useAnchorFrame("分布外干扰", 1900);
  const driftAt = oodAt + 360;

  const card1 = spring({
    frame: Math.max(0, frame - 14),
    fps,
    config: SPRING_PRESETS.crisp,
  });
  const card2 = spring({
    frame: Math.max(0, frame - 24),
    fps,
    config: SPRING_PRESETS.crisp,
  });
  const card3 = spring({
    frame: Math.max(0, frame - 34),
    fps,
    config: SPRING_PRESETS.crisp,
  });

  return (
    <StageCanvas tone={tone} showGrid>
      <MotionSfx at={0} kind="chapter" volume={0.34} />
      <MotionSfx at={lockAt} kind="tactile" volume={0.32} />
      <MotionSfx at={taxAt} kind="tactile" volume={0.32} />
      <MotionSfx at={oodAt} kind="whoosh" volume={0.32} />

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
            border: `1.5px solid ${theme.accents.amber}`,
            fontFamily: FONT_STACKS.mono,
            fontSize: 15,
            fontWeight: 700,
            letterSpacing: "0.06em",
            color: theme.accents.amber,
          }}
        >
          CH 03 · ANATOMY OF NEGATIVE RETURN
        </div>

        <KineticTypography
          tone={tone}
          startFrame={8}
          fontSize={46}
          lines={[
            {
              text: "越加脚手架越蠢：补偿性组件的三大反噬机制",
              highlightWords: ["三大反噬"],
              weight: 800,
            },
          ]}
        />
      </div>

      <CameraRig
        keyframes={[
          { frame: 0, x: 1920, y: 1080, zoom: 1.0, preset: "cinematic" },
          { frame: lockAt, x: 1520, y: 940, zoom: 1.28, preset: "crisp" },
          { frame: taxAt, x: 1920, y: 940, zoom: 1.28, preset: "crisp" },
          { frame: oodAt, x: 2320, y: 940, zoom: 1.28, preset: "crisp" },
          { frame: driftAt, x: 1920, y: 1080, zoom: 1.0, preset: "cinematic" },
        ]}
      >
        <div
          style={{
            position: "absolute",
            left: 180,
            top: 470,
            width: 3480,
            height: 1100,
            display: "flex",
            flexDirection: "row",
            gap: 44,
            alignItems: "stretch",
            fontFamily: FONT_STACKS.body,
          }}
        >
          {/* Pillar 1: Policy Lock-in */}
          <div
            style={{
              flex: 1,
              padding: 36,
              borderRadius: 34,
              backgroundColor: theme.surface.background,
              border: `1.5px solid ${frame >= lockAt && frame < taxAt ? theme.accents.vermilion : theme.surface.border}`,
              boxShadow: theme.surface.shadow,
              boxSizing: "border-box",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: 18,
              opacity: Math.min(1, card1),
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <span
                style={{
                  fontFamily: FONT_STACKS.mono,
                  fontSize: 24,
                  fontWeight: 700,
                  color: theme.accents.vermilion,
                }}
              >
                01 · POLICY LOCK-IN
              </span>
              <span style={{ fontSize: 38, fontWeight: 800, color: theme.ink.primary }}>
                策略锁死：切断全局规划
              </span>
              <span style={{ fontSize: 25, color: theme.ink.secondary, lineHeight: 1.4 }}>
                静态 DAG 路由强迫模型走窄路，剥夺其原生试错与回溯能力。
              </span>
            </div>

            <div style={{ display: "flex", justifyContent: "center" }}>
              <div style={{ zoom: 0.96 }}>
                <TopologyFlow
                  tone={tone}
                  activeNodeId="dag-gate"
                  nodes={[
                    {
                      id: "planner",
                      label: "原生全局搜索",
                      sublabel: "动态规划与回溯",
                      x: 420,
                      y: 95,
                      status: "active",
                    },
                    {
                      id: "dag-gate",
                      label: "硬编码 DAG 路由",
                      sublabel: "强制单向状态转移",
                      x: 420,
                      y: 265,
                      status: "warn",
                    },
                    {
                      id: "suboptimal",
                      label: "剪断最优解法",
                      sublabel: "陷入局部预设死路",
                      x: 420,
                      y: 435,
                      status: "warn",
                    },
                  ]}
                  edges={[
                    {
                      from: "planner",
                      to: "dag-gate",
                      label: "强制截断",
                      startFrame: Math.max(15, lockAt - 40),
                      pulse: true,
                    },
                    {
                      from: "dag-gate",
                      to: "suboptimal",
                      label: "无法回溯",
                      startFrame: Math.max(30, lockAt),
                    },
                  ]}
                />
              </div>
            </div>
          </div>

          {/* Pillar 2: Context Tax */}
          <div
            style={{
              flex: 1,
              padding: 36,
              borderRadius: 34,
              backgroundColor: theme.surface.background,
              border: `1.5px solid ${frame >= taxAt && frame < oodAt ? theme.accents.amber : theme.surface.border}`,
              boxShadow: theme.surface.shadow,
              boxSizing: "border-box",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: 18,
              opacity: Math.min(1, card2),
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <span
                style={{
                  fontFamily: FONT_STACKS.mono,
                  fontSize: 24,
                  fontWeight: 700,
                  color: theme.accents.amber,
                }}
              >
                02 · CONTEXT TAX
              </span>
              <span style={{ fontSize: 38, fontWeight: 800, color: theme.ink.primary }}>
                上下文税：淹没真实信号
              </span>
              <span style={{ fontSize: 25, color: theme.ink.secondary, lineHeight: 1.4 }}>
                万字人设与过时补丁持续挤占注意力预算，真正关键报错被稀释。
              </span>
            </div>

            <div style={{ zoom: 1.2 }}>
              <DataStage
                tone={tone}
                mode="bars"
                startFrame={Math.max(20, taxAt - 30)}
                durationFrames={40}
                title="注意力预算占用结构"
                items={[
                  {
                    label: "僵化人设 & 约束补丁",
                    value: 46,
                    unit: "% 噪声",
                    accent: theme.accents.vermilion,
                  },
                  {
                    label: "过时 Few-Shot 模板",
                    value: 31,
                    unit: "% 冗余",
                    accent: theme.accents.amber,
                  },
                  {
                    label: "真实代码与报错信号",
                    value: 23,
                    unit: "% 有效信号",
                    accent: theme.accents.cyan,
                  },
                ]}
              />
            </div>

            <div
              style={{
                padding: "16px 22px",
                borderRadius: 18,
                backgroundColor: "rgba(251, 191, 36, 0.1)",
                border: `1px solid ${theme.accents.amber}`,
                fontSize: 25,
                color: theme.ink.primary,
              }}
            >
              信噪比公式：SNR 随冗余 Prompt 体积呈反比下跌
            </div>
          </div>

          {/* Pillar 3: OOD Interference */}
          <div
            style={{
              flex: 1,
              padding: 36,
              borderRadius: 34,
              backgroundColor: theme.surface.background,
              border: `1.5px solid ${frame >= oodAt ? theme.accents.cyan : theme.surface.border}`,
              boxShadow: theme.surface.shadow,
              boxSizing: "border-box",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: 18,
              opacity: Math.min(1, card3),
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <span
                style={{
                  fontFamily: FONT_STACKS.mono,
                  fontSize: 24,
                  fontWeight: 700,
                  color: theme.accents.cyan,
                }}
              >
                03 · OOD INTERFERENCE
              </span>
              <span style={{ fontSize: 38, fontWeight: 800, color: theme.ink.primary }}>
                分布外干扰：高熵漂移
              </span>
              <span style={{ fontSize: 25, color: theme.ink.secondary, lineHeight: 1.4 }}>
                强制填充人类发明的思维表格，打断隐空间里连贯收敛的推理流。
              </span>
            </div>

            <div style={{ zoom: 1.2 }}>
              <CodeAndFormulaBlock
                tone={tone}
                title="forced_reasoning_disruption.json"
                language="SCHEMA"
                startFrame={Math.max(20, oodAt - 30)}
                activeLines={frame >= driftAt ? [4, 5, 6] : [1, 2, 3]}
                code={[
                  "// 强迫模型先填表再调用工具",
                  "{ \"thought_summary\": \"...\",",
                  "  \"confidence_1_to_10\": 7,",
                  "  \"mandatory_checklist\": [...],",
                  "  // 隐式推理流被强行切碎",
                  "  \"tool_call\": \"高熵漂移误差\" }",
                ].join("\n")}
              />
            </div>

            <div
              style={{
                padding: "16px 22px",
                borderRadius: 18,
                backgroundColor: "rgba(56, 189, 248, 0.1)",
                border: `1px solid ${theme.accents.cyan}`,
                fontSize: 25,
                color: theme.ink.primary,
                opacity: interpolate(frame, [oodAt, oodAt + 30], [0.4, 1], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                }),
              }}
            >
              结果：原本一步收敛的推理被拆成多轮分布外漂移
            </div>
          </div>
        </div>
      </CameraRig>
    </StageCanvas>
  );
};
