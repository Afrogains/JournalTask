'use strict';

const STORAGE_KEY = 'notesync_notes_v1';
const THEME_KEY = 'folio_theme_v1';

const state = {
  notes: [],
  activeSection: 'personal',
  activeNoteId: null,
  searchQuery: '',
  searchScope: 'all',
  cleanDesk: false,
  pinHash: null,
  workspaceLocks: { personal: false, work: false }
};

const session = {
  workspaces: { personal: false, work: false },
  notes: new Set()
};

let pinFlow = null;
let pinBusy = false;
let confirmAction = null;
let toastTimer = null;
let saveTimer = null;
let scanImage = null;
let scanFilter = 'bw';
let cameraStream = null;
let ocrToken = 0;
let booted = false;

const $ = (id) => document.getElementById(id);

function uid(prefix) {
  return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
}

function escapeHTML(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function todayISO() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function quarterInfo(dateStr) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr || '');
  const year = match ? Number(match[1]) : new Date().getFullYear();
  const month = match ? Number(match[2]) : 1;
  const quarter = Math.min(4, Math.max(1, Math.ceil(month / 3)));
  return { label: 'Q' + quarter + ' ' + year, year, quarter, sortKey: year * 10 + quarter };
}

function safeImageUrl(url) {
  return typeof url === 'string' && /^data:image\/[a-zA-Z0-9.+-]+;/.test(url) ? url : '';
}

function safeFileUrl(url) {
  return typeof url === 'string' && /^data:(application|text|image)\//.test(url) ? url : '';
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return n + ' B';
  if (n < 1048576) return Math.round(n / 1024) + ' KB';
  return (n / 1048576).toFixed(1) + ' MB';
}

function formatWhen(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function formatDay(dateStr) {
  const d = new Date(dateStr + 'T12:00:00');
  if (Number.isNaN(d.getTime())) return dateStr || '';
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function toast(message) {
  const el = $('toast');
  el.textContent = message;
  el.dataset.open = 'true';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.dataset.open = 'false'; }, 2600);
}

function refreshIcons(root) {
  if (!window.lucide || typeof window.lucide.createIcons !== 'function' || !window.lucide.icons) return;
  try {
    const options = { icons: window.lucide.icons };
    if (root) options.root = root;
    window.lucide.createIcons(options);
  } catch (err) {
    console.error(err);
  }
}

function checkList(items) {
  return '<ul class="folio-checks">' + items.map(([text, done]) =>
    '<li data-checked="' + (done ? 'true' : 'false') + '"><span class="check" contenteditable="false"></span><span class="check-text">' + escapeHTML(text) + '</span></li>'
  ).join('') + '</ul>';
}

const ALLOWED_TAGS = new Set(['P', 'BR', 'H1', 'H2', 'H3', 'STRONG', 'B', 'EM', 'I', 'U', 'UL', 'OL', 'LI', 'SPAN', 'DIV']);

function safeColor(value) {
  const raw = String(value || '').trim().toLowerCase();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(raw);
  if (hex) {
    return hex[1].length === 3 ? '#' + hex[1].split('').map((ch) => ch + ch).join('') : raw;
  }
  const rgb = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/.exec(raw);
  if (!rgb) return '';
  const nums = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  if (nums.some((num) => num > 255)) return '';
  return 'rgb(' + nums.join(', ') + ')';
}

function colorFromStyle(style) {
  const match = /(?:^|;)\s*color\s*:\s*([^;]+)/i.exec(String(style || ''));
  return match ? safeColor(match[1]) : '';
}

function sanitizeHtml(html) {
  const doc = new DOMParser().parseFromString('<div>' + String(html || '') + '</div>', 'text/html');
  const root = doc.body;
  root.querySelectorAll('font').forEach((el) => {
    const span = doc.createElement('span');
    const color = safeColor(el.getAttribute('color') || '');
    if (color) span.setAttribute('style', 'color: ' + color);
    while (el.firstChild) span.appendChild(el.firstChild);
    el.replaceWith(span);
  });
  let dirty = true;
  let guard = 0;
  while (dirty && guard < 12) {
    dirty = false;
    guard += 1;
    root.querySelectorAll('*').forEach((el) => {
      if (!ALLOWED_TAGS.has(el.tagName)) {
        el.replaceWith(...el.childNodes);
        dirty = true;
      }
    });
  }
  root.querySelectorAll('*').forEach((el) => {
    const color = colorFromStyle(el.getAttribute('style'));
    if (el.tagName === 'LI') {
      const checked = el.getAttribute('data-checked') === 'true' ? 'true' : 'false';
      [...el.attributes].forEach((attr) => el.removeAttribute(attr.name));
      el.setAttribute('data-checked', checked);
      if (color) el.setAttribute('style', 'color: ' + color);
      return;
    }
    if (el.tagName === 'UL') {
      const checks = el.classList.contains('folio-checks');
      [...el.attributes].forEach((attr) => el.removeAttribute(attr.name));
      if (checks) el.className = 'folio-checks';
      return;
    }
    if (el.tagName === 'SPAN') {
      const isCheck = el.classList.contains('check');
      const isText = el.classList.contains('check-text');
      [...el.attributes].forEach((attr) => el.removeAttribute(attr.name));
      if (isCheck) {
        el.className = 'check';
        el.setAttribute('contenteditable', 'false');
      } else if (isText) {
        el.className = 'check-text';
      } else if (color) {
        el.setAttribute('style', 'color: ' + color);
      }
      return;
    }
    [...el.attributes].forEach((attr) => el.removeAttribute(attr.name));
    if (color && ['U', 'STRONG', 'B', 'EM', 'I', 'P', 'DIV', 'H1', 'H2', 'H3'].includes(el.tagName)) {
      el.setAttribute('style', 'color: ' + color);
    }
  });
  return root.innerHTML;
}

function plainText(html) {
  const holder = document.createElement('div');
  holder.innerHTML = sanitizeHtml(html);
  return (holder.textContent || '').replace(/\s+/g, ' ').trim();
}

function sanitizeAttachment(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const type = raw.type === 'scan' || raw.type === 'image' || raw.type === 'doc' ? raw.type : 'doc';
  const dataUrl = type === 'doc' ? safeFileUrl(raw.dataUrl) : safeImageUrl(raw.dataUrl);
  if (!dataUrl) return null;
  return {
    id: String(raw.id || uid('att')),
    type,
    name: String(raw.name || 'Attachment').slice(0, 180),
    size: String(raw.size || ''),
    dataUrl,
    ocrText: String(raw.ocrText || '').slice(0, 20000)
  };
}

function sanitizeNote(raw) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(raw && raw.date) ? raw.date : todayISO();
  return {
    id: String((raw && raw.id) || uid('note')),
    section: raw && raw.section === 'work' ? 'work' : 'personal',
    title: String((raw && raw.title) || ''),
    bodyHtml: sanitizeHtml(raw && raw.bodyHtml),
    date,
    updatedAt: raw && raw.updatedAt ? String(raw.updatedAt) : new Date().toISOString(),
    pinnedAt: Number.isFinite(raw && raw.pinnedAt) ? raw.pinnedAt : null,
    locked: !!(raw && raw.locked),
    attachments: Array.isArray(raw && raw.attachments) ? raw.attachments.map(sanitizeAttachment).filter(Boolean) : [],
    shareToken: /^[A-Za-z0-9_-]{20,80}$/.test(raw && raw.shareToken) ? raw.shareToken : null,
    shareRevision: Number.isInteger(raw && raw.shareRevision) && raw.shareRevision > 0 ? raw.shareRevision : 0
  };
}

function findNote(id) {
  return state.notes.find((note) => note.id === id) || null;
}

function activeNote() {
  return findNote(state.activeNoteId);
}

function notesIn(section) {
  return state.notes.filter((note) => note.section === section);
}

function workspaceLocked(section) {
  return !!state.workspaceLocks[section] && !session.workspaces[section];
}

function noteConcealed(note) {
  return state.cleanDesk && note.section === 'personal';
}

function noteLocked(note) {
  return !!note.locked && !session.notes.has(note.id);
}

function saveState() {
  const payload = {
    version: 2,
    notes: state.notes,
    activeSection: state.activeSection,
    activeNoteId: state.activeNoteId,
    cleanDesk: state.cleanDesk,
    pinHash: state.pinHash,
    workspaceLocks: state.workspaceLocks
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch (err) {
    toast('Could not save. Storage on this device is full.');
    return false;
  }
}

function blankState() {
  state.notes = [];
  state.activeSection = 'personal';
  state.activeNoteId = null;
  state.cleanDesk = false;
  state.pinHash = null;
  state.workspaceLocks = { personal: false, work: false };
  state.searchQuery = '';
  state.searchScope = 'all';
  session.workspaces.personal = false;
  session.workspaces.work = false;
  session.notes.clear();
}

function loadState() {
  try {
    localStorage.removeItem('folio_notes_v2');
  } catch (err) {
    /* older sample notes are discarded */
  }
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!raw || !Array.isArray(raw.notes)) throw new Error('empty');
    state.notes = raw.notes.map(sanitizeNote);
    state.activeSection = raw.activeSection === 'work' || raw.activeSection === 'pinned' ? raw.activeSection : 'personal';
    state.activeNoteId = raw.activeNoteId || null;
    state.cleanDesk = !!raw.cleanDesk;
    state.pinHash = typeof raw.pinHash === 'string' ? raw.pinHash : null;
    state.workspaceLocks = {
      personal: !!(raw.workspaceLocks && raw.workspaceLocks.personal),
      work: !!(raw.workspaceLocks && raw.workspaceLocks.work)
    };
  } catch (err) {
    blankState();
  }
  normalizeSelection();
}

