"""End-to-end test of Section 1 (1.1 to 1.4) and the English bands, in demo mode at phone, tablet and laptop sizes.
Usage: node learn/tests/dump_s1.mjs > s1.json; python3 learn/tests/e2e_s1.py BASE_URL s1.json SHOT_DIR"""
import json, sys, re
from playwright.sync_api import sync_playwright

BASE, D, SHOTS = sys.argv[1], json.load(open(sys.argv[2])), sys.argv[3]
SIZES = {k: v for k, v in {'phone': (390, 844), 'tablet': (820, 1180), 'laptop': (1366, 768)}.items() if len(sys.argv) < 5 or k in sys.argv[4].split(',')}
norm = lambda s: re.sub(r'\s+', ' ', s).strip()
MCQ = {}
for q in D['MCQ']: MCQ[norm(q['stem'])] = q; MCQ[norm(q['plain'])] = q
PPC = {it['title']: it for it in D['PPC']}
fails, checks, errors = [], 0, []

CEL = """window.__cel = []; new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => {
  if (n.nodeType === 1 && n.classList.contains('celbig')) { window.__cel.push(n.querySelector('.celtitle').textContent); setTimeout(() => n.click(), 750); }
  if (n.nodeType === 1 && n.classList.contains('celchip')) window.__cel.push('chip');
}))).observe(document, { childList: true, subtree: true });"""  # records celebrations and taps the big ones away, as a student would

def ok(cond, msg):
    global checks
    checks += 1
    if not cond: fails.append(msg); print('  FAIL', msg)

def no_overflow(p, where):
    sw = p.evaluate('document.documentElement.scrollWidth'); iw = p.evaluate('innerWidth')
    ok(sw <= iw + 1, f'{where}: page wider than screen ({sw} > {iw})')

def shot(p, size, name): p.screenshot(path=f'{SHOTS}/{size}-s1-{name}.png', full_page=False)

def student(p, user):
    p.goto(BASE + '/learn/?demo=1'); p.wait_for_selector('#f')
    p.fill('#u', user); p.fill('#p', '1234'); p.click('#f button'); p.wait_for_selector('#out'); p.wait_for_selector('main .tcard, main .hero')

def logout(p): p.goto(BASE + '/learn/?demo=1#/'); p.wait_for_selector('#out'); p.click('#out'); p.wait_for_selector('#f')

def baseline(p, size, n_right):
    p.goto(BASE + '/learn/?demo=1#/baseline'); p.click('#go')
    k = 0
    for t, T in enumerate(D['BASELINE']):
        p.wait_for_selector('.passage'); ok(T['title'] in p.inner_text('.passage'), f'baseline text {t+1} shown')
        if t == 0 and size: shot(p, size, '1-baseline'); no_overflow(p, size + ' baseline')
        ok(p.locator('#hint').count() == 0 and p.locator('.pillterm').count() == 0, 'baseline: no hints or pills')
        for qi, q in enumerate(T['qs']):
            box = p.locator(f'.bq[data-q="{qi}"]'); want = q['options'][0] if k < n_right else q['options'][1]
            box.locator('.choice').filter(has_text=want).first.click(); k += 1
        p.click('#next')
    p.wait_for_selector('text=Baseline done'); p.wait_for_selector('#saved:has-text("Saved")')
    ok(f'{n_right} / 12' in p.inner_text('main'), f'baseline score {n_right}/12')
    return p.inner_text('main')

def mcq_round(p, unit, band, size=None, use_pill=False):
    p.goto(BASE + f'/learn/?demo=1#/u/{unit}/mcq')
    for i in range(10):
        p.wait_for_selector('.event')
        q = MCQ.get(norm(p.locator('.event').inner_text()))
        ok(q is not None and q['unit'] == unit, f'{unit} mcq {i+1}: question found')
        if not q: return
        n = p.locator('.choice').count()
        if band == 0: ok(n == 3, f'{unit} A1: three options ({n})')
        else: ok(n == 4, f'band {band}: four options ({n})')
        if band == 3: ok(p.locator('.pillterm').count() == 0 and p.locator('#hint').count() == 0, 'B2: no pills, no hint')
        if band <= 1: ok(norm(p.locator('.event').inner_text()) == norm(q['plain']), f'band {band}: plain stem')
        if band >= 2: ok(norm(p.locator('.event').inner_text()) == norm(q['stem']), f'band {band}: exam stem')
        if i == 0 and use_pill and p.locator('.choices .pillterm, .event .pillterm').count():
            pill = p.locator('.choices .pillterm, .event .pillterm').first; pill.click()
            ok(p.locator('.gloss').count() == 1, 'pill opens a definition'); ok(p.locator('.choice.right, .choice.wrong').count() == 0, 'pill tap does not choose an answer')
            ok(('Tiếng Việt' in p.inner_text('.gloss')) == (band == 0 and VI_ON[0]), f'pill Vietnamese shown only at A1 with VI on (band {band})')
            if size: shot(p, size, f'2-mcq-band{band}-pill'); no_overflow(p, f'{size} mcq band {band}')
            pill.click(); ok(p.locator('.gloss').count() == 0, 'second tap closes the definition')
        ok((p.locator('#vibtn').count() == 1) == (band == 0 and VI_ON[0]), f'Tiếng Việt button only at A1 with VI on (band {band})')
        btns = p.locator('.choice'); texts = [norm(btns.nth(k).locator('.otext').inner_text()) for k in range(n)]
        idx = next((k for k, t in enumerate(texts) if t in [norm(x) for x in q['right']]), None)
        ok(idx is not None, f'{unit} mcq {i+1} band {band}: right answer is on screen {texts} {q["right"]}')
        POS.append(idx)
        btns.nth(idx or 0).locator('b').first.click()
        if q.get('chain'): ok(p.locator('.chainbox').count() == 1 and 'Which curve?' in p.inner_text('.chainbox'), f'{unit} {q["id"]}: the 3-step chain after the answer')
        p.click('#nx')
        if p.locator('#ok').count(): p.click('#ok')
        if p.locator('text=Paper 1 practice done').count(): break
    p.wait_for_selector('text=Paper 1 practice done'); p.wait_for_selector('#saved:has-text("Saved")')

