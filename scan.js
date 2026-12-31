'use strict';
/* Разбор партий: каждая позиция, оценка каждого хода, ошибки и задачи.
   Идёт в своём потоке движка, только пока приложение открыто; прерванная партия разбирается заново при следующем запуске. */
const SCAN_V = 1, D_PASS = 12, D_CHECK = 14; // задачи считаются на D_PUZ

/* ---------- партия по ходам ---------- */
function replayGame(g) {
  const c = new Chess();
  if (g.start && !c.load(g.start)) throw new Error('не читается начальная позиция');
  const fens = [c.fen()], mv = [];
  for (const san of g.moves) {
    const m = c.move(san, { sloppy: true });
    if (!m) throw new Error(`не понял ход «${san}»`);
    mv.push({ u: uciOf(m), san: m.san, from: m.from, to: m.to, piece: m.piece, captured: m.captured || null, color: m.color });
    fens.push(c.fen());
  }
  return { fens, mv };
}
const plyColor = (g, i) => ((g.start ? turnOf(g.start) : 'w') === 'w') === (i % 2 === 0) ? 'w' : 'b';
// сколько секунд ушло на каждый ход, по часам из PGN
function spentOf(g) {
  const tc = /^(\d+)(?:\+(\d+))?$/.exec(g.tc || '');
  return g.moves.map((_, i) => {
    if (!tc || !g.clk || typeof g.clk[i] !== 'number') return null;
    const before = i >= 2 ? g.clk[i - 2] : +tc[1];
    return typeof before === 'number' ? Math.max(0, Math.round((before - g.clk[i] + +(tc[2] || 0)) * 10) / 10) : null;
  });
}

/* ---------- репертуар: пары «позиция + ход» из дебютного дерева ---------- */
let bookCache = null;
function bookOf(side) {
  if (!bookCache) {
    bookCache = { w: new Set(), b: new Set() };
    DATA.lines.forEach(L => {
      const c = new Chess(), set = bookCache[DATA.side[L.s]];
      for (const [u] of L.p) {
        set.add(fkey(c.fen()) + ' ' + u);
        if (!c.move(uo(u))) break;
      }
    });
  }
  return bookCache[side];
}

/* ---------- оценка хода ---------- */
// по потере ожидаемых очков, пороги как у chess.com
const gradeOf = (loss, isBest) => isBest ? 'best' : loss <= .02 ? 'exc' : loss <= .05 ? 'good' : loss <= .1 ? 'inacc' : loss <= .2 ? 'mist' : 'blun';
const lineEv = l => ({ u: l.u, cp: l.cp, mate: l.mate, pv: l.pv });
// та же оценка глазами того, кто только что сходил; мат на доске значит «мат найден»
const flipEv = e => e.mate === 0 ? { cp: 10000, mate: 1 } : { cp: -e.cp, mate: e.mate === null ? null : -e.mate };
// оценка самой позиции: для законченной партии движок не нужен
async function evalPos(eng, fen) {
  const c = new Chess(fen);
  if (c.in_checkmate()) return { cp: -10000, mate: 0, u: null, pv: [] };
  if (c.game_over()) return { cp: 0, mate: null, u: null, pv: [] };
  const r = await eng.ask(fen, { depth: D_PASS, multipv: 1 }, 2);
  return r && r.lines[0] ? lineEv(r.lines[0]) : null;
}
// «!» имеет смысл только там, где ход надо было найти: не единственный возможный, не простое взятие
function worthGreat(d, i) {
  const m = d.mv[i];
  if (new Chess(d.fens[i]).moves().length < 2) return false;
  if (i && d.mv[i - 1].captured && d.mv[i - 1].to === m.to) return false;
  if (!m.captured) return true;
  const recaptured = new Chess(d.fens[i + 1]).moves({ verbose: true }).some(x => x.to === m.to && x.captured);
  return recaptured && VAL[m.captured] < VAL[m.piece];
}
// задача годится, только если верных ходов мало
const clearBest = (an, played) => Object.keys(an.moves).filter(u => u !== played && judge(an.moves[u], an.moves[an.best]) === 'ok').length <= 2;
// партия уже решена: шансов почти не было или они почти все остались
const decided = (best, ev) => wp(best.cp) < .1 || wp(ev.cp) > .9;

