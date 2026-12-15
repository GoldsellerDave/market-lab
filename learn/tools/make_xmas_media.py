"""Make the Christmas hunt's pictures, voices and music with Google's Gemini API, as static files (no live API calls).

Usage:  python3 learn/tools/make_xmas_media.py voices --kokoro MODEL_DIR      (free, offline: Kokoro TTS)
        GEMINI_API_KEY=... python3 learn/tools/make_xmas_media.py [voices] [images] [music] [--force]
   or:  python3 learn/tools/make_xmas_media.py --keyfile PATH voices images music
The key is read from the environment or a file and never written anywhere. Files already made are kept (resume after a
rate limit); --force makes them again. Needs ffmpeg and Pillow.

- voices: every line in js/xmas-lines.js allLines() with Gemini text-to-speech: a warm storyteller (narrator), a
  grumpy, gravelly but funny goblin (Grumble), and a slow, clear reader for English learners (read-aloud).
  learn/assets/xmas/voice/<hash>.mp3, mono 64 kbps.
- images: the North Pole map, a banner for each stage, the sleigh, Grumble, six team badges and four intro pictures,
  in one shared storybook style (Nano Banana). learn/assets/xmas/img/<name>.webp.
- music: an instrumental festive loop, a faster "hurry" version and a podium fanfare (Lyria). learn/assets/xmas/music.
Then writes learn/js/xmas-media.js listing the files that exist. Grumble is our own character (not any existing one).
"""
import base64, json, os, subprocess, sys, tempfile, time, urllib.request, urllib.error

LEARN = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(LEARN, "assets", "xmas")
API = "https://generativelanguage.googleapis.com/v1beta"
TTS_MODEL = os.environ.get("TTS_MODEL", "gemini-3.8-flash-tts")
IMG_MODEL = os.environ.get("IMG_MODEL", "gemini-nano-banana-2.1")
MUSIC_MODEL = os.environ.get("MUSIC_MODEL", "lyria-3.5")

VOICES = {   # Gemini prebuilt voices and the way each one speaks
    "narr": ("Sulafat", "Speak like a warm, excited Christmas storyteller for 14-year-old students, British English, clear and lively."),
    "grumble": ("Algenib", "Speak in a grumpy, gravelly, cheeky goblin voice: funny, not scary, a little over the top."),
    "read": ("Iapetus", "Speak slowly and clearly for students learning English, British English, friendly and calm."),
}
STYLE = ("Cosy storybook illustration, soft painterly digital art, warm glowing lights against a deep blue winter night, "
         "gentle snowfall, rounded friendly shapes, rich festive reds, greens and golds, child-friendly. "
         "Absolutely no text, letters, words, numbers or logos anywhere in the image.")
GRUMBLE = ("Grumble the Snow Goblin, an original cartoon character: a small round blue-grey goblin with big pointed ears, "
           "bushy white eyebrows, a long knitted purple scarf, mittens and a mischievous grin, more cheeky than scary")