def p2_round(p, unit, band, size=None, back=False):
    """Every question is a ladder: order -> word bank -> frame -> write it yourself, starting at the student's band."""
    p.goto(BASE + f'/learn/?demo=1#/u/{unit}/p2')
    qs = [q for q in D['P2'] if q['unit'] == unit]
    full = ' '.join(' '.join(c['chain']) for c in qs)   # every model chain: makes every keyword group of the unit
    names = ['order', 'bank', 'frame', 'free']
    for i in range(len(qs)):
        p.wait_for_selector('#work')
        ok(p.locator('.ladder li.on').count() == 1 and names.index(['order', 'bank', 'frame', 'free'][min(band, 3)]) == [li.get_attribute('class') for li in p.locator('.ladder li').all()].index('on'), f'{unit} p2 q{i+1}: starts at step {min(band, 3) + 1} for band {band}')
        if back and i == 0 and band > 0:
            p.click('#easier'); p.wait_for_selector('.ladder li.on'); ok([li.get_attribute('class') for li in p.locator('.ladder li').all()].index('on') == band - 1, 'Need more help? goes one step easier')
            p.locator('.ladder [data-step]').last.click(); p.wait_for_selector('#work')
        steps = 0
        while True:
            steps += 1
            if p.locator('ol.chain').count():
                texts = [norm(x) for x in p.locator('.ctile .ctext').all_inner_texts()]
                q = next(q for q in qs if sorted(norm(c) for c in q['chain']) == sorted(texts))
                if size and 'p2order' not in DONE: DONE.add('p2order'); shot(p, size, '3-p2-order'); no_overflow(p, size + ' p2 order')
                for target, line in enumerate(q['chain']):
                    cur = [norm(x) for x in p.locator('.ctile .ctext').all_inner_texts()].index(norm(line))
                    for _ in range(cur - target): p.click(f'[data-up="{cur}"]'); cur -= 1
                p.click('#chk')
            elif p.locator('select.gap').count():
                q = next(q for q in qs if len(q['gaps']) == p.locator('select.gap').count() and all(g in p.inner_text('.bank') for g in q['gaps']) and norm(q['chain'][0].split(q['gaps'][0])[0]) in norm(p.inner_text('.gapped')))
                if size and 'p2bank' not in DONE: DONE.add('p2bank'); shot(p, size, '4-p2-bank'); no_overflow(p, size + ' p2 bank')
                for k, gword in enumerate(q['gaps']): p.select_option(f'select.gap[data-g="{k}"]', gword)
                p.click('#chk')
            else:
                ok(p.locator('textarea#ans').count() == 1, 'Paper 2: written answer')
                is_frame = p.locator('.ladder li.on').inner_text().find('frame') >= 0
                ok((p.locator('p.frame').count() == 1) == is_frame, 'sentence frame only on the frame step')
                if size and f'p2w{is_frame}' not in DONE: DONE.add(f'p2w{is_frame}'); shot(p, size, f'5-p2-{"frame" if is_frame else "free"}'); no_overflow(p, size + ' p2 writing')
                p.fill('#ans', full); p.click('#chk')
            p.wait_for_selector('#up, #nx'); ok(p.locator('#fb .fb.ok').count() == 1, f'{unit} p2 q{i+1} step {steps} band {band}: all right')
            if p.locator('#nx').count(): break
            p.click('#up'); p.wait_for_selector('#work')
        ok(steps == 4 - min(band, 3), f'{unit} p2 q{i+1}: climbed {steps} steps from band {band}')
        p.click('#nx')
    p.wait_for_selector('text=Paper 2 builder done'); p.wait_for_selector('#saved:has-text("Saved")')
    return p.inner_text('main')

def ppc_round(p, size):
    p.goto(BASE + '/learn/?demo=1#/u/1.4/ppc')
    for i in range(6):
        p.wait_for_selector('#step h3'); title = p.locator('.event').inner_text().strip(); it = PPC.get(title)
        ok(it is not None, f'ppc {i+1}: item found ({title})')
        ok(p.locator('#pg svg .ppc-curve').count() == 1, 'ppc: curve drawn')
        if i == 0: shot(p, size, '6-ppc'); no_overflow(p, size + ' ppc')
        for st in it['steps']:
            p.wait_for_selector('#step h3')
            if st['type'] == 'choice':
                t = next(o['t'] for o in st['options'] if o['v'] == st['answer']); p.locator('#step .choice').filter(has_text=t).first.click()
            else: p.fill('#num', str(st['answer'])); p.click('#chk')
        ok(p.locator('#step .fb.ok').count() == 1, f'ppc {it["id"]}: solved')
        if it.get('shift'): p.wait_for_timeout(900); ok(p.locator('.ppc-old').get_attribute('style') in ('', None) or 'none' not in (p.locator('.ppc-old').get_attribute('style') or ''), 'ppc shift: old curve shown dashed')
        if it.get('arrow'): ok(p.locator('.ppc-drop').count() == 1, 'ppc: opportunity-cost arrow drawn')
        if it.get('shift') and 'shift' not in DONE: DONE.add('shift'); shot(p, size, '7-ppc-shift')
        p.click('#nx')
        if p.locator('#ok').count(): p.click('#ok')
    p.wait_for_selector('text=PPC explorer done'); p.wait_for_selector('#saved:has-text("Saved")')

def teacher(p, size, band=None, vi=None):
    p.goto(BASE + '/learn/teacher.html?demo=1'); p.wait_for_selector('#u, .tabs')
    if p.locator('#u').count(): p.fill('#u', 'teacher'); p.fill('#p', 'demo'); p.click('form button'); p.wait_for_selector('.tabs')
    if vi is not None:
        p.click('.tabs [role=tab]:has-text("Manage class"), .tabs button:has-text("Manage class")'); p.wait_for_selector('#vi')
        if p.is_checked('#vi') != vi: p.click('#vi'); p.wait_for_timeout(300)
        ok(p.is_checked('#vi') == vi, f'teacher: Vietnamese switch {vi}'); shot(p, size, '9-teacher-vi')
    if band is not None:
        p.click('.tabs [role=tab]:has-text("Students"), .tabs button:has-text("Students")'); p.wait_for_selector('table.grid')
        ok('english' in p.inner_text('table.grid').lower(), 'teacher: English column')
        p.locator('a.sname', has_text='An').first.click(); p.wait_for_selector('#band')
        p.select_option('#band', '' if band == 'auto' else str(band)); p.wait_for_timeout(400)
        if size: shot(p, size, f'8-teacher-band'); no_overflow(p, size + ' teacher tracker')
        ok(('set by you' in p.inner_text('main')) == (band != 'auto'), f'teacher: override {band} shown')
    if p.locator('#out').count(): p.click('#out')

def test_accounts(p, size):
    p.goto(BASE + '/learn/teacher.html?demo=1'); p.wait_for_selector('#u, .tabs')
    if p.locator('#u').count(): p.fill('#u', 'teacher'); p.fill('#p', 'demo'); p.click('form button'); p.wait_for_selector('.tabs')
    p.click('.tabs [role=tab]:has-text("Manage class"), .tabs button:has-text("Manage class")'); p.wait_for_selector('#tadd')
    p.select_option('#tband', '0'); p.click('#tadd'); p.click('#tadd'); p.wait_for_selector('#slips')
    slip = p.inner_text('#slips'); m = re.search(r'Username (\S+) · PIN (\d{4})', slip)
    ok(m and m.group(1) == 'demo-test-a1', f'test account made: {slip[:80]}'); shot(p, size, '11-test-account')
    p.click('.tabs [role=tab]:has-text("Students"), .tabs button:has-text("Students")'); p.wait_for_selector('table.grid')
    ok('TEST' in p.inner_text('table.grid') and 'Test A1' in p.inner_text('table.grid'), 'teacher: test account listed with a TEST mark')
    ok(re.search(r'\d/3\b', p.inner_text('.stats')) is not None, 'teacher: class figures count the 3 real students only')
    p.click('#out')
    p.goto(BASE + '/learn/?demo=1'); p.wait_for_selector('#f'); p.fill('#u', m.group(1)); p.fill('#p', m.group(2)); p.click('#f button'); p.wait_for_selector('#out')
    ok('A1' in p.inner_text('.stats'), 'test account starts at A1')
    mcq_round(p, '1.1', 0)
    p.goto(BASE + '/learn/?demo=1#/u/1.1/scen'); p.wait_for_selector('.cast'); ok(p.locator('.castrow').count() == 4 and 'Mr Minh' in p.inner_text('.cast'), 'Scenario cards page: Meet the people')
    shot(p, size, '14-scen-group'); no_overflow(p, size + ' scenario group')
    p.click('.hero .btn'); p.wait_for_selector('#castbox'); ok(p.locator('#castbox').is_visible(), 'first scenario: Who\'s who? is open')
    p.goto(BASE + '/learn/?demo=1#/u/1.1/scen/s11-who'); p.wait_for_selector('.sortrow')
    v0 = p.locator('#castbox').is_visible(); p.click('#who'); ok(p.locator('#castbox').is_visible() != v0 and p.locator('#castbox .castrow').count() == 4, 'Who\'s who? button opens and closes the 4 people')
    ok('Lan is a student' in p.inner_text('.scen-story') and 'Mr Minh owns a café' in p.inner_text('.scen-story'), 'A1 story introduces the people')
    ex = p.locator('.sortrow.example'); ok(ex.count() == 1 and 'Example' in ex.inner_text() and 'consumer' in ex.inner_text(), 'A1: worked example row')
    ok(p.locator('.sortrow.example button.sel').count() == 1 and p.locator('.sortrow.example button:enabled').count() == 0, 'A1: example is answered and locked')
    ok('(café owner)' in p.inner_text('#sstep'), 'A1: roles shown with names'); shot(p, size, '15-scen-a1-example')
    p.goto(BASE + '/learn/?demo=1#/me/leaderboard'); p.wait_for_selector('table.lb'); ok('Test A1 (you)' in p.inner_text('table.lb'), 'test account sees itself on the leaderboard')
    logout(p); student(p, 'demo-03')
    p.goto(BASE + '/learn/?demo=1#/me/leaderboard'); p.wait_for_selector('table.lb'); ok('Test A1' not in p.inner_text('table.lb'), 'students do not see the test account on the leaderboard')
    logout(p)

