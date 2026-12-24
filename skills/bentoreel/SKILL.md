---
name: bentoreel
description: Flagship 16:9 thesis-driven explainer video studio (BentoReel v3.0 / 格映) powered by Remotion 4.x, @bentoreel/engine, dark/light editorial primitives, word-synced multi-driver TTS/SFX/auto-ducked BGM, deterministic AST/DOM QA, interactive sidebar Player MCP App, and zero-typo <Still> dual covers with timestamped Bilibili release copy. Use when users request a deep-dive 16:9 explainer video, thesis-driven tech/business breakdown, Remotion MCP video pipeline, or turning research/articles/notes into a flagship video + 16:9 & 4:3 covers. Do NOT use for plain text Q&A, long movie recaps, standard Office docs (PPT/Word/Excel), or unrelated generic image generation.
---

# BentoReel v3.0（格映）— Flagship 16:9 Explainer Director Skill

Produce thesis-driven, studio-grade 16:9 explainer videos (`1920×1080@60fps`, target `3–8 min`, zero duplicated `node_modules`) using `@bentoreel/engine`, BentoReel's MCP Server, and the interactive Sidebar Player (`ui://bentoreel/player.html`).

---

## 1. Cognitive Penetration 3-Question Gate (Mandatory Before `storyboard.json`)

Never jump directly into listing shallow `01 / 02 / 03` talking points. Before authoring `storyboard.json`, write `<episodeDir>/thesis.md` answering all three questions cleanly:

1. **Surface Myth / Consensus（表象共识）**: What is the dominant intuition, marketing narrative, or shallow consensus held by most practitioners?
2. **Underlying Constraint & Counter-Intuitive Truth（底层约束与反直觉真相）**: What first-principles constraint (physics, latency/cost structure, system bottleneck, game-theoretic equilibrium) actually governs the outcome—and why does it contradict the surface myth?
3. **Second-Order Consequence & Failure Boundary（二阶推论与失效边界）**: What hidden cost or feedback loop does this mechanism create, and under what exact boundary condition does the conclusion invert?

Synthesize these three answers into **one single Core Thesis (`thesis`)**. Every chapter in `storyboard.json` must prove, dissect, or bound that thesis.

---

## 2. Three Deep Narrative Arcs

Match the Core Thesis to one of three narrative arcs (full templates, chapter beats, and anti-patterns in [Narrative Arcs Reference](./references/narrative-arcs.md)):

| Arc | Name | Best Suited For | Structural Progression |
| :--- | :--- | :--- | :--- |
| **`"A"`** | **First-Principles Dissection** | Architecture, algorithms, physics, engineering systems | Counter-intuitive hook → Legacy approach failure → Layer-by-layer mechanism dissection (state transitions) → Extreme tradeoff & scale comparison → Architectural philosophy upgrade |
| **`"B"`** | **Business Evolution & Game Theory** | Industry shifts, moats, pricing/ecosystem strategy | Apparent winner & tension → Cost/niche asymmetry → Inflection-point game-theory simulation → Moat vs fragility → Second-order endgame judgment |
| **`"C"`** | **Mental Model & Contrast** | Methodologies, research papers, cross-disciplinary ideas | Everyday intuition trap → Core mental model / formalization → Extreme thought experiment → Real-world positive vs negative contrast → Transferable decision rule |

---

## 3. Workflow Modes

Episodes live in the user's workspace under `episodes/YYYY-MM-DD-<slug>/` (no `package.json` or `node_modules/` inside episode folders; all episodes share `@bentoreel/engine`).

### Mode A: Double-Checkpoint Director Mode (Default)

1. **Init & Research**:
   - If the topic relies on external/time-sensitive facts, fetch primary sources first (verify parameters, versions, dates, benchmarks; never fabricate URLs).
   - Call `bentoreel_init_episode` (`workspaceDir`, `slug`, `title`, `arc`, `fps: 60`) to scaffold `episodes/YYYY-MM-DD-<slug>/`.
2. **Checkpoint 1 — Thesis & Storyboard Gate**:
   - Author `thesis.md` (3-Question Gate + Core Thesis) and `storyboard.json` (`schemaVersion: "3.0"`, `chapters[]`, dual-track `beats[]`, `tone: "dark" | "light"`, `visualMetaphor`, `cameraCue`, `anchorWords`, `sfxKind`).
   - Run `bentoreel_check_script` and resolve all errors/warnings.
   - **PAUSE for user confirmation** of `thesis.md` and `storyboard.json` before synthesizing audio or coding scenes.
