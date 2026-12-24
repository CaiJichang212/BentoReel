import React from "react";
import { evolvePath } from "@remotion/paths";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { ToneMode } from "../schema/index.js";
import { FONT_STACKS, SPRING_PRESETS, getTheme } from "../theme/index.js";

export type DataStageItem = {
  label: string;
  value: number;
  unit?: string;
  accent?: string;
};

export type DataStageProps = {
  mode: "bars" | "scale" | "line";
  title?: string;
  items: DataStageItem[];
  startFrame?: number;
  durationFrames?: number;
  tone?: ToneMode;
};

function formatAnimatedValue(target: number, progress: number): string {
  const val = target * progress;
  if (Number.isInteger(target) && Math.abs(target) >= 10) {
    return Math.round(val).toLocaleString("en-US");
  }
  if (Math.abs(target) >= 100) {
    return val.toFixed(0);
  }
  return val.toFixed(1).replace(/\.0$/, "");
}

export const DataStage: React.FC<DataStageProps> = ({
  mode,
  title,
  items,
  startFrame = 0,
  durationFrames = 36,
  tone = "dark",
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = getTheme(tone);

  const maxVal = Math.max(1e-6, ...items.map((it) => Math.abs(it.value)));
  const minVal = Math.min(...items.map((it) => it.value));

  const overallProgress = interpolate(
    frame,
    [startFrame, startFrame + Math.max(1, durationFrames)],
    [0, 1],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  return (
    <div
      style={{
        width: "100%",
        padding: "28px 32px",
        boxSizing: "border-box",
        borderRadius: 24,
        backgroundColor: theme.surface.background,
        border: `1px solid ${theme.surface.border}`,
        boxShadow: theme.surface.shadow,
        backdropFilter: theme.surface.backdropBlur,
        fontFamily: FONT_STACKS.body,
        display: "flex",
        flexDirection: "column",
        gap: 22,
      }}
    >
      {title && (
        <div
          style={{
            fontSize: 22,
            fontWeight: 700,
            color: theme.ink.primary,
            letterSpacing: "-0.01em",
          }}
        >
          {title}
        </div>
      )}

      {mode === "bars" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          {items.map((item, idx) => {
            const delay = startFrame + idx * 5;
            const prog = spring({
              frame: Math.max(0, frame - delay),
              fps,
              config: SPRING_PRESETS.crisp,
              durationInFrames: Math.max(12, durationFrames),
            });
            const pct = (Math.abs(item.value) / maxVal) * 100 * prog;
            const accent = item.accent ?? theme.accents.cyan;

            return (
              <div
                key={`${item.label}-${idx}`}
                style={{ display: "flex", flexDirection: "column", gap: 8 }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "baseline",
                    gap: 16,
                  }}
                >
                  <span
                    style={{
                      fontSize: 17,
                      fontWeight: 600,
                      color: theme.ink.secondary,
                    }}
                  >
                    {item.label}
                  </span>
                  <span
                    style={{
                      fontSize: 20,
                      fontWeight: 700,
                      fontFamily: FONT_STACKS.mono,
                      fontVariantNumeric: "tabular-nums",
                      color: theme.ink.primary,
                    }}
                  >
                    {formatAnimatedValue(item.value, prog)}
                    {item.unit ? ` ${item.unit}` : ""}
                  </span>
                </div>
                <div
                  style={{
                    width: "100%",
                    height: 14,
                    borderRadius: 999,
                    backgroundColor:
                      tone === "dark"
                        ? "rgba(255,255,255,0.07)"
                        : "rgba(28,35,49,0.07)",
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      width: `${pct.toFixed(2)}%`,
                      height: "100%",
                      borderRadius: 999,
                      backgroundColor: accent,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {mode === "scale" && (
        <div
          style={{
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "space-between",
            gap: 20,
            minHeight: 240,
            paddingTop: 12,
          }}
        >
          {items.map((item, idx) => {
            const delay = startFrame + idx * 6;
            const prog = spring({
              frame: Math.max(0, frame - delay),
              fps,
              config: SPRING_PRESETS.snappy,
              durationInFrames: Math.max(12, durationFrames),
            });
            const ratio = Math.max(0.08, Math.abs(item.value) / maxVal);
            const barHeight = Math.round(160 * ratio * prog);
            const accent = item.accent ?? theme.accents.amber;

            return (
              <div
                key={`${item.label}-${idx}`}
                style={{
                  flex: 1,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <span
                  style={{
                    fontSize: 22,
                    fontWeight: 800,
                    fontFamily: FONT_STACKS.mono,
                    fontVariantNumeric: "tabular-nums",
                    color: accent,
                  }}
                >
                  {formatAnimatedValue(item.value, prog)}
                  {item.unit ?? ""}
                </span>
                <div
                  style={{
                    width: "100%",
                    height: 168,
                    display: "flex",
                    alignItems: "flex-end",
                    justifyContent: "center",
                  }}
                >
                  <div
                    style={{
                      width: "72%",
                      height: Math.max(10, barHeight),
                      borderRadius: "12px 12px 6px 6px",
                      backgroundColor: accent,
                      opacity: 0.9,
                    }}
                  />
                </div>
                <span
                  style={{
                    fontSize: 15,
                    fontWeight: 600,
                    color: theme.ink.secondary,
                    textAlign: "center",
                  }}
                >
                  {item.label}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {mode === "line" && (
        <div style={{ width: "100%" }}>
          {(() => {
            const svgW = 760;
            const svgH = 260;
            const padX = 42;
            const padY = 30;
            const innerW = svgW - padX * 2;
            const innerH = svgH - padY * 2;
            const span = Math.max(1e-6, maxVal - Math.min(0, minVal));
            const baseZero = Math.min(0, minVal);

            const points = items.map((item, idx) => {
              const x =
                items.length <= 1
                  ? padX + innerW / 2
                  : padX + (idx / (items.length - 1)) * innerW;
              const y =
                padY +
                innerH -
                ((item.value - baseZero) / span) * innerH;
              return { x, y, item };
            });

            const lineD = points
              .map(
                (p, i) =>
                  `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`,
              )
              .join(" ");
            const areaD =
              points.length > 0
                ? `${lineD} L ${points[points.length - 1].x.toFixed(1)} ${(padY + innerH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padY + innerH).toFixed(1)} Z`
                : "";
            const evolved =
              points.length > 1 ? evolvePath(overallProgress, lineD) : null;
            const lineColor = items[0]?.accent ?? theme.accents.cyan;

            return (
              <svg
                width="100%"
                viewBox={`0 0 ${svgW} ${svgH}`}
                style={{ display: "block", overflow: "visible" }}
              >
                <line
                  x1={padX}
                  y1={padY + innerH}
                  x2={padX + innerW}
                  y2={padY + innerH}
                  stroke={theme.ink.muted}
                  strokeOpacity={0.35}
                  strokeWidth={1.5}
                />
                {areaD && (
                  <path
                    d={areaD}
                    fill={lineColor}
                    fillOpacity={0.12 * overallProgress}
                  />
                )}
                {evolved && (
                  <path
                    d={lineD}
                    fill="none"
                    stroke={lineColor}
                    strokeWidth={3.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray={evolved.strokeDasharray}
                    strokeDashoffset={evolved.strokeDashoffset}
                  />
                )}
                {points.map((pt, idx) => {
                  const ptThresh =
                    points.length <= 1 ? 0 : idx / (points.length - 1);
                  const visible = overallProgress >= ptThresh * 0.92;
                  return (
                    <g
                      key={`pt-${idx}`}
                      opacity={visible ? 1 : 0}
                    >
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={5.5}
                        fill={pt.item.accent ?? lineColor}
                        stroke={theme.background.base}
                        strokeWidth={2}
                      />
                      <text
                        x={pt.x}
                        y={pt.y - 12}
                        textAnchor="middle"
                        fontSize={13}
                        fontWeight={700}
                        fontFamily={FONT_STACKS.mono}
                        fill={theme.ink.primary}
                      >
                        {pt.item.value}
                        {pt.item.unit ?? ""}
                      </text>
                      <text
                        x={pt.x}
                        y={padY + innerH + 22}
                        textAnchor="middle"
                        fontSize={13}
                        fill={theme.ink.muted}
                      >
                        {pt.item.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            );
          })()}
        </div>
      )}
    </div>
  );
};