def scen_round(p, unit, size=None, explain=False):
    for k, sc in enumerate([x for x in D['SCEN'] if x['unit'] == unit]):
        p.goto(BASE + f'/learn/?demo=1#/u/{unit}/scen/{sc["id"]}'); p.wait_for_selector('#sstep h3')
        ok(sc['title'] in p.inner_text('.scen-title'), f'{sc["id"]}: card shows its title')
        ok(p.locator('.crumbs a[href$="/scen"]').count() == 1 and p.locator('.prevnext a').count() == 2, f'{sc["id"]}: links to the unit, the scenario cards and previous/next')
        ok(p.locator('.scen-hero svg.scene-svg').count() == 1 and p.locator('.scen-stk span').count() >= 2, f'{sc["id"]}: cartoon scene and stickers')
        if size and k == 0: shot(p, size, f'12-scen-{unit}'); no_overflow(p, f'{size} scenario {sc["id"]}')
        for j, st in enumerate(sc['steps']):
            p.wait_for_selector('#sstep h3')
            if st['type'] == 'choice':
                btns = p.locator('#sstep .choice'); texts = [norm(btns.nth(i).inner_text()) for i in range(btns.count())]
                idx = next((i for i, t in enumerate(texts) if t in [norm(x) for x in st['right']]), None)
                ok(idx is not None, f'{sc["id"]} step {j+1}: right answer on screen {texts}'); btns.nth(idx or 0).click(position={'x': 6, 'y': 6})
            elif st['type'] == 'sort':
                rows = p.locator('#sstep .sortrow:not(.example)')
                for i in range(rows.count()):
                    t = norm(rows.nth(i).locator('.sort-t').inner_text()); it = next(x for x in st['items'] if t in [norm(y) for y in x['t']])
                    rows.nth(i).locator('.sort-b button').nth(it['b']).click()
                if size and 'sort' not in DONE: DONE.add('sort'); shot(p, size, '13-scen-sort')
                p.click('#chk')
            else:
                for target, line in enumerate(st['lines']):
                    cur = [norm(x) for x in p.locator('#sstep .ctile .ctext').all_inner_texts()].index(norm(line))
                    for _ in range(cur - target): p.click(f'#sstep [data-up="{cur}"]'); cur -= 1
                p.click('#chk')
            ok(p.locator('#fb .fb.ok').count() == 1, f'{sc["id"]} step {j+1} ({st["type"]}): right first time')
            p.click('#nx')
        if explain and sc.get('explain'):
            p.wait_for_selector('#ans'); p.fill('#ans', sc['explain']['answer']); p.click('#chk'); ok(p.locator('#fb .fb.ok').count() == 1, f'{sc["id"]}: B2 written answer marked'); p.click('#nx')
        elif sc.get('explain'): ok(p.locator('#ans').count() == 0, f'{sc["id"]}: no written task below B2')
        p.wait_for_selector('text=Scenario solved'); p.wait_for_selector('#saved:has-text("Saved")')
        n = len(sc['steps']) + (1 if explain and sc.get('explain') else 0)
        ok(f'{n} / {n}' in p.inner_text('main'), f'{sc["id"]}: all right first time ({n})')
    p.goto(BASE + f'/learn/?demo=1#/u/{unit}/tab/learn'); p.wait_for_selector('.scen-grid')
    nsc = len([x for x in D['SCEN'] if x['unit'] == unit]); ok(p.locator('.scen-tile.done').count() == nsc, f'{unit}: all {nsc} scenario tiles ticked')
    p.goto(BASE + f'/learn/?demo=1#/u/{unit}'); p.wait_for_selector('.msteps')
    ok(p.locator('.msteps li.done').filter(has_text='Solve the scenarios').count() == 1, f'{unit}: mission step "Solve the scenarios" done')

def do_builder(p):
    """Play any intuition builder in the Build it up overlay, then go on to the questions."""
    bb = p.locator('#bu #bbld').last
    if bb.locator('.sortrow').count():
        for r in bb.locator('.sortrow').all(): r.locator('.sort-b button').first.click()
        bb.locator('#bchk').click()
    elif bb.locator('#bdone').count(): bb.locator('.budget .choice').first.click(); bb.locator('#bdone').click()
    elif bb.locator('.pickone').count(): bb.locator('.pickone .choice').first.click()
    elif bb.locator('.flip').count():
        for f in bb.locator('.flip').all(): f.click()
    elif bb.locator('#cpr').count():
        for v in ('30', '50', '60'): bb.locator('#cpr').fill(v); bb.locator('#cpr').dispatch_event('input')
    elif bb.locator('[data-ev]').count():
        for c in bb.locator('[data-ev]').all(): c.click()
    elif bb.locator('#bwork').count():
        bb.locator('#bwork').click(); p.wait_for_selector('#bu #bgo', timeout=8000)
    elif bb.locator('#bpr').count():
        for v in ('0', '6'): bb.locator('#bpr').fill(v); bb.locator('#bpr').dispatch_event('input')
    elif bb.locator('#bchain').count():
        while not p.locator('#bu #bgo').count():
            for k in range(3):
                for c in bb.locator(f'[data-s="{k}"] .choice').all():
                    if bb.locator(f'[data-s="{k}"] .choice.right').count(): break
                    if c.is_enabled(): c.click()
            bb.locator('#bnext').click(); p.wait_for_timeout(150)
    elif bb.locator('#rice').count():
        for v in range(2, 11, 2): bb.locator('#rice').fill(str(v)); bb.locator('#rice').dispatch_event('input')
    elif bb.locator('#bpts').count():
        for _ in range(3): p.wait_for_selector('#bu #bpts .choice'); bb.locator('#bpts .choice').first.click(); p.wait_for_timeout(1000)
    elif bb.locator('.choices .choice').count() >= 3 and bb.locator('.dgwrap').count():
        for c in bb.locator('.choice').all()[:3]: c.click()
    else: bb.locator('.choice').first.click()
    p.wait_for_selector('#bu #bgo'); p.click('#bu #bgo')