3. **Audio Synthesis, Custom Scenes & Triple Deterministic Gate**:
   - Call `bentoreel_synthesize_audio` (`driver`: `"volcengine-doubao"` | `"google-gemini"` | `"edge-tts"` | `"external-wav"`) to produce 24kHz mono `audio/voiceover.wav` and word/breath-aligned `audio/timeline.json`.
   - Gather any needed first-party screenshots/logos into `assets/` and generate clean, **zero-text** AI cover backdrop PNGs into `assets/` (if using AI backdrop).
   - Author custom Remotion scenes `scenes/<chapterId>.tsx` + `scenes/index.ts` (following [Visual & Tone Guide](./references/visual-and-tone-guide.md) and [Remotion Best Practices](../remotion-best-practices/SKILL.md)) and `covers/cover.config.json` (following [Covers & Publishing](./references/covers-and-publishing.md)).
   - Run `bentoreel_inspect_frames` (`includeCovers: true`). Fix any AST, DOM, or cover safe-area violations, then **visually inspect `audit/video_audit_contact_sheet.png`** via `read_file` to verify typography, pacing variety, contrast, and zero overlap.
4. **Checkpoint 2 — Interactive Sidebar Player & Frame Annotations**:
   - Call `bentoreel_open_player` (`episodeDir`) to open or hot-reload the Sidebar Player (`ui://bentoreel/player.html` in `aux_pane`).
   - **PAUSE for user review**. The user can scrub frames, switch `Video` / `Cover 16:9` / `Cover 4:3`, toggle the `22% × 28%` safe-area grid, and attach accumulated **Frame Annotations** (`frame`, `mmss`, `activeSceneFile`, `note`).
   - On revision requests, edit the targeted `scenes/*.tsx` or `covers/cover.config.json`, re-run `bentoreel_inspect_frames`, inspect the updated contact sheet, and re-call `bentoreel_open_player` to hot-refresh the preview.
5. **Final Render & Release Package**:
   - After user sign-off, call `bentoreel_render_episode` (`preset: "1080p60"` default, or `"1080p30"` / `"4k60"` / `"4k30"`).
   - Deliver `<episodeId>-深度解读.mp4`, `<episodeId>-封面-16x9.png`, `<episodeId>-封面-4x3.png`, and `<episodeId>-发布文案.md` (with `timeline.json` `bilibiliTimestamps`).

### Mode B: Autonomous Single-Pass Mode (`--auto` / `"direct export"` / `"直接导出"`)

Triggered only when the user explicitly passes `--auto` or asks for direct/unattended export:
- Executes Steps 1–5 end-to-end without pausing at Checkpoints 1 or 2.
- **Still enforces every automated and visual gate**: `bentoreel_check_script`, `bentoreel_inspect_frames` (zero AST/DOM/safe-area violations), `read_file` visual check of `audit/video_audit_contact_sheet.png`, and `bentoreel_render_episode`.

---

## 4. Dual-Track Script & Anchor Sync Rules

Every beat inside `storyboard.json` separates what is **heard** from what is **read**:

