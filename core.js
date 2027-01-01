'use strict';
/* Общее: поля, слова для ходов, разбор разменов, оценки, доска, движок. */
const $ = id => document.getElementById(id);
const FILES = 'abcdefgh';
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
const sq = s => FILES[s & 7] + ((s >> 3) + 1);
const num = n => FILES.indexOf(n[0]) + 8 * (+n[1] - 1);
const pick = a => a[Math.random() * a.length | 0];
const uo = u => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined });
const ends = u => [num(u.slice(0, 2)), num(u.slice(2, 4))];
const uciOf = m => m.from + m.to + (m.promotion || '');
const other = c => c === 'w' ? 'b' : 'w';
const turnOf = fen => fen.split(' ')[1];
const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const hashStr = s => { let h = 5381; for (const c of s) h = (h * 33 ^ c.charCodeAt(0)) >>> 0; return h.toString(36); };
const PROMO = [['pq', 'Ферзь'], ['pn', 'Конь'], ['pr', 'Ладья'], ['pb', 'Слон']];

function fenBoard(f) {
  const a = Array(64).fill(null);
  f.split(' ')[0].split('/').forEach((row, i) => { let file = 0; for (const c of row) { if (c >= '1' && c <= '8') file += +c; else a[(7 - i) * 8 + file++] = c; } });
  return a;
}
function applyUci(a, u) {
  const f = num(u.slice(0, 2)), t = num(u.slice(2, 4)), p = a[f];
  if ((p === 'p' || p === 'P') && (f & 7) !== (t & 7) && !a[t]) a[(f & ~7) | (t & 7)] = null;
  a[t] = u[4] ? (p === 'p' ? u[4] : u[4].toUpperCase()) : p;
  a[f] = null;
  if ((p === 'k' || p === 'K') && Math.abs(t - f) === 2) {
    const r = t > f ? f + 3 : f - 4, rt = t > f ? f + 1 : f - 1;
    a[rt] = a[r]; a[r] = null;
  }
}
// ключ позиции: взятие на проходе учитывается, только если оно реально возможно
function fkey(fen) {
  const p = fen.split(' ');
  let ep = p[3] || '-';
  if (ep !== '-') {
    const a = fenBoard(p[0]), f = FILES.indexOf(ep[0]), r = p[1] === 'w' ? 4 : 3, pawn = p[1] === 'w' ? 'P' : 'p';
    if (![f - 1, f + 1].some(x => x >= 0 && x < 8 && a[r * 8 + x] === pawn)) ep = '-';
  }
  return `${p[0]} ${p[1]} ${p[2] || '-'} ${ep}`;
}
const fenAfter = (fen, u) => { const c = new Chess(fen); return c.move(uo(u)) ? c.fen() : null; };
const sanOf = (fen, u) => { const m = new Chess(fen).move(uo(u)); return m ? m.san : u; };
const uciFromSan = (fen, san) => { const m = new Chess(fen).move(san, { sloppy: true }); return m ? uciOf(m) : null; };
const boardOf = c => fenBoard(c.fen());
const checkSq = c => c.in_check() ? boardOf(c).indexOf(c.turn() === 'w' ? 'K' : 'k') : -1;
const dotsOf = (c, s) => s === null ? [] : c.moves({ square: sq(s), verbose: true }).map(m => num(m.to));

/* ---------- слова ---------- */
const NAME = { p: 'пешка', n: 'конь', b: 'слон', r: 'ладья', q: 'ферзь', k: 'король' };
const ACC = { p: 'пешку', n: 'коня', b: 'слона', r: 'ладью', q: 'ферзя', k: 'короля' };
const FEW = { p: 'пешки', n: 'коня', b: 'слона', r: 'ладьи', q: 'ферзя' };
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

function words(fen, u) {
  const c = new Chess(fen), m = c.move(uo(u));
  if (!m) return u;
  let s = m.flags.includes('k') ? 'рокировка в короткую сторону'
    : m.flags.includes('q') ? 'рокировка в длинную сторону'
    : `${NAME[m.piece]} ${m.from}${m.captured ? '×' : '→'}${m.to}`;
  if (m.captured) s += `, берёт ${ACC[m.captured]}`;
  if (m.promotion) s += `, превращается в ${ACC[m.promotion]}`;
  if (c.in_checkmate()) s += ' — мат'; else if (c.in_check()) s += ' — шах';
  return s;
}