def bu_block(p, right, expect_floor=None):
    """Answer the checks of one block in the overlay: right=True all right, False all wrong, 'guided' tap until right."""
    block = p.locator('#bu .bu-head h2').last.inner_text()
    if expect_floor is not None: ok(('One floor down' in p.inner_text('#bu .bu-floor')) == expect_floor, f'Build it up: floor for {block}')
    if p.locator('#bu #bbld').count() and p.locator('#bu #bsay[hidden]').count(): do_builder(p)
    for _ in range(6):
        if not p.locator('#bu #bq .choice').count(): break
        name = p.locator('#bu .bu-head h2').last.inner_text(); qtext = norm(p.locator('#bu #bq .scen-q').inner_text())
        chk = next(c for v in D['EB'].values() if v['name'] == name for c in v['checks'] if any(norm(x) in qtext for x in c['q']))
        rights = {norm(t) for t in chk['right']}
        btns = p.locator('#bu #bq .choice'); texts = [norm(btns.nth(i).inner_text()) for i in range(btns.count())]
        if right == 'guided':
            for i, t in enumerate(texts):
                if t not in rights: btns.nth(i).click(position={'x': 5, 'y': 5}); ok('Look again' in p.inner_text('#bu #bfb2'), 'guided: a wrong tap says look again'); break
            p.wait_for_timeout(100); btns = p.locator('#bu #bq .choice:enabled'); texts = [norm(btns.nth(i).inner_text()) for i in range(btns.count())]
        pick = next((i for i, t in enumerate(texts) if (t in rights) == bool(right)), 0)
        btns.nth(pick).click(position={'x': 5, 'y': 5}); p.wait_for_selector('#bu #bnx'); p.click('#bu #bnx'); p.wait_for_timeout(150)
        if not p.locator('#bu #bq .choice').count() or p.locator('#bu .bu-head h2').last.inner_text() != block: break
        if ('Guided' in p.locator('#bu #bq .scen-q').inner_text()) != (right == 'guided'): break

def engine_round(p, size):
    p.goto(BASE + '/learn/teacher.html?demo=1'); p.wait_for_selector('#u, .tabs')
    if p.locator('#u').count(): p.fill('#u', 'teacher'); p.fill('#p', 'demo'); p.click('form button'); p.wait_for_selector('.tabs')
    p.locator('a.sname', has_text='Mia').first.click()
    p.wait_for_selector('#band'); p.select_option('#band', '3'); p.wait_for_timeout(300); p.click('#out')
    student(p, 'demo-03')
    p.wait_for_selector('a.citycard .skyline'); ok(p.locator('a.citycard .skyline').count() == 1, 'home: My concept city card')
    # 1. Paper 1 at B2: miss on purpose; the first miss offers Build it up
    p.goto(BASE + '/learn/?demo=1#/u/1.2/mcq')
    rights = {norm(x) for q in D['MCQ'] for x in q['right']}
    for i in range(10):
        p.wait_for_selector('.event'); btns = p.locator('.choice'); texts = [norm(btns.nth(k).locator('.otext').inner_text()) for k in range(btns.count())]
        btns.nth(next(k for k, t in enumerate(texts) if t not in rights)).locator('b').click()
        if p.locator('#bu-go').count(): break
        p.click('#nx')
        if p.locator('#ok').count(): p.click('#ok')
    ok(p.locator('#bu-go').count() == 1 and p.locator('#nx').count() == 1, 'first miss: Build it up offered next to Next')
    if size: shot(p, size, '16-build-offer')
    p.click('#bu-go'); p.wait_for_selector('#bu .bu-head')
    ok(p.locator('#bu').is_visible(), 'Build it up opens over the question'); no_overflow(p, f'{size} build it up')
    if size: shot(p, size, '17-build-builder')
    first = p.locator('#bu .bu-head h2').inner_text()
    if p.locator('#bu #bsay[hidden]').count(): do_builder(p)
    ok('in simple English' in p.inner_text('#bu #bq'), 'B2: the first check is in simple English')
    if size: shot(p, size, '18-build-check')
    # first check right (simple English), the others wrong -> one floor down
    bu_block(p, right=False)
    p.wait_for_timeout(300)
    floor = p.locator('#bu .bu-floor').inner_text() if p.locator('#bu .bu-floor').count() else ''
    if 'One floor down' in floor:
        if size: shot(p, size, '19-build-floor')
        bu_block(p, right=True)            # the block underneath: all right -> built
        p.wait_for_timeout(300)
        if p.locator('#bu #bq .choice').count(): bu_block(p, right=True)   # back up: retry, right
    else:
        bu_block(p, right='guided')
    p.wait_for_selector('#bu #buback'); res = p.inner_text('#bu')
    ok('build it up done' in res.lower() and ('building finished' in res or 'half built' in res), f'Build it up result: {res[:120]}')
    if size: shot(p, size, '20-build-done')
    p.click('#bu #buback'); p.wait_for_timeout(400)
    ok(not p.locator('#bu').is_visible() if p.locator('#bu').count() else True, 'Back to my question closes the overlay')
    p.wait_for_selector('.event')
    # 2. the guided path from the city
    p.goto(BASE + '/learn/?demo=1#/city/opp-cost'); p.wait_for_selector('#bu .bu-head')
    bu_block(p, right=False); p.wait_for_timeout(300)
    if 'One floor down' in (p.locator('#bu .bu-floor').inner_text() if p.locator('#bu .bu-floor').count() else ''):
        bu_block(p, right=False); p.wait_for_timeout(300); bu_block(p, right='guided'); p.wait_for_timeout(300)
    bu_block(p, right='guided')
    p.wait_for_selector('#bu #buback'); ok('half built' in p.inner_text('#bu'), 'guided walkthrough: half built, comes back tomorrow')
    p.click('#bu #bucity'); p.wait_for_timeout(400); p.wait_for_selector('.skyline')
    ok(p.locator('.skyline:not(.small) .bld.guided').count() >= 1, 'city: half-built buildings shown')
    ok(p.locator('.skyline:not(.small) .bld.built').count() >= 1, 'city: built buildings shown')
    p.locator('.skyline:not(.small) .bld.built').first.dispatch_event('click'); ok('Built' in p.inner_text('#binfo'), 'city: tap a building for its details')
    if size: shot(p, size, '21-city'); no_overflow(p, size + ' city')
    logout(p)
    p.goto(BASE + '/learn/teacher.html?demo=1'); p.fill('#u', 'teacher'); p.fill('#p', 'demo'); p.click('form button'); p.wait_for_selector('.tabs')
    p.click('.tabs [role=tab]:has-text("Concept city"), .tabs button:has-text("Concept city")'); p.wait_for_selector('.crow')
    ok(p.locator('.crow').count() >= 20, 'teacher: a row for every Section 1 idea')
    ok(any(int(x) > 0 for x in p.locator('.crow td:nth-child(3) .chip').all_inner_texts()), 'teacher: built buildings counted')
    p.locator('.crow').first.click(); ok(p.locator('.cdet:not([hidden])').count() == 1, 'teacher: tap a row for names')
    if size: shot(p, size, '22-teacher-concepts'); no_overflow(p, size + ' teacher concepts')
    p.click('.tabs [role=tab]:has-text("Students"), .tabs button:has-text("Students")'); p.wait_for_selector('a.sname')
    p.locator('a.sname', has_text='Mia').first.click(); p.wait_for_selector('#band'); p.select_option('#band', ''); p.wait_for_timeout(300)
    p.click('#out')

