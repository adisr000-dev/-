#!/usr/bin/env python3
"""Shorts Factory - builds a finished 1080x1920 YouTube Short from a script JSON.

Pipeline per scene:  narration (Kokoro TTS, free/local)  ->  image (AI or placeholder)
                     -> Ken Burns motion  -> word-synced captions  -> final MP4.

Usage:
    python3 make_short.py scripts/what-if-moon-disappeared.json
    python3 make_short.py scripts/*.json          # build a whole batch
Images are read from  assets/<script-id>/scene_<n>.png  (n starts at 1).
A missing image is replaced by a placeholder so the pipeline can be tested for free.
"""
import json
import math
import os
import random
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent
MODELS = Path(os.environ.get("KOKORO_DIR", ROOT / "models"))
W, H, FPS = 1080, 1920, 30
FONT_NAME = "Inter Display Black"
FONT_FILE = "/usr/share/fonts/opentype/inter/InterDisplay-Black.otf"
SR = 24000
GAP = 0.18  # seconds of silence between scenes

_tts = None


def load_audio(path):
    """Decode any audio file (mp3/wav/m4a) to mono float32 at SR."""
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(path), "-ac", "1", "-ar", str(SR),
                          "-f", "f32le", "-"], check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def find_voice(assets, n):
    for ext in ("wav", "mp3", "m4a", "ogg"):
        f = assets / f"voice_{n}.{ext}"
        if f.exists():
            return f
    return None


def tts(text, voice, speed):
    global _tts
    if _tts is None:
        from kokoro_onnx import Kokoro
        _tts = Kokoro(str(MODELS / "kokoro-v1.0.int8.onnx"), str(MODELS / "voices-v1.0.bin"))
    samples, sr = _tts.create(text, voice=voice, speed=speed, lang="en-us")
    assert sr == SR
    return samples


