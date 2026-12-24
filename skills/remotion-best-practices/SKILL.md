---
name: remotion-best-practices
description: Remotion 4.x coding, determinism, sequencing, composition, and rendering best practices adapted for BentoReel (@bentoreel/engine and MCP workflow).
version: 4.0.549
---

# Remotion Best Practices (BentoReel v3.0 Integration)

Authoritative router and engineering guardrails for authoring deterministic Remotion 4.x scenes (`scenes/*.tsx`) and `<Still>` covers inside BentoReel episodes (`episodes/YYYY-MM-DD-<slug>/`).

## BentoReel Episode Workflow (Shared `@bentoreel/engine`)

BentoReel episodes are lightweight workspaces that share the plugin's pre-installed Remotion 4.x runtime via `@bentoreel/engine`:

- **Do NOT run `npx create-video`, `npx remotion studio`, or `npm install` inside an episode directory.** Episodes contain NO `package.json` or `node_modules/`.
- **Initialize**: `bentoreel_init_episode` scaffolds `episodes/YYYY-MM-DD-<slug>/`.
- **Inspect (AST + Chromium DOM + Contact Sheet)**: Run `bentoreel_inspect_frames` after authoring `scenes/*.tsx` and `covers/cover.config.json`.
- **Interactive Preview & Frame Notes**: Run `bentoreel_open_player` to launch or hot-reload the sidebar `@remotion/player` (`ui://bentoreel/player.html`).
- **Final Export**: Run `bentoreel_render_episode` (wraps `@remotion/bundler` + `@remotion/renderer` multi-core H.264 MP4 + `<Still>` PNG covers) only after inspection and checkpoint approval.

> **Preserve user edits**: Users may edit `scenes/*.tsx` or `storyboard.json` between turns. Never blindly overwrite manual scene edits—read before modifying.

---

## Four Non-Negotiable Remotion Engineering Rules

### 1. Strict Determinism (AST-Enforced)
Every frame must be a pure function of `useCurrentFrame()`. `bentoreel_inspect_frames` runs a TypeScript AST scan that **fails** on:
- Non-deterministic APIs: `Math.random()`, `Date.now()`, zero-arg `new Date()`, `performance.now()`, `crypto.randomUUID()`, `setTimeout()`, `setInterval()`, `requestAnimationFrame()`. Use Remotion's seeded `random(seed)` only if pseudo-randomness is required, or derive values from `frame`.
- Imperative browser animations: CSS `transition`, CSS `animation`, `@keyframes`, or Tailwind `animate-*` / `transition-*` utility classes. Drive all motion with `useCurrentFrame()`, `interpolate()`, and `spring()`.
- Unguarded network calls (`fetch`, `XMLHttpRequest`, `WebSocket`) inside render bodies.
- Use `scale`, `translate`, and `rotate` CSS properties rather than concatenated `transform` strings when animating transforms (see [Remotion Markup Best Practices](./remotion-markup/REFERENCE.md)).

### 2. `<TransitionSeries>` Overlap Accounting & Sequence-Local Anchors
Transitions overlap adjacent scenes, shortening total composition duration by each transition's `durationInFrames` (overlays via `<TransitionSeries.Overlay>` do not shorten duration). See [Transitions](./remotion-markup/transitions.md) and [Sequencing](./remotion-markup/sequencing.md).
- Inside BentoReel's `EpisodePlayerComposition`, chapters with `"fade" | "slide" | "wipe"` transitions overlap by `t_k` frames (`0` for `"optical-cut"`), while sequence durations receive tail padding so total `<TransitionSeries>` length matches `timeline.totalFrames` with zero audio drift.
- `ChapterTimingProvider` wraps each chapter scene automatically. Always call **`useAnchorFrame(anchorKey, fallbackFrame)`** inside `scenes/*.tsx`—it converts global `timeline.anchors` timestamps into sequence-local `0`-based frames matching `useCurrentFrame()` and `<Sequence from={at}>`. Only use `useAnchorFrameGlobal()` at the top composition level outside `<TransitionSeries.Sequence>`.

### 3. `<Still>` and `<Composition>` `type` Props Requirement
Always define component props with TypeScript **`type` aliases** (never `interface`) when registering `<Composition>` or `<Still>` elements so `defaultProps` and `<Still<CoverProps>>` satisfy Remotion's `Record<string, unknown>` type constraints. Keep `defaultProps` JSON-serializable and inline on the JSX registration when editable. See [Compositions and Stills](./remotion-markup/compositions.md) and [Parameterized Videos](./remotion-markup/parameters.md).

### 4. Safe Offline-Resilient Font Loading
Never call `cancelRender()` or hard-fail if optional web/local font files are missing in offline environments:
- Prefer `@bentoreel/engine`'s `loadEditorialFonts()`, which optionally loads readable `.woff2`/`.ttf` files via `@remotion/fonts` `loadFont()` and falls back cleanly to system CJK + Latin + Monospace `FONT_STACKS` (`PingFang SC`, `Hiragino Sans GB`, `SF Pro Display`, `Menlo`).
- When loading custom episode fonts explicitly, follow [Local Fonts](./remotion-markup/local-fonts.md) with guarded `delayRender()` / `continueRender()`, or [Google Fonts](./remotion-markup/google-fonts.md) only when network access is guaranteed.