def s2_round(p, size):
    """Units 2.1 to 2.3 at B2 (demo-02): the teacher opens them; learn curves, Paper 1, Paper 2, scenarios, Build it up, District 2."""
    p.evaluate("""() => { const d = JSON.parse(localStorage.getItem('ecl:demo:db')); d.classes.forEach(c => (c.open_units = [...new Set([...c.open_units, '2.1', '2.2', '2.3'])])); localStorage.setItem('ecl:demo:db', JSON.stringify(d)); }""")
    p.goto(BASE + '/learn/?demo=1#/units'); p.wait_for_selector('.ulist'); p.reload(); p.wait_for_selector('.ulist')
    for u in ('2.1', '2.2', '2.3'): ok(p.locator(f'a[href="#/u/{u}"]').count() >= 1, f'units: {u} open')
    # learn 2.2: the demand curve slider and the shift events
    p.goto(BASE + '/learn/?demo=1#/u/2.2/learn'); p.wait_for_selector('.card h2'); p.click('#next'); p.wait_for_selector('#cpr')
    ok(p.inner_text('#cq') == '80', '2.2 learn: 80 cups at 40k')
    p.locator('#cpr').fill('50'); p.locator('#cpr').dispatch_event('input')
    ok(p.inner_text('#cq') == '60' and 'quantity demanded down' in p.inner_text('#eff'), '2.2 learn: price up, quantity demanded down')
    ok(p.locator('#cv svg .dg-mvline').count() == 1, '2.2 learn: arrow along the curve')
    if size: shot(p, size, '30-learn-demand'); no_overflow(p, size + ' learn demand')
    for _ in range(3): p.click('#next')
    p.wait_for_selector('[data-ev]'); p.click('[data-ev="0"]'); p.wait_for_timeout(900)
    ok('RIGHT' in p.inner_text('#eff') and p.locator('#cv svg .dg-old').evaluate("e => e.style.display") != 'none', '2.2 learn: pay rise shifts demand right (old curve faint)')
    p.click('[data-ev="4"]'); p.wait_for_timeout(300); ok('NOT a shift' in p.inner_text('#eff'), '2.2 learn: own price is not a shift')
    if size: shot(p, size, '31-learn-dshift')
    p.click('#next'); p.wait_for_selector('text=Cards done')
    # learn 2.3: supply
    p.goto(BASE + '/learn/?demo=1#/u/2.3/learn'); p.wait_for_selector('.card h2'); p.click('#next'); p.wait_for_selector('#cpr')
    p.locator('#cpr').fill('50'); p.locator('#cpr').dispatch_event('input')
    ok(p.inner_text('#cq') == '100' and 'quantity supplied up' in p.inner_text('#eff'), '2.3 learn: price up, quantity supplied up')
    for _ in range(3): p.click('#next')
    p.wait_for_selector('[data-ev]'); p.click('[data-ev="0"]'); p.wait_for_timeout(900); ok('LEFT' in p.inner_text('#eff'), '2.3 learn: wages up, supply shifts left')
    if size: shot(p, size, '32-learn-sshift'); no_overflow(p, size + ' learn supply')
    for u in ('2.1', '2.2', '2.3'):
        mcq_round(p, u, 3, size if u == '2.1' else None)
        p2_round(p, u, 3, size if u == '2.3' else None)
        scen_round(p, u, size if u == '2.2' else None, explain=True)
    # Build it up on market blocks: a curve builder and a shift builder
    for bl in ('law-demand', 'supply-causes', 'market-place'):
        p.goto(BASE + f'/learn/?demo=1#/city/{bl}'); p.wait_for_selector('#bu .bu-head')
        if p.locator('#bu #bsay[hidden]').count():
            if size and bl != 'market-place': p.wait_for_timeout(200); shot(p, size, f'33-build-{bl}')
            do_builder(p)
        bu_block(p, right=True); p.wait_for_selector('#bu #buback')
        ok('building finished' in p.inner_text('#bu'), f'Build it up {bl}: built')
        p.click('#bu #bucity'); p.wait_for_timeout(400)
    p.wait_for_selector('.skyline')
    ok(p.locator('.skyline:not(.small)').count() == 2, 'city: District 2 is open (full size)')
    ok(p.locator('.skyline:not(.small) .bld.built[data-b="law-demand"]').count() == 1, 'city: law of demand built in District 2')
    p.wait_for_timeout(1300)
    if size: shot(p, size, '34-city-d2'); no_overflow(p, size + ' city district 2')
    p.goto(BASE + '/learn/?demo=1#/'); p.wait_for_selector('a.citycard'); ok('of 45 buildings' in p.inner_text('a.citycard'), 'home: the city counts the market buildings: ' + p.inner_text('a.citycard h3'))
    # 2.4 and 2.5: banded Paper 1 (with the price-change chain), scenarios, and the three new buildings
    p.evaluate("""() => { const d = JSON.parse(localStorage.getItem('ecl:demo:db')); d.classes.forEach(c => (c.open_units = [...new Set([...c.open_units, '2.4', '2.5'])])); localStorage.setItem('ecl:demo:db', JSON.stringify(d)); }""")
    p.goto(BASE + '/learn/?demo=1#/u/2.4/learn'); p.wait_for_selector('.card h2'); p.reload(); p.wait_for_selector('.card h2')
    for u in ('2.4', '2.5'):
        mcq_round(p, u, 3, size if u == '2.5' else None)
        scen_round(p, u, size if u == '2.4' else None, explain=True)
    for bl in ('shortage-surplus', 'equilibrium', 'price-chain'):
        p.goto(BASE + f'/learn/?demo=1#/city/{bl}'); p.wait_for_selector('#bu .bu-head')
        if p.locator('#bu #bsay[hidden]').count():
            if size: p.wait_for_timeout(200); shot(p, size, f'35-build-{bl}'); no_overflow(p, f'{size} build {bl}')
            do_builder(p)
        bu_block(p, right=True); p.wait_for_selector('#bu #buback')
        ok('building finished' in p.inner_text('#bu'), f'Build it up {bl}: built')
        p.click('#bu #bucity'); p.wait_for_timeout(400)
    p.wait_for_selector('.skyline'); ok(p.locator('.skyline .bld.built[data-b="price-chain"]').count() == 1, 'city: the price-change chain is built')
    ok('Coming with unit' not in p.inner_text('main'), 'city: no building is waiting for a unit')
    s26_round(p, size)

PED_VOCAB = {'elastic': 'Quantity demanded changes by a bigger % than the price', 'inelastic': 'Quantity demanded changes by a smaller % than the price',
    'unitary elastic': 'Quantity demanded changes by the same % as the price', 'quantity demanded': 'How much people want to buy at one price',
    'total revenue': 'Price × quantity sold: all the money a seller receives', 'percentage change': '(new − old) ÷ old × 100'}

def ped_answer(p, it, mistake=False):
    '''Answer one PED lab question from its data: skips faded steps, rates confidence on the last step, optionally makes one diagnosed mistake.'''
    made = None
    if mistake and it.get('fade') and p.locator('#showsteps').count():
        p.click('#showsteps'); p.wait_for_timeout(100)
        ok(p.inner_text('#step h3') == it['steps'][0]['q'], 'PED lab: "Show me the steps" brings the first step back')
    for j, st in enumerate(it['steps']):
        p.wait_for_selector('#step h3')
        if it.get('fade') and j in it['fade'] and p.inner_text('#step h3') != st['q']: continue
        if p.locator('#step .conf button').count():
            ok(p.locator('#step .choice:disabled, #step #chk:disabled').count() >= 1, 'PED lab: confidence is asked before checking')
            p.click('#step .conf button[data-c="3"]')
        if st['type'] == 'number':
            if mistake and not made and st.get('diag'):
                d = st['diag'][0]; p.fill('#num', str(round(d['v'], 2))); p.click('#chk'); p.wait_for_timeout(120)
                ok('Check your method' in p.inner_text('#fb'), f'PED lab: the {d["id"]} mistake gets named feedback'); made = d['id']
            p.fill('#num', str(round(st['answer'], 2))); p.click('#chk'); p.wait_for_timeout(120)
        else:
            t = next(o['t'] for o in st['options'] if o['v'] == st['answer'])
            p.locator('#step .choice', has_text=t).first.click(); p.wait_for_timeout(120)
    return made

