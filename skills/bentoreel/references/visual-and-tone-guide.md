# Visual & Tone Guide (Dark Optical × Warm Editorial)

> L3 Reference for [BentoReel Skill](../SKILL.md). Specifies `@bentoreel/engine` theme tokens, font stacks, spring physics, `<CameraRig>` `3840×2160` choreography, all 10 primitives, and audio/SFX mixing rules.

---

## 1. Dual-Tone Optical System (`darkTheme` vs `lightTheme`)

Use `getTheme(tone)` from `@bentoreel/engine` (`tone: "dark" | "light"`). Alternate tones across narrative turns rather than locking an entire 5-minute episode in one brightness level.

### Dark Optical (`tone: "dark"`)
- **Narrative Fit**: Tension, paradox hooks, black-box mechanism dissection, error compounding, cost bottlenecks.
- **Backdrop**: `#0B0F17` → `#111827` radial glow.
- **Surface (Frosted Glass)**: `rgba(255, 255, 255, 0.04)`, top specular border `rgba(255, 255, 255, 0.14)`, subtle inner shadow.
- **Ink**: primary `#F8FAFC`, secondary `#CBD5E1`, muted `#64748B`.
- **Accents**: cyan `#38BDF8`, amber `#FBBF24`, emerald `#34D399`, vermilion `#E05A3A`.

### Warm Editorial (`tone: "light"`)
- **Narrative Fit**: Panoramic frameworks, causal loop mapping, side-by-side tradeoffs, mental model synthesis.
- **Backdrop**: `#F7F6F2` warm cream + inline SVG paper grain (`opacity: 0.025`) + `1px` architectural grid (`rgba(28, 35, 49, 0.055)`, `48px` cell).
- **Surface (Pure White Squircle)**: `#FFFFFF`, border `rgba(28, 35, 49, 0.08)`, multi-layer diffuse shadow.
- **Ink**: primary `#1C2331`, secondary `#374151`, muted `#6B7280`.
- **Accents**: ink `#1C2331`, vermilion `#E05A3A`, cyan `#0284C7`, amber `#D97706`, emerald `#059669`.

---

## 2. Typography & Motion Physics

### Safe Font Stacks (`FONT_STACKS` & `loadEditorialFonts`)
- `display`: `'"BentoEditorialSans", "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", "SF Pro Display", system-ui, sans-serif'`
- `body`: `'"BentoEditorialSans", "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", system-ui, sans-serif'`
- `mono`: `'"BentoEditorialMono", "JetBrains Mono", "SF Mono", "Menlo", "PingFang SC", monospace'`
- **Rule**: Call `loadEditorialFonts()` cleanly; it only invokes `@remotion/fonts` `loadFont()` when readable local font files are supplied and falls back silently to system CJK/Latin/Mono stacks offline (never calling `cancelRender()`). Always set `fontVariantNumeric: "tabular-nums"` on live counters.

### Spring Presets (`SPRING_PRESETS`)
- `crisp`: `{ damping: 24, stiffness: 280, mass: 0.8 }` — UI cards, pills, active node transitions.
- `snappy`: `{ damping: 18, stiffness: 360, mass: 0.7 }` — micro-callouts, badge pops, numeric ticks.
- `cinematic`: `{ damping: 32, stiffness: 120, mass: 1.2 }` — `<CameraRig>` pans/zooms and full-panel reveals.
- `gentle`: `{ damping: 28, stiffness: 90, mass: 1.0 }` — ambient float, parallax drift, soft opacity fades.

---

## 3. `<CameraRig>` 2.5D Choreography (`3840×2160` Logical Canvas)

`<CameraRig>` hosts a `3840×2160` logical stage (`data-bentoreel-camera-rig="true"`) centered at `(1920, 1080)` and projects into the `1920×1080` viewport (`baseScale = 0.5`).

- **Zoom & Pan Ranges**:
  - `wide`: `zoom = 1.0`, `x = 1920, y = 1080` (shows full `3840×2160` topology at `1920×1080`).
  - `focus`: `zoom = 1.35..2.0`, `(x, y)` centered on the target node inside `[0..3840, 0..2160]`.
  - `pan`: move `(x, y)` smoothly across logical quadrants synchronized to `useAnchorFrame(anchorWord)`.
- **Geometry Safety**: Keep all `CameraRig` children inside `[0, 0, 3840, 2160]` with comfortable padding (`>= 120px` logical margin) so `bentoreel_inspect_frames` never flags world-space overflow.
- **Motion Blur**: Optional `motionBlur?: boolean` uses deterministic frame-velocity CSS blur safe inside both sidebar `<Player>` webviews and headless Chromium.

---

## 4. All 10 `@bentoreel/engine` Primitives

Import directly from `@bentoreel/engine`:

1. **`StageCanvas`**:
   - Props: `{ tone?: ToneMode; showGrid?: boolean; children: React.ReactNode }`
   - Root `1920×1080` overflow-hidden stage per chapter scene (`data-bentoreel-stage={tone}`).
2. **`CameraRig`**:
   - Props: `{ keyframes: Array<{ frame: number; x: number; y: number; zoom: number; preset?: keyof typeof SPRING_PRESETS }>; logicalWidth?: 3840; logicalHeight?: 2160; motionBlur?: boolean; children: React.ReactNode }`
   - Drive `frame` values in `keyframes` from `useAnchorFrame(...)` (sequence-local frames!).
