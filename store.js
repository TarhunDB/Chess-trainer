'use strict';
/* Состояние в памяти, сохранение в IndexedDB (db.js), банк задач и ошибки, повторения, задачи из файла. */
const dayStr = (add = 0) => { const d = new Date(); d.setDate(d.getDate() + add); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

const defaults = () => ({
  set: { color: 'w', level: 1, guard: true, clock: 0, nick: '', since: '', rapidOnly: true, theme: 'dark', sound: true, vibrate: true, setupDone: false },
  st: { games: 0, wins: 0, bad: 0, abandoned: 0, solved: {} },
  g: null, z: null,
  bank: {}, rv: {}, games: [], mistakes: {},
  pool: [], ex: { n: 0, right: 0, run: 0, best: 0 },
  deb: { done: 0, total: 0, lines: {}, scen: -1, cur: null },
  eg: {}, egst: {},
  ui: { mode: '', ep: 'Q' },
  cc: null // последняя проверка chess.com
});
let S = defaults();
const KV = ['set', 'st', 'g', 'z', 'rv', 'pool', 'ex', 'deb', 'eg', 'egst', 'ui', 'cc'];
const saved = { games: new Map(), mistakes: new Map(), tasks: new Map(), kv: new Map() };
let newAttempts = [], flushT = 0, flushing = null, storageFailed = false;

async function load() {
  await DB.open();
  const [games, mistakes, tasks, kv] = await Promise.all(['games', 'mistakes', 'tasks', 'kv'].map(DB.all));
  const d = defaults(), raw = {};
  kv.forEach(r => { raw[r.k] = r.v; saved.kv.set(r.k, JSON.stringify(r.v)); });
  S = Object.assign(d, raw);
  for (const k of ['set', 'st', 'ex', 'deb', 'ui']) S[k] = Object.assign(defaults()[k], raw[k]);
  S.games = games.sort((a, b) => b.at - a.at);
  S.mistakes = {}; S.bank = {};
  games.forEach(g => saved.games.set(g.id, JSON.stringify(g)));
  mistakes.forEach(m => { S.mistakes[m.id] = m; saved.mistakes.set(m.id, JSON.stringify(m)); });
  tasks.forEach(t => { S.bank[t.id] = t; saved.tasks.set(t.id, JSON.stringify(t)); });
}
// всё, что изменилось с прошлой записи, уходит одной транзакцией
function flush() {
  clearTimeout(flushT); flushT = 0;
  if (flushing) return flushing.then(flush);
  const ops = [], marks = [];
  const diff = (map, store, id, value) => {
    const body = JSON.stringify(value);
    if (map.get(id) === body) return;
    ops.push([store, 'put', JSON.parse(store === 'kv' ? `{"k":${JSON.stringify(id)},"v":${body}}` : body)]);
    marks.push([map, id, body]);
  };
  S.games.forEach(g => diff(saved.games, 'games', g.id, g));
  Object.values(S.mistakes).forEach(m => diff(saved.mistakes, 'mistakes', m.id, m));
  Object.values(S.bank).forEach(t => diff(saved.tasks, 'tasks', t.id, t));
  KV.forEach(k => diff(saved.kv, 'kv', k, S[k] === undefined ? null : S[k]));
  const tries = newAttempts;
  newAttempts = [];
  tries.forEach(a => ops.push(['attempts', 'put', a]));
  if (!ops.length) return Promise.resolve();
  flushing = DB.write(ops).then(() => {
    marks.forEach(([map, id, body]) => map.set(id, body));
    storageFailed = false;
  }, e => {
    console.error('save', e);
    newAttempts = tries.concat(newAttempts);
    if (!storageFailed) toast('Не удалось сохранить: память телефона недоступна или заполнена.', 6000);
    storageFailed = true;
  }).finally(() => { flushing = null; });
  return flushing;
}
function save() { if (!flushT) flushT = setTimeout(flush, 30); }
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
addEventListener('pagehide', flush);

const logAttempt = a => { newAttempts.push(a); save(); };

/* ---------- задачи и ошибки: одна позиция = одна задача, каждая ошибка записана отдельно ---------- */
const taskByKey = key => Object.values(S.bank).find(it => it.key === key);
const validFen = fen => typeof fen === 'string' && !!new Chess().load(fen);

function mistakeAdd(x, task) {
  const id = 'e' + hashStr(`${fkey(x.fen)}|${(x.src && x.src.game) || ''}|${x.played || ''}|${x.moveNo || ''}`);
  if (S.mistakes[id]) return;
  S.mistakes[id] = {
    id, task, at: Date.now(), game: (x.src && x.src.game) || null, source: (x.src && x.src.type) || 'bot',
    fen: x.fen, fenAfter: x.played ? fenAfter(x.fen, x.played) : null, played: x.played || null, prev: x.last || null, moveNo: x.moveNo || null, kind: x.kind || 'blunder',
    before: x.before || (x.an && x.an.moves[x.an.best]) || null, after: x.after || (x.an && x.played && x.an.moves[x.played]) || null,
    best: (x.before && x.before.pv && x.before.pv[0]) || (x.an && x.an.best) || null,
    time: x.time === undefined ? null : x.time, tags: [], engine: 'sf10-wasm', depth: x.depth || (x.an && x.an.d) || null, rules: 1, mode: 'chess', size: 8
  };
}
function bankAdd(x) {
  const key = fkey(x.fen);
  let it = taskByKey(key);
  if (it) {
    if (!x.once) it.times++;
    if (x.played && !it.played) { it.played = x.played; it.playedSan = x.playedSan; }
    else if (x.played && x.played !== it.played && !it.also.includes(x.played)) it.also.push(x.played);
    it.last = it.last || x.last || null; it.moveNo = it.moveNo || x.moveNo || null;
    if (x.kind === 'mate') it.kind = 'mate';
    if (x.an && !it.an) it.an = x.an;
    if (!it.deleted) it.off = false;
    it.up = Date.now();
  } else {
    let id = 'm' + hashStr(key);
    it = S.bank[id] = { id, key, fen: x.fen, kind: x.kind || 'blunder', played: x.played || null, playedSan: x.playedSan || null, also: [], last: x.last || null, moveNo: x.moveNo || null, src: x.src, at: Date.now(), up: Date.now(), times: 1, an: x.an || null, off: false };
  }
  mistakeAdd(x, it.id);
  // ошибся так же ещё раз: выученная задача возвращается
  const r = S.rv[it.id];
  if (r && !x.once && r.stage === 3) { r.stage = 0; r.due = dayStr(0); }
  save();
  return it.id;
}
// повторения: после провала через 1, 3 и 7 дней
function rvResult(id, ok) {
  const r = S.rv[id] || { stage: null, due: null, fails: 0, wins: 0, solved: false };
  if (!ok) { r.fails++; r.stage = 0; r.due = dayStr(1); }
  else {
    r.wins++; r.solved = true;
    if (r.stage === null) r.stage = 3;
    else if (r.stage < 3 && r.due <= dayStr(0)) { r.stage++; r.due = r.stage < 3 ? dayStr([1, 3, 7][r.stage]) : null; }
  }
  r.last = Date.now(); S.rv[id] = r; save();
}
function addGame(rec) {
  const i = S.games.findIndex(x => x.id === rec.id);
  if (i >= 0) S.games[i] = rec; else S.games.unshift(rec);
  save();
}
// позиции для «Что под боем?»
function poolAdd(fen, last) {
  const k = fkey(fen);
  if (S.pool.some(p => fkey(p.fen) === k)) return;
  S.pool.push({ fen, last: last || null });
  if (S.pool.length > 300) S.pool.splice(0, S.pool.length - 300);
}

/* ---------- задачи тренера из файла (формат claude/engine/puzzle.py или список таких задач) ---------- */
const isUci = u => typeof u === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(u);
const goodAn = an => !!an && typeof an === 'object' && !!an.moves && isUci(an.best) && !!an.moves[an.best] &&
  Object.entries(an.moves).every(([u, e]) => isUci(u) && e && typeof e.cp === 'number' && Array.isArray(e.pv) && e.pv.every(isUci));
function takeTask(d) {
  if (!d || !validFen(d.fen)) return 'bad';
  const key = fkey(d.fen), rev = +d.rev || 1, cid = String(d.id || 'f' + hashStr(key)).slice(0, 40);
  const old = taskByKey(key);
  if (old && old.coachId === cid && old.coachRev === rev) return 'same';
  const id = old ? old.id : /^[\w-]{1,40}$/.test(cid) && !S.bank[cid] ? cid : 'm' + hashStr(key);
  const played = isUci(d.played) ? d.played : null;
  const it = old || { id, key, fen: d.fen, played, playedSan: null, also: [], last: null, moveNo: +d.moveNo || null, times: 1, at: +d.at || Date.now() };
  if (old && played && !old.played) old.played = played;
  else if (old && played && old.played !== played && !old.also.includes(played)) old.also.push(played);
  Object.assign(it, {
    kind: ['mate', 'keep'].includes(d.kind) ? d.kind : 'blunder', src: { type: 'coach', label: 'тренер' }, title: d.t ? String(d.t) : it.title,
    why: String(d.why || ''), ask: String(d.ask || ''), coachId: cid, coachRev: rev, off: !!d.off && !it.deleted, up: Date.now()
  });
  if (isUci(d.last)) it.last = d.last;
  if (/^[a-h][1-8]$/.test(d.lastTo || '')) it.lastTo = d.lastTo;
  if (goodAn(d.an)) it.an = JSON.parse(JSON.stringify(d.an));
  if (d.mate && typeof d.mate === 'object' && Object.keys(d.mate).every(isUci)) it.mate = d.mate;
  S.bank[it.id] = it;
  return old ? 'upd' : 'new';
}
function importTasks(text) {
  let data;
  try { data = JSON.parse(text); } catch (e) { return { error: 'Файл не читается: это не JSON.' }; }
  const list = Array.isArray(data) ? data : data && Array.isArray(data.tasks) ? data.tasks : data && data.fen ? [data] : null;
  if (!list) return { error: 'В файле нет задач.' };
  const n = { new: 0, upd: 0, same: 0, bad: 0 };
  list.forEach(d => n[takeTask(d)]++);
  save();
  return n;
}