---

## Topic Router (Local Reference Files)

### Core Markup, Timing & Motion (`./remotion-markup/`)
- **General Remotion React Markup & Performance**: [Remotion Markup Best Practices](./remotion-markup/REFERENCE.md) (`useCurrentFrame` scoping, `useVideoConfig().fps`, transform shorthands)
- **Timing & Interpolation**: [Timing Techniques](./remotion-markup/timing.md) | [Timing Props (`from`, `trimBefore`, `durationInFrames`, `playbackRate`, `loop`)](./remotion-markup/timing-props.md)
- **Sequencing & Multi-Scene Architecture**: [Sequencing](./remotion-markup/sequencing.md) | [Transitions & Overlays (`<TransitionSeries>`)](./remotion-markup/transitions.md) | [Multi-Scene Video](./remotion-markup/multi-scene-video.md) | [Connected Compositions](./remotion-markup/connected-compositions.md)
- **Compositions, Stills & Dynamic Metadata**: [Compositions & Stills](./remotion-markup/compositions.md) | [`calculateMetadata`](./remotion-markup/calculate-metadata.md) | [Parameterized Videos (Zod)](./remotion-markup/parameters.md)
- **Typography, Layout & Measurement**: [Local Fonts](./remotion-markup/local-fonts.md) | [Google Fonts](./remotion-markup/google-fonts.md) | [Measuring Text](./remotion-markup/measuring-text.md) | [Measuring DOM Nodes](./remotion-markup/measuring-dom-nodes.md) | [Text Highlights & Annotations](./remotion-markup/text-highlights.md) | [Arabic & RTL Text](./remotion-markup/arabic-text.md)
- **Audio & SFX**: [Embedding Audio](./remotion-markup/audio.md) | [Sound Effects](./remotion-markup/sfx.md) | [Audio Visualization](./remotion-markup/audio-visualization.md) | [Silence Detection](./remotion-markup/silence-detection.md)
- **Media, Visual Effects & 3D**: [Images](./remotion-markup/images.md) | [Embedding Videos](./remotion-markup/embedding-videos.md) | [Video Editing](./remotion-markup/video-editing.md) | [GIFs](./remotion-markup/gifs.md) | [Lottie](./remotion-markup/lottie.md) | [Cropping](./remotion-markup/cropping.md) | [Visual & Pixel Effects](./remotion-markup/effects.md) | [Motion Blur](./remotion-markup/motion-blur.md) | [Color Correction](./remotion-markup/color-correction.md) | [Light Leaks](./remotion-markup/light-leaks.md) | [HtmlInCanvas](./remotion-markup/html-in-canvas.md) | [Video Matting](./remotion-markup/video-matting.md) | [3D (Three.js / R3F)](./remotion-markup/3d.md) | [FFmpeg Operations](./remotion-markup/ffmpeg.md)

### Captions & Subtitles (`./remotion-captions/`)
- **Captions Overview**: [Remotion Captions](./remotion-captions/REFERENCE.md)
- **Subtasks**: [Displaying Captions](./remotion-captions/display-captions.md) | [Transcribing Captions](./remotion-captions/transcribe-captions.md) | [Importing SRT](./remotion-captions/import-srt-captions.md)

### Rendering & Programmatic Player (`./remotion-render/`, `./remotion-saas/`)
- **Rendering Reference**: [Remotion Render](./remotion-render/REFERENCE.md) (in BentoReel, invoke `bentoreel_render_episode` instead of raw `npx remotion render`) | [Transparent Videos](./remotion-render/transparent-videos.md) | [OpenTimelineIO Export](./remotion-render/opentimeline.md)
- **Player & SSR Architecture**: [Remotion SaaS Overview](./remotion-saas/REFERENCE.md) | [`<Player>` Embedding](./remotion-saas/player.md) | [Programmatic SSR Rendering](./remotion-saas/rendering.md) | [Frameworks](./remotion-saas/framework.md)

### Multimedia, Setup, Docs & Extensions
- **Mediabunny Media Inspection**: [Remotion Multimedia](./remotion-multimedia/REFERENCE.md) | [Audio Duration](./remotion-multimedia/get-audio-duration.md) | [Video Dimensions](./remotion-multimedia/get-video-dimensions.md) | [Video Duration](./remotion-multimedia/get-video-duration.md)
- **Layout & Styling References**: [Create Video Reference](./remotion-create/REFERENCE.md) (skip `create-video` CLI in BentoReel) | [Video Layout Rules](./remotion-create/video-layout.md) | [TailwindCSS in Remotion](./remotion-create/tailwind.md)
- **Interactivity, Maps, Elements & Studio**: [Interactivity Reference](./remotion-interactivity/REFERENCE.md) | [Editable Timeline Structure](./remotion-interactivity/timeline-structure.md) | [Inline Effects](./remotion-interactivity/inline-effects.md) | [Remotion Maps](./remotion-maps/REFERENCE.md) | [Elements](./remotion-elements/REFERENCE.md) | [Remotion Studio Reference](./remotion-studio/REFERENCE.md)
- **Documentation, Licensing & Upgrades**: [Remotion Docs Search](./remotion-docs/REFERENCE.md) | [Remotion License](./remotion-license/REFERENCE.md) | [Remotion Upgrade](./remotion-upgrade/REFERENCE.md)