- **`spokenText`** (TTS track):
  - Pure, natural speakable prose (`zh-CN` or target language).
  - **FORBIDDEN characters**: `%`, `$`, `->`, `→`, `>=`, `<=`, `!=`, `==`, `&&`, `||`, markdown (`**`, `` ` ``, `#`). Write `"百分之四十"` instead of `"40%"`, `"一点五美元"` instead of `"$1.50"`, `"流向"` instead of `"->"`.
  - Add brief phonetic anchors or hyphens around complex multi-syllable technical terms at sentence starts if TTS tends to swallow them.
- **`screenText`** (Editorial subtitle / focal summary track):
  - `<= 56` spoken units. Crisp editorial phrasing where exact symbols (`40%`, `$1.50`, `O(n log n)`) *are* welcome.
- **`anchorWords`**:
  - Array of exact substrings present verbatim in `spokenText` (e.g., `["KV Cache", "内存带宽墙"]`).
  - `bentoreel_synthesize_audio` maps each anchor word into `timeline.json` (`anchors`), letting scene components call `useAnchorFrame("内存带宽墙")` to fire visual reveals, camera pushes, and `<MotionSfx>` on the exact frame the narrator speaks the word.

---

## 5. Non-Negotiable Red Lines (Violating Any = Gate Failure)

1. **Zero Non-Deterministic Code**: Never write `Math.random()`, `Date.now()`, zero-arg `new Date()`, `performance.now()`, `crypto.randomUUID()`, `setTimeout`, `setInterval`, `requestAnimationFrame`, CSS `transition`/`animation`/`@keyframes`, Tailwind `animate-*`/`transition-*`, or unguarded `fetch`/`WebSocket` in render bodies. See [Remotion Best Practices](../remotion-best-practices/SKILL.md).
2. **Zero Cropping in `EditorialMediaFrame`**: Always render screenshots, papers, and brand assets with `objectFit: "contain"` inside `<EditorialMediaFrame>`—never crop dense UI or diagrams with `cover`.
3. **Zero Embedded Text in AI Cover Backdrops**: Prompt AI image generators strictly for clean, text-free 3D optical/material backdrops. All cover pills, headlines, highlight tokens, and `0°` focal cards are rendered deterministically in React via `BilibiliCover16x9` / `BilibiliCover4x3`.
4. **Hard-Enforced Bottom-Right `22% × 28%` Cover Safe Area**: On both `16:9` (`2560×1440`) and `4:3` (`1920×1440`) covers, `[x >= 72%, y >= 78%]` (`data-safe-area="bottom-right"`) must remain completely clear of foreground text, icons, or cards so Bilibili's duration badge never occludes content.
5. **Mandatory Pre-Render Inspection**: Never call `bentoreel_render_episode` until `bentoreel_inspect_frames` returns `ok: true` (zero AST/DOM/cover-safe-area violations) AND you have visually checked `audit/video_audit_contact_sheet.png`.
6. **Type-Safe Remotion Props & Offline Fonts**: Use TypeScript `type` (not `interface`) for `<Still>`/`<Composition>` props, and load fonts safely via `@bentoreel/engine`'s `loadEditorialFonts()` without calling `cancelRender()` offline.

---

## 6. MCP Toolset & `@bentoreel/engine` Reference

### BentoReel MCP Tools (Model-Callable)
| Tool | Purpose |
| :--- | :--- |
| `bentoreel_init_episode` | Scaffold `episodes/YYYY-MM-DD-<slug>/` with starter `thesis.md`, `storyboard.json`, `scenes/`, and `covers/`. |
| `bentoreel_check_script` | Pre-TTS linter: rejects forbidden symbols in `spokenText`, checks `screenText <= 56` units, verifies `anchorWords` matches, estimates duration. |
| `bentoreel_synthesize_audio` | Multi-driver TTS (`volcengine-doubao`, `google-gemini`, `edge-tts`, `external-wav`) + silence-window splicing + word/Viterbi alignment → `voiceover.wav` + `timeline.json`. |
| `bentoreel_inspect_frames` | Triple gate: AST determinism scan + Playwright Chromium geometry/overflow/overlap/cover-safe-area check + `audit/video_audit_contact_sheet.png`. |
| `bentoreel_open_player` | Bundles current episode and opens/updates the interactive Sidebar Player MCP App (`ui://bentoreel/player.html`). |
| `bentoreel_render_episode` | Multi-core headless render of `1080p60`/`4k60` MP4 + `2560×1440` & `1920×1440` `<Still>` PNG covers + timestamped release copy. |

*(Internal `["app"]`-visibility tools `bentoreel_app_get_bundle`, `bentoreel_app_list_episodes`, and `bentoreel_app_save_annotations` are invoked automatically by the Sidebar Player UI.)*

### `@bentoreel/engine` Exports
- **10 Visual Primitives**: `StageCanvas`, `CameraRig`, `KineticTypography`, `TopologyFlow`, `CausalLoop`, `DataStage`, `CodeAndFormulaBlock`, `EditorialMediaFrame`, `EditorialSubtitleBar`, `ChapterProgressRail`.
- **Audio & Sync**: `useAnchorFrame`, `useAnchorFrameGlobal`, `MotionSfx` (`"whoosh" | "tactile" | "glass" | "chapter"`), `AutoDuckedBgm`.
- **Theme & Motion**: `darkTheme`, `lightTheme`, `getTheme`, `FONT_STACKS`, `loadEditorialFonts`, `SPRING_PRESETS` (`crisp`, `snappy`, `cinematic`, `gentle`).
- **Runtime & Covers**: `useTimeline`, `useChapterTiming`, `useAssetUrl`, `BilibiliCover16x9`, `BilibiliCover4x3`, `EpisodePlayerComposition`, `createEpisodeRegistry`.

---

## 7. Deep Reference Routing (L3)

- **Cognitive 3-Q Examples, Arcs A/B/C & `storyboard.json` Schema**: [Narrative Arcs](./references/narrative-arcs.md)
- **Dark/Light Tokens, `CameraRig`, All 10 Primitives, `MotionSfx` & `AutoDuckedBgm`**: [Visual & Tone Guide](./references/visual-and-tone-guide.md)
- **`<Still>` 16:9 & 4:3 Covers, Safe Area, AI Backdrop Prompts & Bilibili Copy**: [Covers & Publishing](./references/covers-and-publishing.md)
- **Remotion 4.x Markup, Determinism, Transitions & Timing Rules**: [Remotion Best Practices](../remotion-best-practices/SKILL.md)