/* ---------- размены ---------- */
// лучшая выгода стороны, чей ход, от одних взятий (можно и не брать)
function capSearch(c, depth) {
  let best = { v: 0, line: [] };
  if (!depth) return best;
  const caps = c.moves({ verbose: true }).filter(m => m.captured)
    .sort((a, b) => VAL[b.captured] * 10 - VAL[b.piece] - (VAL[a.captured] * 10 - VAL[a.piece]));
  for (const m of caps) {
    const gain = VAL[m.captured] + (m.promotion ? VAL[m.promotion] - 1 : 0);
    if (gain <= best.v) continue;
    c.move(m);
    const r = capSearch(c, depth - 1);
    c.undo();
    if (gain - r.v > best.v) best = { v: gain - r.v, line: [uciOf(m), ...r.line] };
  }
  return best;
}
// выгода размена на одном поле для стороны, чей ход
function seeSquare(c, square) {
  const ms = c.moves({ verbose: true }).filter(m => m.to === square && m.captured);
  if (!ms.length) return { v: 0 };
  ms.sort((a, b) => (VAL[a.piece] || 100) - (VAL[b.piece] || 100));
  const m = ms[0];
  c.move(m);
  const back = seeSquare(c, square);
  c.undo();
  const v = VAL[m.captured] - back.v;
  return v > 0 ? { v, from: m.from } : { v: 0 };
}
const flipTurn = fen => { const p = fen.split(' '); p[1] = other(p[1]); p[3] = '-'; return p.join(' '); };
// фигуры цвета color, которые соперник выгодно заберёт, если ход будет за ним
function hanging(fen, color) {
  const c = new Chess(turnOf(fen) === color ? flipTurn(fen) : fen);
  const a = fenBoard(fen), out = [];
  for (let q = 0; q < 64; q++) {
    const p = a[q];
    if (!p || p.toLowerCase() === 'k' || (p === p.toUpperCase() ? 'w' : 'b') !== color) continue;
    const r = seeSquare(c, sq(q));
    if (r.v > 0) out.push({ sq: q, piece: p.toLowerCase(), gain: r.v, from: num(r.from) });
  }
  return out;
}

function countPieces(fen) {
  const m = {};
  for (const ch of fen.split(' ')[0]) if (/[pnbrqk]/i.test(ch)) m[ch] = (m[ch] || 0) + 1;
  return m;
}
// кто что теряет по линии движка (с доведением разменов до конца), с точки зрения ходящего в fen
function swing(fen, pv) {
  const me = turnOf(fen), c = new Chess(fen);
  for (const u of (pv || []).slice(0, 6)) if (!c.move(uo(u))) break;
  for (const u of capSearch(c, 6).line) c.move(uo(u));
  const a = countPieces(fen), b = countPieces(c.fen()), lost = [], got = [];
  let v = 0;
  for (const t of 'qrbnp') {
    const mine = me === 'w' ? t.toUpperCase() : t, theirs = me === 'w' ? t : t.toUpperCase();
    const dm = (a[mine] || 0) - (b[mine] || 0), dt = (a[theirs] || 0) - (b[theirs] || 0);
    for (let i = 0; i < dm; i++) lost.push(t);
    for (let i = 0; i < -dm; i++) got.push(t);
    for (let i = 0; i < dt; i++) got.push(t);
    for (let i = 0; i < -dt; i++) lost.push(t);
    v += VAL[t] * (dt - dm);
  }
  for (let i = lost.length - 1; i >= 0; i--) { const j = got.indexOf(lost[i]); if (j >= 0) { got.splice(j, 1); lost.splice(i, 1); } }
  return { v, lost, got };
}
function listPieces(arr) {
  const n = {};
  arr.forEach(t => n[t] = (n[t] || 0) + 1);
  return Object.entries(n).map(([t, k]) => k > 1 ? `${k} ${FEW[t]}` : ACC[t]).join(' и ');
}
function swingText(s) {
  if (s.v === 0 || (!s.lost.length && !s.got.length)) return '';
  if (!s.got.length) return `теряешь ${listPieces(s.lost)}`;
  if (!s.lost.length) return `забираешь ${listPieces(s.got)}`;
  return `отдаёшь ${listPieces(s.lost)}, забираешь ${listPieces(s.got)}`;
}

