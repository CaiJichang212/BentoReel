#!/usr/bin/env python3
"""Deterministic automated verification & architecture lint suite for BentoReel.

Prints a single compact JSON summary on stdout and exits 0 iff ALL checks pass.
"""

from __future__ import annotations

import argparse
import ast
import json
import os
import re
import subprocess
import sys
import time
import wave
from pathlib import Path

import numpy as np


ALLOWED_DAG: dict[str, set[str]] = {
    "theme": set(),
    "layout": {"theme"},
    "audio": {"theme"},
    "components": {"theme"},
    "roi": {"theme"},
    "assets": {"theme", "layout", "components"},
    "pipeline": {"theme", "components", "audio"},
}

NO_TOP_LEVEL_PIL_MODULES = {"theme", "layout", "audio"}


def _box_iou(a: tuple[int, int, int, int], b: tuple[int, int, int, int]) -> float:
    ix0 = max(a[0], b[0])
    iy0 = max(a[1], b[1])
    ix1 = min(a[2], b[2])
    iy1 = min(a[3], b[3])
    iw = max(0, ix1 - ix0)
    ih = max(0, iy1 - iy0)
    inter = iw * ih
    if inter <= 0:
        return 0.0
    area_a = max(0, a[2] - a[0]) * max(0, a[3] - a[1])
    area_b = max(0, b[2] - b[0]) * max(0, b[3] - b[1])
    denom = area_a + area_b - inter
    return float(inter) / float(denom) if denom > 0 else 0.0


def _match_mean_iou(gt_boxes: list[tuple[int, int, int, int]],
                    det_boxes: list[tuple[int, int, int, int]]) -> float:
    """Computes greedy 1-to-1 max-IoU matching mean across ground-truth and detected boxes."""
    if not gt_boxes or len(gt_boxes) != len(det_boxes):
        return 0.0
    pairs = []
    for gi, gb in enumerate(gt_boxes):
        for di, db in enumerate(det_boxes):
            pairs.append((_box_iou(gb, db), gi, di))
    pairs.sort(key=lambda x: x[0], reverse=True)
    used_g: set[int] = set()
    used_d: set[int] = set()
    matched_ious: list[float] = []
    for iou, gi, di in pairs:
        if gi not in used_g and di not in used_d:
            used_g.add(gi)
            used_d.add(di)
            matched_ious.append(iou)
    return float(sum(matched_ious) / len(gt_boxes)) if len(matched_ious) == len(gt_boxes) else 0.0


def _write_wav_mono(path: Path, sr: int, samples: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    pcm = np.clip(np.round(samples), -32768, 32767).astype(np.int16)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(int(sr))
        wf.writeframes(pcm.tobytes())


def _extract_internal_imports(tree: ast.AST) -> set[str]:
    """Extracts internal bentoreel submodule names imported anywhere in an AST."""
    found: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.ImportFrom):
            if node.level >= 1:
                if node.module:
                    found.add(node.module.split(".")[0])
                else:
                    for alias in node.names:
                        found.add(alias.name.split(".")[0])
            elif node.module and (node.module == "bentoreel" or node.module.startswith("bentoreel.")):
                parts = node.module.split(".")
                if len(parts) >= 2:
                    found.add(parts[1])
                else:
                    for alias in node.names:
                        found.add(alias.name.split(".")[0])
        elif isinstance(node, ast.Import):
            for alias in node.names:
                if alias.name.startswith("bentoreel."):
                    found.add(alias.name.split(".")[1])
    return found


def _iter_module_level_nodes(stmts: list[ast.stmt]):
    """Yields AST nodes at module scope (descending into if/try/with/for/while, NOT into functions/classes)."""
    for stmt in stmts:
        if isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            continue
        yield stmt
        for field_name in ("body", "orelse", "finalbody"):
            sub = getattr(stmt, field_name, None)
            if isinstance(sub, list):
                yield from _iter_module_level_nodes(sub)
        if isinstance(stmt, ast.Try):
            for handler in stmt.handlers:
                yield from _iter_module_level_nodes(handler.body)


def _find_pil_imports_at_module_level(tree: ast.Module) -> list[str]:
    """Returns any module-top-level PIL import strings."""
    hits: list[str] = []
    for node in _iter_module_level_nodes(tree.body):
        if isinstance(node, ast.Import):
            for alias in node.names:
                if alias.name == "PIL" or alias.name.startswith("PIL."):
                    hits.append(f"import {alias.name}")
        elif isinstance(node, ast.ImportFrom):
            if node.module and (node.module == "PIL" or node.module.startswith("PIL.")):
                hits.append(f"from {node.module} import ...")
    return hits


def _find_pil_imports_inside_functions(tree: ast.Module) -> list[tuple[str, str]]:
    """Returns list of (func_name, import_desc) for PIL imports inside function bodies."""
    hits: list[tuple[str, str]] = []
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            for sub in ast.walk(node):
                if isinstance(sub, ast.Import):
                    for alias in sub.names:
                        if alias.name == "PIL" or alias.name.startswith("PIL."):
                            hits.append((node.name, f"import {alias.name}"))
                elif isinstance(sub, ast.ImportFrom):
                    if sub.module and (sub.module == "PIL" or sub.module.startswith("PIL.")):
                        hits.append((node.name, f"from {sub.module} import ..."))
    return hits