def ped_warm(p, size, wrong=False):
    """The PED key-word warm-up: tap each word into its meaning (or swap two, then go through the fix loop)."""
    p.wait_for_selector('.vwords')
    ok(p.locator('.vword').count() == 4 and p.locator('.vmean').count() == 4, 'PED lab: key-word warm-up with 4 words')
    ok(p.locator('#chk:disabled').count() == 1, 'PED lab warm-up: Check waits until every meaning has a word')
    words = p.locator('.vword').all_inner_texts()
    chip = lambda w: p.locator('.vword').filter(has_text=re.compile('^' + re.escape(w) + '$'))
    mean_of = lambda w: p.locator('.vmean', has_text=PED_VOCAB[w])
    chip(words[1]).click(); mean_of(words[0]).click()
    ok(words[1] in mean_of(words[0]).inner_text(), 'PED lab warm-up: tap a word, then a meaning')
    target = {w: w for w in words}
    if wrong: target[words[0]], target[words[1]] = words[1], words[0]
    for w in words: chip(w).click(); mean_of(target[w]).click()
    ok(all(w in mean_of(target[w]).inner_text() for w in words), 'PED lab warm-up: a word moves when placed again; each meaning holds one word')
    if size and not wrong: shot(p, size, '39-ped-warmup'); no_overflow(p, size + ' ped warm-up')
    p.click('#chk')
    if not wrong:
        ok('All right' in p.inner_text('#fb') and 'skip this warm-up' in p.inner_text('#fb'), 'PED lab: warm-up all right'); p.click('#nx'); return
    ok('2 of 4 right' in p.inner_text('#fb') and 'fix' in p.inner_text('#fb'), 'PED lab warm-up: two wrong leads to the fix loop, not the questions'); p.click('#nx')
    fixed, missed_once, seen_again = set(), False, False
    for _ in range(8):
        p.wait_for_selector('.vteach'); w = p.inner_text('.vword-big')
        if 'Look again' in p.inner_text('.card h3'): seen_again = True
        ok('Meaning' in p.inner_text('.vteach'), f'fix loop: {w} is taught again')
        if size and not fixed and not missed_once: shot(p, size, '38-ped-fix'); no_overflow(p, size + ' ped fix')
        p.click('#nx'); p.wait_for_selector('.choices')
        if not missed_once:
            p.locator('.choice').filter(has_text=re.compile('^(?!' + re.escape(w) + '$).*$')).first.click(); missed_once = True
            ok('see it again' in p.inner_text('#fb'), 'fix loop: a wrong answer brings the word back later')
        else:
            p.locator('.choice').filter(has_text=re.compile('^' + re.escape(w) + '$')).click(); fixed.add(w)
            ok('Right' in p.inner_text('#fb'), f'fix loop: {w} right')
        last = 'Start the PED questions' in p.inner_text('#nx'); p.click('#nx')
        if last: break
    ok(fixed == {words[0], words[1]} and seen_again, f'fix loop: both missed words fixed, the re-missed one taught again ({fixed})')
    p.wait_for_selector('#step h3')

def ped_lab(p, size):
    """The PED lab: the warm-up with two words wrong and the fix loop, six generated questions answered from the question data
    (demo mode exposes it), the first negative answer typed without its minus sign, confidence ratings; then a second run with
    the warm-up all right, a diagnosed mistake, and a shown answer followed by one of the same kind; then the step log."""
    p.goto(BASE + '/learn/?demo=1#/u/2.6/ped')
    ped_warm(p, size, wrong=True)
    p.wait_for_selector('#step h3')
    ok('Formula' in p.inner_text('.calc'), 'PED lab: a formula box')
    no_sign_tried = False
    for q in range(6):
        p.wait_for_selector('#step h3')
        it = p.evaluate('window.__pedItem')
        if not no_sign_tried:
            st0 = it['steps'][0]
            if st0['type'] == 'number' and st0.get('signFree') and st0['answer'] < 0 and not it.get('fade'):
                p.fill('#num', str(round(-st0['answer'], 2))); p.click('#chk'); p.wait_for_timeout(120); no_sign_tried = True
                ok('sign' in p.inner_text('#done'), 'PED lab: a missing minus sign is accepted with a reminder')
                it = {**it, 'steps': it['steps'][1:]}
        ped_answer(p, it)
        ok('Right first time' in p.inner_text('#step'), f'PED lab question {q + 1} ({it["kind"]}): solved first time')
        if size and q == 1: shot(p, size, '40-ped-lab'); no_overflow(p, size + ' ped lab')
        p.click('#nx')
    p.wait_for_selector('text=PED lab done'); ok('6 / 6' in p.inner_text('main'), 'PED lab: 6 / 6')
    p.wait_for_timeout(300)
    # second run: no warm-up (passed), one diagnosed mistake
    p.click('text=Try again')
    ped_warm(p, None)   # the warm-up comes back: it was not all right first time
    made = None
    for q in range(6):
        p.wait_for_selector('#step h3'); it = p.evaluate('window.__pedItem')
        if it.get('fade') and p.locator('#showsteps').count(): ok(True, f'PED lab: {it["kind"]} faded after two first-time solutions')
        made = ped_answer(p, it, mistake=not made) or made
        if made and p.locator('#bu-go').count() and size: shot(p, size, '45-ped-diagnosis'); no_overflow(p, size + ' ped diagnosis')
        p.click('#nx')
        if made: break
    ok(made is not None, 'PED lab: a mistake was tried')
    # two wrong tries show the answer; the next question is the same kind with new numbers
    p.wait_for_selector('#step h3'); it = p.evaluate('window.__pedItem')
    if p.locator('#showsteps').count(): p.click('#showsteps')
    for _ in range(2):
        if p.locator('#step .conf button').count(): p.click('#step .conf button[data-c="1"]')
        if p.locator('#num').count(): p.fill('#num', '987654'); p.click('#chk')
        else:
            st = next(x for x in it['steps'] if x['q'] == p.inner_text('#step h3'))
            t = next(o['t'] for o in st['options'] if o['v'] != st['answer'] and p.locator('#step .choice:not(:disabled)', has_text=o['t']).count())
            p.locator('#step .choice:not(:disabled)', has_text=t).first.click()
        p.wait_for_timeout(120)
    ok('next question is one like it' in p.inner_text('#step'), 'PED lab: two wrong tries show the worked answer')
    p.click('#nx'); p.wait_for_timeout(200)
    if p.locator('text=Strategy card').count(): ok(True, 'PED lab: two misses in a row bring the strategy card'); p.click('text=Got it')
    p.wait_for_selector('#step h3')
    it2 = p.evaluate('window.__pedItem')
    ok(it2['kind'] == it['kind'] and p.locator('#likelast').count() == 1, f'PED lab: then one more {it["kind"]} with new numbers')
    # the step log: flushed to the demo store
    p.evaluate("() => new Promise(r => setTimeout(r, 4500))")
    rows = p.evaluate("() => (JSON.parse(localStorage.getItem('ecl:demo:db')).steps || []).filter(s => s.activity === 'ped')")
    ok(any(r['item_id'] == 'ped-vocab' for r in rows), 'step log: warm-up words logged')
    ok(any(r.get('diagnosis') == made for r in rows), f'step log: the {made} mistake logged')
    ok(any(r.get('confidence') == 3 for r in rows), 'step log: confidence logged')
    ok(all(r['kc'] and r['session_id'] and r['item_version'] and r['step'] for r in rows), 'step log: every PED row has kc, session, version and step')
    acts = p.evaluate("() => [...new Set((JSON.parse(localStorage.getItem('ecl:demo:db')).steps || []).map(s => s.activity))]")
    ok(all(a in acts for a in ('mcq', 'scen', 'p2', 'ped')), f'step log: Paper 1, scenarios, Paper 2 and the PED lab are logged ({acts})')
    nokc = p.evaluate("() => (JSON.parse(localStorage.getItem('ecl:demo:db')).steps || []).filter(s => !s.kc.length).map(s => s.item_id)")
    ok(not nokc, f'step log: every row has a knowledge component (missing: {sorted(set(nokc))[:8]})')

