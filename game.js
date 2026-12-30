'use strict';
/* Игра: соперник-новичок или движок, страховка от зевков, часы, сдача. Зевки и упущенные маты всегда уходят в банк. */
const LEVELS = [
  { name: 'Новичок', bot: { see: .4, care: .22, mate: .5, noise: 110 } },
  { name: 'Любитель', bot: { see: .8, care: .68, mate: .75, noise: 50 } },
  { name: 'Внимательный', bot: { see: .92, care: .88, mate: .95, noise: 25 } },
  { name: 'Движок: крепкий', eng: { depth: 5, multipv: 4, t: 40 } },
  { name: 'Движок: сильный', eng: { movetime: 1200 } }
];
const CLOCKS = [[0, 'Без часов'], [300, '5 мин'], [600, '10 мин'], [1800, '30 мин']];
const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);
const THINK = 'Чем он грозит? Есть у тебя шах или взятие? Кто бьёт поле, куда идёшь?';
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- соперник-новичок: ходит осмысленно, но часть угроз просто не замечает ---------- */
function positional(m, ply) {
  const home = m.color === 'w' ? '1' : '8';
  let s = 0;
  if (ply < 24) {
    if ((m.piece === 'n' || m.piece === 'b') && m.from[1] === home) s += 30;
    if (m.piece === 'p' && 'de'.includes(m.from[0]) && Math.abs(m.to[1] - m.from[1]) === 2) s += 30;
    else if (m.piece === 'p' && 'cde'.includes(m.from[0])) s += 12;
    if (m.flags.includes('k') || m.flags.includes('q')) s += 50;
    else if (m.piece === 'k') s -= 45;
    if (m.piece === 'q') s -= 20;
    if (m.piece === 'r') s -= 15;
    if (m.piece === 'p' && 'ah'.includes(m.from[0])) s -= 8;
    if (m.piece === 'n' && 'ah'.includes(m.to[0])) s -= 15;
  }
  if ('de'.includes(m.to[0]) && (m.to[1] === '4' || m.to[1] === '5')) s += 10;
  return s;
}
function botMove(fen, P, rnd = Math.random) {
  const c = new Chess(fen), me = c.turn(), a = fenBoard(fen), moves = c.moves({ verbose: true });
  if (!moves.length) return null;
  const blind = new Set(); // чужие фигуры, которых бот в этот ход «не видит»; дальнобойные чаще
  for (let q = 0; q < 64; q++) {
    const p = a[q];
    if (!p || (p === p.toUpperCase() ? 'w' : 'b') === me) continue;
    if (rnd() > ('bqr'.includes(p.toLowerCase()) ? P.see - .12 : P.see)) blind.add(sq(q));
  }
  const ply = (+fen.split(' ')[5] - 1) * 2 + (me === 'b' ? 1 : 0);
  const careOthers = rnd() < P.care; // вспомнил ли про остальные свои фигуры под боем
  let best = null, bestScore = -1e9;
  for (const m of moves) {
    c.move(m);
    let s = rnd() * P.noise;
    if (c.in_checkmate()) s += rnd() < P.mate ? 1e6 : 40;
    else {
      if (c.in_stalemate()) s -= 300;
      let risk = 0;
      for (const cap of c.moves({ verbose: true })) {
        if (!cap.captured || blind.has(cap.from) || (cap.to !== m.to && !careOthers)) continue;
        c.move(cap);
        risk = Math.max(risk, VAL[cap.captured] - capSearch(c, 2).v);
        c.undo();
      }
      s -= risk * 100;
      if (m.captured) s += VAL[m.captured] * 100 + 15;
      if (m.promotion) s += m.promotion === 'q' ? 700 : -100;
      if (c.in_check()) s += 30;
      s += positional(m, ply);
    }
    c.undo();
    if (s > bestScore) { bestScore = s; best = m; }
  }
  return uciOf(best);
}
function choice(res, t) {
  const l = res.lines;
  if (!l.length || !t) return res.best;
  const top = Math.max(...l.map(x => x.cp)), w = l.map(x => Math.exp((x.cp - top) / t));
  let z = Math.random() * w.reduce((x, y) => x + y, 0);
  for (let i = 0; i < l.length; i++) if ((z -= w[i]) <= 0) return l[i].u;
  return res.best;
}

