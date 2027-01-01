'use strict';
/* Состояние в памяти, сохранение в IndexedDB (db.js), банк задач и ошибки, повторения, задачи из файла. */
const dayStr = (add = 0) => { const d = new Date(); d.setDate(d.getDate() + add); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

const defaults = () => ({
  set: { color: 'w', level: 1, guard: true, clock: 0, nick: '', since: '', rapidOnly: true, theme: 'dark', sound: true, vibrate: true, setupDone: false, debuts: false },
  st: { games: 0, wins: 0, bad: 0, abandoned: 0, solved: {} },
  g: null, z: null,
  bank: {}, rv: {}, games: [], mistakes: {},
  pool: [], ex: { n: 0, right: 0, run: 0, best: 0 },
  deb: { done: 0, total: 0, lines: {}, scen: -1, cur: null },
  eg: {}, egst: {},
  ui: { mode: '', ep: 'Q' },
  cc: null, // последнее обновление партий с chess.com
  sync: { key: '', done: {} }, // какие прошлые месяцы уже загружены целиком
  bk: { at: 0, later: 0 } // когда был бэкап и до какого времени не напоминать
});
let S = defaults();
const KV = ['set', 'st', 'g', 'z', 'rv', 'pool', 'ex', 'deb', 'eg', 'egst', 'ui', 'cc', 'sync', 'bk'];
// партий и ошибок со временем тысячи: пишем только отмеченные touch(), а не сравниваем всё при каждом сохранении
const saved = new Map(); // настройки и прочие мелкие записи: что уже лежит в базе
const dirty = { games: new Set(), mistakes: new Set(), tasks: new Set() };
const touch = (store, id) => dirty[store].add(id);
const gameById = id => S.games.find(g => g.id === id);
// frozen: идёт восстановление из файла, старое состояние из памяти в базу больше не пишется
let newAttempts = [], flushT = 0, flushing = null, storageFailed = false, frozen = false;

async function load() {
  await DB.open();
  const [games, mistakes, tasks, kv] = await Promise.all(['games', 'mistakes', 'tasks', 'kv'].map(DB.all));
  const d = defaults(), raw = {};
  kv.forEach(r => { raw[r.k] = r.v; saved.set(r.k, JSON.stringify(r.v)); });
  S = Object.assign(d, raw);
  for (const k of ['set', 'st', 'ex', 'deb', 'ui', 'sync', 'bk']) S[k] = Object.assign(defaults()[k], raw[k]);
  // кто прошёл первый запуск до появления выбора, у того дебюты остаются включёнными
  if (raw.set && raw.set.setupDone && raw.set.debuts === undefined) S.set.debuts = true;
  S.games = games.sort((a, b) => b.at - a.at);
  S.mistakes = {}; S.bank = {};
  mistakes.forEach(m => { S.mistakes[m.id] = m; });
  tasks.forEach(t => { S.bank[t.id] = t; });
}
// всё, что изменилось с прошлой записи, уходит одной транзакцией
function flush() {
  clearTimeout(flushT); flushT = 0;
  if (frozen) return Promise.resolve();
  if (flushing) return flushing.then(flush);
  const ops = [], marks = [], sent = [];
  const get = { games: gameById, mistakes: id => S.mistakes[id], tasks: id => S.bank[id] };
  for (const store of ['games', 'mistakes', 'tasks']) {
    for (const id of dirty[store]) {
      const v = get[store](id);
      if (v) ops.push([store, 'put', v]);
      sent.push([store, id]);
    }
    dirty[store].clear();
  }
  KV.forEach(k => {
    const body = JSON.stringify(S[k] === undefined ? null : S[k]);
    if (saved.get(k) === body) return;
    ops.push(['kv', 'put', { k, v: JSON.parse(body) }]);
    marks.push([k, body]);
  });
  const tries = newAttempts;
  newAttempts = [];
  tries.forEach(a => ops.push(['attempts', 'put', a]));
  if (!ops.length) return Promise.resolve();
  const failed = e => {
    console.error('save', e);
    sent.forEach(([store, id]) => touch(store, id));
    newAttempts = tries.concat(newAttempts);
    if (!storageFailed) toast('Не удалось сохранить: память телефона недоступна или заполнена.', 6000);
    storageFailed = true;
  };
  let write;
  try { write = DB.write(ops); } catch (e) { failed(e); return Promise.resolve(); }
  flushing = write.then(() => {
    marks.forEach(([k, body]) => saved.set(k, body));
    storageFailed = false;
  }, failed).finally(() => { flushing = null; });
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
  touch('mistakes', id);
  S.mistakes[id] = {
    id, task, at: Date.now(), game: (x.src && x.src.game) || null, source: (x.src && x.src.type) || 'bot',
    fen: x.fen, fenAfter: x.played ? fenAfter(x.fen, x.played) : null, played: x.played || null, prev: x.last || null, moveNo: x.moveNo || null, kind: x.kind || 'blunder',
    before: x.before || (x.an && x.an.moves[x.an.best]) || null, after: x.after || (x.an && x.played && x.an.moves[x.played]) || null,
    best: (x.before && x.before.pv && x.before.pv[0]) || (x.an && x.an.best) || null,
    time: x.time === undefined ? null : x.time, grade: x.grade || null, tags: [], engine: 'sf10-wasm', depth: x.depth || (x.an && x.an.d) || null, rules: 2, mode: 'chess', size: 8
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
    // повторный разбор той же партии не возвращает задачу, которую движок уже снял
    if (!it.deleted && !x.once) it.off = false;
    it.up = Date.now();
  } else {
    let id = 'm' + hashStr(key);
    it = S.bank[id] = { id, key, fen: x.fen, kind: x.kind || 'blunder', played: x.played || null, playedSan: x.playedSan || null, also: [], last: x.last || null, moveNo: x.moveNo || null, src: x.src, at: x.at || Date.now(), up: Date.now(), times: 1, an: x.an || null, off: false };
  }
  touch('tasks', it.id);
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
  touch('games', rec.id);
  save();
}
// удалённая задача не возвращается при повторном разборе и импорте; ошибка остаётся в статистике
function setDeleted(id, deleted) {
  const it = S.bank[id];
  if (!it) return;
  it.deleted = deleted; it.up = Date.now();
  touch('tasks', id);
  save();
}
// позиции для «Что под боем?»; когда их слишком много, уходят позиции из самых старых партий
let poolRev = 0; // меняется с каждой новой позицией: длина полного списка не растёт
function poolAdd(fen, last, at = Date.now()) {
  const k = fkey(fen);
  if (S.pool.some(p => fkey(p.fen) === k)) return;
  S.pool.push({ fen, last: last || null, at });
  poolRev++;
  while (S.pool.length > 300) {
    let old = 0;
    S.pool.forEach((p, i) => { if ((p.at || 0) < (S.pool[old].at || 0)) old = i; });
    S.pool.splice(old, 1);
  }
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
  touch('tasks', it.id);
  return old ? 'upd' : 'new';
}
function importTasks(text) {
  let data;
  try { data = JSON.parse(text); } catch (e) { return { error: 'Файл не читается: это не JSON.' }; }
  if (data && data.app === 'trainer-backup') return { error: 'Это файл бэкапа: жми «Восстановить из файла».' };
  const list = Array.isArray(data) ? data : data && Array.isArray(data.tasks) ? data.tasks : data && data.fen ? [data] : null;
  if (!list) return { error: 'В файле нет задач.' };
  const n = { new: 0, upd: 0, same: 0, bad: 0 };
  list.forEach(d => n[takeTask(d)]++);
  save();
  return n;
}