function pinnedNotes() {
  return state.notes.filter((note) => note.pinnedAt).sort((a, b) => b.pinnedAt - a.pinnedAt);
}

function visibleNotes() {
  const pool = state.searchQuery
    ? searchResults()
    : (state.activeSection === 'pinned' ? pinnedNotes() : notesIn(state.activeSection));
  return pool.filter((note) => !noteConcealed(note));
}

function normalizeSelection() {
  if (state.cleanDesk && state.activeSection === 'personal') state.activeSection = 'work';
  const current = activeNote();
  if (state.activeSection === 'pinned') {
    if (!current || !current.pinnedAt || noteConcealed(current)) {
      const visible = visibleNotes()[0];
      state.activeNoteId = visible ? visible.id : null;
    }
    return;
  }
  if (!current || noteConcealed(current)) {
    const visible = visibleNotes()[0];
    state.activeNoteId = visible ? visible.id : null;
    if (visible) state.activeSection = visible.section;
  }
}

async function hashPin(pin) {
  if (!window.crypto || !crypto.subtle) return 'plain:' + pin;
  const bytes = new TextEncoder().encode('folio-pin-v1:' + pin);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const openFolds = { years: new Set(), quarters: new Set() };

function revealFold(note) {
  if (!note) return;
  const info = quarterInfo(note.date);
  openFolds.years.add(note.section + ':' + info.year);
  openFolds.quarters.add(note.section + ':' + info.sortKey);
}

function groupYears(notes) {
  const years = [];
  groupNotes(notes).forEach((group) => {
    let year = years.find((item) => item.year === group.year);
    if (!year) {
      year = { year: group.year, quarters: [], count: 0 };
      years.push(year);
    }
    year.quarters.push(group);
    year.count += group.notes.length;
  });
  return years;
}

function foldButton(kind, key, open, label, count) {
  const icon = open ? 'chevron-down' : 'chevron-right';
  return '<button type="button" class="fold-btn" data-' + kind + '="' + key + '" aria-expanded="' + open + '">' +
    '<i data-lucide="' + icon + '" class="w-4 h-4"></i><span class="fold-name">' + escapeHTML(String(label)) + '</span>' +
    '<span class="count">' + count + '</span></button>';
}

function groupNotes(notes) {
  const map = new Map();
  notes.forEach((note) => {
    const info = quarterInfo(note.date);
    if (!map.has(info.sortKey)) map.set(info.sortKey, { ...info, notes: [] });
    map.get(info.sortKey).notes.push(note);
  });
  return [...map.values()].sort((a, b) => b.sortKey - a.sortKey).map((group) => {
    group.notes.sort((a, b) => {
      if (!!a.pinnedAt !== !!b.pinnedAt) return a.pinnedAt ? -1 : 1;
      if (a.pinnedAt && b.pinnedAt && a.pinnedAt !== b.pinnedAt) return b.pinnedAt - a.pinnedAt;
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return a.updatedAt < b.updatedAt ? 1 : -1;
    });
    return group;
  });
}

function dateBits(dateStr) {
  const d = new Date(dateStr + 'T12:00:00');
  if (Number.isNaN(d.getTime())) return dateStr || '';
  return [
    dateStr,
    d.toLocaleDateString('en', { month: 'long' }),
    d.toLocaleDateString('en', { month: 'short' }),
    String(d.getDate()),
    String(d.getFullYear())
  ].join(' ');
}

function haystack(note) {
  const files = note.attachments.map((att) => att.name + ' ' + (att.ocrText || '')).join(' ');
  return [
    note.title,
    plainText(note.bodyHtml),
    quarterInfo(note.date).label,
    note.section,
    files,
    dateBits(note.date)
  ].join('\n').toLowerCase();
}

function hasScan(note) {
  return note.attachments.some((att) => att.type === 'scan' || (att.ocrText && att.ocrText.trim()));
}

function searchResults() {
  const q = state.searchQuery.trim().toLowerCase();
  if (!q) return [];
  return state.notes.filter((note) => {
    if (state.searchScope === 'work' && note.section !== 'work') return false;
    if (state.searchScope === 'personal' && note.section !== 'personal') return false;
    if (state.searchScope === 'scans' && !hasScan(note)) return false;
    if (state.searchScope === 'pinned' && !note.pinnedAt) return false;
    return haystack(note).includes(q);
  }).sort((a, b) => (a.date < b.date ? 1 : -1));
}

function highlight(text, query) {
  const src = String(text || '');
  const q = query.trim();
  if (!q) return escapeHTML(src);
  const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig');
  let out = '';
  let last = 0;
  for (const match of src.matchAll(re)) {
    out += escapeHTML(src.slice(last, match.index));
    out += '<mark>' + escapeHTML(match[0]) + '</mark>';
    last = match.index + match[0].length;
  }
  return out + escapeHTML(src.slice(last));
}

function editorOpen() {
  return $('editor-wrap').dataset.open === 'true';
}

function commitEditor(options) {
  const quiet = options && options.quiet;
  if (!editorOpen()) return;
  const note = activeNote();
  if (!note || noteLocked(note)) return;
  const previousDate = note.date;
  note.title = $('note-title').value;
  note.bodyHtml = sanitizeHtml($('note-body').innerHTML);
  const nextDate = $('note-date').value;
  if (/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) note.date = nextDate;
  else $('note-date').value = note.date;
  note.updatedAt = new Date().toISOString();
  if (!quiet && previousDate !== note.date) {
    toast('Curated under ' + quarterInfo(note.date).label);
  }
  if (previousDate !== note.date) revealFold(note);
  $('quarter-label').textContent = quarterInfo(note.date).label;
  $('save-status').textContent = 'Saved ' + formatWhen(note.updatedAt);
  if (!saveState()) return;
  if (note.shareToken && !applyingRemote) scheduleSharePush();
  renderList({ preserveScroll: true });
  renderChrome();
}

function scheduleSave() {
  $('save-status').textContent = 'Saving…';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => commitEditor({ quiet: true }), 320);
}

function renderChrome() {
  const personal = notesIn('personal').length;
  const work = notesIn('work').length;
  const pinned = pinnedNotes().filter((note) => !noteConcealed(note)).length;
  $('count-personal').textContent = state.cleanDesk ? '' : String(personal);
  $('count-work').textContent = String(work);
  $('count-pinned').textContent = String(pinned);
  const searching = state.searchQuery.trim().length > 0;
  const here = state.activeSection === 'work' ? 'Work' : (state.activeSection === 'pinned' ? 'Pinned' : 'Personal');
  const personalOn = state.activeSection === 'personal' && !searching;
  const workOn = state.activeSection === 'work' && !searching;
  const pinnedOn = state.activeSection === 'pinned' && !searching;
  $('tab-personal').classList.toggle('is-on', personalOn);
  $('tab-work').classList.toggle('is-on', workOn);
  $('tab-pinned').classList.toggle('is-on', pinnedOn);
  $('tab-pinned').setAttribute('aria-pressed', String(pinnedOn));
  $('tab-personal').classList.toggle('is-disabled', state.cleanDesk);
  $('tab-personal').setAttribute('aria-selected', String(personalOn));
  $('tab-work').setAttribute('aria-selected', String(workOn));
  $('section-status').textContent = searching ? 'Searching Personal and Work' : 'You are in ' + here;
  $('personal-state').textContent = searching ? '' : (personalOn ? 'Current' : 'Switch');
  $('work-state').textContent = searching ? '' : (workOn ? 'Current' : 'Switch');
  $('pinned-state').textContent = searching ? '' : (pinnedOn ? 'Current' : 'Switch');
  $('clean-desk-btn').setAttribute('aria-pressed', String(state.cleanDesk));
  $('clean-desk-btn').title = state.cleanDesk ? 'Clean Desk is on' : 'Clean Desk';
  $('search-filters').dataset.open = searching ? 'true' : 'false';
  $('search-kbd').style.display = searching ? 'none' : '';
  $('clear-search').dataset.open = searching ? 'true' : 'false';
  document.querySelectorAll('#search-filters .pill').forEach((pill) => {
    pill.classList.toggle('is-on', pill.dataset.scope === state.searchScope);
  });
  const lockedHere = state.activeSection !== 'pinned' && workspaceLocked(state.activeSection) && !searching;
  $('workspace-lock').dataset.open = lockedHere ? 'true' : 'false';
  $('workspace-lock-copy').textContent = (state.activeSection === 'work' ? 'Work' : 'Personal') + ' is locked.';
  $('notes-scroll').style.display = lockedHere ? 'none' : '';
  $('new-note-btn').style.display = lockedHere || searching || state.activeSection === 'pinned' ? 'none' : '';
  $('lock-personal').checked = !!state.workspaceLocks.personal;
  $('lock-work').checked = !!state.workspaceLocks.work;
  $('pin-status').textContent = state.pinHash
    ? 'A PIN is set. It unlocks locked notes and workspaces on this device.'
    : 'No PIN yet. Set one to lock a note or a workspace.';
  $('remove-pin-btn').style.display = state.pinHash ? '' : 'none';
  $('set-pin-btn').textContent = state.pinHash ? 'Change PIN' : 'Set PIN';
}

function pinControl(note) {
  if (noteConcealed(note)) return '';
  const on = note.pinnedAt ? 'true' : 'false';
  const label = note.pinnedAt ? 'Unpin note' : 'Pin note';
  return '<button type="button" class="note-pin" data-pin="' + note.id + '" aria-pressed="' + on + '" aria-label="' + label + '" title="' + label + '"><i data-lucide="pin" class="w-4 h-4"></i></button>';
}

