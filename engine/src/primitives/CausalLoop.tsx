import React from "react";
import { evolvePath } from "@remotion/paths";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { ToneMode } from "../schema/index.js";
import { FONT_STACKS, SPRING_PRESETS, getTheme } from "../theme/index.js";

export type CausalLoopNode = {
  id: string;
  label: string;
  polarity?: "+" | "-";
};

export type CausalLoopProps = {
  title: string;
  nodes: CausalLoopNode[];
  polarity: "reinforcing" | "balancing";
  startFrame?: number;
  activeIndex?: number;
  tone?: ToneMode;
};

const LOOP_SIZE = 760;
const CENTER = LOOP_SIZE / 2;
const RADIUS = 250;

export const CausalLoop: React.FC<CausalLoopProps> = ({
  title,
  nodes,
  polarity,
  startFrame = 0,
  activeIndex,
  tone = "dark",
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = getTheme(tone);

  const count = Math.max(1, nodes.length);
  const loopAccent =
    polarity === "reinforcing" ? theme.accents.vermilion : theme.accents.cyan;

  const badgeEnter = spring({
    frame: Math.max(0, frame - startFrame),
    fps,
    config: SPRING_PRESETS.crisp,
  });

  return (
    <div
      style={{
        position: "relative",
        width: LOOP_SIZE,
        height: LOOP_SIZE,
        fontFamily: FONT_STACKS.body,
      }}
    >
      <svg
        width={LOOP_SIZE}
        height={LOOP_SIZE}
        viewBox={`0 0 ${LOOP_SIZE} ${LOOP_SIZE}`}
        style={{ position: "absolute", inset: 0 }}
      >
        <defs>
          <marker
            id={`causal-arrow-${tone}-${polarity}`}
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto"
          >
            <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill={loopAccent} />
          </marker>
        </defs>

        <circle
          cx={CENTER}
          cy={CENTER}
          r={RADIUS}
          fill="none"
          stroke={theme.ink.muted}
          strokeOpacity={0.16}
          strokeWidth={2}
          strokeDasharray="6 8"
        />

        {nodes.map((node, i) => {
          const angle0 = -Math.PI / 2 + (i / count) * 2 * Math.PI + 0.24;
          const angle1 =
            -Math.PI / 2 + ((i + 1) / count) * 2 * Math.PI - 0.24;

          const x0 = CENTER + RADIUS * Math.cos(angle0);
          const y0 = CENTER + RADIUS * Math.sin(angle0);
          const x1 = CENTER + RADIUS * Math.cos(angle1);
          const y1 = CENTER + RADIUS * Math.sin(angle1);

          const arcSweep = angle1 > angle0 ? 1 : 0;
          const d = `M ${x0.toFixed(1)} ${y0.toFixed(1)} A ${RADIUS} ${RADIUS} 0 0 ${arcSweep} ${x1.toFixed(1)} ${y1.toFixed(1)}`;

          const arcDelay = startFrame + i * 8;
          const arcProg = interpolate(
            frame,
            [arcDelay, arcDelay + 22],
            [0, 1],
            { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
          );
          const evolved = evolvePath(arcProg, d);

          const midAngle = (angle0 + angle1) / 2;
          const signR = RADIUS + 28;
          const sx = CENTER + signR * Math.cos(midAngle);
          const sy = CENTER + signR * Math.sin(midAngle);

          return (
            <g key={`arc-${node.id}-${i}`}>
              {arcProg > 0.01 && (
                <path
                  d={d}
                  fill="none"
                  stroke={loopAccent}
                  strokeWidth={3.2}
                  strokeLinecap="round"
                  strokeDasharray={evolved.strokeDasharray}
                  strokeDashoffset={evolved.strokeDashoffset}
                  markerEnd={
                    arcProg > 0.9
                      ? `url(#causal-arrow-${tone}-${polarity})`
                      : undefined
                  }
                />
              )}
              {node.polarity && arcProg > 0.5 && (
                <g
                  opacity={interpolate(arcProg, [0.5, 0.9], [0, 1], {
                    extrapolateLeft: "clamp",
                    extrapolateRight: "clamp",
                  })}
                >
                  <circle
                    cx={sx}
                    cy={sy}
                    r={14}
                    fill={theme.surface.elevatedBackground}
                    stroke={
                      node.polarity === "+"
                        ? theme.accents.emerald
                        : theme.accents.amber
                    }
                    strokeWidth={1.5}
                  />
                  <text
                    x={sx}
                    y={sy + 5}
                    textAnchor="middle"
                    fontSize={16}
                    fontWeight={800}
                    fontFamily={FONT_STACKS.mono}
                    fill={
                      node.polarity === "+"
                        ? theme.accents.emerald
                        : theme.accents.amber
                    }
                  >
                    {node.polarity}
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </svg>

      {/* Center Thesis Badge */}
      <div
        style={{
          position: "absolute",
          left: CENTER - 115,
          top: CENTER - 72,
          width: 230,
          minHeight: 144,
          padding: "18px 20px",
          boxSizing: "border-box",
          borderRadius: 24,
          backgroundColor: theme.surface.elevatedBackground,
          border: `1.5px solid ${loopAccent}`,
          boxShadow: theme.surface.shadow,
          backdropFilter: theme.surface.backdropBlur,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          gap: 8,
          opacity: Math.min(1, badgeEnter),
          transform: `scale(${interpolate(badgeEnter, [0, 1], [0.88, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }).toFixed(3)})`,
        }}
      >
        <span
          style={{
            fontSize: 13,
            fontWeight: 700,
            letterSpacing: "0.06em",
            color: loopAccent,
            fontFamily: FONT_STACKS.mono,
          }}
        >
          {polarity === "reinforcing" ? "R · 增强回路" : "B · 调节回路"}
        </span>
        <span
          style={{
            fontSize: 20,
            fontWeight: 700,
            lineHeight: 1.3,
            color: theme.ink.primary,
          }}
        >
          {title}
        </span>
      </div>

      {/* Perimeter Nodes */}
      {nodes.map((node, i) => {
        const angle = -Math.PI / 2 + (i / count) * 2 * Math.PI;
        const nx = CENTER + RADIUS * Math.cos(angle);
        const ny = CENTER + RADIUS * Math.sin(angle);
        const isActive = activeIndex === i;

        const enter = spring({
          frame: Math.max(0, frame - (startFrame + i * 5)),
          fps,
          config: SPRING_PRESETS.snappy,
        });

        return (
          <div
            key={node.id}
            style={{
              position: "absolute",
              left: nx - 104,
              top: ny - 36,
              width: 208,
              minHeight: 72,
              padding: "12px 16px",
              boxSizing: "border-box",
              borderRadius: 16,
              backgroundColor: theme.surface.background,
              border: `1.5px solid ${isActive ? loopAccent : theme.surface.border}`,
              boxShadow: isActive
                ? `${theme.surface.shadow}, 0 0 0 3px ${loopAccent}33`
                : theme.surface.shadow,
              backdropFilter: theme.surface.backdropBlur,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              textAlign: "center",
              opacity: Math.min(1, enter),
              transform: `scale(${interpolate(
                enter,
                [0, 1],
                [0.9, isActive ? 1.05 : 1],
                { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
              ).toFixed(3)})`,
            }}
          >
            <span
              style={{
                fontSize: 16,
                fontWeight: 700,
                lineHeight: 1.3,
                color: theme.ink.primary,
              }}
            >
              {node.label}
            </span>
          </div>
        );
      })}
    </div>
  );
};