def _check_init_signature_parity(pkg_dir: Path) -> list[str]:
    """Verifies that inline `# (arg1, arg2, ...)` signature comments in __init__.py match real function defs."""
    errors: list[str] = []
    init_path = pkg_dir / "__init__.py"
    if not init_path.is_file():
        return ["Missing __init__.py for signature parity check"]

    func_params: dict[str, list[str]] = {}
    for py_path in sorted(pkg_dir.glob("*.py")):
        if py_path.stem in ("__init__", "__main__"):
            continue
        tree = ast.parse(py_path.read_text(encoding="utf-8"), filename=str(py_path))
        for node in tree.body:
            if isinstance(node, ast.FunctionDef):
                func_params[node.name] = [a.arg for a in node.args.posonlyargs] + [a.arg for a in node.args.args]

    sig_re = re.compile(r'^\s*(?:"([A-Za-z_]\w*)"\s*:\s*"\.[A-Za-z_]\w*"|([A-Za-z_]\w*))\s*,?\s*#\s*\(([^)]*)\)')
    for lineno, line in enumerate(init_path.read_text(encoding="utf-8").splitlines(), start=1):
        m = sig_re.match(line)
        if not m:
            continue
        fn_name = m.group(1) or m.group(2)
        if fn_name not in func_params:
            continue
        raw_args = m.group(3).strip()
        if not raw_args:
            continue
        doc_prefix: list[str] = []
        for part in raw_args.split(","):
            tok = part.strip()
            if not tok or tok == "..." or tok.startswith("*"):
                break
            pname = tok.split("=", 1)[0].split(":", 1)[0].strip()
            if pname:
                doc_prefix.append(pname)
        real_params = func_params[fn_name]
        if real_params[:len(doc_prefix)] != doc_prefix:
            errors.append(
                f"__init__.py:{lineno} signature drift on {fn_name}(): "
                f"comment prefix {doc_prefix} != real params {real_params[:len(doc_prefix)]}"
            )
    return errors


def check_architecture_lint(suite_root: Path) -> dict:
    """Check 1 — AST Dependency DAG, Zero-Top-Level-PIL Lint, Legacy Removal, and PIL-Blocked Subprocess."""
    t0 = time.perf_counter()
    scripts_dir = suite_root / "scripts"
    pkg_dir = scripts_dir / "bentoreel"
    errors: list[str] = []
    dag_actual: dict[str, list[str]] = {}

    if not pkg_dir.is_dir():
        return {"ok": False, "errors": [f"Missing package directory: {pkg_dir}"], "elapsed_sec": 0.0}

    py_files = sorted(pkg_dir.glob("*.py"))
    if not py_files:
        errors.append(f"No .py files found in {pkg_dir}")

    for py_path in py_files:
        mod_name = py_path.stem
        src = py_path.read_text(encoding="utf-8")
        if "split_unified_wav_chapters" in src:
            errors.append(f"{py_path.name}: forbidden legacy symbol 'split_unified_wav_chapters' found in source")
        try:
            tree = ast.parse(src, filename=str(py_path))
        except SyntaxError as exc:
            errors.append(f"{py_path.name}: syntax error: {exc}")
            continue

        if mod_name in ALLOWED_DAG:
            imported = _extract_internal_imports(tree)
            dag_actual[mod_name] = sorted(imported)
            disallowed = imported - ALLOWED_DAG[mod_name]
            if disallowed:
                errors.append(
                    f"{py_path.name}: disallowed internal imports {sorted(disallowed)} "
                    f"(allowed: {sorted(ALLOWED_DAG[mod_name])})"
                )

        if mod_name in NO_TOP_LEVEL_PIL_MODULES:
            top_pil = _find_pil_imports_at_module_level(tree)
            if top_pil:
                errors.append(f"{py_path.name}: module-top-level PIL imports forbidden: {top_pil}")
            nested_pil = _find_pil_imports_inside_functions(tree)
            for fn_name, desc in nested_pil:
                if not (mod_name == "theme" and fn_name == "get_sc_font"):
                    errors.append(f"{py_path.name}: unexpected nested PIL import in {fn_name}(): {desc}")

    for expected_mod in ALLOWED_DAG:
        if not (pkg_dir / f"{expected_mod}.py").is_file():
            errors.append(f"Missing expected module: {pkg_dir / (expected_mod + '.py')}")

    errors.extend(_check_init_signature_parity(pkg_dir))

    legacy_paths = [
        scripts_dir / "bento_video_kit.py",
        scripts_dir / "bento_video_kit",
        suite_root / "references" / "video-and-audio-patterns.md",
    ]
    for lp in legacy_paths:
        if lp.exists():
            errors.append(f"Legacy file must not exist: {lp}")

    env = os.environ.copy()
    existing_pp = env.get("PYTHONPATH", "")
    env["PYTHONPATH"] = f"{scripts_dir}{os.pathsep}{existing_pp}" if existing_pp else str(scripts_dir)

    pil_block_snippet = (
        "import sys; sys.modules['PIL'] = None; "
        "import bentoreel as kit; "
        "assert not hasattr(kit, 'split_unified_wav_chapters'), 'legacy symbol exposed'; "
        "boxes = kit.layout_bento([0, 0, 1920, 1080], '1|2'); "
        "assert len(boxes) == 3, f'expected 3 boxes, got {len(boxes)}'; "
        "res = kit.validate_beats([{'ch_idx': 1, 'vstep': 1, 'spoken': '纯文本无符号口播测试', 'sub': '纯文本字幕'}]); "
        "assert res['ok'] is True, f'validate_beats failed: {res}'"
    )
    proc_block = subprocess.run(
        [sys.executable, "-c", pil_block_snippet],
        env=env,
        capture_output=True,
        text=True,
        timeout=30,
    )
    if proc_block.returncode != 0:
        errors.append(
            f"PIL-blocked subprocess failed (rc={proc_block.returncode}): "
            f"{(proc_block.stderr or proc_block.stdout).strip()}"
        )

    proc_cli = subprocess.run(
        [sys.executable, "-m", "bentoreel", "--help"],
        env=env,
        capture_output=True,
        text=True,
        timeout=30,
    )
    if proc_cli.returncode != 0:
        errors.append(
            f"python3 -m bentoreel --help failed (rc={proc_cli.returncode}): "
            f"{(proc_cli.stderr or proc_cli.stdout).strip()}"
        )

    cli_pil_block_snippet = (
        "import runpy, sys; sys.modules['PIL'] = None; "
        "sys.argv = ['bentoreel', '--help']; "
        "runpy.run_module('bentoreel', run_name='__main__')"
    )
    proc_cli_block = subprocess.run(
        [sys.executable, "-c", cli_pil_block_snippet],
        env=env,
        capture_output=True,
        text=True,
        timeout=30,
    )
    if proc_cli_block.returncode != 0:
        errors.append(
            f"PIL-blocked python3 -m bentoreel --help failed (rc={proc_cli_block.returncode}): "
            f"{(proc_cli_block.stderr or proc_cli_block.stdout).strip()}"
        )

    return {
        "ok": len(errors) == 0,
        "dag": dag_actual,
        "pil_blocked_rc": proc_block.returncode,
        "cli_help_rc": proc_cli.returncode,
        "cli_help_pil_blocked_rc": proc_cli_block.returncode,
        "errors": errors,
        "elapsed_sec": round(time.perf_counter() - t0, 2),
    }