function cardMarkup(note, query, options) {
  const info = quarterInfo(note.date);
  const active = note.id === state.activeNoteId ? ' is-active' : '';
  const showHome = options && options.showHome;
  let body;
  if (noteConcealed(note)) {
    body = '<span class="badge">Personal</span><span class="skeleton"></span><span class="skeleton short"></span>' +
      '<span class="note-meta"><span class="badge">' + escapeHTML(info.label) + '</span> Concealed</span>';
  } else {
    const locked = noteLocked(note);
    const title = locked ? 'Locked note' : (note.title.trim() || 'Untitled');
    const preview = locked ? 'Enter the PIN to read this note' : (plainText(note.bodyHtml) || 'No text yet');
    const pin = note.pinnedAt ? '<span class="badge">Pinned</span>' : '';
    const lock = note.locked ? '<i data-lucide="lock" class="w-3 h-3"></i>' : '';
    const badges = query || showHome
      ? '<span class="badge">' + (note.section === 'work' ? 'Work' : 'Personal') + '</span><span class="badge">' + escapeHTML(info.label) + '</span>'
      : '<span>' + escapeHTML(formatDay(note.date)) + '</span>';
    const shared = note.shareToken ? '<span class="badge">Shared</span>' : '';
    body = '<span class="note-title">' + highlight(title, locked ? '' : query) + '</span>' +
      '<span class="note-preview">' + highlight(preview, locked ? '' : query) + '</span>' +
      '<span class="note-meta">' + badges + shared + pin + lock + '</span>';
  }
  return '<div class="note-card' + (noteConcealed(note) ? ' is-concealed' : '') + active + '" data-id="' + note.id + '">' +
    '<button type="button" class="note-open" data-id="' + note.id + '">' + body + '</button>' +
    pinControl(note) + '</div>';
}

function renderList(options) {
  const preserve = options && options.preserveScroll;
  const reveal = options && options.reveal;
  const scroller = $('notes-scroll');
  const top = scroller.scrollTop;
  const query = state.searchQuery.trim();
  let html = '';
  if (query) {
    const results = searchResults();
    if (!results.length) {
      html = '<p class="px-4 py-8 text-sm text-mute">No notes match this search.</p>';
    } else {
      html = results.map((note) => cardMarkup(note, query)).join('');
    }
  } else if (state.activeSection === 'pinned') {
    const pinned = pinnedNotes();
    const visible = pinned.filter((note) => !noteConcealed(note));
    if (!visible.length) {
      html = '<p class="px-4 py-8 text-sm text-mute">' + (pinned.length
        ? 'Personal pins stay hidden while Clean Desk is on.'
        : 'No pinned notes yet. Pin one from Personal or Work.') + '</p>';
    } else {
      html = visible.map((note) => cardMarkup(note, '', { showHome: true })).join('');
    }
  } else if (!workspaceLocked(state.activeSection)) {
    if (options && options.reveal) revealFold(activeNote());
    const years = groupYears(notesIn(state.activeSection));
    if (!years.length) {
      html = '<p class="px-4 py-8 text-sm text-mute">No notes in this workspace yet.</p>';
    } else {
      const section = state.activeSection;
      html = years.map((year) => {
        const yearOpen = openFolds.years.has(section + ':' + year.year);
        const quarters = yearOpen ? year.quarters.map((group) => {
          const quarterOpen = openFolds.quarters.has(section + ':' + group.sortKey);
          const notes = quarterOpen ? group.notes.map((note) => cardMarkup(note, '')).join('') : '';
          return '<div class="fold quarter-fold">' + foldButton('quarter', group.sortKey, quarterOpen, 'Q' + group.quarter, group.notes.length) +
            (quarterOpen ? '<div class="fold-body">' + notes + '</div>' : '') + '</div>';
        }).join('') : '';
        return '<div class="fold year-fold">' + foldButton('year', year.year, yearOpen, year.year, year.count) +
          (yearOpen ? '<div class="fold-body">' + quarters + '</div>' : '') + '</div>';
      }).join('');
    }
  }
  scroller.innerHTML = html;
  refreshIcons(scroller);
  if (preserve) scroller.scrollTop = top;
  if (reveal) {
    const card = scroller.querySelector('.note-card.is-active');
    if (card) card.scrollIntoView({ block: 'nearest' });
  }
}

function attachmentRow(att) {
  const kind = att.type === 'scan' ? 'Scan' : (att.type === 'image' ? 'Photo' : 'File');
  const ocr = String(att.ocrText || '').replace(/\s+/g, ' ').trim();
  const thumb = att.type === 'doc'
    ? '<span class="attach-icon" aria-hidden="true"><i data-lucide="file-text" class="w-4 h-4"></i></span>'
    : '<button type="button" class="attach-thumb" data-preview="' + att.id + '" aria-label="Preview ' + escapeHTML(att.name) + '"><img class="' + (att.type === 'scan' ? 'contain' : 'cover') + '" alt="" src="' + att.dataUrl + '" /></button>';
  const detail = att.type === 'scan'
    ? '<input class="ocr-line" data-ocr="' + att.id + '" value="' + escapeHTML(ocr) + '" aria-label="Recognized text for ' + escapeHTML(att.name) + '" placeholder="Recognized text" />'
    : '<p class="attach-sub">' + escapeHTML(kind) + '</p>';
  return '<article class="attach-row" data-att="' + att.id + '">' + thumb +
    '<div class="attach-copy"><p class="attach-name">' + escapeHTML(att.name) + (att.size ? ' <span class="attach-sub">' + escapeHTML(att.size) + '</span>' : '') + '</p>' + detail + '</div>' +
    '<button type="button" class="icon-btn attach-act" data-download="' + att.id + '" aria-label="Download ' + escapeHTML(att.name) + '"><i data-lucide="download" class="w-4 h-4"></i></button>' +
    '<button type="button" class="icon-btn attach-act" data-remove="' + att.id + '" aria-label="Remove ' + escapeHTML(att.name) + '"><i data-lucide="x" class="w-4 h-4"></i></button></article>';
}

function renderAttachments(note) {
  const host = $('attachments');
  if (!note.attachments.length) {
    host.innerHTML = '<p class="text-sm text-mute">Photos, files, and scans stay on this note.</p>';
    return;
  }
  host.innerHTML = '<div class="attach-list">' + note.attachments.map(attachmentRow).join('') + '</div>';
  refreshIcons(host);
}

function autosizeTitle() {
  const field = $('note-title');
  field.style.height = 'auto';
  field.style.height = field.scrollHeight + 'px';
}

function concealEditorFields() {
  $('note-body').innerHTML = '';
  $('note-title').value = '';
  $('attachments').innerHTML = '';
  $('share-live').dataset.open = 'false';
}

function renderEditor() {
  const note = activeNote();
  if (!note || noteConcealed(note)) {
    concealEditorFields();
    const inPinned = state.activeSection === 'pinned' && !state.searchQuery;
    const emptyWorkspace = !state.searchQuery && !inPinned && !notesIn(state.activeSection).length;
    $('empty-title').textContent = inPinned ? 'Pinned notes' : (emptyWorkspace ? 'A blank workspace' : 'No note selected');
    $('empty-copy').textContent = inPinned
      ? 'Pin a note from Personal or Work and it stays in this section.'
      : (emptyWorkspace
        ? 'Notes you write stay on this device. Create one to begin.'
        : 'Choose a note, or start a new one in this workspace.');
    $('empty-state').dataset.open = 'true';
    $('note-gate').dataset.open = 'false';
    $('editor-wrap').dataset.open = 'false';
    return;
  }
  if (workspaceLocked(note.section)) {
    concealEditorFields();
    $('empty-state').dataset.open = 'false';
    $('note-gate').dataset.open = 'true';
    $('editor-wrap').dataset.open = 'false';
    $('gate-title').textContent = (note.section === 'work' ? 'Work' : 'Personal') + ' is locked';
    $('gate-copy').textContent = 'Enter the PIN to open this workspace.';
    return;
  }
  if (noteLocked(note)) {
    concealEditorFields();
    $('empty-state').dataset.open = 'false';
    $('note-gate').dataset.open = 'true';
    $('editor-wrap').dataset.open = 'false';
    $('gate-title').textContent = 'This note is locked';
    $('gate-copy').textContent = 'Enter the PIN to read it on this device.';
    return;
  }
  $('empty-state').dataset.open = 'false';
  $('note-gate').dataset.open = 'false';
  $('editor-wrap').dataset.open = 'true';
  $('note-title').value = note.title;
  autosizeTitle();
  $('note-date').value = note.date;
  $('quarter-label').textContent = quarterInfo(note.date).label;
  $('save-status').textContent = 'Saved ' + formatWhen(note.updatedAt);
  $('note-body').innerHTML = note.bodyHtml;
  $('note-body').classList.toggle('is-empty', !plainText(note.bodyHtml));
  if (note.id !== editHistoryNoteId) resetEditHistory();
  else paintUndo();
  $('move-btn').textContent = note.section === 'personal' ? 'Move to Work' : 'Move to Personal';
  $('pin-btn').textContent = note.pinnedAt ? 'Pinned' : 'Pin';
  $('pin-btn').setAttribute('aria-pressed', note.pinnedAt ? 'true' : 'false');
  $('pin-btn').title = note.pinnedAt ? 'Unpin this note' : 'Pin this note';
  $('pin-btn').setAttribute('aria-label', note.pinnedAt ? 'Unpin this note' : 'Pin this note');
  $('lock-note-btn').title = note.locked ? 'Remove lock' : 'Lock note';
  renderAttachments(note);
  renderShareLive(note, !!pendingRemote && pendingRemote.token === note.shareToken);
  startSharePoll();
}

