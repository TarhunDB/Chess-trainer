'use strict';
/* Вставленный PGN: партии разбирает движок в телефоне, зевки и упущенные маты уходят в задачи. */
(() => {
  const state = { busy: false, text: '', note: '' };
  function say(t) {
    state.note = t;
    document.querySelectorAll('[data-pgnprog]').forEach(el => { el.textContent = t; });
  }

  function parse(text) {
    return text.replace(/\r/g, '').split(/(?=^[ \t]*\[Event )/m).map(s => s.trim()).filter(Boolean).map(raw => {
      const h = {};
      for (const m of raw.matchAll(/^\s*\[(\w+)\s+"([^"]*)"\]\s*$/gm)) h[m[1]] = m[2];
      let body = raw.replace(/^\s*\[\w+\s+"[^"]*"\]\s*$/gm, ' ').replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
      while (/\([^()]*\)/.test(body)) body = body.replace(/\([^()]*\)/g, ' ');
      const tokens = body.replace(/\d+\.(\.\.)?/g, ' ').split(/\s+/).filter(t => t && !/^(1-0|0-1|1\/2-1\/2|\*|\$\d+)$/.test(t));
      return { h, tokens, raw };
    });
  }

  async function evalFen(fen) {
    const c = new Chess(fen);
    if (c.in_checkmate()) return { cp: -10000, mate: 0, u: null };
    if (c.game_over()) return { cp: 0, mate: null, u: null };
    const r = await Eng.ask(fen, { depth: 11, multipv: 1 }, 1);
    return r && r.lines[0] ? { cp: r.lines[0].cp, mate: r.lines[0].mate, u: r.lines[0].u } : null;
  }

  // время партии по заголовкам: для порядка в списке
  function playedAt(h) {
    const d = (h.UTCDate || h.Date || '').replace(/\./g, '-');
    const v = Date.parse(h.UTCDate && h.UTCTime ? `${d}T${h.UTCTime}Z` : `${d}T${/^\d\d:\d\d:\d\d/.test(h.EndTime || '') ? h.EndTime.slice(0, 8) : '12:00:00'}`);
    return Number.isNaN(v) ? Date.now() : v;
  }
  const seconds = t => t.split(':').reduce((a, x) => a * 60 + parseFloat(x), 0);

  async function one(game, colorSel, label) {
    const h = game.h, w = (h.White || '').toLowerCase(), b = (h.Black || '').toLowerCase(), nick = S.set.nick.trim().toLowerCase();
    const me = nick && w === nick ? 'w' : nick && b === nick ? 'b' : colorSel;
    if (!me) throw new Error('не нашёл твой ник, выбери цвет');
    if (h.Variant && !/^(chess|standard|from position)$/i.test(h.Variant)) throw new Error('это не обычные шахматы');
    const c = new Chess();
    if (h.FEN && !c.load(h.FEN)) throw new Error('не читается начальная позиция');
    const fens = [c.fen()], mv = [];
    for (const t of game.tokens) {
      const m = c.move(t.replace(/[!?]+$/, ''), { sloppy: true });
      if (!m) throw new Error(`не понял ход «${t}»`);
      mv.push({ u: uciOf(m), san: m.san });
      fens.push(c.fen());
    }
    if (mv.length < 2) throw new Error('не вижу ходов');
    const id = 'p' + hashStr(mv.map(m => m.u).join('') + w + b + (h.Date || h.UTCDate || '') + (h.EndTime || ''));
    const again = S.games.some(g => g.id === id);
    const opp = (me === 'w' ? h.Black : h.White) || 'соперник';

    // часы: остаток после каждого полухода и сколько ушло на ход
    const clk = [...game.raw.matchAll(/%clk\s+([\d:.]+)/g)].map(m => seconds(m[1]));
    const tc = /^(\d+)(?:\+(\d+))?$/.exec(h.TimeControl || '');
    const spent = i => {
      if (!tc || clk.length !== mv.length) return null;
      const before = i >= 2 ? clk[i - 2] : +tc[1];
      return Math.max(0, Math.round((before - clk[i] + +(tc[2] || 0)) * 10) / 10);
    };

    // быстрый проход по всем позициям, потом подозрительные ходы на полной глубине
    const ev = [];
    for (let i = 0; i < fens.length; i++) {
      say(`${label}: позиция ${i + 1} из ${fens.length}…`);
      const e = await evalFen(fens[i]);
      if (!e) throw new Error('движок не ответил');
      ev.push(e);
    }
    const sus = [];
    for (let i = 0; i < mv.length; i++) {
      if (turnOf(fens[i]) !== me || mv[i].u === ev[i].u) continue;
      const bef = ev[i], aft = ev[i + 1], drop = wp(bef.cp) - wp(-aft.cp);
      const missed = bef.mate > 0 && bef.mate <= 3 && !(aft.mate < 0 || aft.cp === -10000);
      if (missed || drop >= .15) sus.push({ i, drop: missed ? 1 : drop });
    }
    sus.sort((x, y) => y.drop - x.drop);
    const bad = [], list = sus.slice(0, 12);
    for (let k = 0; k < list.length; k++) {
      const i = list[k].i;
      say(`${label}: проверяю ошибку ${k + 1} из ${list.length}…`);
      const an = await analyzePos(fens[i], mv[i].u, 1);
      if (!an) throw new Error('движок не ответил');
      const best = an.moves[an.best], p = an.moves[mv[i].u];
      if (!p || an.best === mv[i].u) continue;
      const mate = missedMate(best, p);
      if (!mate && !isBlunder(best, p)) continue;
      const bid = bankAdd({ fen: fens[i], played: mv[i].u, playedSan: mv[i].san, kind: mate ? 'mate' : 'blunder', last: i ? mv[i - 1].u : null, moveNo: +fens[i].split(' ')[5], src: { type: 'pgn', label: opp, game: id }, an, once: again, time: spent(i) });
      if (bid && !bad.includes(bid)) bad.push(bid);
    }

    // позиции для «Под боем»
    for (let i = 8; i < mv.length; i++) {
      if (turnOf(fens[i]) === me && (hanging(fens[i], me).length || hanging(fens[i], other(me)).length)) poolAdd(fens[i], mv[i - 1].u);
    }
    const result = h.Result === '1/2-1/2' ? 'draw' : h.Result === '1-0' || h.Result === '0-1' ? ((h.Result === '1-0') === (me === 'w') ? 'win' : 'loss') : null;
    addGame({
      id, at: playedAt(h), src: 'pgn', mode: 'chess', size: 8, me, opp, oppElo: +(me === 'w' ? h.BlackElo : h.WhiteElo) || null, myElo: +(me === 'w' ? h.WhiteElo : h.BlackElo) || null,
      date: h.Date || h.UTCDate || null, tc: h.TimeControl || null, result, start: h.FEN || null, link: h.Link || null,
      moves: mv.map(m => m.san), clk: clk.length ? clk : null, bad, pgn: game.raw.slice(0, 20000)
    });
    save();
    return bad.length;
  }

  async function run(text, color) {
    if (state.busy) return;
    const games = parse(text);
    if (!games.length) return say('Сначала вставь PGN партии в поле выше.');
    state.busy = true;
    state.text = text;
    refresh();
    let found = 0, done = 0;
    const errs = [];
    for (let k = 0; k < games.length; k++) {
      try { found += await one(games[k], color, `Партия ${k + 1} из ${games.length}`); done++; }
      catch (e) { errs.push(`партия ${k + 1}: ${e.message}`); }
      if (S.ui.screen === 'games') render();
    }
    state.busy = false;
    const sum = `Разобрано партий: ${done} из ${games.length}. Зевков и упущенных матов: ${found}${found ? ', они в задачах.' : '.'}${errs.length ? ' Не вышло: ' + errs.join('; ') + '.' : ''}`;
    say(sum);
    if (!errs.length) state.text = '';
    if (!Sheet.open) toast(sum, 6000);
    refresh();
    render();
  }

  function refresh() {
    const go = $('impgo'), box = $('imp');
    if (go) go.disabled = state.busy;
    if (box && !state.busy && !state.text) box.value = '';
  }

  function openPgn() {
    let color = '';
    const el = Sheet.show(`<h2>Вставить PGN</h2>
      <p class="muted">Скопируй PGN партии на chess.com и вставь сюда. Можно несколько партий сразу.</p>
      <textarea id="imp" aria-label="Текст PGN" placeholder="[Event &quot;Live Chess&quot;] …"></textarea>
      <div class="label">Твой цвет</div>
      <div class="seg" style="grid-template-columns:repeat(3,minmax(0,1fr))">${[['', 'По нику'], ['w', 'Белые'], ['b', 'Чёрные']].map(([v, t]) => `<button data-c="${v}" aria-pressed="${!v}">${t}</button>`).join('')}</div>
      <p data-pgnprog></p>
      <button class="btn primary" id="impgo">Разобрать</button>
      <button class="btn" data-sheet="close">Закрыть</button>`);
    $('imp').value = state.text;
    say(state.busy ? state.note : '');
    refresh();
    el.onclick = e => {
      const c = e.target.closest('[data-c]');
      if (c) {
        color = c.dataset.c;
        el.querySelectorAll('[data-c]').forEach(x => x.setAttribute('aria-pressed', x === c));
      } else if (e.target.closest('#impgo')) run($('imp').value, color);
    };
  }

  Object.assign(window, { openPgn, pgnParse: parse, pgnState: state });
})();