def _draw_synthetic_card(draw, box: tuple[int, int, int, int],
                         fill: tuple[int, int, int], accent: tuple[int, int, int],
                         border_color: tuple[int, int, int] | None = None,
                         border_width: int = 1, radius: int = 26) -> None:
    x0, y0, x1, y1 = box
    bw, bh = x1 - x0, y1 - y0
    draw.rounded_rectangle(
        [x0, y0, x1 - 1, y1 - 1],
        radius=radius,
        fill=fill,
        outline=border_color,
        width=border_width if border_color is not None else 0,
    )
    # Draw realistic inner pill + text-like bars so accent sampler and interior flood-fill are exercised
    pad_x = max(18, int(bw * 0.07))
    pad_y = max(18, int(bh * 0.08))
    pill_w = min(max(70, int(bw * 0.34)), bw - 2 * pad_x)
    pill_h = min(28, max(16, int(bh * 0.11)))
    if pill_w > 20 and pill_h > 10:
        draw.rounded_rectangle(
            [x0 + pad_x, y0 + pad_y, x0 + pad_x + pill_w, y0 + pad_y + pill_h],
            radius=pill_h // 2,
            fill=accent,
        )
    cur_y = y0 + pad_y + pill_h + 18
    for row_i, frac in enumerate((0.78, 0.64, 0.72, 0.50)):
        if cur_y + 14 >= y1 - pad_y:
            break
        line_w = int((bw - 2 * pad_x) * frac)
        col = (40, 48, 62) if row_i == 0 else (112, 122, 138)
        h_bar = 14 if row_i == 0 else 10
        draw.rounded_rectangle([x0 + pad_x, cur_y, x0 + pad_x + line_w, cur_y + h_bar], radius=4, fill=col)
        cur_y += h_bar + 14


def _draw_header_and_title(img, compact: bool = False,
                           subtitle_drop_shadow: bool = False) -> None:
    from PIL import Image, ImageDraw, ImageFilter

    w, h = img.size
    draw = ImageDraw.Draw(img)
    if compact:
        # Compact header + title ending strictly at <= 0.18h (<= 288px for h=1600)
        draw.rounded_rectangle([390, 44, 810, 88], radius=22, fill=(59, 130, 246))
        draw.rounded_rectangle([170, 128, 1030, 198], radius=16, fill=(24, 32, 48))
        draw.rounded_rectangle([290, 224, 910, 268], radius=12, fill=(100, 112, 130))
        return

    # Standard header badge + title block ending around y=340 (~0.21h)
    draw.rounded_rectangle([380, 56, 820, 104], radius=24, fill=(37, 99, 235))
    draw.rounded_rectangle([140, 146, 1060, 228], radius=16, fill=(22, 28, 42))

    if subtitle_drop_shadow:
        # Soft gray subtitle drop-shadow above Row 1 to stress-test band segmentation
        sh = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        sdraw = ImageDraw.Draw(sh)
        sdraw.rounded_rectangle([240, 266, 960, 324], radius=18, fill=(110, 118, 130, 120))
        sh = sh.filter(ImageFilter.GaussianBlur(radius=10))
        base_rgba = img.convert("RGBA")
        base_rgba.alpha_composite(sh)
        img.paste(base_rgba.convert("RGB"))
        draw = ImageDraw.Draw(img)
        draw.rounded_rectangle([246, 260, 954, 314], radius=16, fill=(255, 255, 255), outline=(210, 214, 222), width=2)
        draw.rounded_rectangle([320, 278, 880, 296], radius=6, fill=(90, 102, 120))
    else:
        draw.rounded_rectangle([260, 264, 940, 316], radius=14, fill=(104, 114, 132))


