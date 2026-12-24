import React, { useEffect, useRef, useState } from "react";
import {
  AssetProvider,
  BilibiliCover16x9,
  BilibiliCover4x3,
  type CoverProps,
} from "@bentoreel/engine";

export interface CoverStageProps {
  variant: "16x9" | "4x3";
  assetBaseUrl: string;
  coverProps: CoverProps;
  showSafeAreaOverlay: boolean;
}

export const CoverStage: React.FC<CoverStageProps> = ({
  variant,
  assetBaseUrl,
  coverProps,
  showSafeAreaOverlay,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.2);

  const canvasW = variant === "16x9" ? 2560 : 1920;
  const canvasH = 1440;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateScale = () => {
      const rect = el.getBoundingClientRect();
      const pad = 16;
      const availW = Math.max(120, rect.width - pad);
      const availH = Math.max(100, rect.height - pad);
      const next = Math.min(availW / canvasW, availH / canvasH);
      setScale(Math.max(0.05, Math.min(1, next)));
    };

    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(el);
    return () => observer.disconnect();
  }, [canvasW, canvasH]);

  const scaledW = Math.round(canvasW * scale);
  const scaledH = Math.round(canvasH * scale);

  return (
    <div ref={containerRef} className="br-cover-stage">
      <div
        className="br-cover-viewport"
        style={{
          width: scaledW,
          height: scaledH,
        }}
      >
        <div
          style={{
            width: canvasW,
            height: canvasH,
            transform: `scale(${scale})`,
            transformOrigin: "top left",
          }}
        >
          <AssetProvider assetBaseUrl={assetBaseUrl}>
            {variant === "16x9" ? (
              <BilibiliCover16x9
                {...coverProps}
                showSafeAreaOverlay={showSafeAreaOverlay}
              />
            ) : (
              <BilibiliCover4x3
                {...coverProps}
                showSafeAreaOverlay={showSafeAreaOverlay}
              />
            )}
          </AssetProvider>
        </div>
      </div>
      <div className="br-cover-meta">
        <span>
          {variant === "16x9" ? "Bilibili 16:9 · 2560×1440" : "Bilibili 4:3 · 1920×1440"}
        </span>
        <span className={showSafeAreaOverlay ? "br-badge br-badge-accent" : "br-badge"}>
          Safe Zone 22%×28%: {showSafeAreaOverlay ? "ON" : "OFF"}
        </span>
      </div>
    </div>
  );
};