function renderAll(options) {
  renderChrome();
  renderList(options || {});
  renderEditor();
}

function openNote(id) {
  if (editorOpen()) commitEditor({ quiet: true });
  const note = findNote(id);
  if (!note) return;
  if (noteConcealed(note)) {
    toast('Personal notes are concealed while Clean Desk is on.');
    return;
  }
  if (workspaceLocked(note.section)) {
    startPin({
      purpose: 'unlock-workspace',
      section: note.section,
      after: () => openNote(id)
    });
    return;
  }
  if (noteLocked(note)) {
    startPin({
      purpose: 'unlock-note',
      noteId: note.id,
      after: () => openNote(id)
    });
    return;
  }
  if (state.activeSection !== 'pinned') state.activeSection = note.section;
  state.activeNoteId = note.id;
  saveState();
  renderAll({ reveal: true });
  if (window.innerWidth < 768) $('sidebar').classList.add('is-hidden');
}

function showSidebar() {
  $('sidebar').classList.remove('is-hidden');
}

function setSection(section) {
  if (section === 'personal' && state.cleanDesk) {
    toast('Personal is hidden while Clean Desk is on.');
    return;
  }
  if (editorOpen()) commitEditor({ quiet: true });
  state.searchQuery = '';
  $('search-input').value = '';
  state.activeSection = section;
  if (section !== 'pinned' && workspaceLocked(section)) {
    state.activeNoteId = null;
    saveState();
    renderAll();
    return;
  }
  const pool = section === 'pinned' ? pinnedNotes() : notesIn(section);
  const first = pool.find((note) => !noteConcealed(note));
  state.activeNoteId = first ? first.id : null;
  saveState();
  renderAll({ reveal: true });
}

function createNote() {
  if (state.cleanDesk && state.activeSection === 'personal') {
    toast('Personal is hidden while Clean Desk is on.');
    return;
  }
  if (workspaceLocked(state.activeSection)) {
    toast('Unlock this workspace before adding a note.');
    return;
  }
  if (editorOpen()) commitEditor({ quiet: true });
  const note = sanitizeNote({
    id: uid('note'),
    section: state.activeSection,
    title: '',
    bodyHtml: '',
    date: todayISO(),
    updatedAt: new Date().toISOString(),
    pinnedAt: null,
    locked: false,
    attachments: []
  });
  state.notes.unshift(note);
  state.activeNoteId = note.id;
  state.searchQuery = '';
  $('search-input').value = '';
  saveState();
  renderAll({ reveal: true });
  toast('Curated under ' + quarterInfo(note.date).label);
  if (window.innerWidth < 768) $('sidebar').classList.add('is-hidden');
  $('note-title').focus();
}

function togglePinId(id) {
  const note = findNote(id);
  if (!note || noteConcealed(note)) return;
  if (editorOpen() && activeNote() && activeNote().id === note.id) commitEditor({ quiet: true });
  if (note.pinnedAt) {
    note.pinnedAt = null;
    toast('Removed from Pinned');
  } else {
    note.pinnedAt = Date.now();
    toast('Added to Pinned');
  }
  saveState();
  renderAll({ preserveScroll: true });
}

function togglePin() {
  const note = activeNote();
  if (!note || !editorOpen()) return;
  togglePinId(note.id);
}

function moveNote() {
  const note = activeNote();
  if (!note || !editorOpen()) return;
  commitEditor({ quiet: true });
  const dest = note.section === 'personal' ? 'work' : 'personal';
  if (dest === 'personal' && state.cleanDesk) {
    note.section = dest;
    if (state.activeSection !== 'pinned') {
      state.activeSection = 'work';
      state.activeNoteId = null;
    }
    saveState();
    renderAll();
    toast('Moved to Personal. Clean Desk is concealing it.');
    return;
  }
  note.section = dest;
  toast('Moved to ' + (dest === 'work' ? 'Work' : 'Personal'));
  if (state.activeSection !== 'pinned') state.activeSection = dest;
  saveState();
  renderAll({ reveal: true });
}

function deleteNote() {
  const note = activeNote();
  if (!note) return;
  confirmDialog({
    title: 'Delete note?',
    message: 'This removes the note from its quarter. If it is the last note there, that quarter disappears.',
    action: 'Delete',
    onOk: () => {
      state.notes = state.notes.filter((item) => item.id !== note.id);
      session.notes.delete(note.id);
      const pool = state.activeSection === 'pinned' ? pinnedNotes() : notesIn(state.activeSection);
      const next = pool.find((item) => !noteConcealed(item));
      state.activeNoteId = next ? next.id : null;
      saveState();
      renderAll({ reveal: true });
      toast('Note deleted');
    }
  });
}

function confirmDialog(options) {
  confirmAction = options.onOk;
  $('confirm-title').textContent = options.title;
  $('confirm-message').textContent = options.message;
  $('confirm-ok').textContent = options.action || 'Confirm';
  $('confirm-modal').dataset.open = 'true';
}

function closeConfirm() {
  $('confirm-modal').dataset.open = 'false';
  confirmAction = null;
}

function setCleanDesk(on) {
  if (editorOpen()) commitEditor({ quiet: true });
  state.cleanDesk = on;
  if (on && state.activeSection === 'pinned') {
    const current = activeNote();
    if (!current || current.section === 'personal') {
      const next = pinnedNotes().find((note) => note.section !== 'personal');
      state.activeNoteId = next ? next.id : null;
    }
  } else if (on) {
    const current = activeNote();
    if (!current || current.section === 'personal') {
      state.activeSection = 'work';
      const next = notesIn('work').slice().sort((a, b) => (a.date < b.date ? 1 : -1))[0];
      state.activeNoteId = next ? next.id : null;
    } else {
      state.activeSection = 'work';
    }
  }
  saveState();
  renderAll({ reveal: true });
  toast(on ? 'Clean Desk is on. Personal notes are concealed.' : 'Clean Desk is off.');
}

function startPin(flow) {
  pinFlow = { buffer: '', pin1: '', ...flow };
  paintPin();
  $('pin-modal').dataset.open = 'true';
}

function paintPin() {
  const titles = {
    set: 'Create a PIN',
    confirm: 'Confirm PIN',
    'unlock-note': 'Unlock note',
    'unlock-workspace': 'Unlock workspace',
    verify: 'Enter PIN'
  };
  const messages = {
    set: 'Choose a 4-digit PIN for locks on this device.',
    confirm: 'Enter the same 4 digits again.',
    'unlock-note': 'Enter the PIN to open this note.',
    'unlock-workspace': 'Enter the PIN to open ' + (pinFlow.section === 'work' ? 'Work' : 'Personal') + '.',
    verify: 'Enter the current PIN.'
  };
  $('pin-title').textContent = titles[pinFlow.purpose] || 'Enter PIN';
  $('pin-message').textContent = messages[pinFlow.purpose] || 'Enter the 4-digit PIN.';
  $('pin-dots').querySelectorAll('i').forEach((dot, index) => {
    dot.classList.toggle('on', index < pinFlow.buffer.length);
  });
}

function closePin() {
  pinFlow = null;
  $('pin-modal').dataset.open = 'false';
}

async function submitPin() {
  if (!pinFlow || pinBusy) return;
  pinBusy = true;
  const entered = pinFlow.buffer;
  if (pinFlow.purpose === 'set') {
    pinFlow.pin1 = entered;
    pinFlow.purpose = 'confirm';
    pinFlow.buffer = '';
    pinBusy = false;
    paintPin();
    return;
  }
  if (pinFlow.purpose === 'confirm') {
    if (entered !== pinFlow.pin1) {
      pinFlow.purpose = 'set';
      pinFlow.buffer = '';
      pinBusy = false;
      $('pin-dots').classList.add('shake');
      setTimeout(() => $('pin-dots').classList.remove('shake'), 350);
      toast('Those PINs did not match. Try again.');
      paintPin();
      return;
    }
    state.pinHash = await hashPin(entered);
    const after = pinFlow.after;
    closePin();
    pinBusy = false;
    saveState();
    renderChrome();
    toast('PIN saved');
    if (after) after();
    return;
  }
  const hashed = await hashPin(entered);
  if (!state.pinHash || hashed !== state.pinHash) {
    pinFlow.buffer = '';
    $('pin-dots').classList.add('shake');
    setTimeout(() => $('pin-dots').classList.remove('shake'), 350);
    paintPin();
    toast('Incorrect PIN');
    pinBusy = false;
    return;
  }
  if (pinFlow.purpose === 'unlock-note') session.notes.add(pinFlow.noteId);
  if (pinFlow.purpose === 'unlock-workspace') session.workspaces[pinFlow.section] = true;
  const after = pinFlow.after;
  closePin();
  pinBusy = false;
  if (after) after();
  else renderAll();
}

function onPinDigit(digit) {
  if (!pinFlow || pinBusy || pinFlow.buffer.length >= 4) return;
  pinFlow.buffer += digit;
  paintPin();
  if (pinFlow.buffer.length === 4) submitPin();
}

function lockOrUnlockNote() {
  if (editorOpen()) commitEditor({ quiet: true });
  const note = activeNote();
  if (!note || !editorOpen()) return;
  if (!note.locked) {
    const apply = () => {
      note.locked = true;
      session.notes.delete(note.id);
      saveState();
      renderAll();
      toast('Note locked');
    };
    if (!state.pinHash) startPin({ purpose: 'set', after: apply });
    else apply();
    return;
  }
  startPin({
    purpose: 'verify',
    after: () => {
      note.locked = false;
      session.notes.add(note.id);
      saveState();
      renderAll();
      toast('Lock removed');
    }
  });
}

