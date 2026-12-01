'use strict';

/* ---------- tiny DOM helpers ---------- */
const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

function h(tag, attrs = {}, ...kids){
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)){
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v);
  }
  for (const kid of kids) if (kid != null) el.append(kid);
  return el;
}

const uid = () => (crypto.randomUUID
  ? crypto.randomUUID()
  : Date.now().toString(36) + Math.random().toString(36).slice(2));

const iso = (offset = 0) => {
  const d = new Date(); d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
};

/* CSS breakpoint ke saath sync rakhen: ≤640px par board stack hota hai */
const STACKED_MQ = matchMedia('(max-width: 640px)');

/* ---------- state ---------- */
const KEY = 'kanban-board-v1';
let state = load();

function load(){
  try{
    const raw = localStorage.getItem(KEY);
    if (raw){
      const s = JSON.parse(raw);
      if (Array.isArray(s.columns) && typeof s.cards === 'object') return s;
    }
  }catch(e){ /* corrupted storage → fall through to seed */ }
  return seed();
}
function save(){ localStorage.setItem(KEY, JSON.stringify(state)); }

function seed(){
  const columns = ['Backlog', 'In Progress', 'Review', 'Done']
    .map(t => ({ id: uid(), title: t, cardIds: [] }));
  const cards = {};
  const mk = (ci, title, desc, priority, due = null, tags = []) => {
    const id = uid();
    cards[id] = { id, title, desc, priority, due, tags, createdAt: Date.now() };
    columns[ci].cardIds.push(id);
  };
  mk(0, 'Design landing page hero', 'Explore three visual directions and vote as a team.', 'high', iso(3), ['design']);
  mk(0, 'Draft Q3 roadmap', 'Collect input from support and sales before drafting.', 'low', null, ['planning']);
  mk(0, 'Accessibility audit', 'Walk through keyboard nav and screen reader flows.', 'medium', null, ['design', 'a11y']);
  mk(1, 'Build Kanban board UI', 'Columns, cards, drag & drop, and persistence.', 'high', iso(1), ['frontend']);
  mk(1, 'Set up CI pipeline', 'Lint, test and build on every push.', 'medium', null, ['devops']);
  mk(2, 'API error handling', 'Standardise error responses and client-side toasts.', 'high', iso(-1), ['backend']);
  mk(2, 'User research notes', 'Summarise the five interviews from last week.', 'low', iso(2), ['research']);
  mk(3, 'Project kickoff', 'Goals, scope and timeline agreed with stakeholders.', 'low', null, ['meeting']);
  mk(3, 'Repository setup', 'Monorepo with linting and pre-commit hooks.', 'none', null, ['devops']);
  return { columns, cards };
}

/* ---------- footer stats ---------- */
function updateFooter(){
  const total   = state.columns.reduce((n, c) => n + c.cardIds.length, 0);
  const lastCol = state.columns[state.columns.length - 1];
  const done    = lastCol ? lastCol.cardIds.length : 0;
  const today   = iso(0);
  const overdue = Object.values(state.cards).filter(c => c.due && c.due < today).length;

  $('#statCards').textContent   = total;
  $('#statDone').textContent    = done;
  $('#statOverdue').textContent = overdue;
  $('#statOverdueWrap').classList.toggle('alert', overdue > 0);
}

/* ---------- rendering ---------- */
const board = $('#board');
let query = '';
let suppressClick = false;

function render(){
  closeMenu();
  board.innerHTML = '';
  state.columns.forEach(col => board.append(columnEl(col)));
  board.append(h('button', { class: 'column-add', text: '+ Add column', onclick: addColumn }));
  applyFilter();
  updateFooter();
}

function columnEl(col){
  const title = h('h3', { class: 'col-title', text: col.title, title: 'Click to rename' });
  title.addEventListener('click', () => startTitleEdit(col, title));

  const menuBtn = h('button', { class: 'icon-btn', text: '⋯', 'aria-label': 'Column menu' });
  menuBtn.addEventListener('click', e => { e.stopPropagation(); columnMenu(e.currentTarget, col); });

  const head = h('header', { class: 'col-head' },
    title,
    h('span', { class: 'count', text: String(col.cardIds.length) }),
    menuBtn);

  const list = h('div', { class: 'cards', 'data-list': col.id });
  col.cardIds.forEach(id => { const c = state.cards[id]; if (c) list.append(cardEl(c)); });

  return h('section', { class: 'column', 'data-col': col.id }, head, list,
    h('button', { class: 'add-card', text: '+ Add card', onclick: () => openCard(null, col.id) }));
}

