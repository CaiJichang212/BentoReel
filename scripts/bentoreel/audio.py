"""Audio engine: beat linting, TTS drift/hallucination guard, silence splicing, and DP beat alignment."""

import json
import os
import re
import wave
import numpy as np

from .theme import assert_safe_glyphs, format_mmss, normalize_accent

_TTS_HOSTILE_SYMBOLS = ("%", "$", "->", "→", ">=", "<=", "!=", "==", "&&", "||")
_REQUIRED_BEAT_KEYS = ("ch_idx", "vstep", "spoken", "sub")


def _read_wav_mono(wav_path: str) -> tuple[int, np.ndarray]:
    """Reads a 16-bit PCM WAV file and averages multi-channel audio down to mono int16."""
    with wave.open(wav_path, "rb") as wf:
        sr = wf.getframerate()
        nch = wf.getnchannels()
        sw = wf.getsampwidth()
        if sw != 2:
            raise ValueError(f"Unsupported WAV sample width {sw * 8}-bit in {wav_path!r}; expected 16-bit PCM.")
        nf = wf.getnframes()
        samples = np.frombuffer(wf.readframes(nf), dtype=np.int16)
        if nch > 1:
            avg = np.round(samples.reshape(-1, nch).astype(np.float32).mean(axis=1))
            samples = np.clip(avg, -32768, 32767).astype(np.int16)
    return sr, samples


