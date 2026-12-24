import { loadFont } from "@remotion/fonts";
import type { ToneMode } from "../schema/index.js";

export type EditorialTheme = {
  tone: ToneMode;
  background: {
    base: string;
    gradient: string;
    gridColor: string;
    gridSizePx: number;
    grainOpacity: number;
  };
  surface: {
    background: string;
    elevatedBackground: string;
    border: string;
    topSpecularBorder: string;
    shadow: string;
    backdropBlur: string;
  };
  ink: {
    primary: string;
    secondary: string;
    muted: string;
    inverse: string;
  };
  accents: {
    ink: string;
    cyan: string;
    amber: string;
    emerald: string;
    vermilion: string;
  };
  subtitle: {
    backdrop: string;
    border: string;
    highlightBg: string;
  };
};

export const darkTheme: EditorialTheme = {
  tone: "dark",
  background: {
    base: "#0B0F17",
    gradient:
      "radial-gradient(1200px 760px at 50% 35%, #111827 0%, #0D1320 55%, #0B0F17 100%)",
    gridColor: "rgba(248, 250, 252, 0.045)",
    gridSizePx: 48,
    grainOpacity: 0.02,
  },
  surface: {
    background: "rgba(255, 255, 255, 0.04)",
    elevatedBackground: "rgba(17, 24, 39, 0.72)",
    border: "rgba(255, 255, 255, 0.09)",
    topSpecularBorder: "rgba(255, 255, 255, 0.14)",
    shadow:
      "inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 24px 48px -12px rgba(0, 0, 0, 0.55)",
    backdropBlur: "blur(18px)",
  },
  ink: {
    primary: "#F8FAFC",
    secondary: "#CBD5E1",
    muted: "#64748B",
    inverse: "#0B0F17",
  },
  accents: {
    ink: "#F8FAFC",
    cyan: "#38BDF8",
    amber: "#FBBF24",
    emerald: "#34D399",
    vermilion: "#E05A3A",
  },
  subtitle: {
    backdrop: "rgba(11, 15, 23, 0.82)",
    border: "rgba(255, 255, 255, 0.12)",
    highlightBg: "rgba(56, 189, 248, 0.16)",
  },
};

export const lightTheme: EditorialTheme = {
  tone: "light",
  background: {
    base: "#F7F6F2",
    gradient:
      "radial-gradient(1280px 800px at 50% 30%, #FAF9F6 0%, #F7F6F2 65%, #F1EFE8 100%)",
    gridColor: "rgba(28, 35, 49, 0.055)",
    gridSizePx: 48,
    grainOpacity: 0.025,
  },
  surface: {
    background: "#FFFFFF",
    elevatedBackground: "#FFFFFF",
    border: "rgba(28, 35, 49, 0.08)",
    topSpecularBorder: "rgba(255, 255, 255, 0.9)",
    shadow:
      "0 2px 6px rgba(28, 35, 49, 0.04), 0 14px 32px -8px rgba(28, 35, 49, 0.08), 0 30px 60px -15px rgba(28, 35, 49, 0.05)",
    backdropBlur: "none",
  },
  ink: {
    primary: "#1C2331",
    secondary: "#374151",
    muted: "#6B7280",
    inverse: "#F7F6F2",
  },
  accents: {
    ink: "#1C2331",
    vermilion: "#E05A3A",
    cyan: "#0284C7",
    amber: "#D97706",
    emerald: "#059669",
  },
  subtitle: {
    backdrop: "rgba(255, 255, 255, 0.92)",
    border: "rgba(28, 35, 49, 0.1)",
    highlightBg: "rgba(224, 90, 58, 0.12)",
  },
};

export function getTheme(tone: ToneMode = "dark"): EditorialTheme {
  return tone === "light" ? lightTheme : darkTheme;
}

export const FONT_STACKS = {
  display:
    '"BentoEditorialSans", "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", "SF Pro Display", system-ui, sans-serif',
  body: '"BentoEditorialSans", "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", system-ui, sans-serif',
  mono: '"BentoEditorialMono", "JetBrains Mono", "SF Mono", "Menlo", "PingFang SC", monospace',
} as const;

export const SPRING_PRESETS = {
  crisp: { damping: 24, stiffness: 280, mass: 0.8 },
  snappy: { damping: 18, stiffness: 360, mass: 0.7 },
  cinematic: { damping: 32, stiffness: 120, mass: 1.2 },
  gentle: { damping: 28, stiffness: 90, mass: 1.0 },
} as const;

export type SpringPresetName = keyof typeof SPRING_PRESETS;

export type LoadEditorialFontsOptions = {
  fontUrls?: {
    sans?: string;
    mono?: string;
  };
};

export type LoadEditorialFontsResult = {
  loaded: Array<"sans" | "mono">;
  fallback: boolean;
};

function isLocalSafeFontUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith("data:") || url.startsWith("blob:") || url.startsWith("/")) {
    return true;
  }
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "localhost" ||
      parsed.hostname === "[::1]"
    );
  } catch {
    return !url.includes("://");
  }
}

async function tryLoadSingleFont(
  family: string,
  url: string,
): Promise<boolean> {
  if (typeof document === "undefined" || !isLocalSafeFontUrl(url)) {
    return false;
  }
  try {
    const res = await fetch(url, { method: "HEAD" }).catch(() => null);
    if (res && !res.ok) {
      return false;
    }
    await loadFont({
      family,
      url,
      display: "swap",
    });
    return true;
  } catch {
    return false;
  }
}

export async function loadEditorialFonts(
  options?: LoadEditorialFontsOptions,
): Promise<LoadEditorialFontsResult> {
  const fontUrls = options?.fontUrls;
  if (!fontUrls || (!fontUrls.sans && !fontUrls.mono)) {
    return { loaded: [], fallback: true };
  }

  const loaded: Array<"sans" | "mono"> = [];
  if (fontUrls.sans) {
    const ok = await tryLoadSingleFont("BentoEditorialSans", fontUrls.sans);
    if (ok) loaded.push("sans");
  }
  if (fontUrls.mono) {
    const ok = await tryLoadSingleFont("BentoEditorialMono", fontUrls.mono);
    if (ok) loaded.push("mono");
  }

  return {
    loaded,
    fallback: loaded.length === 0,
  };
}
