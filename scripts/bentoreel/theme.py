"""Theme constants, color normalization, cross-platform CJK font resolution, and glyph/bounds guards."""

import os
import sys

DEFAULT_W, DEFAULT_H = 1920, 1080

# Steady ~240-255 chars/min single-speaker passionate tech-geek voiceover preset
GEEK_TTS_STYLE = (
    "Passionate, articulate Chinese tech geek sharing hands-on insights with peers, "
    "steady moderate pace, natural comfortable pauses between sentences, "
    "neither too fast nor too slow, clear crisp articulation, consistent warm timbre throughout"
)

PALETTE = {
    "bg_cream": (247, 246, 242),
    "ink_dark": (28, 35, 49),
    "ink_body": (62, 72, 88),
    "ink_muted": (118, 128, 143),
    "white": (255, 255, 255),
    "dark_ide": (30, 36, 48),
    "navy_cover": (14, 21, 38),
    "gray_bg": (237, 238, 240),
    "gray_bd": (203, 210, 219),
    "blue": ((233, 243, 252), (59, 130, 246), (29, 78, 216)),
    "amber": ((253, 243, 224), (245, 158, 11), (180, 83, 9)),
    "green": ((232, 247, 238), (16, 185, 129), (4, 120, 87)),
    "purple": ((242, 237, 252), (139, 92, 246), (109, 40, 217)),
    "red": ((254, 236, 236), (239, 68, 68), (185, 28, 28)),
    "pink": ((253, 236, 245), (225, 62, 138), (157, 23, 77)),
    "teal": ((230, 248, 246), (20, 184, 166), (15, 118, 110)),
    "openai_green": ((231, 246, 241), (16, 163, 127), (11, 114, 89)),
    "claude_terracotta": ((252, 240, 235), (217, 119, 87), (154, 74, 48)),
    "gemini_blue": ((235, 242, 254), (66, 133, 244), (26, 86, 196)),
}

# Characters known to render as tofu or suffer severe baseline shift in CJK Pillow text
_BANNED_GLYPHS = set("✕✖✗✘▸▹▾▴↻↺▼▽▲△⚡🔥💡🚀✨🎯📌🛠️⚠️✅❌")
_SAFE_SYMBOLS = set("✓×▶★☆!•·→←↑↓—–…")

_FONT_CANDIDATES = {
    "reg": (
        ("BENTO_FONT_REG", "BENTO_FONT_REG_INDEX"),
        (
            ("/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc", 2),
            ("/System/Library/Fonts/Hiragino Sans GB.ttc", 0),
            ("/System/Library/Fonts/STHeiti Light.ttc", 1),
            ("/Library/Fonts/Arial Unicode.ttf", 0),
        ),
    ),
    "bold": (
        ("BENTO_FONT_BOLD", "BENTO_FONT_BOLD_INDEX"),
        (
            ("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc", 2),
            ("/System/Library/Fonts/Hiragino Sans GB.ttc", 2),
            ("/System/Library/Fonts/STHeiti Medium.ttc", 1),
            ("/Library/Fonts/Arial Unicode.ttf", 0),
        ),
    ),
    "mono": (
        ("BENTO_FONT_MONO", "BENTO_FONT_MONO_INDEX"),
        (
            ("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc", 7),
            ("/usr/share/fonts/truetype/liberation2/LiberationMono-Bold.ttf", 0),
            ("/System/Library/Fonts/Menlo.ttc", 1),
            ("/System/Library/Fonts/Supplemental/Courier New Bold.ttf", 0),
            ("/Library/Fonts/Arial Unicode.ttf", 0),
        ),
    ),
}