def _synthesize_topology_posters(work_dir: Path) -> list[dict]:
    """Synthesizes 5 challenging 1200x1600 Bento posters with exact ground-truth boxes."""
    from PIL import Image, ImageDraw

    w, h = 1200, 1600
    specs = []

    # 1. 1+2_white_nobanner: 3 pure #FFFFFF cards with 1px #E2E5EC border on #FAF9F5, NO banner
    bg1 = (250, 249, 245)
    img1 = Image.new("RGB", (w, h), bg1)
    _draw_header_and_title(img1, compact=False, subtitle_drop_shadow=False)
    d1 = ImageDraw.Draw(img1)
    c1_boxes = [
        (60, 380, 1140, 900),
        (60, 932, 584, 1520),
        (616, 932, 1140, 1520),
    ]
    acc1 = [(37, 99, 235), (16, 185, 129), (245, 158, 11)]
    for bx, ac in zip(c1_boxes, acc1):
        _draw_synthetic_card(d1, bx, fill=(255, 255, 255), accent=ac, border_color=(226, 229, 236), border_width=1)
    p1 = work_dir / "1plus2_white_nobanner.png"
    img1.save(p1)
    specs.append({
        "name": "1+2_white_nobanner",
        "path": p1,
        "gt_cards": c1_boxes,
        "expect_banner": False,
    })

    # 2. 2x2_pastel_shadow_banner: 4 cards incl. claude_terracotta (252,240,235) on #F7F6F2 + subtitle drop-shadow + banner
    bg2 = (247, 246, 242)
    img2 = Image.new("RGB", (w, h), bg2)
    _draw_header_and_title(img2, compact=False, subtitle_drop_shadow=True)
    d2 = ImageDraw.Draw(img2)
    c2_boxes = [
        (60, 380, 584, 836),
        (616, 380, 1140, 836),
        (60, 868, 584, 1324),
        (616, 868, 1140, 1324),
    ]
    fills2 = [(252, 240, 235), (235, 244, 255), (236, 250, 243), (245, 239, 255)]
    acc2 = [(217, 119, 87), (59, 130, 246), (16, 185, 129), (139, 92, 246)]
    for bx, fl, ac in zip(c2_boxes, fills2, acc2):
        _draw_synthetic_card(d2, bx, fill=fl, accent=ac, border_color=(224, 220, 214), border_width=2)
    b2_box = (60, 1364, 1140, 1528)
    _draw_synthetic_card(d2, b2_box, fill=(254, 243, 220), accent=(234, 88, 12), border_color=(240, 200, 140), border_width=2, radius=22)
    p2 = work_dir / "2x2_pastel_shadow_banner.png"
    img2.save(p2)
    specs.append({
        "name": "2x2_pastel_shadow_banner",
        "path": p2,
        "gt_cards": c2_boxes,
        "expect_banner": True,
        "gt_banner": b2_box,
    })

    # 3. 1bar2_rowspan: 1|2 Row-Span (left tall card + right 2 stacked cards), NO banner
    bg3 = (248, 248, 244)
    img3 = Image.new("RGB", (w, h), bg3)
    _draw_header_and_title(img3, compact=False, subtitle_drop_shadow=False)
    d3 = ImageDraw.Draw(img3)
    c3_boxes = [
        (60, 380, 560, 1520),
        (596, 380, 1140, 932),
        (596, 968, 1140, 1520),
    ]
    fills3 = [(237, 244, 255), (255, 255, 255), (238, 251, 245)]
    acc3 = [(37, 99, 235), (239, 68, 68), (16, 185, 129)]
    for bx, fl, ac in zip(c3_boxes, fills3, acc3):
        _draw_synthetic_card(d3, bx, fill=fl, accent=ac, border_color=(218, 224, 234), border_width=2)
    p3 = work_dir / "1bar2_rowspan.png"
    img3.save(p3)
    specs.append({
        "name": "1bar2_rowspan",
        "path": p3,
        "gt_cards": c3_boxes,
        "expect_banner": False,
    })

    # 4. 2plus3_five_banner: 5 asymmetric cards (2 top + 3 bottom) + bottom reminder banner
    bg4 = (249, 248, 244)
    img4 = Image.new("RGB", (w, h), bg4)
    _draw_header_and_title(img4, compact=False, subtitle_drop_shadow=False)
    d4 = ImageDraw.Draw(img4)
    c4_boxes = [
        (60, 380, 584, 824),
        (616, 380, 1140, 824),
        (60, 860, 400, 1320),
        (430, 860, 770, 1320),
        (800, 860, 1140, 1320),
    ]
    fills4 = [(236, 245, 255), (253, 241, 234), (237, 250, 242), (246, 240, 255), (255, 248, 232)]
    acc4 = [(59, 130, 246), (234, 88, 12), (16, 185, 129), (139, 92, 246), (245, 158, 11)]
    for bx, fl, ac in zip(c4_boxes, fills4, acc4):
        _draw_synthetic_card(d4, bx, fill=fl, accent=ac, border_color=(220, 222, 228), border_width=2)
    b4_box = (60, 1364, 1140, 1526)
    _draw_synthetic_card(d4, b4_box, fill=(254, 240, 232), accent=(220, 38, 38), border_color=(240, 200, 190), border_width=2, radius=22)
    p4 = work_dir / "2plus3_five_banner.png"
    img4.save(p4)
    specs.append({
        "name": "2plus3_five_banner",
        "path": p4,
        "gt_cards": c4_boxes,
        "expect_banner": True,
        "gt_banner": b4_box,
    })

    # 5. 3x2_compact_nobanner: compact header+title ending at 0.18h, 6 cards (3 rows x 2 cols), NO banner
    bg5 = (248, 249, 252)
    img5 = Image.new("RGB", (w, h), bg5)
    _draw_header_and_title(img5, compact=True, subtitle_drop_shadow=False)
    d5 = ImageDraw.Draw(img5)
    c5_boxes = [
        (60, 316, 584, 692),
        (616, 316, 1140, 692),
        (60, 724, 584, 1100),
        (616, 724, 1140, 1100),
        (60, 1132, 584, 1520),
        (616, 1132, 1140, 1520),
    ]
    fills5 = [
        (238, 245, 255), (255, 244, 236),
        (238, 250, 244), (247, 241, 255),
        (255, 250, 235), (236, 249, 252),
    ]
    acc5 = [
        (59, 130, 246), (249, 115, 22),
        (16, 185, 129), (139, 92, 246),
        (245, 158, 11), (6, 182, 212),
    ]
    for bx, fl, ac in zip(c5_boxes, fills5, acc5):
        _draw_synthetic_card(d5, bx, fill=fl, accent=ac, border_color=(218, 224, 236), border_width=2)
    p5 = work_dir / "3x2_compact_nobanner.png"
    img5.save(p5)
    specs.append({
        "name": "3x2_compact_nobanner",
        "path": p5,
        "gt_cards": c5_boxes,
        "expect_banner": False,
    })

    return specs