/* ---------- партия ---------- */
const G = { tok: 0, busy: '', sel: null, promo: null, confirm: null, pre: { fen: '', p: null }, anim: null, hintU: null, last: Date.now(), turnClock: null };
let gc = null, gck = null;
function chessNow() {
  const k = S.g.id + ' ' + S.g.moves.join(' ');
  if (k !== gck) { gc = new Chess(); S.g.moves.forEach(m => gc.move(m)); gck = k; }
  return gc;
}
function lastUci() {
  const h = chessNow().history({ verbose: true });
  return h.length ? uciOf(h[h.length - 1]) : null;
}
function pushMove(u) {
  const g = S.g, c = chessNow(), color = c.turn(), r = c.move(uo(u));
  if (r) {
    g.moves.push(r.san); gck = g.id + ' ' + g.moves.join(' ');
    if (g.clock) { g.clk = g.clk || []; g.clk[g.moves.length - 1] = Math.max(0, Math.round(g.clock[color] / 1000)); }
  }
  return r;
}
const userMoves = g => { let n = 0; for (let i = g.base; i < g.moves.length; i++) if ((i % 2 ? 'b' : 'w') === g.me) n++; return n; };
function newSpar(moves = [], me = null) {
  abandonCurrent();
  G.tok++; G.busy = ''; G.sel = G.promo = G.confirm = G.anim = null;
  me = me || (S.set.color === 'r' ? pick(['w', 'b']) : S.set.color);
  const ms = S.set.clock * 1000;
  S.g = { id: 'g' + Date.now().toString(36), started: Date.now(), me, moves: moves.slice(), base: moves.length, level: S.set.level, clock: ms ? { init: S.set.clock, w: ms, b: ms } : null, warn: null, over: null, bad: [], hint: 0, msg: '', counted: false };
  save();
  turnG();
}
function turnG() {
  const g = S.g, c = chessNow();
  if (c.game_over()) return finishG();
  if (c.turn() !== g.me) return botTurnG();
  G.busy = ''; G.last = Date.now();
  G.turnClock = g.clock ? g.clock[g.me] : null;
  if (g.moves.length > g.base + 1 && (Math.random() < .3 || hanging(c.fen(), g.me).length)) poolAdd(c.fen(), lastUci());
  prepare();
  save(); render();
}
// пока ты думаешь, движок оценивает позицию
function prepare() {
  const f = chessNow().fen();
  if (G.pre.fen !== f) G.pre = { fen: f, p: Eng.ask(f, { depth: D_GUARD }, 1) };
  return G.pre.p;
}
async function botTurnG(forced) {
  const g = S.g, tok = G.tok, L = LEVELS[g.level], fen = chessNow().fen(), t0 = Date.now();
  G.busy = 'think'; G.sel = null; render();
  let u = forced;
  if (!u && L.bot) {
    await sleep(60);
    if (tok !== G.tok) return;
    u = botMove(fen, L.bot);
  } else if (!u) {
    const early = g.moves.length < 8;
    const r = await Eng.ask(fen, L.eng.movetime ? { movetime: L.eng.movetime } : { depth: early ? 8 : L.eng.depth, multipv: early ? 3 : L.eng.multipv }, 1);
    if (tok !== G.tok) return;
    if (!r) { G.busy = ''; return render(); }
    u = choice(r, early && !L.eng.movetime ? 25 : L.eng.t);
  }
  await sleep(Math.max(0, 500 - (Date.now() - t0)));
  if (tok !== G.tok) return;
  if (g.clock && g.moves.length > g.base) {
    const c = chessNow().turn();
    g.clock[c] = Math.max(0, g.clock[c] - (1 + Math.random() * 5) * g.clock.init / 600 * 1000);
    if (!g.clock[c]) return finishG('flag');
  }
  pushMove(u);
  G.anim = u;
  turnG();
}
function afterCheck() { if (chessNow().game_over()) return finishG(); return botTurnG(); }
async function userMove(m) {
  const g = S.g, tok = G.tok, before = chessNow().fen(), prep = prepare(), lastBefore = lastUci(), u = uciOf(m);
  const mv = pushMove(u);
  if (!mv) return;
  G.anim = u; G.busy = 'check'; g.msg = ''; g.hint = 0; save(); render();
  const c = chessNow();
  if (c.in_checkmate()) return finishG();
  const res = await prep;
  if (tok !== G.tok) return;
  let top = res && res.lines[0];
  if (!top || u === top.u) return afterCheck();
  const evalAfter = async depth => {
    if (c.game_over()) return { cp: 0, mate: null, pv: [u] };
    const r = await Eng.ask(c.fen(), { depth }, 0), l = r && r.lines[0];
    return l ? { cp: -l.cp, mate: l.mate === null ? null : -l.mate, pv: [u, ...l.pv] } : null;
  };
  let ev = await evalAfter(D_GUARD);
  if (tok !== G.tok) return;
  if (!ev) return afterCheck();
  let kind = missedMate(top, ev) ? 'mate' : isBlunder(top, ev) ? 'blunder' : null;
  if (kind === 'blunder' && wp(top.cp) - wp(ev.cp) < 0.35) { // пограничный случай: перепроверка глубже
    const again = await Eng.ask(before, { depth: D_GUARD + 3 }, 0);
    ev = await evalAfter(D_GUARD + 2);
    if (tok !== G.tok) return;
    top = (again && again.lines[0]) || top;
    if (!ev || u === top.u || !isBlunder(top, ev)) kind = null;
  }
  if (!kind) return afterCheck();
  const spent = g.clock && typeof G.turnClock === 'number' ? Math.round((G.turnClock - g.clock[g.me]) / 1000) : null;
  const id = bankAdd({ fen: before, played: u, playedSan: mv.san, kind, last: lastBefore, moveNo: ((g.moves.length - 1) >> 1) + 1, src: { type: 'bot', label: 'Игра в тренажёре', game: g.id }, before: evOf(top), after: ev, depth: D_GUARD, time: spent });
  Fx.buzz([60, 40, 90]);
  if (!g.bad.includes(id)) g.bad.push(id);
  deepen(id);
  if (!S.set.guard) { save(); return afterCheck(); }
  g.warn = kind === 'mate' ? { kind, n: top.mate, u } : { kind, u, before, reply: ev.pv[1], shown: false };
  G.busy = ''; save(); render();
}
function takeBack() {
  const g = S.g;
  g.moves.pop(); gck = null; g.warn = null; G.sel = null; g.msg = THINK; G.last = Date.now();
  prepare(); save(); render();
}
function keepMove() {
  const g = S.g, w = g.warn;
  g.warn = null;
  if (chessNow().game_over()) return finishG();
  botTurnG(w.kind === 'blunder' && !LEVELS[g.level].bot ? w.reply : null);
}
function undoG() {
  const g = S.g;
  if (G.busy || g.warn || g.over) return;
  if (chessNow().turn() !== g.me || g.moves.length - 2 < g.base) { g.msg = 'Возвращать нечего.'; return render(); }
  g.moves.length -= 2; gck = null; G.sel = G.promo = null; g.hint = 0; g.msg = 'Ход возвращён.';
  prepare(); save(); render();
}
async function hintG() {
  const g = S.g;
  if (G.busy || g.warn || g.over) return;
  const tok = G.tok, f = chessNow().fen();
  g.msg = 'Думаю над подсказкой…'; render();
  const res = await prepare();
  if (tok !== G.tok || f !== chessNow().fen()) return;
  if (!res) { g.msg = 'Подсказки нет: движок не запустился.'; return render(); }
  g.hint = Math.min(2, g.hint + 1); G.sel = null; G.hintU = res.best;
  g.msg = g.hint === 1 ? 'Ходи этой фигурой. Ещё раз: покажу поле.' : 'Ход: ' + words(f, res.best) + '.';
  render();
}
function countGame(g, result) {
  S.st.games++; S.st.bad += g.bad.length;
  if (result === 'win') S.st.wins++;
  if (result === 'abandoned') S.st.abandoned++;
  addGame({ id: g.id, at: g.started, end: Date.now(), src: 'bot', mode: 'chess', size: 8, me: g.me, level: LEVELS[g.level].name, opp: `Бот: ${LEVELS[g.level].name}`, clock: g.clock ? g.clock.init : 0, result, moves: g.moves.slice(), clk: g.clk || null, base: g.base, bad: g.bad.slice() });
}
function abandonCurrent() {
  const g = S.g;
  if (g && !g.over && !g.counted && userMoves(g) >= 1) { g.counted = true; countGame(g, 'abandoned'); }
}
function finishG(how) {
  const g = S.g, c = chessNow();
  G.busy = ''; g.warn = null; G.sel = G.promo = G.confirm = null;
  if (!g.over) {
    let r, msg, result;
    if (how === 'resign') { r = g.me === 'w' ? '0-1' : '1-0'; msg = 'Ты сдался.'; result = 'resigned'; }
    else if (how === 'flag') {
      const me = !g.clock[g.me];
      r = (me ? g.me : other(g.me)) === 'w' ? '0-1' : '1-0'; msg = me ? 'Время вышло: поражение.' : 'У соперника вышло время: ты выиграл.'; result = me ? 'loss' : 'win';
    } else if (c.in_checkmate()) {
      const win = c.turn() !== g.me;
      r = c.turn() === 'w' ? '0-1' : '1-0'; msg = win ? 'Мат! Ты выиграл.' : 'Тебе мат.'; result = win ? 'win' : 'loss';
    } else {
      r = '1/2-1/2'; result = 'draw';
      msg = c.in_stalemate() ? 'Пат, ничья.' : c.insufficient_material() ? 'Ничья: нечем матовать.' : c.in_threefold_repetition() ? 'Ничья: три повторения.' : 'Ничья.';
    }
    g.over = { r, msg, result };
  }
  if (!g.counted) { g.counted = true; countGame(g, g.over.result || 'draw'); }
  save(); render();
}
function moveList(ms, from = 0) {
  return ms.map((m, i) => (i % 2 ? '' : (i / 2 + 1) + '. ') + m).slice(from).join(' ');
}
const hms = s => `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
function pgnText() {
  const g = S.g, bot = `Бот (${LEVELS[g.level].name})`, r = g.over ? g.over.r : '*', me = S.set.nick || 'Игрок';
  const body = g.moves.map((m, i) => (i % 2 ? '' : (i / 2 + 1) + '. ') + m + (g.clk && g.clk[i] !== undefined ? ` {[%clk ${hms(g.clk[i])}]}` : '')).join(' ');
  return `[Event "Тренажёр"]\n[White "${g.me === 'w' ? me : bot}"]\n[Black "${g.me === 'b' ? me : bot}"]\n${g.clock ? `[TimeControl "${g.clock.init}"]\n` : ''}[Result "${r}"]\n\n${body} ${r}`;
}
function copyText(t, okText) {
  const manual = () => { const el = Sheet.show('<h2>Скопируй текст</h2><textarea readonly aria-label="Текст партии"></textarea><button class="btn" data-sheet="close">Закрыть</button>'); const a = el.querySelector('textarea'); a.value = t; a.select(); };
  try { navigator.clipboard.writeText(t).then(() => toast(okText), manual); } catch (e) { manual(); }
}
const copyPgn = () => copyText(pgnText(), 'Партия скопирована.');
function tapG(q) {
  const g = S.g;
  if (!g || G.busy || g.warn || g.over || G.confirm || chessNow().turn() !== g.me) return;
  g.hint = 0; g.msg = '';
  const m = choose(G, chessNow(), q);
  if (m) return userMove(m);
  render();
}

/* ---------- часы ---------- */
const mmss = ms => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function renderPlayers() {
  const g = S.g, top = $('pltop'), bot = $('plbot');
  const turn = g.over ? null : chessNow().turn(), name = LEVELS[g.level].name;
  const clk = c => g.clock ? `<span class="clk${turn === c ? ' run' : ''}" data-clk="${c}">${mmss(g.clock[c])}</span>` : '';
  top.hidden = bot.hidden = false;
  top.innerHTML = `<span class="ava">${name[0]}</span><span class="who">${name}</span>${clk(other(g.me))}`;
  bot.innerHTML = `<span class="ava me">Т</span><span class="who">Ты</span>${clk(g.me)}`;
}
function tick() {
  const now = Date.now(), dt = now - G.last;
  G.last = now;
  const g = S.g;
  if (S.ui.mode !== 'G' || document.hidden || Sheet.open || !g || !g.clock || g.over || g.warn || G.busy || G.confirm || g.moves.length <= g.base || chessNow().turn() !== g.me) return;
  g.clock[g.me] = Math.max(0, g.clock[g.me] - Math.min(dt, 1000));
  const el = document.querySelector(`[data-clk="${g.me}"]`);
  if (el) el.textContent = mmss(g.clock[g.me]);
  if (!g.clock[g.me]) finishG('flag');
}

function renderG() {
  const g = S.g;
  if (!g || S.ui.mode !== 'G') return;
  const c = chessNow(), w = g.warn, h = c.history({ verbose: true }), lm = h[h.length - 1];
  const o = { a: boardOf(c), flip: g.me === 'b', last: lm ? [num(lm.from), num(lm.to)] : [], check: checkSq(c), sel: G.sel, dots: dotsOf(c, G.sel), arrows: [] };
  if (lm && lm.color !== g.me && !g.over && !G.sel) o.arrows.push([num(lm.from), num(lm.to), 'opp']);
  if (g.hint && G.hintU) o.marks = Object.fromEntries(ends(G.hintU).slice(0, g.hint).map(q => [q, 'hint']));
  if (w && w.shown && w.reply) o.arrows = [[...ends(w.reply), 'bad']];
  if (w && w.kind === 'blunder' && w.u) o.glyph = [ends(w.u)[1], '??', 'bad'];
  if (G.anim) { o.anim = animOf(G.anim, o.a); G.anim = null; }
  draw(o);
  header('Игра с ботом', `${LEVELS[g.level].name}, ${g.clock ? `часы ${g.clock.init / 60} мин` : 'без часов'}, ${S.set.guard ? 'страховка включена' : 'без страховки'}`);
  renderPlayers();
  const st = S.st, from = Math.max(0, g.moves.length - 12) & ~1;
  const info = `<span class="moves">${esc((from ? '… ' : '') + moveList(g.moves, from))}</span>${st.games ? `<br>Партий: ${st.games}, побед: ${st.wins}, зевков на партию: ${(st.bad / st.games).toFixed(1).replace('.', ',')}` : ''}`;
  if (G.confirm) {
    const res = G.confirm === 'resign';
    return out(res ? 'Зевки сохранятся в задачах.' : 'Эта партия уйдёт в статистику как брошенная, зевки останутся в задачах.', '', [['gyes', res ? 'Сдаться' : 'Начать новую', 'warn row'], ['gno', 'Нет', 'row']], { sheet: true, title: res ? 'Сдаться?' : 'Прервать партию?', icon: ['info', '?'] });
  }
  if (w) {
    if (w.kind === 'blunder') {
      const msg = w.shown && w.reply ? `Он может ответить так: ${words(c.fen(), w.reply)}. Что это: шах, взятие или угроза?` : 'Сначала сам найди, чем он накажет.';
      return out(msg, '', [['gtake', 'Вернуть ход', 'main']].concat(w.shown || !w.reply ? [] : [['gshow', 'Показать']], [['gkeep', 'Оставить']]), { sheet: true, icon: ['bad', '??'], title: 'Стоп, это зевок', sub: cap1(words(w.before || c.fen(), w.u)) });
    }
    return out('Позиция уже в задачах.', '', [['gtake', 'Вернуть и найти', 'main'], ['gkeep', 'Дальше', 'row']], { sheet: true, icon: ['warn', '!'], title: `У тебя был мат в ${w.n}` });
  }
  if (g.over) {
    const n = g.bad.length, res = g.over.result;
    const ic = res === 'win' ? ['ok', '1'] : res === 'draw' ? ['info', '½'] : ['bad', '0'];
    return out(n ? `Зевков и упущенных матов: ${n}, они уже в задачах.` : 'Без зевков.', info,
      [['gnew', 'Новая партия', 'main']].concat(n ? [['grev', `Разобрать (${n})`]] : [], [['gcopy', 'Копировать']]), { sheet: true, icon: ic, title: g.over.msg });
  }
  let msg = G.busy === 'check' ? 'Проверяю ход…' : G.busy ? 'Соперник думает…'
    : g.msg || (lm && lm.color !== g.me ? `Его ход: ${words(prevFen(c), uciOf(lm))}. Твой ход.` : 'Твой ход.');
  if (Eng.fail) msg += ' Страховка и подсказки не работают: движок не запустился.';
  if (G.promo) return out('В кого превратить пешку?', info, PROMO);
  out(msg, info, [], { tools: [['ghint', 'Подсказка', 'bulb'], ['gundo', 'Вернуть', 'undo'], ['gres', 'Сдаться', 'flag'], ['gnew', 'Новая', 'plus'], ['gcopy', 'Копировать', 'copy']] });
}
function prevFen(c) { c.undo(); const f = c.fen(); gck = null; return f; }
function clickG(a) {
  const g = S.g;
  if (a === 'gnew') {
    if (g && !g.over && userMoves(g) >= 1) { G.confirm = 'new'; return render(); }
    return go('setup');
  }
  if (a === 'gres') { if (userMoves(g) < 1) { g.msg = 'Партия ещё не началась.'; return render(); } G.confirm = 'resign'; return render(); }
  if (a === 'gno') { G.confirm = null; G.last = Date.now(); return render(); }
  if (a === 'gyes') {
    const what = G.confirm;
    G.confirm = null;
    if (what === 'resign') { G.tok++; return finishG('resign'); }
    return go('setup');
  }
  if (a === 'gtake') takeBack();
  else if (a === 'gshow') { g.warn.shown = true; render(); }
  else if (a === 'gkeep') keepMove();
  else if (a === 'ghint') hintG();
  else if (a === 'gundo') undoG();
  else if (a === 'gcopy') copyPgn();
  else if (a === 'grev') openQueue(g.bad);
  else if (G.promo) { const m = G.promo.find(x => x.promotion === a[1]); G.promo = null; G.sel = null; if (m) userMove(m); }
}
