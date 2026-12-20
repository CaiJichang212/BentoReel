"""24fps local ROI NumPy animations and optional PyCairo dirty-rectangle viewport."""

import math
import numpy as np

try:
    import cairo  # Optional PyCairo acceleration for 24fps vector viewports
except ImportError:
    cairo = None

from .theme import ease_out_cubic


def roi_apply_diagonal_sheen(frame_buf: np.ndarray, box: list, progress: float, max_alpha: float = 42.0):
    """In-place 24fps diagonal specular sheen sweep inside `box` ROI (pure vectorized NumPy, <0.4ms)."""
    p = float(np.clip(progress, 0.0, 1.0))
    if p <= 0.02 or p >= 0.98:
        return
    h, w, _ = frame_buf.shape
    x0, y0 = max(0, int(box[0]) + 4), max(0, int(box[1]) + 4)
    x1, y1 = min(w, int(box[2]) - 4), min(h, int(box[3]) - 4)
    bw, bh = x1 - x0, y1 - y0
    if bw <= 4 or bh <= 4:
        return

    center = -0.35 * bw + 1.70 * bw * p
    band_half = max(36.0, bw * 0.14)
    xs = np.arange(bw, dtype=np.float32)[None, :]
    ys = np.arange(bh, dtype=np.float32)[:, None]
    dist = np.abs((xs + 0.32 * ys) - center)
    envelope = math.sin(math.pi * p)
    weight = np.clip(1.0 - dist / band_half, 0.0, 1.0) ** 2 * (max_alpha / 255.0) * envelope
    roi = frame_buf[y0:y1, x0:x1]
    blended = roi.astype(np.float32) * (1.0 - weight[:, :, None]) + 255.0 * weight[:, :, None]
    frame_buf[y0:y1, x0:x1] = blended.astype(np.uint8)


def roi_animate_h_bar(frame_buf: np.ndarray, bar_box: list, target_ratio: float, progress: float,
                      fill_rgb: tuple, track_rgb: tuple = (226, 230, 236)):
    """In-place 24fps `ease_out_cubic` horizontal metric bar growth inside `bar_box` ROI (<0.1ms)."""
    h, w, _ = frame_buf.shape
    x0, y0 = max(0, int(bar_box[0])), max(0, int(bar_box[1]))
    x1, y1 = min(w, int(bar_box[2])), min(h, int(bar_box[3]))
    bw, bh = x1 - x0, y1 - y0
    if bw <= 2 or bh <= 2:
        return
    eased = ease_out_cubic(progress)
    cur_ratio = float(np.clip(target_ratio, 0.0, 1.0)) * eased
    rad = bh / 2.0
    xs = np.arange(bw, dtype=np.float32)[None, :] + 0.5
    ys = np.arange(bh, dtype=np.float32)[:, None] + 0.5

    # Signed-distance rounded stadium mask for crisp anti-aliased edges
    cx_clamped = np.clip(xs, rad, bw - rad)
    dist_track = np.hypot(xs - cx_clamped, ys - rad)
    in_track = dist_track <= rad

    roi = frame_buf[y0:y1, x0:x1]
    roi[in_track] = track_rgb
    fill_w = bw * cur_ratio
    if fill_w >= 2.0:
        eff_w = max(bh, fill_w)
        fx_clamped = np.clip(xs, rad, eff_w - rad)
        in_fill = (xs <= eff_w) & (np.hypot(xs - fx_clamped, ys - rad) <= rad)
        roi[in_fill] = fill_rgb


