# Narrative Arcs & Cognitive Penetration Gate

> L3 Reference for [BentoReel Skill](../SKILL.md). Defines `thesis.md`, `storyboard.json` (`StoryboardSchema`), the Cognitive Penetration 3-Question Gate, and templates/anti-patterns for **Arcs A, B, and C**.

---

## 1. Cognitive Penetration 3-Question Gate (`thesis.md`)

Every episode begins with `thesis.md` before `storyboard.json` is written. Its purpose is to eliminate surface-level "manual reading" summaries (`01 / 02 / 03` feature lists) and lock in an argument with genuine explanatory tension.

### Required `thesis.md` Structure

```markdown
# <Episode Title>

## 1. Surface Myth / Consensus（表象共识）
<What most practitioners or audiences casually believe.>

## 2. Underlying Constraint & Counter-Intuitive Truth（底层约束与反直觉真相）
<The physical, architectural, economic, or game-theoretic law driving the real outcome.>

## 3. Second-Order Consequence & Failure Boundary（二阶推论与失效边界）
<Hidden cost, feedback loop, and the exact regime where this truth reverses.>

## Core Thesis（唯一核心论点）
<One crisp, falsifiable thesis sentence uniting Q1 → Q2 → Q3.>

## Selected Arc & Tone Rhythm
- Arc: <A | B | C>
- Target Duration: <e.g., 240s / 4 min>
- Chapter Rhythm: <e.g., dark (Hook) → dark (Mechanism) → light (Tradeoff Map) → dark (Boundary) → light (Synthesis)>
```

### Worked Cognitive 3-Q Examples

- **Example 1 — Technical Architecture (Arc A)**: *"As foundation models get stronger, does the Agent Harness become a positive gain or negative drag?"*
  - **Q1 (Surface Myth)**: People assume scaffolding/workflows always help weak models and become redundant overhead once models get smart.
  - **Q2 (Underlying Constraint)**: A harness is not prompt sugar—it is an **externalized state, permission, and verification boundary**. When raw model capability rises without changing context entropy or tool irreversibility, unverified autonomy amplifies compounding error rates exponentially (`p^k` reliability collapse).
  - **Q3 (Second-Order Boundary)**: Over-constrained deterministic DAG harnesses choke stronger models (negative gain), whereas **minimal, verifiable constraint harnesses** (sandboxed execution + deterministic feedback + dynamic pruning) scale superlinearly with model intelligence—until tasks become purely single-turn closed-form reasoning.
- **Example 2 — Business & Strategy (Arc B)**: *"Why do vertically integrated hardware-software platforms tolerate lower initial margins?"*
  - **Q1 (Surface Myth)**: Conventional wisdom sees vertical integration as slow, capital-heavy, and uncompetitive against modular open ecosystems.
  - **Q2 (Underlying Constraint)**: Modularization minimizes short-term coordination cost only while interfaces are stable; when **joint optimization across thermal, silicon, compiler, and UX boundaries** yields non-linear performance-per-watt gains, open ecosystems suffer double marginalization and interface tax.
  - **Q3 (Second-Order Boundary)**: Vertical integration turns brittle when the underlying technology S-curve commoditizes and interface innovation shifts to third-party ecosystem breadth.
- **Example 3 — Mental Model / Paper (Arc C)**: *"Why adding lanes to a congested highway often makes traffic slower (Braess's Paradox)"*
  - **Q1 (Surface Myth)**: More capacity monotonically reduces congestion.
  - **Q2 (Underlying Constraint)**: Selfish routing seeks **Wardrop/Nash equilibrium**, not social optimum—a new zero-cost shortcut shifts individual incentives onto shared bottlenecks.
  - **Q3 (Second-Order Boundary)**: Removing capacity or introducing congestion pricing restores throughput only when demand is elastic or alternative routes exist.

---

## 2. Three Deep Narrative Arcs

### Arc A — First-Principles Dissection (`"A"`)
**Best for**: Systems engineering, AI architectures, compilers, hardware physics, protocols.

| Stage | Recommended Tone | Visual Metaphor | Core Objective |
| :--- | :--- | :--- | :--- |
| **1. Counter-Intuitive Hook** | `dark` | `KineticTypography` + high-contrast anomaly metric | Break Q1 immediately with a surprising failure or paradox. |
| **2. Legacy Approach Dead-End** | `dark` | `TopologyFlow` showing bottleneck / red warn node | Prove *why* naive fixes hit a hard wall. |
| **3. Layer-by-Layer Mechanism** | `dark` or `light` | `CameraRig` zoom-in on `TopologyFlow` / `CodeAndFormulaBlock` | Trace state transitions, latency/memory math, or execution loops at anchor words. |
| **4. Extreme Tradeoff & Scale** | `light` | `DataStage` (`scale` / `line` / `bars`) | Reveal orders-of-magnitude gaps across regimes. |
| **5. Failure Boundary & Philosophy** | `light` | `CausalLoop` + clean synthesis card | State Q3 boundary condition where the rule flips. |

### Arc B — Business Evolution & Game Theory (`"B"`)
**Best for**: Market structure, AI pricing economics, platform moats, competitive dynamics.

