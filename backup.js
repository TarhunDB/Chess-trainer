'use strict';
/* Бэкап всех данных в один файл и восстановление из него.
   Файл сначала проверяется целиком (приложение, формат, контрольная сумма, записи), и только потом пишется, одной транзакцией. */
(() => {
  const APP = 'trainer-backup', FORMAT = 1; // меняется устройство файла = новый номер и чтение старых
  const STORES = ['games', 'mistakes', 'tasks', 'attempts', 'kv'];
  const DAY = 864e5;

  const sha256 = async text => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))), b => b.toString(16).padStart(2, '0')).join('');
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  // только то, без чего запись не ляжет в базу или приложение на ней упадёт
  const SHAPE = {
    games: g => typeof g.id === 'string' && Array.isArray(g.moves),
    mistakes: m => typeof m.id === 'string',
    tasks: t => typeof t.id === 'string' && typeof t.fen === 'string',
    attempts: a => a.n === undefined || (Number.isInteger(a.n) && a.n > 0),
    kv: r => typeof r.k === 'string' && r.v !== undefined
  };
  const kvOf = data => Object.fromEntries(data.kv.map(r => [r.k, r.v]));
  const countsOf = (games, tasks, rv) => ({ games: games.length, tasks: tasks.filter(t => !t.deleted && !t.off).length, solved: Object.values(rv || {}).filter(r => r && r.solved).length });
  const countsText = n => `партий ${n.games}, задач ${n.tasks}, из них решено ${Math.min(n.solved, n.tasks)}`;
  const nowCounts = () => countsOf(S.games, Object.values(S.bank), S.rv);
  const emptyNow = () => !S.games.length && !Object.keys(S.bank).length;

  /* ---------- файл ---------- */
  async function build() {
    await flush();
    const rows = await Promise.all(STORES.map(DB.all));
    const data = Object.fromEntries(STORES.map((s, i) => [s, rows[i]]));
    const made = Date.now();
    // в восстановленном приложении последним бэкапом считается сам этот файл
    data.kv = data.kv.filter(r => r.k !== 'bk').concat({ k: 'bk', v: { at: made, later: 0 } });
    const body = JSON.stringify(data);
    const text = `{"app":"${APP}","format":${FORMAT},"schema":${DB.VERSION},"version":"${self.APP_VERSION}","made":${made},"sum":"${await sha256(body)}","data":${body}}`;
    // тут же читаем так же, как при восстановлении: негодный файл не отдаём
    const check = await read(text);
    if (check.error) throw new Error(check.error);
    return { made, text, info: check.info };
  }

  async function read(text) {
    const damaged = { error: 'Файл повреждён: он читается не целиком. Возьми другую копию.' };
    let f;
    try { f = JSON.parse(text.replace(/^\uFEFF/, '')); } catch (e) { return damaged; }
    if (!isObj(f) || f.app !== APP) return { error: 'Это не файл бэкапа этого приложения. Файл с задачами тренера грузится кнопкой «Загрузить задачи тренера».' };
    if (!Number.isInteger(f.format) || !Number.isInteger(f.schema)) return damaged;
    if (f.format > FORMAT || f.schema > DB.VERSION) return { error: 'Этот бэкап сделан более новой версией приложения. Сначала обнови приложение, потом восстанови.' };
    const d = f.data;
    if (!isObj(d) || !STORES.every(s => Array.isArray(d[s]))) return damaged;
    if (await sha256(JSON.stringify(d)) !== f.sum) return { error: 'Файл повреждён или изменён: контрольная сумма не сходится. Возьми другую копию.' };
    if (!STORES.every(s => d[s].every(r => isObj(r) && SHAPE[s](r)))) return damaged;
    const kv = kvOf(d);
    if (!isObj(kv.set)) return damaged;
    return { made: f.made, data: d, info: countsOf(d.games, d.tasks, kv.rv) };
  }

  // всё или ничего: очистка и запись идут одной транзакцией
  async function apply(data) {
    await flush();
    frozen = true;
    tell('freeze');
    try { await DB.write(STORES.flatMap(s => [[s, 'clear'], ...data[s].map(r => [s, 'put', r])])); }
    catch (e) { frozen = false; tell('resume'); throw e; }
    tell('restored');
  }

  // проще и надёжнее запуститься заново, чем подменять всё состояние на ходу
  function restart(data, info) {
    try {
      localStorage.setItem('theme', kvOf(data).set.theme || 'dark');
      sessionStorage.setItem('restored', countsText(info));
    } catch (e) { /* только для первой отрисовки и сообщения */ }
    Sheet.hide();
    Sheet.then(() => {
      const d = (history.state && history.state.d) || 0;
      if (!d) return location.reload();
      addEventListener('popstate', () => location.reload(), { once: true });
      setTimeout(() => location.reload(), 800);
      history.go(-d);
    });
  }

  // та же база может быть открыта ещё в одной вкладке: она не должна записать своё поверх
  const channel = 'BroadcastChannel' in self ? new BroadcastChannel('trainer') : null;
  const tell = m => { if (channel) channel.postMessage(m); };
  if (channel) channel.onmessage = e => {
    if (e.data === 'freeze') frozen = true;
    else if (e.data === 'resume') frozen = false;
    else if (e.data === 'restored') { frozen = true; location.reload(); }
  };

  /* ---------- сделать бэкап ---------- */
  function done(made, next) {
    S.bk = { at: made, later: 0 };
    save();
    if (next) return next();
    Sheet.hide();
    Sheet.then(render);
  }
  function download(name, text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  // next: что показать после сохранения вместо закрытия шторки
  async function backupSheet(next) {
    Sheet.show('<h2>Бэкап</h2><p class="muted" id="bkwait">Готовлю файл…</p><button class="btn" data-sheet="close">Закрыть</button>');
    let b = null;
    try { b = await build(); } catch (e) { console.error('backup', e); }
    if (!Sheet.open || !$('bkwait')) return; // шторку закрыли, пока файл готовился
    if (!b) { $('bkwait').textContent = 'Не получилось сделать файл. Перезапусти приложение и попробуй ещё раз.'; return; }
    const name = `Бэкап тренажёра ${dayStr()}`;
    // меню «Поделиться» не принимает .json, поэтому туда тот же файл уходит как .txt
    let share = null;
    try {
      const file = new File([b.text], `${name}.txt`, { type: 'text/plain' });
      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) share = file;
    } catch (e) { /* нет «Поделиться»: остаётся сохранение */ }
    const el = Sheet.show(`<h2>Бэкап готов</h2>
      <p>В файле всё, включая настройки: ${countsText(b.info)}.</p>
      <p class="muted">Держи копию не только в этом телефоне: например, отправь себе в «Избранное» в Telegram или на диск.</p>
      ${share ? '<button class="btn primary" data-b="share">Отправить файл</button>' : ''}
      <button class="btn${share ? '' : ' primary'}" data-b="save">Сохранить в телефон</button>
      <button class="btn" data-sheet="close">Закрыть</button>`);
    el.onclick = e => {
      const btn = e.target.closest('[data-b]');
      if (!btn) return;
      if (btn.dataset.b === 'share') {
        navigator.share({ files: [share] }).then(() => done(b.made, next)).catch(err => {
          if (err.name !== 'AbortError') toast('Отправить не получилось. Нажми «Сохранить в телефон».', 5000);
        });
      } else {
        download(`${name}.json`, b.text);
        done(b.made, next);
        toast(`Файл «${name}.json» ищи в «Загрузках».`, 6000);
      }
    };
  }

  /* ---------- восстановить ---------- */
  const failSheet = text => Sheet.show(`<h2>Не восстановил</h2><p>${esc(text)}</p><p class="muted">Данные в телефоне не тронуты.</p><button class="btn" data-sheet="close">Понятно</button>`);

  function confirmSheet(r) {
    const have = !emptyNow();
    const el = Sheet.show(`<h2>Восстановить из файла?</h2>
      <p><b>В файле</b> (сделан ${esc(ccWhen(r.made))}): ${countsText(r.info)}.</p>
      ${have ? `<p><b>Сейчас в телефоне:</b> ${countsText(nowCounts())}.</p><p class="muted">Всё, что сейчас в телефоне, заменится данными из файла.</p>` : ''}
      <button class="btn ${have ? 'danger' : 'primary'}" data-r="go">${have ? 'Заменить данными из файла' : 'Восстановить'}</button>
      ${have ? '<button class="btn" data-r="keep">Сначала сохранить то, что есть</button>' : ''}
      <button class="btn" data-sheet="close">Отмена</button>`);
    el.onclick = async e => {
      const btn = e.target.closest('[data-r]');
      if (!btn || btn.disabled) return;
      if (btn.dataset.r === 'keep') return backupSheet(() => confirmSheet(r));
      btn.disabled = true;
      btn.textContent = 'Восстанавливаю…';
      try { await apply(r.data); }
      catch (err) { console.error('restore', err); return failSheet('Не получилось записать: возможно, в телефоне мало места.'); }
      restart(r.data, r.info);
    };
  }

  let input = null; // ссылка держит поле живым, пока открыт выбор файла
  function pickBackup() {
    input = document.createElement('input');
    input.type = 'file';
    input.onchange = async () => {
      const f = input.files[0];
      if (!f) return;
      let r;
      try { r = await read(await f.text()); } catch (e) { console.error('restore', e); r = { error: 'Файл не читается.' }; }
      if (r.error) return failSheet(r.error);
      confirmSheet(r);
    };
    input.click();
  }

  function restoredNotice() {
    let text = null;
    try { text = sessionStorage.getItem('restored'); sessionStorage.removeItem('restored'); } catch (e) { return; }
    if (text) toast(`Восстановлено: ${text}.`, 6000);
  }

  /* ---------- напоминание ---------- */
  // что появилось после прошлого бэкапа
  function since(at) {
    return {
      games: S.games.filter(g => Math.max(g.at || 0, (g.scan && g.scan.at) || 0) > at).length,
      other: Object.values(S.bank).some(t => (t.up || 0) > at) || Object.values(S.rv).some(r => (r.last || 0) > at)
    };
  }
  // null, если напоминать не о чем
  function due() {
    const { at, later } = S.bk, now = Date.now();
    if (!S.set.setupDone || now < later) return null;
    if (!at) return Object.keys(S.bank).length >= 3 || S.games.filter(g => g.scan).length >= 10 ? { first: true } : null;
    const days = Math.floor((now - at) / DAY);
    if (days < 7) return null;
    const n = since(at);
    return n.games || n.other ? { days, games: n.games } : null;
  }
  function card() {
    const d = due();
    if (!d) return '';
    const title = d.first ? 'Сделай первый бэкап' : 'Пора сделать бэкап';
    const text = d.first ? 'Партии, задачи и прогресс есть только в этом телефоне. Один файл сохранит всё.'
      : `Последний был ${d.days} ${plural(d.days, 'день', 'дня', 'дней')} назад. ${d.games ? `С тех пор новых партий: ${d.games}.` : 'С тех пор данные изменились.'}`;
    return `<section class="card slim"><h2>${title}</h2><p class="muted">${text}</p>
      <div class="grid2"><button class="btn small primary" data-a="backup">Сделать</button><button class="btn small" data-a="bklater">Позже</button></div></section>`;
  }

  const Backup = {
    sheet: () => backupSheet(), restore: pickBackup, card, restoredNotice,
    later() { S.bk = { ...S.bk, later: Date.now() + 3 * DAY }; save(); },
    last: () => S.bk.at ? `последний: ${ccWhen(S.bk.at)}` : 'ещё не делался',
    // для проверок
    build, read, apply
  };
  self.Backup = Backup;
})();
