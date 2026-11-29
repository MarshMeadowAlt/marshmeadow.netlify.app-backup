/* Social links gate — issues 3 signed, seed-derived puzzles (GET) and verifies
   the answers (POST). The private links and the signing secret live only in
   environment variables, so nothing sensitive is in the site's public source.

   Token = base64url({seed, exp}) + "." + HMAC-SHA256(token, secret).
   Puzzles are deterministic from the seed, so POST can regenerate them and
   compare answers without storing any state. */

const crypto = require('crypto');

const SECRET = process.env.SOCIAL_GATE_SECRET || '';
const TTL_MS = 5 * 60 * 1000;

const json = (code, body) => ({
    statusCode: code,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: JSON.stringify(body)
});

function sign(data) {
    return crypto.createHmac('sha256', SECRET).update(data).digest('base64url');
}
function makeToken(seed, exp) {
    const p = Buffer.from(JSON.stringify({ s: seed, e: exp })).toString('base64url');
    return p + '.' + sign(p);
}
function readToken(token) {
    if (typeof token !== 'string') return null;
    const i = token.lastIndexOf('.');
    if (i < 1) return null;
    const p = token.slice(0, i), sig = token.slice(i + 1);
    const expect = sign(p);
    const a = Buffer.from(sig), b = Buffer.from(expect);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    try { return JSON.parse(Buffer.from(p, 'base64url').toString('utf8')); }
    catch (e) { return null; }
}

/* mulberry32 — deterministic PRNG so the seed regenerates the same puzzles */
function rng(seed) {
    let a = parseInt(seed.slice(0, 8), 16) >>> 0;
    return function () {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));

const EMOJI = ['🌸', '🐾', '🍡', '🎋', '🍜', '⭐', '🌙', '🎮', '🍵', '🐟', '🧋', '🐱'];
const WORDS = ['NEKO', 'MEADOW', 'SAKURA', 'PIXEL', 'CAT', 'LOFI', 'VIOLET'];

function makePuzzles(seed) {
    const r = rng(seed);
    const kinds = ['emoji', 'math', 'seq', 'odd', 'word', 'pick'].sort(() => r() - 0.5).slice(0, 3);
    return kinds.map(function (k) {
        if (k === 'emoji') {
            const target = pick(r, EMOJI);
            const count = int(r, 4, 9);
            const n = int(r, 18, 26);
            const tiles = [];
            for (let i = 0; i < count; i++) tiles.push(target);
            while (tiles.length < n) {
                const e = pick(r, EMOJI);
                if (e !== target) tiles.push(e);
            }
            tiles.sort(() => r() - 0.5);
            return { type: 'emoji', prompt: 'How many ' + target + ' do you see?', data: { tiles: tiles }, answer: String(count) };
        }
        if (k === 'math') {
            const a = int(r, 3, 9), b = int(r, 3, 9), c = int(r, 2, 9);
            return { type: 'input', input: 'number', prompt: 'Solve: ' + a + ' × ' + b + ' + ' + c + ' = ?', data: {}, answer: String(a * b + c) };
        }
        if (k === 'seq') {
            const geometric = r() > 0.5;
            let seq;
            if (geometric) { const s = int(r, 1, 4); seq = [s, s * 2, s * 4, s * 8, s * 16]; }
            else { const s = int(r, 1, 9), d = int(r, 3, 9); seq = [s, s + d, s + d * 2, s + d * 3, s + d * 4]; }
            return { type: 'input', input: 'number', prompt: 'What comes next? ' + seq.slice(0, 4).join(', ') + ', ?', data: {}, answer: String(seq[4]) };
        }
        if (k === 'odd') {
            const base = pick(r, EMOJI);
            let odd = pick(r, EMOJI);
            while (odd === base) odd = pick(r, EMOJI);
            const at = int(r, 0, 8);
            const tiles = new Array(9).fill(base);
            tiles[at] = odd;
            return { type: 'odd', prompt: 'Tap the odd one out', data: { tiles: tiles }, answer: String(at) };
        }
        if (k === 'word') {
            const w = pick(r, WORDS);
            return { type: 'input', input: 'text', prompt: 'Type "' + w + '" backwards', data: {}, answer: w.split('').reverse().join('') };
        }
        /* pick */
        const opts = [];
        const pool = EMOJI.slice().sort(() => r() - 0.5).slice(0, 4);
        const target = pick(r, pool);
        pool.forEach(function (e) { opts.push(e); });
        const NAMES = { '🌸': 'cherry blossom', '🐾': 'paw prints', '🍡': 'dango', '🎋': 'tanabata', '🍜': 'ramen', '⭐': 'star', '🌙': 'moon', '🎮': 'gamepad', '🍵': 'tea', '🐟': 'fish', '🧋': 'boba', '🐱': 'cat' };
        return { type: 'pick', prompt: 'Tap the ' + (NAMES[target] || 'matching emoji'), data: { opts: opts }, answer: String(opts.indexOf(target)) };
    });
}

const norm = (a) => String(a == null ? '' : a).trim().toLowerCase();

exports.handler = async function (event) {
    if (!SECRET) return json(503, { ok: false, error: 'gate not configured' });

    if (event.httpMethod === 'GET') {
        const seed = crypto.randomBytes(8).toString('hex');
        const puzzles = makePuzzles(seed);
        const token = makeToken(seed, Date.now() + TTL_MS);
        return json(200, {
            ok: true,
            token: token,
            puzzles: puzzles.map(function (p) { return { type: p.type, prompt: p.prompt, data: p.data }; })
        });
    }

    if (event.httpMethod === 'POST') {
        let body;
        try { body = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { ok: false }); }
        const payload = readToken(body.token);
        if (!payload || !payload.s || payload.e < Date.now()) return json(403, { ok: false, error: 'expired' });
        const answers = Array.isArray(body.answers) ? body.answers : [];
        const puzzles = makePuzzles(payload.s);
        const wrong = [];
        puzzles.forEach(function (p, i) { if (norm(answers[i]) !== norm(p.answer)) wrong.push(i); });
        if (wrong.length) return json(403, { ok: false, wrong: wrong });
        let links = [];
        try { links = JSON.parse(process.env.SOCIAL_LINKS || '[]'); } catch (e) {}
        return json(200, { ok: true, links: links });
    }

    return json(405, { ok: false });
};