function cardEl(card){
  const kids = [
    h('span', { class: 'grip', text: '⠿', title: 'Drag card', 'aria-hidden': 'true' }),
    h('div', { class: 'card-title', text: card.title })
  ];
  if (card.desc) kids.push(h('div', { class: 'card-desc', text: card.desc }));

  const meta = h('div', { class: 'card-meta' });
  if (card.priority && card.priority !== 'none')
    meta.append(h('span', { class: 'pill pill-' + card.priority, text: card.priority }));
  if (card.due) meta.append(dueChip(card.due));
  (card.tags || []).forEach(t => meta.append(tagChip(t)));
  if (meta.children.length) kids.push(meta);

  const el = h('article', { class: 'card', 'data-card': card.id, tabindex: 0 }, ...kids);
  el.addEventListener('click', () => {
    if (suppressClick){ suppressClick = false; return; }
    openCard(card.id);
  });
  el.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); openCard(card.id); }
  });
  return el;
}

function dueChip(due){
  const today = iso(0);
  const cls = due < today ? 'due overdue' : due === today ? 'due today' : 'due';
  const label = due === today
    ? 'Today'
    : new Date(due + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return h('span', { class: cls, text: '⏱ ' + label });
}

function tagChip(tag){
  let hash = 0;
  for (const ch of tag) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = hash % 360;
  const s = h('span', { class: 'tag', text: tag });
  s.style.cssText =
    `background:hsla(${hue},70%,60%,.15);color:hsl(${hue},70%,72%);border-color:hsla(${hue},70%,60%,.35)`;
  return s;
}

/* ---------- search filter ---------- */
const search = $('#search');
search.addEventListener('input', () => { query = search.value.trim().toLowerCase(); applyFilter(); });

function applyFilter(){
  $$('.card', board).forEach(el => {
    const c = state.cards[el.dataset.card];
    if (!c) return;
    const hay = (c.title + ' ' + (c.desc || '') + ' ' + (c.tags || []).join(' ')).toLowerCase();
    el.classList.toggle('hide', !!query && !hay.includes(query));
  });
}

/* ---------- card modal ---------- */
const modal = $('#modal'), form = $('#cardForm');
let editing = null; // { id: cardId|null, colId }

const ownerColumnOf = id =>
  (state.columns.find(c => c.cardIds.includes(id)) || state.columns[0]).id;

function openCard(cardId, colId = null){
  editing = { id: cardId, colId: cardId ? ownerColumnOf(cardId) : colId };
  const c = cardId ? state.cards[cardId] : null;
  $('#fTitle').value    = c ? c.title : '';
  $('#fDesc').value     = c ? (c.desc || '') : '';
  $('#fPriority').value = c ? (c.priority || 'none') : 'none';
  $('#fDue').value      = c ? (c.due || '') : '';
  $('#fTags').value     = c ? (c.tags || []).join(', ') : '';
  $('#deleteCard').style.display = cardId ? '' : 'none';
  $('#modalHead').textContent    = cardId ? 'Edit card' : 'New card';
  modal.classList.remove('hidden');
  setTimeout(() => $('#fTitle').focus(), 0);
}
function closeModal(){ modal.classList.add('hidden'); editing = null; }

form.addEventListener('submit', e => {
  e.preventDefault();
  const title = $('#fTitle').value.trim();
  if (!title) return;
  const data = {
    title,
    desc: $('#fDesc').value.trim(),
    priority: $('#fPriority').value,
    due: $('#fDue').value || null,
    tags: $('#fTags').value.split(',').map(s => s.trim()).filter(Boolean)
  };
  if (editing.id){
    Object.assign(state.cards[editing.id], data);
  } else {
    const id = uid();
    state.cards[id] = { ...data, id, createdAt: Date.now() };
    const col = state.columns.find(c => c.id === editing.colId) || state.columns[0];
    col.cardIds.push(id);
  }
  save(); render(); closeModal();
});

 $('#deleteCard').addEventListener('click', () => {
  if (!editing.id) return;
  state.columns.forEach(c => { c.cardIds = c.cardIds.filter(x => x !== editing.id); });
  delete state.cards[editing.id];
  save(); render(); closeModal();
});
 $('#cancelCard').addEventListener('click', closeModal);
modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });

document.addEventListener('keydown', e => {
  if (e.key === 'Escape'){
    if (!modal.classList.contains('hidden')) closeModal();
    else closeMenu();
  }
});

/* ---------- columns: rename, menu, add ---------- */
function startTitleEdit(col, titleEl){
  const input = document.createElement('input');
  input.className = 'title-edit';
  input.value = col.title;
  titleEl.replaceWith(input);
  input.focus(); input.select();

  let done = false;
  const commit = () => {
    if (done) return; done = true;
    const v = input.value.trim();
    if (v) col.title = v;
    save(); render();
  };
  const cancel = () => { if (done) return; done = true; render(); };

  input.addEventListener('keydown', e => {
    if (e.key === 'Enter'){ e.preventDefault(); commit(); }
    else if (e.key === 'Escape') cancel();
  });
  input.addEventListener('blur', commit);
}

