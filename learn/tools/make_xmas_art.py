"""Draw the Christmas hunt's pictures as vector art (SVG), in one storybook style, without any paid service.

  python3 learn/tools/make_xmas_art.py   → learn/assets/xmas/img/*.svg, then the manifest

map (the projector's North Pole), a 3:1 banner for each stage, six team badges, Grumble the Snow Goblin (our own
character) and four intro pictures. Shapes only (no text), so they read at any size on a projector or a phone.
"""
import math, os, random, subprocess

LEARN = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(LEARN, "assets", "xmas", "img")
R = random.Random(25)
NAVY, NAVY2, SNOW, SNOW2, GOLD, RED, GREEN, DGREEN = "#0b1d3a", "#1d3d6a", "#f4f8ff", "#cfdff5", "#ffd36b", "#d62839", "#2b9a66", "#1e6b47"

def svg(w, h, body, defs=""):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">'
            f'<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#07142b"/><stop offset=".6" stop-color="#14325e"/><stop offset="1" stop-color="#2a5288"/></linearGradient>'
            f'<radialGradient id="glow"><stop offset="0" stop-color="#ffe9a8" stop-opacity=".9"/><stop offset="1" stop-color="#ffe9a8" stop-opacity="0"/></radialGradient>'
            f'<linearGradient id="snowg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d7e6fa"/></linearGradient>{defs}</defs>{body}</svg>')

def sky(w, h, stars=60, moon=True):
    s = f'<rect width="{w}" height="{h}" fill="url(#sky)"/>'
    s += f'<path d="M0,{h*.18} C{w*.25},{h*.05} {w*.55},{h*.3} {w},{h*.12} L{w},{h*.22} C{w*.6},{h*.38} {w*.3},{h*.14} 0,{h*.3}Z" fill="#4ade80" opacity=".13"/>'
    for _ in range(stars):
        x, y, r = R.uniform(0, w), R.uniform(0, h * .55), R.uniform(.8, 2.4)
        s += f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r:.1f}" fill="#fff" opacity="{R.uniform(.4, 1):.2f}"/>'
    if moon: s += f'<circle cx="{w*.86}" cy="{h*.16}" r="{h*.07}" fill="#fff6d8"/><circle cx="{w*.86}" cy="{h*.16}" r="{h*.16}" fill="url(#glow)" opacity=".35"/>'
    return s
def hills(w, h, y0, color="url(#snowg)", amp=.05, k=3):
    pts = " ".join(f"L{w*i/40:.0f},{h*(y0 - amp*math.sin(i/40*math.pi*k + y0*9)):.0f}" for i in range(41))
    return f'<path d="M0,{h} {pts} L{w},{h}Z" fill="{color}"/>'
def tree(x, y, s=1.0, lights=False):
    t = f'<g transform="translate({x:.0f},{y:.0f}) scale({s:.2f})"><rect x="-6" y="-8" width="12" height="18" fill="#6b4226"/>'
    for i, (wd, ht) in enumerate([(70, 55), (56, 50), (40, 44)]):
        yy = -8 - i * 32
        t += f'<path d="M{-wd/2},{yy} L0,{yy-ht} L{wd/2},{yy}Z" fill="{DGREEN if i == 0 else GREEN}"/><path d="M{-wd/2},{yy} Q0,{yy-12} {wd/2},{yy} L{wd/2-6},{yy-5} Q0,{yy-16} {-wd/2+6},{yy-5}Z" fill="#fff" opacity=".85"/>'
    if lights:
        for j in range(9): t += f'<circle cx="{R.uniform(-24, 24):.0f}" cy="{R.uniform(-105, -15):.0f}" r="3.2" fill="{R.choice([RED, GOLD, "#4fc3f7", "#f06292"])}"/>'
        t += f'<path d="M0,-118 l4,9 10,1 -8,6 3,10 -9,-6 -9,6 3,-10 -8,-6 10,-1Z" fill="{GOLD}"/>'
    return t + "</g>"