function toggleWorkspaceLock(section, want) {
  const box = $(section === 'work' ? 'lock-work' : 'lock-personal');
  if (want) {
    const apply = () => {
      state.workspaceLocks[section] = true;
      session.workspaces[section] = false;
      if (activeNote() && activeNote().section === section) state.activeNoteId = null;
      saveState();
      renderAll();
      toast((section === 'work' ? 'Work' : 'Personal') + ' locked');
    };
    if (!state.pinHash) {
      box.checked = false;
      startPin({ purpose: 'set', after: apply });
      return;
    }
    apply();
    return;
  }
  box.checked = true;
  if (!state.pinHash) {
    state.workspaceLocks[section] = false;
    box.checked = false;
    saveState();
    return;
  }
  startPin({
    purpose: 'verify',
    after: () => {
      state.workspaceLocks[section] = false;
      session.workspaces[section] = true;
      saveState();
      renderAll();
      toast((section === 'work' ? 'Work' : 'Personal') + ' unlocked');
    }
  });
}

let editHistory = [];
let editHistoryNoteId = '';
let editHistoryKind = '';
let editHistoryAt = 0;
let editHistoryLock = false;
let editKind = 'type';

function editSnapshot() {
  return { title: $('note-title').value, html: $('note-body').innerHTML };
}

function sameEdit(a, b) {
  return !!a && !!b && a.title === b.title && a.html === b.html;
}

function paintUndo() {
  const button = $('undo-btn');
  if (!button) return;
  button.disabled = editHistory.length < 2;
}

function resetEditHistory() {
  const note = activeNote();
  editHistoryNoteId = note ? note.id : '';
  editHistory = editorOpen() && note ? [editSnapshot()] : [];
  editHistoryKind = '';
  editHistoryAt = 0;
  paintUndo();
}

function rememberEdit() {
  if (editHistoryLock || !editorOpen()) return;
  const note = activeNote();
  if (!note) return;
  if (note.id !== editHistoryNoteId) resetEditHistory();
  const snap = editSnapshot();
  const now = Date.now();
  const burst = editKind === 'type' && editHistoryKind === 'type' && now - editHistoryAt < 700 && editHistory.length > 1;
  if (burst) editHistory[editHistory.length - 1] = snap;
  else if (!sameEdit(editHistory[editHistory.length - 1], snap)) {
    editHistory.push(snap);
    if (editHistory.length > 100) editHistory.shift();
    editHistoryKind = editKind;
  }
  editHistoryAt = now;
  paintUndo();
}

function placeCaretAtEnd(el) {
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  const sel = getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

function undoEdit() {
  if (editHistory.length < 2) return;
  const live = editSnapshot();
  editHistory.pop();
  const prev = editHistory[editHistory.length - 1];
  editHistoryLock = true;
  $('note-title').value = prev.title;
  $('note-body').innerHTML = prev.html;
  editHistoryLock = false;
  if (live.title !== prev.title && live.html === prev.html) $('note-title').focus();
  else {
    $('note-body').focus();
    placeCaretAtEnd($('note-body'));
  }
  if (!applyingRemote) shareDirty = true;
  $('note-body').classList.toggle('is-empty', !plainText($('note-body').innerHTML));
  autosizeTitle();
  scheduleSave();
  paintUndo();
  paintColorMark();
}

function applyCommand(cmd) {
  const body = $('note-body');
  body.focus();
  editKind = 'format';
  editHistoryLock = true;
  if (cmd === 'bold') document.execCommand('bold');
  if (cmd === 'italic') document.execCommand('italic');
  if (cmd === 'underline') {
    document.execCommand('styleWithCSS', false, false);
    document.execCommand('underline');
  }
  if (cmd === 'heading') {
    const block = document.queryCommandValue('formatBlock');
    document.execCommand('formatBlock', false, /h1/i.test(block) ? 'P' : 'H1');
  }
  if (cmd === 'list') document.execCommand('insertUnorderedList');
  if (cmd === 'check') {
    document.execCommand('insertHTML', false, checkList([['List item', false]]));
  }
  editHistoryLock = false;
  rememberEdit();
  editKind = 'type';
  body.classList.toggle('is-empty', !plainText(body.innerHTML));
  scheduleSave();
}

function closeColorPop() {
  $('color-pop').dataset.open = 'false';
  $('color-btn').setAttribute('aria-expanded', 'false');
}

function paintColorMark() {
  let value = '';
  try { value = document.queryCommandValue('foreColor'); } catch (err) { value = ''; }
  const color = safeColor(value);
  $('color-mark').style.background = color || 'var(--ink)';
}

function applyFontColor(color, keepOpen) {
  const body = $('note-body');
  body.focus();
  editKind = 'format';
  editHistoryLock = true;
  document.execCommand('styleWithCSS', false, true);
  const safe = safeColor(color);
  document.execCommand('foreColor', false, safe || 'inherit');
  editHistoryLock = false;
  $('color-mark').style.background = safe || 'var(--ink)';
  rememberEdit();
  editKind = 'type';
  if (!keepOpen) closeColorPop();
  body.classList.toggle('is-empty', !plainText(body.innerHTML));
  scheduleSave();
}

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function addFiles(fileList, forcedType) {
  const note = activeNote();
  if (!note || !editorOpen()) return;
  commitEditor({ quiet: true });
  for (const file of fileList) {
    if (file.size > 1500000) {
      toast(file.name + ' is too large to store on this device.');
      continue;
    }
    const dataUrl = await readFile(file);
    const image = /^image\/(png|jpeg|webp)$/.test(file.type);
    const type = forcedType || (image ? 'image' : 'doc');
    const safe = type === 'doc' ? safeFileUrl(dataUrl) : safeImageUrl(dataUrl);
    if (!safe) {
      toast(file.name + ' is not a supported file.');
      continue;
    }
    note.attachments.push({
      id: uid('att'),
      type,
      name: file.name,
      size: formatBytes(file.size),
      dataUrl: safe,
      ocrText: ''
    });
  }
  note.updatedAt = new Date().toISOString();
  if (saveState()) {
    renderAttachments(note);
    renderList({ preserveScroll: true });
    toast('Attachment added');
  }
}

function attachmentById(note, id) {
  return note.attachments.find((att) => att.id === id) || null;
}

function downloadAttachment(att) {
  const href = att.type === 'doc' ? safeFileUrl(att.dataUrl) : safeImageUrl(att.dataUrl);
  if (!href) return;
  const link = document.createElement('a');
  link.href = href;
  link.download = att.name || 'attachment';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function openLightbox(att) {
  const src = safeImageUrl(att.dataUrl);
  if (!src) return;
  $('lightbox-img').src = src;
  $('lightbox-img').alt = att.name;
  $('lightbox-title').textContent = att.name;
  $('lightbox').dataset.open = 'true';
}

function closeLightbox() {
  $('lightbox').dataset.open = 'false';
  $('lightbox-img').src = '';
}

function stopCamera() {
  if (cameraStream) {
    cameraStream.getTracks().forEach((track) => track.stop());
    cameraStream = null;
  }
}

function setScanFilterButtons() {
  document.querySelectorAll('#scan-preview [data-filter]').forEach((button) => {
    button.classList.toggle('is-on', button.dataset.filter === scanFilter);
  });
}

function drawScan() {
  const canvas = $('scanner-canvas');
  if (!scanImage || !canvas) return;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const scale = Math.min(1, 1100 / scanImage.width);
  canvas.width = Math.max(1, Math.round(scanImage.width * scale));
  canvas.height = Math.max(1, Math.round(scanImage.height * scale));
  ctx.drawImage(scanImage, 0, 0, canvas.width, canvas.height);
  if (scanFilter === 'original') return;
  const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = frame.data;
  for (let i = 0; i < data.length; i += 4) {
    if (scanFilter === 'bw') {
      const y = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const v = y > 168 ? 250 : 28;
      data[i] = data[i + 1] = data[i + 2] = v;
    } else {
      data[i] = Math.max(0, Math.min(255, (data[i] - 128) * 1.28 + 128));
      data[i + 1] = Math.max(0, Math.min(255, (data[i + 1] - 128) * 1.28 + 128));
      data[i + 2] = Math.max(0, Math.min(255, (data[i + 2] - 128) * 1.28 + 128));
    }
  }
  ctx.putImageData(frame, 0, 0);
}

function showScanPreview() {
  $('webcam-wrap').classList.add('hidden');
  $('scan-preview').classList.remove('hidden');
  $('attach-scan').disabled = false;
  setScanFilterButtons();
  drawScan();
}

function loadScanSource(src, options) {
  const image = new Image();
  image.onload = () => {
    scanImage = image;
    scanFilter = 'bw';
    showScanPreview();
    if (options && options.text) {
      $('scan-text').value = options.text;
      $('ocr-status').textContent = 'Sample text is stored for search. Recognize text runs OCR on this page.';
    } else {
      $('scan-text').value = '';
      recognizeScan();
    }
  };
  image.onerror = () => toast('Could not read that image.');
  image.src = src;
}

async function recognizeScan() {
  const token = ++ocrToken;
  const status = $('ocr-status');
  if (!window.Tesseract || typeof window.Tesseract.recognize !== 'function') {
    status.textContent = 'Text recognition is unavailable. You can type the text instead.';
    return;
  }
  status.textContent = 'Reading text…';
  try {
    const url = $('scanner-canvas').toDataURL('image/png');
    const paths = window.FOLIO_TESS || {};
    const options = {
      logger: (message) => {
        if (token !== ocrToken || !message || !message.status) return;
        if (message.status === 'recognizing text' && message.progress) {
          status.textContent = 'Reading text… ' + Math.round(message.progress * 100) + '%';
        }
      }
    };
    if (paths.workerPath) options.workerPath = paths.workerPath;
    if (paths.corePath) options.corePath = paths.corePath;
    if (paths.langPath) options.langPath = paths.langPath;
    const result = await window.Tesseract.recognize(url, 'eng', options);
    if (token !== ocrToken) return;
    const text = (result && result.data && result.data.text ? result.data.text : '').trim();
    if (text) $('scan-text').value = text;
    status.textContent = text ? 'Text stored for search.' : 'No text found. You can type it in.';
  } catch (err) {
    if (token !== ocrToken) return;
    status.textContent = 'Text recognition failed. You can type the text instead.';
  }
}

function openScanner() {
  if (!activeNote() || !editorOpen()) return;
  scanImage = null;
  scanFilter = 'bw';
  $('scan-name').value = 'Scanned Document';
  $('scan-text').value = '';
  $('ocr-status').textContent = '';
  $('scan-preview').classList.add('hidden');
  $('webcam-wrap').classList.add('hidden');
  $('attach-scan').disabled = true;
  $('scanner-modal').dataset.open = 'true';
  refreshIcons($('scanner-modal'));
}

function closeScanner() {
  ocrToken += 1;
  stopCamera();
  $('scanner-modal').dataset.open = 'false';
}

async function startCamera() {
  stopCamera();
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    toast('This browser has no camera access.');
    return;
  }
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    $('webcam').srcObject = cameraStream;
    $('webcam-wrap').classList.remove('hidden');
    $('scan-preview').classList.add('hidden');
  } catch (err) {
    toast('Camera permission was blocked.');
  }
}

