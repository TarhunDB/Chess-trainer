'use strict';
/* Экраны и переходы, настройки, тема, установка, обновление, запуск. */
const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const MONTHS_GEN = ['Января', 'Февраля', 'Марта', 'Апреля', 'Мая', 'Июня', 'Июля', 'Августа', 'Сентября', 'Октября', 'Ноября', 'Декабря'];
const SECTIONS = ['start', 'today', 'queue', 'setup', 'games', 'review', 'learn', 'settings', 'act'];
const MODE_OF = { game: 'G', puzzle: 'Z', eye: 'B', debut: 'D', endgame: 'E' };
const TABBED = ['today', 'games', 'learn'];
const TABS = [['today', 'Сегодня', 'home'], ['puzzle', 'Задачи', 'target'], ['game', 'Игра', 'crown'], ['games', 'Партии', 'list'], ['learn', 'Учить', 'book']];
const HOW = {
  G: ['Нажми на свою фигуру, потом на поле.',
    '«Новичок», «Любитель», «Внимательный»: соперник ходит осмысленно, но часть угроз не замечает и зевает фигуры. «Движок»: Stockfish. Сила в эло не измерена.',
    'Каждый твой зевок и упущенный мат попадает в «Задачи», даже если партию бросить или сдать.',
    'Страховка: после зевка соперник ждёт, пока ты решишь, вернуть ход или оставить.',
    'Часы идут только на твоём ходу и стоят, когда приложение свёрнуто.'],
  Z: ['Синяя стрелка: его последний ход. Красный пунктир: твой ход из партии, он не засчитывается.',
    'Ход сравнивается с лучшим на одной глубине. Равносильные ходы засчитываются.',
    'Не решил с первого раза: задача вернётся через 1, потом 3, потом 7 дней.',
    'Задачи берутся из партий с chess.com и вставленного PGN (не больше двух на партию), из зевков в игре с ботом и из файла тренера.',
    'Оценки и линии считает Stockfish 10 прямо в телефоне (глубина 16). В задачах из файла могут быть готовые, посчитанные заранее.'],
  B: ['Под боем: фигуру можно забрать с выгодой, бесплатно или разменом в плюс. Короля не отмечай.',
    'Защищённая фигура тоже под боем, если её бьёт фигура дешевле.',
    'Позиции из твоих партий и задач. В настоящей партии задавай оба вопроса перед каждым ходом: что под боем у меня и что у него.'],
  D: ['За соперника ходит программа, ты отвечаешь за свой цвет.',
    'Если ход не из репертуара, появится оценка, и можно пробовать ещё.',
    'Репертуарные ходы проверены Stockfish на глубине 20–22, остальные только быстрой проверкой (глубина 12).',
    'Пройденный вариант можно доиграть против соперника.'],
  V: ['Ход оценивается по тому, сколько шансов на победу он отдал. Пороги примерно как у Chess.com, но оценки могут расходиться.',
    '! единственный сильный ход, ✓ лучший, + отличный, ○ хороший, ?! неточность, ? ошибка, × упустил шанс, ?? зевок.',
    'Считает Stockfish 10 прямо в телефоне: все ходы на глубине 12, подозрительные ещё раз на глубине 14, задачи на глубине 16.',
    'Зелёная стрелка: что было лучше. Кнопки ◀ ▶ можно держать.'],
  Q: ['Поставь ферзя на расстоянии хода коня от чёрного короля и повторяй его ходы: он отступит к краю.',
    'Король на краю: ферзя не трогай, он держит линию. Веди своего короля.',
    'Мат: ферзём вплотную под защитой короля или по краю, когда короли напротив.',
    'Осторожно, пат: король в углу, а ферзь стоит от него на ход коня.'],
  R: ['Ладьёй отрежь короля по линии: это стена, за которую он не пройдёт.',
    'Веди своего короля напротив чёрного, через одну клетку.',
    'Короли напротив: шах ладьёй отгоняет чёрного на ряд дальше.',
    'Король напал на ладью: уведи её далеко вдоль той же стены.',
    'Нужен выжидательный ход: сдвинь ладью вдоль стены.'],
  P: ['Квадрат пешки: если чёрный король не может в него войти, пешка проходит сама.',
    'Иначе король идёт впереди пешки, а не за ней.',
    'Оппозиция: короли напротив через клетку и ход у соперника, значит ему придётся уступить дорогу.',
    'Все стартовые позиции здесь выигранные. Стала ничья: отмени ход.']
};
const APP_STATE = { persisted: false, offline: false, install: null, update: null, updating: false, startOther: false };

function header(title, sub) {
  $('atitle').innerHTML = `<b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}`;
  $('aprog').hidden = true;
  $('ahead').innerHTML = '';
}
const bar = title => `<header class="bar"><button class="iconbtn bare" data-a="back" aria-label="Назад">${icon('back')}</button><div class="bt"><b>${title}</b></div></header>`;
const chev = () => icon('chev', 'chev');
const standalone = () => matchMedia('(display-mode: standalone)').matches || !!navigator.standalone;