def house(x, y, s=1.0, wall="#8b4a2b", roof=RED, door=True):
    h = f'<g transform="translate({x:.0f},{y:.0f}) scale({s:.2f})"><circle cx="0" cy="-40" r="70" fill="url(#glow)" opacity=".35"/>'
    h += f'<rect x="-40" y="-50" width="80" height="50" fill="{wall}"/><path d="M-50,-48 L0,-90 L50,-48Z" fill="{roof}"/><path d="M-52,-46 L0,-92 L52,-46 L46,-44 Q0,-82 -46,-44Z" fill="#fff"/>'
    h += f'<rect x="20" y="-92" width="12" height="22" fill="#5a3320"/><rect x="18" y="-96" width="16" height="6" fill="#fff"/>'
    h += f'<rect x="-30" y="-38" width="18" height="16" rx="2" fill="{GOLD}"/><rect x="12" y="-38" width="18" height="16" rx="2" fill="{GOLD}"/>'
    if door: h += '<rect x="-8" y="-26" width="16" height="26" rx="7" fill="#3b2313"/>'
    return h + "</g>"
def flakes(w, h, n=40):
    return "".join(f'<circle cx="{R.uniform(0, w):.0f}" cy="{R.uniform(0, h):.0f}" r="{R.uniform(1.2, 3.5):.1f}" fill="#fff" opacity="{R.uniform(.5, .95):.2f}"/>' for _ in range(n))
def present(x, y, s=1.0, c=RED, rb=GOLD, tilt=0):
    return (f'<g transform="translate({x:.0f},{y:.0f}) rotate({tilt}) scale({s:.2f})"><rect x="-18" y="-18" width="36" height="36" rx="3" fill="{c}"/>'
            f'<rect x="-4" y="-18" width="8" height="36" fill="{rb}"/><rect x="-18" y="-4" width="36" height="8" fill="{rb}"/>'
            f'<path d="M0,-18 C-14,-32 -18,-14 0,-18 C18,-32 14,-14 0,-18Z" fill="{rb}"/></g>')

