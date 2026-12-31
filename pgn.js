'use strict';
/* PGN: разбор текста в запись партии (общий для вставки и chess.com) и шторка «Вставить PGN». */
function pgnParse(text) {
  return text.replace(/\r/g, '').split(/(?=^[ \t]*\[Event )/m).map(s => s.trim()).filter(Boolean).map(raw => {
    const h = {};
    for (const m of raw.matchAll(/^\s*\[(\w+)\s+"([^"]*)"\]\s*$/gm)) h[m[1]] = m[2];
    let body = raw.replace(/^\s*\[\w+\s+"[^"]*"\]\s*$/gm, ' ').replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
    while (/\([^()]*\)/.test(body)) body = body.replace(/\([^()]*\)/g, ' ');
    const tokens = body.replace(/\d+\.(\.\.)?/g, ' ').split(/\s+/).filter(t => t && !/^(1-0|0-1|1\/2-1\/2|\*|\$\d+)$/.test(t));
    return { h, tokens, raw };
  });
}
// то, что берётся из самого PGN: ходы, часы, начальная позиция
function pgnRecord(game, me) {
  const h = game.h;
  const seconds = t => t.split(':').reduce((a, x) => a * 60 + parseFloat(x), 0);
  const moves = game.tokens.map(t => t.replace(/[!?]+$/, ''));
  const clk = [...game.raw.matchAll(/%clk\s+([\d:.]+)/g)].map(m => seconds(m[1]));
  return {
    mode: 'chess', size: 8, me, moves, clk: clk.length && clk.length === moves.length ? clk : null,
    start: h.FEN || null, date: h.Date || h.UTCDate || null, tc: h.TimeControl || null, pgn: game.raw.slice(0, 20000)
  };
}

(() => {
  let typed = '';

  // время партии по заголовкам: для порядка в списке
  function playedAt(h) {
    const d = (h.UTCDate || h.Date || '').replace(/\./g, '-');
    const v = Date.parse(h.UTCDate && h.UTCTime ? `${d}T${h.UTCTime}Z` : `${d}T${/^\d\d:\d\d:\d\d/.test(h.EndTime || '') ? h.EndTime.slice(0, 8) : '12:00:00'}`);
    return Number.isNaN(v) ? Date.now() : v;
  }

  // вставленная партия: ходы проверяются сразу, чтобы ошибку было видно на месте
  function take(game, colorSel) {
    const h = game.h, w = (h.White || '').toLowerCase(), b = (h.Black || '').toLowerCase(), nick = S.set.nick.trim().toLowerCase();
    const me = nick && w === nick ? 'w' : nick && b === nick ? 'b' : colorSel;
    if (!me) throw new Error('не нашёл твой ник, выбери цвет');
    if (h.Variant && !/^(chess|standard|from position)$/i.test(h.Variant)) throw new Error('это не обычные шахматы');
    const rec = pgnRecord(game, me);
    if (rec.moves.length < 2) throw new Error('не вижу ходов');
    const { fens, mv } = replayGame(rec);
    const id = 'p' + hashStr(mv.map(m => m.u).join('') + w + b + (h.Date || h.UTCDate || '') + (h.EndTime || ''));
    const old = gameById(id) || (h.Link && S.games.find(g => g.link === h.Link));
    if (old) return old.id;
    const result = h.Result === '1/2-1/2' ? 'draw' : h.Result === '1-0' || h.Result === '0-1' ? ((h.Result === '1-0') === (me === 'w') ? 'win' : 'loss') : null;
    addGame(Object.assign(rec, {
      id, src: 'pgn', at: playedAt(h), link: h.Link || null, result, opp: (me === 'w' ? h.Black : h.White) || 'соперник',
      oppElo: +(me === 'w' ? h.BlackElo : h.WhiteElo) || null, myElo: +(me === 'w' ? h.WhiteElo : h.BlackElo) || null,
      fin: fens[fens.length - 1].split(' ')[0]
    }));
    return id;
  }

  function run(color) {
    const say = t => { $('impmsg').textContent = t; };
    const games = pgnParse($('imp').value), ids = [], errs = [];
    if (!games.length) return say('Сначала вставь PGN партии в поле выше.');
    games.forEach((g, k) => {
      try { ids.push(take(g, color)); }
      catch (e) { errs.push(games.length > 1 ? `партия ${k + 1}: ${e.message}` : e.message); }
    });
    if (!ids.length) return say(`Не вышло: ${errs.join('; ')}.`);
    typed = errs.length ? $('imp').value : '';
    // вставленные партии разбираются раньше остальных, по порядку вставки
    Scan.front = [...new Set([...ids, ...Scan.front])];
    Scan.kick();
    openReview(ids[0]);
    if (errs.length) toast(`Не вышло: ${errs.join('; ')}.`, 6000);
  }

  function openPgn() {
    let color = '';
    const el = Sheet.show(`<h2>Вставить PGN</h2>
      <p class="muted">Скопируй PGN партии на chess.com и вставь сюда. Можно несколько партий сразу.</p>
      <textarea id="imp" aria-label="Текст PGN" placeholder="[Event &quot;Live Chess&quot;] …"></textarea>
      <div class="label">Твой цвет</div>
      <div class="seg" style="grid-template-columns:repeat(3,minmax(0,1fr))">${[['', 'По нику'], ['w', 'Белые'], ['b', 'Чёрные']].map(([v, t]) => `<button data-c="${v}" aria-pressed="${!v}">${t}</button>`).join('')}</div>
      <p id="impmsg" role="status"></p>
      <button class="btn primary" id="impgo">Открыть на доске</button>
      <button class="btn" data-sheet="close">Закрыть</button>`);
    $('imp').value = typed;
    $('imp').oninput = e => { typed = e.target.value; };
    el.onclick = e => {
      const c = e.target.closest('[data-c]');
      if (c) {
        color = c.dataset.c;
        el.querySelectorAll('[data-c]').forEach(x => x.setAttribute('aria-pressed', x === c));
      } else if (e.target.closest('#impgo')) run(color);
    };
  }

  window.openPgn = openPgn;
})();
