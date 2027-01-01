'use strict';
/* «Учить»: дебюты (дерево из data.js) и эндшпили (таблицы из endgame.js). */
const EPS = { Q: 'Ферзь', R: 'Ладья', P: 'Пешка' };

/* ---------- дебюты ---------- */
const sideOf = li => DATA.side[DATA.lines[li].s];
let D = { li: null, queue: [] }, busyD = false, dTok = 0;
const mineD = () => D.ply % 2 === (sideOf(D.li) === 'w' ? 0 : 1);
const scenName = sc => sc === -1 ? 'Все варианты' : sc === -2 ? 'Белыми: 1.b3' : sc === -3 ? 'Чёрными: g6' : DATA.sc[sc];
const showD = () => { if (S.ui.mode === 'D') renderD(); };
function keepD() { S.deb.cur = D.li === null ? null : { li: D.li, ply: D.ply, mist: D.mist, over: D.over, queue: D.queue }; save(); }
function restoreD() {
  const c = S.deb.cur;
  if (!c || !DATA.lines[c.li]) return false;
  D = { li: c.li, queue: c.queue || [], ply: 0, a: fenBoard(START), mist: c.mist || 0, hint: 0, preview: null, bad: null, sel: null, last: [], check: -1, over: !!c.over, msg: sideOf(c.li) === 'w' ? 'Ты играешь белыми.' : 'Ты играешь чёрными.' };
  while (D.ply < c.ply && D.ply < DATA.lines[D.li].p.length) stepD();
  if (D.over) D.msg = DATA.lines[D.li].tip;
  return true;
}
function newLine(repeat) {
  if (!repeat || D.li === null) {
    const sc = S.deb.scen;
    const fits = i => sc === -1 || (sc === -2 ? sideOf(i) === 'w' : sc === -3 ? sideOf(i) === 'b' : DATA.lines[i].s === sc);
    if (!D.queue.length) {
      const clean = i => (S.deb.lines[i] && S.deb.lines[i].ok) || 0;
      D.queue = DATA.lines.map((_, i) => i).filter(fits).map(i => [clean(i) + Math.random(), i]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
    }
    D.li = D.queue.pop();
  }
  Object.assign(D, { ply: 0, a: fenBoard(START), mist: 0, hint: 0, preview: null, bad: null, sel: null, last: [], check: -1, over: false, msg: sideOf(D.li) === 'w' ? 'Ты играешь белыми. Твой ход.' : 'Ты играешь чёрными.' });
  dTok++; busyD = false;
  keepD();
  botD();
}
function stepD() {
  const [u, , chk] = DATA.lines[D.li].p[D.ply];
  applyUci(D.a, u);
  D.last = ends(u); D.check = chk; D.ply++;
}
function botD() {
  const L = DATA.lines[D.li];
  if (D.ply >= L.p.length) {
    if (!D.over) {
      D.over = true; S.deb.total++; if (!D.mist) S.deb.done++;
      const s = S.deb.lines[D.li] || (S.deb.lines[D.li] = { n: 0, ok: 0 });
      s.n++; if (!D.mist) s.ok++;
      D.msg = L.tip;
      if (!D.mist) Fx.right();
      keepD();
    }
    return showD();
  }
  showD();
  if (!mineD()) {
    busyD = true;
    const tk = dTok;
    setTimeout(() => { if (tk !== dTok) return; busyD = false; stepD(); D.anim = L.p[D.ply - 1][0]; keepD(); botD(); }, 500);
  }
}
function enterDeb() {
  if (D.li === null && !restoreD()) return newLine();
  if (!busyD && !D.over && !mineD()) return botD();
  renderD();
}
function tapDeb(q) {
  if (D.li === null || D.over || busyD || D.preview || !mineD()) return;
  const node = DATA.nodes[DATA.lines[D.li].p[D.ply][3]], w = sideOf(D.li) === 'w';
  if (D.sel !== null) {
    const home = w ? 4 : 60;
    let t = q;
    if (D.sel === home && D.a[home] === (w ? 'K' : 'k')) { if (q === home + 3) t = home + 2; else if (q === home - 4) t = home - 2; }
    const u = Object.keys(node.a).find(k => k.startsWith(sq(D.sel) + sq(t)));
    if (u) return tryMove(u);
  }
  const pc = D.a[q];
  D.sel = pc && (pc === pc.toUpperCase()) === w && q !== D.sel ? q : null;
  renderD();
}
function tryMove(u) {
  const ply = DATA.lines[D.li].p[D.ply], node = DATA.nodes[ply[3]];
  D.sel = null; D.hint = 0; D.bad = null;
  if (u === ply[0]) {
    stepD(); D.anim = u;
    D.msg = '';
    keepD();
    return botD();
  }
  D.mist++;
  const info = node.a[u] || [0], warnText = node.w && node.w[u];
  if (info[2]) D.bad = { u, r: info[2] };
  const reply = info[1] ? ': он ответит ' + info[1] : '';
  D.msg = warnText ? warnText
    : info[3] ? `Зевок: тебе поставят мат ${info[1]}.`
    : info[0] === 2 ? `Зевок${reply}.`
    : info[0] === 1 ? `Неточно${reply}.`
    : 'Ход нормальный, но в репертуаре здесь другой. Попробуй ещё.';
  Fx.wrong();
  keepD();
  renderD();
}
function showPunish() {
  if (!D.bad) return;
  const pv = { a: D.a.slice(), last: ends(D.bad.u) };
  applyUci(pv.a, D.bad.u);
  D.preview = pv; D.sel = null; D.anim = D.bad.u;
  renderD();
  const r = D.bad.r;
  setTimeout(() => {
    if (D.preview !== pv) return;
    applyUci(pv.a, r);
    pv.last = ends(r); D.anim = r;
    showD();
  }, 800);
}
function hintDeb() {
  if (D.li === null || D.over || busyD || D.preview || !mineD()) return;
  const ply = DATA.lines[D.li].p[D.ply];
  D.hint = Math.min(2, D.hint + 1); D.mist++; D.sel = null;
  D.msg = D.hint === 1 ? 'Ходи этой фигурой. Ещё раз: покажу поле.' : 'Ход: ' + ply[1];
  keepD();
  renderD();
}
/* пояснения к последним ходам: зачем сходил ты и чего хочет соперник */
function whyD(count = 2) {
  const first = sideOf(D.li) === 'w' ? 0 : 1;
  const notes = DATA.lines[D.li].p.slice(0, D.ply).map((p, k) => {
    if (!p[4]) return '';
    const mine = k % 2 === first;
    return `<p class="why${mine ? ' mine' : ''}"><b>${(k >> 1) + 1}${k % 2 ? '…' : '.'} ${esc(p[1])}</b> <small>${mine ? 'ты' : 'соперник'}</small><br>${esc(p[4])}</p>`;
  });
  return notes.slice(-count).join('');
}
function renderD() {
  if (S.ui.mode !== 'D' || D.li === null) return;
  const view = D.preview || D, L = DATA.lines[D.li], ply = L.p[D.ply], w = sideOf(D.li) === 'w';
  const node = !D.preview && ply && mineD() ? DATA.nodes[ply[3]] : null;
  header('Дебюты', S.deb.scen < 0 ? DATA.sc[L.s] : '');
  $('ahead').innerHTML = `<div class="pad"><button class="selector" data-a="dpick">${esc(scenName(S.deb.scen))}${icon('down')}</button></div>`;
  draw({
    a: view.a, flip: !w, last: view.last, check: D.preview ? -1 : D.check, sel: D.preview ? null : D.sel,
    dots: node && D.sel !== null ? Object.keys(node.a).filter(k => k.startsWith(sq(D.sel))).map(k => num(k.slice(2, 4))) : [],
    marks: node && D.hint ? Object.fromEntries(ends(ply[0]).slice(0, D.hint).map(q => [q, 'hint'])) : {},
    anim: D.anim ? animOf(D.anim, view.a) : []
  });
  D.anim = null;
  let btns;
  if (D.preview) btns = [['back', 'Вернуться', 'main']];
  else if (D.over) btns = [['next', 'Следующий', 'main'], ['again', 'Ещё раз']].concat(L.p[L.p.length - 1][1].endsWith('#') ? [] : [['play', 'Доиграть']]);
  else btns = [['hint', 'Подсказка'], ['again', 'Заново'], ['next', 'Другой']].concat(D.bad ? [['punish', 'Как накажут?']] : []);
  const info = `<span class="moves">${esc(moveList(L.p.slice(0, D.ply).map(p => p[1])))}</span>${S.deb.total ? `<br>Без ошибок пройдено: ${S.deb.done} из ${S.deb.total}` : ''}`;
  if (D.preview) return out('Так накажут (быстрая проверка).', info, btns);
  if (D.over) {
    // без большой плашки «пройден»: иначе последнее пояснение и план не влезают на экран
    const lastMine = (L.p.length - 1) % 2 === (w ? 0 : 1);
    return out('', info, btns, { why: whyD(lastMine ? 1 : 2) + `<p class="why tip"><b>✓ Вариант пройден${D.mist ? '' : ' без ошибок'}</b><br>${esc(L.tip)}</p>` });
  }
  out(D.msg, info, btns, { why: whyD() });
}
function pickLine() {
  const opt = (v, t) => `<button class="opt" data-sc="${v}" aria-pressed="${S.deb.scen === v}">${esc(t)}</button>`;
  const el = Sheet.show('<h2>Что тренировать</h2>' + opt(-1, 'Все варианты вперемешку') + opt(-2, 'Только белыми (1.b3)') + opt(-3, 'Только чёрными (g6)') +
    ['w', 'b'].map(s => `<div class="opth">${s === 'w' ? 'Белыми: 1.b3' : 'Чёрными: g6'}</div>` + DATA.sc.map((n, i) => DATA.side[i] === s ? opt(i, n) : '').join('')).join(''));
  el.onclick = e => {
    const b = e.target.closest('[data-sc]');
    if (!b) return;
    S.deb.scen = +b.dataset.sc; D.queue = []; save();
    Sheet.hide();
    if (S.ui.mode === 'D') newLine(false);
    else { D.li = null; S.deb.cur = null; render(); }
  };
}
function clickD(a) {
  if (a === 'dpick') pickLine();
  else if (a === 'hint') hintDeb();
  else if (a === 'next') newLine(false);
  else if (a === 'again') newLine(true);
  else if (a === 'punish') showPunish();
  else if (a === 'back') { D.preview = null; renderD(); }
  else if (a === 'play') {
    const moves = DATA.lines[D.li].p.map(p => p[1]), side = sideOf(D.li);
    newSpar(moves, side);
    go('game');
  }
}

/* ---------- окончания ---------- */
let busyE = false;
const curE = () => S.eg[S.ui.ep];
const showE = () => { if (S.ui.mode === 'E') renderE(); };
function newEnding(p) {
  const T = table(p), R = () => Math.random() * 64 | 0;
  for (;;) {
    const wk = R(), bk = R(), x = R(), w = T.W[tkey(wk, bk, x)];
    if (w < 0) continue;
    if (p === 'P') {
      const r = x >> 3, f = x & 7;
      if (r < 1 || r > 3 || f < 1 || f > 6 || w < 25 || dist(bk, 56 + f) > (r === 1 ? 5 : 7 - r)) continue;
    } else {
      const f = bk & 7, r = bk >> 3;
      if (f < 2 || f > 5 || r < 2 || r > 5 || w < (p === 'Q' ? 13 : 21)) continue;
    }
    return { p, wk, bk, x, n: 0, ideal: (w + 1) / 2, over: false, hist: [], last: [], hint: [], sel: null, promo: null, msg: p === 'P' ? 'Ход белых. Проведи пешку.' : 'Ход белых. Поставь мат.' };
  }
}
const endHead = () => {
  header('Эндшпили', '');
  $('ahead').innerHTML = `<div class="pad"><div class="seg" style="grid-template-columns:repeat(3,minmax(0,1fr))">${Object.entries(EPS).map(([k, v]) => `<button data-a="ep${k}" aria-pressed="${k === S.ui.ep}">${v}</button>`).join('')}</div></div>`;
};
// первый расчёт таблицы занимает секунду-другую: сначала показываем, что считаем
function openEnding(p) {
  S.ui.ep = p;
  save();
  if (S.eg[p]) return renderE();
  endHead();
  draw({ a: Array(64).fill(null) });
  $('legend').innerHTML = '';
  out('Считаю все позиции…', '', []);
  setTimeout(() => { if (!S.eg[p]) { S.eg[p] = newEnding(p); save(); } if (S.ui.mode === 'E' && S.ui.ep === p) renderE(); }, 60);
}
function tapEnd(q) {
  const E = curE();
  if (!E || E.over || busyE) return;
  if (E.promo) { E.promo = null; E.msg = ''; return renderE(); }
  if (E.sel !== null) {
    const m = whiteMoves(E.p, E.wk, E.bk, E.x).find(m => m.from === E.sel && m.to === q);
    if (m) {
      E.sel = null;
      if (m.promo) { E.promo = m; E.msg = 'В кого превратить пешку?'; return renderE(); }
      return playEnd(m);
    }
  }
  E.sel = (q === E.wk || q === E.x) && q !== E.sel ? q : null;
  renderE();
}
function endDone(ok) {
  const s = S.egst[S.ui.ep] || (S.egst[S.ui.ep] = { n: 0, ok: 0 });
  s.n++; if (ok) { s.ok++; Fx.right(); } else Fx.wrong();
}
function playEnd(m, piece) {
  const E = curE();
  const before = (table(E.p).W[tkey(E.wk, E.bk, E.x)] + 1) / 2;
  E.hist.push({ p: E.p, wk: E.wk, bk: E.bk, x: E.x, n: E.n, last: E.last });
  if (m.k) E.wk = m.to; else E.x = m.to;
  if (piece) E.p = piece;
  E.n++; E.last = [m.from, m.to]; E.hint = []; E.promo = null; E.sel = null;
  E.anim = null;
  Fx.move();
  const T = table(E.p), v = T.B[tkey(E.wk, E.bk, E.x)];
  if (v === 0) { E.over = true; E.msg = `Мат! Твоих ходов: ${E.n}, при идеальной игре ${E.ideal}.`; endDone(true); save(); return renderE(); }
  if (v > 0 && piece) { E.over = true; E.msg = 'Пешка прошла, позиция выиграна. Дальше это обычный мат.'; endDone(true); save(); return renderE(); }
  const r = bestBlack(T, E.wk, E.bk, E.x);
  if (v < 0) {
    E.over = true;
    E.msg = !r ? 'Пат, ничья. Отмени ход и найди другой.' : r.capture ? 'Фигуру съедят: ничья. Отмени ход.' : 'Победа упущена, теперь ничья. Отмени ход.';
    Fx.wrong();
  } else {
    const left = v / 2;
    if (S.ui.ep === 'P') E.msg = left < before ? 'Точно.' : 'Победа сохранена, но был ход сильнее.';
    else E.msg = left < before ? `Точно. До мата: ${left}.` : left === before ? `Не приблизил: до мата всё ещё ${left}.` : `Отдалил мат: было ${before}, стало ${left}.`;
  }
  renderE();
  if (r) {
    const from = E.bk;
    E.bk = r.to; if (r.capture) E.x = -1;
    E.last = [from, r.to];
    busyE = true;
    setTimeout(() => { busyE = false; E.anim = [from, r.to]; showE(); }, 400);
  }
  save();
}
function renderE() {
  if (S.ui.mode !== 'E') return;
  const E = curE();
  if (!E) return;
  endHead();
  const a = Array(64).fill(null);
  a[E.wk] = 'K'; a[E.bk] = 'k'; if (E.x >= 0) a[E.x] = E.p;
  draw({
    a, flip: false, sel: E.sel, last: E.last,
    marks: Object.fromEntries(E.hint.map(q => [q, 'hint'])),
    dots: E.sel !== null ? whiteMoves(E.p, E.wk, E.bk, E.x).filter(v => v.from === E.sel).map(v => v.to) : [],
    check: E.x >= 0 && attacks(E.p, E.x, E.bk, E.wk) ? E.bk : -1,
    anim: E.anim ? [E.anim] : []
  });
  E.anim = null;
  const s = S.egst[S.ui.ep];
  const boxes = `<div class="grid2"><div class="stat"><b>${E.n}</b><small>${plural(E.n, 'твой ход', 'твоих хода', 'твоих ходов')}</small></div>${S.ui.ep === 'P' ? '' : `<div class="stat"><b>${E.ideal}</b><small>идеально мат за</small></div>`}</div>`;
  $('legend').innerHTML = '';
  out(E.msg, boxes + (s && s.ok ? `<div style="margin-top:8px">Доведено до победы: ${s.ok} ${plural(s.ok, 'раз', 'раза', 'раз')}</div>` : ''),
    E.promo ? [['pq', 'Ферзь', 'main'], ['pr', 'Ладья']] : [['hint', 'Подсказка'], ['undo', 'Отменить'], ['new', 'Новая позиция']]);
}
function clickE(a) {
  if (a.startsWith('ep')) return openEnding(a[2]);
  const E = curE();
  if (!E) return;
  if (a === 'hint') {
    if (E.over || busyE) return;
    const m = bestWhite(E.p, E.wk, E.bk, E.x);
    if (!m) return;
    E.hint = [m.from, m.to]; E.sel = null;
    E.msg = 'Подсказка: ' + (m.k ? 'K' : E.p === 'P' ? '' : E.p) + sq(m.to) + (m.promo ? '=' + m.piece : '');
    renderE();
  } else if (a === 'undo') {
    if (!E.hist.length || busyE) return;
    Object.assign(E, E.hist.pop(), { over: false, sel: null, hint: [], promo: null, msg: 'Ход отменён.' });
    save(); renderE();
  } else if (a === 'new') { if (!busyE) { S.eg[S.ui.ep] = newEnding(S.ui.ep); save(); renderE(); } }
  else if ((a === 'pq' || a === 'pr') && E.promo) playEnd(E.promo, a === 'pq' ? 'Q' : 'R');
}

/* ---------- вкладка «Учить» ---------- */
const DEBUT_BOARD = 'rnbqkbnr/pppppppp/8/8/8/1P6/P1PPPPPP/RNBQKBNR';
function renderLearn() {
  const piece = p => `<svg viewBox="0 0 45 45" width="44" height="44" aria-hidden="true"><use href="#pc-w${p}"/></svg>`;
  paint('learn', `<div class="page">
    <div class="title-row"><h1>Учить</h1></div>
    ${S.set.debuts ? `<section class="card">
      <div class="headline">${miniBoard(DEBUT_BOARD, 112, false, [num('b2'), num('b3')])}<div><h2>Дебюты</h2><p class="muted">Белыми 1.b3, чёрными ...g6</p></div></div>
      <button class="selector" data-a="pick">${esc(scenName(S.deb.scen))}${icon('down')}</button>
      <button class="btn primary" data-a="learn:debut">Тренировать</button>
    </section>` : ''}
    <section class="card"><h2>Эндшпили</h2>
      <div class="grid3">${Object.entries(EPS).map(([k, v]) => `<button class="tile" data-a="ending:${k}">${piece(k)}<span>${v}</span></button>`).join('')}</div>
    </section>
    <button class="rowlink" data-a="learn:eye"><span class="ico">${icon('eye')}</span><span class="txt"><b>Что задумал соперник?</b><small>Под боем: что забирается с выгодой</small></span>${icon('chev', 'chev')}</button>
  </div>`);
}