def grumble(x, y, s=1.0, pose="stand", flip=False):
    """Grumble the Snow Goblin: round blue-grey body, big pointed ears, bushy white brows, a long purple scarf"""
    arms = {"stand": ('<path d="M-38,10 Q-62,20 -58,44" stroke="#7d93ad" stroke-width="12" fill="none" stroke-linecap="round"/>'
                      '<path d="M38,10 Q62,0 66,-20" stroke="#7d93ad" stroke-width="12" fill="none" stroke-linecap="round"/><circle cx="66" cy="-24" r="10" fill="#6b3fa0"/>'),
            "key": ('<path d="M-38,10 Q-60,30 -52,50" stroke="#7d93ad" stroke-width="12" fill="none" stroke-linecap="round"/>'
                    '<path d="M38,6 Q70,-6 80,-30" stroke="#7d93ad" stroke-width="12" fill="none" stroke-linecap="round"/>'
                    f'<g transform="translate(82,-40) rotate(-30)"><circle r="14" fill="none" stroke="{GOLD}" stroke-width="7"/><rect x="10" y="-4" width="44" height="8" fill="{GOLD}"/><rect x="40" y="4" width="6" height="12" fill="{GOLD}"/><rect x="50" y="4" width="5" height="9" fill="{GOLD}"/></g>'),
            "peek": ""}
    legs = ('<ellipse cx="-18" cy="62" rx="16" ry="9" fill="#4a3a6a"/><ellipse cx="18" cy="62" rx="16" ry="9" fill="#4a3a6a"/>' if pose != "run" else
            '<path d="M-14,44 L-38,66" stroke="#7d93ad" stroke-width="13" stroke-linecap="round"/><path d="M14,44 L34,70" stroke="#7d93ad" stroke-width="13" stroke-linecap="round"/>'
            '<ellipse cx="-42" cy="68" rx="15" ry="8" fill="#4a3a6a"/><ellipse cx="38" cy="73" rx="15" ry="8" fill="#4a3a6a"/>')
    if pose == "run": arms["run"] = arms["key"]
    g = f'<g transform="translate({x:.0f},{y:.0f}) scale({-s if flip else s:.2f},{s:.2f})">'
    g += legs if pose != "peek" else ""
    g += '<ellipse cx="0" cy="20" rx="44" ry="42" fill="#8ea4bf"/><ellipse cx="0" cy="30" rx="28" ry="24" fill="#b7c8dc"/>'
    g += arms.get(pose, "")
    g += '<path d="M-36,-40 L-92,-78 L-44,-20Z" fill="#8ea4bf"/><path d="M-42,-38 L-80,-66 L-46,-26Z" fill="#e7a3b4"/>'
    g += '<path d="M36,-40 L92,-78 L44,-20Z" fill="#8ea4bf"/><path d="M42,-38 L80,-66 L46,-26Z" fill="#e7a3b4"/>'
    g += '<circle cx="0" cy="-28" r="44" fill="#9db2cb"/>'
    g += '<ellipse cx="-16" cy="-34" rx="9" ry="11" fill="#fff"/><ellipse cx="16" cy="-34" rx="9" ry="11" fill="#fff"/><circle cx="-13" cy="-32" r="5" fill="#1a1a2e"/><circle cx="19" cy="-32" r="5" fill="#1a1a2e"/>'
    g += '<path d="M-32,-50 Q-20,-62 -4,-48 Q-18,-54 -32,-46Z" fill="#fff"/><path d="M32,-50 Q20,-62 4,-48 Q18,-54 32,-46Z" fill="#fff"/>'
    g += '<ellipse cx="0" cy="-20" rx="8" ry="6" fill="#6f86a3"/><path d="M-20,-6 Q0,10 22,-8 Q2,2 -20,-6Z" fill="#2a1a2e"/><path d="M-6,-3 l4,6 4,-6Z" fill="#fff"/>'
    g += '<path d="M-40,-4 Q0,16 40,-4 L42,8 Q0,28 -42,8Z" fill="#6b3fa0"/><path d="M26,6 L40,52 L52,48 L38,4Z" fill="#6b3fa0"/><path d="M40,52 l-2,8 M46,50 l0,9 M52,48 l2,8" stroke="#6b3fa0" stroke-width="3"/>'
    g += '<path d="M-36,-2 L-30,12 M-20,4 L-16,18 M-4,8 L-2,22 M12,8 L12,22 M28,2 L26,16" stroke="#9b6fd0" stroke-width="3"/>'
    return g + "</g>"

def map_():
    w, h = 1600, 900
    # a bird's-eye view: a thin strip of night sky, then snowy ground under all the places
    b = sky(w, h, 40, moon=False) + hills(w, h, .09, "#e3eefc", .015, 3) + hills(w, h, .12, "url(#snowg)", .012, 4)
    b += "".join(f'<ellipse cx="{R.uniform(0, w):.0f}" cy="{R.uniform(h * .2, h):.0f}" rx="{R.uniform(80, 220):.0f}" ry="{R.uniform(20, 50):.0f}" fill="#c9dcf5" opacity=".45"/>' for _ in range(18))
    for _ in range(14): b += tree(R.uniform(0, w), R.uniform(h * .1, h * .14), R.uniform(.35, .55))
    # little buildings near each place (the app draws the place markers on top; houses sit up and to the side)
    spots = [[9, 80], [24, 62], [12, 40], [27, 20], [46, 34], [59, 14], [77, 24], [69, 55], [88, 78]]
    for i, (x, y) in enumerate(spots[:-1]):
        X, Y = w * x / 100, h * y / 100
        b += house(X + 70, Y - 10, .55, wall=["#8b4a2b", "#6b3fa0", "#2b6cb0", "#a3541c"][i % 4], roof=[RED, DGREEN, "#3b82f6", RED][i % 4])
    for _ in range(34):
        x, y = R.uniform(0, w), R.uniform(h * .18, h * .98)
        if all(abs(x - w * sx / 100) > 90 or abs(y - h * sy / 100) > 80 for sx, sy in spots): b += tree(x, y, R.uniform(.45, .8), R.random() < .25)
    b += f'<g transform="translate({w*.88:.0f},{h*.7:.0f})"><circle r="120" fill="url(#glow)" opacity=".5"/></g>'
    b += flakes(w, h, 60)
    return svg(w, h, b)

