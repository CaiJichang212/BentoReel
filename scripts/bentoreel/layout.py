"""Algebraic zero-overflow layout engines (vstack, hstack, grid, bento) with per-edge bounds guards."""

import numpy as np

from .theme import assert_inside


def _assert_layout_bounds(box: list, parent_box: list, pad_x: int, pad_top: int, pad_bottom: int,
                          top_y, bottom_y, label: str):
    """Per-edge containment guard that handles pad_top=0 and explicit top_y/bottom_y cleanly."""
    cx0, cy0, cx1, cy1 = box
    px0, py0, px1, py1 = parent_box
    if cx1 <= cx0 or cy1 <= cy0:
        raise ValueError(
            f"Degenerate layout box on {label}: child {[int(v) for v in box]} has non-positive size "
            f"inside parent {[int(v) for v in parent_box]}."
        )
    req_x = max(0, min(pad_x, 8))
    req_top = 0 if top_y is not None else max(0, min(pad_top, 8))
    req_bottom = 0 if bottom_y is not None else max(0, min(pad_bottom, 8))
    if cx0 < px0 + req_x or cx1 > px1 - req_x or cy0 < py0 + req_top or cy1 > py1 - req_bottom:
        raise ValueError(
            f"Layout overflow on {label}: child {[int(v) for v in box]} exceeds parent "
            f"{[int(v) for v in parent_box]} (required edge pads x={req_x}, top={req_top}, bottom={req_bottom})."
        )


def layout_vstack(parent_box: list, count: int, top_y: int = None, bottom_y: int = None,
                  pad_x: int = 24, pad_top: int = 24, pad_bottom: int = 24,
                  gap: int = 16, weights: list = None, min_h: int = 36) -> list:
    """Computes `count` vertically stacked boxes strictly inside parent_box with zero manual coordinate math."""
    if count <= 0:
        return []
    px0, py0, px1, py1 = parent_box
    x0, x1 = px0 + pad_x, px1 - pad_x
    y_start = top_y if top_y is not None else (py0 + pad_top)
    y_end = bottom_y if bottom_y is not None else (py1 - pad_bottom)
    avail_h = y_end - y_start - gap * (count - 1)
    if avail_h < count * min_h:
        raise ValueError(
            f"layout_vstack underflow in parent {parent_box}: avail_h={avail_h}px for {count} items "
            f"(needs >= {count * min_h}px). Reduce count, gap ({gap}), or top_y ({y_start})."
        )
    if weights is not None and len(weights) != count:
        raise ValueError(f"layout_vstack weights length ({len(weights)}) must match count ({count}).")
    w_arr = np.array(weights if weights is not None else [1.0] * count, dtype=np.float64)
    if np.any(w_arr <= 0) or w_arr.sum() <= 0:
        raise ValueError(f"layout_vstack weights must be positive; got {weights!r}.")
    w_arr = w_arr / w_arr.sum()
    heights = [int(round(avail_h * w)) for w in w_arr]
    heights[-1] = avail_h - sum(heights[:-1])

    boxes = []
    cy = y_start
    for idx, h_i in enumerate(heights):
        box = [x0, cy, x1, cy + h_i]
        _assert_layout_bounds(box, parent_box, pad_x, pad_top, pad_bottom, top_y, bottom_y, f"vstack[{idx}]")
        boxes.append(box)
        cy += h_i + gap
    return boxes


def layout_hstack(parent_box: list, count: int, top_y: int = None, bottom_y: int = None,
                  pad_x: int = 24, pad_top: int = 24, pad_bottom: int = 24,
                  gap: int = 20, weights: list = None, min_w: int = 60) -> list:
    """Computes `count` horizontally distributed columns strictly inside parent_box."""
    if count <= 0:
        return []
    px0, py0, px1, py1 = parent_box
    y0 = top_y if top_y is not None else (py0 + pad_top)
    y1 = bottom_y if bottom_y is not None else (py1 - pad_bottom)
    x_start, x_end = px0 + pad_x, px1 - pad_x
    avail_w = x_end - x_start - gap * (count - 1)
    if avail_w < count * min_w:
        raise ValueError(f"layout_hstack underflow in {parent_box}: avail_w={avail_w}px for {count} cols.")
    if weights is not None and len(weights) != count:
        raise ValueError(f"layout_hstack weights length ({len(weights)}) must match count ({count}).")
    w_arr = np.array(weights if weights is not None else [1.0] * count, dtype=np.float64)
    if np.any(w_arr <= 0) or w_arr.sum() <= 0:
        raise ValueError(f"layout_hstack weights must be positive; got {weights!r}.")
    w_arr = w_arr / w_arr.sum()
    widths = [int(round(avail_w * w)) for w in w_arr]
    widths[-1] = avail_w - sum(widths[:-1])

    boxes = []
    cx = x_start
    for idx, w_i in enumerate(widths):
        box = [cx, y0, cx + w_i, y1]
        _assert_layout_bounds(box, parent_box, pad_x, pad_top, pad_bottom, top_y, bottom_y, f"hstack[{idx}]")
        boxes.append(box)
        cx += w_i + gap
    return boxes