function captureFrame() {
  const video = $('webcam');
  if (!video.videoWidth) return;
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext('2d').drawImage(video, 0, 0);
  stopCamera();
  loadScanSource(canvas.toDataURL('image/jpeg', 0.92));
}

function attachScan() {
  const note = activeNote();
  if (!note || !scanImage) return;
  const canvas = $('scanner-canvas');
  const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
  const name = ($('scan-name').value.trim() || 'Scanned Document').replace(/[^\w .\-()]+/g, '') + '.jpg';
  note.attachments.push({
    id: uid('att'),
    type: 'scan',
    name,
    size: formatBytes(Math.round((dataUrl.length - 'data:image/jpeg;base64,'.length) * 0.75)),
    dataUrl,
    ocrText: $('scan-text').value.trim()
  });
  note.updatedAt = new Date().toISOString();
  closeScanner();
  if (saveState()) {
    renderEditor();
    renderList({ preserveScroll: true });
    toast('Scanned document attached');
  }
}

function syncThemeIcon() {
  const dark = document.documentElement.classList.contains('dark');
  $('theme-btn').innerHTML = '<i data-lucide="' + (dark ? 'sun' : 'moon') + '" class="w-5 h-5"></i>';
  refreshIcons($('theme-btn'));
}

function toggleTheme() {
  const dark = !document.documentElement.classList.contains('dark');
  document.documentElement.classList.toggle('dark', dark);
  localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#141413' : '#FAF9F6');
  syncThemeIcon();
}

function syncShortcutHint() {
  const apple = /Mac|iPhone|iPad/.test(navigator.platform || '') || /Mac/.test(navigator.userAgent);
  $('search-kbd').textContent = apple ? '⌘K' : 'Ctrl K';
}

function onSearchInput() {
  state.searchQuery = $('search-input').value;
  renderChrome();
  renderList();
}