IMAGES = {
    "map": ("16:9", "2K", "A bird's-eye storybook map of a snowy North Pole village at night, seen from high above. Spread across the scene: a toy workshop, "
            "reindeer stables, a little post office, a Christmas market with stalls, a fir-tree farm, a toy shop, a gingerbread bakery, a library, and "
            "Santa's sleigh in an open clearing at the bottom right. Leave open snowy ground between buildings, no roads or paths drawn."),
    "stage-ppc": ("16:9", "1K", "Inside Santa's toy workshop: cheerful elves at workbenches building toys and sleighs, shelves of toys."),
    "stage-drop": ("16:9", "1K", "Cosy reindeer stables at night with rooftop chimneys and wrapped presents falling from the sky."),
    "stage-riddle": ("16:9", "1K", "A tiny North Pole post office full of letters to Santa, sacks of mail, a snowman waiting outside."),
    "stage-price": ("16:9", "1K", "A Christmas market stall selling hot chocolate and gingerbread, steaming cups, string lights, a small queue of happy customers."),
    "stage-shift": ("16:9", "1K", "A snowy Christmas tree farm inside a large glowing snow globe, rows of fir trees."),
    "stage-toyshop": ("16:9", "1K", "A warm toy shop window full of teddy bears, toy trains and wrapped gifts, price tags shown only as blank shapes."),
    "stage-mistake": ("16:9", "1K", "A gingerbread bakery kitchen with trays of gingerbread men and an old recipe card with a little smudge."),
    "stage-cross": ("16:9", "1K", "Santa's library: tall shelves of books, a crossword-style grid of blank tiles on a reading table, candlelight."),
    "sleigh": ("16:9", "1K", "Santa's sleigh pulled by reindeer flying up over the snowy village under a starry sky, sparkles trailing behind."),
    "grumble": ("1:1", "1K", f"Portrait of {GRUMBLE}, standing in the snow holding a big golden key, plain dark blue background."),
    "intro-1": ("16:9", "2K", "Christmas Eve at the North Pole: elves loading presents onto Santa's sleigh, reindeer waiting, the village glowing."),
    "intro-2": ("16:9", "2K", f"{GRUMBLE} peeking out from behind a snowdrift, watching the busy village with a sneaky look."),
    "intro-3": ("16:9", "2K", f"{GRUMBLE} running away through the snow at night clutching a big golden sleigh key, glowing letter-shaped sparkles scattering into the wind."),
    "intro-4": ("16:9", "2K", "A group of determined teenage students in winter coats and scarves setting off across the snowy village at night with lanterns, ready for an adventure."),
}
BADGES = ["a cheerful reindeer", "a happy snowman with a carrot nose", "a smiling elf in a green hat", "a little penguin in a red scarf",
          "a gingerbread man with icing buttons", "a fluffy polar bear cub"]
for i, b in enumerate(BADGES):
    IMAGES[f"badge-{i}"] = ("1:1", "1K", f"A round team badge icon of {b}, centred, face and shoulders, simple bold shapes, plain festive red circular background.")
MUSIC = {
    "play": "Instrumental only, no vocals. A cheerful, cosy Christmas adventure theme for a classroom treasure hunt: sleigh bells, celesta, pizzicato strings, "
            "light woodwinds, steady medium tempo around 110 BPM, playful and curious, loops smoothly, about 2 minutes, no big ending.",
    "hurry": "Instrumental only, no vocals. A fast, exciting Christmas chase theme: urgent sleigh bells, galloping strings, brass stabs, ticking clock feel, "
             "around 150 BPM, builds tension but stays fun and festive, loops smoothly, about 1 minute 30 seconds, no big ending.",
    "podium": "Instrumental only, no vocals. A short triumphant Christmas fanfare for a winners' podium: drum roll, bright brass, sleigh bells and chimes, "
              "joyful and celebratory, about 25 seconds with a clear grand ending.",
}

def key():
    if "--keyfile" in sys.argv: return open(sys.argv[sys.argv.index("--keyfile") + 1]).read().strip()
    k = os.environ.get("GEMINI_API_KEY", "").strip()
    if not k: sys.exit("Set GEMINI_API_KEY or pass --keyfile PATH")
    return k

def post(url, body, tries=6):
    for t in range(tries):
        req = urllib.request.Request(url, data=json.dumps(body).encode(), headers={"Content-Type": "application/json", "x-goog-api-key": KEY})
        try:
            with urllib.request.urlopen(req, timeout=300) as r: return json.load(r)
        except urllib.error.HTTPError as e:
            msg = e.read().decode(errors="replace")[:300]
            if e.code in (429, 500, 503) and t < tries - 1 and "limit: 0" not in msg:
                wait = 20 * (t + 1); print(f"   {e.code}, waiting {wait}s"); time.sleep(wait); continue
            raise RuntimeError(f"HTTP {e.code}: {msg}")
        except (urllib.error.URLError, TimeoutError) as e:
            if t < tries - 1: time.sleep(10); continue
            raise

