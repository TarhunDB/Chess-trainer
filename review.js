'use strict';
/* Просмотр партии: доска, оценка выбранного хода, список ходов. Оценки берутся из разбора (scan.js). */
(() => {
  // значок, слово, цвет (переменная темы), подпись счётчика
  const TAGS = {
    great: ['!', 'единственный', 'great', 'Единственных'],
    best: ['✓', 'лучший ход', 'ok', 'Лучших'],
    exc: ['+', 'отличный', 'excellent', 'Отличных'],
    good: ['○', 'хороший', 'good', 'Хороших'],
    inacc: ['?!', 'неточность', 'inacc', 'Неточностей'],
    mist: ['?', 'ошибка', 'mistake', 'Ошибок'],
    miss: ['×', 'упустил', 'miss', 'Упущено'],
    blun: ['??', 'зевок', 'bad', 'Зевков'],
    book: ['', 'дебют', 'book', 'Из репертуара']
  };
  const BOOK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19V5a2 2 0 0 1 2-2h12v14H7a2 2 0 0 0-2 2zM5 19a2 2 0 0 0 2 2h12v-4"/></svg>';
  const GLYPH_OF = { great: 'great', inacc: 'warn', mist: 'mist', miss: 'miss', blun: 'bad' };
  const ERRORS = ['mist', 'blun', 'miss'];
  const ctlIcon = d => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const sym = t => t === 'book' ? BOOK : TAGS[t][0];

  let V = null; // открытая партия: {g, fens, mv, at, ply}

  function openReview(id) {
    S.ui.rv = id; S.ui.rvPly = 0; V = null;
    save();
    if (S.ui.screen === 'review') renderReview(); else go('review');
  }

  const tagOf = i => {
    const sc = V.g.scan;
    if (!sc) return null;
    const t = sc.tags[i];
    return S.set.debuts && sc.bk && sc.bk.includes(i) && !ERRORS.includes(t) ? 'book' : t;
  };
  const mine = i => V.mv[i].color === V.g.me;
  const moveNo = i => V.fens[i].split(' ')[5];
  const numbered = (i, san) => `${moveNo(i)}${V.mv[i].color === 'w' ? '.' : '...'}${san}`;
  const bestOf = i => { const sc = V.g.scan; return sc.deep[i] ? sc.deep[i].best : sc.ev[i][2]; };
  // оценки до и после хода глазами того, кто ходил
  function evals(i) {
    const sc = V.g.scan, x = sc.deep[i];
    if (x) return [{ cp: x.bcp, mate: x.bm }, { cp: x.cp, mate: x.mate }];
    const [a, b] = [sc.ev[i], sc.ev[i + 1]];
    return [{ cp: a[0], mate: a[1] }, flipEv({ cp: b[0], mate: b[1] })];
  }
  const seconds = t => t < 60 ? `${Math.round(t)} с` : `${Math.floor(t / 60)} мин ${Math.round(t % 60)} с`;
  function progressText() {
    const g = V.g, n = V.mv.length;
    if (g.err) return `Разобрать не получилось: ${g.err}.`;
    if (Scan.cur !== g.id) return 'В очереди на разбор.';
    return Scan.stage === 'check' ? 'Проверяю ошибки…' : `Разбираю: ход ${Math.min(Scan.pos, n)} из ${n}.`;
  }

  function textOf(i) {
    const g = V.g, sc = g.scan, m = V.mv[i], t = tagOf(i);
    if (/#$/.test(m.san)) return 'Мат. Партия окончена.';
    if (!sc) return (mine(i) ? '' : 'Ход соперника. ') + progressText();
    const best = bestOf(i), other = best && best !== m.u, bs = other ? numbered(i, sanOf(V.fens[i], best)) : '';
    if (!mine(i)) {
      if (t === 'book') return 'Ход соперника из репертуара.';
      if (other && (t === 'mist' || t === 'blun')) return `Соперник ${t === 'blun' ? 'зевнул' : 'ошибся'}. Ему надо было ${bs}.`;
      if (other && t === 'inacc') return `Неточность соперника. Сильнее было ${bs}.`;
      return 'Ход соперника.';
    }
    if (t === 'book') return 'Ход из репертуара.';
    if (t === 'great') return 'Любой другой ход заметно хуже. Ты нашёл нужный.';
    if (t === 'best' || !other) return 'Движок сыграл бы так же.';
    const [before, after] = evals(i), spent = spentOf(g)[i];
    if (t === 'exc' || t === 'good') {
      if (wp(before.cp) < .1) return 'Позиция уже проиграна, выбор мало что менял.';
      if (wp(after.cp) > .9) return `Перевес остался решающим. Чуть точнее ${bs}.`;
      return t === 'exc' ? `Почти как лучший. Движок выбрал бы ${bs}.` : `Неплохо, но сильнее ${bs}.`;
    }
    const lead = t === 'miss' ? `Соперник ошибся, а перевес ушёл. Надо ${bs}.` : `Лучше ${bs}.`;
    let cost = '';
    if (after.mate < 0) cost = ` Теперь тебе мат в ${-after.mate}.`;
    else if (sc.deep[i]) {
      const s = swing(V.fens[i], sc.deep[i].pv), txt = s.v < 0 ? swingText(s) : '';
      if (txt) cost = ` Так ты ${txt}.`;
    }
    return `${lead}${cost} Оценка: ${fmtEv(before)} → ${fmtEv(after)}.${spent === null ? '' : ` На ход ушло ${seconds(spent)}.`}`;
  }

  function card() {
    const p = V.ply, el = $('rvcard');
    if (!p) {
      el.innerHTML = `<div class="ct"><b>Начало партии</b></div><p>${V.g.scan ? 'Нажми на ход в списке или листай стрелками.' : esc(progressText())}</p>`;
      return;
    }
    const i = p - 1, t = tagOf(i), mm = V.g.scan && V.g.scan.mm[i];
    el.innerHTML = `<div class="ct"><b>${numbered(i, esc(V.mv[i].san))}${t ? ` <span style="color:var(--${TAGS[t][2]})">${TAGS[t][1]}</span>` : ''}</b>${mm ? `<span class="tag">Был мат в ${mm}</span>` : ''}</div><p>${esc(textOf(i))}</p>`;
  }

  function board(anim) {
    const p = V.ply, fen = V.fens[p], i = p - 1, flip = V.g.me === 'b', el = $('rvboard');
    const o = { a: fenBoard(fen), flip, check: checkSq(new Chess(fen)), chk: 'chkr' };
    if (p) {
      const m = V.mv[i], t = tagOf(i);
      o.last = ends(m.u);
      if (V.g.scan) {
        const best = bestOf(i);
        if (best && best !== m.u && (t === 'inacc' || ERRORS.includes(t))) o.arrows = [[...ends(best), 'good']];
        if (GLYPH_OF[t]) o.glyph = [num(m.to), TAGS[t][0], GLYPH_OF[t]];
      }
    }
    el.innerHTML = '<defs><radialGradient id="chkr"><stop offset="0" stop-color="#DC281E" stop-opacity=".95"/><stop offset="1" stop-color="#DC281E" stop-opacity="0"/></radialGradient></defs>' + boardSvg(o);
    if (anim) slide(el, anim, flip);
  }

  function current() {
    const list = $('rvlist');
    list.querySelectorAll('[aria-current="true"]').forEach(b => b.setAttribute('aria-current', 'false'));
    const b = list.querySelector(`[data-ply="${V.ply}"]`);
    if (!b) { list.scrollTop = 0; return; }
    b.setAttribute('aria-current', 'true');
    const row = b.parentNode, top = row.offsetTop, h = row.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (top + h > list.scrollTop + list.clientHeight) list.scrollTop = top + h - list.clientHeight;
  }

  function errorPlies() {
    const sc = V.g.scan;
    return sc ? V.mv.map((_, i) => i).filter(i => mine(i) && (ERRORS.includes(tagOf(i)) || sc.mm[i])).map(i => i + 1) : [];
  }

  function setPly(p, sound) {
    const was = V.ply, n = V.mv.length;
    p = Math.max(0, Math.min(n, p));
    if (p === was) return false;
    V.ply = S.ui.rvPly = p;
    save();
    let anim = null;
    if (p === was + 1) anim = animOf(V.mv[was].u, fenBoard(V.fens[was]));
    else if (p === was - 1) anim = animOf(V.mv[p].u, fenBoard(V.fens[p])).map(([a, b]) => [b, a]);
    board(anim);
    if (anim && sound) Fx.move();
    card();
    current();
    return true;
  }

  function build(g) {
    let d;
    try { d = replayGame(g); }
    catch (e) { toast(`Партию не открыть: ${e.message}.`, 5000); return false; }
    V = { g, fens: d.fens, mv: d.mv, at: g.scan && g.scan.at, ply: Math.min(S.ui.rvPly || 0, d.mv.length) };

    const count = {};
    V.mv.forEach((_, i) => { const t = mine(i) && tagOf(i); if (t) count[t] = (count[t] || 0) + 1; });
    const keys = Object.keys(TAGS).filter(t => t !== 'book' || S.set.debuts);
    const counts = keys.map(t => `<span role="img" aria-label="${TAGS[t][3]}: ${g.scan ? count[t] || 0 : 'ещё не разобрано'}"><i style="color:var(--${TAGS[t][2]})">${sym(t)}</i>${g.scan ? count[t] || 0 : '·'}</span>`).join('');

    const cell = i => {
      if (i < 0 || i >= V.mv.length) return '<span></span>';
      const t = tagOf(i);
      return `<button data-ply="${i + 1}" aria-current="false" aria-label="${numbered(i, V.mv[i].san)}${t ? ', ' + TAGS[t][1] : ''}"><span>${esc(V.mv[i].san)}</span>${t ? `<i style="color:var(--${TAGS[t][2]})">${sym(t)}</i>` : ''}</button>`;
    };
    let rows = '';
    for (let i = V.mv.length && V.mv[0].color === 'b' ? -1 : 0; i < V.mv.length; i += 2) {
      rows += `<div class="rvrow"><span>${moveNo(Math.max(0, i))}.</span>${cell(i)}${cell(i + 1)}</div>`;
    }

    $('review').innerHTML = `<header class="bar"><button class="iconbtn bare" data-a="back" aria-label="Назад">${icon('back')}</button>
        <div class="bt"><b>${esc(g.opp || 'Партия')}</b><small>${g.me === 'w' ? 'белыми' : 'чёрными'}${tcText(g.tc) ? ', ' + tcText(g.tc) : ''}</small></div>
        <button class="iconbtn" data-a="rvmore" aria-label="Ещё">?</button></header>
      <div id="rvcounts" style="grid-template-columns:repeat(${keys.length},minmax(0,1fr))">${counts}</div>
      <div id="rvbox"><svg id="rvboard" class="board" viewBox="0 0 360 360" role="img" aria-label="Шахматная доска"></svg></div>
      <div id="rvbody"><div id="rvcard" aria-live="polite"></div><div id="rvlist">${rows}</div>
      <div id="rvctl">
        <button data-rv="first" aria-label="В начало">${ctlIcon('M6 5v14M19 5l-8 7 8 7')}</button>
        <button data-rv="prev" class="step" aria-label="Ход назад">${ctlIcon('M15 5l-8 7 8 7')}</button>
        <button data-rv="next" class="step" aria-label="Ход вперёд">${ctlIcon('M9 5l8 7-8 7')}</button>
        <button data-rv="last" aria-label="В конец">${ctlIcon('M18 5v14M5 5l8 7-8 7')}</button>
        <button data-rv="err" class="err"${errorPlies().length ? '' : ' disabled'}>К ошибке</button>
      </div></div>`;
    return true;
  }

  function renderReview() {
    const g = gameById(S.ui.rv);
    if (!g) return go('games', { replace: true });
    // дерево страницы строится заново только для другой партии или новых оценок
    if (!V || V.g !== g || V.at !== (g.scan && g.scan.at) || !$('rvboard')) { if (!build(g)) return go('games', { replace: true }); }
    board();
    card();
    current();
    if (!g.scan && !g.err) Scan.request(g.id);
  }

  function reviewScan(type, id) {
    if (S.ui.screen !== 'review' || !V || id !== V.g.id) return;
    if (type === 'progress') card(); else renderReview();
  }

  /* ---------- кнопки: тап и удержание ---------- */
  let holdT = 0, repeatT = 0;
  const release = () => { clearTimeout(holdT); clearInterval(repeatT); };
  function wireReview() {
    const el = $('review');
    el.addEventListener('pointerdown', e => {
      const b = e.target.closest('.step');
      if (!b || e.button || !V) return;
      const dir = b.dataset.rv === 'prev' ? -1 : 1;
      release();
      setPly(V.ply + dir, true);
      holdT = setTimeout(() => { repeatT = setInterval(() => { if (S.ui.screen !== 'review' || !setPly(V.ply + dir)) release(); }, 130); }, 350);
    });
    addEventListener('pointerup', release);
    addEventListener('pointercancel', release);
    el.addEventListener('contextmenu', e => { if (e.target.closest('#rvctl')) e.preventDefault(); });
    el.addEventListener('click', e => {
      if (!V) return;
      const p = e.target.closest('[data-ply]');
      if (p) return void setPly(+p.dataset.ply, true);
      const b = e.target.closest('[data-rv]');
      if (!b) return;
      const what = b.dataset.rv;
      if (what === 'first') setPly(0);
      else if (what === 'last') setPly(V.mv.length);
      else if (what === 'err') { const list = errorPlies(); if (list.length) setPly(list.find(x => x > V.ply) || list[0], true); }
      else if (!e.detail) setPly(V.ply + (what === 'prev' ? -1 : 1), true); // клавиатура: без касания pointerdown не было
    });
  }

  Object.assign(window, { openReview, renderReview, reviewScan, wireReview });
})();

// «10 мин», «15 мин +10 с»
function tcText(tc) {
  const m = /^(\d+)(?:\+(\d+))?$/.exec(tc || '');
  if (!m) return /^1\//.test(tc || '') ? 'по переписке' : '';
  return `${m[1] < 60 ? m[1] + ' с' : Math.round(m[1] / 60) + ' мин'}${m[2] ? ` +${m[2]} с` : ''}`;
}