| Stage | Recommended Tone | Visual Metaphor | Core Objective |
| :--- | :--- | :--- | :--- |
| **1. Apparent Winner & Tension** | `dark` | `KineticTypography` + `EditorialMediaFrame` | Frame the surface consensus and hidden anomaly. |
| **2. Cost / Niche Asymmetry** | `dark` | `DataStage` (`bars` / `scale`) | Expose unit-economics or distribution asymmetry ignored by headlines. |
| **3. Inflection-Point Game Loop** | `light` | `CausalLoop` (`reinforcing` vs `balancing`) | Model how rational actors lock into an equilibrium. |
| **4. Moat vs Fragility Stress-Test** | `dark` | `TopologyFlow` or `DataStage` (`line`) | Show the structural shock that breaks the incumbent moat. |
| **5. Endgame Judgment** | `light` | `KineticTypography` + boundary matrix | Deliver Q3 second-order strategic conclusion. |

### Arc C — Mental Model & Contrast (`"C"`)
**Best for**: Methodologies, research papers, decision theory, cross-disciplinary explainers.

| Stage | Recommended Tone | Visual Metaphor | Core Objective |
| :--- | :--- | :--- | :--- |
| **1. Everyday Intuition Trap** | `dark` | `KineticTypography` | Recreate the relatable wrong intuition. |
| **2. Formal Model / Equation** | `dark` | `CodeAndFormulaBlock` + `CameraRig` push | Introduce the minimal formal model cleanly. |
| **3. Extreme Thought Experiment** | `light` | `CausalLoop` or `TopologyFlow` | Push variables to 0 or infinity to expose hidden behavior. |
| **4. Positive vs Negative Contrast** | `light` | Split `EditorialMediaFrame` / `DataStage` | Ground the abstraction in two concrete real-world cases. |
| **5. Transferable Rule** | `light` | `KineticTypography` + decision checklist | Give the viewer an actionable heuristic with explicit failure limits. |

---

## 3. Anti-Patterns to Reject

- **Flat Listicle Anti-Pattern**: Chapters titled `"第一点 / 第二点 / 第三点"` with identical layouts and zero causal dependency between chapters.
- **Monotone Visual Fatigue**: Keeping all 5 chapters in `tone: "dark"` (or all in `"light"`) without shifting lighting on dramatic turns. Alternate `"dark"` (tension/dissection) and `"light"` (framework/contrast/synthesis).
- **TTS-Hostile Spoken Track**: Putting `%`, `$`, `->`, `>=`, or Markdown `**bold**` inside `spokenText`. Always convert to natural spoken prose while preserving exact notation inside `screenText`.
- **Orphan Anchor Words**: Listing an `anchorWords` entry that does not appear as an exact substring of `spokenText` (caught by `bentoreel_check_script`).

---

## 4. `storyboard.json` Contract (`StoryboardSchema`)

```json
{
  "schemaVersion": "3.0",
  "episodeId": "2026-12-21-agent-harness-paradox",
  "title": "模型越强，Harness 是正收益还是负收益？",
  "subtitle": "从状态熵到可验证约束的第一性原理拆解",
  "thesis": "决定 Agent Harness 收益正负的不是模型智商高低，而是约束是否贴合不可逆边界与反馈验证闭环。",
  "cognitiveQuestions": {
    "surfaceMyth": "模型够强后，所有外部脚手架都会变成多余束缚。",
    "underlyingConstraint": "多步工具调用存在误差累乘与不可逆副作用，必须依赖外部状态机与确定性验证。",
    "secondOrderBoundary": "静态写死流程会压制强模型（负收益），最小可验证护栏则与模型能力呈正协同。"
  },
  "arc": "A",
  "fps": 60,
  "targetDurationSec": 260,
  "chapters": [
    {
      "id": "ch01-surface-myth",
      "title": "反直觉悖论：为什么强模型也会在长链任务翻车",
      "tone": "dark",
      "visualMetaphor": "单步百分之九十五准确率在二十步链路下指数级塌缩至百分之三十六",
      "sceneComponent": "Ch01SurfaceMyth",
      "durationHintSec": 45,
      "transition": "fade",
      "beats": [
        {
          "id": "ch01-b01",
          "spokenText": "很多人以为只要大模型足够聪明，外面的工程脚手架就全是多余累赘。",
          "screenText": "直觉误区：模型够强 = 脚手架多余？",
          "anchorWords": ["工程脚手架", "多余累赘"],
          "emphasis": "kinetic",
          "sfxKind": "whoosh",
          "cameraCue": { "mode": "wide", "zoom": 1.0 }
        }
      ]
    }
  ]
}
```

### Beat Field Checklist
- `id`: unique within the episode (e.g. `"ch01-b01"`).
- `spokenText`: pure speakable prose; zero `%`, `$`, `->`, `→`, `>=`, `<=`, `!=`, `==`, `&&`, `||`, `**`, `` ` ``.
- `screenText`: `<= 56` spoken units; concise focal readout.
- `anchorWords`: exact substrings of `spokenText`; keep 1–3 high-signal anchors per beat so visuals pulse cleanly with speech.
- `emphasis`: `"normal" | "kinetic" | "callout"`.
- `sfxKind`: `"whoosh" | "tactile" | "glass" | "chapter"`.
- `cameraCue`: `{ mode: "wide" | "focus" | "pan", target?: string, zoom?: number }` (`zoom` typically `1.0` to `2.2` on the `3840×2160` logical stage).
- `transition` (per chapter): `"fade" | "slide" | "wipe" | "optical-cut"`.
