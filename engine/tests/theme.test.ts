import { beforeEach, describe, expect, it, vi } from "vitest";

const { cancelRenderSpy } = vi.hoisted(() => ({
  cancelRenderSpy: vi.fn(),
}));

vi.mock("remotion", async (importOriginal) => {
  const actual = await importOriginal<typeof import("remotion")>();
  return {
    ...actual,
    cancelRender: cancelRenderSpy,
  };
});

import {
  FONT_STACKS,
  SPRING_PRESETS,
  darkTheme,
  getTheme,
  lightTheme,
  loadEditorialFonts,
} from "../src/index.js";

describe("Theme tokens", () => {
  it("exposes darkTheme palette tokens per spec", () => {
    expect(darkTheme.tone).toBe("dark");
    expect(darkTheme.background.base).toBe("#0B0F17");
    expect(darkTheme.ink.primary).toBe("#F8FAFC");
    expect(darkTheme.ink.secondary).toBe("#CBD5E1");
    expect(darkTheme.ink.muted).toBe("#64748B");
    expect(darkTheme.accents.cyan).toBe("#38BDF8");
    expect(darkTheme.accents.amber).toBe("#FBBF24");
    expect(darkTheme.accents.emerald).toBe("#34D399");
    expect(darkTheme.accents.vermilion).toBe("#E05A3A");
  });

  it("exposes lightTheme warm cream & ink palette tokens per spec", () => {
    expect(lightTheme.tone).toBe("light");
    expect(lightTheme.background.base).toBe("#F7F6F2");
    expect(lightTheme.background.grainOpacity).toBe(0.025);
    expect(lightTheme.background.gridSizePx).toBe(48);
    expect(lightTheme.surface.background).toBe("#FFFFFF");
    expect(lightTheme.ink.primary).toBe("#1C2331");
    expect(lightTheme.accents.ink).toBe("#1C2331");
    expect(lightTheme.accents.vermilion).toBe("#E05A3A");
  });

  it("getTheme() resolves dark, light, and default dark", () => {
    expect(getTheme()).toBe(darkTheme);
    expect(getTheme("dark")).toBe(darkTheme);
    expect(getTheme("light")).toBe(lightTheme);
  });
});

describe("FONT_STACKS and loadEditorialFonts", () => {
  beforeEach(() => {
    cancelRenderSpy.mockClear();
  });

  it("defines editorial display, body, and mono font stacks with system CJK fallbacks", () => {
    expect(FONT_STACKS.display).toContain("BentoEditorialSans");
    expect(FONT_STACKS.display).toContain("PingFang SC");
    expect(FONT_STACKS.display).toContain("Hiragino Sans GB");
    expect(FONT_STACKS.body).toContain("BentoEditorialSans");
    expect(FONT_STACKS.mono).toContain("BentoEditorialMono");
    expect(FONT_STACKS.mono).toContain("Menlo");
  });

  it("resolves cleanly offline without throwing or calling cancelRender when no fontUrls are supplied", async () => {
    const res = await loadEditorialFonts();
    expect(res).toEqual({ loaded: [], fallback: true });
    expect(cancelRenderSpy).not.toHaveBeenCalled();
  });

  it("resolves cleanly to fallback when remote or missing font URLs are provided offline", async () => {
    const res = await loadEditorialFonts({
      fontUrls: {
        sans: "https://fonts.example.invalid/nonexistent.woff2",
        mono: "/nonexistent/local/mono.woff2",
      },
    });
    expect(res).toEqual({ loaded: [], fallback: true });
    expect(cancelRenderSpy).not.toHaveBeenCalled();
  });
});

describe("SPRING_PRESETS", () => {
  it("matches crisp, snappy, cinematic, and gentle spring parameters", () => {
    expect(SPRING_PRESETS).toEqual({
      crisp: { damping: 24, stiffness: 280, mass: 0.8 },
      snappy: { damping: 18, stiffness: 360, mass: 0.7 },
      cinematic: { damping: 32, stiffness: 120, mass: 1.2 },
      gentle: { damping: 28, stiffness: 90, mass: 1.0 },
    });
  });
});