/* ---------- переходы ---------- */
function show(screen) {
  const mode = MODE_OF[screen] || '';
  S.ui.screen = screen; S.ui.mode = mode;
  SECTIONS.forEach(id => { $(id).hidden = id !== (mode ? 'act' : screen); });
  $('tabs').hidden = !TABBED.includes(screen);
  [...$('tabs').children].forEach(b => { if (b.dataset.s === screen) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  G.last = Date.now();
  if (!mode) return render();
  $('act').dataset.mode = mode;
  ['legend', 'why', 'chips', 'phead', 'info', 'btns', 'ahead', 'atitle'].forEach(id => { $(id).innerHTML = ''; });
  $('msg').textContent = '';
  $('aprog').hidden = $('tools').hidden = $('pltop').hidden = $('plbot').hidden = true;
  $('panel').classList.remove('sheet', 'reading');
  $('panel').scrollTop = 0;
  if (screen === 'game') enterGame();
  else if (screen === 'puzzle') enterPuzzle();
  else if (screen === 'debut') enterDeb();
  else if (screen === 'endgame') openEnding(S.ui.ep);
  else render();
}
function render() {
  const view = { start: renderStart, today: renderToday, queue: renderQueue, setup: renderSetup, games: renderGames, review: renderReview, learn: renderLearn, settings: renderSettings,
    game: renderG, puzzle: renderZ, eye: renderB, debut: renderD, endgame: renderE }[S.ui.screen];
  if (view) view();
}
// d — глубина от «Сегодня»: системная кнопка «назад» всегда ведёт туда, откуда пришли
function go(screen, { replace = false } = {}) {
  Sheet.hide();
  Sheet.then(() => {
    const cur = history.state || { screen: 'today', d: 0 };
    if (screen === 'today') {
      if (cur.d > 0) return history.go(-cur.d);
      history.replaceState({ screen, d: 0 }, '');
    } else if (screen !== S.ui.screen) {
      if (replace) history.replaceState({ screen, d: cur.d, from: cur.from }, '');
      else history.pushState({ screen, d: cur.d + 1, from: S.ui.screen }, '');
    }
    show(screen);
  });
}
function onPop(e) {
  if (Sheet.pop()) return;
  show((e.state && e.state.screen) || 'today');
}
function tabTo(screen) {
  if (screen === S.ui.screen) return;
  const cur = history.state || { d: 0 };
  if (screen === 'puzzle') { zOnly = null; if (Z && Z.done) Z = null; if (!Z) S.z = dueIds()[0] || S.z; }
  if (screen === 'game' && !(S.g && !S.g.over)) screen = 'setup';
  go(screen, { replace: cur.d > 0 });
}
function enterGame() {
  if (!S.g) return go('setup', { replace: true });
  G.sel = G.promo = G.confirm = null; G.last = Date.now();
  if (!S.g.over && !S.g.warn && !G.busy) turnG();
  else render();
}
function enterPuzzle() {
  if (Z && liveTask(Z.id)) return renderZ();
  Z = null;
  const id = S.z && liveTask(S.z) ? S.z : curList()[0];
  if (id) openPz(id);
  if (!Z) renderZ();
}

/* ---------- «Сегодня» ---------- */
// сколько ходов с такой оценкой сделал ты сам
const myCount = (g, tag) => g.scan.tags.reduce((n, t, i) => n + (t === tag && plyColor(g, i) === g.me ? 1 : 0), 0);
const errorCard = () => S.cc && S.cc.error ? `<div class="alert" role="alert"><b>Chess.com: не получилось</b>${esc(S.cc.error)}<button class="btn small" data-a="sync" style="margin-top:10px;width:100%">Повторить</button></div>` : '';
function syncCard() {
  const c = S.cc, row = (ic, title, sub, a = 'gamesgo') => `<button class="rowlink" data-a="${a}"><span class="ico">${icon(ic)}</span><span class="txt"><b>${title}</b><small>${sub}</small></span>${chev()}</button>`;
  const left = Scan.left(), fresh = S.games.filter(g => g.src !== 'bot' && g.scan && g.scan.at > (S.ui.seenGames || 0));
  let html = '';
  if (CC.busy && !left) html = row('refresh', 'Загружаю партии с chess.com…', 'Новые сразу уйдут на разбор');
  else if (left) html = row('list', `Разбираю партии: осталось ${left}`, 'Идёт, пока приложение открыто');
  else if (fresh.length) {
    const n = fresh.reduce((sum, g) => sum + gameTasks(g).length, 0);
    html = row('list', `${fresh.length} ${plural(fresh.length, 'новая партия разобрана', 'новые партии разобраны', 'новых партий разобрано')}`,
      n ? `${n} ${plural(n, 'зевок добавлен', 'зевка добавлены', 'зевков добавлено')} в задачи` : 'В задачи ничего не добавилось');
  } else if (!errorCard()) html = row('globe', 'Партии с chess.com', c && c.at ? `Обновлено ${ccWhen(c.at)}. Нажми, чтобы проверить снова` : 'Ещё не загружались', 'sync');
  return errorCard() + html;
}
function statBoxes() {
  const all = [...S.games].sort((a, b) => b.at - a.at);
  const last = all.find(g => g.src === 'cc' && g.tclass === 'rapid' && g.myElo);
  const rating = (last && last.myElo) || (S.cc && S.cc.rating);
  let set = all.filter(g => g.src !== 'bot' && g.scan).slice(0, 20), n = null, from = '';
  if (set.length) { n = set.reduce((a, g) => a + myCount(g, 'blun'), 0); from = `, последние ${set.length}`; }
  else {
    set = all.filter(g => g.src === 'bot').slice(0, 20);
    if (set.length) { n = set.reduce((a, g) => a + (g.bad || []).length, 0); from = ' (с ботом)'; }
  }
  const avg = n === null ? '—' : (n / set.length).toFixed(1).replace('.', ',');
  return `<div class="grid2"><div class="stat"><b>${rating || '—'}</b><small>${rating ? 'рейтинг в рапиде' : 'рейтинг: пока нет партий'}</small></div>
    <div class="stat"><b>${avg}</b><small>зевков на партию${from}</small></div></div>`;
}
function nextTaskCard() {
  const due = dueIds();
  if (due.length) {
    const p = pzGet(due[0]), flip = turnOf(p.fen) === 'b';
    return `<section class="card">
      <div class="between"><div><h2>${esc(p.title)}</h2><p class="muted">${esc(p.source)}, ты ${flip ? 'чёрными' : 'белыми'}</p></div>${due.length > 1 ? `<span class="pill">ещё ${due.length - 1}</span>` : ''}</div>
      <button class="boardlink" data-a="solve:${p.id}" aria-label="Открыть задачу">${miniBoard(p.fen, 296, flip, p.last ? ends(p.last) : [])}</button>
      <button class="btn primary" data-a="solve:${p.id}">Решить</button></section>`;
  }
  if (pzIds().length) {
    const soon = Object.values(S.rv).filter(r => r.stage !== null && r.stage < 3 && r.due).map(r => r.due).sort()[0];
    return `<section class="card"><h2>Задачи на сегодня решены</h2><p class="muted">${soon ? `Следующее повторение ${soon.slice(8)}.${soon.slice(5, 7)}.` : 'Новые появятся после твоих зевков.'}</p><button class="btn" data-a="queue">Открыть список</button></section>`;
  }
  return '<section class="card"><h2>Задач пока нет</h2><p class="muted">Они появятся после разбора партий и из зевков в игре с ботом. Задачи из прошлых партий можно загрузить файлом.</p><button class="btn primary" data-a="file">Загрузить задачи из файла</button><button class="btn" data-a="newgame">Сыграть с ботом</button></section>';
}
function renderToday() {
  const g = S.g;
  const resume = g && !g.over && userMoves(g) >= 1 ? `<button class="rowlink" data-a="resume"><span class="ico">${icon('crown')}</span><span class="txt"><b>Продолжить партию с ботом</b><small>${esc(LEVELS[g.level].name)}, сделано ходов: ${userMoves(g)}</small></span>${chev()}</button>` : '';
  const update = APP_STATE.update ? '<section class="card"><h2>Есть новая версия</h2><button class="btn primary" data-a="update">Обновить</button></section>' : '';
  const install = standalone() ? '' : `<section class="card"><h2>Установи на телефон</h2><p class="muted">${APP_STATE.install ? 'Значок появится на главном экране, приложение будет открываться без интернета.' : 'В меню браузера (⋮) выбери «Установить приложение» или «Добавить на главный экран».'}</p>${APP_STATE.install ? '<button class="btn" data-a="install">Установить</button>' : ''}</section>`;
  paint('today', `<div class="page">
    <div class="title-row"><h1>Сегодня</h1><button class="iconbtn" data-a="settings" aria-label="Настройки">${icon('sliders')}</button></div>
    ${update}${resume}${nextTaskCard()}${Backup.card()}${syncCard()}
    <button class="rowlink" data-a="eye"><span class="ico">${icon('eye')}</span><span class="txt"><b>Что задумал соперник?</b><small>Разминка перед партией</small></span>${chev()}</button>
    ${statBoxes()}${install}
  </div>`);
}

/* ---------- список задач ---------- */
const MARKS = [['↻', 'again', 'Повторить'], ['●', '', 'Новая'], ['…', 'wait', 'Ждёт повтора'], ['✓', 'done', 'Решена']];
function renderQueue() {
  const all = queue(), only = zOnly && zOnly.filter(liveTask), one = !!(only && only.length);
  const list = one ? only : S.ui.allTasks ? all : all.filter(id => pzRank(id) < 3);
  const row = id => {
    const p = pzGet(id), r = pzRank(id), [mark, cls, label] = MARKS[r];
    return `<div class="swipe"><button class="del" data-a="del:${id}" tabindex="-1">Удалить</button><button class="qrow${r === 3 ? ' solved' : ''}" data-a="task:${id}" aria-current="${!!Z && Z.id === id}"><span class="mk ${cls}" aria-label="${label}">${mark}</span><span class="txt"><b>${esc(p.title)}</b><small>${esc(p.source)}</small></span></button></div>`;
  };
  const head = one ? `<span>Из одной партии: ${only.length}</span><button class="link" data-a="qall">все задачи</button>`
    : `<span>Пора решать: ${all.filter(id => pzRank(id) < 2).length} из ${all.length}</span><button class="switchrow" role="switch" aria-checked="${!!S.ui.allTasks}" data-a="qswitch">Все задачи<span class="switch"></span></button>`;
  paint('queue', `${bar('Задачи')}<div class="page flush">
    <div class="qhead">${head}</div>
    <div class="list">${list.map(row).join('')}</div>
    ${list.length ? '<p class="note">↻ повторить, ● новая, … ждёт повтора, ✓ решена. Смахни влево, чтобы удалить.</p>' : `<p class="note">${all.length ? 'Всё решено. Включи «Все задачи», чтобы пройти заново.' : 'Задач пока нет.'}</p>`}
    ${all.length ? '' : '<div class="pad"><button class="btn primary" data-a="file">Загрузить задачи из файла</button></div>'}
  </div>`);
}

/* ---------- новая партия ---------- */
function renderSetup() {
  const piece = p => `<svg viewBox="0 0 45 45" aria-hidden="true"><use href="#pc-${p}"/></svg>`;
  const color = (v, t, pic) => `<button data-a="color:${v}" aria-pressed="${S.set.color === v}">${pic}${t}</button>`;
  paint('setup', `${bar('Новая партия')}<div class="page">
    <div><div class="label">Твой цвет</div><div class="grid3 colors">${color('w', 'Белые', piece('wK'))}${color('b', 'Чёрные', piece('bk'))}${color('r', 'Случайно', icon('shuffle'))}</div></div>
    <div><div class="label">Соперник</div><div class="box levels">${LEVELS.map((l, i) => `<button class="li" data-a="level:${i}" aria-pressed="${S.set.level === i}"><span>${l.name}</span>${icon('check')}</button>`).join('')}</div></div>
    <div><div class="label">Часы</div><div class="seg" style="grid-template-columns:repeat(4,minmax(0,1fr))">${CLOCKS.map(([v, t]) => `<button data-a="clock:${v}" aria-pressed="${S.set.clock === v}">${t}</button>`).join('')}</div></div>
    <button class="guardbtn" role="switch" aria-checked="${S.set.guard}" data-a="guard"><span class="txt"><b>Страховка</b><small>После зевка можно вернуть ход</small></span><span class="switch"></span></button>
    <div class="grow"></div>
    <button class="btn primary" data-a="begin">Начать</button>
  </div>`);
}

/* ---------- партии ---------- */
const RESULTS = { win: ['Победа', 'win'], loss: ['Поражение', 'loss'], draw: ['Ничья', ''], resigned: ['Сдача', 'loss'], abandoned: ['Брошена', ''] };
const finalFens = new Map();
function finalFen(g) {
  const key = g.id + ':' + g.moves.length;
  let f = finalFens.get(key);
  if (!f) {
    const c = new Chess();
    if (g.start) c.load(g.start);
    for (const m of g.moves) if (!c.move(m, { sloppy: true })) break;
    finalFens.set(key, f = c.fen());
  }
  return f;
}
const gameDay = g => g.src !== 'cc' && g.date ? g.date.split('.').reverse().slice(0, 2).join('.') : dm(g.at);
const gameLine = g => `${(RESULTS[g.result] || ['Без результата'])[0]}, ${gameDay(g)}, ${g.me === 'w' ? 'белыми' : 'чёрными'}`;
const gameTasks = g => (g.bad || []).filter(liveTask);
function gameStatus(g) {
  if (Scan.cur === g.id) {
    const n = g.moves.length, p = Math.min(Scan.pos, n);
    return `<span class="gprog">${Scan.stage === 'check' ? 'Проверяю<br>ошибки' : `Разбираю:<br>ход ${p} из ${n}`}<span class="pbar"><i style="width:${Math.round(p / n * 100)}%"></i></span></span>`;
  }
  if (g.scan) {
    const n = myCount(g, 'blun');
    return n ? `<span class="badge-bad" aria-label="${n} ${plural(n, 'зевок', 'зевка', 'зевков')}">??×${n}</span>` : '<span class="muted tiny">без зевков</span>';
  }
  return g.err || g.src === 'bot' ? '<span class="pill">Разобрать</span>' : '<span class="muted tiny">в очереди</span>';
}
function gameRow(g) {
  const [word, cls] = RESULTS[g.result] || ['Без результата', ''];
  return `<button class="item game" data-a="review:${g.id}" data-game="${g.id}">${miniBoard(g.fin || finalFen(g), 56, g.me === 'b')}
    <span class="txt"><b>${esc(g.opp || 'соперник')}${g.oppElo ? ` <span>${g.oppElo}</span>` : ''}</b><small><em class="${cls}">${word}</em>${gameDay(g)}, ${g.me === 'w' ? 'белыми' : 'чёрными'}</small></span>
    <span class="gst">${gameStatus(g)}</span></button>`;
}
function scanLine() {
  const left = Scan.left();
  if (!left) return '';
  return Scan.running ? `Разбираю: ${Scan.done + 1} из ${Scan.done + left}, идёт пока приложение открыто` : `Не разобрано: ${left}. Разбор идёт, пока приложение открыто.`;
}
let gamesShown = 40;
function renderGames() {
  const list = [...S.games].sort((a, b) => b.at - a.at), c = S.cc;
  S.ui.seenGames = Date.now();
  save();
  const sub = CC.busy ? 'Загружаю с chess.com…' : c && c.at ? `Обновлено ${ccWhen(c.at)}.${S.set.rapidOnly ? ' Только рапид.' : ''}` : 'С chess.com ещё не загружались.';
  paint('games', `<div class="page">
    <div class="title-row"><h1>Партии</h1><button class="iconbtn" data-a="sync" aria-label="Обновить с chess.com">${icon('refresh')}</button></div>
    <p class="gsub">${sub}</p><p class="gsub" id="gscan">${scanLine()}</p>
    ${errorCard()}
    ${list.length ? `<div class="list">${list.slice(0, gamesShown).map(gameRow).join('')}</div>${list.length > gamesShown ? '<button class="btn" data-a="more">Показать ещё</button>' : ''}`
      : `<div class="empty">${miniBoard(START, 160)}<h2>Партий пока нет</h2><p class="muted">Загрузи их с chess.com или вставь PGN своей партии.</p><button class="btn primary" data-a="sync">Загрузить партии</button></div>`}
  </div>
  <div class="gfoot"><button class="btn" data-a="pgn">Вставить PGN</button></div>`);
}
// во время разбора меняется только статус строки, чтобы список не прыгал под пальцем
function refreshGame(id) {
  const el = $('games').querySelector(`[data-game="${id}"] .gst`), g = gameById(id), line = $('gscan');
  if (el && g) el.innerHTML = gameStatus(g);
  if (line) line.textContent = scanLine();
}
function recordPgn(g) {
  if (g.pgn) return g.pgn;
  const me = S.set.nick || 'Игрок', bot = g.opp || 'Бот';
  const r = g.result === 'draw' ? '1/2-1/2' : g.result === 'win' ? (g.me === 'w' ? '1-0' : '0-1') : g.result === 'loss' || g.result === 'resigned' ? (g.me === 'w' ? '0-1' : '1-0') : '*';
  const body = g.moves.map((m, i) => (i % 2 ? '' : (i / 2 + 1) + '. ') + m + (g.clk && typeof g.clk[i] === 'number' ? ` {[%clk ${hms(Math.round(g.clk[i]))}]}` : '')).join(' ');
  return `[Event "Тренажёр"]\n[White "${g.me === 'w' ? me : bot}"]\n[Black "${g.me === 'b' ? me : bot}"]\n[Result "${r}"]\n\n${body} ${r}`;
}
function gameSheet(id) {
  const g = gameById(id);
  if (!g) return;
  const n = gameTasks(g).length, moves = Math.ceil(g.moves.length / 2);
  const el = Sheet.show(`<h2>${esc(g.opp || 'Партия')}</h2><p class="muted">${gameLine(g)}, ${moves} ${plural(moves, 'ход', 'хода', 'ходов')}</p>
    ${n ? `<button class="btn primary" data-g="tasks">Задачи из партии (${n})</button>` : ''}
    <button class="btn" data-g="copy">Копировать PGN</button>
    <ul>${HOW.V.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
    <button class="btn" data-sheet="close">Закрыть</button>`);
  el.onclick = e => {
    const b = e.target.closest('[data-g]');
    if (!b) return;
    if (b.dataset.g === 'tasks') openQueue(gameTasks(g));
    else copyText(recordPgn(g), 'Партия скопирована.');
  };
}

/* ---------- настройки ---------- */
function renderSettings() {
  const el = $('settings');
  if (el.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
  const set = S.set, c = S.cc;
  const sw = (a, t, on) => `<button class="li" role="switch" aria-checked="${on}" data-a="${a}"><span>${t}</span><span class="switch"></span></button>`;
  paint('settings', `${bar('Настройки')}<div class="page">
    <div class="group"><h2>Партии с chess.com</h2><div class="box">
      <label class="li"><span>Ник</span><input type="text" id="setnick" value="${esc(set.nick)}" placeholder="впиши ник" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off"></label>
      <label class="li"><span>Загружать с</span><input type="month" id="setsince" value="${esc(set.since)}"></label>
      ${sw('rapid', 'Только рапид', set.rapidOnly)}
      <button class="li" data-a="sync"><span>${CC.busy ? 'Загружаю…' : 'Обновить сейчас'}<small>${c && c.error ? 'в прошлый раз не получилось' : c && c.at ? `обновлено ${ccWhen(c.at)}, новых партий: ${c.added || 0}` : 'ещё не обновлялось'}</small></span>${chev()}</button>
    </div>${c && c.error ? `<p class="note">${esc(c.error)}</p>` : ''}<p class="note">Новые партии загружаются сами, когда открываешь приложение.</p></div>
    <div class="group"><h2>Дебюты</h2>${debutSeg()}</div>
    <div class="group"><h2>Мои данные</h2><div class="box">
      <button class="li" data-a="backup"><span>Сделать бэкап<small>${Backup.last()}</small></span>${chev()}</button>
      <button class="li" data-a="restore"><span>Восстановить из файла</span>${chev()}</button>
      <button class="li" data-a="file"><span>Загрузить задачи тренера</span>${chev()}</button>
    </div><p class="note">Всё хранится только в этом телефоне: бэкап спасёт данные при поломке или смене телефона. ${APP_STATE.persisted ? 'Браузер обещал не удалять их сам.' : 'Браузер пока не обещал хранить их постоянно.'}</p></div>
    <div class="group"><h2>Оформление</h2><div class="seg themeseg" role="group" aria-label="Тема">
      ${[['dark', 'Тёмная'], ['light', 'Светлая'], ['system', 'Как в телефоне']].map(([v, t]) => `<button data-a="theme:${v}" aria-pressed="${set.theme === v}">${t}</button>`).join('')}
    </div></div>
    <div class="group"><h2>Приложение</h2><div class="box">
      ${sw('sound', 'Звуки', set.sound)}${sw('vibrate', 'Вибрация', set.vibrate)}
      ${APP_STATE.update ? '<button class="li" data-a="update"><span>Есть новая версия</span><span class="pill">Обновить</span></button>' : ''}
      ${!standalone() && APP_STATE.install ? `<button class="li" data-a="install"><span>Установить на телефон</span>${chev()}</button>` : ''}
      <button class="li" data-a="licenses"><span>Лицензии и авторы</span>${chev()}</button>
      <div class="li"><span>Без интернета</span><span class="val">${APP_STATE.offline ? 'готово' : 'ещё не скачано'}</span></div>
      <div class="li"><span>Версия</span><span class="val">${self.APP_VERSION}</span></div>
    </div><p class="note center">Приложение не связано с Chess.com</p></div>
  </div>`);
}
function onSettingsChange(e) {
  if (e.target.id === 'setnick') {
    const nick = e.target.value.trim();
    if (nick !== S.set.nick) { S.set.nick = nick; S.cc = null; save(); if (nick) ccSync(false); }
  } else if (e.target.id === 'setsince') { S.set.since = e.target.value; save(); ccSync(false); }
}

const debutSeg = () => `<div class="seg" role="group" aria-label="Дебюты" style="grid-template-columns:repeat(2,minmax(0,1fr))">${[['0', 'Не нужны'], ['1', '1.b3 и …g6']].map(([v, t]) => `<button data-a="debuts:${v}" aria-pressed="${S.set.debuts === (v === '1')}">${t}</button>`).join('')}</div>`;

/* ---------- первый запуск ---------- */
function renderStart() {
  const now = new Date(), ym = back => { const d = new Date(now.getFullYear(), now.getMonth() - back, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const typed = $('startnick') ? $('startnick').value : S.set.nick;
  const months = [0, 1, 2].map(b => [ym(b), MONTHS_GEN[(now.getMonth() - b + 12) % 12]]);
  const since = S.set.since || ym(0), other = APP_STATE.startOther || !months.some(m => m[0] === since);
  paint('start', `<div class="logo"><svg viewBox="0 0 45 45" aria-hidden="true"><use href="#pc-bn"/></svg></div>
    <h1>Доска-тренажёр</h1>
    <p>Задачи из твоих партий, игра со страховкой и эндшпили.</p>
    <label class="label" for="startnick" style="margin-top:28px">Ник на chess.com</label>
    <input class="field" type="text" id="startnick" value="${esc(typed)}" placeholder="твой ник" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off">
    <div class="label" style="margin-top:18px">Грузить партии с</div>
    <div class="grid2 months">${months.map(([v, t]) => `<button data-a="month:${v}" aria-pressed="${!other && since === v}">${t}</button>`).join('')}<button data-a="month:other" aria-pressed="${other}">Другой месяц</button></div>
    ${other ? `<input class="field" type="month" id="startmonth" value="${esc(since)}" max="${ym(0)}" style="margin-top:10px" aria-label="Месяц">` : ''}
    <div class="label" style="margin-top:18px">Дебюты</div>
    ${debutSeg()}
    <div class="grow"></div>
    <button class="btn primary" data-a="enter" style="margin-top:24px">Начать</button>
    <button class="btn plain" data-a="restore" style="margin-top:8px">Восстановить из бэкапа</button>`);
}
function finishStart() {
  const nick = $('startnick').value.trim();
  if (!nick) { toast('Впиши ник с chess.com: по нему приложение найдёт твои партии.'); return $('startnick').focus(); }
  S.set.nick = nick;
  const m = $('startmonth');
  S.set.since = (m && m.value) || S.set.since || dayStr().slice(0, 7);
  S.set.setupDone = true;
  save();
  go('today');
  ccSync(false);
}

/* ---------- действия на страницах ---------- */
const ACT = {
  back: () => history.back(),
  settings: () => go('settings'),
  solve: id => { zOnly = null; zTok++; Z = null; S.z = id; go('puzzle'); },
  queue: () => go('queue'),
  task: id => { zTok++; Z = null; S.z = id; if (history.state && history.state.from === 'puzzle') history.back(); else go('puzzle', { replace: true }); },
  qswitch: () => { S.ui.allTasks = !S.ui.allTasks; save(); render(); },
  qall: () => { zOnly = null; render(); },
  file: () => pickTasksFile(),
  backup: () => Backup.sheet(),
  restore: () => Backup.restore(),
  bklater: () => { Backup.later(); render(); toast('Напомню через 3 дня.'); },
  newgame: () => go('setup'),
  resume: () => go('game'),
  eye: () => go('eye'),
  sync: () => ccSync(true),
  gamesgo: () => go('games'),
  review: id => openReview(id),
  rvmore: () => gameSheet(S.ui.rv),
  more: () => { gamesShown += 40; render(); },
  del: id => removeTask(id),
  debuts: v => { S.set.debuts = v === '1'; save(); render(); },
  install: () => doInstall(),
  update: () => applyUpdate(),
  color: v => { S.set.color = v; save(); render(); },
  level: v => { S.set.level = +v; save(); render(); },
  clock: v => { S.set.clock = +v; save(); render(); },
  guard: () => { S.set.guard = !S.set.guard; save(); render(); },
  begin: () => { const from = history.state && history.state.from; newSpar(); if (from === 'game') history.back(); else go('game', { replace: true }); },
  pgn: () => openPgn(),
  pick: () => pickLine(),
  learn: s => go(s),
  ending: k => { S.ui.ep = k; go('endgame'); },
  rapid: () => { S.set.rapidOnly = !S.set.rapidOnly; save(); render(); ccSync(false); },
  sound: () => { Fx.sound = S.set.sound = !S.set.sound; save(); render(); Fx.move(); },
  vibrate: () => { Fx.vibro = S.set.vibrate = !S.set.vibrate; save(); render(); Fx.buzz(40); },
  theme: v => { S.set.theme = v; applyTheme(); save(); render(); },
  licenses: () => licensesSheet(),
  month: v => { APP_STATE.startOther = v === 'other'; if (v !== 'other') S.set.since = v; renderStart(); },
  enter: () => finishStart()
};
function onPage(e) {
  const b = e.target.closest('[data-a]');
  if (!b || b.disabled) return;
  const i = b.dataset.a.indexOf(':'), name = i < 0 ? b.dataset.a : b.dataset.a.slice(0, i);
  if (ACT[name]) ACT[name](i < 0 ? '' : b.dataset.a.slice(i + 1));
}

/* ---------- файл с задачами ---------- */
function pickTasksFile() {
  const input = document.createElement('input');
  input.type = 'file';
  input.onchange = async () => {
    const f = input.files[0];
    if (!f) return;
    let r;
    try { r = importTasks(await f.text()); } catch (e) { console.error(e); r = { error: 'Файл не читается.' }; }
    if (r.error) return toast(r.error, 5000);
    await flush();
    toast(`Задачи загружены: новых ${r.new}, обновлено ${r.upd}, уже были ${r.same}${r.bad ? `, не читаются ${r.bad}` : ''}.`, 6000);
    deepenAll();
    if (S.ui.screen === 'puzzle') { Z = null; zOnly = null; enterPuzzle(); }
    else render();
  };
  input.click();
}

/* ---------- шторки: помощь и лицензии ---------- */
function helpSheet() {
  const key = S.ui.mode === 'E' ? S.ui.ep : S.ui.mode;
  if (!HOW[key]) return;
  Sheet.show(`<h2>${S.ui.mode === 'E' ? 'Приём' : 'Как это работает'}</h2><ul>${HOW[key].map(t => `<li>${esc(t)}</li>`).join('')}</ul><button class="btn" data-sheet="close">Понятно</button>`);
}
function licensesSheet() {
  Sheet.show(`<h2>Лицензии и авторы</h2>
    <p><b>Движок:</b> Stockfish.js 10.0.2 (GPL-3.0), на основе Stockfish. Исходный код: github.com/nmrugg/stockfish.js</p>
    <p><b>Правила шахмат:</b> chess.js 0.10.3 (BSD-2-Clause), Jeff Hlywa.</p>
    <p><b>Фигуры:</b> Colin M.L. Burnett (CC BY-SA 3.0).</p>
    <p><b>Шрифт:</b> Onest (SIL Open Font License 1.1).</p>
    <p>Само приложение распространяется под GPL-3.0.</p>
    <button class="btn small" data-sheet="lic:LICENSE">Текст GPL-3.0</button>
    <button class="btn small" data-sheet="lic:LICENSE-chess.js.txt">Лицензия chess.js</button>
    <button class="btn small" data-sheet="lic:LICENSE-onest.txt">Лицензия Onest</button>
    <button class="btn" data-sheet="close">Закрыть</button>`);
}
async function licenseText(file) {
  let text;
  try { const r = await fetch(file); if (!r.ok) throw new Error(r.status); text = await r.text(); }
  catch (e) { return toast('Не удалось открыть текст лицензии.'); }
  if (!Sheet.open) return;
  const el = Sheet.show('<pre></pre><button class="btn" data-sheet="close">Закрыть</button>');
  el.querySelector('pre').textContent = text;
}
function onOverlay(e) {
  if (e.target === $('overlay')) return Sheet.hide();
  const b = e.target.closest('[data-sheet]');
  if (!b) return;
  const what = b.dataset.sheet;
  if (what.startsWith('lic:')) return licenseText(what.slice(4));
  Sheet.hide();
}

/* ---------- тема ---------- */
const lightQuery = matchMedia('(prefers-color-scheme: light)');
function applyTheme() {
  const p = S.set.theme, t = p === 'system' ? (lightQuery.matches ? 'light' : 'dark') : p === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]').content = t === 'light' ? '#F3F6F6' : '#0E2225';
  try { localStorage.setItem('theme', p); } catch (e) { /* копия нужна только для первой отрисовки */ }
}

/* ---------- установка и обновление ---------- */
addEventListener('beforeinstallprompt', e => { e.preventDefault(); APP_STATE.install = e; if (['today', 'settings'].includes(S.ui.screen)) render(); });
addEventListener('appinstalled', () => { APP_STATE.install = null; toast('Установлено: значок на главном экране.'); render(); });
async function doInstall() {
  const e = APP_STATE.install;
  if (!e) return;
  APP_STATE.install = null;
  try { await e.prompt(); } catch (err) { console.warn(err); }
  render();
}
function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  const first = !navigator.serviceWorker.controller;
  const found = w => { APP_STATE.update = w; if (['today', 'settings'].includes(S.ui.screen)) render(); };
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (APP_STATE.updating) location.reload(); });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    if (!reg) return;
    if (reg.waiting && navigator.serviceWorker.controller) found(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      if (w) w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) found(w); });
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    return navigator.serviceWorker.ready;
  }).then(() => {
    APP_STATE.offline = true;
    if (first) toast('Скачано: приложение теперь открывается без интернета.');
    if (S.ui.screen === 'settings') render();
  }).catch(e => console.warn('sw', e));
}
async function applyUpdate() {
  const w = APP_STATE.update;
  if (!w) return;
  APP_STATE.updating = true;
  await flush();
  w.postMessage('skip');
}