def check_gif_topologies(scripts_dir: Path, out_dir: Path) -> dict:
    """Check 2 — 5 Challenging Synthetic Bento Topologies GIF Regression + partial boxes_override."""
    from PIL import Image

    t0 = time.perf_counter()
    if str(scripts_dir) not in sys.path:
        sys.path.insert(0, str(scripts_dir))
    import animate_bento_poster_gif as gif_mod

    topo_dir = out_dir / "gif_topologies"
    topo_dir.mkdir(parents=True, exist_ok=True)
    specs = _synthesize_topology_posters(topo_dir)

    errors: list[str] = []
    results: list[dict] = []

    for sp in specs:
        name = sp["name"]
        poster_path = sp["path"]
        gt_cards = sp["gt_cards"]
        expect_banner = sp["expect_banner"]

        arr = np.array(Image.open(poster_path).convert("RGB"))
        bg_rgb = gif_mod.sample_poster_bg(arr)
        det_boxes, _valleys = gif_mod.detect_bento_boxes(arr, bg_rgb=bg_rgb)
        card_keys = sorted([k for k in det_boxes if re.fullmatch(r"card\d+", k)], key=lambda k: int(k[4:]))
        det_cards = [tuple(int(v) for v in det_boxes[k]) for k in card_keys]
        det_has_banner = "banner" in det_boxes
        mean_iou = _match_mean_iou(gt_cards, det_cards)

        sub_work = topo_dir / f"work_{name.replace('+', 'plus').replace('|', 'bar')}"
        out_gif = topo_dir / f"{name.replace('+', 'plus').replace('|', 'bar')}.gif"
        gif_res = gif_mod.build_bento_gif(str(poster_path), str(out_gif), str(sub_work))

        case_errs: list[str] = []
        if len(det_cards) != len(gt_cards):
            case_errs.append(f"{name}: expected card_count={len(gt_cards)}, got {len(det_cards)}")
        if det_has_banner is not expect_banner:
            case_errs.append(f"{name}: expected has_banner={expect_banner}, got {det_has_banner}")
        if mean_iou < 0.94:
            case_errs.append(f"{name}: mean box IoU {mean_iou:.4f} < 0.94")
        if gif_res.get("status") != "ok":
            case_errs.append(f"{name}: build_bento_gif status={gif_res.get('status')!r}")
        if gif_res.get("card_count") != len(gt_cards):
            case_errs.append(f"{name}: gif card_count={gif_res.get('card_count')} != {len(gt_cards)}")
        if gif_res.get("has_banner") is not expect_banner:
            case_errs.append(f"{name}: gif has_banner={gif_res.get('has_banner')} != {expect_banner}")
        if not out_gif.is_file() or out_gif.stat().st_size < 1024:
            case_errs.append(f"{name}: GIF missing or too small: {out_gif}")

        errors.extend(case_errs)
        results.append({
            "name": name,
            "ok": len(case_errs) == 0,
            "card_count": len(det_cards),
            "has_banner": det_has_banner,
            "mean_iou": round(mean_iou, 4),
            "gif_kb": gif_res.get("size_kb"),
            "frames": gif_res.get("frames"),
        })

    # Partial boxes_override={"card2": ...} regression
    ov_poster = specs[0]["path"]
    ov_box = (64, 936, 580, 1516)
    ov_gif = topo_dir / "override_card2.gif"
    ov_work = topo_dir / "work_override_card2"
    override_ok = True
    try:
        ov_res = gif_mod.build_bento_gif(
            str(ov_poster),
            str(ov_gif),
            str(ov_work),
            boxes_override={"card2": ov_box},
        )
        if ov_res.get("status") != "ok" or not ov_gif.is_file() or ov_gif.stat().st_size < 1024:
            override_ok = False
            errors.append("boxes_override: invalid GIF output or non-ok status")
        if ov_res.get("boxes", {}).get("card2") != list(ov_box):
            override_ok = False
            errors.append(f"boxes_override: card2 mismatch {ov_res.get('boxes', {}).get('card2')} != {list(ov_box)}")
    except Exception as exc:
        override_ok = False
        errors.append(f"boxes_override raised {type(exc).__name__}: {exc}")

    return {
        "ok": len(errors) == 0,
        "topologies": results,
        "partial_override_ok": override_ok,
        "errors": errors,
        "elapsed_sec": round(time.perf_counter() - t0, 2),
    }