def blobs(o, kind):
    """Every base64 payload of a kind (image/audio) anywhere in a response"""
    if isinstance(o, dict):
        mime = o.get("mimeType") or o.get("mime_type") or o.get("type") or ""
        data = o.get("data")
        if isinstance(data, str) and len(data) > 500 and (kind in str(mime) or not mime): yield base64.b64decode(data)
        for v in o.values(): yield from blobs(v, kind)
    elif isinstance(o, list):
        for v in o: yield from blobs(v, kind)

def ffmpeg(args): subprocess.run(["ffmpeg", "-loglevel", "error", "-y", *args], check=True)

def lines():
    js = 'import("./js/xmas-lines.js").then(m => console.log(JSON.stringify(m.allLines())))'
    return json.loads(subprocess.check_output(["node", "-e", js], cwd=LEARN))

def make_voices(force):
    os.makedirs(f"{OUT}/voice", exist_ok=True)
    L = lines(); done = 0
    for i, x in enumerate(L):
        out = f"{OUT}/voice/{x['key']}.mp3"
        if os.path.exists(out) and not force: continue
        name, how = VOICES[x["voice"]]
        # the style goes in a system instruction, so it is never read out as part of the line
        d = post(f"{API}/models/{TTS_MODEL}:generateContent", {"systemInstruction": {"parts": [{"text": f"You are a voice actor. {how} Speak only the user's text, exactly, nothing else."}]},
            "contents": [{"parts": [{"text": x["text"]}]}],
            "generationConfig": {"responseModalities": ["AUDIO"], "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": name}}}}})
        part = d["candidates"][0]["content"]["parts"][0]["inlineData"]; raw = base64.b64decode(part["data"])
        with tempfile.NamedTemporaryFile(suffix=".wav" if "wav" in part["mimeType"] else ".pcm", delete=False) as f: f.write(raw); src = f.name
        inp = ["-i", src] if src.endswith(".wav") else ["-f", "s16le", "-ar", "24000", "-ac", "1", "-i", src]
        ffmpeg([*inp, "-af", "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse", "-ac", "1", "-b:a", "64k", out])
        os.unlink(src); done += 1
        print(f"   voice {i + 1}/{len(L)} {x['voice']}: {x['text'][:60]}")
    print(f"voices: {done} new")

# Free voices: Kokoro (kokoro-onnx), the open model Checkpoint Quest uses. MODEL_DIR holds kokoro-v1.0.onnx and
# voices-v1.0.bin. Grumble is a lower, slower, gravelly take on a deep voice (pitch lowered, a little grit).
KOKORO = {"narr": ("bm_fable", 0.95, None), "read": ("bf_emma", 0.82, None), "grumble": ("am_onyx", 0.92, 0.87)}
def make_voices_kokoro(model_dir, force):
    from kokoro_onnx import Kokoro; import soundfile as sf
    k = Kokoro(f"{model_dir}/kokoro-v1.0.onnx", f"{model_dir}/voices-v1.0.bin")
    os.makedirs(f"{OUT}/voice", exist_ok=True); L = lines(); done = 0
    for i, x in enumerate(L):
        out = f"{OUT}/voice/{x['key']}.mp3"
        if os.path.exists(out) and not force: continue
        voice, speed, pitch = KOKORO[x["voice"]]
        text = x["text"].replace("…", "...").replace("—", ", ")
        samples, sr = k.create(text, voice=voice, speed=speed, lang="en-gb" if voice.startswith("b") else "en-us")
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f: sf.write(f.name, samples, sr); src = f.name
        fx = "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse"
        if pitch: fx = f"asetrate={sr}*{pitch},aresample={sr},atempo={1 / pitch:.4f},acrusher=bits=12:mix=0.12,bass=g=4," + fx
        ffmpeg(["-i", src, "-af", fx, "-ac", "1", "-b:a", "64k", out]); os.unlink(src); done += 1
        if i % 20 == 0: print(f"   voice {i + 1}/{len(L)} {x['voice']}: {x['text'][:60]}")
    print(f"voices (Kokoro): {done} new")