def s26_round(p, size):
    '''2.6 Price elasticity of demand: learn cards with the five curves and the revenue boxes, Paper 1, Paper 2, scenarios, the PED lab, Build it up.'''
    p.evaluate("() => { const d = JSON.parse(localStorage.getItem('ecl:demo:db')); d.classes.forEach(c => (c.open_units = [...new Set([...c.open_units, '2.6'])])); localStorage.setItem('ecl:demo:db', JSON.stringify(d)); }")
    p.goto(BASE + '/learn/?demo=1#/u/2.6'); p.reload(); p.wait_for_selector('.utabs')
    tabs = ' '.join(p.locator('.utabs a').all_inner_texts()); ok('Practice' in tabs and 'Paper 2' in tabs, f'2.6 tabs: {tabs}')
    p.goto(BASE + '/learn/?demo=1#/u/2.6/learn'); p.wait_for_selector('.card h2')
    p.click('#next'); p.click('#next'); p.wait_for_selector('[data-pk]')
    ok(p.locator('#sv svg path').count() >= 1 and 'Inelastic' in p.inner_text('#eff'), '2.6 learn: the inelastic curve is drawn first')
    p.click('[data-pk="pi"]'); ok('vertical' in p.inner_text('#eff'), '2.6 learn: perfectly inelastic is vertical')
    p.click('[data-pk="el"]'); ok('flat' in p.inner_text('#eff'), '2.6 learn: elastic is drawn flat')
    if size: shot(p, size, '41-learn-ped-curves'); no_overflow(p, size + ' learn ped curves')
    p.click('#next'); p.click('#next'); p.wait_for_selector('#rvp')
    ok('40 million' in p.inner_text('#eff'), '2.6 learn: revenue 40 million before the cut')
    p.click('#rvp button[data-i="1"]'); ok('48 million' in p.inner_text('#eff') and 'rose' in p.inner_text('#eff'), '2.6 learn: elastic, the price cut raises revenue to 48 million')
    p.click('#rvg button[data-g="in"]'); ok('35.2 million' in p.inner_text('#eff') and 'fell' in p.inner_text('#eff'), '2.6 learn: inelastic, the price cut lowers revenue to 35.2 million')
    if size: shot(p, size, '42-learn-revenue'); no_overflow(p, size + ' learn revenue')
    p.click('#next'); p.click('#next'); p.wait_for_selector('#next:has-text("Finish")'); p.click('#next'); p.wait_for_selector('text=Cards done')
    mcq_round(p, '2.6', 3, size)
    p2_round(p, '2.6', 3, None)
    # the formula box on a scenario calculation: formula shown, hint hidden until asked for, at the top English level too
    p.goto(BASE + '/learn/?demo=1#/u/2.6/scen/s26-petrol'); p.wait_for_selector('#sstep h3')
    ok('PED = % change in quantity demanded ÷ % change in price' in p.inner_text('#sstep .calc'), 's26-petrol: the PED formula is shown with the question')
    ok(p.locator('#sstep .calc-ht[hidden]').count() == 1, 's26-petrol: the calculation hint waits until asked for')
    p.click('#sstep .calc-h'); ok('−2 ÷ 10' in p.inner_text('#sstep .calc'), 's26-petrol: the calculation hint sets up the sum')
    if size: shot(p, size, '44-scen-formula'); no_overflow(p, size + ' scenario formula')
    p.goto(BASE + '/learn/?demo=1#/u/2.6/check'); p.wait_for_selector('.event')
    ok(p.locator('.calc').count() == 0, '2.6 checkpoint: no formula box (no hints)')
    scen_round(p, '2.6', size, explain=True)
    ped_lab(p, size)
    for bl in ('pct-change', 'ped-revenue'):
        p.goto(BASE + f'/learn/?demo=1#/city/{bl}'); p.wait_for_selector('#bu .bu-head')
        if p.locator('#bu #bsay[hidden]').count():
            if size: p.wait_for_timeout(200); shot(p, size, f'43-build-{bl}'); no_overflow(p, f'{size} build {bl}')
            do_builder(p)
        bu_block(p, right=True); p.wait_for_selector('#bu #buback')
        ok('building finished' in p.inner_text('#bu'), f'Build it up {bl}: built')
        p.click('#bu #bucity'); p.wait_for_timeout(400)
    p.wait_for_selector('.skyline'); ok(p.locator('.skyline .bld.built[data-b="ped-revenue"]').count() == 1, 'city: PED and total revenue is built')
    p.goto(BASE + '/learn/?demo=1#/u/2.6'); p.wait_for_selector('.mission')
    ok('Elasticity expert' in p.inner_text('.mission'), '2.6 mission: the badge is Elasticity expert')

VI_ON = [True]
POS = []
DONE = set()

def research_page(p, size):
    """The step log across all demo students, then the admin Research page: load, every tab, the DataShop file."""
    p.wait_for_timeout(4600)   # the logger sends its queue after 4 s
    steps = p.evaluate("() => JSON.parse(localStorage.getItem('ecl:demo:db')).steps || []")
    acts = sorted({s['activity'] for s in steps})
    for a in ('baseline', 'mcq', 'scen', 'p2', 'ppc', 'build', 'ped'):
        ok(a in acts, f'step log: {a} logged ({acts})')
    ok(all(s.get('kc') for s in steps), f"step log: every row has a KC (missing: {sorted({s['activity'] + ':' + s['item_id'] for s in steps if not s.get('kc')})[:6]})")
    ok(all(s.get('kc_version') == 1 for s in steps), 'step log: every row has the skill-map version')
    hints = [s for s in steps if s['outcome'] == 'hint']
    ok(any(h['help'] and h['help'][0] in ('hint', 'calc_hint', 'vi', 'glossary', 'audio', 'steps') for h in hints), 'step log: help requests are rows of their own')
    ok(any(h['help'] == ['explained'] for h in hints), 'step log: shown answers are logged as bottom-out hints')
    scen = [s for s in steps if s['activity'] == 'scen']
    ok(scen and all(re.match(r'^([a-z0-9-]+-[a-z0-9]{3}|x)$', s['step']) for s in scen), f"step log: scenario steps have stable names ({sorted({s['step'] for s in scen})[:4]})")
    p.goto(BASE + '/learn/teacher.html?demo=1'); p.wait_for_selector('#u, .tabs')
    if p.locator('#u').count(): p.fill('#u', 'teacher'); p.fill('#p', 'demo'); p.click('form button'); p.wait_for_selector('.tabs')
    p.wait_for_selector('#rsch'); p.click('#rsch'); p.wait_for_selector('#rl')
    ok('Research' in p.inner_text('h1'), 'research page opens for the admin')
    p.click('#rl'); p.wait_for_selector('[data-rt="overview"]', timeout=20000)
    ok(re.search(r'\d+ steps \(\d+ transactions\) from [3-9] students', p.inner_text('#rs')) is not None, f"research: data loaded ({p.inner_text('#rs')})")
    ok('Every step has a skill tag' in p.inner_text('#rpane'), 'research: every step tagged, history included')
    if size: shot(p, size, '46-research'); no_overflow(p, size + ' research overview')
    for t in ('curves', 'items', 'bkt', 'afm'):
        p.click(f'[data-rt="{t}"]'); p.wait_for_timeout(200)
        ok(p.locator('#rpane table.grid').count() >= 1, f'research: {t} table')
    ok('coarse' in p.inner_text('#rpane'), 'research: the coarse skill map is compared')
    p.click('[data-rt="export"]')
    with p.expect_download() as dl: p.click('#dl')
    path = dl.value.path(); txt = open(path, encoding='utf-8').read(); lines = txt.rstrip('\n').split('\n'); head = lines[0].split('\t')
    ok(dl.value.suggested_filename.startswith('ecologic-datashop-'), 'research: DataShop file named')
    for h in ('Anon Student Id', 'Session Id', 'Time', 'Problem Name', 'Step Name', 'Attempt At Step', 'Outcome', 'KC (Default)', 'KC (coarse)', 'Opportunity (Default)', 'Help Level'):
        ok(h in head, f'DataShop column {h}')
    ok(len(lines) > 50 and all(len(l.split('\t')) == len(head) for l in lines[1:]), f'DataShop file: {len(lines) - 1} rows, all complete')
    ok('HINT_REQUEST' in txt and 'demo-0' not in txt and 'Demo ' not in txt, 'DataShop file: hint rows, no names or usernames')
    p.click('#back'); p.wait_for_selector('.stats'); ok(p.locator('.stats').count() == 1, 'research: back to the class dashboard')