def layout_grid(parent_box: list, rows: int, cols: int, top_y: int = None, bottom_y: int = None,
                pad_x: int = 24, pad_top: int = 24, pad_bottom: int = 24,
                gap_x: int = 20, gap_y: int = 20) -> list:
    """Returns row-major list of `rows * cols` cell boxes strictly contained within parent_box."""
    if rows <= 0 or cols <= 0:
        return []
    row_boxes = layout_vstack(
        parent_box, rows, top_y=top_y, bottom_y=bottom_y,
        pad_x=pad_x, pad_top=pad_top, pad_bottom=pad_bottom, gap=gap_y, min_h=32,
    )
    cells = []
    for r_box in row_boxes:
        col_boxes = layout_hstack(
            r_box, cols, top_y=r_box[1], bottom_y=r_box[3],
            pad_x=0, pad_top=0, pad_bottom=0, gap=gap_x, min_w=48,
        )
        for c_box in col_boxes:
            _assert_layout_bounds(
                c_box, parent_box, pad_x, pad_top, pad_bottom, top_y, bottom_y, f"grid_cell[{len(cells)}]"
            )
            cells.append(c_box)
    return cells


def _parse_positive_ints(parts: list, topology: str) -> list[int]:
    nums = []
    for p in parts:
        token = p.strip()
        if not (token.isascii() and token.isdigit()) or int(token) <= 0:
            raise ValueError(
                f"Invalid bento topology {topology!r}: expected positive integers, got {token!r}."
            )
        nums.append(int(token))
    return nums


def layout_bento(parent_box: list, topology: str, top_y: int = None, bottom_y: int = None,
                 pad_x: int = 72, pad_top: int = 24, pad_bottom: int = 24,
                 gap_x: int = 24, gap_y: int = 20, weights: list = None) -> list:
    """High-level Bento grid DSL supporting row-split ('1+2'), col-split ('1|2'), and uniform grids ('2x3')."""
    if not isinstance(topology, str) or not topology.strip():
        raise ValueError(f"Invalid bento topology {topology!r}: topology must be a non-empty string.")
    topo = topology.strip().lower().replace("×", "x")
    ops = [op for op in ("+", "|", "x") if op in topo]
    if len(ops) != 1:
        raise ValueError(
            f"Invalid bento topology {topology!r}: use exactly one operator from '+', '|', or 'x' "
            f"(e.g. '1+2', '1|2', '2x3')."
        )
    op = ops[0]

    if op == "+":
        row_counts = _parse_positive_ints(topo.split("+"), topology)
        row_boxes = layout_vstack(
            parent_box, len(row_counts), top_y=top_y, bottom_y=bottom_y,
            pad_x=pad_x, pad_top=pad_top, pad_bottom=pad_bottom, gap=gap_y, weights=weights,
        )
        cells = []
        for r_box, n_cols in zip(row_boxes, row_counts):
            cells.extend(
                layout_hstack(
                    r_box, n_cols, top_y=r_box[1], bottom_y=r_box[3],
                    pad_x=0, pad_top=0, pad_bottom=0, gap=gap_x,
                )
            )
        return cells

    if op == "|":
        col_counts = _parse_positive_ints(topo.split("|"), topology)
        col_boxes = layout_hstack(
            parent_box, len(col_counts), top_y=top_y, bottom_y=bottom_y,
            pad_x=pad_x, pad_top=pad_top, pad_bottom=pad_bottom, gap=gap_x, weights=weights,
        )
        cells = []
        for c_box, n_rows in zip(col_boxes, col_counts):
            cells.extend(
                layout_vstack(
                    c_box, n_rows, top_y=c_box[1], bottom_y=c_box[3],
                    pad_x=0, pad_top=0, pad_bottom=0, gap=gap_y,
                )
            )
        return cells

    parts = topo.split("x")
    if len(parts) != 2:
        raise ValueError(f"Invalid grid topology {topology!r}: expected '<rows>x<cols>' (e.g. '2x3').")
    rows, cols = _parse_positive_ints(parts, topology)
    return layout_grid(
        parent_box, rows, cols, top_y=top_y, bottom_y=bottom_y,
        pad_x=pad_x, pad_top=pad_top, pad_bottom=pad_bottom, gap_x=gap_x, gap_y=gap_y,
    )


__all__ = ["assert_inside", "layout_vstack", "layout_hstack", "layout_grid", "layout_bento"]
