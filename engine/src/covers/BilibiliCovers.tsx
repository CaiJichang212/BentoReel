import React from "react";
import { Img } from "remotion";
import { useAssetUrl } from "../audio/contexts.js";
import type { CoverProps } from "../schema/index.js";
import { FONT_STACKS, getTheme } from "../theme/index.js";

function renderHighlightedHeadline(
  text: string,
  highlightToken: string | undefined,
  accentColor: string,
): React.ReactNode {
  if (!highlightToken || !text.includes(highlightToken)) {
    return text;
  }
  const idx = text.indexOf(highlightToken);
  return (
    <>
      <span>{text.slice(0, idx)}</span>
      <span
        style={{
          color: accentColor,
          textDecoration: "underline",
          textDecorationColor: accentColor,
          textDecorationThickness: "6px",
          textUnderlineOffset: "10px",
        }}
      >
        {text.slice(idx, idx + highlightToken.length)}
      </span>
      <span>{text.slice(idx + highlightToken.length)}</span>
    </>
  );
}

type CoverLayoutProps = CoverProps & {
  width: number;
  height: number;
  variant: "16x9" | "4x3";
};

const CoverCanvas: React.FC<CoverLayoutProps> = ({
  backgroundImageSrc,
  categoryPill,
  headlineLine1,
  headlineLine2,
  highlightToken,
  focalCard,
  tone = "dark",
  showSafeAreaOverlay = false,
  width,
  height,
  variant,
}) => {
  const theme = getTheme(tone);
  const resolvedBg = useAssetUrl(backgroundImageSrc ?? "");
  const accentColor =
    tone === "light" ? theme.accents.vermilion : theme.accents.cyan;
  const secondaryAccent =
    tone === "light" ? theme.accents.cyan : theme.accents.amber;

  const isWide = variant === "16x9";
  const headlineSize = isWide ? 104 : 88;
  const cardTitleSize = Math.round(headlineSize / 2.2);

  return (
    <div
      data-bentoreel-cover={variant}
      style={{
        position: "relative",
        width,
        height,
        overflow: "hidden",
        backgroundColor: theme.background.base,
        backgroundImage: theme.background.gradient,
        color: theme.ink.primary,
        fontFamily: FONT_STACKS.display,
      }}
    >
      {/* Background Layer */}
      <div
        data-bentoreel-layer="background"
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage: `linear-gradient(to right, ${theme.background.gridColor} 1px, transparent 1px), linear-gradient(to bottom, ${theme.background.gridColor} 1px, transparent 1px)`,
            backgroundSize: "64px 64px",
          }}
        />
        {backgroundImageSrc && resolvedBg && (
          <Img
            src={resolvedBg}
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              opacity: tone === "dark" ? 0.3 : 0.2,
            }}
          />
        )}
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              tone === "dark"
                ? "linear-gradient(105deg, rgba(11,15,23,0.92) 0%, rgba(11,15,23,0.68) 58%, rgba(11,15,23,0.45) 100%)"
                : "linear-gradient(105deg, rgba(247,246,242,0.94) 0%, rgba(247,246,242,0.75) 60%, rgba(247,246,242,0.5) 100%)",
          }}
        />
      </div>

      {/* Main Typography Block — strictly inside safe left/upper bounds */}
      <div
        data-bentoreel-layer="foreground"
        style={{
          position: "absolute",
          left: "6%",
          top: isWide ? "11%" : "8%",
          width: isWide && focalCard ? "57%" : "64%",
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: isWide ? 34 : 26,
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 14,
            padding: "12px 26px",
            borderRadius: 999,
            backgroundColor: theme.surface.elevatedBackground,
            border: `1.5px solid ${accentColor}`,
            boxShadow: theme.surface.shadow,
            fontFamily: FONT_STACKS.mono,
            fontSize: isWide ? 28 : 24,
            fontWeight: 700,
            letterSpacing: "0.04em",
            color: accentColor,
          }}
        >
          <span
            style={{
              width: 12,
              height: 12,
              borderRadius: "50%",
              backgroundColor: accentColor,
              flexShrink: 0,
            }}
          />
          <span>{categoryPill}</span>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 14,
            fontSize: headlineSize,
            fontWeight: 800,
            lineHeight: 1.16,
            letterSpacing: "-0.025em",
            color: theme.ink.primary,
          }}
        >
          <div>
            {renderHighlightedHeadline(
              headlineLine1,
              highlightToken,
              accentColor,
            )}
          </div>
          {headlineLine2 && (
            <div style={{ color: theme.ink.secondary }}>
              {renderHighlightedHeadline(
                headlineLine2,
                highlightToken,
                accentColor,
              )}
            </div>
          )}
        </div>
      </div>

      {/* Horizontal 0deg Focal Card — positioned outside bottom-right 22% x 28% */}
      {focalCard && (
        <div
          data-bentoreel-layer="foreground"
          style={
            isWide
              ? {
                  position: "absolute",
                  right: "5%",
                  top: "12%",
                  width: "28%",
                  maxHeight: "58%",
                  padding: "36px 34px",
                  boxSizing: "border-box",
                  borderRadius: 32,
                  backgroundColor: theme.surface.elevatedBackground,
                  border: `1.5px solid ${theme.surface.border}`,
                  borderTop: `2px solid ${theme.surface.topSpecularBorder}`,
                  boxShadow: theme.surface.shadow,
                  backdropFilter: theme.surface.backdropBlur,
                  display: "flex",
                  flexDirection: "column",
                  gap: 18,
                }
              : {
                  position: "absolute",
                  left: "6%",
                  bottom: "8%",
                  width: "60%",
                  padding: "28px 34px",
                  boxSizing: "border-box",
                  borderRadius: 28,
                  backgroundColor: theme.surface.elevatedBackground,
                  border: `1.5px solid ${theme.surface.border}`,
                  borderTop: `2px solid ${theme.surface.topSpecularBorder}`,
                  boxShadow: theme.surface.shadow,
                  backdropFilter: theme.surface.backdropBlur,
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                }
          }
        >
          {focalCard.metric && (
            <div
              style={{
                fontFamily: FONT_STACKS.mono,
                fontSize: isWide ? 82 : 68,
                fontWeight: 800,
                lineHeight: 1.05,
                fontVariantNumeric: "tabular-nums",
                color: secondaryAccent,
              }}
            >
              {focalCard.metric}
            </div>
          )}
          <div
            style={{
              fontSize: cardTitleSize,
              fontWeight: 700,
              lineHeight: 1.25,
              color: theme.ink.primary,
            }}
          >
            {focalCard.title}
          </div>
          {focalCard.subtitle && (
            <div
              style={{
                fontSize: isWide ? 26 : 22,
                fontWeight: 500,
                lineHeight: 1.4,
                color: theme.ink.secondary,
              }}
            >
              {focalCard.subtitle}
            </div>
          )}
        </div>
      )}

      {/* Hard-Enforced Bottom-Right 22% height x 28% width Bilibili Duration Safe Zone */}
      <div
        data-safe-area="bottom-right"
        style={{
          position: "absolute",
          left: "72%",
          top: "78%",
          width: "28%",
          height: "22%",
          boxSizing: "border-box",
          pointerEvents: "none",
          border: showSafeAreaOverlay
            ? "3px dashed rgba(224, 90, 58, 0.9)"
            : "none",
          backgroundColor: showSafeAreaOverlay
            ? "rgba(224, 90, 58, 0.14)"
            : "transparent",
          borderRadius: showSafeAreaOverlay ? 16 : 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {showSafeAreaOverlay && (
          <span
            style={{
              padding: "10px 18px",
              borderRadius: 12,
              backgroundColor: "rgba(11, 15, 23, 0.84)",
              color: "#F8FAFC",
              fontFamily: FONT_STACKS.mono,
              fontSize: 22,
              fontWeight: 700,
            }}
          >
            SAFE AREA · 22% × 28%
          </span>
        )}
      </div>
    </div>
  );
};

export const BilibiliCover16x9: React.FC<CoverProps> = (props) => (
  <CoverCanvas {...props} width={2560} height={1440} variant="16x9" />
);

export const BilibiliCover4x3: React.FC<CoverProps> = (props) => (
  <CoverCanvas {...props} width={1920} height={1440} variant="4x3" />
);