function wireEvents() {
  $('search-input').addEventListener('input', onSearchInput);
  $('clear-search').addEventListener('click', () => {
    state.searchQuery = '';
    $('search-input').value = '';
    renderAll();
    $('search-input').focus();
  });
  $('search-filters').addEventListener('click', (event) => {
    const pill = event.target.closest('[data-scope]');
    if (!pill) return;
    state.searchScope = pill.dataset.scope;
    renderChrome();
    renderList();
  });
  $('tab-personal').addEventListener('click', () => setSection('personal'));
  $('tab-work').addEventListener('click', () => setSection('work'));
  $('tab-pinned').addEventListener('click', () => setSection('pinned'));
  $('new-note-btn').addEventListener('click', createNote);
  $('notes-scroll').addEventListener('click', (event) => {
    const yearBtn = event.target.closest('[data-year]');
    if (yearBtn) {
      const key = state.activeSection + ':' + yearBtn.dataset.year;
      if (openFolds.years.has(key)) openFolds.years.delete(key);
      else openFolds.years.add(key);
      renderList({ preserveScroll: true });
      return;
    }
    const quarterBtn = event.target.closest('[data-quarter]');
    if (quarterBtn) {
      const key = state.activeSection + ':' + quarterBtn.dataset.quarter;
      if (openFolds.quarters.has(key)) openFolds.quarters.delete(key);
      else openFolds.quarters.add(key);
      renderList({ preserveScroll: true });
      return;
    }
    const pinBtn = event.target.closest('[data-pin]');
    if (pinBtn) {
      togglePinId(pinBtn.dataset.pin);
      return;
    }
    const card = event.target.closest('.note-card');
    if (!card) return;
    openNote(card.dataset.id);
  });
  $('back-btn').addEventListener('click', showSidebar);
  $('mobile-menu-btn').addEventListener('click', () => {
    $('sidebar').classList.toggle('is-hidden');
  });
  $('note-title').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') event.preventDefault();
  });
  $('note-title').addEventListener('input', () => {
    if (!applyingRemote) shareDirty = true;
    rememberEdit();
    autosizeTitle();
    scheduleSave();
  });
  $('note-body').addEventListener('input', () => {
    if (!applyingRemote) shareDirty = true;
    rememberEdit();
    $('note-body').classList.toggle('is-empty', !plainText($('note-body').innerHTML));
    scheduleSave();
  });
  $('note-body').addEventListener('mousedown', (event) => {
    const box = event.target.closest('.check');
    if (!box || !$('note-body').contains(box)) return;
    event.preventDefault();
    const item = box.closest('li');
    if (!item) return;
    item.setAttribute('data-checked', item.getAttribute('data-checked') === 'true' ? 'false' : 'true');
    editKind = 'format';
    rememberEdit();
    editKind = 'type';
    scheduleSave();
  });
  $('note-body').addEventListener('paste', (event) => {
    event.preventDefault();
    const text = (event.clipboardData && event.clipboardData.getData('text/plain')) || '';
    editKind = 'format';
    editHistoryLock = true;
    document.execCommand('insertText', false, text);
    editHistoryLock = false;
    rememberEdit();
    editKind = 'type';
    scheduleSave();
  });
  $('note-date').addEventListener('change', () => commitEditor());
  document.querySelector('#editor-wrap').addEventListener('mousedown', (event) => {
    if (event.target.closest('[data-cmd], #color-btn, [data-color], #undo-btn')) event.preventDefault();
  });
  document.querySelectorAll('[data-cmd]').forEach((button) => {
    button.addEventListener('click', () => applyCommand(button.dataset.cmd));
  });
  $('undo-btn').addEventListener('click', undoEdit);
  $('color-btn').addEventListener('click', () => {
    const open = $('color-pop').dataset.open !== 'true';
    $('color-pop').dataset.open = open ? 'true' : 'false';
    $('color-btn').setAttribute('aria-expanded', String(open));
    refreshIcons($('color-pop'));
  });
  $('color-pop').addEventListener('click', (event) => {
    const swatch = event.target.closest('[data-color]');
    if (!swatch) return;
    applyFontColor(swatch.dataset.color);
  });
  $('font-color-input').addEventListener('input', () => applyFontColor($('font-color-input').value, true));
  document.addEventListener('click', (event) => {
    if (!event.target.closest('.color-menu')) closeColorPop();
  });
  $('note-body').addEventListener('keyup', paintColorMark);
  $('note-body').addEventListener('mouseup', paintColorMark);
  $('pin-btn').addEventListener('click', togglePin);
  $('move-btn').addEventListener('click', moveNote);
  $('delete-btn').addEventListener('click', deleteNote);
  $('lock-note-btn').addEventListener('click', lockOrUnlockNote);
  $('unlock-note-btn').addEventListener('click', () => {
    const note = activeNote();
    if (!note) return;
    if (workspaceLocked(note.section)) {
      startPin({ purpose: 'unlock-workspace', section: note.section, after: () => openNote(note.id) });
      return;
    }
    startPin({ purpose: 'unlock-note', noteId: note.id, after: () => openNote(note.id) });
  });
  $('unlock-workspace-btn').addEventListener('click', () => {
    startPin({ purpose: 'unlock-workspace', section: state.activeSection, after: () => renderAll({ reveal: true }) });
  });
  $('add-photo-btn').addEventListener('click', () => $('photo-input').click());
  $('add-file-btn').addEventListener('click', () => $('file-input').click());
  $('photo-input').addEventListener('change', (event) => {
    addFiles(event.target.files);
    event.target.value = '';
  });
  $('file-input').addEventListener('change', (event) => {
    addFiles(event.target.files, 'doc');
    event.target.value = '';
  });
  $('attachments').addEventListener('click', (event) => {
    const note = activeNote();
    if (!note) return;
    const preview = event.target.closest('[data-preview]');
    const download = event.target.closest('[data-download]');
    const remove = event.target.closest('[data-remove]');
    if (preview) openLightbox(attachmentById(note, preview.dataset.preview));
    if (download) downloadAttachment(attachmentById(note, download.dataset.download));
    if (remove) {
      note.attachments = note.attachments.filter((att) => att.id !== remove.dataset.remove);
      note.updatedAt = new Date().toISOString();
      saveState();
      renderAttachments(note);
      renderList({ preserveScroll: true });
    }
  });
  $('attachments').addEventListener('change', (event) => {
    const field = event.target.closest('[data-ocr]');
    const note = activeNote();
    if (!field || !note) return;
    const att = attachmentById(note, field.dataset.ocr);
    if (!att) return;
    att.ocrText = field.value;
    note.updatedAt = new Date().toISOString();
    saveState();
  });
  $('scan-btn').addEventListener('click', openScanner);
  $('close-scanner').addEventListener('click', closeScanner);
  $('cancel-scan').addEventListener('click', closeScanner);
  $('scan-upload-btn').addEventListener('click', () => $('scan-input').click());
  $('scan-input').addEventListener('change', (event) => {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => loadScanSource(String(reader.result || ''));
    reader.readAsDataURL(file);
  });
  $('scan-camera-btn').addEventListener('click', startCamera);
  $('capture-btn').addEventListener('click', captureFrame);
  $('scan-preview').addEventListener('click', (event) => {
    const button = event.target.closest('[data-filter]');
    if (!button) return;
    scanFilter = button.dataset.filter;
    setScanFilterButtons();
    drawScan();
  });
  $('ocr-btn').addEventListener('click', recognizeScan);
  $('attach-scan').addEventListener('click', attachScan);
  $('close-lightbox').addEventListener('click', closeLightbox);
  $('lightbox').addEventListener('click', (event) => {
    if (event.target === $('lightbox')) closeLightbox();
  });
  $('confirm-cancel').addEventListener('click', closeConfirm);
  $('confirm-ok').addEventListener('click', () => {
    const action = confirmAction;
    closeConfirm();
    if (action) action();
  });
  $('pin-pad').addEventListener('click', (event) => {
    const digit = event.target.closest('[data-digit]');
    if (digit) onPinDigit(digit.dataset.digit);
  });
  $('pin-back').addEventListener('click', () => {
    if (!pinFlow) return;
    pinFlow.buffer = pinFlow.buffer.slice(0, -1);
    paintPin();
  });
  $('pin-cancel').addEventListener('click', () => {
    closePin();
    renderChrome();
  });
  $('clean-desk-btn').addEventListener('click', () => setCleanDesk(!state.cleanDesk));
  $('theme-btn').addEventListener('click', toggleTheme);
  $('settings-btn').addEventListener('click', () => {
    renderChrome();
    $('share-origin').value = localStorage.getItem(SHARE_ORIGIN_KEY) || '';
    $('settings-modal').dataset.open = 'true';
    refreshIcons($('settings-modal'));
  });
  $('share-origin').addEventListener('change', () => {
    const value = $('share-origin').value.trim().replace(/\/$/, '');
    if (value && !/^https:\/\/[^\s/]+$/i.test(value)) {
      toast('Enter a website address that starts with https');
      return;
    }
    localStorage.setItem(SHARE_ORIGIN_KEY, value);
    toast(value ? 'Share server saved' : 'Share server cleared');
  });
  $('privacy-btn').addEventListener('click', () => { location.href = 'privacy.html'; });
  $('share-btn').addEventListener('click', () => { openShareModal().catch(() => toast('Could not prepare a share link.')); });
  $('stop-share').addEventListener('click', () => { stopShare().catch(() => toast('Could not stop sharing.')); });
  $('share-care').addEventListener('click', (event) => {
    const button = event.target.closest('[data-report]');
    if (!button) return;
    reportShare(button.dataset.report).catch(() => toast('Could not send the report.'));
  });
  $('close-share').addEventListener('click', () => { $('share-modal').dataset.open = 'false'; });
  $('share-use-theirs').addEventListener('click', () => {
    const note = activeNote();
    if (!note || !pendingRemote) return;
    applyRemote(note, pendingRemote);
    toast('Loaded the newer shared version');
  });
  $('share-platforms').addEventListener('click', (event) => {
    const button = event.target.closest('[data-share]');
    if (!button) return;
    if (button.dataset.share === 'copy') {
      event.preventDefault();
      copyShareText();
    }
    if (button.dataset.share === 'native') {
      event.preventDefault();
      nativeShare();
    }
  });
  $('close-settings').addEventListener('click', () => { $('settings-modal').dataset.open = 'false'; });
  $('set-pin-btn').addEventListener('click', () => {
    $('settings-modal').dataset.open = 'false';
    if (state.pinHash) startPin({ purpose: 'verify', after: () => startPin({ purpose: 'set' }) });
    else startPin({ purpose: 'set' });
  });
  $('remove-pin-btn').addEventListener('click', () => {
    $('settings-modal').dataset.open = 'false';
    startPin({
      purpose: 'verify',
      after: () => {
        state.pinHash = null;
        state.workspaceLocks = { personal: false, work: false };
        state.notes.forEach((note) => { note.locked = false; });
        session.notes.clear();
        session.workspaces.personal = false;
        session.workspaces.work = false;
        saveState();
        renderAll();
        toast('PIN removed');
      }
    });
  });
  $('lock-personal').addEventListener('change', (event) => toggleWorkspaceLock('personal', event.target.checked));
  $('lock-work').addEventListener('change', (event) => toggleWorkspaceLock('work', event.target.checked));
  document.addEventListener('keydown', (event) => {
    const command = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k';
    if (command) {
      event.preventDefault();
      $('search-input').focus();
      $('search-input').select();
      return;
    }
    if (event.key !== 'Escape') return;
    if ($('color-pop').dataset.open === 'true') { closeColorPop(); return; }
    if ($('pin-modal').dataset.open === 'true') { closePin(); renderChrome(); return; }
    if ($('share-modal').dataset.open === 'true') { $('share-modal').dataset.open = 'false'; return; }
    if ($('settings-modal').dataset.open === 'true') { $('settings-modal').dataset.open = 'false'; return; }
    if ($('confirm-modal').dataset.open === 'true') { closeConfirm(); return; }
    if ($('lightbox').dataset.open === 'true') { closeLightbox(); return; }
    if ($('scanner-modal').dataset.open === 'true') { closeScanner(); return; }
    if (state.searchQuery) {
      state.searchQuery = '';
      $('search-input').value = '';
      renderAll();
    }
  });
  window.addEventListener('resize', () => {
    if (window.innerWidth >= 768) $('sidebar').classList.remove('is-hidden');
    else if ($('editor-wrap').dataset.open === 'true' || $('note-gate').dataset.open === 'true') $('sidebar').classList.add('is-hidden');
  });
  window.addEventListener('pagehide', stopCamera);
}

const SHARE_ORIGIN_KEY = 'folio_share_origin_v1';
const AUTHOR_KEY = 'folio_author_v1';
let applyingRemote = false;
let shareDirty = false;
let pendingRemote = null;
let shareTimer = null;
let shareChain = Promise.resolve();
let sharePushing = false;
let pollTimer = null;
let pollToken = '';

function shareOrigin() {
  const page = (location.protocol === 'http:' || location.protocol === 'https:') ? location.origin : '';
  let host = '';
  try { host = page ? new URL(page).hostname : ''; } catch (err) {}
  if (host === 'localhost') {
    try {
      const saved = (localStorage.getItem(SHARE_ORIGIN_KEY) || '').trim().replace(/\/$/, '');
      if (/^https:\/\/[^\s/]+$/i.test(saved)) return saved;
    } catch (err) {}
  }
  return page;
}

function shareAuthor() {
  const typed = ($('share-author') && $('share-author').value.trim()) || '';
  if (typed) {
    try { localStorage.setItem(AUTHOR_KEY, typed.slice(0, 40)); } catch (err) {}
    return typed.slice(0, 40);
  }
  try { return (localStorage.getItem(AUTHOR_KEY) || 'Someone').slice(0, 40) || 'Someone'; } catch (err) { return 'Someone'; }
}

function shareHeaders() {
  return { 'content-type': 'application/json', 'x-folio-share': '1' };
}

function shareTokenFromLocation() {
  const path = /^\/share\/([A-Za-z0-9_-]{20,80})\/?$/.exec(location.pathname);
  if (path) return path[1];
  const query = new URLSearchParams(location.search).get('share') || '';
  return /^[A-Za-z0-9_-]{20,80}$/.test(query) ? query : '';
}

function plainShareText(note) {
  const body = plainText(note.bodyHtml);
  return (note.title.trim() || 'Untitled') + (body ? '\n\n' + body : '');
}

function renderShareLive(note, conflict) {
  const banner = $('share-live');
  if (!note || !note.shareToken || $('editor-wrap').dataset.open !== 'true') {
    banner.dataset.open = 'false';
    return;
  }
  banner.dataset.open = 'true';
  const who = note.shareUpdatedBy ? ' Last edit by ' + note.shareUpdatedBy + '.' : '';
  $('share-live-copy').textContent = conflict
    ? 'A newer version was saved by someone else.'
    : 'Shared. Anyone with the link can update this note.' + who;
  $('share-use-theirs').hidden = !conflict;
}

function startSharePoll() {
  const note = activeNote();
  const token = note && note.shareToken ? note.shareToken : '';
  if (token === pollToken) return;
  pollToken = token;
  clearInterval(pollTimer);
  pollTimer = null;
  if (!token) return;
  pollTimer = setInterval(() => { pullShare().catch(() => {}); }, 2500);
}