/* ---------- оценки (все с точки зрения ходящего) ---------- */
const wp = cp => 1 / (1 + Math.exp(-0.00368208 * Math.max(-10000, Math.min(10000, cp))));
const isBlunder = (best, ev) => { const d = wp(best.cp) - wp(ev.cp); return d >= 0.2 || (best.cp - ev.cp >= 300 && d >= 0.07); };
const missedMate = (best, ev) => best.mate > 0 && best.mate <= 3 && !(ev.mate > 0);
const fmtEv = e => e.mate > 0 ? `мат в ${e.mate}` : e.mate < 0 ? `тебе мат в ${-e.mate}` : (e.cp > 0 ? '+' : e.cp < 0 ? '−' : '') + Math.abs(e.cp / 100).toFixed(1).replace('.', ',');
// вердикт: 'ok' равносильно лучшему, 'close' неплохо, но есть сильнее, 'slow' мат длиннее, 'bad'
function judge(ev, best, type) {
  const d = wp(best.cp) - wp(ev.cp);
  if (type === 'mate' && best.mate > 0) return ev.mate > 0 ? (ev.mate <= best.mate ? 'ok' : 'slow') : d < 0.1 ? 'close' : 'bad';
  if (best.mate > 0 && ev.mate > 0) return 'ok';
  if (type === 'keep') return d < 0.1 && ev.cp >= 150 ? 'ok' : ev.cp >= 150 ? 'weak' : d < 0.1 ? 'close' : 'bad';
  return d < 0.05 && best.cp - ev.cp < 200 ? 'ok' : d < 0.1 ? 'close' : ev.cp >= 150 ? 'weak' : 'bad';
}

