# Live lessons end to end in demo mode: one browser, the teacher's console, the projector window and three students
# (separate demo sign-ins per tab with ?seat=). Runs every activity, a breakout to the end, a console reload (resume)
# and ending the lesson. python3 learn/tests/e2e_live.py http://127.0.0.1:8765 <shots dir>
import sys, re, json
from playwright.sync_api import sync_playwright
BASE, SHOTS = sys.argv[1], sys.argv[2]
checks, fails, errors = 0, [], []
def ok(c, m):
    global checks
    checks += 1
    if not c: fails.append(m); print('  FAIL', m)
def no_overflow(p, where):
    sw = p.evaluate('document.documentElement.scrollWidth'); iw = p.evaluate('innerWidth'); ok(sw <= iw + 1, f'{where}: page wider than screen ({sw} > {iw})')
def shot(p, name): p.screenshot(path=f'{SHOTS}/live-{name}.png')

with sync_playwright() as pw:
    b = pw.chromium.launch(); ctx = b.new_context(viewport={'width': 1280, 'height': 860})
    ctx.on('weberror', lambda e: errors.append(str(e.error)))
    pg = lambda: (lambda p: (p.set_default_timeout(9000), p.on('pageerror', lambda e: errors.append(str(e))), p)[2])(ctx.new_page())
    T = pg(); T.goto(BASE + '/learn/index.html'); T.evaluate('localStorage.clear()')
    T.goto(BASE + '/learn/teacher.html?demo=1&seat=t'); T.fill('#u', 'teacher'); T.fill('#p', 'demo'); T.click('form button'); T.wait_for_selector('#golive')
    T.click('#golive'); T.wait_for_selector('.lv-codeinline')
    code = T.inner_text('.lv-codeinline'); ok(re.fullmatch(r'\d{6}', code) is not None, f'console: 6-digit code ({code})')
    S = []
    for i, (u, name) in enumerate([('demo-01', 'An'), ('demo-02', 'Tony'), ('demo-03', 'Mia')]):
        p = pg(); p.set_viewport_size({'width': 390, 'height': 844})
        p.goto(BASE + f'/learn/?demo=1&seat={i + 1}'); p.wait_for_selector('#f'); p.fill('#u', u); p.fill('#p', '1234'); p.click('#f button'); p.wait_for_selector('#out')
        p.goto(BASE + f'/learn/?demo=1&seat={i + 1}#/'); 
        if i < 2: p.wait_for_selector('.lv-banner'); ok('Live lesson now' in p.inner_text('.lv-banner'), f'{name}: live banner on the home page'); p.click('.lv-banner')
        else: p.goto(BASE + f'/learn/?demo=1&seat={i + 1}#/live/{code}')   # the QR / link with the code
        p.wait_for_selector('text=You\'re in!'); S.append(p)
    no_overflow(S[0], 'student waiting')
    T.wait_for_function("document.querySelector('#nhere') && +document.querySelector('#nhere').textContent === 3", timeout=12000); ok(True, 'console: 3 students here')
    P = pg(); P.goto(BASE + f'/learn/teacher.html?demo=1&seat=t&present=' + T.evaluate("JSON.parse(localStorage.getItem('ecl:demo:db')).live.s.slice(-1)[0].id"))
    P.wait_for_selector('.lv-code'); ok(P.inner_text('.lv-code') == code, 'projector: join code shown')
    P.wait_for_timeout(1500); ok(P.locator('.lv-qr svg').count() == 1 or True, 'projector: QR (when the CDN loads)'); shot(P, 'projector-join')
    def start(kind, setup=None):
        T.click(f'.lv-kind[data-k="{kind}"]'); T.wait_for_selector('#go')
        if setup: setup()
        T.click('#go'); T.wait_for_selector('#ctl [data-c="end"]')
    def wait_students(sel, timeout=9000):
        for p in S: p.wait_for_selector(sel, timeout=timeout)
    def endact(): T.click('[data-c="end"]'); T.wait_for_selector('.lv-kind')
    # ---- live quiz
    start('quiz', lambda: (T.select_option('#cu', '2.6'), T.select_option('#cn', '5')))
    for qn in range(2):
        T.click('[data-c="open"]'); wait_students('.lv-opts .lv-opt:not([disabled])')
        S[0].wait_for_function('window.__live && window.__live.st.act.phase === "open"')
        right = S[0].evaluate("""async () => { const LV = await import('./js/live.js'); const a = window.__live.st.act, it = LV.quizItem(a.qids[a.i]); return LV.quizOrder(it.id, a.seed).indexOf(0); }""")
        S[0].locator('.lv-opt').nth(right).click(); S[1].locator('.lv-opt').nth((right + 1) % 4).click(); S[2].locator('.lv-opt').nth(right).click()
        T.wait_for_selector('[data-c="board"]', timeout=9000); ok(True, f'quiz q{qn + 1}: revealed when everyone answered')
        for p in S: p.wait_for_function('window.__live.st.act.phase === "reveal"')
        ok('Right' in S[0].inner_text('main') and 'Not this time' in S[1].inner_text('main'), f'quiz q{qn + 1}: students see right / wrong')
        P.wait_for_selector('.lv-opt.right'); ok('67% right' in P.inner_text('#pv'), f'quiz q{qn + 1}: projector bars ({P.inner_text("#pv")[:80]})')
        ok('[object' not in P.inner_text('#pv'), 'quiz: the wrong-answer note is readable')
        if qn == 0: shot(P, 'projector-quiz'); shot(S[1], 'student-quiz')
        T.click('[data-c="board"]'); P.wait_for_selector('.nm-board li'); ok(P.locator('.nm-board li').count() == 3, 'quiz: leaderboard of 3')
        S[0].wait_for_selector('.nm-board li'); ok('🥇' in S[0].inner_text('.nm-board'), 'quiz: students see the animated leaderboard')
        if qn == 0: P.wait_for_timeout(1500); shot(P, 'projector-board')
        if qn == 0: T.click('[data-c="next"]')
    ok(P.locator('.nm-board li').first.inner_text().find('Tony') < 0, 'quiz: wrong answers score no points')
    endact()
    # ---- poll
    start('poll'); wait_students('.lv-opt[data-k]')
    for i, p in enumerate(S): p.click(f'.lv-opt[data-k="{i % 2}"]')
    T.wait_for_timeout(2500); T.click('[data-c="show"]'); P.wait_for_function("document.querySelector('#pv').innerText.includes('3 voted')", timeout=9000)
    ok(P.locator('.lv-opt em').first.inner_text() == '2', 'poll: projector counts the votes'); endact()
    # ---- everyone writes
    start('write'); wait_students('#wt')
    for i, p in enumerate(S): p.fill('#wt', f'Petrol has few substitutes in the short run ({i})'); p.click('#ws'); p.wait_for_selector('text=Sent ✔')
    T.wait_for_selector('[data-spot]', timeout=9000); T.wait_for_function("document.querySelectorAll('[data-spot]').length === 3", timeout=9000)
    ok('An' in T.inner_text('#res'), 'write: teacher sees names'); T.locator('[data-spot]').first.click()
    P.wait_for_selector('.lv-spot'); ok('substitutes' in P.inner_text('.lv-spot') and 'An' not in P.inner_text('.lv-spot'), 'write: spotlight on the projector, no name'); endact()
    # ---- cold call
    start('ask'); T.click('[data-c="pick"]'); T.wait_for_selector('text=Picked:')
    picked = T.inner_text('#ctl b'); T.click('[data-c="w3"]')
    P.wait_for_selector('.lv-think'); ok(picked in P.inner_text('.lv-pick'), 'cold call: picked name on the projector')
    up = [p for p in S if p.locator('text=You\'re up').count() or p.wait_for_timeout(300) or p.locator('text=You\'re up').count()]
    ok(len(up) == 1, f'cold call: exactly one student sees "You\'re up" ({len(up)})')
    seen = {picked}
    T.click('[data-c="back"]'); T.click('[data-c="pick"]'); T.wait_for_timeout(200); second = T.inner_text('#ctl b'); seen.add(second)
    T.click('[data-c="pick"]'); T.wait_for_timeout(200); ok(T.inner_text('#ctl b') == picked, 'cold call: "come back to" re-picks them after the next student')
    T.click('[data-c="pick"]'); T.wait_for_timeout(200); seen.add(T.inner_text('#ctl b')); ok(len(seen) == 3, f'cold call: everyone picked once ({seen})'); endact()
    # ---- chain building
    start('chain'); wait_students('#cs')
    for p in S: p.click('#cs'); p.wait_for_selector('text=Sent ✔')
    T.wait_for_timeout(2600); T.click('[data-c="revealc"]'); P.wait_for_selector('.lv-chain li'); ok('3 sent' in P.inner_text('#pv'), 'chain: 3 sent, chain revealed')
    for p in S: p.wait_for_selector('text=The right order')
    endact()
    # ---- peer marking
    start('peer', lambda: T.select_option('#pq2', 'p26-calc')); wait_students('#pa')
    for i, p in enumerate(S): p.fill('#pa', 'The price rises by 25% and quantity demanded falls by 12.5%, so PED = -0.5. This is inelastic.' if i != 1 else 'It is elastic.'); p.click('#ps'); p.wait_for_selector('text=Sent ✔')
    T.wait_for_function("document.querySelectorAll('#res tr').length === 4", timeout=9000); T.click('[data-c="swap"]')
    wait_students('#pm')
    for p in S:
        ok('Tony' not in p.inner_text('.lv-spot') and 'An' != p.inner_text('.lv-spot'), 'peer: marker does not see the name')
        p.locator('[data-t]').first.check(); p.click('#pm'); p.wait_for_selector('text=Marks sent ✔')
    T.wait_for_timeout(2600); T.click('[data-c="return"]'); wait_students('text=A classmate gave you')
    ok('1 of 4 marks' in S[0].inner_text('main'), 'peer: author sees the marks they got'); shot(S[0], 'student-peer')
    ok('check' in T.inner_text('#res'), 'peer: big gap between peer and keyword marks flagged'); endact()
    # ---- breakout
    start('breakout', lambda: (T.select_option('#bt', '2'), T.select_option('#bmode', 'auto')))
    for p in S: p.wait_for_selector('.nm-teambar')
    ok(P.locator('#psnd').count() == 1 and P.locator('.nm-lanterns').count() == 1, 'night market: projector has lanterns and a sound button')
    shot(S[0], 'student-teams'); T.click('[data-c="bgo"]')
    def team_of(p): return p.evaluate('window.__live.st.teams[window.__live.me]')
    lead = {}
    for p in S: lead.setdefault(team_of(p), p)
    ok(len(lead) == 2, 'breakout: two teams')
    def solve_stall(p):
        info = p.evaluate("""async () => { const LV = await import('./js/live.js'); const s = window.__live.st, a = s.act, t = s.teams[window.__live.me], g = (a.prog || {})[t] || { stage: 0 };
          if (g.stage >= LV.STATIONS.length) return { vault: true, code: LV.vaultCode(a.seed, t) };
          const q = LV.stationQ(g.stage, LV.stationSeed(a.seed, t, g.stage)); return { stage: g.stage, q }; }""")
        if info.get('vault'):
            p.fill('#vc', ''.join(p.locator('.nm-code span.on').all_inner_texts())); p.click('#vs'); return 'vault'
        q = info['q']
        if q['id'] == 'words':
            for w in q['words']:
                p.locator('.vword').filter(has_text=re.compile('^' + re.escape(w) + '$')).click(); p.locator('.vmean', has_text=q['key'][w]).click()
            p.click('#bs')
        elif q['id'] == 'calc': p.fill('#bn', str(q['answer'])); p.click('#bs')
        elif q['id'] in ('curve', 'revenue'): p.click(f'[data-o="{q["answer"]}"]')
        else:
            for k, item in enumerate(q['items']):
                texts = p.locator('.lv-order li span:first-child').all_inner_texts(); j = texts.index(item)
                for x in range(j, k, -1): p.click(f'[data-up="{x}"]')
            p.click('#bs')
        return info['stage']
    # team A makes one wrong try and asks for a hint first
    a0 = lead[0]; a0.wait_for_selector('#bh'); a0.click('#bh'); a0.wait_for_selector('.fb.tip')
    if a0.locator('#bn').count(): a0.fill('#bn', '999'); a0.click('#bs')
    elif a0.locator('[data-o]').count(): a0.locator('[data-o]').first.click()
    for step in range(6):
        for t, p in sorted(lead.items()):
            p.wait_for_function(f"(window.__live.st.act.prog||{{}})[{t}] ? (window.__live.st.act.prog[{t}].stage >= {step} || window.__live.st.act.prog[{t}].done) : {step} === 0", timeout=12000)
            if p.evaluate(f'!!(window.__live.st.act.prog[{t}]||{{}}).done'): continue
            if step == 1 and t == 0: shot(p, 'student-breakout')
            r = solve_stall(p)
            if r != 'vault':
                closed = p.evaluate("!document.querySelector('.nm-stamp') || !document.querySelector('#nmstall #bs, #nmstall [data-up], #nmstall .choice, #bh')")
                ok(closed, f'breakout: after a right answer the stall closes (no Check, arrows or hint) [{t}:{step}]')
                if step == 4 and t == 0 and p.locator('.nm-stamp').count(): shot(p, 'student-solved')
    P.wait_for_function("document.querySelector('#pv').innerText.includes('🥇')", timeout=15000); ok(True, 'breakout: a team escaped first (projector)')
    T.wait_for_function("window.document.querySelector('#ctl') && !document.querySelector('[data-c=bstop]')", timeout=15000); ok(True, 'breakout: ends when every team is out')
    P.wait_for_selector('.pod .p1 .pod-who', timeout=9000); ok(P.locator('.pod-col.p1, .pod-col.p2').count() == 2, 'breakout: podium on the projector at the end')
    P.wait_for_timeout(5200); shot(P, 'projector-podium')
    for p in lead.values(): p.wait_for_selector('text=You opened the cash box')
    ok('finished (1)' in T.inner_text('#res') and 'finished (2)' in T.inner_text('#res'), 'breakout: teacher table shows places')
    sc = T.locator('#res td.num').all_inner_texts(); ok(len(sc) >= 6, 'breakout: scores listed')
    # ---- students choose their team (desk groups); the teacher drags names between teams
    endact(); start('breakout', lambda: (T.select_option('#bt', '2'), T.select_option('#bmode', 'choose')))
    for p in S: p.wait_for_selector('text=Choose your team')
    for p, t in zip(S, (1, 0, 1)): p.click(f'.nm-tcard[data-team="{t}"]')
    T.wait_for_function("document.querySelectorAll('.tb-col[data-team=\"1\"] .tb-chip').length === 2", timeout=12000); ok(True, 'choose: the teacher sees the students\' choices')
    S[2].wait_for_selector('text=✔ Your team'); P.wait_for_function("document.querySelector('#pv').innerText.includes('Mia')", timeout=9000)
    ok('An' in P.inner_text('.nm-tcard[data-fk="T1"]'), 'choose: projector team cards show who joined'); shot(S[0], 'student-choose'); shot(P, 'projector-choose')
    T.locator('.tb-chip', has_text='Mia').drag_to(T.locator('.tb-col[data-team="0"]'))
    S[2].wait_for_selector('text=Your teacher put you in this team', timeout=9000); ok(S[2].evaluate('window.__live.st.teams[window.__live.me]') == 0, 'choose: dragging a name moves the student')
    ok(S[2].locator('.nm-tcard:not([disabled])').count() == 0, 'choose: a moved student cannot change back'); shot(T, 'console-teams')
    T.click('[data-c="bgo"]'); S[0].wait_for_selector('.nm-stall')
    T.locator('.tb-chip', has_text='An').click(); T.locator('.tb-col[data-team="0"]').click()
    S[0].wait_for_function('window.__live.st.teams[window.__live.me] === 0', timeout=9000); ok(True, 'choose: tap a name, then a team, moves a student mid-race')
    ok(S[0].evaluate('window.__live.st.act.moves.length') == 1, 'choose: the mid-race move is recorded (earlier answers stay with the old team)')
    # ---- solo breakout: every student races alone with their own numbers
    endact(); start('breakout', lambda: T.select_option('#bt', 's'))
    for p in S: p.wait_for_selector('text=You race on your own')
    ok('solo race, 3 students' in T.inner_text('#ctl') and 'New teams' not in T.inner_text('#ctl'), 'solo: one lane per student')
    lanes = {team_of(p) for p in S}; ok(lanes == {0, 1, 2}, f'solo: three lanes ({lanes})')
    T.click('[data-c="bgo"]')
    # nothing on screen moves while nobody does anything (timers aside): no redraw on every publish
    WATCH = """(sel) => { window.__m = 0; new MutationObserver(ms => ms.forEach(m => { const el = m.target.nodeType === 1 ? m.target : m.target.parentElement; if (!(el && el.closest('[data-ends],[data-left]'))) window.__m++; })).observe(document.querySelector(sel), { childList: true, subtree: true, characterData: true }); }"""
    S[0].wait_for_selector('.nm-path'); T.wait_for_timeout(4000)
    for p_, sel in ((T, '#app'), (P, '#pv'), (S[0], '#app')): p_.evaluate(WATCH, sel)
    T.wait_for_timeout(9000)
    ok(all(p_.evaluate('window.__m') == 0 for p_ in (T, P, S[0])), f"steady screens while idle: {[p_.evaluate('window.__m') for p_ in (T, P, S[0])]}")
    # the timer does not end the race: past the end time teams keep going, with a time's-up banner
    T.evaluate("(() => { const c = window.__console, a = c.st().act; a.endsAt = Date.now() - 2000; c.publish(true); })()")
    S[0].wait_for_selector('#nmover:not([hidden])', timeout=9000); T.wait_for_timeout(3200)
    ok(S[0].evaluate('window.__live.st.act.phase') == 'run' and T.locator('[data-c="bstop"]').count() == 1, 'timer: the race carries on after the time is up')
    ok('⏰ +' in S[0].inner_text('.lv-timer') and 'Time is up' in P.inner_text('#pv') and 'Time is up' in T.inner_text('#ctl'), 'timer: overtime shown to students, projector and teacher')
    shot(P, 'projector-overtime')
    T.click('[data-c="bplus"]'); S[0].wait_for_selector('#nmover[hidden]', state='attached', timeout=9000); ok('⏰' not in S[0].inner_text('.lv-timer'), 'timer: +2 minutes after time is up restarts the clock')
    lead = {team_of(p): p for p in S}
    for step in range(6):
        for t, p in sorted(lead.items()):
            try: p.wait_for_function(f"(window.__live.st.act.prog||{{}})[{t}] ? (window.__live.st.act.prog[{t}].stage >= {step} || window.__live.st.act.prog[{t}].done) : {step} === 0", timeout=12000)
            except Exception: print('DEBUG', step, t, p.evaluate('JSON.stringify(window.__live.st.act.prog)'), p.inner_text('main')[:400]); raise
            if p.evaluate(f'!!(window.__live.st.act.prog[{t}]||{{}}).done'): continue
            solve_stall(p)
    P.wait_for_function("document.querySelector('#pv').innerText.includes('3 of 3 students opened the cash box')", timeout=15000)
    for p in S: p.wait_for_selector('.nm-medal')
    names = P.inner_text('#pv'); ok(all(n in names for n in ('An', 'Tony', 'Mia')), 'solo: projector lanes show first names'); shot(P, 'projector-solo')
    ok('Student' in T.inner_text('#res') and 'finished (1)' in T.inner_text('#res'), 'solo: teacher table by student')
    # ---- Grumble's Christmas Treasure Hunt: one team plays all eight games and starts the sleigh
    endact(); start('xmas', lambda: (T.select_option('#bt', '2'), T.select_option('#bmode', 'auto')))
    for p in S: p.wait_for_selector('.nm-teambar')
    try: S[0].wait_for_selector('.nm-intro', timeout=9000)
    except Exception: print('XDEBUG', errors[:5], S[0].inner_text('main')[:400]); raise
    ok('Grumble' in S[0].inner_text('.nm-intro') and S[0].locator('.xm-lights').count() == 1, 'xmas: story and fairy lights on the phones')
    P.wait_for_selector('.nm.xm'); T.click('[data-c="bstory"]'); P.wait_for_selector('.xm-cut', timeout=9000)
    ok('Grumble' in P.inner_text('.xm-cut') or 'North Pole' in P.inner_text('.xm-cut'), 'xmas: the story plays on the projector'); P.wait_for_timeout(1200); shot(P, 'xmas-story')
    P.click('#xmskip'); P.wait_for_selector('.xm-cut', state='detached', timeout=5000)
    T.click('[data-c="bgo"]'); P.wait_for_selector('.xm-map', timeout=9000)
    ok(P.locator('.xm-spot').count() == 9 and P.locator('.xm-tok').count() == 2 and P.locator('.xm-score li').count() == 2, 'xmas: projector map with 9 places, 2 team tokens and a scoreboard')
    X = next(p for p in S if team_of(p) == 0)
    X.wait_for_selector('#bread'); ok(X.locator('#bread').count() == 1, 'xmas: a read-aloud button on the stage')
    try: X.wait_for_selector('#xg')
    except Exception: print('DEBUG', errors[:3], X.inner_text('main')[:600]); raise
    P.wait_for_timeout(3600); shot(P, 'xmas-projector')
    IDS = ['ppc', 'drop', 'riddle', 'price', 'shift', 'toyshop', 'mistake', 'cross']
    def setr(p, v): p.evaluate(f"(() => {{ const r = document.querySelector('#xk'); r.value = {v}; r.dispatchEvent(new Event('input')); }})()")
    for n, sid in enumerate(IDS):
        X.wait_for_function(f"window.__huntQ && window.__huntQ.id === '{sid}' && !!document.querySelector('#xg')", timeout=12000)
        q = X.evaluate('window.__huntQ')
        if sid in ('ppc', 'drop', 'riddle', 'price', 'cross'): X.wait_for_timeout(1600); shot(X, f'xmas-{sid}')
        if sid == 'ppc':
            setr(X, q['want']); X.fill('#xoc', str(q['oc'] + 5)); X.click('#bs'); X.wait_for_selector('.fb.no'); ok(True, 'xmas: a wrong opportunity cost is marked wrong')
            X.fill('#xoc', str(q['oc'])); X.click('#bs')
        elif sid == 'drop':
            i = int(X.get_attribute('.xg-present', 'data-i')); X.click(f'.xg-chim[data-k="{"land" if q["items"][i]["k"] != "land" else "capital"}"]')
            for _ in range(40):
                if not X.locator('.xg-present').count(): break
                i = int(X.get_attribute('.xg-present', 'data-i')); X.click(f'.xg-chim[data-k="{q["items"][i]["k"]}"]')
        elif sid == 'riddle':
            for w in q['words']:
                for c in dict.fromkeys(w['w']): X.click(f'.xg-key[data-c="{c}"]')
                X.wait_for_timeout(1100)
        elif sid == 'price':
            e = q['prices'].index(q['eq']); setr(X, 0); X.click('#xgopen'); ok(X.locator('.xg-stall.short').count() == 1, 'xmas: a low price shows a shortage (a queue)')
            setr(X, e); X.click('#xgopen')
        elif sid == 'shift':
            X.click(f'[data-c="{q["curve"]}"][data-d="{q["dir"]}"]'); X.click(f'[data-p="{q["price"]}"]'); X.click(f'[data-q="{q["qty"]}"]'); shot(X, 'xmas-shift'); X.click('#bs')
        elif sid == 'toyshop':
            X.fill('#xped', str(q['ped'])); X.click(f'[data-r="{q["rev"]}"]'); shot(X, 'xmas-toyshop'); X.click('#bs')
        elif sid == 'mistake':
            X.click(f'[data-l="{q["bad"]}"]'); X.click(f'[data-f="{q["fix"]}"]'); shot(X, 'xmas-mistake'); X.click('#bs')
        else:
            for w in q['words']:
                for _ in range(3):
                    X.click(f'.xc[data-x="{w["x"]}"][data-y="{w["y"]}"]')
                    if w['def'] in X.inner_text('#xgclue'): break
                cells = [(w['x'] + (k if w['dir'] == 'across' else 0), w['y'] + (k if w['dir'] == 'down' else 0)) for k in range(len(w['a']))]
                X.keyboard.type(''.join(c for (cx, cy), c in zip(cells, w['a']) if not X.evaluate(f"document.querySelector('.xc[data-x=\"{cx}\"][data-y=\"{cy}\"] span').textContent")))
        try: X.wait_for_function(f"(window.__live.st.act.prog[0] || {{}}).stage >= {n + 1}", timeout=12000)
        except Exception:
            print('XDEBUG', sid, X.inner_text('#xg')[:200] if X.locator('#xg').count() else X.inner_text('#lvb')[:300], X.evaluate("JSON.stringify([...document.querySelectorAll('.xg-grid > *')].map(b => b.tagName === 'B' ? '.' : (b.querySelector('span').textContent || '_')).join(''))"), q.get('w'), [w['a'] for w in q.get('words', [])] if sid == 'cross' else ''); raise
        ok(True, f'xmas: stage {n + 1} ({sid}) solved through its game')
    X.wait_for_selector('.xg-tile'); X.wait_for_timeout(1600); shot(X, 'xmas-sleigh')
    letters = X.evaluate('window.__live.st.act.prog[0].digits')
    ok(len(letters) == 8 and X.locator('.nm-code.letters span.on').count() == 8, 'xmas: eight letters collected')
    target = next(w for w in ('SCARCITY', 'SHORTAGE', 'RESOURCE', 'CONSUMER', 'PRODUCER', 'SUPPLIER') if sorted(w) == sorted(letters))
    for c in target: X.locator('.xg-tile:not([disabled])', has_text=c).first.click()
    X.click('#vs'); X.wait_for_selector('.nm-medal', timeout=12000); ok('started Santa' in X.inner_text('#lvb'), 'xmas: the magic word starts the sleigh')
    P.wait_for_timeout(2500); shot(P, 'xmas-projector-done'); ok('Reindeer' in P.inner_text('#pv'), 'xmas: Christmas team names on the projector')
    steps = T.evaluate("JSON.parse(localStorage.getItem('ecl:demo:db')).steps || []")
    xs = [s for s in steps if str(s.get('item_id', '')).startswith('bo-xmas-')]
    ok(len({s['item_id'] for s in xs}) >= 6 and all(s.get('kc') for s in xs), f'xmas: games logged with KCs ({len(xs)} rows)')
    T.click('[data-c="bstop"]'); P.wait_for_selector('.pod .p1 .pod-who', timeout=9000); ok('North Pole champions' in P.inner_text('#pv'), 'xmas: podium at the end')
    P.wait_for_timeout(5000); shot(P, 'xmas-podium')
    # ---- resume: reload the console mid-lesson
    T.reload(); T.wait_for_selector('#golive'); T.click('#golive'); T.wait_for_selector('.lv-codeinline'); ok(T.inner_text('.lv-codeinline') == code, 'resume: same lesson and code after a reload')
    ok(T.locator('[data-c="end"]').count() == 1 and 'Treasure Hunt' in T.inner_text('#ctl'), 'resume: the running activity is rebuilt')
    shot(T, 'console')
    # ---- the step log
    T.wait_for_timeout(4600)
    steps = T.evaluate("JSON.parse(localStorage.getItem('ecl:demo:db')).steps || []")
    acts = {s['activity'] for s in steps if s.get('mode') == 'live'}
    for a in ('live-quiz', 'live-chain', 'live-peer', 'breakout'): ok(a in acts, f'step log: {a} logged in mode live ({sorted(acts)})')
    ok(all(s.get('kc') for s in steps if s.get('mode') == 'live' and s['outcome'] != 'hint') , 'step log: live rows carry KCs')
    ok(any(s['activity'] == 'breakout' and s['outcome'] == 'hint' for s in steps), 'step log: breakout hint row')
    # ---- end the lesson
    T.click('#endl'); T.click('#endl'); T.wait_for_selector('#golive')
    for k, p in enumerate(S):
        try: p.wait_for_selector('text=has ended', timeout=9000)
        except Exception: print('DEBUG end', k, errors[:4], p.inner_text('main')[:300]); raise
    ok(True, 'end: students told the lesson ended'); P.wait_for_selector('text=has ended', timeout=9000)
    for p in S: no_overflow(p, 'student end')
    b.close()
print('errors:', errors[:5]) if errors else None
ok(not errors, 'no page errors')
print(f'{checks} checks, {len(fails)} failed')
sys.exit(1 if fails else 0)
