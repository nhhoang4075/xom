from PIL import Image
import math, base64, io, json, sys

W = H = 16
OUT = (0x3b, 0x2f, 0x3a)

def rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))

class Canvas:
    def __init__(self):
        self.p = {}

    def px(self, x, y, c):
        if 0 <= x < W and 0 <= y < H:
            self.p[(x, y)] = rgb(c) if isinstance(c, str) else c

    def rect(self, x, y, w, h, c):
        for j in range(h):
            for i in range(w):
                self.px(x + i, y + j, c)

    def box(self, x, y, w, h, fill, edge=OUT):
        self.rect(x, y, w, h, edge)
        self.rect(x + 1, y + 1, w - 2, h - 2, fill)

    def image(self):
        im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        for (x, y), c in self.p.items():
            im.putpixel((x, y), c + (255,))
        return im

NOTE = ["..XX", "..X.", "..X.", "XXX.", "XX.."]

def note(cv, x, y, c, fade=0):
    col = rgb(c)
    if fade:
        col = tuple(min(255, int(v + (235 - v) * fade)) for v in col)
    for j, row in enumerate(NOTE):
        for i, ch in enumerate(row):
            if ch == "X":
                cv.px(x + i, y + j, col)

FRAMES = 8

def notes(cv, f, colours, top=-2, start=6):
    for k, c in enumerate(colours):
        phase = (f + k * (FRAMES // len(colours))) % FRAMES
        t = phase / FRAMES
        y = round(start - t * (start - top))
        x = 9 + k * 3 + round(math.sin(t * math.pi * 2 + k) * 1.5)
        fade = 0.0 if t < 0.55 else (t - 0.55) / 0.45 * 0.7
        note(cv, x - 2, y, c, fade)

def paint(cv, rows, pal, y0):
    for j, row in enumerate(rows):
        for i, ch in enumerate(row):
            if ch != "." and ch in pal:
                cv.px(i, y0 + j, pal[ch])

def boombox(f, on):
    c = Canvas()
    if on:
        notes(c, f, ["#e8574f", "#4fb3d9"], start=7)
    pal = {"o": OUT, "h": "#9db0d8", "b": "#6f7fa6", "K": "#3d4660", "c": "#c9ced9", "p": "#5d6b92", "w": "#2a2433"}
    bump = on and f % 4 < 2
    pal["c"] = "#e8edf7" if bump else "#c9ced9"
    rows = [
        "......oooooo....",
        "......o....o....",
        ".oooooooooooooo.",
        ".ohhhhhhhhhhhho.",
        ".oKKKKppppKKKKo.",
        ".oKccKpwwpKccKo.",
        ".oKccKpwwpKccKo.",
        ".oKKKKppppKKKKo.",
        ".obbbbbbbbbbbbo.",
        "..oooooooooooo..",
    ]
    paint(c, rows, pal, 6)
    c.px(7, 11, "#f2c14e" if on and f % 2 == 0 else "#7a6a3a")
    c.px(8, 11, "#e8574f" if on else "#6a3a3a")
    c.px(7, 12, "#9aa3bd" if on and f % 2 else "#6a6f86")
    c.px(8, 12, "#9aa3bd" if on and f % 2 == 0 else "#6a6f86")
    return c

def wooden(f, on):
    c = Canvas()
    if on:
        notes(c, f, ["#d9534f", "#f2a93b"], start=7)
    glass = ("#ffe9a8", "#ffd56b")[f % 2] if on else "#c9bfa0"
    pal = {"o": OUT, "L": "#d99a58", "W": "#b9783f", "c": glass, "G": "#8c5730", "k": "#e6d7a8"}
    rows = [
        "..oooooooooooo..",
        "..oLLLLLLLLLLo..",
        "..oWccccccWkkWo.",
        "..oWccccccWkkWo.",
        "..oWWWWWWWWWWWo.",
        "..oGGGGGGGWkkWo.",
        "..oGGGGGGGWkkWo.",
        "..oWWWWWWWWWWWo.",
        "..oo........oo..",
    ]
    paint(c, rows, pal, 7)
    nx = 4 + (f * 5 // 4 if on else 1)
    c.px(nx, 9, "#c2412d")
    c.px(nx, 10, "#c2412d")
    c.px(11, 9, OUT); c.px(11, 12, OUT)
    return c

def speaker(f, on):
    c = Canvas()
    if on:
        notes(c, f, ["#f58fb4", "#7ee0c3"], start=7)
    leds = ["#7ee0c3", "#f58fb4", "#8fb8f5", "#f5d27e"]
    led = leds[f % 4] if on else "#9a93a6"
    pal = {"o": OUT, "H": "#fff7ec", "C": "#f0e6d8", "d": "#3d3447", "m": "#6b5f7a" if on and f % 4 < 2 else "#4a4057", "L": led}
    rows = [
        "....oooooooo....",
        "....oHHHHHHo....",
        "....oCLLLLCo....",
        "....oCddddCo....",
        "....oCdmmdCo....",
        "....oCdmmdCo....",
        "....oCddddCo....",
        "....oCCCCCCo....",
        "....oooooooo....",
    ]
    paint(c, rows, pal, 7)
    return c

def portable(f, on):
    c = Canvas()
    if on:
        notes(c, f, ["#f2a93b", "#c24f4f"], start=6)
    for i in range(4):
        c.px(11 + i // 2, 6 - i, "#8a8793")
    c.px(12, 6, OUT)
    pal = {"o": OUT, "H": "#fbf3df", "C": "#e9dfc9", "s": "#2f3b46", "k": "#d6c8aa", "t": "#b8a98a"}
    rows = [
        "..oooooooooooo..",
        "..oHHHHHHHHHHo..",
        "..oCssssssCkkCo.",
        "..oCssssssCkkCo.",
        "..oCssssssCkkCo.",
        "..oCssssssCkkCo.",
        "..oCCCCCCCCCCo..",
        "..oCttttttttCo..",
        "..oooooooooooo..",
    ]
    paint(c, rows, pal, 7)
    levels = [(f * 3 + k * 2) % 4 for k in range(3)] if on else [1, 1, 1]
    for k, h in enumerate(levels):
        hh = max(1, h) if on else 1
        for j in range(hh):
            c.px(4 + k * 2, 10 - j, "#7ee0c3" if j < 2 else "#f2c14e")
    c.px(10, 10, OUT)
    c.px(11, 10, "#c24f4f" if on else "#8a5a5a")
    return c

VARIANTS = [
    ("a-boombox", "Cassette boombox", "Đài cassette xanh, loa nhún theo nhịp", boombox),
    ("b-wooden", "Radio gỗ cổ", "Radio gỗ ấm, kim chỉ tần số chạy", wooden),
    ("c-speaker", "Loa lofi", "Loa nhỏ màu kem, đèn LED đổi màu theo nhạc", speaker),
    ("d-portable", "Radio xách tay", "Radio kem có màn equalizer nhảy", portable),
]

def sheet(fn):
    frames = [fn(0, False).image()] + [fn(f, True).image() for f in range(FRAMES)]
    out = Image.new("RGBA", (W * len(frames), H), (0, 0, 0, 0))
    for i, im in enumerate(frames):
        out.paste(im, (i * W, 0))
    return out

def b64(im):
    buf = io.BytesIO()
    im.save(buf, "PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()

if __name__ == "__main__":
    outdir = sys.argv[1]
    meta = []
    for key, name, desc, fn in VARIANTS:
        s = sheet(fn)
        s.save(f"{outdir}/radio-{key}.png")
        s.resize((s.width * 2, s.height * 2), Image.NEAREST).save(f"{outdir}/radio-{key}@2x.png")
        meta.append({"key": key, "name": name, "desc": desc, "sheet": b64(s)})
    json.dump(meta, open(f"{outdir}/meta.json", "w"))
    print([m["key"] for m in meta])
