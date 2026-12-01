/* Student Essentials — vanilla JS. All data lives in localStorage under `studentEssentialsData`. */
(() => {
'use strict';

/* ================= Helpers ================= */
const NS = 'studentEssentialsData';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const pad = n => String(n).padStart(2, '0');
const ic = n => `<svg class="icon" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const CATS = ['Food & drinks', 'Transport', 'School supplies', 'Other'];
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = s => { const [a, b, c] = s.split('-').map(Number); return new Date(a, b - 1, c); };
const today0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const daysUntil = s => Math.round((parseYmd(s) - today0()) / 864e5);
const shortDate = s => parseYmd(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const longDate = s => parseYmd(s).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
const relDate = s => { const d = daysUntil(s); return d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : d === -1 ? 'Yesterday' : shortDate(s); };
const t12 = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${pad(m)} ${h >= 12 ? 'PM' : 'AM'}`; };
const peso = n => '₱' + (Number(n) || 0).toLocaleString('en-PH', { maximumFractionDigits: 2 });
const weekStart = () => { const d = today0(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; };
const initials = n => { const p = (n || '').trim().split(/\s+/).filter(Boolean); return p.length ? (p.length === 1 ? p[0].slice(0, 2) : p[0][0] + p[p.length - 1][0]).toUpperCase() : 'SE'; };
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const toast = (msg, type = '') => { const t = document.createElement('div'); t.className = 'toast ' + type; t.textContent = msg; $('#toasts').append(t); while ($('#toasts').children.length > 3) $('#toasts').firstChild.remove(); setTimeout(() => t.remove(), 3200); };

/* ================= Storage ================= */
let root = { users: [], data: {}, settings: {}, session: null };
let storageOk = true;
try { root = Object.assign(root, JSON.parse(localStorage.getItem(NS) || '{}')); } catch { /* start fresh */ }
const persist = () => { try { localStorage.setItem(NS, JSON.stringify(root)); } catch { if (storageOk) { storageOk = false; toast('Browser storage is blocked, so changes will not be saved.', 'error'); } } };
const defaults = () => ({ classes: [], tasks: [], exams: [], budget: 0, expenses: [], savings: { title: '', target: 0, saved: 0, log: [] }, sessions: [], grades: [{ id: uid(), name: '', score: '', weight: '' }], target: '', notes: [] });
let user = null, D = null;
function loadUser(id) {
  if (id === 'guest') { user = { id: 'guest', name: 'Guest', isGuest: true }; D = Object.assign(defaults(), root.data.guest || {}); root.data.guest = D; return; }
  user = root.users.find(u => u.id === id) || null;
  D = user ? Object.assign(defaults(), root.data[user.id] || {}) : null;
  if (user) root.data[user.id] = D;
}
const save = () => persist();
(() => { let e = root.session; try { e = e || sessionStorage.getItem(NS + ':s'); } catch { } loadUser(e || 'guest'); })();

const PBKDF2_ITERS = 100000;
async function deriveKey(pw, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', iterations: PBKDF2_ITERS, salt }, base, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}
async function hashPw(pw, salt) {
  const b = await crypto.subtle.sign('HMAC', await deriveKey(pw, salt), new ArrayBuffer(0));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
function newSalt() { return crypto.getRandomValues(new Uint8Array(16)); }
function legacyHash(email, pw) {
  const s = email + '\u0000' + pw + '\u0000se1';
  let h = 5381; for (const c of s) h = ((h << 5) + h + c.charCodeAt(0)) | 0; return 'f' + h;
}
const validEmail = e => e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

/* ================= Routing ================= */
const NAV = [
  ['home', 'Today', 'home'],
  ['Academic', [['tasks', 'Tasks', 'tasks'], ['schedule', 'Class schedule', 'calendar'], ['grades', 'Grade calculator', 'percent'], ['exams', 'Exam countdown', 'flag']]],
  ['Finance', [['budget', 'Budget & spending', 'wallet'], ['savings', 'Savings goal', 'jar']]],
  ['Study', [['timer', 'Study timer', 'timer'], ['notes', 'Quick notes', 'note']]],
  ['Tools', [['calculator', 'Calculator', 'calc'], ['converter', 'Converter', 'swap'], ['bmi', 'BMI calculator', 'scale'], ['words', 'Word counter', 'text'], ['picker', 'Random picker', 'dice']]]
];
const TITLES = { account: 'Account' };
NAV.forEach(n => Array.isArray(n[1]) ? n[1].forEach(i => TITLES[i[0]] = i[1]) : TITLES[n[0]] = n[1]);
let cur = 'home', pending = null;
const S = { filter: 'open', note: null, noteQ: '' };

function scrollToAnchor(hash) {
  const id = hash.slice(1);
  if (!id) { window.scrollTo(0, 0); return; }
  const el = document.getElementById(id);
  if (!el) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) { el.scrollIntoView(); return; }
  el.scrollIntoView({ behavior: 'smooth' });
}

function showView(name) {
  const landing = name === 'landing';
  $('#landing').inert = !landing;
  $('#auth').hidden = name !== 'auth';
  $('#app').hidden = name !== 'app';
  document.body.classList.toggle('locked', !landing);
  $('#skip-link').href = landing ? '#features' : (name === 'auth' ? '#auth' : '#view');
  if (name === 'auth') { $('#auth').classList.remove('auth-in'); void $('#auth').offsetHeight; $('#auth').classList.add('auth-in'); }
  if (name === 'app') { $('#view').classList.remove('view-in'); void $('#view').offsetHeight; $('#view').classList.add('view-in'); }
}

function route() {
  const hash = location.hash;
  const m = hash.match(/^#\/(.+)$/);
  if (m) {
    const name = m[1];
    if (['login', 'signup', 'forgot'].includes(name)) {
      if (user && name !== 'forgot') return location.replace('#/home');
      showView('auth'); showAuth(name); return;
    }
    if (TITLES[name]) {
      if (!user) { pending = name; return location.replace('#/login'); }
      showView('app'); cur = name; render(); return;
    }
    showView('app'); cur = 'notfound'; V.notfound(); render(); return;
  }
  showView('landing'); paintNavActions();
  $$('.nav-links a, #nav-drawer a').forEach(a => {
    const active = a.getAttribute('href') === hash;
    active ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  });
  const anchor = hash.slice(1);
  if (anchor) scrollToAnchor(hash);
  else setTimeout(() => { const h = $('#top h1'); if (h) h.focus(); }, 0);
}
window.addEventListener('hashchange', route);

/* ================= Landing chrome ================= */
function paintNavActions() {
  $('#nav-actions').innerHTML = user
    ? `<a class="btn btn-primary btn-sm" href="#/home">Open dashboard</a>`
    : `<a class="btn btn-ghost btn-sm hide-sm" href="#/login">Log in</a><a class="btn btn-primary btn-sm" href="#/signup">Get started</a>`;
  $$('[data-start]').forEach(a => { if (user && a.getAttribute('href') === '#/signup') a.setAttribute('href', '#/home'); });
}
window.addEventListener('scroll', () => $('#nav').classList.toggle('scrolled', scrollY > 8), { passive: true });

/* scroll reveal on landing */
const revealOnScroll = () => {
  if (document.body.classList.contains('locked')) return;
  $$('#landing section > *').forEach(el => {
    const r = el.getBoundingClientRect();
    if (r.top < window.innerHeight - 80) el.classList.add('reveal-in');
  });
};
window.addEventListener('scroll', revealOnScroll, { passive: true });
revealOnScroll();
const navToggle = $('#nav-toggle'), navDrawer = $('#nav-drawer');
navToggle.addEventListener('click', () => { const o = navDrawer.hidden; navDrawer.hidden = !o; navToggle.setAttribute('aria-expanded', o); });
navDrawer.addEventListener('click', e => { if (e.target.closest('a')) { navDrawer.hidden = true; navToggle.setAttribute('aria-expanded', false); } });

/* ---------- Theme toggle ---------- */
const themeBtn = $('#theme-toggle'), themeDark = () => document.body.classList.toggle('dark'), themeSave = () => { try { localStorage.setItem('se-theme', document.body.classList.contains('dark') ? 'dark' : 'light'); } catch {} };
const updateThemeUI = () => {
  const isDark = document.body.classList.contains('dark');
  if (cur === 'account') {
    $$('.segment[data-t="light"]').forEach(b => b.setAttribute('aria-pressed', !isDark));
    $$('.segment[data-t="dark"]').forEach(b => b.setAttribute('aria-pressed', isDark));
    const sw = $('#theme-switch');
    if (sw) { sw.textContent = isDark ? '🌙' : '☀️'; sw.dataset.t = isDark ? 'light' : 'dark'; sw.setAttribute('aria-pressed', !isDark); }
    const lab = $('.theme-label');
    if (lab) lab.textContent = isDark ? 'Dark' : 'Light';
  }
  themeBtn.setAttribute('aria-label', isDark ? 'Switch to light theme' : 'Switch to dark theme');
};
try { if (localStorage.getItem('se-theme') === 'dark') document.body.classList.add('dark'); } catch {}
updateThemeUI();
themeBtn.addEventListener('click', e => { e.preventDefault(); themeDark(); const isDark = document.body.classList.contains('dark'); themeBtn.setAttribute('aria-label', isDark ? 'Switch to light theme' : 'Switch to dark theme'); themeSave(); updateThemeUI(); });


/* ================= Auth ================= */
const forms = { login: $('#login-form'), signup: $('#signup-form'), forgot: $('#forgot-form') };
const SIDE = {
  login: ['Pick up where you left off', 'Your classes and tasks are waiting on this device.'],
  signup: ['Start your organized semester', 'Classes, tasks and study tools in one private workspace.']
};
function banner(msg, type = 'error') { const b = $('#auth-banner'); b.textContent = msg; b.className = 'banner ' + type; b.hidden = !msg; }
function clearErrs() { banner(''); $$('#auth .err').forEach(e => e.textContent = ''); $$('#auth .input').forEach(i => i.removeAttribute('aria-invalid')); }
function fieldErr(id, msg) { $('#' + id + '-e').textContent = msg; $('#' + id).setAttribute('aria-invalid', 'true'); }
function showAuth(mode) {
  clearErrs();
  Object.entries(forms).forEach(([k, f]) => f.hidden = k !== mode);
  $('#auth-side-h').textContent = SIDE[mode][0]; $('#auth-side-p').textContent = SIDE[mode][1];
  document.title = { login: 'Log in', signup: 'Create account' }[mode] + ' · Student Essentials';
  const f = $('input', forms[mode]); if (f) setTimeout(() => f.focus(), 30);
}
$('#auth').addEventListener('click', e => {
  const a = e.target.closest('[data-auth]'); if (a) return void (location.hash = '#/' + a.dataset.auth);
  const t = e.target.closest('[data-toggle-pw]');
  if (t) { const i = $('#' + t.dataset.togglePw), h = i.type === 'password'; i.type = h ? 'text' : 'password'; t.textContent = h ? 'Hide' : 'Show'; t.setAttribute('aria-label', h ? 'Hide password' : 'Show password'); return; }
  if (e.target.closest('[data-close-auth]')) { e.preventDefault(); location.hash = '#top'; }
});
function startSession(u) {
  root.session = u.id;
  try { sessionStorage.removeItem(NS + ':s'); } catch { }
  loadUser(u.id); persist();
  const go = pending || 'home'; pending = null;
  location.hash = '#/' + go;
}
function saltBytes(u) {
  return u.salt ? new Uint8Array(u.salt.match(/../g).map(b => parseInt(b, 16))) : newSalt();
}
async function loginUser(u, pw) {
  const isLegacy = !u.salt;
  let verified = isLegacy ? u.hash === legacyHash(u.email || u.name, pw) : u.hash === await hashPw(pw, saltBytes(u));
  if (!verified && !isLegacy) {
    verified = u.hash === legacyHash(u.email || u.name, pw);
    if (verified) {
      const s = newSalt(); u.salt = [...s].map(x => x.toString(16).padStart(2, '0')).join('');
      u.hash = await hashPw(pw, s);
    }
  }
  if (verified && isLegacy) {
    const s = newSalt(); u.salt = [...s].map(x => x.toString(16).padStart(2, '0')).join('');
    u.hash = await hashPw(pw, s);
  }
  return verified;
}
forms.login.addEventListener('submit', async e => {
  e.preventDefault(); clearErrs();
  const name = $('#l-name').value.trim(), pw = $('#l-pw').value; let ok = true;
  if (!name) { fieldErr('l-name', 'Enter your nickname.'); ok = false; }
  if (!pw) { fieldErr('l-pw', 'Enter your password.'); ok = false; }
  if (!ok) return;
  const u = root.users.find(x => x.name === name);
  if (!u || !await loginUser(u, pw)) return banner('Incorrect nickname or password. Check your details, or create an account.');
  forms.login.reset(); startSession(u);
});
forms.signup.addEventListener('submit', async e => {
  e.preventDefault(); clearErrs();
  const name = $('#s-name').value.trim(), email = $('#s-email').value.trim().toLowerCase(), pw = $('#s-pw').value, pw2 = $('#s-pw2').value, bring = $('#s-bring').checked; let ok = true;
  if (name.length < 2) { fieldErr('s-name', 'Enter your nickname.'); ok = false; }
  else if (root.users.some(x => x.name === name)) { fieldErr('s-name', 'That nickname is already taken.'); ok = false; }
  if (email && !validEmail(email)) { fieldErr('s-email', 'Enter a valid email address.'); ok = false; }
  else if (email && root.users.some(x => x.email === email)) { fieldErr('s-email', 'An account with this email already exists on this device.'); ok = false; }
  if (pw.length < 8) { fieldErr('s-pw', 'Use at least 8 characters.'); ok = false; }
  if (pw2 !== pw) { fieldErr('s-pw2', 'Passwords don’t match.'); ok = false; }
  if (!ok) return;
  const salt = newSalt();
  const u = { id: uid(), name, email: email || null, hash: await hashPw(pw, salt), salt: [...salt].map(x => x.toString(16).padStart(2, '0')).join(''), createdAt: new Date().toISOString() };
  root.users.push(u);
  if (bring && root.data.guest) { root.data[u.id] = root.data.guest; delete root.data.guest; toast('Your guest workspace moved to your new account.'); }
  else root.data[u.id] = defaults();
  forms.signup.reset(); startSession(u); toast('Account created. Welcome, ' + name + '.');
});
function logout() {
  root.session = null; try { sessionStorage.removeItem(NS + ':s'); } catch { }
  persist(); user = D = null; location.hash = '#top'; toast('Logged out.');
}

/* ================= Sidebar ================= */
const sidebar = $('#sidebar'), scrim = $('#scrim');
function buildNav() {
  $('#side-nav').innerHTML = NAV.map(n => Array.isArray(n[1])
    ? `<div class="nav-group"><div class="nav-group-title">${n[0]}</div>${n[1].map(navItem).join('')}</div>`
    : navItem(n)).join('');
}
const navItem = i => `<a class="nav-item" href="#/${i[0]}" data-nav="${i[0]}">${ic(i[2])}<span>${i[1]}</span></a>`;
buildNav();
function drawer(open) { sidebar.classList.toggle('open', open); scrim.hidden = !open; $('#side-close').style.display = open ? '' : 'none'; }
$('#side-open').addEventListener('click', () => drawer(true));
$('#side-close').addEventListener('click', () => drawer(false));
scrim.addEventListener('click', () => drawer(false));
sidebar.addEventListener('click', e => { if (e.target.closest('a')) drawer(false); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (sidebar.classList.contains('open')) drawer(false); else if (!$('#auth').hidden) location.hash = '#top'; }
});

/* ================= View helpers ================= */
const view = $('#view');
const V = {};
const head = (t, sub, right = '') => `<div class="view-head"><div><h1>${t}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${right}</div>`;
const empty = (t, s) => `<div class="empty"><b>${t}</b>${s || ''}</div>`;
const delBtn = (act, id, label) => `<button class="mini-x" data-act="${act}" data-id="${id}" aria-label="${label}">${ic('x')}</button>`;
const PRI = { high: 0, med: 1, low: 2 };

function render() {
  $$('[data-nav]').forEach(a => a.getAttribute('aria-current') === 'page' && a.removeAttribute('aria-current'));
  const n = $(`[data-nav="${cur}"]`); if (n) n.setAttribute('aria-current', 'page');
  $('#me-name').textContent = user.name; $('#me-av').textContent = initials(user.name);
  const title = cur === 'notfound' ? 'Page not found' : TITLES[cur];
  $('#top-title').textContent = title;
  document.title = title + ' · Student Essentials';
  view.innerHTML = V[cur]();
  updateThemeUI();
  if (AFTER[cur]) AFTER[cur]();
  paintTimer();
  view.classList.remove('view-in'); void view.offsetHeight; view.classList.add('view-in');
  const h = view.querySelector('h1'); if (h) { h.setAttribute('tabindex', '-1'); h.focus(); }
}
const rerender = () => { const y = $('#stage').scrollTop; render(); $('#stage').scrollTop = y; };
const AFTER = {};
window.addEventListener('hashchange', () => { $('#stage').scrollTop = 0; });

/* ---------- Derived data ---------- */
function nextClass() {
  if (!D.classes.length) return null;
  const now = new Date(), nm = now.getHours() * 60 + now.getMinutes(), td = now.getDay(); let best = null;
  const mins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  for (const c of D.classes) {
    const s = mins(c.start), e = mins(c.end || c.start);
    let diff = (c.day - td + 7) % 7, d, live = false;
    if (diff === 0 && s <= nm && nm < e) { d = 0; live = true; }
    else if (diff === 0 && s < nm) { diff = 7; d = 7 * 1440 + s - nm; }
    else d = diff * 1440 + s - nm;
    if (!best || d < best.d) best = { c, d, diff, live };
  }
  best.label = best.live ? 'In progress' : best.diff === 0 ? 'Today' : best.diff === 1 ? 'Tomorrow' : DAYS[best.c.day];
  return best;
}
const taskSort = (a, b) => (a.done - b.done) || (a.due || '9999').localeCompare(b.due || '9999') || (PRI[a.pri] - PRI[b.pri]);
const pending_ = () => D.tasks.filter(t => !t.done).sort(taskSort);
function money() {
  const ws = weekStart().toISOString();
  const spent = D.expenses.filter(e => e.ts >= ws).reduce((s, e) => s + e.amount, 0);
  const left = D.budget - spent;
  return { spent, left, pct: D.budget > 0 ? clamp(left / D.budget * 100, 0, 100) : 0 };
}
const dueTag = t => !t.due ? '' : (!t.done && daysUntil(t.due) < 0) ? `<span class="tag late">Overdue · ${shortDate(t.due)}</span>` : `<span class="due">${relDate(t.due)}</span>`;
const taskRow = (t, small) => `<div class="row ${t.done ? 'done' : ''}">
  <input type="checkbox" data-act="task-toggle" data-id="${t.id}" ${t.done ? 'checked' : ''} aria-label="Mark ${esc(t.title)} as done">
  <div class="row-main"><b>${esc(t.title)}</b>${small ? '' : `<small>${t.subject ? esc(t.subject) + ' · ' : ''}<span class="tag ${t.pri}">${{ high: 'High', med: 'Medium', low: 'Low' }[t.pri]}</span></small>`}</div>
  ${dueTag(t)}${small ? '' : delBtn('task-del', t.id, 'Delete task')}</div>`;

/* ================= Views ================= */
V.home = () => {
  const nc = nextClass(), pend = pending_(), top = pend[0], others = pend.slice(1, 5), m = money();
  const ex = D.exams.map(e => ({ ...e, d: daysUntil(e.date) })).filter(e => e.d >= 0).sort((a, b) => a.d - b.d)[0];
  const sv = D.savings, svp = sv.target > 0 ? clamp(Math.round(sv.saved / sv.target * 100), 0, 100) : 0;
  const hr = new Date().getHours(), first = user.name.split(' ')[0];
  return head(`Good ${hr < 12 ? 'morning' : hr < 18 ? 'afternoon' : 'evening'}, ${esc(first)}`, new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })) + `
  <div class="today-card">
    <a href="#/schedule" class="click" style="text-decoration:none">
      <span class="kicker">${nc && nc.live ? 'Class in progress' : 'Next class'}</span>
      ${nc ? `<p class="stat" style="margin-top:.5rem">${t12(nc.c.start)}</p><p class="muted" style="font-size:.9rem;margin-top:.3rem">${esc(nc.c.subject)}${nc.live ? '' : ' · ' + nc.label}${nc.c.room ? ' · ' + esc(nc.c.room) : ''}</p>`
        : `<p class="stat" style="margin-top:.5rem">No classes yet</p><p class="muted" style="font-size:.9rem;margin-top:.3rem">Add your class schedule</p>`}
    </a>
    <div><span class="kicker">Due soon</span>
      ${top ? `<div class="row" style="padding:.6rem 0 0;border:0;align-items:flex-start"><input type="checkbox" data-act="task-toggle" data-id="${top.id}" aria-label="Mark ${esc(top.title)} as done" style="margin-top:.2rem"><div class="row-main"><b style="white-space:normal;font-weight:600">${esc(top.title)}</b><small>${top.subject ? esc(top.subject) : ''}</small></div>${dueTag(top)}</div>`
        : `<p style="margin-top:.6rem;font-weight:600">Nothing due soon</p><p class="muted" style="font-size:.9rem">You’re all caught up</p>`}
    </div>
  </div>
  <div class="grid-main">
    <div class="card"><h2>Other tasks</h2>
      <div class="list" style="margin:0 -1.3rem">${others.length ? others.map(t => taskRow(t, 1)).join('') : empty(pend.length ? 'No other pending tasks' : 'No tasks yet', pend.length ? '' : 'Add your first one below.')}</div>
      <form data-form="qtask" class="form-row"><div class="c6"><input class="input" name="title" placeholder="New task" aria-label="New task" required></div><div class="c4"><input class="input" type="date" name="due" aria-label="Due date"></div><div class="c2"><button class="btn btn-primary btn-block" style="padding-inline:.5rem">Add</button></div></form>
    </div>
    <div class="card lav"><h2>Money left</h2>
      <div><p class="stat">${peso(Math.max(m.left, 0))}</p><p class="muted" style="font-size:.85rem;margin-top:.2rem">${D.budget ? (m.left < 0 ? `Over by ${peso(-m.left)} · ` : '') + `of ${peso(D.budget)} this week` : 'No weekly budget set'}</p></div>
      <div class="bar"><i style="width:${m.pct}%"></i></div>
      ${D.budget ? `<form data-form="qexp" class="grid-2" style="gap:.5rem"><input class="input" name="item" placeholder="Item" aria-label="Expense item" required><input class="input" name="amount" type="number" min="0.01" step="any" placeholder="₱" aria-label="Amount" required><button class="btn btn-primary btn-block" style="grid-column:span 2">Add expense</button></form>`
        : `<form data-form="qbudget" style="display:grid;gap:.5rem"><input class="input" name="amount" type="number" min="1" step="any" placeholder="Weekly allowance (₱)" aria-label="Weekly allowance" required><button class="btn btn-primary btn-block">Set weekly budget</button></form>`}
    </div>
  </div>
  <div class="grid-3">
    <div class="card"><div style="display:flex;justify-content:space-between;align-items:center"><h2>Study timer</h2><a class="link-btn" style="font-size:.85rem" href="#/timer">Open</a></div>
      <p class="stat" data-clock style="text-align:center;font-variant-numeric:tabular-nums;font-size:2.4rem">25:00</p>
      <div style="display:flex;gap:.5rem"><button class="btn btn-ghost btn-sm" style="flex:1;background:var(--lav)" data-act="t-toggle" data-tt>Start</button><button class="btn btn-ghost btn-sm" data-act="t-reset">Reset</button></div></div>
    <a class="card click" href="#/exams" style="text-decoration:none"><h2>Next exam</h2>
      <div><p class="stat">${ex ? (ex.d === 0 ? 'Today' : ex.d + (ex.d === 1 ? ' day' : ' days')) : 'No exams'}</p><p class="muted" style="font-size:.9rem;margin-top:.3rem">${ex ? esc(ex.subject) + '<br>' + longDate(ex.date) : 'Add an exam date'}</p></div></a>
    <a class="card click" href="#/savings" style="text-decoration:none"><h2>Savings goal</h2>
      <div><p class="muted" style="font-size:.9rem">${sv.title ? esc(sv.title) : 'No goal set'}</p><div class="bar" style="margin:.6rem 0;background:var(--lav)"><i style="width:${svp}%"></i></div><p style="font-size:.85rem"><b>${svp}%</b> of the way there</p></div></a>
  </div>`;
};

V.tasks = () => {
  const f = S.filter, list = D.tasks.filter(t => f === 'all' || (f === 'done' ? t.done : !t.done)).sort(taskSort);
  const cnt = { open: D.tasks.filter(t => !t.done).length, done: D.tasks.filter(t => t.done).length, all: D.tasks.length };
  return head('Tasks', 'Assignments, quizzes and projects, soonest first.', D.tasks.some(t => t.done) ? `<button class="btn btn-ghost btn-sm" data-act="task-clear">Clear completed</button>` : '') + `
  <form class="card lav" data-form="task"><div class="form-row">
    <div class="field c4"><label for="t-title">Task</label><input class="input" id="t-title" name="title" required placeholder="e.g. Lab report 3"></div>
    <div class="field c2"><label for="t-sub">Subject</label><input class="input" id="t-sub" name="subject" placeholder="Optional"></div>
    <div class="field c2"><label for="t-due">Due</label><input class="input" id="t-due" type="date" name="due"></div>
    <div class="field c2"><label for="t-pri">Priority</label><select class="input" id="t-pri" name="pri"><option value="med">Medium</option><option value="high">High</option><option value="low">Low</option></select></div>
    <div class="c2"><button class="btn btn-primary btn-block">Add task</button></div></div></form>
  <div class="chips" role="group" aria-label="Filter tasks">${[['open', 'Pending'], ['done', 'Completed'], ['all', 'All']].map(([k, l]) => `<button class="chip" data-act="filter" data-id="${k}" aria-pressed="${f === k}">${l} (${cnt[k]})</button>`).join('')}</div>
  <div class="list card">${list.length ? list.map(t => taskRow(t)).join('') : empty(f === 'done' ? 'Nothing completed yet' : 'No tasks here', f === 'open' ? 'Enjoy it, or add something above.' : '')}</div>`;
};

V.schedule = () => {
  const td = new Date().getDay();
  const cols = DAY_ORDER.filter(d => d !== 0 || D.classes.some(c => c.day === 0)).map(d => {
    const cs = D.classes.filter(c => c.day === d).sort((a, b) => a.start.localeCompare(b.start));
    return `<section class="day ${d === td ? 'today' : ''}"><h3>${DAYS[d]}${d === td ? '<span class="tag">Today</span>' : ''}</h3>
      ${cs.length ? cs.map(c => `<div class="cls"><div><b>${esc(c.subject)}</b><small>${t12(c.start)}${c.end ? ' – ' + t12(c.end) : ''}${c.room ? ' · ' + esc(c.room) : ''}</small></div>${delBtn('class-del', c.id, 'Remove class')}</div>`).join('') : '<p class="hint">No classes</p>'}</section>`;
  }).join('');
  return head('Class schedule', 'Your weekly classes also feed the Next class card on Today.') + `
  <form class="card lav" data-form="class"><div class="form-row">
    <div class="field c3"><label for="c-sub">Subject</label><input class="input" id="c-sub" name="subject" required placeholder="Web Development"></div>
    <div class="field c2"><label for="c-day">Day</label><select class="input" id="c-day" name="day">${DAY_ORDER.map(d => `<option value="${d}" ${d === td ? 'selected' : ''}>${DAYS[d]}</option>`).join('')}</select></div>
    <div class="field c2"><label for="c-s">Start</label><input class="input" id="c-s" type="time" name="start" required></div>
    <div class="field c2"><label for="c-e">End</label><input class="input" id="c-e" type="time" name="end" required></div>
    <div class="field c2"><label for="c-r">Room</label><input class="input" id="c-r" name="room"></div>
    <div class="c1"><button class="btn btn-primary btn-block" style="padding-inline:.4rem">Add</button></div></div></form>
  ${D.classes.length ? '' : `<div class="card">${empty('No classes yet', 'Add your first class above.')}</div>`}
  <div class="week">${cols}</div>`;
};

function gradeCalc() {
  let sum = 0, w = 0;
  D.grades.forEach(r => { const s = parseFloat(r.score), x = parseFloat(r.weight); if (!isNaN(s) && !isNaN(x) && x > 0) { sum += s * x; w += x; } });
  return { avg: w ? sum / w : 0, w, sum };
}
function paintGrades() {
  const g = gradeCalc(); if (!$('#g-avg')) return;
  $('#g-avg').textContent = g.avg.toFixed(2) + '%'; $('#g-w').textContent = (+g.w.toFixed(2)) + '%';
  $('#g-warn').textContent = g.w > 100 ? 'Weights add up to more than 100%.' : g.w && g.w < 100 ? `${+(100 - g.w).toFixed(2)}% of the course is still to come.` : '';
  const T = parseFloat(D.target); let msg = 'Enter a target grade to see what you need.';
  if (!isNaN(T)) {
    if (g.w >= 100) msg = g.avg >= T ? 'You’ve reached your target.' : 'All weight is already entered, so your grade is final.';
    else { const need = (T * 100 - g.sum) / (100 - g.w); msg = need <= 0 ? 'You’ve already secured your target.' : need > 100 ? `You’d need ${need.toFixed(1)}% on the rest, which is above 100%.` : `You need about ${need.toFixed(1)}% on the remaining ${+(100 - g.w).toFixed(2)}%.`; }
  }
  $('#g-need').textContent = msg;
}
V.grades = () => head('Grade calculator', 'Weighted average from your quizzes, exams and projects. Scores and weights are in percent.') + `
  <div class="grid-main"><div class="card lav"><span class="kicker">Weighted average</span><p class="stat" id="g-avg">0.00%</p><p class="hint">Total weight entered: <b id="g-w">0%</b></p><p class="err" id="g-warn" style="color:var(--warn)"></p></div>
  <div class="card"><h3>Target grade</h3><input class="input" type="number" step="any" min="0" max="100" placeholder="e.g. 90" aria-label="Target grade in percent" data-in="target" value="${esc(D.target)}"><p class="hint" id="g-need" aria-live="polite"></p></div></div>
  <div class="card">
    <div class="form-row hint" style="font-weight:600"><span class="c5">Component</span><span class="c3">Score %</span><span class="c3">Weight %</span></div>
    ${D.grades.map(r => `<div class="form-row"><div class="c5"><input class="input" data-in="g-name" data-id="${r.id}" value="${esc(r.name)}" placeholder="e.g. Midterm" aria-label="Component name"></div><div class="c3"><input class="input" type="number" step="any" min="0" data-in="g-score" data-id="${r.id}" value="${esc(r.score)}" aria-label="Score"></div><div class="c3"><input class="input" type="number" step="any" min="0" data-in="g-weight" data-id="${r.id}" value="${esc(r.weight)}" aria-label="Weight"></div><div class="c1"><button class="icon-btn" data-act="g-del" data-id="${r.id}" aria-label="Remove component">${ic('trash')}</button></div></div>`).join('')}
    <div style="display:flex;gap:.6rem;flex-wrap:wrap"><button class="btn btn-primary btn-sm" data-act="g-add">${ic('plus')}Add component</button><button class="btn btn-ghost btn-sm" data-act="g-clear">Clear all</button></div></div>`;
AFTER.grades = paintGrades;

V.exams = () => {
  const ex = D.exams.map(e => ({ ...e, d: daysUntil(e.date) })).sort((a, b) => a.date.localeCompare(b.date));
  return head('Exam countdown', 'The nearest exam shows on Today.') + `
  <form class="card lav" data-form="exam"><div class="form-row">
    <div class="field c4"><label for="x-sub">Subject</label><input class="input" id="x-sub" name="subject" required placeholder="Data Structures"></div>
    <div class="field c3"><label for="x-d">Date</label><input class="input" id="x-d" type="date" name="date" required></div>
    <div class="field c3"><label for="x-n">Room or notes</label><input class="input" id="x-n" name="room"></div>
    <div class="c2"><button class="btn btn-primary btn-block">Add exam</button></div></div></form>
  ${ex.length ? `<div class="cards-auto">${ex.map(e => `<div class="card" style="${e.d < 0 ? 'opacity:.55' : ''}"><div style="display:flex;justify-content:space-between;align-items:start"><span class="tag">${e.d < 0 ? 'Past' : e.d === 0 ? 'Today' : e.d + (e.d === 1 ? ' day left' : ' days left')}</span>${delBtn('exam-del', e.id, 'Remove exam')}</div><div><h3>${esc(e.subject)}</h3><p class="muted" style="font-size:.85rem">${longDate(e.date)}${e.room ? ' · ' + esc(e.room) : ''}</p></div></div>`).join('')}</div>` : `<div class="card">${empty('No exams scheduled', 'Add one above.')}</div>`}`;
};

V.budget = () => {
  const m = money(), ws = weekStart().toISOString(), wk = D.expenses.filter(e => e.ts >= ws);
  const by = CATS.map(c => [c, wk.filter(e => e.cat === c).reduce((s, e) => s + e.amount, 0)]);
  const mx = Math.max(1, ...by.map(b => b[1])), list = [...D.expenses].sort((a, b) => b.ts.localeCompare(a.ts));
  return head('Budget & spending', 'Your allowance resets every Monday. Spending is counted per week.') + `
  <div class="grid-3">
    <div class="card lav"><span class="kicker">Money left</span><p class="stat">${peso(Math.max(m.left, 0))}</p>${m.left < 0 ? `<p class="err">Over budget by ${peso(-m.left)}</p>` : ''}</div>
    <div class="card"><span class="kicker" style="color:var(--muted)">Weekly allowance</span><p class="stat">${peso(D.budget)}</p></div>
    <div class="card"><span class="kicker" style="color:var(--muted)">Spent this week</span><p class="stat">${peso(m.spent)}</p></div></div>
  <div class="grid-2">
    <form class="card" data-form="budget"><h3>Weekly allowance</h3><div class="field"><label for="b-a" class="sr-only">Amount</label><input class="input" id="b-a" name="amount" type="number" min="0" step="any" required value="${D.budget || ''}" placeholder="₱0"></div><button class="btn btn-primary">Update allowance</button></form>
    <form class="card" data-form="expense"><h3>Log an expense</h3>
      <div class="form-row"><div class="c12"><input class="input" name="item" required placeholder="What did you spend on?" aria-label="Item"></div>
      <div class="c6"><select class="input" name="cat" aria-label="Category">${CATS.map(c => `<option>${c}</option>`).join('')}</select></div>
      <div class="c6"><input class="input" name="amount" type="number" min="0.01" step="any" required placeholder="₱ Amount" aria-label="Amount"></div></div>
      <button class="btn btn-primary">Add expense</button></form></div>
  <div class="card"><h3>This week by category</h3><div class="cats">${by.map(([c, v]) => `<div class="cat-row"><span>${c}</span><div class="bar"><i style="width:${v / mx * 100}%"></i></div><b>${peso(v)}</b></div>`).join('')}</div></div>
  <div class="list card">${list.length ? list.slice(0, 40).map(e => `<div class="row"><div class="row-main"><b>${esc(e.item)}</b><small>${esc(e.cat)} · ${shortDate(ymd(new Date(e.ts)))}</small></div><b style="color:var(--brand)">−${peso(e.amount)}</b>${delBtn('exp-del', e.id, 'Remove expense')}</div>`).join('') : empty('No expenses yet', 'Log your first one above.')}</div>`;
};

V.savings = () => {
  const s = D.savings, p = s.target > 0 ? clamp(Math.round(s.saved / s.target * 100), 0, 100) : 0;
  return head('Savings goal', 'Pick something to save for and add to it as you go.', s.title ? `<button class="btn btn-danger btn-sm" data-act="sv-reset">Remove goal</button>` : '') + `
  <div class="card lav"><div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:.5rem;align-items:baseline"><h2 style="font-size:1.3rem">${s.title ? esc(s.title) : 'No goal set'}</h2><b style="color:var(--brand)">${peso(s.saved)} of ${peso(s.target)}</b></div>
    <div class="bar" style="height:14px"><i style="width:${p}%"></i></div><p style="font-size:.9rem"><b>${p}%</b> of the way there${p >= 100 ? ' · Goal reached 🎉' : s.target ? ` · ${peso(s.target - s.saved)} to go` : ''}</p></div>
  <div class="grid-2">
    <form class="card" data-form="sv-goal"><h3>${s.title ? 'Change goal' : 'Set a goal'}</h3><div class="field"><label for="sg-n">Goal name</label><input class="input" id="sg-n" name="title" required placeholder="New keyboard" value="${esc(s.title)}"></div><div class="field"><label for="sg-t">Target amount (₱)</label><input class="input" id="sg-t" name="target" type="number" min="1" step="any" required value="${s.target || ''}"></div><button class="btn btn-primary">Save goal</button></form>
    <form class="card" data-form="sv-add"><h3>Add or withdraw</h3><div class="field"><label for="sa">Amount (₱)</label><input class="input" id="sa" name="amount" type="number" min="0.01" step="any" required></div>
      <div style="display:flex;gap:.5rem"><button class="btn btn-primary" data-sign="1" ${s.title ? '' : 'disabled'}>Add to savings</button><button class="btn btn-ghost" data-sign="-1" ${s.saved > 0 ? '' : 'disabled'}>Withdraw</button></div>${s.title ? '' : '<p class="hint">Set a goal first.</p>'}</form></div>
  ${s.log.length ? `<div class="list card">${s.log.slice(0, 6).map(l => `<div class="row"><div class="row-main"><b>${l.amt > 0 ? 'Added' : 'Withdrew'} ${peso(Math.abs(l.amt))}</b><small>${shortDate(ymd(new Date(l.ts)))}</small></div></div>`).join('')}</div>` : ''}`;
};

/* ---------- Timer ---------- */
const MODES = { focus: ['Focus', 25], short: ['Short break', 5], long: ['Long break', 15] };
const T = { mode: 'focus', mins: 25, left: 1500, end: 0, run: false, iv: null, subject: '' };
const fmt = s => `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
function paintTimer() {
  $$('[data-clock]').forEach(e => e.textContent = fmt(T.left));
  $$('[data-tt]').forEach(b => b.textContent = T.run ? 'Pause' : T.left < T.mins * 60 ? 'Resume' : T.mode === 'focus' ? 'Start focus' : 'Start break');
  const r = $('#ring-fg'); if (r) r.style.strokeDashoffset = 339.3 * (1 - T.left / (T.mins * 60));
  if (!$('#app').hidden || T.run) document.title = T.run ? `${fmt(T.left)} · ${MODES[T.mode][0]}` : document.title.replace(/^\d\d:\d\d · /, '');
}
function beep() { try { const a = new (window.AudioContext || window.webkitAudioContext)(), o = a.createOscillator(), g = a.createGain(); o.connect(g); g.connect(a.destination); o.frequency.value = 660; g.gain.setValueAtTime(.15, a.currentTime); g.gain.exponentialRampToValueAtTime(.001, a.currentTime + .9); o.start(); o.stop(a.currentTime + .9); } catch { } }
function tick() {
  T.left = Math.max(0, Math.round((T.end - Date.now()) / 1000));
  if (T.left <= 0) {
    clearInterval(T.iv); T.run = false; beep();
    if (T.mode === 'focus' && D) { D.sessions.unshift({ id: uid(), subject: T.subject.trim() || 'Focus block', minutes: T.mins, ts: new Date().toISOString() }); save(); toast('Focus block complete. Nice work.'); }
    else toast('Break over. Ready when you are.');
    T.left = T.mins * 60; if (cur === 'timer' || cur === 'home') return render();
  }
  paintTimer();
}
function tToggle() {
  if (T.run) { clearInterval(T.iv); T.run = false; }
  else { T.end = Date.now() + T.left * 1000; T.run = true; T.iv = setInterval(tick, 250); }
  paintTimer();
}
function tReset(mode) {
  clearInterval(T.iv); T.run = false; if (mode) { T.mode = mode; T.mins = MODES[mode][1]; } T.left = T.mins * 60; paintTimer();
}
V.timer = () => {
  const now = today0().toISOString(), td = D.sessions.filter(s => s.ts >= now), mins = td.reduce((a, s) => a + s.minutes, 0);
  return head('Study timer', 'Focus in timed blocks. Finished focus blocks are logged automatically.') + `
  <div class="card lav timer-card">
    <div class="seg" role="group" aria-label="Timer mode">${Object.entries(MODES).map(([k, [l, m]]) => `<button data-act="t-mode" data-id="${k}" aria-pressed="${T.mode === k}">${m}m ${l}</button>`).join('')}</div>
    <input class="input" style="max-width:280px;text-align:center" placeholder="What are you studying? (optional)" aria-label="Study subject" data-in="t-subject" value="${esc(T.subject)}">
    <div style="position:relative;width:min(280px,100%);display:grid;place-items:center"><svg class="ring" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="54" fill="none" stroke="var(--card)" stroke-width="7"/><circle id="ring-fg" cx="60" cy="60" r="54" fill="none" stroke="var(--brand)" stroke-width="7" stroke-linecap="round" stroke-dasharray="339.3" style="stroke-dashoffset:0;transform:rotate(-90deg);transform-origin:center;transition:stroke-dashoffset .3s linear"/></svg>
      <p class="clock" data-clock style="position:absolute;font-size:clamp(2.6rem,8vw,3.6rem)" role="timer">25:00</p></div>
    <div style="display:flex;gap:.6rem"><button class="btn btn-primary" style="min-width:150px" data-act="t-toggle" data-tt>Start focus</button><button class="btn btn-ghost" data-act="t-reset">Reset</button></div></div>
  <div class="grid-2"><div class="card lav"><span class="kicker">Focus sessions today</span><p class="stat">${td.length}</p></div><div class="card"><span class="kicker" style="color:var(--muted)">Focus minutes today</span><p class="stat">${mins}</p></div></div>
  <div class="list card">${D.sessions.length ? D.sessions.slice(0, 8).map(s => `<div class="row"><div class="row-main"><b>${esc(s.subject)}</b><small>${new Date(s.ts).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</small></div><span class="due">${s.minutes} min</span></div>`).join('') : empty('No sessions yet', 'Finish a focus block and it shows up here.')}</div>`;
};

/* ---------- Notes ---------- */
const noteList = () => {
  const q = S.noteQ.toLowerCase(), l = [...D.notes].sort((a, b) => b.ts.localeCompare(a.ts)).filter(n => !q || (n.title + ' ' + n.body).toLowerCase().includes(q));
  return l.length ? l.map(n => `<button class="note-item" data-act="note-open" data-id="${n.id}" aria-current="${n.id === S.note}"><b>${esc(n.title || 'Untitled')}</b><small>${esc((n.body || 'No content').slice(0, 60))}</small></button>`).join('') : empty(D.notes.length ? 'No matches' : 'No notes yet');
};
V.notes = () => {
  if (!D.notes.find(n => n.id === S.note)) S.note = D.notes[0] ? D.notes[0].id : null;
  const n = D.notes.find(x => x.id === S.note);
  return head('Quick notes', 'Jot things down. Notes save as you type.', `<button class="btn btn-primary btn-sm" data-act="note-new">${ic('plus')}New note</button>`) + `
  <div class="notes"><div class="card list"><div style="padding:.8rem"><input class="input" placeholder="Search notes" aria-label="Search notes" data-in="note-q" value="${esc(S.noteQ)}"></div><div id="note-list">${noteList()}</div></div>
  <div class="card">${n ? `<input class="input" style="font-weight:600" placeholder="Title" aria-label="Note title" data-in="note-title" value="${esc(n.title)}"><textarea class="input" style="min-height:300px" placeholder="Start typing…" aria-label="Note body" data-in="note-body">${esc(n.body)}</textarea><div style="display:flex;justify-content:space-between;align-items:center"><span class="hint" id="note-meta">Saved</span><button class="btn btn-danger btn-sm" data-act="note-del">Delete note</button></div>` : empty('No note selected', 'Create one with “New note”.')}</div></div>`;
};

/* ---------- Calculator (own parser, no eval) ---------- */
const C = { expr: '', ans: '0', deg: true, shown: '', done: false };
function calcEval(src) {
  let s = src.replace(/\s+/g, '').replace(/π/g, 'pi').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/√/g, 'sqrt').replace(/Ans/g, 'ans');
  s += ')'.repeat(Math.max(0, (s.match(/\(/g) || []).length - (s.match(/\)/g) || []).length));
  let i = 0;
  const fail = () => { throw new Error('bad'); };
  const rad = x => C.deg ? x * Math.PI / 180 : x;
  const FN = { sin: x => Math.sin(rad(x)), cos: x => Math.cos(rad(x)), tan: x => Math.tan(rad(x)), log: Math.log10, ln: Math.log, sqrt: Math.sqrt };
  const expr = () => { let v = term(); while (s[i] === '+' || s[i] === '-') { const o = s[i++], r = term(); v = o === '+' ? v + r : v - r; } return v; };
  const term = () => {
    let v = pow();
    for (;;) {
      if (s[i] === '*' || s[i] === '/') { const o = s[i++], r = pow(); v = o === '*' ? v * r : v / r; }
      else if (s[i] === '(' || /[a-z]/.test(s[i] || '')) v *= pow(); // implicit multiply: 2π, 3(4)
      else return v;
    }
  };
  const pow = () => { const b = unary(); if (s[i] === '^') { i++; return Math.pow(b, pow()); } return b; };
  const unary = () => { if (s[i] === '-') { i++; return -unary(); } if (s[i] === '+') { i++; return unary(); } return post(); };
  const post = () => { let v = prim(); while (s[i] === '%') { i++; v /= 100; } return v; };
  const prim = () => {
    if (s[i] === '(') { i++; const v = expr(); if (s[i] !== ')') fail(); i++; return v; }
    const num = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
    if (num) { i += num[0].length; return parseFloat(num[0]); }
    const nm = /^[a-z]+/.exec(s.slice(i)); if (!nm) fail();
    const n = nm[0]; i += n.length;
    if (n === 'pi') return Math.PI; if (n === 'e') return Math.E; if (n === 'ans') return parseFloat(C.ans) || 0;
    if (!FN[n] || s[i] !== '(') fail();
    i++; const v = expr(); if (s[i] !== ')') fail(); i++; return FN[n](v);
  };
  const v = expr(); if (i < s.length) fail(); return v;
}
const KEYS = [['sin', 'fn'], ['cos', 'fn'], ['tan', 'fn'], ['DEG', 'fn'], ['π', 'fn'], ['log', 'fn'], ['ln', 'fn'], ['√', 'fn'], ['x²', 'fn'], ['^', 'fn'], ['(', 'fn'], [')', 'fn'], ['%', 'fn'], ['DEL', 'fn'], ['C', 'fn'],
  ['7'], ['8'], ['9'], ['÷', 'op'], ['×', 'op'], ['4'], ['5'], ['6'], ['−', 'op'], ['+', 'op'], ['1'], ['2'], ['3'], ['.'], ['=', 'eq'], ['0', 'wide'], ['Ans', 'fn'], ['e', 'fn'], ['1/x', 'fn']];
function calcKey(k) {
  if (k === 'C') { C.expr = ''; C.shown = ''; C.done = false; return paintCalc(); }
  if (k === 'DEG') { C.deg = !C.deg; return paintCalc(); }
  if (k === 'DEL') { C.expr = C.expr.replace(/(sin\(|cos\(|tan\(|log\(|ln\(|√\(|Ans)$|.$/, ''); C.done = false; return paintCalc(); }
  if (k === '=') {
    if (!C.expr) return;
    try {
      const r = calcEval(C.expr); if (!isFinite(r)) throw 0;
      const out = String(parseFloat(r.toPrecision(12)));
      C.shown = C.expr + ' ='; C.ans = out; C.expr = out; C.done = true;
    } catch { C.shown = C.expr; C.expr = ''; C.done = false; C.err = true; }
    return paintCalc();
  }
  const map = { sin: 'sin(', cos: 'cos(', tan: 'tan(', log: 'log(', ln: 'ln(', '√': '√(', 'x²': '^2', '1/x': '1÷(' };
  const add = map[k] || k;
  if (C.done && /^[\d.πeA(sctl√]/.test(add)) C.expr = '';
  C.done = false; C.err = false; C.expr += add; paintCalc();
}
function paintCalc() {
  const o = $('#calc-out'); if (!o) return;
  $('#calc-expr').textContent = C.shown; o.textContent = C.err ? 'Error' : (C.expr || '0');
  $('[data-k="DEG"]').textContent = C.deg ? 'DEG' : 'RAD';
}
V.calculator = () => head('Calculator', 'Scientific calculator. Works with your keyboard too.') + `
  <div class="calc"><div class="screen"><small id="calc-expr"></small><output id="calc-out" aria-live="polite">0</output></div>
  <div class="keys">${KEYS.map(([k, c]) => `<button class="key ${c || ''} ${c === 'wide' ? 'wide' : ''}" data-act="calc" data-k="${k}">${k}</button>`).join('')}</div></div>`;
AFTER.calculator = paintCalc;
document.addEventListener('keydown', e => {
  if (cur !== 'calculator' || $('#app').hidden || e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
  const m = { '/': '÷', '*': '×', '-': '−', Enter: '=', '=': '=', Backspace: 'DEL', Escape: 'C', Delete: 'C' }, k = m[e.key] || e.key;
  if (/^[\d.+^()%]$/.test(k) || ['÷', '×', '−', '=', 'DEL', 'C'].includes(k)) { e.preventDefault(); calcKey(k); }
});

/* ---------- Converter ---------- */
const UNITS = {
  length: ['Length', { Millimeters: .001, Centimeters: .01, Meters: 1, Kilometers: 1000, Inches: .0254, Feet: .3048, Yards: .9144, Miles: 1609.344 }, ['Centimeters', 'Inches']],
  weight: ['Weight', { Milligrams: 1e-6, Grams: .001, Kilograms: 1, Ounces: .028349523125, Pounds: .45359237 }, ['Kilograms', 'Pounds']],
  temp: ['Temperature', { Celsius: 1, Fahrenheit: 1, Kelvin: 1 }, ['Celsius', 'Fahrenheit']],
  number: ['Number system', { Decimal: 10, Binary: 2, Octal: 8, Hexadecimal: 16 }, ['Decimal', 'Binary']]
};
const CV = { cat: 'length', from: 'Centimeters', to: 'Inches', val: '' };
const fmtNum = n => String(parseFloat(n.toPrecision(10)));
function convert() {
  const u = UNITS[CV.cat][1], v = CV.val.trim(); if (v === '') return '—';
  if (CV.cat === 'number') {
    const bf = u[CV.from], ok = { 2: /^[01]+$/, 8: /^[0-7]+$/, 10: /^\d+$/, 16: /^[0-9a-f]+$/i }[bf];
    if (!ok.test(v)) return `Not a valid ${CV.from.toLowerCase()} number`;
    const n = parseInt(v, bf); return Number.isSafeInteger(n) ? n.toString(u[CV.to]).toUpperCase() : 'Number too large';
  }
  const n = parseFloat(v); if (isNaN(n)) return 'Enter a number';
  if (CV.cat === 'temp') {
    const c = CV.from === 'Celsius' ? n : CV.from === 'Fahrenheit' ? (n - 32) * 5 / 9 : n - 273.15;
    return fmtNum(CV.to === 'Celsius' ? c : CV.to === 'Fahrenheit' ? c * 9 / 5 + 32 : c + 273.15);
  }
  return fmtNum(n * u[CV.from] / u[CV.to]);
}
V.converter = () => {
  const opts = sel => Object.keys(UNITS[CV.cat][1]).map(k => `<option ${k === sel ? 'selected' : ''}>${k}</option>`).join('');
  return head('Converter', 'Length, weight, temperature and number systems.') + `
  <div class="card" style="max-width:640px;margin-inline:auto"><div class="field"><label for="cv-cat">Type</label><select class="input" id="cv-cat" data-in="cv-cat">${Object.entries(UNITS).map(([k, v]) => `<option value="${k}" ${k === CV.cat ? 'selected' : ''}>${v[0]}</option>`).join('')}</select></div>
  <div class="field"><label for="cv-val">Value</label><input class="input" id="cv-val" data-in="cv-val" value="${esc(CV.val)}" ${CV.cat === 'number' ? '' : 'type="number" step="any"'} autocomplete="off"></div>
  <div class="form-row"><div class="field c5"><label for="cv-from">From</label><select class="input" id="cv-from" data-in="cv-from">${opts(CV.from)}</select></div>
  <div class="c2" style="text-align:center"><button class="icon-btn" data-act="cv-swap" aria-label="Swap units" style="margin-inline:auto">${ic('swap')}</button></div>
  <div class="field c5"><label for="cv-to">To</label><select class="input" id="cv-to" data-in="cv-to">${opts(CV.to)}</select></div></div>
  <div class="result"><span class="kicker">Result</span><p class="stat" id="cv-out" style="word-break:break-all;font-size:1.6rem" aria-live="polite">${esc(convert())}</p></div></div>`;
};

/* ---------- BMI ---------- */
const B = { w: '', h: '' };
function paintBmi() {
  const w = parseFloat(B.w), h = parseFloat(B.h) / 100, o = $('#bmi-out'); if (!o) return;
  if (!(w > 0 && h > 0)) { o.textContent = '—'; $('#bmi-cat').textContent = 'Enter weight and height'; $('#bmi-pin').style.display = 'none'; return; }
  const b = w / (h * h), cat = b < 18.5 ? 'Underweight' : b < 25 ? 'Healthy weight' : b < 30 ? 'Overweight' : 'Obesity range';
  o.textContent = b.toFixed(1); $('#bmi-cat').textContent = cat;
  const p = $('#bmi-pin'); p.style.display = ''; p.style.left = clamp((b - 15) / 25 * 100, 0, 100) + '%';
}
V.bmi = () => head('BMI calculator', 'A quick reference for adults (20 and older). BMI doesn’t measure body composition or health on its own.') + `
  <div class="card" style="max-width:520px;margin-inline:auto"><div class="grid-2"><div class="field"><label for="bw">Weight (kg)</label><input class="input" id="bw" type="number" min="1" step="0.1" data-in="bmi-w" value="${esc(B.w)}"></div><div class="field"><label for="bh">Height (cm)</label><input class="input" id="bh" type="number" min="1" step="0.1" data-in="bmi-h" value="${esc(B.h)}"></div></div>
  <div class="result"><span class="kicker">Your BMI</span><p class="stat" id="bmi-out">—</p><p class="muted" id="bmi-cat" style="font-size:.9rem">Enter weight and height</p>
  <div class="bmi-wrap"><div class="bmi-scale" style="grid-template-columns:3.5fr 6.5fr 5fr 10fr"><i></i><i></i><i></i><i></i></div><span class="bmi-pin" id="bmi-pin" style="display:none"></span></div></div></div>`;
AFTER.bmi = paintBmi;

/* ---------- Word counter ---------- */
let WC = '';
function paintWords() {
  if (!$('#wc-w')) return;
  const t = WC.trim(), w = t ? t.split(/\s+/).length : 0;
  $('#wc-w').textContent = w; $('#wc-c').textContent = WC.length;
  $('#wc-s').textContent = t ? (t.match(/[^.!?]+[.!?]*/g) || []).filter(x => x.trim()).length : 0;
  $('#wc-r').textContent = w ? Math.max(1, Math.round(w / 200)) + ' min' : '0 min';
  $('#wc-x').textContent = `${WC.replace(/\s/g, '').length} characters without spaces · ${t ? t.split(/\n\s*\n/).filter(x => x.trim()).length : 0} paragraphs`;
}
V.words = () => head('Word counter', 'Words, characters, sentences and reading time.') + `
  <div class="card"><textarea class="input" style="min-height:220px" data-in="wc" placeholder="Type or paste your essay or notes here…" aria-label="Text to count">${esc(WC)}</textarea>
  <div class="stats-4"><div><small>Words</small><b id="wc-w">0</b></div><div><small>Characters</small><b id="wc-c">0</b></div><div><small>Sentences</small><b id="wc-s">0</b></div><div><small>Reading time</small><b id="wc-r">0 min</b></div></div>
  <p class="hint" id="wc-x"></p><div><button class="btn btn-ghost btn-sm" data-act="wc-clear">Clear text</button></div></div>`;
AFTER.words = paintWords;

/* ---------- Random picker ---------- */
const P = { text: '', res: '—' };
V.picker = () => head('Random picker', 'One option per line. Great for groups, turns and tough decisions.') + `
  <div class="card" style="max-width:560px"><textarea class="input" style="min-height:140px" data-in="pk" placeholder="Ana&#10;Ben&#10;Carla" aria-label="Options">${esc(P.text)}</textarea>
  <div style="display:flex;gap:.6rem"><button class="btn btn-primary" data-act="pick">Pick one</button><button class="btn btn-ghost" data-act="pick-clear">Clear</button></div>
  <div class="result"><span class="kicker">Selected</span><p class="stat" id="pk-out" style="font-size:1.6rem;word-break:break-word" aria-live="polite">${esc(P.res)}</p></div></div>`;

/* ---------- Account ---------- */
V.account = () => head(`${esc(user.name)}<span class="acc-gear">${ic('settings')}</span>`, 'Your profile and your data. Everything lives in this browser.') + `
  <div class="card" style="max-width:560px"><h2>Appearance</h2><p class="muted" style="font-size:.85rem">Choose how this app looks. Your preference is saved.</p>
    <div class="theme-card"><div class="theme-row"><span class="theme-label">${!document.body.classList.contains('dark')?'Light':'Dark'}</span><button class="segment theme-switch" data-act="theme" data-t="${document.body.classList.contains('dark')?'light':'dark'}" aria-pressed="${!document.body.classList.contains('dark')}">${document.body.classList.contains('dark')?'🌙':'☀️'}</button></div><p class="muted" style="font-size:.8rem;margin-top:.4rem">Your preference is saved automatically.</p></div></div>
  <form class="card" data-form="profile" style="max-width:560px"><h2>Profile</h2><div class="field"><label for="a-n">Nickname</label><input class="input" id="a-n" name="name" required value="${esc(user.name)}"></div><div class="field"><label for="a-e">Email (optional)</label><input class="input" id="a-e" name="email" type="email" value="${esc(user.email || '')}"></div><p class="hint" style="font-size:.8rem;margin-top:.35rem">This account is local to this device. It keeps your workspaces separate on a shared computer — it isn’t a security boundary, and it can’t be reset remotely. Export a backup so you can restore your data.</p><div><button class="btn btn-primary">Save changes</button></div></form>
  <div class="card lav" style="max-width:560px"><h2>Backup</h2><p class="muted" style="font-size:.9rem">Download your data as a file, or restore from one. This is the only way to move your workspace to another device.</p>
    <div style="display:flex;gap:.6rem;flex-wrap:wrap"><button class="btn btn-primary btn-sm" data-act="export">Export backup</button><label class="btn btn-ghost btn-sm" style="cursor:pointer">Import backup<input type="file" accept="application/json,.json" data-in="import" hidden></label></div></div>
  <div class="card" style="max-width:560px"><h2>Danger zone</h2><div style="display:flex;gap:.6rem;flex-wrap:wrap"><button class="btn btn-danger btn-sm" data-act="clear-data">Clear all data</button><button class="btn btn-danger btn-sm" data-act="del-account">Delete account</button><button class="btn btn-ghost btn-sm" data-act="logout">Log out</button></div></div>`;

V.notfound = () => head('Page not found', `The page “#/${cur}” doesn’t exist.`) + `
  <div class="card" style="max-width:560px;margin-inline:auto">
    <h2>Page not found</h2>
    <p class="muted">We couldn’t find that tool. Pick one from the menu, or go home.</p>
    <div style="display:flex;gap:.6rem;flex-wrap:wrap;margin-top:1rem">
      <a class="btn btn-primary" href="#/home">Go home</a>
    </div>
  </div>`;

/* ================= Event handlers ================= */
const gv = (f, n) => f.elements.namedItem(n).value;
const FORMS = {
  qtask: f => { const t = gv(f, 'title').trim(); if (!t) return; D.tasks.unshift({ id: uid(), title: t, subject: '', due: gv(f, 'due'), pri: 'med', done: false }); save(); rerender(); toast('Task added.'); },
  task: f => { const t = gv(f, 'title').trim(); if (!t) return; D.tasks.unshift({ id: uid(), title: t, subject: gv(f, 'subject').trim(), due: gv(f, 'due'), pri: gv(f, 'pri'), done: false }); save(); S.filter = S.filter === 'done' ? 'open' : S.filter; rerender(); toast('Task added.'); },
  class: f => { const s = gv(f, 'start'), en = gv(f, 'end'); if (en <= s) return toast('End time must be after the start time.', 'error'); D.classes.push({ id: uid(), subject: gv(f, 'subject').trim(), day: +gv(f, 'day'), start: s, end: en, room: gv(f, 'room').trim() }); save(); rerender(); toast('Class added.'); },
  exam: f => { D.exams.push({ id: uid(), subject: gv(f, 'subject').trim(), date: gv(f, 'date'), room: gv(f, 'room').trim() }); save(); rerender(); toast('Exam added.'); },
  qexp: f => addExpense(gv(f, 'item'), 'Other', gv(f, 'amount')),
  expense: f => addExpense(gv(f, 'item'), gv(f, 'cat'), gv(f, 'amount')),
  qbudget: f => setBudget(gv(f, 'amount')),
  budget: f => setBudget(gv(f, 'amount')),
  'sv-goal': f => { const t = parseFloat(gv(f, 'target')); if (!(t > 0)) return; Object.assign(D.savings, { title: gv(f, 'title').trim(), target: t }); save(); rerender(); toast('Goal saved.'); },
  'sv-add': (f, e) => { const a = parseFloat(gv(f, 'amount')), sign = +(e.submitter && e.submitter.dataset.sign || 1); if (!(a > 0)) return; if (sign < 0 && a > D.savings.saved) return toast('You can’t withdraw more than you’ve saved.', 'error'); D.savings.saved += sign * a; D.savings.log.unshift({ amt: sign * a, ts: new Date().toISOString() }); save(); rerender(); },
  profile: f => { const n = gv(f, 'name').trim(); if (n.length < 2) return; user.name = n; user.email = gv(f, 'email').trim() || null; save(); rerender(); toast('Profile updated.'); }
};
function addExpense(item, cat, amt) { const a = parseFloat(amt); if (!item.trim() || !(a > 0)) return; D.expenses.unshift({ id: uid(), item: item.trim(), cat, amount: a, ts: new Date().toISOString() }); save(); rerender(); toast('Expense added.'); }
function setBudget(v) { const a = parseFloat(v); if (isNaN(a) || a < 0) return; D.budget = a; save(); rerender(); toast('Weekly allowance updated.'); }
const byId = (arr, id) => arr.find(x => x.id === id);
const ACTS = {
  'task-toggle': b => { const t = byId(D.tasks, b.dataset.id); if (t) { t.done = b.checked; save(); rerender(); } },
  'task-del': b => { D.tasks = D.tasks.filter(t => t.id !== b.dataset.id); save(); rerender(); },
  'task-clear': () => { D.tasks = D.tasks.filter(t => !t.done); save(); rerender(); },
  filter: b => { S.filter = b.dataset.id; rerender(); },
  'class-del': b => { D.classes = D.classes.filter(c => c.id !== b.dataset.id); save(); rerender(); },
  'exam-del': b => { D.exams = D.exams.filter(c => c.id !== b.dataset.id); save(); rerender(); },
  'exp-del': b => { D.expenses = D.expenses.filter(c => c.id !== b.dataset.id); save(); rerender(); },
  'g-add': () => { D.grades.push({ id: uid(), name: '', score: '', weight: '' }); save(); rerender(); },
  'g-del': b => { D.grades = D.grades.filter(r => r.id !== b.dataset.id); if (!D.grades.length) D.grades.push({ id: uid(), name: '', score: '', weight: '' }); save(); rerender(); },
  'g-clear': () => { D.grades = [{ id: uid(), name: '', score: '', weight: '' }]; D.target = ''; save(); rerender(); },
  'sv-reset': () => { if (confirm('Remove this savings goal and its history?')) { D.savings = defaults().savings; save(); rerender(); } },
  'start-timer': () => {},
  't-toggle': () => tToggle(),
  't-reset': () => tReset(),
  't-mode': b => { tReset(b.dataset.id); rerender(); },
  'note-new': () => { const n = { id: uid(), title: '', body: '', ts: new Date().toISOString() }; D.notes.unshift(n); S.note = n.id; S.noteQ = ''; save(); rerender(); const t = $('[data-in="note-title"]'); if (t) t.focus(); },
  'note-open': b => { S.note = b.dataset.id; rerender(); },
  'note-del': () => { if (confirm('Delete this note?')) { D.notes = D.notes.filter(n => n.id !== S.note); S.note = null; save(); rerender(); } },
  calc: b => calcKey(b.dataset.k),
  'cv-swap': () => { [CV.from, CV.to] = [CV.to, CV.from]; rerender(); },
  pick: () => { const items = P.text.split('\n').map(x => x.trim()).filter(Boolean); P.res = items.length ? items[Math.floor(Math.random() * items.length)] : 'Add at least one option'; $('#pk-out').textContent = P.res; },
  'pick-clear': () => { P.text = ''; P.res = '—'; rerender(); },
  'wc-clear': () => { WC = ''; rerender(); },
  export: () => {
    const blob = new Blob([JSON.stringify({ app: 'student-essentials', version: 1, exportedAt: new Date().toISOString(), data: D }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `student-essentials-backup-${ymd(new Date())}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
  'clear-data': () => { if (confirm('Clear all tasks, classes, budget, notes and study logs? This can’t be undone.')) { D = root.data[user.id] = defaults(); save(); tReset(); toast('Workspace cleared.'); } },
  'del-account': () => { if (confirm('Delete your account and all its data from this device?')) { root.users = root.users.filter(u => u.id !== user.id); delete root.data[user.id]; logout(); } },
  theme: b => {
    const t = b.dataset.t;
    if (t === 'dark') { document.body.classList.add('dark'); localStorage.setItem('se-theme', 'dark'); } else { document.body.classList.remove('dark'); localStorage.setItem('se-theme', 'light'); }
    rerender();
  },
  logout
};
const INS = {
  target: el => { D.target = el.value; save(); paintGrades(); },
  'g-name': el => { byId(D.grades, el.dataset.id).name = el.value; save(); },
  'g-score': el => { byId(D.grades, el.dataset.id).score = el.value; save(); paintGrades(); },
  'g-weight': el => { byId(D.grades, el.dataset.id).weight = el.value; save(); paintGrades(); },
  't-subject': el => { T.subject = el.value; },
  'note-q': el => { S.noteQ = el.value; $('#note-list').innerHTML = noteList(); },
  'note-title': el => noteEdit('title', el.value),
  'note-body': el => noteEdit('body', el.value),
  'cv-cat': el => { CV.cat = el.value; [CV.from, CV.to] = UNITS[CV.cat][2]; CV.val = ''; rerender(); },
  'cv-val': el => { CV.val = el.value; $('#cv-out').textContent = convert(); },
  'cv-from': el => { CV.from = el.value; $('#cv-out').textContent = convert(); },
  'cv-to': el => { CV.to = el.value; $('#cv-out').textContent = convert(); },
  'bmi-w': el => { B.w = el.value; paintBmi(); },
  'bmi-h': el => { B.h = el.value; paintBmi(); },
  wc: el => { WC = el.value; paintWords(); },
  pk: el => { P.text = el.value; },
  import: (el, e) => {
    if (e.type !== 'change' || !el.files[0]) return;
    const r = new FileReader();
    r.onload = () => { try { const j = JSON.parse(r.result); if (!j.data || typeof j.data !== 'object') throw 0; D = root.data[user.id] = Object.assign(defaults(), j.data); save(); rerender(); toast('Backup imported.'); } catch { toast('That file isn’t a valid backup.', 'error'); } };
    r.readAsText(el.files[0]);
  }
};
function noteEdit(k, v) {
  const n = byId(D.notes, S.note); if (!n) return; n[k] = v; n.ts = new Date().toISOString(); save();
  $('#note-list').innerHTML = noteList(); $('#note-meta').textContent = 'Saved';
}
view.addEventListener('submit', e => { const f = e.target.closest('[data-form]'); if (!f) return; e.preventDefault(); (FORMS[f.dataset.form] || (() => { }))(f, e); });
view.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && ACTS[b.dataset.act]) { if (b.tagName !== 'INPUT') e.preventDefault(); ACTS[b.dataset.act](b, e); } });
['input', 'change'].forEach(t => view.addEventListener(t, e => { const el = e.target.closest('[data-in]'); if (el && INS[el.dataset.in]) INS[el.dataset.in](el, e); }));

/* ================= Init ================= */
route();
})();