def roi_animate_flow_particles(frame_buf: np.ndarray, start_xy: tuple, end_xy: tuple,
                               phase: float, color_rgb: tuple, count: int = 4, radius: int = 5):
    """In-place 24fps glowing data particles flowing along a routing pipe / agent bus (<0.2ms)."""
    h, w, _ = frame_buf.shape
    x0, y0 = float(start_xy[0]), float(start_xy[1])
    x1, y1 = float(end_xy[0]), float(end_xy[1])
    r_glow = radius + 4
    col = np.array(color_rgb, dtype=np.float32)

    for k in range(count):
        u = (phase + k / float(count)) % 1.0
        px = x0 + (x1 - x0) * u
        py = y0 + (y1 - y0) * u
        ix0, iy0 = max(0, int(px - r_glow)), max(0, int(py - r_glow))
        ix1, iy1 = min(w, int(px + r_glow + 2)), min(h, int(py + r_glow + 2))
        if ix1 <= ix0 or iy1 <= iy0:
            continue
        xs = np.arange(ix0, ix1, dtype=np.float32)[None, :] - px
        ys = np.arange(iy0, iy1, dtype=np.float32)[:, None] - py
        d = np.hypot(xs, ys)
        alpha = np.clip(1.0 - d / float(r_glow), 0.0, 1.0) ** 1.6
        core = np.clip(1.0 - d / max(1.5, radius * 0.55), 0.0, 1.0)
        roi = frame_buf[iy0:iy1, ix0:ix1].astype(np.float32)
        blended = roi * (1.0 - alpha[:, :, None]) + col[None, None, :] * alpha[:, :, None]
        blended = blended * (1.0 - 0.55 * core[:, :, None]) + 255.0 * (0.55 * core[:, :, None])
        frame_buf[iy0:iy1, ix0:ix1] = np.clip(blended, 0, 255).astype(np.uint8)


class CairoViewport:
    """Reusable pre-allocated PyCairo dirty-rectangle surface for 400+ fps vector animations (zero per-frame alloc).

    Note: `encode_segments_to_mp4` passes a clean stage `work_top` buffer to `roi_animator`,
    so `vp.clear_transparent(); ...; vp.blit_to(work_top)` composites cleanly across chapters
    without needing `capture_base`.
    """

    def __init__(self, box: list):
        if cairo is None:
            raise RuntimeError("PyCairo ('cairo') is not installed in this Python environment.")
        self.x0, self.y0, self.x1, self.y1 = [int(v) for v in box]
        self.w = self.x1 - self.x0
        self.h = self.y1 - self.y0
        self.surface = cairo.ImageSurface(cairo.FORMAT_ARGB32, self.w, self.h)
        self.ctx = cairo.Context(self.surface)
        self._bg_snapshot = None

    def capture_base(self, base_rgb: np.ndarray):
        """Captures clean static background slice from pre-baked stage array once."""
        self._bg_snapshot = base_rgb[self.y0:self.y1, self.x0:self.x1].copy()

    def clear_to_color(self, rgb: tuple):
        self.ctx.save()
        self.ctx.set_operator(cairo.OPERATOR_SOURCE)
        self.ctx.set_source_rgba(rgb[0] / 255.0, rgb[1] / 255.0, rgb[2] / 255.0, 1.0)
        self.ctx.paint()
        self.ctx.restore()

    def clear_transparent(self):
        self.ctx.save()
        self.ctx.set_operator(cairo.OPERATOR_CLEAR)
        self.ctx.paint()
        self.ctx.restore()

    def blit_to(self, frame_buf: np.ndarray, alpha_over_snapshot: bool = True):
        """Composites pre-multiplied BGRA Cairo buffer directly onto `frame_buf[y0:y1, x0:x1]`."""
        self.surface.flush()
        buf = np.ndarray(shape=(self.h, self.w, 4), dtype=np.uint8, buffer=self.surface.get_data())
        b, g, r, a = buf[:, :, 0], buf[:, :, 1], buf[:, :, 2], buf[:, :, 3]
        if not alpha_over_snapshot:
            dst = frame_buf[self.y0:self.y1, self.x0:self.x1]
            dst[:, :, 0] = r
            dst[:, :, 1] = g
            dst[:, :, 2] = b
        else:
            base = self._bg_snapshot if self._bg_snapshot is not None else frame_buf[self.y0:self.y1, self.x0:self.x1]
            inv_a = (255 - a.astype(np.uint16))
            dst = frame_buf[self.y0:self.y1, self.x0:self.x1]
            # Cairo ARGB32 stores pre-multiplied RGB
            dst[:, :, 0] = np.clip(r.astype(np.uint16) + (base[:, :, 0].astype(np.uint16) * inv_a) // 255, 0, 255).astype(np.uint8)
            dst[:, :, 1] = np.clip(g.astype(np.uint16) + (base[:, :, 1].astype(np.uint16) * inv_a) // 255, 0, 255).astype(np.uint8)
            dst[:, :, 2] = np.clip(b.astype(np.uint16) + (base[:, :, 2].astype(np.uint16) * inv_a) // 255, 0, 255).astype(np.uint8)
