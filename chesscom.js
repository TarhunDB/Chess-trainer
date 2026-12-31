'use strict';
/* Партии с chess.com: только официальный открытый API, запросы по одному. Новые партии сохраняются и уходят на разбор. */
const CC = { api: 'https://api.chess.com/pub/player/', busy: false, again: false, onchange: null };

const ccFail = code => Object.assign(new Error(String(code)), { code });
// запасной способ из документации самого chess.com (JSONP): нужен, только если браузер не отдаёт обычный запрос
function ccJsonp(url) {
  return new Promise((res, rej) => {
    const name = 'cc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const s = document.createElement('script');
    const end = (f, v) => { clearTimeout(t); delete window[name]; s.remove(); f(v); };
    const t = setTimeout(() => end(rej, ccFail('timeout')), 15000);
    window[name] = data => end(res, data);
    s.onerror = () => end(rej, ccFail('network'));
    s.src = `${url}?callback=${name}`;
    document.head.appendChild(s);
  });
}
async function ccJson(url) {
  let r;
  try {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 20000);
    try { r = await fetch(url, { cache: 'no-cache', signal: stop.signal }); } finally { clearTimeout(t); }
  } catch (e) {
    if (!navigator.onLine) throw ccFail('offline');
    const data = await ccJsonp(url);
    if (!data || (!data.archives && !data.games)) throw ccFail(data && /not found/i.test(data.message || '') ? 404 : 'network');
    return data;
  }
  if (!r.ok) throw ccFail(r.status);
  try { return await r.json(); } catch (e) { throw ccFail('format'); }
}

const ccErrorText = (code, nick) => code === 404 || code === 410 ? `На chess.com нет игрока с ником «${nick}». Проверь ник в настройках.`
  : code === 429 ? 'Chess.com просит подождать. Попробуй через минуту.'
  : code === 'offline' ? 'Нет интернета. Всё остальное работает без него.'
  : code === 'timeout' ? 'Chess.com не ответил за 15–20 секунд. Проверь интернет и повтори.'
  : code === 'network' ? 'Запрос не прошёл: либо интернет, либо браузер или chess.com его закрыли. Если сайт chess.com при этом открывается, напиши мне этот текст.'
  : code === 'format' ? 'Chess.com прислал не то, что ожидалось. Повтори позже.'
  : `Chess.com ответил ошибкой ${code}.`;

// «сегодня в 16:40», «29.12 в 09:05»
function ccWhen(t) {
  const d = new Date(t), now = new Date(), two = n => String(n).padStart(2, '0');
  const day = d.toDateString() === now.toDateString() ? 'сегодня' : `${two(d.getDate())}.${two(d.getMonth() + 1)}${d.getFullYear() === now.getFullYear() ? '' : '.' + d.getFullYear()}`;
  return `${day} в ${two(d.getHours())}:${two(d.getMinutes())}`;
}

const CC_DRAWS = ['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'];
// партия из ответа chess.com в запись приложения; null, если она не нужна
function ccRecord(g, name) {
  if (g.rules !== 'chess' || !g.pgn || !g.url || !g.white || !g.black) return null;
  const white = String(g.white.username).toLowerCase() === name, me = white ? g.white : g.black, opp = white ? g.black : g.white;
  const parsed = pgnParse(g.pgn)[0];
  if (!parsed) return null;
  const rec = pgnRecord(parsed, white ? 'w' : 'b');
  if (rec.moves.length < 2) return null;
  return Object.assign(rec, {
    id: 'c' + hashStr(g.url), src: 'cc', at: g.end_time * 1000, link: g.url,
    opp: opp.username, myElo: me.rating || null, oppElo: opp.rating || null,
    tc: g.time_control || rec.tc, tclass: g.time_class || null,
    result: me.result === 'win' ? 'win' : CC_DRAWS.includes(me.result) ? 'draw' : 'loss',
    how: me.result === 'win' ? opp.result : me.result,
    fin: g.fen ? g.fen.split(' ')[0] : null
  });
}

async function ccSync(manual) {
  const nick = S.set.nick.trim(), name = nick.toLowerCase();
  if (!nick) { if (manual) toast('Сначала впиши ник chess.com в настройках.'); return; }
  // настройки поменяли во время загрузки: после неё загрузка повторится
  if (CC.busy) { CC.again = true; return; }
  CC.busy = true;
  const emit = () => { if (CC.onchange) CC.onchange(); };
  emit();
  const since = S.set.since || dayStr().slice(0, 7), rapidOnly = S.set.rapidOnly;
  const key = name + (rapidOnly ? '|rapid' : '|all');
  if (S.sync.key !== key) S.sync = { key, done: {} };
  const sync = S.sync, before = S.cc && S.cc.nick === nick ? S.cc : {};
  let added = 0;
  try {
    const list = await ccJson(CC.api + encodeURIComponent(name) + '/games/archives');
    // свежие месяцы первыми, чтобы разбор начался с последних партий
    for (const url of (list.archives || []).slice().reverse()) {
      const month = url.split('/').slice(-2).join('-'); // 2026-12
      if (month < since || sync.done[month]) continue;
      const data = await ccJson(url), links = new Set(S.games.map(g => g.link));
      for (const g of data.games || []) {
        if (rapidOnly && g.time_class !== 'rapid') continue;
        let rec = null;
        try { rec = ccRecord(g, name); } catch (e) { console.warn('chess.com: партия не читается', g.url, e); }
        if (!rec || links.has(rec.link) || gameById(rec.id)) continue;
        links.add(rec.link);
        addGame(rec);
        added++;
      }
      // прошлый месяц через два дня после конца больше не меняется
      if (Date.now() - Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 1) > 2 * 864e5) sync.done[month] = true;
      emit();
      Scan.kick();
    }
    S.cc = { at: Date.now(), nick, added, rating: before.rating || null };
  } catch (e) {
    console.warn('chess.com', e);
    S.cc = Object.assign({}, before, { nick, added, error: ccErrorText(e.code || 'network', nick), errorAt: Date.now() });
  }
  CC.busy = false;
  save();
  emit();
  if (manual && !S.cc.error && !Sheet.open) toast(added ? `Новых партий: ${added}.` : 'Новых партий нет.');
  Scan.kick();
  if (CC.again) { CC.again = false; ccSync(false); }
}