/* ---------- доска ---------- */
let curFlip = false;
function xyOf(q, flip) { return [(flip ? 7 - (q & 7) : q & 7) * 45, (flip ? q >> 3 : 7 - (q >> 3)) * 45]; }
function arrowSvg(from, to, cls, flip) {
  const mid = q => xyOf(q, flip).map(v => v + 22.5);
  const [x1, y1] = mid(from), [x2, y2] = mid(to), a = Math.atan2(y2 - y1, x2 - x1);
  const pt = d => `${x2 - 17 * Math.cos(a - d)},${y2 - 17 * Math.sin(a - d)}`;
  return `<g class="ar ${cls}"><line x1="${x1}" y1="${y1}" x2="${x2 - 13 * Math.cos(a)}" y2="${y2 - 13 * Math.sin(a)}"/><polygon points="${x2},${y2} ${pt(0.55)} ${pt(-0.55)}"/></g>`;
}
// пары «откуда, куда» для анимации хода (при рокировке едет и ладья)
function animOf(u, board) {
  if (!u) return [];
  const [f, t] = ends(u), out = [[f, t]], p = board && (board[t] || board[f]);
  if (p && p.toLowerCase() === 'k' && Math.abs(t - f) === 2) out.push(t > f ? [f + 3, f + 1] : [f - 4, f - 1]);
  return out;
}
const GLYPH = { ok: '#86DDA4', bad: '#FF8370', warn: '#F2D45C', miss: '#C9A6FF', great: '#E3B251', mist: '#FF9F5A' };
function boardSvg({ a, flip = false, sel = null, dots = [], last = [], check = -1, marks = {}, arrows = [], glyph = null, chk = 'chk' }, coords = true) {
  let base = '', pieces = '', over = '';
  for (let q = 0; q < 64; q++) {
    const f = q & 7, r = q >> 3, [x, y] = xyOf(q, flip), light = (f + r) % 2;
    const box = cls => `<rect x="${x}" y="${y}" width="45" height="45" class="${cls}"/>`;
    base += box(light ? 'l' : 'd');
    if (last.includes(q)) base += box('last');
    if (q === sel) base += box('sel');
    if (marks[q]) base += box(marks[q]);
    if (q === check) base += `<circle cx="${x + 22.5}" cy="${y + 22.5}" r="22" fill="url(#${chk})"/>`;
    if (coords && x === 0) base += `<text x="2.5" y="${y + 10}" class="${light ? 'cl' : 'cd'}">${r + 1}</text>`;
    if (coords && y === 315) base += `<text x="${x + 37}" y="357" class="${light ? 'cl' : 'cd'}">${FILES[f]}</text>`;
    if (a[q]) pieces += `<g data-q="${q}"><use href="#pc-${a[q] === a[q].toUpperCase() ? 'w' : 'b'}${a[q]}" x="${x}" y="${y}"/></g>`;
    if (dots.includes(q)) over += a[q] ? `<circle cx="${x + 22.5}" cy="${y + 22.5}" r="20" class="ring"/>` : `<circle cx="${x + 22.5}" cy="${y + 22.5}" r="7" class="dot"/>`;
  }
  for (const [from, to, cls] of arrows) over += arrowSvg(from, to, cls, flip);
  if (glyph) {
    // значок оценки в правом верхнем углу поля, не вылезая за доску
    const [q, text, kind] = glyph, [x, y] = xyOf(q, flip);
    const cx = Math.min(345, x + 41), cy = Math.max(15, y + 5);
    over += `<g class="glyph"><circle cx="${cx}" cy="${cy}" r="13.5" fill="${GLYPH[kind] || GLYPH.ok}"/><text x="${cx}" y="${cy + 0.5}">${text}</text></g>`;
  }
  return base + `<g>${pieces}</g>` + over;
}
const miniBoard = (fen, size, flip = false, last = []) => `<svg class="mini" width="${size}" height="${size}" viewBox="0 0 360 360" aria-hidden="true">${boardSvg({ a: fenBoard(fen), flip, last }, false)}</svg>`;
function draw(o) {
  const flip = !!o.flip, anim = o.anim || [];
  curFlip = flip;
  const board = $('board');
  board.innerHTML = '<defs><radialGradient id="chk"><stop offset="0" stop-color="#DC281E" stop-opacity=".95"/><stop offset="1" stop-color="#DC281E" stop-opacity="0"/></radialGradient></defs>' + boardSvg(o);
  if (!anim.length) return;
  Fx.move();
  slide(board, anim, flip);
}
// фигуры доезжают со старых полей на новые
function slide(board, anim, flip) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const [from, to] of anim) {
    const g = board.querySelector(`g[data-q="${to}"]`);
    if (!g || !g.animate) continue;
    const [x1, y1] = xyOf(from, flip), [x2, y2] = xyOf(to, flip);
    g.parentNode.appendChild(g);
    g.animate([{ transform: `translate(${x1 - x2}px,${y1 - y2}px)` }, { transform: 'translate(0px,0px)' }], { duration: 200, easing: 'ease-in-out' });
  }
}
/* Низ экрана занятия. btns: [действие, текст, класс]; o.icon = [вид, знак], o.title, o.sub, o.sheet, o.tools, o.chips, o.why (готовый HTML пояснений) */
function out(msg, info, btns, o = {}) {
  $('panel').classList.toggle('sheet', !!o.sheet);
  $('phead').innerHTML = o.title ? `${o.icon ? `<span class="ic ${o.icon[0]}">${o.icon[1]}</span>` : ''}<div><b>${esc(o.title)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</div>` : '';
  $('msg').textContent = msg;
  $('why').innerHTML = o.why || '';
  $('panel').classList.toggle('reading', !!o.why);
  $('info').innerHTML = info;
  $('chips').innerHTML = (o.chips || []).map(([t, key]) => `<span class="chip${key ? ' key' : ''}">${esc(t)}</span>`).join('');
  $('btns').innerHTML = btns.map(([a, t, cls]) => `<button data-a="${a}" class="btn ${cls === 'main' ? 'primary' : cls === 'warn' ? 'danger' : cls || ''}">${t}</button>`).join('');
  const tools = $('tools');
  tools.hidden = !o.tools;
  tools.innerHTML = (o.tools || []).map(([a, t, ic]) => `<button data-a="${a}">${icon(ic)}${t}</button>`).join('');
}
// выбор фигуры и поля; возвращает ход chess.js или null
function choose(U, c, q) {
  if (U.promo) { U.promo = null; return null; }
  if (U.sel !== null && U.sel !== undefined) {
    const from = sq(U.sel), to = sq(q), p = c.get(from);
    if (p) {
      const ms = c.moves({ square: from, verbose: true });
      let m = ms.filter(x => x.to === to);
      if (!m.length && p.type === 'k' && to[1] === from[1] && (to[0] === 'h' || to[0] === 'a')) m = ms.filter(x => x.flags.includes(to[0] === 'h' ? 'k' : 'q'));
      if (m.length > 1) { U.promo = m.map(x => ({ from: x.from, to: x.to, promotion: x.promotion })); return null; }
      if (m.length) { U.sel = null; return m[0]; }
    }
  }
  const pc = c.get(sq(q));
  U.sel = pc && pc.color === c.turn() && q !== U.sel ? q : null;
  return null;
}