3. **`KineticTypography`**:
   - Props: `{ lines: Array<{ text: string; highlightWords?: string[]; weight?: 400 | 600 | 700 | 800 }>; startFrame?: number; align?: "left" | "center"; tone?: ToneMode; fontSize?: number }`
   - Word-by-word spring entrance + accent highlight on key thesis phrases and counter-intuitive numbers.
4. **`TopologyFlow`**:
   - Props: `{ nodes: Array<{ id: string; label: string; sublabel?: string; x: number; y: number; icon?: string; status?: "idle" | "active" | "warn" | "success" }>; edges: Array<{ from: string; to: string; label?: string; startFrame?: number; pulse?: boolean }>; activeNodeId?: string; tone?: ToneMode }`
   - Uses `@remotion/paths` (`evolvePath`, `getPointAtLength`) for deterministic path draw-on and particle pulses.
5. **`CausalLoop`**:
   - Props: `{ title: string; nodes: Array<{ id: string; label: string; polarity?: "+" | "-" }>; polarity: "reinforcing" | "balancing"; startFrame?: number; activeIndex?: number; tone?: ToneMode }`
   - Circular feedback flywheel with animated SVG arcs and central polarity badge.
6. **`DataStage`**:
   - Props: `{ mode: "bars" | "scale" | "line"; title?: string; items: Array<{ label: string; value: number; unit?: string; accent?: string }>; startFrame?: number; durationFrames?: number; tone?: ToneMode }`
   - Animated tabular-nums counters, proportional bars, log/magnitude scale comparison, or progressive SVG curves.
7. **`CodeAndFormulaBlock`**:
   - Props: `{ code: string; language?: string; activeLines?: number[]; title?: string; startFrame?: number; tone?: ToneMode }`
   - Uses `FONT_STACKS.mono`; dims inactive lines (`opacity: 0.38`) and illuminates `activeLines` with a left accent bar.
8. **`EditorialMediaFrame`**:
   - Props: `{ src: string; caption?: string; aspectRatio?: string; parallaxDepth?: number; tone?: ToneMode; maxWidth?: number; maxHeight?: number }`
   - Resolves episode-relative paths (`"assets/screenshot.png"`) via `useAssetUrl(src)`. Always enforces `objectFit: "contain"`—never crops.
9. **`EditorialSubtitleBar`**:
   - Props: `{ timeline: TimelineData; tone?: ToneMode }`
   - Rendered globally by `EpisodePlayerComposition` (`maxWidth: 1460px`, `bottom: 44px`); keep chapter scene content above `y = 920px` (in `1920×1080` screen space) so visuals never collide with subtitles or the progress rail!
10. **`ChapterProgressRail`**:
    - Props: `{ timeline: TimelineData; tone?: ToneMode }`
    - Rendered globally at `bottom: 14px` (`height: 4px`) with active chapter title and `MM:SS`.

---

## 5. Audio Sync, `MotionSfx` & `AutoDuckedBgm`

### Sequence-Local Anchor Pattern Inside `scenes/*.tsx`
Because `EpisodePlayerComposition` places every chapter inside `<TransitionSeries.Sequence>` and wraps it with `ChapterTimingProvider`:
- Always use **`useAnchorFrame(anchorKey, fallbackFrame)`** inside chapter scenes—it returns `0`-based sequence-local frames matching `useCurrentFrame()` and `<Sequence from={at}>`.
- Reserve **`useAnchorFrameGlobal(anchorKey)`** only for root composition components outside `TransitionSeries`.

```tsx
import React from "react";
import { useCurrentFrame } from "remotion";
import {
  StageCanvas,
  CameraRig,
  KineticTypography,
  MotionSfx,
  useAnchorFrame,
  type SceneProps,
} from "@bentoreel/engine";

export const Ch01SurfaceMyth: React.FC<SceneProps> = ({ tone }) => {
  const frame = useCurrentFrame();
  const focusAt = useAnchorFrame("多余累赘", 90);

  return (
    <StageCanvas tone={tone} showGrid>
      <MotionSfx at={0} kind="chapter" />
      <MotionSfx at={focusAt} kind="tactile" volume={0.35} />
      <CameraRig
        keyframes={[
          { frame: 0, x: 1920, y: 1080, zoom: 1.0, preset: "cinematic" },
          { frame: focusAt, x: 1920, y: 1020, zoom: 1.35, preset: "crisp" },
        ]}
      >
        <KineticTypography
          tone={tone}
          startFrame={12}
          align="center"
          lines={[
            { text: "模型越强，脚手架就越多余吗？", highlightWords: ["多余"], weight: 800 },
          ]}
        />
      </CameraRig>
    </StageCanvas>
  );
};
```

### SFX & BGM Pacing Rules
- **`MotionSfx` Kinds** (100% offline deterministic bundled WAVs):
  - `"chapter"`: subtle low-end chapter opener at frame `0` of major transitions.
  - `"whoosh"`: camera zoom/pan sweeps (`CameraRig` keyframe shifts).
  - `"tactile"`: mechanical tick when highlighting nodes, bars, or active code lines.
  - `"glass"`: crystalline chime on core thesis / insight callouts.
  - **Restraint**: Cap at 1–2 SFX per beat; default `volume={0.35}`. Never stack overlapping SFX on consecutive frames.
- **`AutoDuckedBgm`**:
  - Wired automatically by `EpisodePlayerComposition` using `timeline.rmsEnvelope` (`hopMs: 50`).
  - Defaults: `activeDb = -24` under speech, `idleDb = -13` during chapter breaths, `attackFrames = 8`, `releaseFrames = 18`. Avoid writing competing background `<Audio>` loops inside individual chapter scenes.