/* ---------- удаление задач ---------- */
function removeTask(id) {
  setDeleted(id, true);
  render();
  snack('Задача удалена', 'Ошибка осталась в статистике', 'Отменить', () => { setDeleted(id, false); if (S.ui.screen === 'queue') render(); });
}
// смахивание строки задачи влево открывает «Удалить»
function wireSwipe(root) {
  let s = null;
  const set = (row, open) => { row.style.transform = open ? 'translateX(-96px)' : ''; if (open) row.dataset.open = '1'; else delete row.dataset.open; };
  root.addEventListener('pointerdown', e => {
    const row = e.target.closest('.swipe > .qrow');
    if (!e.target.closest('.del')) root.querySelectorAll('[data-open]').forEach(x => { if (x !== row) set(x, false); });
    if (row) s = { row, x: e.clientX, y: e.clientY, from: row.dataset.open ? -96 : 0, dx: 0, on: false };
  });
  root.addEventListener('pointermove', e => {
    if (!s) return;
    const dx = e.clientX - s.x;
    if (!s.on && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(e.clientY - s.y)) { s.on = true; s.row.setPointerCapture(e.pointerId); }
    if (s.on) { s.dx = Math.max(-96, Math.min(0, s.from + dx)); s.row.style.transform = `translateX(${s.dx}px)`; }
  });
  const end = () => {
    if (!s) return;
    const { row, on, dx } = s;
    s = null;
    if (!on) return;
    set(row, dx < -48);
    row.dataset.swiped = '1';
    setTimeout(() => delete row.dataset.swiped, 80);
  };
  root.addEventListener('pointerup', end);
  root.addEventListener('pointercancel', end);
  // сразу после смахивания и на открытой строке касание не открывает задачу
  root.addEventListener('click', e => {
    const row = e.target.closest('.swipe > .qrow');
    if (!row || (!row.dataset.swiped && !row.dataset.open)) return;
    e.stopPropagation();
    if (!row.dataset.swiped) set(row, false);
  }, true);
}

