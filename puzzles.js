'use strict';
/* Задачи: встроенные и из банка ошибок, повторения, показ по ходам. Ответ открывается только после попытки. */
let Z = null, zTok = 0, zOnly = null;
const sideWord = fen => turnOf(fen) === 'w' ? 'Ход белых.' : 'Ход чёрных.';
const dm = t => { const d = new Date(t); return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`; };

function titleOf(it) {
  if (it.title) return it.title;
  return it.kind === 'mate' ? 'Упущен мат' : 'Зевок';
}
function sourceOf(it) {
  if (it.src && it.src.type === 'coach') return 'Задача от тренера';
  const who = it.src && (it.src.type === 'pgn' || it.src.type === 'cc') ? `Партия с ${it.src.label}` : 'Игра с ботом';
  return `${who}, ${dm(it.at)}${it.moveNo ? `, ${it.moveNo}-й ход` : ''}`;
}
function pzGet(id) {
  const it = S.bank[id];
  if (!it) return null;
  return { id, title: titleOf(it), source: sourceOf(it), fen: it.fen, type: it.kind === 'mate' || it.kind === 'keep' ? it.kind : undefined, played: it.played, also: it.also || [], last: it.last, lastTo: it.lastTo, an: it.an, why: it.why || '', ask: it.ask || '', mate: it.mate, moveNo: it.moveNo, coach: it.src && it.src.type === 'coach', item: it };
}

/* ---------- очередь: сначала повторения, потом новые (свежие ошибки выше), потом остальные ---------- */
const pzIds = () => Object.values(S.bank).filter(it => !it.off && !it.deleted).sort((a, b) => b.at - a.at).map(it => it.id);
function pzRank(id) {
  const r = S.rv[id];
  if (!r) return 1;
  if (r.stage === 3 || r.stage === null) return 3;
  return r.due <= dayStr() ? 0 : 2;
}
const queue = () => pzIds().map((id, i) => ({ id, i, r: pzRank(id) })).sort((a, b) => a.r - b.r || a.i - b.i).map(x => x.id);
const dueIds = () => queue().filter(id => pzRank(id) < 2);
const liveTask = id => !!S.bank[id] && !S.bank[id].off && !S.bank[id].deleted;
const curList = () => { const l = zOnly && zOnly.filter(liveTask); return l && l.length ? l : queue(); };

/* ---------- разбор позиций банка в фоне ---------- */
const deepening = {};
function deepen(id, prio = 2) {
  const it = S.bank[id];
  if (!it || (it.an && (!it.played || it.an.moves[it.played]))) return Promise.resolve();
  if (deepening[id] && prio >= deepening[id].prio) return deepening[id].p;
  const rec = { prio };
  deepening[id] = rec;
  rec.p = analyzePos(it.fen, it.played, prio).then(an => {
    if (deepening[id] === rec) delete deepening[id];
    const cur = S.bank[id];
    if (!an || !cur || cur.an) return;
    cur.an = an; cur.up = Date.now();
    touch('tasks', id);
    const best = an.moves[an.best], p = cur.played && an.moves[cur.played];
    if (p) {
      // глубокий разбор не подтвердил ошибку: задачу не показываем
      cur.off = !cur.also.length && !missedMate(best, p) && wp(best.cp) - wp(p.cp) < 0.07;
      if (missedMate(best, p)) cur.kind = 'mate';
    }
    save();
    if (S.ui.mode === 'Z' && Z && Z.id === id && !Z.busy && !Z.show) renderZ();
    else if (S.ui.screen === 'today') render();
  });
  return rec.p;
}
function deepenAll() { Object.values(S.bank).filter(it => !it.an && !it.off && !it.deleted).forEach(it => deepen(it.id)); }

/* ---------- ход задачи ---------- */
function openPz(id) {
  zTok++;
  const p = liveTask(id) ? pzGet(id) : null;
  if (!p) { const q = curList(); if (!q.length) { Z = null; return; } return openPz(q[0]); }
  Z = { id, fen: p.fen, sel: null, promo: null, tries: 0, failed: false, done: false, show: null, msg: '', busy: false, mate: null, replay: null, tried: null, user: null, anim: null };
  S.z = id;
  let tree = p.mate && Object.keys(p.mate).length ? p.mate : null;
  if (!tree && p.type === 'mate' && p.an && p.an.moves[p.an.best].mate <= 2) { const t = mateTree(p.fen); if (Object.keys(t).length) tree = t; }
  if (tree) Z.mate = { tree, first: null, cur: null, left: [] };
  if (!p.an) deepen(id, 0);
  save(); renderZ();
}
function openQueue(ids) {
  zOnly = ids.slice();
  zTok++; Z = null; S.z = curList()[0] || null;
  go('puzzle');
}
function nextPz() {
  const q = curList();
  if (!q.length) return;
  const i = q.indexOf(Z.id);
  if (zOnly && zOnly.includes(Z.id)) return openPz(q[(i + 1) % q.length]);
  // очередь пересортирована после ответа: берём первую не решённую, кроме текущей
  openPz(q.find(id => id !== Z.id && pzRank(id) < 2) || q[(i + 1) % q.length]);
}
function tapZ(q) {
  if (!Z || Z.done || Z.busy || Z.show || Z.replay) return;
  const m = choose(Z, new Chess(Z.fen), q);
  if (m) return pzAnswer(m);
  renderZ();
}
function markFail(p) { if (!Z.failed) { Z.failed = true; rvResult(p.id, false); } }
function acceptedMoves(p) {
  const best = p.an.moves[p.an.best];
  return Object.keys(p.an.moves).filter(u => u !== p.played && !p.also.includes(u) && judge(p.an.moves[u], best, p.type) === 'ok').sort((a, b) => p.an.moves[b].cp - p.an.moves[a].cp);
}
// что даёт ход: только то, что следует из линии движка
function describeGood(fen, ev) {
  if (ev.mate > 0) return `Это форсированный мат в ${ev.mate}.`;
  const s = swing(fen, ev.pv);
  return `${s.v > 0 ? `По линии движка ${swingText(s)}. ` : ''}Оценка для тебя: ${fmtEv(ev)}.`;
}
// чем наказан ход
function describeBad(fen, u, ev) {
  const after = fenAfter(fen, u), reply = ev.pv[1];
  let t = reply ? `Он ответит: ${words(after, reply)}. ` : '';
  if (ev.mate < 0) return t + `Это мат в ${-ev.mate} тебе.`;
  const s = swing(fen, ev.pv);
  return t + (s.v < 0 ? `По линии движка ${swingText(s)}. ` : 'Материал сразу не теряется, но позиция хуже. ') + `Оценка после хода: ${fmtEv(ev)}.`;
}
function repeatNote(id) {
  const r = S.rv[id];
  return r && r.stage !== null && r.stage < 3 && r.due ? ` Повторим ${r.due.slice(8)}.${r.due.slice(5, 7)}.` : '';
}
async function evalAnswer(p, u, tok) {
  let an = pzGet(p.id).an;
  if (an && an.moves[u]) return { an, ev: an.moves[u] };
  Z.busy = true; Z.msg = 'Проверяю на той же глубине, что и лучший ход…'; renderZ();
  if (!an) { await deepen(p.id, 0); if (tok !== zTok) return null; an = pzGet(p.id).an; }
  const ev = an && (an.moves[u] || await analyzeMove(p.fen, u, 0, an.d));
  if (tok !== zTok) return null;
  Z.busy = false;
  if (!ev) return { an, ev: null };
  an.moves[u] = ev; // тот же ход в следующий раз получит тот же ответ
  if (p.item) { p.item.up = Date.now(); touch('tasks', p.id); }
  save();
  return { an, ev };
}
async function pzAnswer(m) {
  const p = pzGet(Z.id), tok = zTok, c = new Chess(Z.fen), mv = c.move({ from: m.from, to: m.to, promotion: m.promotion });
  if (!mv) return;
  const u = uciOf(mv), isGame = !(Z.mate && Z.mate.first) && (u === p.played || p.also.includes(u));
  Z.sel = null;
  if (Z.mate && !isGame) return mateAnswer(p, u, c);
  Z.show = { fen: c.fen(), last: ends(u) }; Z.anim = u;
  const got = await evalAnswer(p, u, tok);
  if (!got) return;
  const { an, ev } = got;
  if (!ev) {
    if (isGame) return wrong(p, u, 'game', null);
    Z.show = null; Z.msg = 'Не могу проверить ход: движок не запустился.'; return renderZ();
  }
  const best = an.moves[an.best];
  const v = isGame ? 'game' : c.in_checkmate() ? 'ok' : judge(ev, best, p.type);
  if (v === 'ok') return right(p, u, ev, best);
  wrong(p, u, v, ev);
}
const logTry = (id, u, v) => logAttempt({ task: id, move: u, verdict: v, at: Date.now() });
function right(p, u, ev, best) {
  logTry(p.id, u, 'ok');
  const an = pzGet(p.id).an;
  Z.done = true; Z.user = u; Z.show = Z.show || { fen: fenAfter(Z.fen, u), last: ends(u) };
  Z.show.arrows = [];
  if (!Z.failed) rvResult(p.id, true);
  else { const r = S.rv[p.id]; if (r) r.solved = true; }
  S.st.solved[p.id] = true;
  Fx.right();
  Z.verdict = 'ok';
  let t = `${cap1(words(p.fen, u))}. ${describeGood(p.fen, ev)}`;
  if (u === an.best && p.why) t += ' ' + p.why;
  else if (u !== an.best && best.cp - ev.cp > 30) t += ` Ещё чуть сильнее: ${words(p.fen, an.best)} (${fmtEv(best)}).`;
  if (p.played) t += ` В партии было: ${words(p.fen, p.played)}.`;
  Z.msg = t + repeatNote(p.id);
  save(); renderZ();
}
function wrong(p, u, v, ev) {
  logTry(p.id, u, v);
  Z.tries++; Z.tried = u; Z.triedEv = ev; Z.busy = false; Z.verdict = v;
  Fx.wrong(); if (v === 'bad' || v === 'game') Fx.buzz(60);
  Z.show = Z.show || { fen: fenAfter(Z.fen, u), last: ends(u) };
  Z.show.arrows = ev && ev.pv[1] && v !== 'close' && v !== 'slow' && v !== 'weak' ? [[...ends(ev.pv[1]), 'bad']] : [];
  if (v === 'bad' || v === 'game' || v === 'weak') markFail(p);
  if (v === 'game') Z.msg = `Это тот самый ход из партии, ${words(p.fen, u)}. ` + (ev ? describeBad(p.fen, u, ev) : '');
  else if (v === 'close') Z.msg = `Неплохо (${fmtEv(ev)}), но есть сильнее. Попробуй ещё.`;
  else if (v === 'weak') Z.msg = `${cap1(words(p.fen, u))}: всё ещё выигрышно (${fmtEv(ev)}), но это не решение. Есть намного сильнее, попробуй ещё.`;
  else if (v === 'slow') Z.msg = `Мат здесь есть и так, но длиннее (в ${ev.mate}). Найди быстрее.`;
  else Z.msg = `${cap1(words(p.fen, u))}. ${describeBad(p.fen, u, ev)}`;
  renderZ();
}
/* мат в два: соперник по очереди пробует все защиты */
function mateAnswer(p, u, c) {
  const M = Z.mate, tok = zTok;
  Z.show = { fen: c.fen(), last: ends(u) }; Z.anim = u;
  if (c.in_checkmate()) {
    M.left = M.left.filter(d => d !== M.cur);
    if (M.first && M.left.length) {
      Z.busy = true; Z.msg = 'Мат! А если он ответит иначе?'; renderZ();
      return void setTimeout(() => { if (tok === zTok) nextDefense(p); }, 1300);
    }
    Z.done = true;
    if (!Z.failed) rvResult(p.id, true); else if (S.rv[p.id]) S.rv[p.id].solved = true;
    S.st.solved[p.id] = true;
    Z.user = M.first || u;
    Z.mateDone = u; Z.verdict = 'mate';
    Fx.right();
    logAttempt({ task: p.id, move: Z.user, verdict: 'ok', at: Date.now() });
    Z.msg = `${p.why || ''}${repeatNote(p.id)}`.trim();
    save(); return renderZ();
  }
  if (!M.first) {
    const defs = M.tree[u];
    if (defs && Object.keys(defs).length) {
      M.first = u; M.left = Object.keys(defs).sort(() => Math.random() - .5);
      Z.busy = true; Z.msg = 'Верно. Теперь мат.'; renderZ();
      return void setTimeout(() => { if (tok === zTok) nextDefense(p); }, 700);
    }
  }
  // не мат: показываем ответ, который его опровергает
  const known = !M.first && p.an && p.an.moves[u];
  const reply = known && known.pv[1] ? known.pv[1] : (c.moves({ verbose: true })[0] && uciOf(c.moves({ verbose: true })[0]));
  Z.tries++; Z.tried = null; markFail(p); Z.verdict = 'bad';
  Fx.wrong(); Fx.buzz(60);
  logAttempt({ task: p.id, move: u, verdict: 'bad', at: Date.now() });
  Z.show.arrows = reply ? [[...ends(reply), 'bad']] : [];
  Z.msg = `${M.first ? 'Это не мат' : 'Так форсированного мата нет'}: ${reply ? `он ответит ${words(c.fen(), reply)}.` : 'это пат.'}`;
  renderZ();
}
function nextDefense(p) {
  const M = Z.mate, mid = fenAfter(p.fen, M.first);
  M.cur = M.left[0];
  Z.fen = fenAfter(mid, M.cur); Z.show = null; Z.busy = false; Z.sel = null;
  Z.anim = M.cur; Z.lastShown = M.cur;
  Z.msg = `Он ответил: ${words(mid, M.cur)}. Поставь мат.`;
  renderZ();
}
function showAnswer() {
  const p = pzGet(Z.id);
  if (!Z.tries || Z.done || Z.busy) return;
  if (!p.an && !Z.mate) { Z.msg = 'Ответ ещё считается, подожди немного.'; deepen(p.id, 0).then(() => { if (Z && Z.id === p.id) renderZ(); }); return renderZ(); }
  markFail(p);
  Z.done = true; Z.sel = null; Z.fen = p.fen; Z.verdict = 'gave';
  let u, t;
  if (Z.mate) {
    u = Object.keys(Z.mate.tree)[0];
    const mid = fenAfter(p.fen, u), lines = Object.entries(Z.mate.tree[u]).map(([d, m]) => `на «${words(mid, d)}» мат: ${words(fenAfter(mid, d), m[0])}`);
    t = `Ответ: ${words(p.fen, u)}${lines.length ? '; ' + lines.join('; ') : ''}. ${p.why || ''}`;
  } else {
    u = p.an.best;
    const alt = acceptedMoves(p).filter(x => x !== u).slice(0, 3);
    t = `Ответ: ${words(p.fen, u)}. ${describeGood(p.fen, p.an.moves[u])} ${p.why || ''}` + (alt.length ? ` Годятся и: ${alt.map(x => words(p.fen, x)).join('; ')}.` : '');
  }
  Z.user = u;
  Z.show = { fen: p.fen, last: [], arrows: [[...ends(u), 'good']] };
  Z.msg = t + repeatNote(p.id);
  save(); renderZ();
}

/* ---------- показ по ходам ---------- */
function startReplay(kind) {
  const p = pzGet(Z.id);
  const u = kind === 'game' ? p.played : kind === 'tried' ? Z.tried : Z.user || (p.an && p.an.best);
  const ev = kind === 'tried' ? Z.triedEv : p.an && p.an.moves[u];
  if (!u) return;
  const c = new Chess(p.fen), line = [], fens = [p.fen];
  const pv = ev && ev.pv && ev.pv.length ? ev.pv : [u];
  for (let i = 0; i < pv.length && i < 10; i++) {
    const m = c.move(uo(pv[i]));
    if (!m || (i >= 6 && !m.captured)) break;
    line.push(pv[i]); fens.push(c.fen());
  }
  Z.replay = { line, fens, i: 1, ev, title: kind === 'game' ? 'Твой ход из партии' : kind === 'tried' ? 'Твой ход' : 'Верный ход' };
  Z.anim = line[0];
  renderZ();
}
function stepReplay(d) {
  const R = Z.replay, i = Math.min(R.line.length, Math.max(0, R.i + d));
  if (i > R.i) Z.anim = R.line[i - 1];
  R.i = i;
  renderZ();
}
function replayText(p) {
  const R = Z.replay, i = R.i;
  let t = `${R.title}, шаг ${i} из ${R.line.length}. `;
  if (i) t += `${i % 2 ? 'Ты' : 'Он'}: ${words(R.fens[i - 1], R.line[i - 1])}.`;
  if (i === R.line.length && R.ev) {
    const s = swing(p.fen, R.line), txt = swingText(s);
    t += ` Итог: ${R.ev.mate > 0 ? 'мат сопернику' : R.ev.mate < 0 ? 'мат тебе' : (txt ? `ты ${txt}, ` : '') + `оценка ${fmtEv(R.ev)}`}.`;
  }
  return t;
}

/* ---------- экран ---------- */
// ходы линии в обычной записи: 24.Qg8+ 24…Rxg8 25.Nf7#; если номер хода в позиции неизвестен, без номеров
function sanLine(fen, pv, n) {
  const c = new Chess(fen), out = [];
  let no = +fen.split(' ')[5] || 1;
  const numbered = no > 1;
  for (let i = 0; i < pv.length && i < n; i++) {
    const w = c.turn() === 'w', m = c.move(uo(pv[i]));
    if (!m) break;
    out.push(numbered ? `${no}${w ? '.' : '…'}${m.san}` : `${!w && !i ? '…' : ''}${m.san}`);
    if (!w) no++;
  }
  return out;
}
function doneChips(p) {
  if (Z.mate && Z.mate.first) {
    const mid = fenAfter(p.fen, Z.mate.first), d = Z.mate.cur;
    return d && Z.mateDone ? sanLine(p.fen, [Z.mate.first, d, Z.mateDone], 3) : sanLine(p.fen, [Z.mate.first], 1);
  }
  const u = Z.user || (p.an && p.an.best), ev = p.an && p.an.moves[u];
  if (!u) return [];
  const pv = ev && ev.pv && ev.pv[0] === u ? ev.pv : [u];
  return sanLine(p.fen, pv, ev && ev.mate > 0 ? Math.min(5, 2 * ev.mate - 1) : 3);
}
function progress() {
  const list = curList(), el = $('aprog');
  el.hidden = !list.length || list.length > 24;
  el.innerHTML = list.length > 24 ? '' : list.map(id => `<i class="${Z && id === Z.id ? 'cur' : pzRank(id) === 3 ? 'done' : ''}"></i>`).join('');
}
function renderZ() {
  if (S.ui.mode !== 'Z') return;
  const p = Z && pzGet(Z.id);
  if (!p) {
    header('Задачи', '');
    $('aprog').hidden = true; $('ahead').innerHTML = '';
    draw({ a: fenBoard(START) }); $('legend').innerHTML = '';
    return out('Задач пока нет. Они появятся после зевков в игре с ботом, разбора PGN или из файла тренера.', '', [['zfile', 'Загрузить задачи из файла', 'main'], ['zplay', 'Сыграть с ботом', 'row']]);
  }
  const list = curList(), pos = list.indexOf(Z.id) + 1, flip = turnOf(p.fen) === 'b';
  $('atitle').innerHTML = `<button data-a="zqueue">${pos ? `Задача ${pos} из ${list.length}` : 'Задача'}${icon('down')}</button>`;
  progress();
  $('ahead').innerHTML = `<div class="h"><h1>${esc(p.title)}</h1><p>${esc(p.source)}, ты ${turnOf(p.fen) === 'w' ? 'белыми' : 'чёрными'}</p></div>`;
  const R = Z.replay;
  if (R) {
    const c = new Chess(R.fens[R.i]), u = R.i ? R.line[R.i - 1] : null;
    draw({ a: boardOf(c), flip, check: checkSq(c), last: u ? ends(u) : [], arrows: u ? [[...ends(u), R.i % 2 ? (R.title === 'Верный ход' ? 'good' : 'mine') : 'bad']] : [], anim: Z.anim ? animOf(Z.anim, boardOf(c)) : [] });
    Z.anim = null; $('legend').innerHTML = '';
    return out(replayText(p), '', [['rprev', '◀'], ['rnext', '▶'], ['rclose', 'Закрыть', 'row']]);
  }
  const fen = Z.show ? Z.show.fen : Z.fen, c = new Chess(fen), start = !Z.show && fen === p.fen;
  const o = { a: boardOf(c), flip, check: checkSq(c), sel: Z.sel, dots: Z.show ? [] : dotsOf(c, Z.sel), arrows: (Z.show && Z.show.arrows ? Z.show.arrows.slice() : []), last: Z.show ? Z.show.last || [] : [] };
  let legend = '';
  if (start) {
    if (p.last) { o.last = ends(p.last); o.arrows.push([...ends(p.last), 'opp']); }
    else if (p.lastTo) o.last = [num(p.lastTo)];
    if (p.played && !Z.sel) o.arrows.push([...ends(p.played), 'mine']);
    const before = p.last ? prevWords(p.fen, p.last) : p.lastTo ? `${NAME[(c.get(p.lastTo) || {}).type] || 'фигура'} пришёл на ${p.lastTo}` : '';
    if (before) legend += `<span class="k">его ход: ${esc(before)}</span>`;
    if (p.played) legend += `<span class="k mine">твой в партии: ${esc(words(p.fen, p.played))}</span>`;
  } else if (!Z.show && Z.lastShown) { o.last = ends(Z.lastShown); o.arrows.push([...ends(Z.lastShown), 'opp']); }
  if (Z.done && Z.show && Z.user && Z.verdict !== 'gave') o.glyph = [ends(Z.mateDone || Z.user)[1], '!', 'ok'];
  else if (!Z.done && Z.show && Z.tried && !Z.busy && ['bad', 'game'].includes(Z.verdict)) o.glyph = [ends(Z.tried)[1], '??', 'bad'];
  if (Z.anim) { o.anim = animOf(Z.anim, o.a); Z.anim = null; }
  draw(o);
  $('legend').innerHTML = legend;
  const question = `${sideWord(p.fen)} ${p.ask || (p.type === 'mate' ? 'Здесь есть мат.' : p.played ? 'Найди ход лучше, чем в партии.' : 'Найди лучший ход.')}`;
  const pending = !p.an && !Z.mate ? ' Ответ считается, ход можно делать.' : '';
  if (Z.promo) return out('В кого превратить пешку?', '', PROMO);
  if (Z.done) {
    $('ahead').innerHTML = ''; $('legend').innerHTML = '';
    const gave = Z.verdict === 'gave';
    return out(Z.msg, '', [['znext', 'Следующая', 'main']].concat(p.an ? [['rbest', `${icon('play')}Верный ход`]] : [], p.played && p.an && p.an.moves[p.played] ? [['rgame', `${icon('play')}Из партии`]] : [], [['zre', 'Заново']]),
      { sheet: true, icon: gave ? ['info', '!'] : ['ok', '!'], title: gave ? 'Ответ' : Z.verdict === 'mate' ? 'Верно, мат!' : 'Верно!', sub: Z.verdict === 'mate' && Z.mate && Z.mate.first ? 'Все защиты разобраны' : repeatNote(p.id).trim(), chips: doneChips(p).map((t, i, a) => [t, a[a.length - 1].endsWith('#') ? i === a.length - 1 : i === 0]) });
  }
  if (Z.show && !Z.busy) {
    const v = Z.verdict, soft = v === 'close' || v === 'weak' || v === 'slow';
    $('ahead').innerHTML = '';
    return out(Z.msg, '', [['zback', 'Ещё раз', 'main']].concat(Z.triedEv && Z.tried ? [['rtried', `${icon('play')}По ходам`]] : [], [['zans', 'Сдаться', 'row']]),
      { sheet: true, icon: soft ? ['warn', '?!'] : ['bad', '??'], title: soft ? 'Есть сильнее' : 'Нет', sub: repeatNote(p.id).trim() });
  }
  const side = `<span class="side ${turnOf(p.fen)}"></span>`;
  out('', '', [['znext', 'Пропустить', 'row']].concat(Z.tries ? [['zans', 'Сдаться', 'row']] : []));
  $('msg').innerHTML = `${side}${esc(Z.msg || question + pending)}`;
}
// ход соперника записан словами по позиции после него: саму позицию до хода восстанавливаем по клеткам
function prevWords(fen, u) {
  const a = fenBoard(fen), [f, t] = ends(u), pc = a[t];
  if (!pc) return `${u.slice(0, 2)}→${u.slice(2, 4)}`;
  const type = u[4] ? 'p' : pc.toLowerCase();
  if (type === 'k' && Math.abs(t - f) === 2) return `рокировка в ${t > f ? 'короткую' : 'длинную'} сторону`;
  let s = `${NAME[type]} ${u.slice(0, 2)}→${u.slice(2, 4)}`;
  if (u[4]) s += `, превращается в ${ACC[u[4]]}`;
  if (new Chess(fen).in_check()) s += ' — шах';
  return s;
}
function clickZ(a) {
  if (a === 'zfile') return pickTasksFile();
  if (a === 'zplay') return go('game');
  if (a === 'zqueue') return go('queue');
  if (!Z) return;
  if (a === 'znext') nextPz();
  else if (a === 'zre') openPz(Z.id);
  else if (a === 'zback') { if (!Z.busy) { Z.show = null; Z.sel = null; Z.tried = null; Z.msg = Z.mate && Z.mate.first ? 'Поставь мат.' : ''; renderZ(); } }
  else if (a === 'zans') showAnswer();
  else if (a === 'rgame') startReplay('game');
  else if (a === 'rbest') startReplay('best');
  else if (a === 'rtried') startReplay('tried');
  else if (a === 'rprev') stepReplay(-1);
  else if (a === 'rnext') stepReplay(1);
  else if (a === 'rclose') { Z.replay = null; renderZ(); }
  else if (Z.promo) { const m = Z.promo.find(x => x.promotion === a[1]); Z.promo = null; Z.sel = null; if (m) pzAnswer(m); }
}
