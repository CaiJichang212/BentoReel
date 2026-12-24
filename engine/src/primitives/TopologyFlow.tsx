import React from "react";
import { evolvePath, getLength, getPointAtLength } from "@remotion/paths";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { ToneMode } from "../schema/index.js";
import { FONT_STACKS, SPRING_PRESETS, getTheme } from "../theme/index.js";

export type TopologyNode = {
  id: string;
  label: string;
  sublabel?: string;
  x: number;
  y: number;
  icon?: string;
  status?: "idle" | "active" | "warn" | "success";
};

export type TopologyEdge = {
  from: string;
  to: string;
  label?: string;
  startFrame?: number;
  pulse?: boolean;
};

export type TopologyFlowProps = {
  nodes: TopologyNode[];
  edges: TopologyEdge[];
  activeNodeId?: string;
  tone?: ToneMode;
};

const NODE_WIDTH = 240;
const NODE_HEIGHT = 96;

function buildEdgePath(from: TopologyNode, to: TopologyNode): {
  d: string;
  midX: number;
  midY: number;
} {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy) || 1;
  // Offset start/end slightly toward node boundary
  const padX = Math.sign(dx) * Math.min(Math.abs(dx) * 0.25, NODE_WIDTH * 0.42);
  const padY = Math.sign(dy) * Math.min(Math.abs(dy) * 0.25, NODE_HEIGHT * 0.42);
  const sx = from.x + (Math.abs(dx) >= Math.abs(dy) ? padX : 0);
  const sy = from.y + (Math.abs(dy) > Math.abs(dx) ? padY : 0);
  const ex = to.x - (Math.abs(dx) >= Math.abs(dy) ? padX : 0);
  const ey = to.y - (Math.abs(dy) > Math.abs(dx) ? padY : 0);

  const cx = (sx + ex) / 2 - (dy / dist) * Math.min(48, dist * 0.12);
  const cy = (sy + ey) / 2 + (dx / dist) * Math.min(48, dist * 0.12);
  const d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
  const midX = 0.25 * sx + 0.5 * cx + 0.25 * ex;
  const midY = 0.25 * sy + 0.5 * cy + 0.25 * ey;
  return { d, midX, midY };
}