function addColumn(){
  const col = { id: uid(), title: 'New column', cardIds: [] };
  state.columns.push(col);
  save(); render();
  if (!STACKED_MQ.matches) board.scrollLeft = board.scrollWidth; // sirf horizontal mode me
  const t = board.querySelector(`[data-col="${col.id}"] .col-title`);
  if (t) startTitleEdit(col, t);
}

/* context menu */
let menuEl = null;
function closeMenu(){ if (menuEl){ menuEl.remove(); menuEl = null; } }

function showMenu(anchor, items){
  closeMenu();
  menuEl = h('div', { class: 'menu' });
  items.forEach(it => {
    const b = h('button', { class: 'menu-item' + (it.danger ? ' danger' : ''), text: it.label });
    b.addEventListener('click', () => { closeMenu(); it.action(); });
    menuEl.append(b);
  });
  menuEl.style.visibility = 'hidden';
  document.body.append(menuEl);
  const r = anchor.getBoundingClientRect(), mw = menuEl.offsetWidth, mh = menuEl.offsetHeight;
  let left = Math.max(8, Math.min(r.right - mw, innerWidth - mw - 8));
  let top  = r.bottom + 6;
  if (top + mh > innerHeight - 8) top = r.top - mh - 6;
  menuEl.style.left = left + 'px';
  menuEl.style.top  = Math.max(8, top) + 'px';
  menuEl.style.visibility = '';
}
document.addEventListener('click', e => { if (menuEl && !menuEl.contains(e.target)) closeMenu(); });

function columnMenu(anchor, col){
  showMenu(anchor, [
    { label: 'Rename column', action: () => {
        const t = board.querySelector(`[data-col="${col.id}"] .col-title`);
        if (t) startTitleEdit(col, t);
      }},
    { label: 'Clear cards', danger: true, action: () => {
        if (col.cardIds.length && !confirm(`Clear ${col.cardIds.length} card(s) in “${col.title}”?`)) return;
        col.cardIds.forEach(id => delete state.cards[id]);
        col.cardIds = [];
        save(); render();
      }},
    { label: 'Delete column', danger: true, action: () => {
        if (col.cardIds.length && !confirm(`Delete “${col.title}” and its ${col.cardIds.length} card(s)?`)) return;
        col.cardIds.forEach(id => delete state.cards[id]);
        state.columns = state.columns.filter(c => c !== col);
        save(); render();
      }},
  ]);
}

/* ---------- drag & drop (pointer events: mouse + touch) ---------- */
let drag = null;
const THRESHOLD = 5;

board.addEventListener('pointerdown', e => {
  if (drag) return;
  const card = e.target.closest('.card');
  if (!card || !board.contains(card)) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  drag = { card, startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY, started: false };
  try{ card.setPointerCapture(e.pointerId); }catch(err){ /* noop */ }
});

board.addEventListener('pointermove', e => {
  if (!drag) return;
  drag.lastX = e.clientX; drag.lastY = e.clientY;
  if (!drag.started){
    if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < THRESHOLD) return;
    startDrag(e);
  }
  positionDrag(e);
  placePlaceholder();
});

board.addEventListener('pointerup', endDrag);
board.addEventListener('pointercancel', endDrag);

function startDrag(e){
  const card = drag.card;
  const r = card.getBoundingClientRect();
  drag.offX = e.clientX - r.left;
  drag.offY = e.clientY - r.top;

  const ph = document.createElement('div');
  ph.className = 'placeholder';
  ph.style.height = r.height + 'px';
  card.parentNode.insertBefore(ph, card);   // hold the spot BEFORE floating the card
  drag.ph = ph;

  card.classList.add('dragging');
  Object.assign(card.style, {
    position: 'fixed', left: '0', top: '0', margin: '0',
    width: r.width + 'px', zIndex: '1000', pointerEvents: 'none'
  });
  document.body.classList.add('no-select');
  drag.started = true;
  positionDrag(e);
}

function positionDrag(e){
  drag.card.style.transform =
    `translate(${e.clientX - drag.offX}px, ${e.clientY - drag.offY}px) rotate(2.5deg) scale(1.02)`;
}

function cardsIn(list){
  return [...list.children].filter(c => c.classList.contains('card') && c !== drag.card);
}

/* Pointer ke sabse kareeb wala column — X aur Y dono check karta hai,
   isliye HORIZONTAL aur STACKED dono layouts me kaam karta hai */
function columnAt(x, y){
  let best = null, bestDist = Infinity;
  for (const colEl of $$('.column', board)){
    const r = colEl.getBoundingClientRect();
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return colEl;
    const dx = x < r.left ? r.left - x : (x > r.right ? x - r.right : 0);
    const dy = y < r.top ? r.top - y : (y > r.bottom ? y - r.bottom : 0);
    const d = dx*dx + dy*dy;
    if (d < bestDist){ bestDist = d; best = colEl; }
  }
  return best;
}

