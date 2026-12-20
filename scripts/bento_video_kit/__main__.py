"""CLI entry point for bento_video_kit (`python3 -m bento_video_kit <subcommand>`)."""

import argparse
import json
import os
import sys

from .audio import splice_wav_on_silence, validate_beats, validate_tts_wav


def _emit(payload: dict, ok: bool = True) -> int:
    print(json.dumps(payload, ensure_ascii=False, separators=(",", ":")))
    return 0 if ok else 1


def _load_beats(path: str) -> list:
    with open(path, "r", encoding="utf-8") as f:
        data = json.load(f)
    if isinstance(data, dict) and "beats" in data:
        return data["beats"]
    return data


def _cmd_check_beats(args) -> int:
    beats = _load_beats(args.beats_json)
    res = validate_beats(beats)
    if args.emit_tts_text and res["ok"]:
        out_path = os.path.abspath(args.emit_tts_text)
        os.makedirs(os.path.dirname(out_path), exist_ok=True)
        with open(out_path, "w", encoding="utf-8") as f:
            f.write(res["tts_script"])
        res["tts_text_path"] = out_path
    return _emit(res, ok=res["ok"])


def _cmd_validate_wav(args) -> int:
    beats = _load_beats(args.beats)
    b_res = validate_beats(beats)
    if not b_res["tts_script"]:
        return _emit({"ok": False, "error": "No spoken script found in beats JSON.", "beat_errors": b_res["errors"]}, ok=False)
    res = validate_tts_wav(args.wav, b_res["tts_script"], max_drift=args.max_drift)
    return _emit(res, ok=res["ok"])


def _cmd_splice_wav(args) -> int:
    res = splice_wav_on_silence(
        args.wav_a, args.t_a_end, args.wav_b, args.t_b_start, args.out_wav,
        crossfade_ms=args.crossfade_ms, tail_pad=args.tail_pad,
    )
    res["ok"] = True
    return _emit(res, ok=True)


def _cmd_catalog(args) -> int:
    from .assets import save_assets_catalog

    items = [
        tuple(x.split("=", 1)) if ("=" in x and not os.path.exists(x)) else x
        for x in args.items
    ]
    res = save_assets_catalog(items, args.out_png)
    res["ok"] = True
    return _emit(res, ok=True)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(prog="bento_video_kit", description="Bento 1080p video toolkit CLI")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_cb = sub.add_parser("check-beats", help="Validate beats JSON and optionally emit TTS script")
    p_cb.add_argument("beats_json")
    p_cb.add_argument("--emit-tts-text", default=None)
    p_cb.set_defaults(func=_cmd_check_beats)

    p_vw = sub.add_parser("validate-wav", help="Validate TTS WAV duration/clipping/tail against beats JSON")
    p_vw.add_argument("wav")
    p_vw.add_argument("--beats", required=True)
    p_vw.add_argument("--max-drift", type=float, default=0.14)
    p_vw.set_defaults(func=_cmd_validate_wav)

    p_sw = sub.add_parser("splice-wav", help="Splice two WAVs across inter-sentence silence")
    p_sw.add_argument("wav_a")
    p_sw.add_argument("t_a_end", type=float)
    p_sw.add_argument("wav_b")
    p_sw.add_argument("t_b_start", type=float)
    p_sw.add_argument("out_wav")
    p_sw.add_argument("--crossfade-ms", type=int, default=20)
    p_sw.add_argument("--tail-pad", type=float, default=1.2)
    p_sw.set_defaults(func=_cmd_splice_wav)

    p_cat = sub.add_parser("catalog", help="Generate checkerboard asset catalog PNG")
    p_cat.add_argument("out_png")
    p_cat.add_argument("items", nargs="+")
    p_cat.set_defaults(func=_cmd_catalog)

    args = parser.parse_args(argv)
    try:
        return args.func(args)
    except Exception as exc:
        return _emit({"ok": False, "error": str(exc)}, ok=False)


if __name__ == "__main__":
    sys.exit(main())