/* ---------- движок: Stockfish 10 (WebAssembly) в отдельном потоке, очередь с приоритетами ---------- */
// приоритеты: 0 игрок ждёт ответа, 1 ход соперника, 2 фоновый разбор (его можно прервать)
const makeEngine = () => ({
  w: null, ok: false, fail: false, job: null, q: [], timer: 0, onfail: null,
  start() {
    if (this.w || this.fail) return;
    try { this.w = new Worker('stockfish.js'); } catch (e) { return this.broken(); }
    this.w.onerror = () => this.broken();
    this.w.onmessage = e => this.line(String(e.data));
    this.w.postMessage('uci');
    this.timer = setTimeout(() => { if (!this.ok) this.broken(); }, 45000);
  },
  broken() {
    this.fail = true;
    const jobs = [this.job, ...this.q].filter(Boolean);
    this.job = null; this.q = [];
    jobs.forEach(j => j.done(null));
    if (this.onfail) this.onfail();
  },
  // opt: {depth | movetime, multipv, moves: [uci]} -> {best, lines: [{u, cp, mate, pv}]} или null
  ask(fen, opt, prio = 1) {
    return new Promise(done => {
      this.start();
      if (this.fail) return done(null);
      this.q.push({ fen, opt, prio, done });
      this.q.sort((a, b) => a.prio - b.prio);
      const j = this.job;
      if (j && j.prio === 2 && prio < 2 && !j.stopped) { j.stopped = true; this.w.postMessage('stop'); }
      this.next();
    });
  },
  next() {
    if (!this.ok || this.job || !this.q.length) return;
    const j = this.job = this.q.shift(), o = j.opt;
    j.lines = []; j.stopped = false;
    this.w.postMessage('setoption name MultiPV value ' + (o.multipv || 1));
    this.w.postMessage('position fen ' + j.fen);
    this.w.postMessage('go ' + (o.depth ? 'depth ' + o.depth : 'movetime ' + o.movetime) + (o.moves ? ' searchmoves ' + o.moves.join(' ') : ''));
  },
  line(s) {
    if (s === 'uciok') { this.ok = true; clearTimeout(this.timer); return this.next(); }
    const j = this.job;
    if (!j) return;
    if (s.startsWith('info') && s.includes(' pv ') && !s.includes('bound')) {
      const sc = s.match(/score (cp|mate) (-?\d+)/), k = s.match(/multipv (\d+)/);
      if (!sc) return;
      const n = +sc[2], mate = sc[1] === 'mate' ? n : null, pv = s.split(' pv ')[1].trim().split(' ');
      j.lines[(k ? +k[1] : 1) - 1] = { u: pv[0], cp: mate === null ? n : (n > 0 ? 1 : -1) * (10000 - Math.abs(n)), mate, pv: pv.slice(0, 10) };
    } else if (s.startsWith('bestmove')) {
      this.job = null;
      if (j.stopped) { this.q.push(j); this.q.sort((a, b) => a.prio - b.prio); }
      else j.done({ best: s.split(' ')[1], lines: j.lines.filter(Boolean) });
      this.next();
    }
  },
  reset() { if (this.ok && !this.job && !this.q.length) this.w.postMessage('ucinewgame'); },
  // освободить память, когда фоновая работа кончилась
  stop() {
    if (this.job || this.q.length) return;
    clearTimeout(this.timer);
    if (this.w) this.w.terminate();
    this.w = null; this.ok = false;
  }
});
const Eng = makeEngine();   // игра, задачи, подсказки
const BgEng = makeEngine(); // разбор партий
const D_PUZ = 16, D_GUARD = 12;
const evOf = l => ({ cp: l.cp, mate: l.mate, pv: l.pv });
// разбор позиции для задачи: четыре лучших хода и (если задан) ход из партии на одной глубине
async function analyzePos(fen, played, prio, depth = D_PUZ, eng = Eng) {
  const r = await eng.ask(fen, { depth, multipv: 4 }, prio);
  if (!r || !r.lines.length) return null;
  const an = { d: depth, best: r.lines[0].u, moves: {} };
  r.lines.forEach(l => an.moves[l.u] = evOf(l));
  if (played && !an.moves[played]) {
    const p = await eng.ask(fen, { depth, moves: [played] }, prio);
    if (p && p.lines[0]) an.moves[played] = evOf(p.lines[0]);
  }
  return an;
}
async function analyzeMove(fen, u, prio, depth = D_PUZ) {
  const r = await Eng.ask(fen, { depth, moves: [u] }, prio);
  return r && r.lines[0] ? evOf(r.lines[0]) : null;
}
// все защиты против мата не более чем в два хода: {первый ход: {защита: [маты]}}
function mateTree(fen) {
  const c = new Chess(fen), tree = {};
  const matesNow = () => {
    const found = [];
    for (const m of c.moves({ verbose: true })) { c.move(m); if (c.in_checkmate()) found.push(uciOf(m)); c.undo(); }
    return found;
  };
  for (const m of c.moves({ verbose: true })) {
    c.move(m);
    if (c.in_checkmate()) tree[uciOf(m)] = {};
    else if (!c.game_over()) {
      const replies = {};
      let ok = true;
      for (const r of c.moves({ verbose: true })) {
        c.move(r);
        const found = matesNow();
        c.undo();
        if (!found.length) { ok = false; break; }
        replies[uciOf(r)] = found;
      }
      if (ok) tree[uciOf(m)] = replies;
    }
    c.undo();
  }
  return tree;
}