function placePlaceholder(){
  const colEl = columnAt(drag.lastX, drag.lastY);
  if (!colEl) return;
  if (drag.hoverCol && drag.hoverCol !== colEl) drag.hoverCol.classList.remove('drag-over');
  drag.hoverCol = colEl;
  colEl.classList.add('drag-over');

  const list = colEl.querySelector('.cards');
  const y = drag.lastY;
  let i = 0;
  for (const c of cardsIn(list)){
    const r = c.getBoundingClientRect();
    if (y < r.top + r.height / 2) break;
    i++;
  }
  list.insertBefore(drag.ph, cardsIn(list)[i] || null);
}

function endDrag(){
  const d = drag;
  if (!d) return;
  drag = null;
  if (!d.started) return;                       // it was just a click
  suppressClick = true;
  setTimeout(() => { suppressClick = false; }, 60);

  const ph = d.ph, list = ph.parentNode;
  let targetColId = null, idx = 0;
  if (list){
    targetColId = list.dataset.list;
    const kids = [...list.children];
    const pi = kids.indexOf(ph);
    idx = kids.slice(0, pi).filter(c => c.classList.contains('card') && c !== d.card).length;
  }

  d.card.classList.remove('dragging');
  d.card.style.cssText = '';
  ph.remove();
  if (d.hoverCol) d.hoverCol.classList.remove('drag-over');
  document.body.classList.remove('no-select');

  const cardId = d.card.dataset.card;
  if (targetColId){
    state.columns.forEach(c => { c.cardIds = c.cardIds.filter(id => id !== cardId); });
    const col = state.columns.find(c => c.id === targetColId);
    if (col) col.cardIds.splice(Math.min(idx, col.cardIds.length), 0, cardId);
    save();
  }
  render();
}

/* edge auto-scroll while dragging — dono layouts handle:
   - Horizontal mode: board left/right scroll + column list up/down scroll
   - Stacked mode (mobile): page up/down scroll */
(function tick(){
  if (drag && drag.started){
    let scrolled = false;
    if (STACKED_MQ.matches){
      const m = 60;
      if (drag.lastY < m){ window.scrollBy(0, -14); scrolled = true; }
      else if (drag.lastY > innerHeight - m){ window.scrollBy(0, 14); scrolled = true; }
    } else {
      const b = board.getBoundingClientRect(), m = 56;
      if (drag.lastX < b.left + m){ board.scrollLeft -= 12; scrolled = true; }
      else if (drag.lastX > b.right - m){ board.scrollLeft += 12; scrolled = true; }
      const colEl = columnAt(drag.lastX, drag.lastY);
      if (colEl){
        const l = colEl.querySelector('.cards');
        const r = l.getBoundingClientRect();
        if (drag.lastY > r.top && drag.lastY < r.bottom){
          if (drag.lastY < r.top + 40){ l.scrollTop -= 10; scrolled = true; }
          else if (drag.lastY > r.bottom - 40){ l.scrollTop += 10; scrolled = true; }
        }
      }
    }
    if (scrolled) placePlaceholder(); // scroll ke baad rects badal jate hain → placeholder update
  }
  requestAnimationFrame(tick);
})();

/* ---------- export / import ---------- */
 $('#exportBtn').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'kanban-board.json';
  a.click();
  URL.revokeObjectURL(a.href);
});
 $('#importBtn').addEventListener('click', () => $('#importFile').click());
 $('#importFile').addEventListener('change', e => {
  const f = e.target.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    try{
      const data = JSON.parse(r.result);
      if (!Array.isArray(data.columns) || typeof data.cards !== 'object') throw new Error('bad shape');
      data.columns.forEach(c => { c.cardIds = (c.cardIds || []).filter(id => data.cards[id]); });
      Object.values(data.cards).forEach(c => {
        c.desc = c.desc || '';
        c.tags = Array.isArray(c.tags) ? c.tags.map(String) : [];
        c.priority = ['low', 'medium', 'high', 'none'].includes(c.priority) ? c.priority : 'none';
        c.due = c.due || null;
      });
      state = data;
      save(); closeModal(); render();
    }catch(err){
      alert('Could not import: that file is not a valid board export.');
    }
  };
  r.readAsText(f);
  e.target.value = '';
});

/* ---------- theme ---------- */
const themeBtn = $('#themeBtn');
function setTheme(t){
  document.documentElement.dataset.theme = t;
  localStorage.setItem('kanban-theme', t);
  themeBtn.textContent = t === 'light' ? '🌙' : '☀️';
}
themeBtn.addEventListener('click', () =>
  setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'));

/* ---------- init ---------- */
setTheme(localStorage.getItem('kanban-theme') || 'dark');
render();