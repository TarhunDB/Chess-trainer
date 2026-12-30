// Таблицы окончаний «король и фигура против короля»: точный результат и число полуходов до мата.
// Клетки: a1=0, h1=7, a8=56. W: ход белых, B: ход чёрных. -1 значит ничья или невозможная позиция.
const dist = (a, b) => Math.max(Math.abs((a & 7) - (b & 7)), Math.abs((a >> 3) - (b >> 3)));
const ADJ = [...Array(64)].map((_, s) => [...Array(64).keys()].filter(t => dist(s, t) === 1));
const RAYS = {};
for (const p of ['Q', 'R']) {
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]].concat(p === 'Q' ? [[1, 1], [1, -1], [-1, 1], [-1, -1]] : []);
  RAYS[p] = [...Array(64)].map((_, s) => dirs.map(([df, dr]) => {
    const ray = []; let f = (s & 7) + df, r = (s >> 3) + dr;
    while (f >= 0 && f < 8 && r >= 0 && r < 8) { ray.push(r * 8 + f); f += df; r += dr; }
    return ray;
  }));
}
// бьёт ли белая фигура p с поля x поле sq, если мешать может только поле block
function attacks(p, x, sq, block) {
  if (p === 'P') return ((x & 7) > 0 && sq === x + 7) || ((x & 7) < 7 && sq === x + 9);
  if (x === sq) return false;
  const df = (sq & 7) - (x & 7), dr = (sq >> 3) - (x >> 3);
  if (!(df === 0 || dr === 0 || (p === 'Q' && Math.abs(df) === Math.abs(dr)))) return false;
  const step = Math.sign(dr) * 8 + Math.sign(df);
  for (let t = x + step; t !== sq; t += step) if (t === block) return false;
  return true;
}
const tkey = (wk, bk, x) => wk + 64 * (bk + 64 * x);
function blackMoves(p, wk, bk, x) {
  return ADJ[bk].filter(t => t !== wk && dist(t, wk) > 1 && (t === x || !attacks(p, x, t, wk)));
}
function whiteMoves(p, wk, bk, x) {
  const out = [];
  for (const t of ADJ[wk]) if (t !== x && t !== bk && dist(t, bk) > 1) out.push({ from: wk, to: t, k: true });
  if (p === 'P') {
    const t = x + 8;
    if (t !== wk && t !== bk) {
      out.push({ from: x, to: t, promo: (t >> 3) === 7 });
      if ((x >> 3) === 1 && t + 8 !== wk && t + 8 !== bk) out.push({ from: x, to: t + 8 });
    }
  } else {
    for (const ray of RAYS[p][x]) for (const t of ray) { if (t === wk || t === bk) break; out.push({ from: x, to: t }); }
  }
  return out;
}
// обратный перебор от матовых позиций
function buildTable(p, promo) {
  const W = new Int16Array(262144).fill(-1), B = new Int16Array(262144).fill(-1), C = new Uint8Array(262144);
  const buckets = [];
  const push = (d, i) => (buckets[d] || (buckets[d] = [])).push(i);
  for (let x = 0; x < 64; x++) {
    if (p === 'P' && (x < 8 || x > 55)) continue;
    for (let bk = 0; bk < 64; bk++) for (let wk = 0; wk < 64; wk++) {
      if (wk === x || bk === x || dist(wk, bk) < 2) continue;
      const i = tkey(wk, bk, x), check = attacks(p, x, bk, wk);
      const n = blackMoves(p, wk, bk, x).length;
      C[i] = n;
      if (!n && check) { B[i] = 0; push(0, i); }
      if (p === 'P' && x >= 48 && !check && x + 8 !== wk && x + 8 !== bk) {
        let best = 999;
        for (const T of promo) { const v = T.B[tkey(wk, bk, x + 8)]; if (v >= 0 && v + 1 < best) best = v + 1; }
        if (best < 999) push(best, i);
      }
    }
  }
  // чётные уровни это позиции с ходом чёрных, нечётные это ход белых
  for (let d = 0; d < buckets.length; d++) {
    for (const i of buckets[d] || []) {
      const wk = i & 63, bk = (i >> 6) & 63, x = i >> 12;
      if (d % 2 === 0) {
        const add = (a, b, c) => { const j = tkey(a, b, c); if (W[j] < 0) push(d + 1, j); };
        for (const w of ADJ[wk]) if (w !== x && dist(w, bk) > 1 && !attacks(p, x, bk, w)) add(w, bk, x);
        if (p === 'P') {
          const t = x - 8;
          if (t >= 8 && t !== wk && t !== bk) {
            if (!attacks(p, t, bk, wk)) add(wk, bk, t);
            if ((x >> 3) === 3 && t - 8 !== wk && t - 8 !== bk && !attacks(p, t - 8, bk, wk)) add(wk, bk, t - 8);
          }
        } else {
          for (const ray of RAYS[p][x]) for (const t of ray) {
            if (t === wk || t === bk) break;
            if (!attacks(p, t, bk, wk)) add(wk, bk, t);
          }
        }
      } else {
        if (W[i] >= 0) continue;
        W[i] = d;
        for (const b of ADJ[bk]) {
          if (b === x || dist(b, wk) < 2) continue;
          const j = tkey(wk, b, x);
          if (B[j] < 0 && C[j] > 0 && --C[j] === 0) { B[j] = d + 1; push(d + 1, j); }
        }
      }
    }
  }
  return { p, W, B };
}
const TABLES = {};
function table(p) {
  if (!TABLES[p]) TABLES[p] = p === 'P' ? buildTable('P', [table('Q'), table('R')]) : buildTable(p);
  return TABLES[p];
}
// лучшая защита чёрных
function bestBlack(T, wk, bk, x) {
  const moves = blackMoves(T.p, wk, bk, x);
  if (!moves.length) return null;
  if (moves.includes(x)) return { to: x, capture: true, draw: true };
  const draws = moves.filter(t => T.W[tkey(wk, t, x)] < 0);
  if (draws.length) {
    const aim = T.p === 'P' ? x + 8 : x;
    draws.sort((a, b) => dist(a, aim) - dist(b, aim));
    return { to: draws[0], draw: true };
  }
  let best = [], v = -1;
  for (const t of moves) {
    const w = T.W[tkey(wk, t, x)];
    if (w > v) { v = w; best = [t]; } else if (w === v) best.push(t);
  }
  return { to: best[Math.random() * best.length | 0] };
}
// лучший ход белых (для подсказки)
function bestWhite(p, wk, bk, x) {
  const T = table(p);
  let best = null, v = 999;
  for (const m of whiteMoves(p, wk, bk, x)) {
    if (m.promo) {
      for (const P of ['Q', 'R']) { const b = table(P).B[tkey(wk, bk, m.to)]; if (b >= 0 && b < v) { v = b; best = { ...m, piece: P }; } }
      continue;
    }
    const b = m.k ? T.B[tkey(m.to, bk, x)] : T.B[tkey(wk, bk, m.to)];
    if (b >= 0 && b < v) { v = b; best = m; }
  }
  return best;
}