def banner(kind):
    w, h = 1200, 400
    b = sky(w, h, 40, moon=False) + hills(w, h, .82, "url(#snowg)", .03, 2)
    if kind == "ppc":   # workshop: a big window, workbench, toys and a small sleigh
        b += f'<rect x="80" y="60" width="1040" height="290" rx="16" fill="#7a4a2a"/><rect x="100" y="80" width="1000" height="250" rx="10" fill="#f6d9a8"/>'
        for i in range(4): b += f'<rect x="{140+i*240}" y="120" width="200" height="12" fill="#a0673c"/>'
        for i, c in enumerate([RED, "#3b82f6", GREEN, GOLD, "#f06292", "#8e4ec6", RED, GREEN]): b += present(180 + i * 115, 108, .8, c)
        b += f'<rect x="150" y="250" width="900" height="24" fill="#8b5a33"/>' + "".join(f'<g transform="translate({300+i*260},248)"><circle cy="-34" r="18" fill="#f3c9a0"/><path d="M-20,-48 L0,-92 L20,-48Z" fill="{GREEN}"/><circle cy="-92" r="6" fill="#fff"/><rect x="-16" y="-18" width="32" height="20" fill="{GREEN}"/></g>' for i in range(3))
        b += '<path d="M880,230 q60,30 140,0 l-10,-40 h-110Z" fill="#c0392b"/><path d="M870,236 q80,20 170,-6" stroke="#ffd36b" stroke-width="6" fill="none"/>'
    elif kind == "drop":   # stables with chimneys, presents falling
        b += house(300, 340, 1.4, "#8b4a2b") + house(620, 340, 1.2, "#a3541c", DGREEN) + house(900, 340, 1.4, "#6b3fa0")
        for i in range(7): b += present(R.uniform(150, 1050), R.uniform(40, 170), R.uniform(.6, .9), R.choice([RED, GREEN, "#3b82f6", GOLD]), "#fff", R.uniform(-30, 30))
        b += '<g transform="translate(1080,330)"><ellipse cx="0" cy="-30" rx="40" ry="24" fill="#a0673c"/><circle cx="38" cy="-58" r="18" fill="#a0673c"/><path d="M30,-74 l-10,-26 m16,24 l4,-28" stroke="#6b4226" stroke-width="5"/><circle cx="54" cy="-58" r="6" fill="#d62839"/><path d="M-26,-10 v30 M22,-10 v30" stroke="#6b4226" stroke-width="7"/></g>'
    elif kind == "riddle":   # post office, letters, a snowman
        b += house(520, 350, 2.0, "#2b6cb0", RED)
        for i in range(9): x, y, t = R.uniform(120, 1100), R.uniform(40, 220), R.uniform(-25, 25); b += f'<g transform="translate({x:.0f},{y:.0f}) rotate({t:.0f})"><rect x="-26" y="-17" width="52" height="34" rx="3" fill="#fff"/><path d="M-26,-17 L0,4 L26,-17" stroke="{RED}" stroke-width="3" fill="none"/></g>'
        b += '<g transform="translate(980,340)"><circle cy="-30" r="42" fill="#fff"/><circle cy="-100" r="30" fill="#fff"/><circle cx="-10" cy="-106" r="4"/><circle cx="10" cy="-106" r="4"/><path d="M0,-98 l24,6 -24,4Z" fill="#f76b15"/><rect x="-30" y="-138" width="60" height="8" fill="#222"/><rect x="-20" y="-170" width="40" height="34" fill="#222"/><path d="M-30,-80 Q0,-68 30,-80" stroke="' + RED + '" stroke-width="10" fill="none"/></g>'
    elif kind == "price":   # market stall with striped awning, cups, a small queue
        b += f'<rect x="380" y="170" width="440" height="180" fill="#7a4a2a"/><rect x="360" y="150" width="480" height="40" fill="#5a3320"/>'
        b += "".join(f'<path d="M{360+i*60},110 h60 v50 q-30,20 -60,0Z" fill="{RED if i % 2 == 0 else "#fff"}"/>' for i in range(8))
        for i in range(6): b += f'<g transform="translate({420+i*70},150)"><rect x="-16" y="-34" width="32" height="34" rx="4" fill="#fff"/><path d="M16,-26 q14,4 0,18" stroke="#fff" stroke-width="5" fill="none"/><path d="M-6,-44 q6,-10 0,-20 M6,-44 q6,-10 0,-20" stroke="#fff" stroke-width="3" fill="none" opacity=".7"/></g>'
        for i in range(5): b += f'<g transform="translate({150+i*45},350)"><circle cy="-80" r="16" fill="#f3c9a0"/><rect x="-16" y="-62" width="32" height="56" rx="12" fill="{R.choice([RED, GREEN, "#3b82f6", "#8e4ec6"])}"/><rect x="-18" y="-98" width="36" height="12" rx="5" fill="{R.choice([RED, GREEN, GOLD])}"/></g>'
        b += '<circle cx="600" cy="80" r="40" fill="url(#glow)"/>'
    elif kind == "shift":   # trees inside a snow globe
        b += '<ellipse cx="600" cy="360" rx="190" ry="34" fill="#7a4a2a"/><circle cx="600" cy="200" r="170" fill="#bfe0ff" opacity=".35" stroke="#fff" stroke-width="6"/>'
        for x in (500, 600, 700): b += tree(x, 330, 1.0 if x == 600 else .8, x == 600)
        b += flakes(1200, 380, 30) + '<path d="M480,90 q60,-40 120,-30" stroke="#fff" stroke-width="10" fill="none" opacity=".6" stroke-linecap="round"/>'
        for x in (160, 280, 920, 1040): b += tree(x, 350, .9)
    elif kind == "toyshop":   # a shop window with a teddy and a train
        b += f'<rect x="250" y="60" width="700" height="300" rx="14" fill="#d6409f"/><rect x="290" y="100" width="620" height="220" rx="10" fill="#fff3d6"/>'
        b += '<g transform="translate(450,300)"><circle cx="-28" cy="-150" r="18" fill="#a0673c"/><circle cx="28" cy="-150" r="18" fill="#a0673c"/><circle cy="-120" r="40" fill="#b67b4a"/><ellipse cy="-50" rx="50" ry="56" fill="#b67b4a"/><ellipse cy="-108" rx="16" ry="12" fill="#e9c59d"/><circle cx="-14" cy="-130" r="5"/><circle cx="14" cy="-130" r="5"/><path d="M-20,-82 L20,-82 L0,-70Z" fill="' + RED + '"/></g>'
        b += '<g transform="translate(620,300)"><rect x="0" y="-60" width="90" height="50" fill="' + RED + '"/><rect x="60" y="-100" width="40" height="40" fill="' + RED + '"/><rect x="0" y="-74" width="20" height="16" fill="#222"/><rect x="100" y="-50" width="80" height="40" fill="#3b82f6"/><circle cx="20" cy="-6" r="12"/><circle cx="70" cy="-6" r="12"/><circle cx="130" cy="-6" r="12"/><circle cx="165" cy="-6" r="12"/></g>'
        b += present(330, 296, .9, GREEN) + present(860, 296, .9, GOLD, RED)
    elif kind == "mistake":   # bakery: tray of gingerbread men and a recipe card
        b += f'<rect x="120" y="230" width="960" height="40" rx="10" fill="#8b5a33"/>'
        for i in range(6): b += f'<g transform="translate({220+i*130},230)"><circle cy="-80" r="22" fill="#c27c0e"/><path d="M-36,-50 h72 l-12,12 h-12 l12,38 h-16 l-8,-22 -8,22 h-16 l12,-38 h-12Z" fill="#c27c0e"/><circle cx="-7" cy="-84" r="3" fill="#fff"/><circle cx="7" cy="-84" r="3" fill="#fff"/><path d="M-8,-72 q8,6 16,0" stroke="#fff" stroke-width="2" fill="none"/><circle cy="-40" r="3" fill="{RED}"/><circle cy="-28" r="3" fill="{GREEN}"/></g>'
        b += f'<g transform="translate(1020,170) rotate(8)"><rect x="-70" y="-90" width="140" height="170" rx="6" fill="#fdf3e1"/>' + "".join(f'<rect x="-50" y="{-66+i*24}" width="{100 if i != 2 else 70}" height="8" rx="4" fill="#c9a77a"/>' for i in range(6)) + f'<path d="M-56,-20 l112,16" stroke="{RED}" stroke-width="5"/></g>'
    elif kind == "cross":   # library: shelves and a grid of tiles
        for r in range(3):
            b += f'<rect x="80" y="{60+r*100}" width="1040" height="12" fill="#6b4226"/>'
            x = 90
            while x < 1100:
                bw = R.randint(18, 34); bh = R.randint(60, 86); b += f'<rect x="{x}" y="{60+r*100-bh}" width="{bw}" height="{bh}" fill="{R.choice([RED, GREEN, "#3b82f6", GOLD, "#8e4ec6", "#12a594"])}"/>'; x += bw + 3
        b += "".join(f'<rect x="{480+c*48}" y="{300+rr*0}" width="44" height="44" rx="4" fill="#fff" stroke="#9fb6d8"/>' for c in range(5) for rr in [0])
        b += "".join(f'<rect x="{528}" y="{204+rr*48}" width="44" height="44" rx="4" fill="#fff" stroke="#9fb6d8"/>' for rr in range(2))
    b += flakes(w, h, 30)
    return svg(w, h, b)