def check_video_and_audio(scripts_dir: Path, out_dir: Path) -> dict:
    """Check 3 — Audio Viterbi DP, Dual-Line Bottom-Anchored Subtitle, 1-Based ch_idx & episode_template --self-test."""
    t0 = time.perf_counter()
    if str(scripts_dir) not in sys.path:
        sys.path.insert(0, str(scripts_dir))
    import bentoreel as kit

    va_dir = out_dir / "video_and_audio"
    va_dir.mkdir(parents=True, exist_ok=True)
    errors: list[str] = []

    # 3.0 Deterministic anti-tofu font cmap, .notdef gate, and draw_metric_bar_row auto-fallback checks
    from PIL import Image, ImageDraw, ImageFont
    from bentoreel import theme as theme_mod

    mono_primary = theme_mod._FONT_CANDIDATES["mono"][1][0]
    if mono_primary != ("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc", 7):
        errors.append(f"Expected NotoSansCJK-Bold.ttc index=7 as primary mono font, got {mono_primary!r}")

    fonts = kit.load_1080p_fonts()
    latin_only_font = ImageFont.load_default()
    cjk_metric_samples = ("~0 ms 零延迟", "原生 100%", "最高优先级", "3 级独立")

    if not kit.font_supports_text(latin_only_font, "100%"):
        errors.append("font_supports_text(latin_only_font, '100%') unexpectedly returned False")
    if kit.font_supports_text(None, "100%"):
        errors.append("font_supports_text(None, '100%') unexpectedly returned True")

    for sample in cjk_metric_samples:
        if kit.font_supports_text(latin_only_font, sample):
            errors.append(f"font_supports_text(latin_only_font, {sample!r}) failed to detect missing CJK glyphs")
        if not kit.font_supports_text(fonts["smb"], sample):
            errors.append(f"font_supports_text(fonts['smb'], {sample!r}) unexpectedly returned False")
        try:
            kit.assert_safe_glyphs(sample, label="notdef_probe", font=latin_only_font)
            errors.append(f"assert_safe_glyphs({sample!r}, font=latin_only_font) failed to block .notdef tofu")
        except ValueError as exc:
            if ".notdef" not in str(exc):
                errors.append(f"assert_safe_glyphs({sample!r}) raised unexpected ValueError: {exc}")
        kit.assert_safe_glyphs(sample, label="cjk_probe", font=fonts["smb"])

    # Control characters (\n, \t) must not trigger false positives on STHeiti/Menlo
    kit.assert_safe_glyphs("第一行\n第二行\t100%", label="multiline_control", font=fonts["smb"])

    # Verify draw_metric_bar_row auto-falls back from Latin-only mono font to fonts['smb'] and renders crisp ink
    forced_latin_fonts = {**fonts, "mono": latin_only_font}
    for font_set_name, fset in (("forced_latin_mono", forced_latin_fonts), ("system_fonts", fonts)):
        canvas = Image.new("RGB", (820, 420), (255, 255, 255))
        cdraw = ImageDraw.Draw(canvas)
        cy = 24
        for sample in cjk_metric_samples:
            cy, _bbox = kit.draw_metric_bar_row(
                cdraw, [10, 10, 810, 410], cy, "规则优先级指标", sample, 0.85, fset, (239, 68, 68)
            )
            cy += 22
        right_half = np.array(canvas)[:, 520:790]
        ink_px = int(np.sum(np.any(right_half != 255, axis=2)))
        if ink_px < 100:
            errors.append(f"draw_metric_bar_row({font_set_name}) rendered too few right-side value pixels ({ink_px})")

    # 3.1 validate_beats rejects '%' and '$' in spoken
    res_pct = kit.validate_beats([{"ch_idx": 1, "vstep": 1, "spoken": "速度提升了 50%", "sub": "速度提升 50%"}])
    res_usd = kit.validate_beats([{"ch_idx": 1, "vstep": 1, "spoken": "成本只要 $20", "sub": "成本 $20"}])
    res_ok = kit.validate_beats([{"ch_idx": 1, "vstep": 1, "spoken": "速度提升百分之五十，只要二十美元。", "sub": "速度 +50% | $20"}])
    if res_pct["ok"] or not any("%" in e for e in res_pct["errors"]):
        errors.append(f"validate_beats failed to reject '%': {res_pct}")
    if res_usd["ok"] or not any("$" in e for e in res_usd["errors"]):
        errors.append(f"validate_beats failed to reject '$': {res_usd}")
    if not res_ok["ok"]:
        errors.append(f"validate_beats rejected clean spoken beat: {res_ok}")

    # 3.2 Viterbi DP symmetrical head/tail guard on 12s 24kHz mono WAV
    sr = 24000
    dur_s = 12.0
    n_samples = int(sr * dur_s)
    t_axis = np.arange(n_samples, dtype=np.float32) / float(sr)
    wave_sig = 7500.0 * np.sin(2.0 * np.pi * 240.0 * t_axis) + 2500.0 * np.sin(2.0 * np.pi * 480.0 * t_axis)
    # Distracting early pause at 0.80s, real pauses at 4.00s and 8.00s, distracting late pause at 11.45s
    pauses_spec = [
        (0.55, 1.05),   # center 0.80s (distractor)
        (3.82, 4.18),   # center 4.00s (true split 1)
        (7.82, 8.18),   # center 8.00s (true split 2)
        (11.20, 11.70), # center 11.45s (distractor)
    ]
    for p0, p1 in pauses_spec:
        wave_sig[int(p0 * sr):int(p1 * sr)] = 0.0
    dp_wav = va_dir / "viterbi_12s.wav"
    _write_wav_mono(dp_wav, sr, wave_sig)

    dp_beats = [
        {"ch_idx": 1, "ch_title": "第一章", "vstep": 1, "spoken": "第一段内容长度完全一致测试", "sub": "第一段"},
        {"ch_idx": 1, "ch_title": "第一章", "vstep": 2, "spoken": "第二段内容长度完全一致测试", "sub": "第二段"},
        {"ch_idx": 2, "ch_title": "第二章", "vstep": 1, "spoken": "第三段内容长度完全一致测试", "sub": "第三段"},
    ]
    _padded, _tot, _chs, aligned_segs = kit.align_beats_with_pauses(
        str(dp_wav), dp_beats, tail_pad=1.0, out_padded_wav=str(va_dir / "viterbi_12s_padded.wav")
    )
    split1 = float(aligned_segs[0]["g1"])
    split2 = float(aligned_segs[1]["g1"])
    if not (3.2 <= split1 <= 4.8):
        errors.append(f"Viterbi DP split1={split1:.3f} outside [3.2, 4.8]")
    if not (7.2 <= split2 <= 8.8):
        errors.append(f"Viterbi DP split2={split2:.3f} outside [7.2, 8.8]")

    # 3.3 bake_subtitle_bar: (a) 68-char mixed CJK/English subtitle + (b) dual-line wrap stress test
    # Both must render cleanly within margins and leave arr[1070:1080, :] 100% unmodified.
    base_1080 = np.full((1080, 1920, 3), (247, 246, 242), dtype=np.uint8)
    sentinel_bar = np.full((10, 1920, 3), (17, 123, 231), dtype=np.uint8)
    base_1080[1070:1080, :] = sentinel_bar
    long_sub = "我们用 Python 3.12 和 NumPy 引擎把 1080p Bento 视频双行字幕严格锚定在底部进度条上方，绝不遮挡任何像素！"
    assert len(long_sub) == 68, f"Expected 68-char subtitle, got {len(long_sub)}"
    dual_line_sub = (
        "我们用 Python 与 NumPy 零拷贝引擎把高密度 Bento 技术科普视频双行字幕严格反向锚定在底部进度条正上方，"
        "即便遇到超长中英混排解释文本也能自动均衡换行且绝不遮挡底部任何一像素！"
    )
    baked_sub = kit.bake_subtitle_bar(base_1080, long_sub)
    baked_dual = kit.bake_subtitle_bar(base_1080, dual_line_sub)
    baked_short = kit.bake_subtitle_bar(base_1080, "单行参考字幕")
    bar_intact = bool(
        np.array_equal(baked_sub[1070:1080, :], sentinel_bar)
        and np.array_equal(baked_dual[1070:1080, :], sentinel_bar)
    )
    diff_long_rows = np.where(np.any(baked_sub[:1070, :] != base_1080[:1070, :], axis=(1, 2)))[0]
    diff_dual_rows = np.where(np.any(baked_dual[:1070, :] != base_1080[:1070, :], axis=(1, 2)))[0]
    diff_short_rows = np.where(np.any(baked_short[:1070, :] != base_1080[:1070, :], axis=(1, 2)))[0]
    sub_drawn = bool(len(diff_long_rows) > 0 and len(diff_dual_rows) > 0)
    dual_span = int(diff_dual_rows[-1] - diff_dual_rows[0] + 1) if len(diff_dual_rows) > 0 else 0
    short_span = int(diff_short_rows[-1] - diff_short_rows[0] + 1) if len(diff_short_rows) > 0 else 0
    wrapped_dual_line = bool(dual_span > short_span + 15)
    margins_intact = bool(
        np.array_equal(baked_sub[:1070, :40], base_1080[:1070, :40])
        and np.array_equal(baked_sub[:1070, 1880:], base_1080[:1070, 1880:])
        and np.array_equal(baked_dual[:1070, :40], base_1080[:1070, :40])
        and np.array_equal(baked_dual[:1070, 1880:], base_1080[:1070, 1880:])
    )
    if not bar_intact:
        errors.append("bake_subtitle_bar modified bottom progress-bar rows arr[1070:1080, :]")
    if not sub_drawn:
        errors.append("bake_subtitle_bar did not render any pixels above progress bar")
    if not wrapped_dual_line:
        errors.append(
            f"bake_subtitle_bar did not wrap long mixed CJK/English subtitle to 2 lines "
            f"(dual_span={dual_span}px vs short_span={short_span}px)"
        )
    if not margins_intact:
        errors.append("bake_subtitle_bar overflowed horizontal 40px safety margins")

    # 3.4 encode_segments_to_mp4 with 1-based ch_idx (1, 2) and anim_max_dt=0.5 -> zero_copy_frames > 0
    enc_wav = va_dir / "encode_2p4s.wav"
    enc_n = int(sr * 2.4)
    enc_t = np.arange(enc_n, dtype=np.float32) / float(sr)
    _write_wav_mono(enc_wav, sr, 5000.0 * np.sin(2.0 * np.pi * 330.0 * enc_t))

    frame_a = np.full((720, 1280, 3), (245, 244, 240), dtype=np.uint8)
    frame_b = np.full((720, 1280, 3), (235, 243, 255), dtype=np.uint8)
    enc_chapters = [
        {"ch_idx": 1, "title": "Ch1", "start": 0.0, "end": 1.2, "accent": "blue"},
        {"ch_idx": 2, "title": "Ch2", "start": 1.2, "end": 2.4, "accent": "green"},
    ]
    enc_segments = [
        {"ch_idx": 1, "vstep": 1, "g0": 0.0, "g1": 1.2, "sub": "第一章", "baked": frame_a},
        {"ch_idx": 2, "vstep": 1, "g0": 1.2, "g1": 2.4, "sub": "第二章", "baked": frame_b},
    ]

    def _tiny_roi_anim(buf: np.ndarray, seg: dict, t: float, dt: float) -> bool:
        x_end = min(220, 60 + int(dt * 240))
        buf[40:64, 60:x_end] = (37, 99, 235)
        return True

    enc_mp4 = va_dir / "encode_1based.mp4"
    enc_stats = kit.encode_segments_to_mp4(
        enc_segments,
        enc_chapters,
        str(enc_wav),
        str(enc_mp4),
        total_dur=2.4,
        fps=24,
        roi_animator=_tiny_roi_anim,
        anim_max_dt=0.5,
        return_stats=True,
    )
    if enc_stats.get("status") != "ok":
        errors.append(f"encode_segments_to_mp4 failed: {enc_stats}")
    if enc_stats.get("zero_copy_frames", 0) <= 0:
        errors.append(f"encode_segments_to_mp4 expected zero_copy_frames > 0, got {enc_stats.get('zero_copy_frames')}")
    if not enc_mp4.is_file() or enc_mp4.stat().st_size < 1024:
        errors.append(f"encode_segments_to_mp4 output missing/tiny: {enc_mp4}")

    # 3.5 episode_template.py --self-test subprocess
    ep_script = scripts_dir / "episode_template.py"
    ep_workdir = out_dir / "episode_self_test"
    ep_workdir.mkdir(parents=True, exist_ok=True)
    ep_info: dict = {"ran": False}
    if not ep_script.is_file():
        errors.append(f"Missing episode_template.py at {ep_script}")
    else:
        proc_ep = subprocess.run(
            [sys.executable, str(ep_script), "--self-test", str(ep_workdir)],
            capture_output=True,
            text=True,
            timeout=120,
        )
        ep_info["ran"] = True
        ep_info["returncode"] = proc_ep.returncode
        if proc_ep.returncode != 0:
            errors.append(
                f"episode_template.py --self-test failed (rc={proc_ep.returncode}): "
                f"{(proc_ep.stderr or proc_ep.stdout).strip()}"
            )
        else:
            stdout_lines = [ln.strip() for ln in proc_ep.stdout.splitlines() if ln.strip()]
            ep_json = None
            if stdout_lines:
                try:
                    ep_json = json.loads(proc_ep.stdout)
                except json.JSONDecodeError:
                    try:
                        ep_json = json.loads(stdout_lines[-1])
                    except json.JSONDecodeError as exc:
                        errors.append(f"episode_template.py stdout is not valid JSON: {exc}")
            else:
                errors.append("episode_template.py --self-test produced empty stdout")

            if isinstance(ep_json, dict):
                ep_info["status"] = ep_json.get("status")
                if ep_json.get("status") != "ok":
                    errors.append(f"episode_template.py --self-test status != 'ok': {ep_json}")

                mp4_cand = Path(ep_json["mp4_path"]) if ep_json.get("mp4_path") else None
                if mp4_cand is None or not mp4_cand.is_file():
                    found_mp4s = sorted(ep_workdir.glob("*.mp4"))
                    mp4_cand = found_mp4s[0] if found_mp4s else None
                if mp4_cand is None or not mp4_cand.is_file():
                    errors.append(f"episode_template.py --self-test did not produce an MP4 in {ep_workdir}")
                else:
                    mp4_bytes = mp4_cand.stat().st_size
                    ep_info["mp4_bytes"] = mp4_bytes
                    if mp4_bytes <= 10 * 1024:
                        errors.append(f"episode_template.py MP4 too small ({mp4_bytes} bytes <= 10 KB): {mp4_cand}")

                cs_raw = ep_json.get("contact_sheet_path") or ep_json.get("contact_sheet")
                cs_cand = Path(cs_raw) if cs_raw else (ep_workdir / "video_chapters_contact_sheet.png")
                if not cs_cand.is_file():
                    alt_cs = ep_workdir / "video_chapters_contact_sheet.png"
                    cs_cand = alt_cs if alt_cs.is_file() else cs_cand
                ep_info["contact_sheet_exists"] = cs_cand.is_file()
                if not cs_cand.is_file():
                    errors.append(f"Missing video_chapters_contact_sheet.png in {ep_workdir}")

    return {
        "ok": len(errors) == 0,
        "viterbi_splits": [round(split1, 3), round(split2, 3)],
        "subtitle_bar_intact": bar_intact,
        "subtitle_wrapped_dual_line": wrapped_dual_line,
        "subtitle_dual_span_px": dual_span,
        "subtitle_short_span_px": short_span,
        "encode_zero_copy_frames": enc_stats.get("zero_copy_frames", 0),
        "encode_roi_anim_frames": enc_stats.get("roi_anim_frames", 0),
        "episode_self_test": ep_info,
        "errors": errors,
        "elapsed_sec": round(time.perf_counter() - t0, 2),
    }


