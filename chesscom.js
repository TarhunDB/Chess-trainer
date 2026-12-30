'use strict';
/* Проверка: отдаёт ли chess.com партии приложению. Только официальный открытый API chess.com, запросы по одному.
   Партии пока не сохраняются: автозагрузка и разбор появятся на этапе 2. */
const CC = { api: 'https://api.chess.com/pub/player/', busy: false };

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
    return { data, how: 'запасной (JSONP)', modified: null };
  }
  if (!r.ok) throw ccFail(r.status);
  let data;
  try { data = await r.json(); } catch (e) { throw ccFail('format'); }
  return { data, how: 'обычный', modified: r.headers.get('Last-Modified') };
}

const ccErrorText = (code, nick) => code === 404 || code === 410 ? `На chess.com нет игрока с ником «${nick}». Проверь ник в настройках.`
  : code === 429 ? 'Chess.com просит подождать. Попробуй через минуту.'
  : code === 'offline' ? 'Нет интернета. Всё остальное работает без него.'
  : code === 'timeout' ? 'Chess.com не ответил за 15–20 секунд. Проверь интернет и повтори.'
  : code === 'network' ? 'Запрос не прошёл: либо интернет, либо браузер или chess.com его закрыли. Если сайт chess.com при этом открывается, напиши мне этот текст.'
  : code === 'format' ? 'Chess.com прислал не то, что ожидалось. Повтори позже.'
  : `Chess.com ответил ошибкой ${code}.`;

async function ccRun(nick) {
  const name = nick.trim().toLowerCase();
  const list = await ccJson(CC.api + encodeURIComponent(name) + '/games/archives');
  const urls = list.data.archives || [];
  const months = urls.map(u => u.split('/').slice(-2).join('-')); // 2026-12
  const out = { at: Date.now(), nick: nick.trim(), months: months.length, first: months[0] || null, lastMonth: months[months.length - 1] || null, how: list.how, modified: list.modified, lastEnd: null, lastClass: null, games: 0, rapid: 0, rapidEnd: null, rating: null };
  // последний месяц; если в нём нет рапида, ещё один месяц назад ради рейтинга
  for (let i = urls.length - 1; i >= 0 && i >= urls.length - 2; i--) {
    const m = await ccJson(urls[i]), games = m.data.games || [];
    if (i === urls.length - 1) {
      out.games = games.length;
      out.modified = m.modified || out.modified;
      out.how = m.how;
    }
    for (const g of games) {
      const rapid = g.rules === 'chess' && g.time_class === 'rapid';
      if (rapid && i === urls.length - 1) out.rapid++;
      if (!out.lastEnd || g.end_time * 1000 > out.lastEnd) { out.lastEnd = g.end_time * 1000; out.lastClass = g.time_class; }
      if (rapid && (!out.rapidEnd || g.end_time * 1000 > out.rapidEnd)) {
        out.rapidEnd = g.end_time * 1000;
        const me = g.white && String(g.white.username).toLowerCase() === name ? g.white : g.black;
        out.rating = (me && me.rating) || null;
      }
    }
    if (out.rating) break;
  }
  return out;
}

async function ccCheck() {
  const nick = S.set.nick.trim();
  if (!nick) { toast('Сначала впиши ник chess.com в настройках.'); return; }
  if (CC.busy) return;
  CC.busy = true;
  render();
  try {
    S.cc = await ccRun(nick);
  } catch (e) {
    console.warn('chess.com', e);
    S.cc = Object.assign({}, S.cc && S.cc.nick === nick ? S.cc : {}, { nick, error: ccErrorText(e.code || 'network', nick), errorAt: Date.now() });
  }
  CC.busy = false;
  save();
  render();
  if (!S.cc.error && !Sheet.open && ['today', 'settings'].includes(S.ui.screen)) ccReport();
}

const CLASSES = { rapid: 'рапид', blitz: 'блиц', bullet: 'пуля', daily: 'по переписке' };
const ccMonth = m => { const [y, n] = m.split('-'); return `${MONTHS[+n - 1]} ${y}`; };
// «сегодня в 16:40», «29.12 в 09:05»
function ccWhen(t) {
  const d = new Date(t), now = new Date(), two = n => String(n).padStart(2, '0');
  const day = d.toDateString() === now.toDateString() ? 'сегодня' : `${two(d.getDate())}.${two(d.getMonth() + 1)}${d.getFullYear() === now.getFullYear() ? '' : '.' + d.getFullYear()}`;
  return `${day} в ${two(d.getHours())}:${two(d.getMinutes())}`;
}
function ccReport() {
  const c = S.cc;
  if (!c || c.error || !c.at) return;
  const rows = [
    ['Ник', c.nick],
    ['Видно месяцев', c.months ? `${c.months} (${ccMonth(c.first)}${c.months > 1 ? ' – ' + ccMonth(c.lastMonth) : ''})` : '0'],
    c.months && ['Партий за ' + MONTHS[+c.lastMonth.split('-')[1] - 1], `${c.games}, из них рапид ${c.rapid}`],
    ['Последняя партия', c.lastEnd ? `${ccWhen(c.lastEnd)}${c.lastClass ? `, ${CLASSES[c.lastClass] || c.lastClass}` : ''}` : 'нет'],
    c.rating && ['Рейтинг в рапиде', String(c.rating)],
    ['Проверено', ccWhen(c.at)],
    c.modified && ['Копия chess.com от', ccWhen(Date.parse(c.modified))],
    ['Способ запроса', c.how]
  ].filter(Boolean);
  Sheet.show(`<h2>Chess.com отвечает</h2><dl class="report">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    <p class="muted">Свежая партия может появиться не сразу: chess.com обещает обновлять открытые данные раз в 12–24 часа, на деле часто быстрее. Сыграй партию и проверь ещё раз: так увидим задержку.</p>
    <button class="btn primary" data-sheet="ccagain">Проверить ещё раз</button>
    <button class="btn" data-sheet="close">Закрыть</button>`);
}