def badge(i):
    s, c = 256, 128
    b = f'<circle cx="{c}" cy="{c}" r="124" fill="{RED}"/><circle cx="{c}" cy="{c}" r="112" fill="#e8434f"/><circle cx="{c}" cy="{c}" r="124" fill="none" stroke="{GOLD}" stroke-width="6"/>'
    face = [  # reindeer, snowman, elf, penguin, gingerbread, polar bear
        f'<path d="M92,80 l-24,-40 m14,22 l-20,-6 M164,80 l24,-40 m-14,22 l20,-6" stroke="#6b4226" stroke-width="8" stroke-linecap="round"/><ellipse cx="128" cy="140" rx="52" ry="62" fill="#a0673c"/><ellipse cx="128" cy="168" rx="30" ry="24" fill="#d9a77a"/><circle cx="128" cy="160" r="13" fill="{RED}"/><circle cx="106" cy="122" r="7" fill="#222"/><circle cx="150" cy="122" r="7" fill="#222"/>',
        f'<circle cx="128" cy="140" r="58" fill="#fff"/><rect x="88" y="72" width="80" height="14" fill="#222"/><rect x="100" y="34" width="56" height="44" fill="#222"/><rect x="100" y="66" width="56" height="8" fill="{RED}"/><circle cx="108" cy="128" r="7"/><circle cx="148" cy="128" r="7"/><path d="M126,142 l34,8 -34,6Z" fill="#f76b15"/><path d="M104,168 q24,14 48,0" stroke="#222" stroke-width="5" fill="none" stroke-dasharray="2 8" stroke-linecap="round"/>',
        f'<path d="M80,112 L128,24 L176,112Z" fill="{GREEN}"/><circle cx="128" cy="24" r="10" fill="#fff"/><rect x="76" y="104" width="104" height="16" rx="8" fill="#fff"/><path d="M76,140 l-26,-20 26,40Z M180,140 l26,-20 -26,40Z" fill="#f3c9a0"/><circle cx="128" cy="150" r="52" fill="#f3c9a0"/><circle cx="110" cy="142" r="6"/><circle cx="146" cy="142" r="6"/><path d="M110,170 q18,14 36,0" stroke="#8b3a2b" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="96" cy="160" r="8" fill="#f4a3a3"/><circle cx="160" cy="160" r="8" fill="#f4a3a3"/>',
        f'<ellipse cx="128" cy="140" rx="60" ry="66" fill="#1e2a3a"/><ellipse cx="128" cy="154" rx="40" ry="48" fill="#fff"/><circle cx="110" cy="122" r="7" fill="#fff"/><circle cx="146" cy="122" r="7" fill="#fff"/><circle cx="111" cy="123" r="4"/><circle cx="145" cy="123" r="4"/><path d="M116,138 l12,14 12,-14Z" fill="#f7a21b"/><path d="M80,186 q48,24 96,0 l-6,16 q-42,20 -84,0Z" fill="{RED}"/>',
        f'<circle cx="128" cy="92" r="38" fill="#c27c0e"/><path d="M60,140 h136 l-22,22 h-24 l22,62 h-30 l-14,-38 -14,38 h-30 l22,-62 h-24Z" fill="#c27c0e"/><path d="M106,112 q22,16 44,0" stroke="#fff" stroke-width="5" fill="none"/><circle cx="114" cy="86" r="6" fill="#fff"/><circle cx="142" cy="86" r="6" fill="#fff"/><circle cx="128" cy="150" r="7" fill="{RED}"/><circle cx="128" cy="174" r="7" fill="{GREEN}"/><path d="M70,148 q10,-8 20,0" stroke="#fff" stroke-width="4" fill="none"/><path d="M166,148 q10,-8 20,0" stroke="#fff" stroke-width="4" fill="none"/>',
        f'<circle cx="80" cy="82" r="22" fill="#f4f8ff"/><circle cx="176" cy="82" r="22" fill="#f4f8ff"/><circle cx="128" cy="140" r="62" fill="#f4f8ff"/><ellipse cx="128" cy="166" rx="28" ry="20" fill="#e2ebf7"/><ellipse cx="128" cy="154" rx="12" ry="8" fill="#222"/><circle cx="104" cy="126" r="7"/><circle cx="152" cy="126" r="7"/><path d="M116,176 q12,10 24,0" stroke="#222" stroke-width="4" fill="none"/>'][i]
    return svg(s, s, b + face)