def placeholder(path, text, seed):
    rnd = random.Random(seed)
    c1 = np.array([rnd.randint(10, 60), rnd.randint(10, 60), rnd.randint(40, 120)])
    c2 = np.array([rnd.randint(80, 200), rnd.randint(30, 120), rnd.randint(60, 200)])
    t = np.linspace(0, 1, H)[:, None, None]
    arr = (c1 * (1 - t) + c2 * t).astype(np.uint8)
    img = Image.fromarray(np.repeat(arr, W, axis=1))
    d = ImageDraw.Draw(img)
    font = ImageFont.truetype(FONT_FILE, 46)
    words, lines, cur = text.split(), [], ""
    for w in words:
        if len(cur + " " + w) > 30:
            lines.append(cur)
            cur = w
        else:
            cur = (cur + " " + w).strip()
    lines.append(cur)
    y = H // 2 - len(lines) * 30
    d.text((W // 2, y - 90), "[ PLACEHOLDER IMAGE ]", font=font, fill=(255, 255, 255, 160), anchor="mm")
    for ln in lines[:8]:
        d.text((W // 2, y), ln, font=font, fill="white", anchor="mm")
        y += 60
    img.save(path)


def fit_cover(src, dst):
    """Crop/scale any image to 9:16 and upscale so zoompan stays smooth."""
    img = Image.open(src).convert("RGB")
    tw, th = W * 2, H * 2
    scale = max(tw / img.width, th / img.height)
    img = img.resize((math.ceil(img.width * scale), math.ceil(img.height * scale)), Image.LANCZOS)
    left, top = (img.width - tw) // 2, (img.height - th) // 2
    img.crop((left, top, left + tw, top + th)).save(dst, quality=95)


def scene_clip(img, dur, out, idx):
    frames = max(1, int(round(dur * FPS)))
    moves = [
        "z='min(1+0.0009*on,1.25)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'",            # push in
        "z='max(1.25-0.0009*on,1)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'",            # pull out
        "z=1.18:x='(iw-iw/zoom)*on/{f}':y='ih/2-(ih/zoom/2)'".format(f=frames),          # pan right
        "z=1.18:x='(iw-iw/zoom)*(1-on/{f})':y='ih/2-(ih/zoom/2)'".format(f=frames),      # pan left
    ]
    vf = f"zoompan={moves[idx % len(moves)]}:d={frames}:s={W}x{H}:fps={FPS},format=yuv420p"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-loop", "1", "-i", str(img),
                    "-vf", vf, "-frames:v", str(frames), "-c:v", "libx264", "-preset", "veryfast",
                    "-crf", "18", str(out)], check=True)


def ass_time(t):
    h, rem = divmod(t, 3600)
    m, s = divmod(rem, 60)
    return f"{int(h)}:{int(m):02d}:{s:05.2f}"


def build_ass(scenes, hook, path, font=FONT_NAME, rtl=False):
    mark = "\u200f" if rtl else ""  # RLM keeps Hebrew punctuation on the correct side
    size = 112 if rtl else 96
    head = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {W}
PlayResY: {H}

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,{font},{size},&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,0,0,0,0,100,100,0,0,1,7,3,2,60,60,640,1
Style: Hook,{font},84,&H0000E5FF,&H00FFFFFF,&H00000000,&H64000000,0,0,0,0,100,100,0,0,1,7,3,8,70,70,260,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    ev = []
    if hook:
        ev.append(f"Dialogue: 1,{ass_time(0)},{ass_time(min(2.6, scenes[0]['dur']))},Hook,,0,0,0,,"
                  r"{\fad(0,250)}" + mark + hook.upper() + mark)
    for sc in scenes:
        words = sc["text"].split()
        chunks, i = [], 0
        while i < len(words):  # 1-3 words per caption, break after punctuation
            n = 1
            while n < 3 and i + n < len(words) and not words[i + n - 1][-1] in ".,!?;:":
                n += 1
            chunks.append(" ".join(words[i:i + n]))
            i += n
        weights = [len(c) + 3 for c in chunks]
        total, t = sum(weights), sc["start"]
        for c, wgt in zip(chunks, weights):
            d = sc["speech"] * wgt / total
            txt = c.upper().replace("{", "(").replace("}", ")")
            pop = r"{\fscx80\fscy80\t(0,90,\fscx105\fscy105)\t(90,160,\fscx100\fscy100)}"
            ev.append(f"Dialogue: 0,{ass_time(t)},{ass_time(t + d)},Cap,,0,0,0,,{pop}{mark}{txt}{mark}")
            t += d
    Path(path).write_text(head + "\n".join(ev) + "\n", encoding="utf-8")


def build(script_path):
    spec = json.loads(Path(script_path).read_text(encoding="utf-8"))
    sid = spec["id"]
    voice, speed = spec.get("voice", "am_michael"), spec.get("speed", 1.08)
    he = spec.get("lang") == "he"
    font = "Secular One" if he else FONT_NAME
    assets = ROOT / "assets" / sid
    images = ROOT / "assets" / spec.get("images_from", sid)   # reuse another script's images
    assets.mkdir(parents=True, exist_ok=True)
    out_dir = ROOT / "output"
    out_dir.mkdir(exist_ok=True)
    work = Path(tempfile.mkdtemp(prefix=f"short-{sid}-"))

    audio, scenes, t = [], [], 0.0
    for n, sc in enumerate(spec["scenes"], 1):
        vf = find_voice(assets, n)  # recorded / external narration wins over local TTS
        if vf:
            s = load_audio(vf)
        elif he:
            sys.exit(f"Hebrew needs narration files: {assets}/voice_{n}.mp3 (record yourself or AI voice)")
        else:
            s = tts(sc["text"], voice, speed)
        s = np.concatenate([s, np.zeros(int(GAP * SR), dtype=s.dtype)])
        dur = len(s) / SR
        scenes.append({"text": sc["text"], "start": t, "dur": dur, "speech": dur - GAP})
        audio.append(s)
        t += dur

        img = images / f"scene_{n}.png"
        if not img.exists():
            img = work / f"ph_{n}.png"
            placeholder(img, sc.get("image_prompt", sc["text"]), f"{sid}{n}")
        fitted = work / f"fit_{n}.jpg"
        fit_cover(img, fitted)
        scene_clip(fitted, dur, work / f"clip_{n}.mp4", n - 1)
        print(f"  scene {n}/{len(spec['scenes'])}  {dur:.1f}s", flush=True)

    sf.write(work / "voice.wav", np.concatenate(audio), SR)
    (work / "list.txt").write_text("".join(f"file 'clip_{n}.mp4'\n" for n in range(1, len(scenes) + 1)))
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i",
                    str(work / "list.txt"), "-c", "copy", str(work / "video.mp4")], check=True)
    build_ass(scenes, spec.get("hook_text", ""), work / "caps.ass", font, he)

    inputs = ["-i", str(work / "video.mp4"), "-i", str(work / "voice.wav")]
    music = spec.get("music") or os.environ.get("SHORTS_MUSIC")
    mix = "[1:a]loudnorm=I=-14:TP=-1.5:LRA=11[a]"
    if music and Path(music).exists():  # optional background track, ducked under the voice
        inputs += ["-stream_loop", "-1", "-i", music]
        mix = ("[2:a]volume=0.12[m];[1:a][m]amix=inputs=2:duration=first:dropout_transition=0,"
               "loudnorm=I=-14:TP=-1.5:LRA=11[a]")
    out = out_dir / f"{sid}.mp4"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *inputs,
                    "-filter_complex", f"[0:v]ass={work / 'caps.ass'}:fontsdir={ROOT / 'fonts'}[v];{mix}",
                    "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "medium", "-crf", "20",
                    "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart",
                    "-shortest", str(out)], check=True)

    meta = {k: spec.get(k) for k in ("title", "description", "tags")}
    (out_dir / f"{sid}.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"done -> {out}  ({t:.1f}s)")
    if t > 59:
        print("  WARNING: longer than 59s - trim the script to stay a comfortable Short")
    return out


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    for p in sys.argv[1:]:
        print(f"building {p}")
        build(p)