/* ---------- одна партия: 'done', 'stop' (прервали) или 'engine' (движок не ответил) ---------- */
async function analyzeGame(g, job, eng) {
  const d = replayGame(g), { fens, mv } = d, n = mv.length, me = g.me;
  // партии с ботом только размечаются: задачи и ошибки из них записаны ещё во время игры
  const study = g.src !== 'bot';
  if (!job.part || job.part.id !== g.id || job.part.ev.length !== n + 1) job.part = { id: g.id, ev: new Array(n + 1).fill(null) };
  const ev = job.part.ev, halt = () => job.stopped(g.id);
  eng.reset();
  // с конца: движок помнит продолжение, и оценки соседних позиций меньше расходятся
  for (let i = n; i >= 0; i--) {
    if (ev[i]) continue;
    if (halt()) return 'stop';
    const e = await evalPos(eng, fens[i]);
    if (!e) return 'engine';
    ev[i] = e;
    job.progress(ev.filter(Boolean).length, n + 1);
  }

  const mine = i => mv[i].color === me, after = i => flipEv(ev[i + 1]);
  const tags = [], loss = [], mm = {}, deep = {};
  const judgePly = (i, best, played) => {
    const isBest = mv[i].u === best.u;
    loss[i] = isBest ? 0 : Math.max(0, wp(best.cp) - wp(played.cp));
    tags[i] = gradeOf(loss[i], isBest);
    if (!isBest && missedMate(best, played)) mm[i] = best.mate; else delete mm[i];
  };
  for (let i = 0; i < n; i++) {
    judgePly(i, ev[i], after(i));
    if (/#$/.test(mv[i].san)) { tags[i] = 'best'; loss[i] = 0; delete mm[i]; }
  }

  job.progress(n + 1, n + 1, 'check');
  // свои подозрительные ходы перепроверяются глубже: лучший и сыгранный на одной глубине
  const sus = [...Array(n).keys()].filter(i => mine(i) && (loss[i] >= .1 || mm[i]))
    .sort((a, b) => (mm[b] ? 1 : loss[b]) - (mm[a] ? 1 : loss[a])).slice(0, 12);
  for (const i of sus) {
    if (halt()) return 'stop';
    const top = await eng.ask(fens[i], { depth: D_CHECK, multipv: 1 }, 2);
    if (!top || !top.lines[0]) return 'engine';
    const best = lineEv(top.lines[0]);
    let played = best;
    if (best.u !== mv[i].u) {
      const r = await eng.ask(fens[i], { depth: D_CHECK, moves: [mv[i].u] }, 2);
      if (!r || !r.lines[0]) return 'engine';
      played = lineEv(r.lines[0]);
    }
    judgePly(i, best, played);
    deep[i] = { best: best.u, bcp: best.cp, bm: best.mate, bpv: best.pv.slice(0, 6), cp: played.cp, mate: played.mate, pv: played.pv.slice(0, 8) };
  }

  // «Упустил»: соперник ошибся, я не наказал, но хуже, чем до его ошибки, не стал
  for (let i = 1; i < n; i++) {
    if (!mine(i) || (tags[i] !== 'mist' && tags[i] !== 'blun') || loss[i - 1] <= .1) continue;
    const before = 1 - wp(ev[i - 1].cp), now = wp(deep[i] ? deep[i].cp : after(i).cp);
    if (now >= before - .02) tags[i] = 'miss';
  }

  // «!»: лучший ход, при котором любой другой уже ошибка
  for (let i = 0; i < n; i++) {
    if (!mine(i) || tags[i] !== 'best' || !worthGreat(d, i)) continue;
    if (halt()) return 'stop';
    const r = await eng.ask(fens[i], { depth: D_PASS - 1, multipv: 2 }, 2);
    if (!r) return 'engine';
    const [a, b] = r.lines;
    // не отмечаем, если партия и без этого хода решена
    if (a && b && a.u === mv[i].u && wp(a.cp) - wp(b.cp) > .1 && wp(a.cp) > .1 && wp(b.cp) < .9) tags[i] = 'great';
  }

  const book = bookOf(me), bk = [];
  for (let i = 0; i < Math.min(n, 30); i++) {
    if (book.has(fkey(fens[i]) + ' ' + mv[i].u) && (mine(i) || loss[i] <= .1)) bk.push(i);
  }
  // пока дебюты включены, ходы из репертуара ошибками не считаются
  const excused = i => S.set.debuts && bk.includes(i);

  const again = Array.isArray(g.bad), spent = spentOf(g);
  const ctx = i => ({ fen: fens[i], played: mv[i].u, playedSan: mv[i].san, last: i ? mv[i - 1].u : null, moveNo: +fens[i].split(' ')[5], src: { type: g.src, label: g.opp, game: g.id }, time: spent[i], once: again, at: g.at, grade: tags[i] });

  // задачи: не больше двух на партию, сначала потери от 0.20, если таких нет, от 0.10
  const bad = [], score = i => mm[i] === 1 ? 1 : loss[i];
  const cands = Object.keys(deep).map(Number).filter(i => study && !excused(i) && score(i) >= .1 &&
    (mm[i] === 1 || !decided({ cp: deep[i].bcp }, { cp: deep[i].cp }))).sort((a, b) => score(b) - score(a));
  let tried = 0;
  for (const group of [cands.filter(i => score(i) >= .2), cands.filter(i => score(i) < .2)]) {
    if (bad.length) break;
    for (const i of group) {
      if (bad.length >= 2 || tried >= 4) break;
      if (halt()) return 'stop';
      tried++;
      const an = await analyzePos(fens[i], mv[i].u, 2, D_PUZ, eng);
      if (!an) return 'engine';
      const best = an.moves[an.best], p = an.moves[mv[i].u];
      if (!p || an.best === mv[i].u) continue;
      const missed = missedMate(best, p), mate1 = missed && best.mate === 1;
      if (!mate1 && (wp(best.cp) - wp(p.cp) < .1 || decided(best, p))) continue;
      if (!missed && !clearBest(an, mv[i].u)) continue;
      const id = bankAdd({ ...ctx(i), kind: missed ? 'mate' : 'blunder', an });
      if (!bad.includes(id)) bad.push(id);
    }
  }
  // все ошибки, и без задач тоже: пригодятся для статистики и диагноза
  for (let i = 0; i < n; i++) {
    if (!study || !mine(i) || excused(i) || !(mm[i] || ['mist', 'blun', 'miss'].includes(tags[i]))) continue;
    const x = deep[i];
    mistakeAdd({ ...ctx(i), kind: mm[i] ? 'mate' : 'blunder', depth: x ? D_CHECK : D_PASS,
      before: x ? { cp: x.bcp, mate: x.bm, pv: x.bpv } : evOf(ev[i]),
      after: x ? { cp: x.cp, mate: x.mate, pv: x.pv } : { ...after(i), pv: [mv[i].u, ...ev[i + 1].pv] } }, bad.find(id => S.bank[id] && S.bank[id].key === fkey(fens[i])) || null);
  }

  // позиции для «Под боем»: несколько из партии, где что-то висит
  const spots = [...Array(n).keys()].filter(i => study && i >= 8 && mine(i)).sort(() => Math.random() - .5).slice(0, 8);
  spots.filter(i => hanging(fens[i], me).length || hanging(fens[i], other(me)).length).slice(0, 4).forEach(i => poolAdd(fens[i], mv[i - 1].u, g.at));

  g.scan = { v: SCAN_V, d: D_PASS, at: Date.now(), ev: ev.map(e => [e.cp, e.mate, e.u]), tags, loss: loss.map(x => Math.round(x * 1000) / 1000), mm, deep, bk };
  // задачи прошлого разбора остаются за партией
  if (study) g.bad = [...new Set([...(again ? g.bad : []), ...bad])];
  g.fin = fens[n].split(' ')[0];
  delete g.err;
  addGame(g);
  return 'done';
}

/* ---------- очередь: сначала открытая пользователем, потом свежие ---------- */
const Scan = {
  running: false, cur: null, pos: 0, of: 0, stage: '', done: 0, front: [], part: null, onchange: null,
  engine: () => BgEng.fail ? Eng : BgEng,
  waiting: g => g.src !== 'bot' && !g.scan && !g.err,
  left() { return S.games.filter(this.waiting).length; },
  next() {
    while (this.front.length) {
      const g = gameById(this.front[0]);
      if (g && !g.scan && !g.err) return g;
      this.front.shift();
    }
    return S.games.filter(this.waiting).reduce((a, g) => !a || g.at > a.at ? g : a, null);
  },
  // разобрать эту партию раньше остальных; для партий с ботом это единственный способ
  request(id) {
    const g = gameById(id);
    if (!g || g.scan) return;
    delete g.err;
    this.front = [id, ...this.front.filter(x => x !== id)];
    this.kick();
  },
  kick() { if (!this.running && !document.hidden) this.run(); },
  stopped(id) { return document.hidden || (this.front.length > 0 && this.front[0] !== id); },
  progress(pos, of, stage = 'pass') { this.pos = pos; this.of = of; this.stage = stage; this.emit('progress', this.cur); },
  emit(type, id) { if (this.onchange) this.onchange(type, id); },
  async run() {
    this.running = true; this.done = 0;
    for (;;) {
      if (document.hidden) break;
      const g = this.next();
      if (!g) break;
      const eng = this.engine();
      this.cur = g.id; this.pos = 0; this.of = g.moves.length + 1; this.stage = 'pass';
      this.emit('start', g.id);
      let r;
      try { r = await analyzeGame(g, this, eng); }
      catch (e) {
        console.error('scan', e);
        g.err = e.message || 'не получилось';
        addGame(g);
        r = 'done';
      }
      this.cur = null;
      // свой поток движка не запустился: пробуем общий, и только если не идёт и он, останавливаемся
      if (r === 'engine' && this.engine() === eng) break;
      if (r === 'done') { this.done++; this.part = null; save(); }
      this.emit('game', g.id);
    }
    this.cur = null; this.running = false;
    BgEng.stop();
    this.emit('idle');
  }
};
document.addEventListener('visibilitychange', () => { if (!document.hidden) Scan.kick(); });