def grumble_portrait():
    w = h = 600
    return svg(w, h, sky(w, h, 30, moon=False) + hills(w, h, .78, "url(#snowg)", .03, 2) + flakes(w, h, 25) + grumble(300, 330, 2.2, "key"))
def intro(k):
    w, h = 1600, 900
    b = sky(w, h, 80) + hills(w, h, .62, "#e3eefc", .04, 2) + hills(w, h, .72, "url(#snowg)", .03, 3)
    if k == 1:
        for i, x in enumerate([200, 420, 1150, 1380]): b += house(x, h * .74, 1.3, ["#8b4a2b", "#6b3fa0", "#2b6cb0", "#a3541c"][i])
        b += tree(800, h * .66, 1.6, True)
        b += '<g transform="translate(760,760)"><path d="M-160,0 q20,60 240,40 q60,-10 80,-70 l-40,-10 q-20,40 -60,44 h-210Z" fill="#c0392b"/><path d="M-170,40 q120,40 330,-10" stroke="#ffd36b" stroke-width="10" fill="none"/>'
        for i in range(5): b += present(-120 + i * 50, -20 - (i % 2) * 20, .9, [RED, GREEN, "#3b82f6", GOLD, "#8e4ec6"][i])
        b += '</g>'
        for i in range(3): b += f'<g transform="translate({1040+i*120},{760})"><ellipse rx="46" ry="26" fill="#a0673c"/><circle cx="44" cy="-34" r="20" fill="#a0673c"/><path d="M38,-52 l-10,-30 m18,28 l6,-30" stroke="#6b4226" stroke-width="6"/><circle cx="62" cy="-34" r="7" fill="{RED if i == 0 else "#222"}"/><path d="M-28,18 v36 M26,18 v36" stroke="#6b4226" stroke-width="8"/></g>'
    elif k == 2:
        for i, x in enumerate([1000, 1250, 1450]): b += house(x, h * .7, 1.1, ["#8b4a2b", "#6b3fa0", "#2b6cb0"][i])
        b += tree(1150, h * .66, 1.2, True)
        b += '<path d="M120,900 q100,-260 420,-240 q160,10 220,240Z" fill="#f4f8ff"/>' + grumble(470, 650, 2.0, "peek")
        b += '<path d="M120,900 q120,-150 300,-150 q180,0 340,150Z" fill="#e8f1ff"/>'
    elif k == 3:
        b += grumble(640, 660, 1.9, "run")
        for i in range(8):
            x, y = 860 + i * 85 + R.uniform(-20, 20), 360 - i * 30 + R.uniform(-30, 30)
            b += f'<g transform="translate({x:.0f},{y:.0f}) rotate({R.uniform(-30, 30):.0f})"><circle r="34" fill="url(#glow)"/><rect x="-18" y="-22" width="36" height="44" rx="8" fill="{GOLD}" opacity=".95"/><circle r="8" fill="#fff8" /></g>'
        b += "".join(f'<path d="M{300-i*70},{700+i*6} h-60" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".6"/>' for i in range(4))
    else:
        for i, x in enumerate([180, 1420]): b += house(x, h * .7, 1.0, ["#8b4a2b", "#2b6cb0"][i])
        for i in range(5):
            x = 520 + i * 140; c = [RED, "#3b82f6", GREEN, "#8e4ec6", GOLD][i]
            b += f'<g transform="translate({x},{h*.86})"><circle cy="-170" r="34" fill="#f3c9a0"/><path d="M-36,-196 q36,-40 72,0 v-6 q-36,-30 -72,0Z" fill="{c}"/><rect x="-40" y="-136" width="80" height="130" rx="28" fill="{c}"/><path d="M-40,-130 q40,20 80,0 l4,14 q-44,22 -88,0Z" fill="#fff"/>'
            if i % 2 == 0: b += f'<path d="M40,-100 l30,-20" stroke="#6b4226" stroke-width="6"/><circle cx="76" cy="-128" r="18" fill="url(#glow)"/><rect x="66" y="-138" width="20" height="24" rx="4" fill="{GOLD}"/>'
            b += '</g>'
        b += tree(320, h * .72, 1.3) + tree(1280, h * .72, 1.3)
    b += flakes(w, h, 70)
    return svg(w, h, b)

if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    files = {"map": map_(), "grumble": grumble_portrait(), **{f"stage-{k}": banner(k) for k in ["ppc", "drop", "riddle", "price", "shift", "toyshop", "mistake", "cross"]},
             **{f"badge-{i}": badge(i) for i in range(6)}, **{f"intro-{k}": intro(k) for k in range(1, 5)}}
    for name, text in files.items():
        with open(os.path.join(OUT, name + ".svg"), "w") as f: f.write(text)
    print(f"art: {len(files)} pictures, {sum(len(t) for t in files.values()) // 1024} KB")
    subprocess.run(["python3", os.path.join(LEARN, "tools", "make_xmas_media.py"), "--manifest-only"], check=False)