def normalize_accent(accent) -> tuple[tuple[int, int, int], tuple[int, int, int], tuple[int, int, int]]:
    """Normalizes None, PALETTE key, 3-tuple of RGBs, or single RGB into (fill_rgb, accent_rgb, ink_rgb)."""
    if accent is None:
        return PALETTE["blue"]
    if isinstance(accent, str):
        if accent not in PALETTE:
            raise ValueError(f"Unknown PALETTE accent key: {accent!r}")
        val = PALETTE[accent]
        if isinstance(val[0], tuple):
            return val
        return (PALETTE["gray_bg"], val, PALETTE["ink_dark"])
    if isinstance(accent, (tuple, list)) and len(accent) >= 3:
        if len(accent) == 3 and isinstance(accent[0], (tuple, list)):
            parts = []
            for part in accent:
                if not isinstance(part, (tuple, list)) or len(part) < 3:
                    raise ValueError(f"Invalid RGB tuple in accent: {accent!r}")
                try:
                    parts.append(tuple(int(c) for c in part[:3]))
                except (TypeError, ValueError) as exc:
                    raise ValueError(f"Invalid RGB value in accent: {accent!r}") from exc
            return (parts[0], parts[1], parts[2])
        if any(isinstance(c, (tuple, list)) for c in accent):
            raise ValueError(f"Unsupported accent specification: {accent!r}")
        try:
            rgb = tuple(int(c) for c in accent[:3])
        except (TypeError, ValueError) as exc:
            raise ValueError(f"Unsupported accent specification: {accent!r}") from exc
        fill_rgb = tuple(min(255, int(round(c * 0.14 + 255 * 0.86))) for c in rgb)
        ink_rgb = tuple(max(0, int(round(c * 0.72))) for c in rgb)
        return (fill_rgb, rgb, ink_rgb)
    raise ValueError(f"Unsupported accent specification: {accent!r}")


def ease_out_cubic(t: float) -> float:
    t = max(0.0, min(1.0, float(t)))
    return 1.0 - (1.0 - t) ** 3


def ease_in_out_cubic(t: float) -> float:
    t = max(0.0, min(1.0, float(t)))
    return 4.0 * t * t * t if t < 0.5 else 1.0 - ((-2.0 * t + 2.0) ** 3) / 2.0


def format_mmss(sec: float) -> str:
    s = max(0, int(round(sec)))
    return f"{s // 60:02d}:{s % 60:02d}"


def _iter_font_specs(role: str):
    if role not in _FONT_CANDIDATES:
        raise ValueError(f"Unknown font role {role!r}; expected 'reg', 'bold', or 'mono'.")
    (path_env, idx_env), defaults = _FONT_CANDIDATES[role]
    env_path = os.environ.get(path_env, "").strip()
    if env_path:
        try:
            env_idx = int(os.environ.get(idx_env, "0"))
        except ValueError:
            env_idx = 0
        yield (env_path, env_idx)
    for spec in defaults:
        yield spec


def _resolve_font_spec(role: str) -> tuple[str, int]:
    """Resolves the first existing (font_path, face_index) candidate for 'reg', 'bold', or 'mono'."""
    for path, idx in _iter_font_specs(role):
        if path and os.path.exists(path):
            return (path, idx)
    return ("", 0)


def get_sc_font(size: int, bold: bool = True, mono: bool = False):
    """Lazily loads a cross-platform SC/monospace TrueType font, falling back to Pillow default."""
    from PIL import ImageFont

    role = "mono" if mono else ("bold" if bold else "reg")
    for path, idx in _iter_font_specs(role):
        if path and os.path.exists(path):
            try:
                return ImageFont.truetype(path, size, index=idx)
            except OSError:
                continue
    return ImageFont.load_default()


def load_1080p_fonts() -> dict:
    """Crisp typography scale calibrated for 1920x1080 Full-HD readability."""
    return {
        "xs": get_sc_font(21, bold=False),
        "xsb": get_sc_font(21, bold=True),
        "sm": get_sc_font(24, bold=False),
        "smb": get_sc_font(24, bold=True),
        "md": get_sc_font(28, bold=False),
        "mdb": get_sc_font(28, bold=True),
        "lg": get_sc_font(34, bold=True),
        "xl": get_sc_font(44, bold=True),
        "sub": get_sc_font(32, bold=True),
        "mono": get_sc_font(22, mono=True),
    }


_NON_RENDER_CONTROLS = frozenset(("\n", "\r", "\t"))
_DEFAULT_BOLD_CHECK_FONT = None


def _get_notdef_sig(font):
    """Returns cached (size, bytes) mask signature for noncharacter U+FFFF (.notdef), or None if unavailable/blank."""
    if font is None or not hasattr(font, "getmask"):
        return None
    cached = getattr(font, "_bento_notdef_sig", False)
    if cached is not False:
        return cached
    mask = font.getmask("\uffff")
    raw = bytes(mask)
    sig = (mask.size, raw) if any(raw) else None
    try:
        setattr(font, "_bento_notdef_sig", sig)
    except AttributeError:
        pass
    return sig