export const TopologyFlow: React.FC<TopologyFlowProps> = ({
  nodes,
  edges,
  activeNodeId,
  tone = "dark",
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = getTheme(tone);

  const nodeMap = new Map<string, TopologyNode>();
  let maxX = 1280;
  let maxY = 720;
  for (const n of nodes) {
    nodeMap.set(n.id, n);
    maxX = Math.max(maxX, n.x + NODE_WIDTH / 2 + 48);
    maxY = Math.max(maxY, n.y + NODE_HEIGHT / 2 + 48);
  }

  const statusColor = (
    status: TopologyNode["status"],
    isSelected: boolean,
  ): string => {
    if (isSelected || status === "active") return theme.accents.cyan;
    if (status === "warn") return theme.accents.amber;
    if (status === "success") return theme.accents.emerald;
    return theme.ink.muted;
  };

  return (
    <div
      style={{
        position: "relative",
        width: maxX,
        height: maxY,
        fontFamily: FONT_STACKS.body,
      }}
    >
      <svg
        width={maxX}
        height={maxY}
        viewBox={`0 0 ${maxX} ${maxY}`}
        style={{ position: "absolute", inset: 0, overflow: "visible" }}
      >
        <defs>
          <marker
            id={`topo-arrow-${tone}`}
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill={theme.accents.cyan} />
          </marker>
        </defs>

        {edges.map((edge, idx) => {
          const from = nodeMap.get(edge.from);
          const to = nodeMap.get(edge.to);
          if (!from || !to) return null;

          const startF = edge.startFrame ?? idx * 8;
          const progress = interpolate(frame, [startF, startF + 26], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          });

          const { d, midX, midY } = buildEdgePath(from, to);
          const evolved = evolvePath(progress, d);
          const pathLen = getLength(d);
          const pulsePhase = ((Math.max(0, frame - startF) % 48) / 48) * pathLen;
          const pulsePt =
            edge.pulse && progress > 0.85
              ? getPointAtLength(d, pulsePhase)
              : null;

          return (
            <g key={`${edge.from}->${edge.to}-${idx}`}>
              <path
                d={d}
                fill="none"
                stroke={theme.ink.muted}
                strokeOpacity={0.22}
                strokeWidth={2}
                strokeDasharray="6 6"
              />
              {progress > 0.01 && (
                <path
                  d={d}
                  fill="none"
                  stroke={theme.accents.cyan}
                  strokeWidth={3}
                  strokeLinecap="round"
                  strokeDasharray={evolved.strokeDasharray}
                  strokeDashoffset={evolved.strokeDashoffset}
                  markerEnd={
                    progress > 0.9 ? `url(#topo-arrow-${tone})` : undefined
                  }
                />
              )}
              {pulsePt && (
                <circle
                  cx={pulsePt.x}
                  cy={pulsePt.y}
                  r={6}
                  fill={theme.accents.amber}
                  stroke={theme.background.base}
                  strokeWidth={2}
                />
              )}
              {edge.label && progress > 0.4 && (
                <g
                  transform={`translate(${midX.toFixed(1)}, ${midY.toFixed(1)})`}
                  opacity={interpolate(progress, [0.4, 0.85], [0, 1], {
                    extrapolateLeft: "clamp",
                    extrapolateRight: "clamp",
                  })}
                >
                  <rect
                    x={-68}
                    y={-14}
                    width={136}
                    height={28}
                    rx={14}
                    fill={theme.surface.elevatedBackground}
                    stroke={theme.surface.border}
                    strokeWidth={1}
                  />
                  <text
                    x={0}
                    y={4}
                    textAnchor="middle"
                    fontSize={13}
                    fontWeight={600}
                    fontFamily={FONT_STACKS.mono}
                    fill={theme.ink.secondary}
                  >
                    {edge.label}
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </svg>

      {nodes.map((node, idx) => {
        const isSelected = activeNodeId === node.id;
        const accent = statusColor(node.status, isSelected);
        const enter = spring({
          frame: Math.max(0, frame - idx * 4),
          fps,
          config: SPRING_PRESETS.crisp,
        });
        const scale = interpolate(enter, [0, 1], [0.9, isSelected ? 1.04 : 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });

        return (
          <div
            key={node.id}
            style={{
              position: "absolute",
              left: node.x - NODE_WIDTH / 2,
              top: node.y - NODE_HEIGHT / 2,
              width: NODE_WIDTH,
              minHeight: NODE_HEIGHT,
              padding: "14px 18px",
              boxSizing: "border-box",
              borderRadius: 18,
              backgroundColor: theme.surface.background,
              border: `1.5px solid ${
                isSelected || node.status === "active"
                  ? accent
                  : theme.surface.border
              }`,
              boxShadow: isSelected
                ? `${theme.surface.shadow}, 0 0 0 3px ${accent}33`
                : theme.surface.shadow,
              backdropFilter: theme.surface.backdropBlur,
              opacity: Math.min(1, enter),
              transform: `scale(${scale.toFixed(3)})`,
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              gap: 4,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: "50%",
                  backgroundColor: accent,
                  flexShrink: 0,
                }}
              />
              {node.icon && (
                <span style={{ fontSize: 16, lineHeight: 1 }}>{node.icon}</span>
              )}
              <span
                style={{
                  fontSize: 18,
                  fontWeight: 700,
                  color: theme.ink.primary,
                  lineHeight: 1.25,
                }}
              >
                {node.label}
              </span>
            </div>
            {node.sublabel && (
              <div
                style={{
                  fontSize: 13,
                  color: theme.ink.secondary,
                  lineHeight: 1.35,
                  paddingLeft: 17,
                }}
              >
                {node.sublabel}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