def check_golden_posters(scripts_dir: Path, golden_dir: Path, out_dir: Path) -> dict:
    """Check 4 — Optional Real Golden Set Poster Regression."""
    t0 = time.perf_counter()
    if str(scripts_dir) not in sys.path:
        sys.path.insert(0, str(scripts_dir))
    import animate_bento_poster_gif as gif_mod

    errors: list[str] = []
    if not golden_dir.is_dir():
        return {"ok": False, "posters": [], "errors": [f"Golden directory not found: {golden_dir}"], "elapsed_sec": 0.0}

    posters = sorted(
        p for p in golden_dir.iterdir()
        if p.is_file() and p.suffix.lower() in {".jpg", ".jpeg", ".png"}
    )
    non_cover_posters = [p for p in posters if ("封面" not in p.stem and "cover" not in p.stem.lower())]
    if non_cover_posters:
        posters = non_cover_posters
    if not posters:
        return {"ok": False, "posters": [], "errors": [f"No *.jpg/*.png posters found in {golden_dir}"], "elapsed_sec": 0.0}

    g_out = out_dir / "golden_posters"
    g_out.mkdir(parents=True, exist_ok=True)
    records: list[dict] = []

    for idx, poster_path in enumerate(posters):
        sub_work = g_out / f"work_{idx:02d}_{poster_path.stem}"
        out_gif = g_out / f"{idx:02d}_{poster_path.stem}.gif"
        p_errs: list[str] = []
        try:
            res = gif_mod.build_bento_gif(str(poster_path), str(out_gif), str(sub_work))
        except Exception as exc:
            errors.append(f"{poster_path.name}: build_bento_gif raised {type(exc).__name__}: {exc}")
            continue

        if res.get("status") != "ok":
            p_errs.append(f"{poster_path.name}: status={res.get('status')!r}")
        if int(res.get("card_count", 0)) < 3:
            p_errs.append(f"{poster_path.name}: card_count={res.get('card_count')} < 3")

        boxes = res.get("boxes", {})
        card_keys = sorted([k for k in boxes if re.fullmatch(r"card\d+", k)], key=lambda k: int(k[4:]))
        card_boxes = [tuple(int(v) for v in boxes[k]) for k in card_keys]
        if len(card_boxes) != int(res.get("card_count", 0)):
            p_errs.append(
                f"{poster_path.name}: boxes card count {len(card_boxes)} != card_count {res.get('card_count')}"
            )
        for k, bx in zip(card_keys, card_boxes):
            if bx[2] <= bx[0] or bx[3] <= bx[1]:
                p_errs.append(f"{poster_path.name}: non-positive box for {k}: {bx}")
        for i in range(len(card_boxes)):
            for j in range(i + 1, len(card_boxes)):
                ov = _box_iou(card_boxes[i], card_boxes[j])
                if ov >= 0.05:
                    p_errs.append(
                        f"{poster_path.name}: overlapping cards {card_keys[i]} & {card_keys[j]} (IoU={ov:.4f} >= 0.05)"
                    )

        errors.extend(p_errs)
        records.append({
            "name": poster_path.name,
            "card_count": res.get("card_count"),
            "has_banner": res.get("has_banner"),
            "frames": res.get("frames"),
            "elapsed_sec": res.get("elapsed_sec"),
            "contact_sheet": res.get("contact_sheet"),
            "boxes": boxes,
        })

    return {
        "ok": len(errors) == 0,
        "count": len(records),
        "posters": records,
        "errors": errors,
        "elapsed_sec": round(time.perf_counter() - t0, 2),
    }