def _font_has_glyph(font, ch: str) -> bool:
    """Checks (with per-font O(1) cache) that `ch` does not fall back to `font`'s U+FFFF .notdef box."""
    if ch == " " or ch in _NON_RENDER_CONTROLS:
        return True
    if font is None or not hasattr(font, "getmask"):
        return True
    cache = getattr(font, "_bento_glyph_ok", None)
    if cache is None:
        cache = {}
        try:
            setattr(font, "_bento_glyph_ok", cache)
        except AttributeError:
            pass
    elif ch in cache:
        return cache[ch]
    notdef_sig = _get_notdef_sig(font)
    if notdef_sig is None:
        ok = True
    else:
        mask = font.getmask(ch)
        ok = (mask.size, bytes(mask)) != notdef_sig
    cache[ch] = ok
    return ok


def _is_unsafe_codepoint(ch: str) -> bool:
    if ch in _BANNED_GLYPHS:
        return True
    cp = ord(ch)
    return (
        0x1F000 <= cp <= 0x1FAFF
        or cp in (0xFE0F, 0x200D)
        or (0x2600 <= cp <= 0x27BF and ch not in _SAFE_SYMBOLS)
    )


def font_supports_text(font, txt: str) -> bool:
    """Returns True iff `font` is non-None and covers every printable glyph in `txt` without .notdef or banned emoji fallback."""
    if font is None:
        return False
    if not txt:
        return True
    for ch in dict.fromkeys(txt):
        if _is_unsafe_codepoint(ch) or not _font_has_glyph(font, ch):
            return False
    return True


def assert_safe_glyphs(txt: str, label: str = "text", font=None):
    """Deterministic anti-tofu lint: blocks color emojis and missing/.notdef glyphs at build time."""
    global _DEFAULT_BOLD_CHECK_FONT
    if not txt:
        return
    raw_path = getattr(font, "path", "") if font is not None else _resolve_font_spec("bold")[0]
    font_path = os.fsdecode(raw_path) if isinstance(raw_path, (str, bytes, os.PathLike)) and raw_path else ""
    is_hiragino = "Hiragino Sans GB" in font_path
    is_stheiti = "STHeiti" in font_path

    eff_font = font
    if eff_font is None and sys.modules.get("PIL.ImageFont") is not None and _resolve_font_spec("bold")[0]:
        if _DEFAULT_BOLD_CHECK_FONT is None:
            _DEFAULT_BOLD_CHECK_FONT = get_sc_font(24, bold=True)
        eff_font = _DEFAULT_BOLD_CHECK_FONT

    font_desc = ""
    if font_path:
        font_desc = os.path.basename(font_path)
    elif eff_font is not None and hasattr(eff_font, "getname"):
        try:
            font_desc = " ".join(x for x in eff_font.getname() if x)
        except Exception:
            font_desc = type(eff_font).__name__
    elif eff_font is not None:
        font_desc = type(eff_font).__name__

    for ch in dict.fromkeys(txt):
        cp = ord(ch)
        if _is_unsafe_codepoint(ch):
            raise ValueError(
                f"Unsafe glyph {ch!r} (U+{cp:04X}) in {label}: causes tofu or baseline drift in CJK fonts. "
                f"Replace with draw_vector_arrow(), draw_check_badge(), draw_cross_badge(), or safe symbols."
            )
        if eff_font is None and ((is_hiragino and ch in ("✓", "▶")) or (is_stheiti and ch == "✓")):
            raise ValueError(
                f"Missing platform glyph {ch!r} (U+{cp:04X}) in {label} for font '{font_path}': "
                f"use draw_check_badge() or draw_vector_arrow() instead."
            )
        if eff_font is not None and not _font_has_glyph(eff_font, ch):
            raise ValueError(
                f"Missing glyph {ch!r} (U+{cp:04X}) in {label} for font '{font_desc}' (renders as .notdef tofu box). "
                f"Use a CJK-capable font (e.g. fonts['smb']/fonts['xsb'] or font_supports_text() fallback), "
                f"or replace symbols with draw_vector_arrow()/draw_check_badge()/draw_cross_badge()."
            )


def assert_inside(child_box: list, parent_box: list, pad: int = 8, label: str = "element"):
    """Raises ValueError immediately if child_box overflows parent_box inner padding."""
    cx0, cy0, cx1, cy1 = child_box
    px0, py0, px1, py1 = parent_box
    if cx0 < px0 + pad or cy0 < py0 + pad or cx1 > px1 - pad or cy1 > py1 - pad:
        raise ValueError(
            f"Layout overflow on {label}: child {[int(v) for v in child_box]} exceeds parent "
            f"{[int(v) for v in parent_box]} (required inner pad={pad}px). "
            f"Use layout_vstack(), layout_grid(), or draw_pill_flow(..., bottom_y=...) instead of manual offsets."
        )