def make_images(force, only=None):
    os.makedirs(f"{OUT}/img", exist_ok=True)
    for name, (ratio, size, prompt) in IMAGES.items():
        if only and name not in only: continue
        out = f"{OUT}/img/{name}.webp"
        if os.path.exists(out) and not force: continue
        d = post(f"{API}/interactions", {"model": IMG_MODEL, "input": f"{prompt}\n\nStyle: {STYLE}",
            "response_format": {"type": "image", "mime_type": "image/png", "aspect_ratio": ratio, "image_size": size}})
        raw = next(blobs(d, "image"), None)
        if not raw: print(f"   no image for {name}: {json.dumps(d)[:200]}"); continue
        from PIL import Image; import io
        im = Image.open(io.BytesIO(raw)).convert("RGB")
        w = {"map": 1920, "badge": 256, "grumble": 600}.get(name.split("-")[0], 1600 if name.startswith("intro") else 960)
        if im.width > w: im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
        im.save(out, "WEBP", quality=80, method=6); print(f"   image {name}: {os.path.getsize(out) // 1024} KB")

def make_music(force):
    os.makedirs(f"{OUT}/music", exist_ok=True)
    for name, prompt in MUSIC.items():
        out = f"{OUT}/music/{name}.mp3"
        if os.path.exists(out) and not force: continue
        d = post(f"{API}/interactions", {"model": MUSIC_MODEL, "input": prompt})
        raw = next(blobs(d, "audio"), None)
        if not raw: print(f"   no music for {name}: {json.dumps(d)[:200]}"); continue
        with tempfile.NamedTemporaryFile(suffix=".bin", delete=False) as f: f.write(raw); src = f.name
        ffmpeg(["-i", src, "-ac", "2", "-b:a", "112k", out]); os.unlink(src); print(f"   music {name}: {os.path.getsize(out) // 1024} KB")

def manifest():
    rel = lambda *p: "/".join(["assets", "xmas", *p])
    ls = lambda d, ext: sorted(f[: -len(ext)] for f in os.listdir(f"{OUT}/{d}") if f.endswith(ext)) if os.path.isdir(f"{OUT}/{d}") else []
    ver = lambda d, f: str(int(os.path.getmtime(f"{OUT}/{d}/{f}")) % 100000)
    keys = {x["key"] for x in lines()}
    imgs = {n: rel("img", f"{n}.svg") + "?v=" + ver("img", f"{n}.svg") for n in ls("img", ".svg")}
    imgs.update({n: rel("img", f"{n}.webp") + "?v=" + ver("img", f"{n}.webp") for n in ls("img", ".webp")})   # a painted picture wins over a drawn one
    m = {"img": imgs,
         "voice": {k: rel("voice", f"{k}.mp3") for k in ls("voice", ".mp3") if k in keys},
         "music": {n: rel("music", f"{n}.mp3") + "?v=" + ver("music", f"{n}.mp3") for n in ls("music", ".mp3")}}
    with open(os.path.join(LEARN, "js", "xmas-media.js"), "w") as f:
        f.write("// Written by tools/make_xmas_media.py: the Christmas hunt's pictures, recordings and music that exist. Empty = none yet\n"
                "// (the app then uses emoji art, the device's own voice and no music).\n")
        f.write("export const MEDIA = " + json.dumps(m, indent=0, separators=(",", ": ")) + ";\n")
    print(f"manifest: {len(m['img'])} images, {len(m['voice'])} voices, {len(m['music'])} music")

if __name__ == "__main__":
    force = "--force" in sys.argv
    if "--manifest-only" in sys.argv: manifest(); sys.exit()
    if "--kokoro" in sys.argv:
        make_voices_kokoro(sys.argv[sys.argv.index("--kokoro") + 1], force); manifest(); sys.exit()
    KEY = key(); what = [a for a in sys.argv[1:] if a in ("voices", "images", "music")] or ["voices", "images", "music"]
    only = [a[len("--only="):].split(",") for a in sys.argv if a.startswith("--only=")]
    try:
        if "voices" in what: make_voices(force)
        if "images" in what: make_images(force, only[0] if only else None)
        if "music" in what: make_music(force)
    finally: manifest()
