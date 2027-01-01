'use strict';
/* «Что задумал соперник?», уровень «Под боем»: позиции из партий и задач, отметить всё, что забирается с выгодой. */
(() => {
  let Q = null, cache = null;
  const recent = [];
  const sideOfPiece = p => (p === p.toUpperCase() ? 'w' : 'b');

  // настоящие позиции из партий и «что было бы после другого хода» в тех же позициях
  function items() {
    const tasks = Object.values(S.bank).filter(p => !p.deleted && !p.off);
    const stamp = `${poolRev}:${S.pool.length}:${tasks.length}`;
    if (cache && cache.stamp === stamp) return cache;
    const real = [], hypo = [], c = new Chess();
    const push = (list, me, last, prev, fen) => { if (!c.in_check()) list.push({ fen: fen || c.fen(), me, last, prev, hypo: list === hypo }); };
    S.pool.forEach(p => { if (c.load(p.fen)) push(real, turnOf(p.fen), p.last, null, p.fen); });
    tasks.forEach(p => {
      const me = turnOf(p.fen);
      if (!c.load(p.fen)) return;
      push(real, me, p.last, null, p.fen);
      for (const u of new Set([p.played, ...Object.keys((p.an || {}).moves || {})])) {
        if (u && c.load(p.fen) && c.move(uo(u))) push(u === p.played ? real : hypo, me, u, p.fen);
      }
    });
    return (cache = { stamp, real, hypo });
  }

  function next() {
    const { real, hypo } = items();
    Q = null;
    if (!real.length && !hypo.length) return renderB();
    const wantEmpty = Math.random() < .2;
    const from = () => pick(!hypo.length || (real.length && Math.random() < .5) ? real : hypo);
    let got = null;
    for (let n = 0; n < 60 && !got; n++) {
      const it = from();
      // после собственного хода спрашиваем только про свои фигуры
      const color = turnOf(it.fen) !== it.me || Math.random() < .65 ? it.me : other(it.me);
      const key = fkey(it.fen) + color;
      if (recent.includes(key)) continue;
      const ans = hanging(it.fen, color);
      if (wantEmpty !== !ans.length) continue;
      got = { ...it, color, ans, key };
    }
    if (!got) { const it = from(); got = { ...it, color: it.me, ans: hanging(it.fen, it.me), key: '' }; }
    recent.push(got.key);
    if (recent.length > 8) recent.shift();
    Q = Object.assign(got, { marks: new Set(), done: false });
    renderB();
  }

  function attacked(q) {
    const c = new Chess(turnOf(Q.fen) === Q.color ? flipTurn(Q.fen) : Q.fen);
    return c.moves({ verbose: true }).some(m => m.to === sq(q) && m.captured);
  }

  function renderB() {
    if (S.ui.mode !== 'B') return;
    header('Что задумал соперник?', 'Под боем');
    if (!Q) {
      const { real, hypo } = items();
      if (real.length || hypo.length) return next();
      draw({ a: fenBoard(START) });
      $('legend').innerHTML = '';
      return out('Позиций пока нет. Они берутся из твоих партий и задач.', '', [['bfile', 'Загрузить задачи из файла', 'main'], ['bplay', 'Сыграть с ботом', 'row'], ['bpgn', 'Вставить PGN', 'row']]);
    }
    const a = fenBoard(Q.fen), mine = Q.color === Q.me, ownLast = !!Q.last && turnOf(Q.fen) !== Q.me;
    const o = { a, flip: Q.me === 'b', marks: {}, arrows: [], last: Q.last ? ends(Q.last) : [] };
    if (Q.last && !Q.done) o.arrows.push([...ends(Q.last), ownLast ? 'mine' : 'opp']);
    if (!Q.done) Q.marks.forEach(q => { o.marks[q] = 'mk'; });
    else {
      const right = new Set(Q.ans.map(h => h.sq));
      Q.marks.forEach(q => { o.marks[q] = right.has(q) ? 'hit' : 'extra'; });
      Q.ans.forEach(h => { if (!Q.marks.has(h.sq)) o.marks[h.sq] = 'miss'; o.arrows.push([h.from, h.sq, mine ? 'bad' : 'good']); });
    }
    draw(o);
    $('legend').innerHTML = `<span>Ты за ${Q.me === 'w' ? 'белых' : 'чёрных'}</span>`
      + (Q.last && !Q.done ? `<span class="k${ownLast ? ' mine' : ''}">${!ownLast ? 'его ход' : Q.hypo ? 'возможный ход' : 'твой ход'}</span>` : '')
      + (Q.done ? '<span>Зелёное: верно, красное: пропустил, серое: лишнее</span>' : '');
    const x = S.ex, info = x.n ? `Верно ${x.right} из ${x.n}, серия ${x.run}, лучшая ${x.best}` : '';
    if (!Q.done) {
      const intro = ownLast ? (Q.prev ? `${Q.hypo ? 'Допустим, ты сходил' : 'Ты сыграл'}: ${words(Q.prev, Q.last)}. ` : 'Ты сделал ход. ') : '';
      const ask = mine ? 'Какие ТВОИ фигуры соперник может забрать с выгодой?' : 'Какие фигуры СОПЕРНИКА ты можешь забрать с выгодой?';
      return out(intro + ask + ' Отметь все.', info, [['bchk', Q.marks.size ? `Проверить (${Q.marks.size})` : 'Ничего не под боем', 'main']]);
    }
    const right = new Set(Q.ans.map(h => h.sq));
    const missed = Q.ans.filter(h => !Q.marks.has(h.sq)), extra = [...Q.marks].filter(q => !right.has(q));
    const desc = h => `${NAME[h.piece]} ${sq(h.sq)}, берёт ${NAME[a[h.from].toLowerCase()]} с ${sq(h.from)}`;
    const ok = !missed.length && !extra.length;
    let msg = '';
    if (ok) msg = Q.ans.length ? Q.ans.map(desc).join('; ') + '.' : 'Ничего не под боем.';
    else {
      if (missed.length) msg += `Пропустил: ${missed.map(desc).join('; ')}. `;
      if (extra.length) msg += `Лишнее: ${extra.map(q => `${NAME[a[q].toLowerCase()]} ${sq(q)} (${attacked(q) ? 'есть защита, размен не в плюс' : 'никто не бьёт'})`).join('; ')}.`;
    }
    out(msg, info, [['bnext', 'Дальше', 'main']], { sheet: true, icon: ok ? ['ok', '✓'] : ['bad', '!'], title: ok ? 'Верно!' : 'Не всё' });
  }

  function tapB(q) {
    if (!Q || Q.done) return;
    const p = fenBoard(Q.fen)[q];
    if (!p || p.toLowerCase() === 'k' || sideOfPiece(p) !== Q.color) return;
    if (Q.marks.has(q)) Q.marks.delete(q); else Q.marks.add(q);
    renderB();
  }

  function clickB(act) {
    if (act === 'bfile') return pickTasksFile();
    if (act === 'bplay') return go('setup');
    if (act === 'bpgn') return openPgn();
    if (act === 'bnext') return next();
    if (act !== 'bchk' || !Q || Q.done) return;
    Q.done = true;
    const ok = Q.ans.length === Q.marks.size && Q.ans.every(h => Q.marks.has(h.sq));
    const x = S.ex;
    x.n++;
    if (ok) { x.right++; x.run++; x.best = Math.max(x.best, x.run); Fx.right(); } else { x.run = 0; Fx.wrong(); }
    save();
    renderB();
  }

  Object.assign(window, { renderB, tapB, clickB, eyeState: () => Q });
})();