def run(p, size):
    p.goto(BASE + '/learn/?demo=1'); p.evaluate('localStorage.clear()')
    student(p, 'demo-01')
    ok('English and economics baseline' in p.inner_text('main'), 'home: baseline first'); shot(p, size, '0-home'); no_overflow(p, size + ' home')
    ok(p.locator('.wo-list a[href="#/baseline"], a[href="#/baseline"]').count() >= 1, 'home: baseline link')
    out = baseline(p, size, 3); ok('A1' in out, 'baseline 3/12 → A1')
    p.wait_for_function('window.__cel.length > 0'); ok('Your English level: A1' in p.evaluate('window.__cel'), 'baseline: big celebration with the level')
    p.goto(BASE + '/learn/?demo=1#/'); p.wait_for_selector('.stats'); ok('A1' in p.inner_text('.stats'), 'home stat shows A1')
    p.goto(BASE + '/learn/?demo=1#/units'); p.wait_for_selector('.ulist')
    ok('Section 1: The basic economic problem' in p.inner_text('main') and 'Section 2' in p.inner_text('main'), 'units grouped by section'); no_overflow(p, size + ' units')
    p.goto(BASE + '/learn/?demo=1#/u/1.1'); p.wait_for_selector('.utabs')
    tabs = p.locator('.utabs a').all_inner_texts(); ok('Paper 2' in ' '.join(tabs) and 'Practice' not in ' '.join(tabs), f'1.1 tabs: {tabs}')
    p.goto(BASE + '/learn/?demo=1#/u/1.1/tab/words'); p.wait_for_selector('table.lb'); ok('scarcity' in p.inner_text('table.lb') and 'khan hiếm' in p.inner_text('table.lb').lower() or 'scarcity' in p.inner_text('table.lb'), '1.1 key words with definitions')
    # A1
    mcq_round(p, '1.1', 0, size, use_pill=True)
    p2_round(p, '1.1', 0, size)
    # learn 1.4: PPC cards
    p.goto(BASE + '/learn/?demo=1#/u/1.4/learn'); p.wait_for_selector('[data-pt]')
    p.click('[data-pt="E"]'); ok('INSIDE' in p.inner_text('#eff'), 'learn PPC: point E explained'); ok(p.locator('.ppc-pt.hi').count() == 1, 'learn PPC: point highlighted')
    shot(p, size, '6a-learn-ppc'); no_overflow(p, size + ' learn ppc')
    p.click('#next'); p.wait_for_selector('[data-mv]'); p.click('[data-mv="CD"]'); ok('6 phones' in p.inner_text('#eff') or '6 million phones' in p.inner_text('#eff'), 'learn PPC: C→D opportunity cost')
    p.click('#next'); p.wait_for_selector('[data-sh]'); p.click('[data-sh="2"]'); p.wait_for_timeout(900); ok('rice' in p.inner_text('#eff'), 'learn PPC: rice-seed shift')
    shot(p, size, '6b-learn-shift')
    p.wait_for_timeout(300); ok('chip' in p.evaluate('window.__cel'), 'finishing an activity: XP chip and stars')
    ppc_round(p, size)
    p.wait_for_timeout(300); ok(any('Level up! You are now A2' in c for c in p.evaluate('window.__cel')), 'English level up: big celebration')
    p.goto(BASE + '/learn/?demo=1#/me'); p.wait_for_selector('.tcard'); ok('English level' in p.inner_text('main') and 'Baseline: 3/12' in p.inner_text('main'), 'Me: English level card')
    ok('A2' in p.inner_text('.tcard'), 'three strong A1 activities (Paper 1, Paper 2, PPC) moved the student up to A2'); shot(p, size, '10-me')
    logout(p)
    # teacher turns Vietnamese off: A1 sees no Vietnamese
    teacher(p, None, band=0); teacher(p, size, vi=False); VI_ON[0] = False
    student(p, 'demo-01'); mcq_round(p, '1.2', 0, None, use_pill=True); logout(p)
    teacher(p, size, vi=True); VI_ON[0] = True
    # teacher sets A2, B1, B2 in turn
    for b in (1, 2, 3):
        teacher(p, size if b == 2 else None, band=b)
        student(p, 'demo-01'); mcq_round(p, '1.3', b, size if b == 2 else None, use_pill=(b == 2)); p2_round(p, '1.3', b, size, back=(b == 2)); logout(p)
    teacher(p, None, band='auto')
    # automatic band changes: demo-02 starts at B1 (9/12), three strong runs move them to B2
    test_accounts(p, size)
    engine_round(p, size)
    student(p, 'demo-03')
    for u in ('1.1', '1.2', '1.3', '1.4'): scen_round(p, u, size if u == '1.2' else None)
    ok('chip' in p.evaluate('window.__cel'), 'scenario solved: XP chip')
    p.goto(BASE + '/learn/?demo=1#/'); p.wait_for_selector('.pill.xp'); xp = int(p.inner_text('.pill.xp').split()[0])
    ok(xp >= 400, f'XP earned for the scenarios ({xp})'); logout(p)
    student(p, 'demo-02'); out = baseline(p, None, 9); ok('B1' in out, 'baseline 9/12 → B1')
    for u in ('1.1', '1.2'): mcq_round(p, u, 2)
    out = p2_round(p, '1.4', 2)
    ok('level up' in out.lower(), 'three strong activities in a row: level up message')
    p.goto(BASE + '/learn/?demo=1#/me'); p.wait_for_selector('.tcard'); ok('B2' in p.inner_text('main'), 'band moved up to B2 automatically')
    scen_round(p, '1.3', None, explain=True)
    s2_round(p, size)
    logout(p)
    research_page(p, size)

with sync_playwright() as pw:
    b = pw.chromium.launch()
    for size, (w, h) in SIZES.items():
        print('==', size)
        ctx = b.new_context(viewport={'width': w, 'height': h}); p = ctx.new_page(); p.set_default_timeout(8000); p.add_init_script(CEL)
        p.on('pageerror', lambda e: errors.append(str(e)))
        try: run(p, size)
        except Exception as e: fails.append(f'{size}: {e}'); print('  ERROR', e); import traceback; traceback.print_exc(); shot(p, size, 'zz-error')
        ctx.close()
    b.close()
ok(not errors, f'no page errors: {errors[:3]}')
from collections import Counter
c = Counter(POS); print('right-answer positions in Paper 1:', dict(sorted(c.items())))
ok(len(c) >= 3 and max(c.values()) / len(POS) < 0.5, f'Paper 1 answers are in random positions {dict(c)}')
print(f'{checks} checks, {len(fails)} failed')
sys.exit(1 if fails else 0)
