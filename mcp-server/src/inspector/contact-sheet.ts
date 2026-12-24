import fs from "node:fs/promises";
import path from "node:path";
import type { Browser } from "playwright";
import type { CapturedFrameTile } from "./types.js";

export interface ContactSheetOptions {
  tiles: CapturedFrameTile[];
  outputPath: string;
  title: string;
  browser?: Browser;
}

/**
 * Composites captured frame & cover PNG buffers into a clean labeled contact sheet PNG
 * using Chromium's 2D <canvas> (zero native C++ image addons).
 */
export async function generateContactSheet(
  options: ContactSheetOptions,
): Promise<string> {
  const { tiles, outputPath, title, browser } = options;
  await fs.mkdir(path.dirname(outputPath), { recursive: true });

  if (!browser) {
    throw new Error(
      "generateContactSheet requires an active Playwright Browser instance.",
    );
  }

  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  });

  try {
    await page.evaluate("globalThis.__name = globalThis.__name || ((t) => t);");
    const serializedTiles = tiles.map((t) => ({
      label: t.label,
      sublabel: t.sublabel,
      width: t.width,
      height: t.height,
      hasViolation: t.hasViolation,
      dataUrl: `data:image/png;base64,${t.pngBuffer.toString("base64")}`,
    }));

    const sheetDataUrl = await page.evaluate(
      async ({
        sheetTitle,
        items,
      }: {
        sheetTitle: string;
        items: Array<{
          label: string;
          sublabel: string;
          width: number;
          height: number;
          hasViolation: boolean;
          dataUrl: string;
        }>;
      }) => {
        const cols = Math.min(4, Math.max(1, items.length));
        const rows = Math.max(1, Math.ceil(items.length / cols));
        const pad = 28;
        const gap = 20;
        const headerH = 68;
        const tileW = 440;
        const thumbH = 248;
        const footerH = 54;
        const tileH = thumbH + footerH;

        const canvasW = pad * 2 + cols * tileW + (cols - 1) * gap;
        const canvasH = pad * 2 + headerH + rows * tileH + (rows - 1) * gap;

        const canvas = document.createElement("canvas");
        canvas.width = canvasW;
        canvas.height = canvasH;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          throw new Error("2D canvas context unavailable");
        }

        // Background
        ctx.fillStyle = "#0B0F17";
        ctx.fillRect(0, 0, canvasW, canvasH);

        // Sheet header
        ctx.fillStyle = "#F8FAFC";
        ctx.font =
          '700 24px "PingFang SC", "Hiragino Sans GB", "SF Pro Display", system-ui, sans-serif';
        ctx.fillText(sheetTitle, pad, pad + 26);

        ctx.fillStyle = "#94A3B8";
        ctx.font = '500 14px "SF Mono", "Menlo", monospace';
        const failCount = items.filter((i) => i.hasViolation).length;
        const summary = `${items.length} frames inspected · ${failCount === 0 ? "ALL CLEAR" : `${failCount} WITH VIOLATIONS`}`;
        ctx.fillText(summary, pad, pad + 50);

        if (items.length === 0) {
          ctx.fillStyle = "#64748B";
          ctx.font = "600 18px system-ui, sans-serif";
          ctx.fillText("No frames sampled.", pad, pad + headerH + 40);
          return canvas.toDataURL("image/png");
        }

        const loadImg = (src: string) =>
          new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error("Failed to load tile image"));
            img.src = src;
          });

        const images = await Promise.all(items.map((it) => loadImg(it.dataUrl)));

        for (let idx = 0; idx < items.length; idx++) {
          const item = items[idx];
          const img = images[idx];
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const x = pad + col * (tileW + gap);
          const y = pad + headerH + row * (tileH + gap);

          // Card container
          ctx.fillStyle = "#111827";
          ctx.strokeStyle = item.hasViolation
            ? "rgba(224, 90, 58, 0.9)"
            : "rgba(255, 255, 255, 0.14)";
          ctx.lineWidth = item.hasViolation ? 2.5 : 1;
          ctx.beginPath();
          ctx.roundRect(x, y, tileW, tileH, 12);
          ctx.fill();
          ctx.stroke();

          // Thumbnail area (contain)
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(x + 1, y + 1, tileW - 2, thumbH - 2, [11, 11, 0, 0]);
          ctx.clip();
          ctx.fillStyle = "#06090F";
          ctx.fillRect(x, y, tileW, thumbH);

          const scale = Math.min(tileW / item.width, thumbH / item.height);
          const drawW = item.width * scale;
          const drawH = item.height * scale;
          const dx = x + (tileW - drawW) / 2;
          const dy = y + (thumbH - drawH) / 2;
          ctx.drawImage(img, dx, dy, drawW, drawH);
          ctx.restore();

          // Footer labels
          const fy = y + thumbH;
          ctx.fillStyle = item.hasViolation ? "#FCA5A5" : "#F8FAFC";
          ctx.font =
            '600 13px "PingFang SC", "SF Mono", "Menlo", monospace';
          const labelText =
            item.label.length > 42
              ? `${item.label.slice(0, 39)}...`
              : item.label;
          ctx.fillText(labelText, x + 12, fy + 21);

          ctx.fillStyle = item.hasViolation ? "#E05A3A" : "#34D399";
          ctx.font = '700 11px "SF Mono", "Menlo", monospace';
          const badge = item.hasViolation ? "FAIL" : "PASS";
          const badgeW = ctx.measureText(badge).width + 14;
          ctx.fillStyle = item.hasViolation
            ? "rgba(224, 90, 58, 0.2)"
            : "rgba(52, 211, 153, 0.16)";
          ctx.beginPath();
          ctx.roundRect(x + tileW - badgeW - 10, fy + 8, badgeW, 18, 9);
          ctx.fill();
          ctx.fillStyle = item.hasViolation ? "#FCA5A5" : "#34D399";
          ctx.fillText(badge, x + tileW - badgeW - 3, fy + 21);

          ctx.fillStyle = "#94A3B8";
          ctx.font =
            '400 12px "PingFang SC", "Hiragino Sans GB", system-ui, sans-serif';
          const sub =
            item.sublabel.length > 52
              ? `${item.sublabel.slice(0, 49)}...`
              : item.sublabel;
          ctx.fillText(sub, x + 12, fy + 42);
        }

        return canvas.toDataURL("image/png");
      },
      { sheetTitle: title, items: serializedTiles },
    );

    const base64 = sheetDataUrl.replace(/^data:image\/png;base64,/, "");
    await fs.writeFile(outputPath, Buffer.from(base64, "base64"));
    return outputPath;
  } finally {
    await page.close().catch(() => undefined);
  }
}
