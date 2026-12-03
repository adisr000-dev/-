"""
יצירת סרטון Reel (1080x1920, 30fps) כולו מקוד — בלי קרדיטים.
הרצה:  python3 make_reel.py   →  נוצר reel.mp4 בתיקייה הזו.
לשינוי הטקסטים: ערכו את רשימת SCENES למטה.
"""
import math, os, random, subprocess
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W, H, FPS = 1080, 1920, 30
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "reel.mp4")
FONT_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FONT_REG = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"

# כל סצנה: (כותרת, תת-כותרת, משך בשניות, צבע עליון, צבע תחתון)
SCENES = [
    ("סרטון שנוצר מקוד", "בלי מצלמה, בלי עריכה", 3.0, (40, 20, 90), (220, 60, 120)),
    ("כל פריים מצויר", "Python + Pillow + FFmpeg", 3.0, (10, 60, 110), (20, 190, 170)),
    ("טקסט, צבע, תנועה", "הכול ניתן לשינוי בשורה אחת", 3.0, (90, 30, 10), (240, 170, 40)),
    ("מוכן לאינסטגרם", "1080×1920 · 30fps", 3.0, (15, 15, 30), (110, 70, 230)),
]
FADE = 0.5  # מעבר בין סצנות (שניות)

random.seed(7)
PARTICLES = [(random.random() * W, random.random() * H, random.uniform(2, 7),
              random.uniform(20, 70), random.random() * 6.28) for _ in range(70)]


def ease_out(t):
    t = max(0.0, min(1.0, t))
    return 1 - (1 - t) ** 3


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def gradient(top, bottom, shift):
    img = Image.new("RGB", (1, H))
    for y in range(H):
        t = (y / H + 0.15 * math.sin(shift + y / H * 3)) % 1.0
        img.putpixel((0, y), lerp(top, bottom, t))
    return img.resize((W, H))


def text_layer(title, subtitle, t):
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    f1 = ImageFont.truetype(FONT_BOLD, 104)
    f2 = ImageFont.truetype(FONT_REG, 54)
    # כותרת: נכנסת מלמטה עם fade
    a1 = ease_out(t / 0.6)
    y1 = H * 0.42 + (1 - a1) * 120
    d.text((W / 2, y1), title, font=f1, anchor="mm", direction="rtl",
           fill=(255, 255, 255, int(255 * a1)))
    # קו מתחת לכותרת שמתארך
    a_line = ease_out((t - 0.3) / 0.6)
    half = 260 * a_line
    d.rounded_rectangle((W / 2 - half, y1 + 85, W / 2 + half, y1 + 95), 5,
                        fill=(255, 255, 255, int(220 * a_line)))
    # תת-כותרת: מופיעה אחרי הכותרת
    a2 = ease_out((t - 0.5) / 0.6)
    d.text((W / 2, y1 + 175 + (1 - a2) * 60), subtitle, font=f2, anchor="mm",
           direction="rtl", fill=(255, 255, 255, int(230 * a2)))
    return layer


def particles(time):
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for x, y, r, speed, ph in PARTICLES:
        py = (y - time * speed) % H
        px = x + 25 * math.sin(time + ph)
        alpha = int(90 + 70 * math.sin(time * 2 + ph))
        d.ellipse((px - r, py - r, px + r, py + r), fill=(255, 255, 255, alpha))
    return layer.filter(ImageFilter.GaussianBlur(1.2))


def render_scene(scene, time, local_t):
    title, sub, _, top, bottom = scene
    bg = gradient(top, bottom, time * 0.8).convert("RGBA")
    bg.alpha_composite(particles(time))
    bg.alpha_composite(text_layer(title, sub, local_t))
    return bg.convert("RGB")


def main():
    total = sum(s[2] for s in SCENES)
    n = int(total * FPS)
    starts, acc = [], 0.0
    for s in SCENES:
        starts.append(acc)
        acc += s[2]

    ff = subprocess.Popen([
        "ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
        "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
        "-f", "lavfi", "-t", str(total), "-i",
        "sine=frequency=110:sample_rate=44100,volume=0.08",  # צליל רקע עדין
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-preset", "medium",
        "-c:a", "aac", "-shortest", "-movflags", "+faststart", OUT,
    ], stdin=subprocess.PIPE)

    for i in range(n):
        time = i / FPS
        idx = max(k for k in range(len(SCENES)) if starts[k] <= time)
        local = time - starts[idx]
        frame = render_scene(SCENES[idx], time, local)
        # מעבר crossfade לסצנה הבאה
        remain = SCENES[idx][2] - local
        if remain < FADE and idx + 1 < len(SCENES):
            nxt = render_scene(SCENES[idx + 1], time, 0.0)
            frame = Image.blend(frame, nxt, 1 - remain / FADE)
        ff.stdin.write(frame.tobytes())
        if i % FPS == 0:
            print(f"\r{i}/{n} frames", end="", flush=True)
    ff.stdin.close()
    ff.wait()
    print(f"\nנשמר: {OUT}")


if __name__ == "__main__":
    main()
