'use strict';
/* Значки, шторка, уведомление, звуки и вибрация. */
const ICON = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  chev: '<path d="M9 6l6 6-6 6"/>',
  check: '<path d="M5 12l5 5L20 7"/>',
  play: '<path d="M6 4l14 8-14 8z"/>',
  home: '<path d="M3 11l9-8 9 8M5 10v10h14V10"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".8"/>',
  crown: '<path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  book: '<path d="M5 19V5a2 2 0 0 1 2-2h12v14H7a2 2 0 0 0-2 2zM5 19a2 2 0 0 0 2 2h12v-4"/>',
  sliders: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  phone: '<path d="M7 3h10a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM10 18h4"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 6M20 4v7h-7"/>',
  bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z"/>',
  undo: '<path d="M9 7L4 12l5 5M4 12h11a5 5 0 0 1 5 5v1"/>',
  flag: '<path d="M6 21V4M6 4h11l-2 4 2 4H6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  copy: '<path d="M9 9h11v11H9zM5 15H4V4h11v1"/>',
  shuffle: '<path d="M3 7h3c5 0 7 10 12 10h3M3 17h3c5 0 7-10 12-10h3M18 4l3 3-3 3M18 14l3 3-3 3"/>'
};
const icon = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;

/* ---------- шторка: закрывается кнопкой «назад» телефона и тапом по фону ---------- */
// history.back() срабатывает не сразу, поэтому переход на другой экран ждёт, пока запись шторки уйдёт из истории
const Sheet = {
  open: false, onclose: null, backing: false, after: null,
  show(html, onclose = null) {
    const el = document.getElementById('sheet');
    el.onclick = null;
    el.innerHTML = html;
    el.scrollTop = 0;
    this.onclose = onclose;
    if (!this.open) { this.open = true; if (!this.backing) this.push(); }
    document.getElementById('overlay').hidden = false;
    return el;
  },
  push() { history.pushState({ ...(history.state || {}), sheet: true }, ''); },
  hide(fromPop = false) {
    if (!this.open) return;
    this.open = false;
    document.getElementById('overlay').hidden = true;
    const f = this.onclose;
    this.onclose = null;
    if (!fromPop && !this.backing && history.state && history.state.sheet) { this.backing = true; history.back(); }
    if (f) f();
  },
  // событие «назад»: true, если оно было про шторку
  pop() {
    if (this.backing) {
      this.backing = false;
      if (this.open) this.push();
      const f = this.after;
      this.after = null;
      if (f) f();
      return true;
    }
    if (this.open) { this.hide(true); return true; }
    return false;
  },
  then(f) { if (this.backing) this.after = f; else f(); }
};

const plural = (n, one, few, many) => { const a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many; };
// перерисовка страницы не должна отбрасывать список наверх
function paint(id, html) {
  const el = document.getElementById(id), page = el.querySelector('.page'), top = page ? page.scrollTop : 0;
  el.innerHTML = html;
  const now = el.querySelector('.page');
  if (now) now.scrollTop = top;
}

let toastT = 0;
function toast(text, ms = 3200) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => { el.hidden = true; }, ms);
}

// уведомление внизу с одной кнопкой, например «Отменить»
let snackT = 0;
function snack(title, sub, action, fn) {
  let el = document.getElementById('snack');
  if (!el) { el = document.createElement('div'); el.id = 'snack'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.innerHTML = '<span><b></b><small></small></span><button></button>';
  el.querySelector('b').textContent = title;
  el.querySelector('small').textContent = sub;
  const b = el.querySelector('button');
  b.textContent = action;
  b.onclick = () => { el.hidden = true; clearTimeout(snackT); fn(); };
  el.hidden = false;
  clearTimeout(snackT);
  snackT = setTimeout(() => { el.hidden = true; }, 6000);
}

/* ---------- звуки (синтез, без чужих файлов) и вибрация ---------- */
const Fx = {
  ctx: null, sound: true, vibro: true,
  audio() {
    if (!this.sound) return null;
    try {
      // до первого касания браузер звук не разрешает
      if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return null;
      this.ctx = this.ctx || new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    } catch (e) { return null; }
  },
  tone(freq, start, len, type = 'sine', vol = 0.12) {
    const a = this.audio();
    if (!a) return;
    const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + start;
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + len + 0.02);
  },
  move() { this.tone(190, 0, 0.07, 'triangle', 0.22); this.tone(620, 0, 0.025, 'square', 0.025); },
  right() { this.tone(660, 0.05, 0.12); this.tone(990, 0.17, 0.2); },
  wrong() { this.tone(180, 0.05, 0.25, 'sawtooth', 0.06); },
  buzz(p) { if (this.vibro && navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(p); }
};