def main(argv: list[str] | None = None) -> int:
    t0 = time.perf_counter()
    parser = argparse.ArgumentParser(description="Automated verification & architecture lint suite for BentoReel.")
    parser.add_argument("--out-dir", default="/tmp/bentoreel_verify", help="Output directory for test artifacts")
    parser.add_argument("--golden-dir", default=None, help="Optional directory of real 2K Bento posters (*.jpg/*.png)")
    args = parser.parse_args(argv)

    scripts_dir = Path(__file__).resolve().parent
    suite_root = scripts_dir.parent
    out_dir = Path(args.out_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    checks: dict[str, dict] = {}

    for key, fn in (
        ("architecture_lint", lambda: check_architecture_lint(suite_root)),
        ("gif_topologies", lambda: check_gif_topologies(scripts_dir, out_dir)),
        ("video_and_audio", lambda: check_video_and_audio(scripts_dir, out_dir)),
    ):
        try:
            checks[key] = fn()
        except Exception as exc:
            checks[key] = {"ok": False, "errors": [f"Unhandled {type(exc).__name__}: {exc}"]}

    if args.golden_dir:
        try:
            checks["golden_posters"] = check_golden_posters(scripts_dir, Path(args.golden_dir).resolve(), out_dir)
        except Exception as exc:
            checks["golden_posters"] = {"ok": False, "errors": [f"Unhandled {type(exc).__name__}: {exc}"]}
    else:
        checks["golden_posters"] = {"ok": True, "skipped": True}

    all_ok = all(bool(c.get("ok")) for c in checks.values())
    summary = {
        "ok": all_ok,
        "out_dir": str(out_dir),
        "elapsed_sec": round(time.perf_counter() - t0, 2),
        "checks": checks,
    }
    print(json.dumps(summary, ensure_ascii=False, separators=(",", ":")))
    return 0 if all_ok else 1


if __name__ == "__main__":
    sys.exit(main())