function applyRemote(note, remote) {
  applyingRemote = true;
  note.title = String(remote.title || '');
  note.bodyHtml = sanitizeHtml(remote.bodyHtml || '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(remote.date)) note.date = remote.date;
  if (remote.section === 'work' || remote.section === 'personal') note.section = remote.section;
  note.shareToken = remote.token || note.shareToken;
  note.shareRevision = Number(remote.revision) || note.shareRevision;
  note.shareUpdatedBy = remote.updatedBy || 'Someone';
  note.updatedAt = remote.updatedAt || new Date().toISOString();
  shareDirty = false;
  pendingRemote = null;
  saveState();
  revealFold(note);
  if (activeNote() && activeNote().id === note.id) {
    if (state.activeSection !== 'pinned') state.activeSection = note.section;
    $('note-title').value = note.title;
    autosizeTitle();
    $('note-date').value = note.date;
    $('note-body').innerHTML = note.bodyHtml;
    $('note-body').classList.toggle('is-empty', !plainText(note.bodyHtml));
    resetEditHistory();
    $('quarter-label').textContent = quarterInfo(note.date).label;
  }
  applyingRemote = false;
  renderList({ preserveScroll: true });
  renderShareLive(note, false);
}

async function pullShare() {
  const note = activeNote();
  if (!note || !note.shareToken || sharePushing || applyingRemote) return;
  const origin = shareOrigin();
  if (!origin) return;
  const res = await fetch(origin + '/api/shares/' + note.shareToken, { headers: shareHeaders(), cache: 'no-store' });
  if (!res.ok) return;
  const remote = await res.json();
  note.shareUpdatedBy = remote.updatedBy || note.shareUpdatedBy;
  if (remote.revision === note.shareRevision) {
    renderShareLive(note, false);
    return;
  }
  if (shareDirty) {
    pendingRemote = remote;
    renderShareLive(note, true);
    return;
  }
  applyRemote(note, remote);
}

function scheduleSharePush() {
  clearTimeout(shareTimer);
  shareTimer = setTimeout(() => {
    shareChain = shareChain.then(() => pushShare()).catch(() => {});
  }, 600);
}

async function pushShare() {
  const note = activeNote();
  if (!note || !note.shareToken || !shareDirty) return;
  const origin = shareOrigin();
  if (!origin) return;
  const sent = {
    title: note.title,
    bodyHtml: note.bodyHtml,
    date: note.date,
    section: note.section,
    revision: note.shareRevision,
    author: shareAuthor()
  };
  sharePushing = true;
  try {
    const res = await fetch(origin + '/api/shares/' + note.shareToken, {
      method: 'PUT',
      headers: shareHeaders(),
      body: JSON.stringify(sent)
    });
    if (res.status === 409) {
      const data = await res.json();
      pendingRemote = data.note;
      renderShareLive(note, true);
      return;
    }
    if (!res.ok) return;
    const data = await res.json();
    note.shareRevision = data.revision;
    note.shareUpdatedBy = data.updatedBy || sent.author;
    if (note.title === sent.title && note.bodyHtml === sent.bodyHtml && note.date === sent.date) shareDirty = false;
    saveState();
    renderShareLive(note, false);
    if (shareDirty) scheduleSharePush();
  } finally {
    sharePushing = false;
  }
}

async function ensureShare(note) {
  if (note.shareToken) return note.shareToken;
  const origin = shareOrigin();
  if (!origin) throw new Error('no-origin');
  const res = await fetch(origin + '/api/shares', {
    method: 'POST',
    headers: shareHeaders(),
    body: JSON.stringify({
      title: note.title,
      bodyHtml: note.bodyHtml,
      date: note.date,
      section: note.section,
      author: shareAuthor()
    })
  });
  if (!res.ok) throw new Error('create-failed');
  const data = await res.json();
  note.shareToken = data.token;
  note.shareRevision = data.revision || 1;
  note.shareUpdatedBy = shareAuthor();
  shareDirty = false;
  saveState();
  renderList({ preserveScroll: true });
  renderShareLive(note, false);
  startSharePoll();
  return data.token;
}

function shareMessage(note, link) {
  const text = plainShareText(note);
  return link ? text + '\n\n' + link : text;
}

function paintSharePlatforms(note, link) {
  const message = shareMessage(note, link);
  const encoded = encodeURIComponent(message);
  const title = encodeURIComponent(note.title.trim() || 'Note Sync');
  const items = [
    ['copy', 'Copy', ''],
    ['whatsapp', 'WhatsApp', 'https://wa.me/?text=' + encoded],
    ['telegram', 'Telegram', link ? 'https://t.me/share/url?url=' + encodeURIComponent(link) + '&text=' + title : 'https://t.me/share/url?url=&text=' + encoded],
    ['email', 'Email', 'mailto:?subject=' + title + '&body=' + encoded],
    ['messages', 'Messages', 'sms:?&body=' + encoded],
    ['x', 'X', 'https://twitter.com/intent/tweet?text=' + encoded]
  ];
  let html = items.map(([id, label, href]) => {
    if (id === 'copy') return '<button type="button" data-share="copy">Copy</button>';
    return '<a data-share="' + id + '" href="' + href + '" target="_blank" rel="noopener noreferrer">' + label + '</a>';
  }).join('');
  if (navigator.share) html += '<button type="button" data-share="native">Other apps</button>';
  $('share-platforms').innerHTML = html;
}

async function copyShareText() {
  const text = $('share-link').value || '';
  try {
    await navigator.clipboard.writeText(text);
    toast('Link copied');
  } catch (err) {
    $('share-link').focus();
    $('share-link').select();
    toast('Select the link to copy it');
  }
}

async function stopShare() {
  const note = activeNote();
  if (!note || !note.shareToken) return;
  const origin = shareOrigin();
  if (!origin) throw new Error('no-origin');
  const res = await fetch(origin + '/api/shares/' + note.shareToken, { method: 'DELETE', headers: shareHeaders() });
  if (!res.ok && res.status !== 404) throw new Error('stop-failed');
  note.shareToken = null;
  note.shareRevision = 0;
  note.shareUpdatedBy = '';
  shareDirty = false;
  pendingRemote = null;
  saveState();
  renderList({ preserveScroll: true });
  renderShareLive(note, false);
  startSharePoll();
  $('share-modal').dataset.open = 'false';
  toast('Sharing stopped');
}

async function reportShare(reason) {
  const note = activeNote();
  if (!note || !note.shareToken) {
    toast('Share the note before reporting it.');
    return;
  }
  const origin = shareOrigin();
  if (!origin) throw new Error('no-origin');
  const res = await fetch(origin + '/api/shares/' + note.shareToken + '/report', {
    method: 'POST',
    headers: shareHeaders(),
    body: JSON.stringify({ reason })
  });
  if (!res.ok) throw new Error('report-failed');
  toast('Report sent');
}

function nativeShare() {
  const note = activeNote();
  if (!note || !navigator.share) return;
  const link = $('share-link').value;
  navigator.share({ title: note.title.trim() || 'Note Sync', text: plainShareText(note), url: link || undefined }).catch(() => {});
}

async function openShareModal() {
  const note = activeNote();
  if (!note) return;
  $('share-author').value = shareAuthor() === 'Someone' ? '' : shareAuthor();
  $('share-status').textContent = 'Preparing a link…';
  $('share-link').value = '';
  $('share-platforms').innerHTML = '';
  $('share-care').hidden = true;
  $('share-modal').dataset.open = 'true';
  refreshIcons($('share-modal'));
  try {
    const token = await ensureShare(note);
    const link = shareOrigin() + '/index.html?share=' + token;
    $('share-link').value = link;
    $('share-status').textContent = 'This link stays up to date when anyone saves.';
    $('share-care').hidden = false;
    paintSharePlatforms(note, link);
  } catch (err) {
    const text = plainShareText(note);
    $('share-link').value = text;
    $('share-status').textContent = 'The share server is not reachable, so these apps send the note text. Open Note Sync on its website for a live link.';
    paintSharePlatforms(note, '');
    $('share-care').hidden = true;
  }
}

async function openSharedFromLocation() {
  const token = shareTokenFromLocation();
  if (!token) return;
  try {
    const origin = shareOrigin();
    const res = await fetch(origin + '/api/shares/' + token, { headers: shareHeaders(), cache: 'no-store' });
    if (!res.ok) {
      toast('This shared note is unavailable.');
      return;
    }
    const remote = await res.json();
    let note = state.notes.find((item) => item.shareToken === remote.token);
    if (!note) {
      note = sanitizeNote({
        section: remote.section,
        title: remote.title,
        bodyHtml: remote.bodyHtml,
        date: remote.date,
        updatedAt: remote.updatedAt,
        shareToken: remote.token,
        shareRevision: remote.revision
      });
      state.notes.unshift(note);
    }
    state.activeNoteId = note.id;
    state.activeSection = note.section;
    applyRemote(note, remote);
    renderAll({ reveal: true });
    if (window.innerWidth < 768) $('sidebar').classList.add('is-hidden');
  } catch (err) {
    toast('Could not open the shared note.');
  }
}

function boot() {
  if (booted) return;
  booted = true;
  syncShortcutHint();
  loadState();
  saveState();
  wireEvents();
  renderAll({ reveal: true });
  refreshIcons(document);
  syncThemeIcon();
  if (window.innerWidth < 768) showSidebar();
  openSharedFromLocation();
}

document.addEventListener('DOMContentLoaded', boot);
if (document.readyState !== 'loading') boot();