def _write_wav_mono(wav_path: str, sr: int, samples_int16: np.ndarray):
    """Writes mono 16-bit PCM samples to a WAV file, creating parent directories if needed."""
    os.makedirs(os.path.dirname(os.path.abspath(wav_path)), exist_ok=True)
    out = np.asarray(samples_int16, dtype=np.int16)
    with wave.open(wav_path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(int(sr))
        wf.writeframes(out.tobytes())


def _count_spoken_units(text: str) -> int:
    """Counts effective spoken units (1 per CJK char / digit, ~1.6 per English word), stripping `<short pause>` tags."""
    cleaned = re.sub(r"<[^>]+>", " ", text)
    cjk_chars = re.findall(r"[\u4e00-\u9fff\u3400-\u4dbf]", cleaned)
    en_words = re.findall(r"[A-Za-z]+", cleaned)
    digits = re.findall(r"\d", cleaned)
    return max(1, int(round(len(cjk_chars) + len(digits) + 1.6 * len(en_words))))


def validate_beats(beats: list, max_sub_units: int = 56) -> dict:
    """Pre-TTS beat script validator: checks schema, TTS-hostile symbols, unsafe glyphs, and subtitle length."""
    errors = []
    warnings = []
    if not isinstance(beats, list) or not beats:
        return {
            "ok": False,
            "beat_count": 0,
            "chapter_count": 0,
            "errors": ["beats must be a non-empty list."],
            "warnings": [],
            "tts_script": "",
        }

    spoken_parts = []
    ch_ids = set()
    for idx, beat in enumerate(beats):
        if not isinstance(beat, dict):
            errors.append(f"beat[{idx}]: expected dict, got {type(beat).__name__}.")
            continue

        missing = [k for k in _REQUIRED_BEAT_KEYS if k not in beat]
        if missing:
            errors.append(f"beat[{idx}]: missing required keys {missing}.")

        if "ch_idx" in beat:
            cidx = beat["ch_idx"]
            if isinstance(cidx, int) and not isinstance(cidx, bool):
                ch_ids.add(cidx)
            else:
                errors.append(f"beat[{idx}]: 'ch_idx' must be an int, got {type(cidx).__name__}.")

        spoken = beat.get("spoken")
        sub = beat.get("sub")

        if isinstance(spoken, str):
            stripped = spoken.strip()
            if not stripped:
                errors.append(f"beat[{idx}]: 'spoken' must not be empty.")
            else:
                spoken_parts.append(stripped)
            for sym in _TTS_HOSTILE_SYMBOLS:
                if sym in spoken:
                    errors.append(
                        f"beat[{idx}]: untranscribed TTS-hostile symbol {sym!r} in 'spoken' "
                        f"(transcribe to spoken words)."
                    )
            try:
                assert_safe_glyphs(spoken, label=f"beat[{idx}].spoken")
            except ValueError as exc:
                errors.append(str(exc))
        elif "spoken" in beat:
            errors.append(f"beat[{idx}]: 'spoken' must be a string.")

        if isinstance(sub, str):
            try:
                assert_safe_glyphs(sub, label=f"beat[{idx}].sub")
            except ValueError as exc:
                errors.append(str(exc))
            if sub.strip():
                sub_units = _count_spoken_units(sub)
                if sub_units > max_sub_units:
                    warnings.append(
                        f"beat[{idx}]: subtitle length {sub_units} units exceeds max_sub_units={max_sub_units}."
                    )
        elif "sub" in beat:
            errors.append(f"beat[{idx}]: 'sub' must be a string.")

    return {
        "ok": len(errors) == 0,
        "beat_count": len(beats),
        "chapter_count": len(ch_ids),
        "errors": errors,
        "warnings": warnings,
        "tts_script": " <short pause> ".join(spoken_parts),
    }


def analyze_wav_pauses(wav_path: str, rms_thresh: float = 0.015, min_pause_sec: float = 0.18) -> tuple:
    """Returns (duration_sec, list of (pause_start, pause_end, pause_mid)) in seconds."""
    sr, samples = _read_wav_mono(wav_path)
    raw = samples.astype(np.float32) / 32768.0
    dur = len(raw) / float(sr)
    win = max(1, int(sr * 0.04))
    n_win = len(raw) // win
    if n_win == 0:
        return round(dur, 2), []
    rms = np.sqrt(np.mean(raw[:n_win * win].reshape(n_win, win) ** 2, axis=1))
    silent = rms < rms_thresh
    pauses = []
    i = 0
    while i < n_win:
        if silent[i]:
            j = i
            while j < n_win and silent[j]:
                j += 1
            t0, t1 = i * 0.04, j * 0.04
            if (t1 - t0) >= min_pause_sec and t0 > 0.25 and t1 < dur - 0.15:
                pauses.append((round(t0, 3), round(t1, 3), round((t0 + t1) / 2.0, 3)))
            i = j
        else:
            i += 1
    return round(dur, 3), pauses


def validate_tts_wav(wav_path: str, script_text: str, target_cps: float = 4.15,
                     max_drift: float = 0.14, rms_thresh: float = 0.015) -> dict:
    """Deterministic TTS master health check: catches >±14% hallucinated continuation / skipped paragraphs,
    audio clipping, and premature tail truncation before video rendering begins."""
    sr, pcm = _read_wav_mono(wav_path)

    dur = len(pcm) / float(sr)
    abs_pcm = np.abs(pcm.astype(np.int32))
    peak = int(abs_pcm.max()) if len(abs_pcm) else 0
    clipped = int(np.sum(abs_pcm >= 32760))
    norm = pcm.astype(np.float32) / 32768.0

    # Measure trailing silence to catch cut-off ending syllables
    win = max(1, int(sr * 0.02))
    n_win = len(norm) // win
    rms = np.sqrt(np.mean(norm[:n_win * win].reshape(n_win, win) ** 2, axis=1)) if n_win else np.zeros(1)
    active_idx = np.where(rms >= rms_thresh)[0]
    speech_end = ((active_idx[-1] + 1) * 0.02) if len(active_idx) else dur
    speech_start = (active_idx[0] * 0.02) if len(active_idx) else 0.0
    speech_dur = max(0.01, speech_end - speech_start)
    tail_silence = max(0.0, dur - speech_end)

    units = _count_spoken_units(script_text)
    n_explicit_pauses = len(re.findall(r"<short pause>", script_text, flags=re.IGNORECASE))
    expected_sec = (units / target_cps) + n_explicit_pauses * 0.55
    drift_ratio = (speech_dur - expected_sec) / max(1.0, expected_sec)
    cpm = round(units / (speech_dur / 60.0), 1)

    warnings = []
    if drift_ratio > max_drift:
        warnings.append(
            f"DURATION_HIGH (+{drift_ratio * 100:.1f}% vs expected {expected_sec:.1f}s): inspect WAV for TTS off-script hallucination."
        )
    elif drift_ratio < -max_drift:
        warnings.append(
            f"DURATION_LOW ({drift_ratio * 100:.1f}% vs expected {expected_sec:.1f}s): inspect WAV for skipped sentences or rushed reading."
        )
    if clipped > 25:
        warnings.append(f"CLIPPING ({clipped} samples >= 32760).")
    if tail_silence < 0.06:
        warnings.append(
            f"TIGHT_TAIL (tail_silence={tail_silence:.3f}s): verify final syllable is intact and pad >=1.0s silence."
        )

    return {
        "ok": len(warnings) == 0,
        "sample_rate": sr,
        "duration_sec": round(float(dur), 3),
        "speech_dur_sec": round(float(speech_dur), 3),
        "expected_sec": round(float(expected_sec), 2),
        "drift_ratio": round(float(drift_ratio), 4),
        "spoken_units": int(units),
        "effective_cpm": round(float(cpm), 1),
        "tail_silence_sec": round(float(tail_silence), 3),
        "peak_int16": peak,
        "clipped_samples": clipped,
        "warnings": warnings,
    }


def splice_wav_on_silence(wav_a_path: str, t_a_end: float, wav_b_path: str, t_b_start: float,
                          out_wav_path: str, crossfade_ms: int = 20, tail_pad: float = 1.2,
                          match_rms: bool = True) -> dict:
    """Surgical PCM sample-level splice across a natural inter-sentence silence window (`wav_a[:t_a_end] + wav_b[t_b_start:]`)
    with RMS loudness matching, linear crossfade, and digital zero tail padding."""
    sr_a, raw_a = _read_wav_mono(wav_a_path)
    sr_b, raw_b = _read_wav_mono(wav_b_path)
    if sr_a != sr_b:
        raise ValueError(f"Sample rate mismatch in splice_wav_on_silence: {sr_a} != {sr_b}")

    pcm_a = raw_a.astype(np.float32)
    pcm_b = raw_b.astype(np.float32)

    idx_a = min(len(pcm_a), max(0, int(round(t_a_end * sr_a))))
    idx_b = min(len(pcm_b), max(0, int(round(t_b_start * sr_b))))
    seg_a = pcm_a[:idx_a].copy()
    seg_b = pcm_b[idx_b:].copy()

    gain_applied = 1.0
    if match_rms and len(seg_a) > sr_a // 4 and len(seg_b) > sr_b // 4:
        act_a = seg_a[np.abs(seg_a) > 500]
        act_b = seg_b[np.abs(seg_b) > 500]
        if len(act_a) > 100 and len(act_b) > 100:
            rms_a = float(np.sqrt(np.mean(act_a ** 2)))
            rms_b = float(np.sqrt(np.mean(act_b ** 2)))
            gain_applied = float(np.clip(rms_b / max(1.0, rms_a), 0.75, 1.35))
            seg_a = np.clip(seg_a * gain_applied, -32767.0, 32767.0)

    xf_n = min(int(round((crossfade_ms / 1000.0) * sr_a)), len(seg_a) // 2, len(seg_b) // 2)
    if xf_n > 1:
        fade_out = np.linspace(1.0, 0.0, xf_n, dtype=np.float32)
        fade_in = np.linspace(0.0, 1.0, xf_n, dtype=np.float32)
        blended = seg_a[-xf_n:] * fade_out + seg_b[:xf_n] * fade_in
        merged = np.concatenate([seg_a[:-xf_n], blended, seg_b[xf_n:]])
    else:
        merged = np.concatenate([seg_a, seg_b])

    if tail_pad > 0:
        merged = np.concatenate([merged, np.zeros(int(round(tail_pad * sr_a)), dtype=np.float32)])

    out_int16 = np.clip(np.round(merged), -32768, 32767).astype(np.int16)
    _write_wav_mono(out_wav_path, sr_a, out_int16)

    return {
        "out_wav_path": os.path.abspath(out_wav_path),
        "duration_sec": round(len(out_int16) / float(sr_a), 3),
        "splice_point_sec": round(idx_a / float(sr_a), 3),
        "gain_a": round(gain_applied, 4),
        "tail_pad_sec": tail_pad,
    }


def align_beats_with_pauses(wav_path: str, beats: list, tail_pad: float = 1.2,
                            out_padded_wav: str = None, meta_json_path: str = None,
                            min_pause_sec: float = 0.16) -> tuple:
    """Dynamic Programming (Viterbi) global pause-to-beat aligner for 20-30+ beats across 90+ breathing pauses.
    Each item in `beats` is a dict: `{"ch_idx": int, "ch_title": str, "vstep": int, "spoken": str, "sub": str, ...}`.
    Appends `tail_pad` trailing silence and optionally exports `timeline_meta.json` with exact `MM:SS` chapter marks."""
    if not beats:
        raise ValueError("beats list cannot be empty.")

    raw_dur, pauses = analyze_wav_pauses(wav_path, min_pause_sec=min_pause_sec)
    n_beats = len(beats)
    n_splits = n_beats - 1

    weights = np.array([max(1, _count_spoken_units(b.get("spoken") or b.get("sub", "x"))) for b in beats], dtype=np.float64)
    cum_ratios = np.cumsum(weights) / weights.sum()
    expected_splits = [raw_dur * r for r in cum_ratios[:-1]]
    exp_bounds = [0.0] + expected_splits + [raw_dur]
    exp_durs = [exp_bounds[i + 1] - exp_bounds[i] for i in range(n_beats)]

    if n_splits == 0:
        split_times = []
    elif len(pauses) >= n_splits:
        # Global DP choosing `n_splits` strictly increasing pauses with symmetrical head/middle/tail duration guards
        m_p = len(pauses)
        p_mids = np.array([p[2] for p in pauses], dtype=np.float64)
        p_durs = np.array([p[1] - p[0] for p in pauses], dtype=np.float64)
        ch_change = [beats[k]["ch_idx"] != beats[k + 1]["ch_idx"] for k in range(n_splits)]
        avg_beat_dur = max(1.5, raw_dur / n_beats)

        dp = np.full((n_splits, m_p), 1e12, dtype=np.float64)
        back = np.full((n_splits, m_p), -1, dtype=np.int32)

        for k in range(n_splits):
            tgt = expected_splits[k]
            bonus_w = 2.6 if ch_change[k] else 1.4
            unary = ((p_mids - tgt) / avg_beat_dur) ** 2 - bonus_w * np.minimum(p_durs, 1.25)
            if k == 0:
                upper0 = m_p - n_splits + 1
                seg0 = p_mids[:upper0]
                floor0 = max(0.45, 0.35 * exp_durs[0])
                cost0 = (
                    unary[:upper0]
                    + 0.85 * ((seg0 - exp_durs[0]) / max(1.0, exp_durs[0])) ** 2
                    + np.where(seg0 < floor0, 1e6, 0.0)
                )
                if n_splits == 1:
                    tail_durs = raw_dur - p_mids[:upper0]
                    floor_tail = max(0.45, 0.35 * exp_durs[1])
                    cost0 = (
                        cost0
                        + 0.85 * ((tail_durs - exp_durs[1]) / max(1.0, exp_durs[1])) ** 2
                        + np.where(tail_durs < floor_tail, 1e6, 0.0)
                    )
                dp[0, :upper0] = cost0
            else:
                exp_seg = exp_durs[k]
                floor_k = max(0.45, 0.35 * exp_seg)
                is_last = (k == n_splits - 1)
                floor_tail = max(0.45, 0.35 * exp_durs[-1]) if is_last else 0.0
                for j in range(k, m_p - (n_splits - 1 - k)):
                    prev_idxs = np.arange(k - 1, j)
                    seg_durs = p_mids[j] - p_mids[prev_idxs]
                    trans_cost = (
                        0.85 * ((seg_durs - exp_seg) / max(1.0, exp_seg)) ** 2
                        + np.where(seg_durs < floor_k, 1e6, 0.0)
                    )
                    cand = dp[k - 1, prev_idxs] + trans_cost + unary[j]
                    if is_last:
                        tail_dur = raw_dur - p_mids[j]
                        tail_cost = 0.85 * ((tail_dur - exp_durs[-1]) / max(1.0, exp_durs[-1])) ** 2
                        if tail_dur < floor_tail:
                            tail_cost += 1e6
                        cand = cand + tail_cost
                    best_local = int(np.argmin(cand))
                    dp[k, j] = cand[best_local]
                    back[k, j] = prev_idxs[best_local]

        last_row = dp[n_splits - 1, :]
        cur_j = int(np.argmin(last_row))
        chosen = [0] * n_splits
        for k in range(n_splits - 1, -1, -1):
            chosen[k] = cur_j
            cur_j = int(back[k, cur_j])
        split_times = [round(float(p_mids[idx]), 3) for idx in chosen]
    else:
        # Sparse pauses fallback: snap greedily where within 2.2s, clamped to preserve remaining tail room
        split_times = []
        prev_t = 0.0
        for k, tgt in enumerate(expected_splits):
            valid = [p for p in pauses if p[2] > prev_t + 0.4]
            if valid:
                best = min(valid, key=lambda p: abs(p[2] - tgt) - 0.5 * (p[1] - p[0]))
                t_pick = best[2] if abs(best[2] - tgt) < 2.2 else max(prev_t + 0.4, tgt)
            else:
                t_pick = max(prev_t + 0.4, tgt)
            t_pick = min(raw_dur - 0.35 * (n_splits - k), t_pick)
            if t_pick <= prev_t:
                step = (raw_dur - prev_t) / float(n_splits - k + 1)
                t_pick = prev_t + (step if step > 0 else 0.001)
            split_times.append(round(float(t_pick), 3))
            prev_t = split_times[-1]

    total_dur = round(raw_dur + tail_pad, 3)
    bounds = [0.0] + split_times + [total_dur]

    # Write padded WAV copy
    if out_padded_wav:
        padded_path = out_padded_wav
    else:
        stem, _ = os.path.splitext(wav_path)
        padded_path = f"{stem}_padded.wav"
    if os.path.abspath(padded_path) == os.path.abspath(wav_path):
        stem, _ = os.path.splitext(wav_path)
        padded_path = f"{stem}_padded.wav"

    sr, samples = _read_wav_mono(wav_path)
    padded = np.concatenate([samples, np.zeros(int(round(tail_pad * sr)), dtype=np.int16)])
    _write_wav_mono(padded_path, sr, padded)

    aligned_segments = []
    chapters_map = {}
    ch_base = 1 if min(b["ch_idx"] for b in beats) == 0 else 0
    for i, b in enumerate(beats):
        seg = dict(b)
        seg["g0"] = bounds[i]
        seg["g1"] = bounds[i + 1]
        aligned_segments.append(seg)
        cidx = seg["ch_idx"]
        if cidx not in chapters_map:
            chapters_map[cidx] = {
                "ch_idx": cidx,
                "title": seg.get("ch_title", f"Chapter {cidx + ch_base}"),
                "start": seg["g0"],
                "end": seg["g1"],
                "mmss": format_mmss(seg["g0"]),
                "accent": list(normalize_accent(seg.get("accent", "blue"))[1]),
            }
        else:
            chapters_map[cidx]["end"] = seg["g1"]

    chapters_list = [chapters_map[k] for k in sorted(chapters_map.keys())]
    if meta_json_path:
        export_timeline_meta(meta_json_path, total_dur, chapters_list, aligned_segments, padded_path)

    return os.path.abspath(padded_path), total_dur, chapters_list, aligned_segments


def export_timeline_meta(meta_json_path: str, total_dur: float, chapters: list, segments: list, wav_path: str = None) -> str:
    """Writes structured `timeline_meta.json` for idempotent resume and exact `MM:SS` Bilibili chapter copy."""
    os.makedirs(os.path.dirname(os.path.abspath(meta_json_path)), exist_ok=True)
    clean_ch = []
    for i, ch in enumerate(chapters):
        st = float(ch.get("start", 0.0))
        clean_ch.append({
            "ch_idx": ch.get("ch_idx", i),
            "title": ch.get("title", f"Chapter {i + 1}"),
            "start_sec": round(st, 3),
            "end_sec": round(float(ch.get("end", total_dur)), 3),
            "mmss": format_mmss(st),
        })
    clean_segs = [
        {
            "idx": idx,
            "ch_idx": s["ch_idx"],
            "vstep": s["vstep"],
            "g0": round(float(s["g0"]), 3),
            "g1": round(float(s["g1"]), 3),
            "sub": s.get("sub", ""),
        }
        for idx, s in enumerate(segments)
    ]
    payload = {
        "total_duration_sec": round(float(total_dur), 3),
        "total_mmss": format_mmss(total_dur),
        "wav_path": os.path.abspath(wav_path) if wav_path else None,
        "bilibili_timestamps": [f"{c['mmss']} {c['title']}" for c in clean_ch],
        "chapters": clean_ch,
        "segments": clean_segs,
    }
    with open(meta_json_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    return os.path.abspath(meta_json_path)


def concat_chapter_wavs(chapters: list, out_wav_path: str, expected_sr: int = 24000) -> float:
    """Stereo-safe fallback combiner when scripts exceed single-call duration (>5 min); preserves voice/style."""
    chunks = []
    t_cursor = 0.0
    for ch in chapters:
        sr, samples = _read_wav_mono(ch["wav_path"])
        if sr != expected_sr:
            raise ValueError(f"Unexpected sample rate {sr} != {expected_sr} in {ch['wav_path']!r}")
        dur = len(samples) / float(sr)
        pad = max(0.0, float(ch.get("pad", 0.45)))
        ch["start"] = t_cursor
        ch["speech_dur"] = dur
        ch["end"] = t_cursor + dur + pad
        t_cursor = ch["end"]
        chunks.append(samples)
        chunks.append(np.zeros(int(round(pad * sr)), dtype=np.int16))

    merged = np.concatenate(chunks) if chunks else np.zeros(0, dtype=np.int16)
    _write_wav_mono(out_wav_path, expected_sr, merged)
    return t_cursor
