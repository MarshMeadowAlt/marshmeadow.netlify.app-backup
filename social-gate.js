/* Private social links — 3-step verification gate.
   Puzzle sets come from /.netlify/functions/social-gate (signed, seed-based,
   5-minute expiry). The private links are only ever returned by the server
   after all three answers verify — they are never in the public source. */
(function () {
    var API = '/.netlify/functions/social-gate';

    var css = [
        '.sg-overlay{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(8,3,6,0.82);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);}',
        '.sg-card{width:100%;max-width:440px;background:#140c24;border:1px solid rgba(167,139,250,0.25);border-radius:20px;padding:32px 30px;text-align:center;color:#f3eefc;font-family:Inter,system-ui,sans-serif;box-shadow:0 24px 80px rgba(0,0,0,0.6),0 0 60px rgba(139,92,246,0.12);animation:sg-pop .35s ease;}',
        '@keyframes sg-pop{from{opacity:0;transform:scale(.94) translateY(10px)}to{opacity:1;transform:none}}',
        '.sg-card h2{font-family:Outfit,Inter,sans-serif;font-size:1.4rem;font-weight:700;letter-spacing:-.01em;}',
        '.sg-card p{font-size:.88rem;color:#ab9fc7;margin-top:8px;line-height:1.6;}',
        '.sg-steps{display:flex;gap:8px;justify-content:center;margin:16px 0 4px;}',
        '.sg-dot{width:10px;height:10px;border-radius:50%;background:rgba(167,139,250,.18);border:1px solid rgba(167,139,250,.35);transition:background .2s;}',
        '.sg-dot.now{background:#a78bfa;box-shadow:0 0 10px rgba(167,139,250,.6);}',
        '.sg-dot.done{background:rgba(167,139,250,.55);}',
        '.sg-q{font-family:Outfit,sans-serif;font-size:1.05rem;font-weight:600;color:#f3eefc;margin:18px 0 16px;min-height:1.4em;}',
        '.sg-tiles{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;font-size:1.35rem;margin-bottom:16px;}',
        '.sg-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;}',
        '.sg-opt{font-size:1.7rem;line-height:1;padding:14px 0;background:rgba(167,139,250,.06);border:1px solid rgba(167,139,250,.2);border-radius:14px;cursor:pointer;transition:border-color .2s,background .2s,transform .15s;color:#f3eefc;}',
        '.sg-opt:hover{background:rgba(167,139,250,.14);border-color:rgba(167,139,250,.45);}',
        '.sg-opt:active{transform:scale(.93);}',
        '.sg-input{width:100%;box-sizing:border-box;background:rgba(167,139,250,.06);border:1px solid rgba(167,139,250,.28);border-radius:12px;padding:13px 16px;color:#f3eefc;font:inherit;font-size:1.05rem;text-align:center;outline:none;}',
        '.sg-input:focus{border-color:#a78bfa;box-shadow:0 0 0 3px rgba(167,139,250,.18);}',
        '.sg-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;background:linear-gradient(135deg,#a78bfa,#5b21b6);color:#fff;border:none;border-radius:12px;padding:12px 24px;margin-top:16px;font-family:Outfit,sans-serif;font-size:.95rem;font-weight:600;cursor:pointer;transition:filter .2s,transform .15s;}',
        '.sg-btn:hover{filter:brightness(1.15);} .sg-btn:active{transform:scale(.97);}',
        '.sg-err{min-height:1.3em;margin-top:12px;font-size:.82rem;color:#c4b5fd;}',
        '.sg-card.sg-shake{animation:sg-shake .4s ease;}',
        '@keyframes sg-shake{0%,100%{transform:none}25%{transform:translateX(-8px)}75%{transform:translateX(8px)}}',
        '.sg-close{position:absolute;top:14px;right:16px;background:none;border:none;color:#ab9fc7;font-size:1.1rem;cursor:pointer;}',
        '.sg-card{position:relative;}',
        '.sg-spin{display:inline-block;width:18px;height:18px;border:2px solid rgba(167,139,250,.3);border-top-color:#a78bfa;border-radius:50%;animation:sg-rot .8s linear infinite;vertical-align:-3px;margin-right:8px;}',
        '@keyframes sg-rot{to{transform:rotate(360deg)}}',
        '.connect-card.private-lock{border-style:dashed;border-color:rgba(167,139,250,.4);background:rgba(167,139,250,.05);cursor:pointer;}',
        '.connect-card.private-lock:hover{border-color:#a78bfa;background:rgba(167,139,250,.1);}',
        '.connect-card.private-lock .icon-box{background:rgba(167,139,250,.12);}',
        '@media (max-width:420px){.sg-card{padding:26px 18px;}.sg-opt{font-size:1.45rem;padding:12px 0;}.sg-tiles{font-size:1.15rem;}}'
    ].join('\n');

    var style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);

    function lockScroll(on) { document.body.style.overflow = on ? 'hidden' : ''; }

    var session = null; /* {token, puzzles, answers, step} */
    var busy = false;

    function overlay() {
        var o = document.createElement('div');
        o.className = 'sg-overlay';
        var c = document.createElement('div');
        c.className = 'sg-card';
        o.appendChild(c);
        document.body.appendChild(o);
        lockScroll(true);
        return { o: o, c: c };
    }

    function getPuzzles(cb) {
        fetch(API).then(function (r) { return r.json(); }).then(function (d) {
            if (!d || !d.ok || !d.puzzles || d.puzzles.length !== 3) throw 0;
            cb(null, d);
        }).catch(function () { cb('Could not load the verification puzzles — check your connection and try again.'); });
    }

    function start() {
        if (busy) return;
        busy = true;
        var g = overlay();
        g.c.innerHTML = '<button class="sg-close" type="button" aria-label="Close">✕</button>' +
            '<h2>Private links</h2><p>Prove you\'re human — three quick puzzles, different every time.</p>' +
            '<p style="margin-top:22px"><span class="sg-spin"></span>Loading puzzles…</p>';
        g.c.querySelector('.sg-close').addEventListener('click', function () { g.o.remove(); lockScroll(false); busy = false; });
        getPuzzles(function (err, d) {
            if (err) { g.c.querySelector('p:last-child').textContent = err; busy = false; return; }
            session = { token: d.token, puzzles: d.puzzles, answers: [], step: 0 };
            renderStep(g);
        });
    }

    function dots(c, step) {
        var h = '<div class="sg-steps">';
        for (var i = 0; i < 3; i++) h += '<span class="sg-dot' + (i < step ? ' done' : i === step ? ' now' : '') + '"></span>';
        return h + '</div>';
    }

    function closeable(g) {
        var b = g.c.querySelector('.sg-close');
        if (!b) {
            b = document.createElement('button');
            b.type = 'button';
            b.className = 'sg-close';
            b.setAttribute('aria-label', 'Close');
            b.textContent = '✕';
            g.c.appendChild(b);
        }
        b.addEventListener('click', function () { g.o.remove(); lockScroll(false); busy = false; });
    }

    function renderStep(g) {
        var s = session, p = s.puzzles[s.step];
        g.c.innerHTML =
            '<h2>Private links</h2>' +
            dots(g.c, s.step) +
            '<p>Step ' + (s.step + 1) + ' of 3</p>' +
            '<div class="sg-q"></div><div class="sg-body"></div>' +
            '<div class="sg-err" role="alert"></div>';
        g.c.querySelector('.sg-q').textContent = p.prompt;
        var body = g.c.querySelector('.sg-body');
        var err = g.c.querySelector('.sg-err');

        function answer(v) {
            s.answers[s.step] = v;
            s.step++;
            if (s.step >= 3) return submit(g);
            renderStep(g);
        }

        if (p.type === 'emoji') {
            var t = document.createElement('div');
            t.className = 'sg-tiles';
            t.textContent = p.data.tiles.join('');
            body.appendChild(t);
            inputRow(body, 'number', answer, err);
        } else if (p.type === 'input') {
            inputRow(body, p.input, answer, err);
        } else if (p.type === 'odd' || p.type === 'pick') {
            var grid = document.createElement('div');
            grid.className = 'sg-grid';
            var opts = p.type === 'odd' ? p.data.tiles : p.data.opts;
            opts.forEach(function (e, i) {
                var b = document.createElement('button');
                b.type = 'button';
                b.className = 'sg-opt';
                b.textContent = e;
                b.addEventListener('click', function () { answer(String(i)); });
                grid.appendChild(b);
            });
            body.appendChild(grid);
        }
        var inp = body.querySelector('.sg-input');
        if (inp) setTimeout(function () { inp.focus(); }, 60);
        closeable(g);
    }

    function inputRow(body, kind, answer, err) {
        var inp = document.createElement('input');
        inp.className = 'sg-input';
        inp.type = kind === 'number' ? 'number' : 'text';
        inp.inputMode = kind === 'number' ? 'numeric' : 'text';
        inp.autocomplete = 'off';
        inp.placeholder = kind === 'number' ? 'Your answer' : 'Type it here';
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sg-btn';
        btn.textContent = 'Next →';
        function go() {
            if (!inp.value.trim()) { err.textContent = 'Type your answer first.'; return; }
            answer(inp.value.trim());
        }
        btn.addEventListener('click', go);
        inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
        body.appendChild(inp);
        body.appendChild(btn);
    }

    function submit(g) {
        g.c.innerHTML = '<h2>Private links</h2>' + dots(g.c, 3) +
            '<p style="margin-top:22px"><span class="sg-spin"></span>Verifying…</p>';
        fetch(API, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: session.token, answers: session.answers })
        }).then(function (r) { return r.json(); }).then(function (d) {
            busy = false;
            if (d && d.ok && Array.isArray(d.links) && d.links.length) {
                reveal(d.links);
                g.c.innerHTML = '<h2>Verified ✓</h2><p>Private accounts unlocked — they\'re on the page now.</p>';
                setTimeout(function () { g.o.remove(); lockScroll(false); }, 1400);
            } else {
                /* wrong answer or expired token — fresh set every time */
                g.c.classList.add('sg-shake');
                g.c.innerHTML = '<h2>Not quite</h2><p>' +
                    (d && d.error === 'expired' ? 'That session expired — here\'s a fresh set.' : 'One or more answers were wrong — here\'s a fresh set.') + '</p>' +
                    '<button class="sg-btn" type="button">Try again</button>';
                g.c.querySelector('.sg-btn').addEventListener('click', function () {
                    g.o.remove(); lockScroll(false); start();
                });
                closeable(g);
            }
        }).catch(function () {
            busy = false;
            g.c.innerHTML = '<h2>Connection issue</h2><p>Verification failed — try again in a moment.</p>' +
                '<button class="sg-btn" type="button">Retry</button>';
            g.c.querySelector('.sg-btn').addEventListener('click', function () { g.o.remove(); lockScroll(false); start(); });
            closeable(g);
        });
    }

    /* inject the unlocked cards into the connect grid */
    function reveal(links) {
        var grid = document.getElementById('private-grid') || document.querySelector('#connect .connect-grid');
        var lock = document.getElementById('unlock-private');
        if (!grid) return;
        links.forEach(function (l) {
            var a = document.createElement('a');
            a.className = 'card connect-card reveal in';
            a.href = l.url;
            a.target = '_blank';
            a.rel = 'noopener';
            a.innerHTML = '<div class="icon-box"><svg><use href="#' + (l.icon || 'i-link') + '"/></svg></div>' +
                '<div><h3>' + l.name + '</h3><p>' + (l.meta || 'Private link') + '</p></div>';
            grid.appendChild(a);
        });
        if (lock) {
            lock.innerHTML = '<div class="icon-box"><svg><use href="#i-heart"/></svg></div>' +
                '<div><h3>Unlocked ✓</h3><p>' + links.length + ' private accounts shown above</p></div>';
            lock.classList.remove('private-lock');
            lock.removeAttribute('id');
            lock.removeAttribute('href');
        }
        var note = document.getElementById('private-note');
        if (note) note.hidden = true;
    }

    document.addEventListener('DOMContentLoaded', function () {
        var lock = document.getElementById('unlock-private');
        if (lock) lock.addEventListener('click', function (e) { e.preventDefault(); start(); });
    });
})();