/* ---------- фоновые события ---------- */
// пока палец на экране, фоновая перерисовка ждёт, иначе нажатие пропадает
let pressing = false, stale = false;
function softRender() { if (pressing) stale = true; else render(); }
function onScan(type, id) {
  const s = S.ui.screen;
  if (s === 'review') reviewScan(type, id);
  else if (s === 'games') { if (type === 'idle') softRender(); else refreshGame(id); }
  else if ((s === 'today' && type !== 'progress') || (s === 'queue' && type === 'game')) softRender();
}
// новые партии забираются сами: при запуске, при возвращении в приложение и когда появился интернет
function refreshGames() {
  const c = S.cc;
  if (S.set.setupDone && (!c || c.error || Date.now() - (c.at || 0) > 3e5)) ccSync(false);
}

/* ---------- запуск ---------- */
function onBoard(e) {
  const r = $('board').getBoundingClientRect();
  const cx = Math.floor((e.clientX - r.left) / r.width * 8), cy = Math.floor((e.clientY - r.top) / r.height * 8);
  if (cx < 0 || cx > 7 || cy < 0 || cy > 7) return;
  const q = curFlip ? cy * 8 + 7 - cx : (7 - cy) * 8 + cx;
  const tap = { G: tapG, Z: tapZ, B: tapB, D: tapDeb, E: tapEnd }[S.ui.mode];
  if (tap) tap(q);
}
function wire() {
  $('defs').innerHTML = PIECES;
  $('back').innerHTML = icon('back');
  $('tabs').innerHTML = TABS.map(([s, t, ic]) => `<button data-s="${s}"><span>${icon(ic)}</span>${t}</button>`).join('');
  $('back').addEventListener('click', () => history.back());
  $('help').addEventListener('click', helpSheet);
  $('tabs').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (b) tabTo(b.dataset.s); });
  $('board').addEventListener('click', onBoard);
  $('act').addEventListener('click', e => {
    const b = e.target.closest('[data-a]');
    if (!b || b.disabled) return;
    const click = { G: clickG, Z: clickZ, B: clickB, D: clickD, E: clickE }[S.ui.mode];
    if (click) click(b.dataset.a);
  });
  SECTIONS.filter(id => id !== 'act').forEach(id => $(id).addEventListener('click', onPage));
  $('settings').addEventListener('change', onSettingsChange);
  $('overlay').addEventListener('click', onOverlay);
  wireReview();
  wireSwipe($('queue'));
  addEventListener('pointerdown', () => { pressing = true; }, true);
  const lift = () => { pressing = false; if (stale) { stale = false; setTimeout(render, 100); } };
  addEventListener('pointerup', lift, true);
  addEventListener('pointercancel', lift, true);
  addEventListener('popstate', onPop);
  lightQuery.addEventListener('change', () => { if (S.set.theme === 'system') applyTheme(); });
  document.addEventListener('visibilitychange', () => { G.last = Date.now(); if (document.hidden && S.g) save(); });
}
async function boot() {
  wire();
  try { await load(); }
  catch (e) { console.error(e); toast('Хранилище браузера не открылось: данные не сохранятся. Проверь, не режим инкогнито ли это.', 8000); }
  Fx.sound = S.set.sound; Fx.vibro = S.set.vibrate;
  applyTheme();
  Backup.restoredNotice();
  const screen = S.set.setupDone ? 'today' : 'start';
  history.replaceState({ screen, d: 0 }, '');
  show(screen);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().then(v => { APP_STATE.persisted = v; if (S.ui.screen === 'settings') render(); }).catch(() => {});
  Eng.onfail = () => render();
  Eng.start();
  deepenAll();
  Scan.onchange = onScan;
  CC.onchange = () => { if (['today', 'games', 'settings'].includes(S.ui.screen)) softRender(); };
  addEventListener('online', refreshGames);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshGames(); });
  refreshGames();
  if (S.set.setupDone) Scan.kick();
  setInterval(tick, 200);
  registerSW();
}
boot();
