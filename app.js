'use strict';

// Folio — Personal and Work notes, grouped by calendar quarter.

const STORAGE_KEY = 'folio_dual_notes_v1';
const THEME_KEY = 'folio_theme_v1';

const appState = {
  notes: [],
  activeSection: 'personal',
  activeNoteId: null,
  searchQuery: ''
};

let scannerSourceImage = null;
let currentScanFilter = 'bw';
let activeWebcamStream = null;
let confirmCallback = null;
let toastTimer = null;
let booted = false;

function uid(prefix) {
  return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

function escapeHTML(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeXML(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeImageUrl(url) {
  return typeof url === 'string' && /^data:image\/[a-zA-Z0-9.+-]+;/.test(url) ? url : '';
}

function safeFileUrl(url) {
  return typeof url === 'string' && /^data:(application|text|image)\//.test(url) ? url : '';
}

function createSampleGraphicURI(type, label, sublabel) {
  const safeLabel = escapeXML(label);
  const safeSub = escapeXML(sublabel);
  const svg = type === 'scan'
    ? `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="420" viewBox="0 0 600 420">
        <rect width="600" height="420" fill="#FAF9F6"/>
        <rect x="24" y="24" width="552" height="372" fill="none" stroke="#171614" stroke-width="2"/>
        <text x="48" y="68" font-family="monospace" font-size="20" font-weight="bold" fill="#171614">${safeLabel}</text>
        <text x="48" y="94" font-family="monospace" font-size="13" fill="#5C584F">${safeSub}</text>
        <line x1="48" y1="112" x2="552" y2="112" stroke="#171614" stroke-width="1.5"/>
        <rect x="48" y="132" width="320" height="10" fill="#262420"/>
        <rect x="48" y="156" width="460" height="8" fill="#5C584F"/>
        <rect x="48" y="176" width="410" height="8" fill="#5C584F"/>
        <rect x="48" y="212" width="240" height="10" fill="#262420"/>
        <rect x="48" y="236" width="480" height="8" fill="#5C584F"/>
        <rect x="48" y="256" width="390" height="8" fill="#5C584F"/>
        <line x1="48" y1="310" x2="552" y2="310" stroke="#171614" stroke-dasharray="6,4" stroke-width="1"/>
        <text x="48" y="345" font-family="monospace" font-size="14" font-weight="bold" fill="#171614">VERIFIED SCAN • HIGH CONTRAST</text>
      </svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400">
        <defs>
          <linearGradient id="g1" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#E2DFD7"/>
            <stop offset="100%" stop-color="#A6A195"/>
          </linearGradient>
        </defs>
        <rect width="600" height="400" fill="url(#g1)"/>
        <circle cx="460" cy="110" r="46" fill="#FAF9F6" opacity="0.8"/>
        <polygon points="0,400 190,190 360,340 460,240 600,400" fill="#5C584F" opacity="0.65"/>
        <polygon points="120,400 320,210 540,400" fill="#3E3B35" opacity="0.8"/>
        <text x="32" y="52" font-family="sans-serif" font-size="18" font-weight="600" fill="#262420">${safeLabel}</text>
        <text x="32" y="76" font-family="sans-serif" font-size="13" fill="#3E3B35">${safeSub}</text>
      </svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

function getDefaultSampleNotes() {
  return [
    {
      id: 'note-p-1',
      section: 'personal',
      title: 'December Trip & Abuja Weekend Packing List',
      body: 'Confirmed flights for the mid-December break. Need to pack light neutral layers, camera charger, and print out the hotel reservation.\n\nEssentials:\n• Passport & ID card\n• Kindle + noise-canceling headphones\n• Prescription sunglasses\n• Portable power bank',
      date: '2026-12-03',
      updatedAt: '2026-12-03T16:40:00Z',
      attachments: [
        {
          id: 'att-1',
          type: 'scan',
          name: 'Flight_Itinerary_Scan.png',
          size: '412 KB',
          dataUrl: createSampleGraphicURI('scan', 'BOARDING & ITINERARY RECEIPT', 'REF: ABV-8842 • DEC 2026')
        }
      ]
    },
    {
      id: 'note-p-2',
      section: 'personal',
      title: 'Living Room Minimalist Shelving & Lighting Ideas',
      body: 'Looking at warm oak floating shelves paired with soft alabaster linen lampshades. Keep the color palette grounded in stone and muted charcoal tones.',
      date: '2026-10-18',
      updatedAt: '2026-10-18T11:15:00Z',
      attachments: [
        {
          id: 'att-2',
          type: 'image',
          name: 'Palette_Moodboard.png',
          size: '680 KB',
          dataUrl: createSampleGraphicURI('image', 'Warm Stone & Slate Palette', 'Interior Reference • Oct 2026')
        }
      ]
    },
    {
      id: 'note-p-3',
      section: 'personal',
      title: 'Q3 Reading Reflections & Book Notes',
      body: 'Finished "The Creative Act" and started "Thinking in Systems". Key takeaway: establish calm daily rhythms rather than relying on sporadic bursts of motivation.',
      date: '2026-08-22',
      updatedAt: '2026-08-22T19:05:00Z',
      attachments: []
    },
    {
      id: 'note-p-4',
      section: 'personal',
      title: 'Annual Health Checkup & Lab Summary',
      body: 'All routine markers look great. Next follow-up scheduled in 12 months. Keep up morning walks and hydration targets.',
      date: '2026-02-14',
      updatedAt: '2026-02-14T09:30:00Z',
      attachments: []
    },
    {
      id: 'note-w-1',
      section: 'work',
      title: 'Q4 Product Roadmap & Year-End Release Review',
      body: 'Final sprint freeze is set for December 15. Cross-functional sync with design and engineering confirmed that global search latency is down by 42%.\n\nAction Items:\n1. Finalize release notes with product marketing\n2. Sign off on enterprise security audit\n3. Prepare Q1 2027 OKR draft deck',
      date: '2026-12-04',
      updatedAt: '2026-12-04T10:15:00Z',
      attachments: [
        {
          id: 'att-w-1',
          type: 'doc',
          name: 'Q4_Architecture_Signoff.pdf',
          size: '1.4 MB',
          dataUrl: ''
        }
      ]
    },
    {
      id: 'note-w-2',
      section: 'work',
      title: 'Vendor Contract & Signed NDA (Acme Cloud)',
      body: 'Scanned the countersigned mutual NDA and annual SLA agreement. Finance has approved the Q4 invoice allocation.',
      date: '2026-11-09',
      updatedAt: '2026-11-09T14:20:00Z',
      attachments: [
        {
          id: 'att-w-2',
          type: 'scan',
          name: 'Signed_NDA_Page1.png',
          size: '530 KB',
          dataUrl: createSampleGraphicURI('scan', 'MUTUAL NON-DISCLOSURE AGREEMENT', 'EXECUTED COPY • NOV 2026')
        }
      ]
    },
    {
      id: 'note-w-3',
      section: 'work',
      title: 'Q3 User Research Synthesis — Enterprise Workflows',
      body: 'Interviewed 18 power users across operations and strategy teams. Top request: strict separation between personal scratchpads and formal work deliverables while keeping unified search.',
      date: '2026-09-12',
      updatedAt: '2026-09-12T15:50:00Z',
      attachments: []
    }
  ];
}

function getTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + d;
}

function getQuarterInfo(dateStr) {
  const parts = String(dateStr || '').split('-');
  let year = parseInt(parts[0], 10);
  let month = parseInt(parts[1], 10);
  if (!year || !month || month < 1 || month > 12) {
    const today = getTodayISO().split('-');
    year = parseInt(today[0], 10);
    month = parseInt(today[1], 10);
  }
  const quarter = Math.ceil(month / 3);
  return {
    label: 'Q' + quarter + ' ' + year,
    year: year,
    quarter: quarter,
    sortKey: year * 10 + quarter
  };
}

function formatDisplayDate(dateStr) {
  if (!dateStr) return '';
  const parts = dateStr.split('-').map(Number);
  const y = parts[0];
  const m = parts[1];
  const d = parts[2];
  if (!y || !m || !d) return '';
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
}

function formatShortDate(dateStr) {
  if (!dateStr) return '';
  const parts = dateStr.split('-').map(Number);
  const y = parts[0];
  const m = parts[1];
  const d = parts[2];
  if (!y || !m || !d) return '';
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric'
  });
}

function byDateDesc(a, b) {
  return String(b.date || '').localeCompare(String(a.date || ''));
}

function dateSearchText(dateStr) {
  if (!dateStr) return '';
  const parts = String(dateStr).split('-').map(Number);
  const year = parts[0];
  const month = parts[1];
  const day = parts[2];
  if (!year || !month || !day) return String(dateStr);
  const dateObj = new Date(year, month - 1, day);
  return [
    dateStr,
    dateObj.toLocaleDateString('en-US', { month: 'long' }),
    dateObj.toLocaleDateString('en-US', { month: 'short' }),
    String(day),
    String(year)
  ].join(' ');
}

function sectionName(section) {
  return section === 'work' ? 'Work' : 'Personal';
}

function activeNote() {
  return appState.notes.find(function (note) { return note.id === appState.activeNoteId; }) || null;
}

function sanitizeAttachment(att) {
  if (!att || typeof att !== 'object') return null;
  const type = att.type === 'scan' || att.type === 'image' || att.type === 'doc' ? att.type : 'doc';
  return {
    id: String(att.id || uid('att')),
    type: type,
    name: typeof att.name === 'string' && att.name.trim() ? att.name : 'Attachment',
    size: typeof att.size === 'string' ? att.size : '',
    dataUrl: typeof att.dataUrl === 'string' ? att.dataUrl : ''
  };
}

function sanitizeNote(note) {
  if (!note || typeof note !== 'object') return null;
  const section = note.section === 'work' ? 'work' : 'personal';
  const attachments = Array.isArray(note.attachments)
    ? note.attachments.map(sanitizeAttachment).filter(Boolean)
    : [];
  return {
    id: String(note.id || uid('note')),
    section: section,
    title: typeof note.title === 'string' ? note.title : '',
    body: typeof note.body === 'string' ? note.body : '',
    date: typeof note.date === 'string' && note.date ? note.date : getTodayISO(),
    updatedAt: typeof note.updatedAt === 'string' ? note.updatedAt : new Date().toISOString(),
    attachments: attachments
  };
}

function loadState() {
  let stored = null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) stored = JSON.parse(raw);
  } catch (err) {
    console.error('Failed to load state:', err);
    stored = null;
  }

  if (stored && Array.isArray(stored.notes)) {
    appState.notes = stored.notes.map(sanitizeNote).filter(Boolean);
    appState.activeSection = stored.activeSection === 'work' ? 'work' : 'personal';
    appState.activeNoteId = stored.activeNoteId ? String(stored.activeNoteId) : null;
  } else {
    appState.notes = getDefaultSampleNotes();
    appState.activeSection = 'personal';
    appState.activeNoteId = null;
  }

  const known = appState.notes.some(function (note) { return note.id === appState.activeNoteId; });
  if (!known) {
    const sectionNotes = appState.notes.filter(function (note) {
      return note.section === appState.activeSection;
    }).sort(byDateDesc);
    appState.activeNoteId = sectionNotes.length
      ? sectionNotes[0].id
      : (appState.notes[0] ? appState.notes[0].id : null);
    if (appState.activeNoteId) {
      const selected = appState.notes.find(function (note) { return note.id === appState.activeNoteId; });
      if (selected) appState.activeSection = selected.section;
    }
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      notes: appState.notes,
      activeSection: appState.activeSection,
      activeNoteId: appState.activeNoteId
    }));
  } catch (err) {
    showToast('Storage quota warning: consider smaller attachments.');
  }
}

function initTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (saved === 'dark' || (!saved && prefersDark)) document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
  } catch (err) {
    document.documentElement.classList.remove('dark');
  }
}

function toggleTheme() {
  const isDark = document.documentElement.classList.toggle('dark');
  try {
    localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
  } catch (err) {
    /* Theme still changes for this visit when storage is blocked. */
  }
  refreshIcons();
}

function initSearchShortcutHint() {
  const hint = document.getElementById('search-shortcut-hint');
  if (!hint) return;
  const apple = /Mac|iPhone|iPad|iPod/.test(navigator.platform || '') || /Mac OS/.test(navigator.userAgent || '');
  hint.textContent = apple ? '⌘K' : 'Ctrl K';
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

function setOpen(id, open) {
  const el = typeof id === 'string' ? document.getElementById(id) : id;
  if (!el) return;
  if (open) {
    el.setAttribute('data-open', 'true');
    el.removeAttribute('aria-hidden');
  } else {
    el.removeAttribute('data-open');
    el.setAttribute('aria-hidden', 'true');
  }
}

function isOpen(id) {
  const el = document.getElementById(id);
  return !!(el && el.getAttribute('data-open') === 'true');
}

function syncSearchChrome() {
  const hasQuery = appState.searchQuery.trim().length > 0;
  setOpen('clear-search-btn', hasQuery);
  const hint = document.getElementById('search-shortcut-hint');
  if (!hint) return;
  hint.style.display = hasQuery ? 'none' : '';
}

function updateSectionTabsUI() {
  const personalCount = appState.notes.filter(function (note) { return note.section === 'personal'; }).length;
  const workCount = appState.notes.filter(function (note) { return note.section === 'work'; }).length;
  document.getElementById('count-personal').textContent = String(personalCount);
  document.getElementById('count-work').textContent = String(workCount);

  const isSearching = appState.searchQuery.trim().length > 0;
  const activeClasses = ['bg-white', 'dark:bg-stone-900', 'text-stone-900', 'dark:text-stone-100', 'shadow-xs'];
  const inactiveClasses = ['text-stone-500', 'dark:text-stone-400', 'hover:text-stone-800', 'dark:hover:text-stone-200'];

  function paint(tab, active) {
    activeClasses.forEach(function (cls) { tab.classList.toggle(cls, active); });
    inactiveClasses.forEach(function (cls) { tab.classList.toggle(cls, !active); });
    tab.setAttribute('aria-pressed', active ? 'true' : 'false');
  }

  const tabPersonal = document.getElementById('tab-personal');
  const tabWork = document.getElementById('tab-work');
  if (isSearching) {
    paint(tabPersonal, false);
    paint(tabWork, false);
  } else if (appState.activeSection === 'work') {
    paint(tabPersonal, false);
    paint(tabWork, true);
  } else {
    paint(tabPersonal, true);
    paint(tabWork, false);
  }
}

function highlightMatch(rawText, query) {
  const text = String(rawText || '');
  if (!query) return escapeHTML(text);
  const safeQuery = String(query).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(safeQuery, 'gi');
  let result = '';
  let last = 0;
  let match;
  while ((match = regex.exec(text)) !== null) {
    result += escapeHTML(text.slice(last, match.index));
    result += '<mark class="bg-amber-300/70 dark:bg-amber-500/40 text-inherit rounded px-0.5">' + escapeHTML(match[0]) + '</mark>';
    last = match.index + match[0].length;
    if (match[0].length === 0) break;
  }
  result += escapeHTML(text.slice(last));
  return result;
}

function previewText(text, query) {
  const flat = String(text || '').trim().replace(/\n+/g, ' ');
  if (!flat) return 'No additional text';
  if (!query) return flat;
  const idx = flat.toLowerCase().indexOf(String(query).toLowerCase());
  if (idx <= 48) return flat;
  const start = Math.max(0, idx - 28);
  return (start > 0 ? '…' : '') + flat.slice(start);
}

function renderNoteCardHTML(note, showBadges, query) {
  const selected = note.id === appState.activeNoteId;
  const qInfo = getQuarterInfo(note.date);
  const titleText = (note.title || '').trim() || 'Untitled Note';
  const bodyPreview = previewText(note.body, query);
  const attCount = (note.attachments || []).length;
  const cardClasses = selected
    ? 'bg-white dark:bg-stone-800 border-stone-300 dark:border-stone-700 shadow-xs ring-1 ring-stone-900/5 dark:ring-white/5'
    : 'bg-white/50 dark:bg-stone-850/40 hover:bg-white dark:hover:bg-stone-800/70 border-transparent hover:border-stone-200/80 dark:hover:border-stone-800';

  let badges = '';
  if (showBadges) {
    const sectionBadge = note.section === 'personal'
      ? '<span class="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:text-amber-300"><span class="w-1.5 h-1.5 rounded-full bg-amber-600 dark:bg-amber-400"></span>Personal</span>'
      : '<span class="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-500/15 text-slate-700 dark:text-slate-300"><span class="w-1.5 h-1.5 rounded-full bg-slate-600 dark:bg-slate-400"></span>Work</span>';
    badges = '<div class="flex items-center justify-between gap-1.5 mb-1.5">' + sectionBadge +
      '<span class="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-stone-200/80 dark:bg-stone-700/80 text-stone-600 dark:text-stone-300">' +
      escapeHTML(qInfo.label) + '</span></div>';
  }

  const attachmentRow = attCount > 0
    ? '<div class="mt-2 flex items-center gap-1.5 text-[11px] text-stone-400 dark:text-stone-500"><i data-lucide="paperclip" class="w-3 h-3"></i><span>' +
      attCount + ' ' + (attCount === 1 ? 'attachment' : 'attachments') + '</span></div>'
    : '';

  return '<div role="button" tabindex="0" data-note-id="' + escapeHTML(note.id) + '" data-section="' + escapeHTML(note.section) + '" class="p-3 rounded-xl border cursor-pointer transition-all ' + cardClasses + '">' +
    badges +
    '<h4 class="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">' + highlightMatch(titleText, query) + '</h4>' +
    '<div class="flex items-center gap-2 mt-1 text-xs text-stone-500 dark:text-stone-400"><span class="shrink-0 font-medium text-stone-400 dark:text-stone-500">' +
    escapeHTML(formatShortDate(note.date)) + '</span><span class="truncate min-w-0">' + highlightMatch(bodyPreview, query) + '</span></div>' +
    attachmentRow +
    '</div>';
}

function emptyListHTML(icon, title, message) {
  return '<div class="py-12 px-4 text-center space-y-2">' +
    '<div class="w-10 h-10 rounded-full bg-stone-200/70 dark:bg-stone-800 mx-auto flex items-center justify-center text-stone-400"><i data-lucide="' + icon + '" class="w-5 h-5"></i></div>' +
    '<p class="text-sm font-medium text-stone-600 dark:text-stone-300">' + title + '</p>' +
    '<p class="text-xs text-stone-400 dark:text-stone-500">' + message + '</p></div>';
}

function revealNoteCard(container) {
  if (!appState.activeNoteId) return;
  const el = container.querySelector('[data-note-id="' + CSS.escape(String(appState.activeNoteId)) + '"]');
  if (el && typeof el.scrollIntoView === 'function') {
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}

function renderNotesList(options) {
  options = options || {};
  const container = document.getElementById('notes-list-container');
  const statusLabel = document.getElementById('sidebar-context-label');
  const quartersSummary = document.getElementById('sidebar-quarters-summary');
  const previousScroll = container.scrollTop;
  const query = appState.searchQuery.trim().toLowerCase();
  let html = '';

  if (query.length > 0) {
    const matches = appState.notes.filter(function (note) {
      const qInfo = getQuarterInfo(note.date);
      const haystack = [
        note.title || '',
        note.body || '',
        qInfo.label,
        note.section,
        dateSearchText(note.date)
      ].join(' ').toLowerCase();
      const inAtt = (note.attachments || []).some(function (att) {
        return String(att.name || '').toLowerCase().includes(query);
      });
      return haystack.includes(query) || inAtt;
    }).sort(byDateDesc);

    statusLabel.textContent = 'Global Search • Personal & Work';
    quartersSummary.textContent = matches.length + ' ' + (matches.length === 1 ? 'match' : 'matches');
    html = matches.length
      ? '<div class="space-y-2">' + matches.map(function (note) { return renderNoteCardHTML(note, true, query); }).join('') + '</div>'
      : emptyListHTML('search-x', 'No matching notes', 'No notes found across Personal or Work for "' + escapeHTML(appState.searchQuery) + '".');
  } else {
    const sectionNotes = appState.notes.filter(function (note) {
      return note.section === appState.activeSection;
    }).sort(byDateDesc);
    const sectionTitle = sectionName(appState.activeSection);
    statusLabel.textContent = sectionTitle + ' • Curated by Quarter';

    const quarterGroups = new Map();
    sectionNotes.forEach(function (note) {
      const qInfo = getQuarterInfo(note.date);
      if (!quarterGroups.has(qInfo.label)) {
        quarterGroups.set(qInfo.label, { label: qInfo.label, sortKey: qInfo.sortKey, notes: [] });
      }
      quarterGroups.get(qInfo.label).notes.push(note);
    });

    // Quarters with no notes are omitted entirely.
    const activeQuarters = Array.from(quarterGroups.values())
      .filter(function (group) { return group.notes.length > 0; })
      .sort(function (a, b) { return b.sortKey - a.sortKey; });

    quartersSummary.textContent = activeQuarters.length + ' active ' + (activeQuarters.length === 1 ? 'quarter' : 'quarters');
    html = activeQuarters.length
      ? activeQuarters.map(function (group) {
        return '<section class="space-y-2" data-quarter="' + escapeHTML(group.label) + '">' +
          '<div class="sticky top-0 z-10 flex items-center justify-between px-1.5 py-1 bg-stone-100/95 dark:bg-stone-900/95 backdrop-blur-xs">' +
          '<div class="flex items-center gap-2"><span class="text-xs font-bold tracking-wider uppercase text-stone-700 dark:text-stone-200">' +
          escapeHTML(group.label) + '</span><span class="h-px w-6 bg-stone-300 dark:bg-stone-700"></span></div>' +
          '<span class="text-[11px] font-medium px-2 py-0.5 rounded-full bg-stone-200/80 dark:bg-stone-800 text-stone-500 dark:text-stone-400">' +
          group.notes.length + ' ' + (group.notes.length === 1 ? 'note' : 'notes') + '</span></div>' +
          '<div class="space-y-1.5">' + group.notes.map(function (note) { return renderNoteCardHTML(note, false, ''); }).join('') + '</div></section>';
      }).join('')
      : emptyListHTML('folder-open', 'No ' + escapeHTML(sectionTitle) + ' notes yet', 'Quarters will appear automatically as soon as you add a note.');
  }

  container.innerHTML = html;
  if (options.preserveScroll) container.scrollTop = previousScroll;
  else if (options.reveal) revealNoteCard(container);
  refreshIcons(container);
}

function autosizeBody() {
  const el = document.getElementById('note-body-input');
  if (!el) return;
  el.style.overflowY = 'hidden';
  el.style.height = 'auto';
  el.style.height = Math.max(el.scrollHeight, 220) + 'px';
}

function renderAttachmentCard(att) {
  if (att.type === 'image' || att.type === 'scan') {
    const src = safeImageUrl(att.dataUrl);
    const isScan = att.type === 'scan';
    const badge = isScan
      ? '<span class="absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider bg-stone-900/85 text-amber-300 backdrop-blur-xs flex items-center gap-1"><i data-lucide="scan-line" class="w-3 h-3"></i> Scanned Doc</span>'
      : '<span class="absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider bg-stone-900/75 text-stone-100 backdrop-blur-xs flex items-center gap-1"><i data-lucide="image" class="w-3 h-3"></i> Photo</span>';
    const fit = isScan ? 'object-contain' : 'object-cover';
    const visual = src
      ? '<img src="' + escapeHTML(src) + '" alt="' + escapeHTML(att.name) + '" class="w-full h-full ' + fit + ' group-hover:scale-[1.02] transition-transform duration-200" />'
      : '<div class="text-xs text-stone-400 px-3 text-center">Preview unavailable</div>';
    return '<div class="group relative rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 overflow-hidden shadow-2xs flex flex-col">' +
      '<div data-preview-attachment="' + escapeHTML(att.id) + '" class="relative h-40 bg-stone-100 dark:bg-stone-950 overflow-hidden cursor-zoom-in flex items-center justify-center">' +
      visual + badge + '</div>' +
      '<div class="px-3 py-2 flex items-center justify-between gap-2 border-t border-stone-100 dark:border-stone-800">' +
      '<div class="min-w-0"><p class="text-xs font-medium text-stone-800 dark:text-stone-200 truncate">' + escapeHTML(att.name) + '</p>' +
      '<p class="text-[10px] text-stone-400">' + escapeHTML(att.size || 'Image') + '</p></div>' +
      '<button type="button" data-remove-attachment="' + escapeHTML(att.id) + '" class="p-1.5 rounded-lg text-stone-400 hover:text-red-500 hover:bg-stone-100 dark:hover:bg-stone-800" title="Remove attachment">' +
      '<i data-lucide="x" class="w-3.5 h-3.5"></i></button></div></div>';
  }

  const fileUrl = safeFileUrl(att.dataUrl);
  const download = fileUrl
    ? '<a href="' + escapeHTML(fileUrl) + '" download="' + escapeHTML(att.name) + '" class="p-1.5 rounded-lg text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800" title="Download File"><i data-lucide="download" class="w-4 h-4"></i></a>'
    : '';
  return '<div class="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-3 flex items-center justify-between gap-3 shadow-2xs">' +
    '<div class="flex items-center gap-3 min-w-0"><div class="w-10 h-10 rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center shrink-0"><i data-lucide="file-text" class="w-5 h-5"></i></div>' +
    '<div class="min-w-0"><p class="text-xs font-semibold text-stone-800 dark:text-stone-100 truncate">' + escapeHTML(att.name) + '</p>' +
    '<p class="text-[11px] text-stone-400">' + escapeHTML(att.size || 'Document File') + '</p></div></div>' +
    '<div class="flex items-center gap-1 shrink-0">' + download +
    '<button type="button" data-remove-attachment="' + escapeHTML(att.id) + '" class="p-1.5 rounded-lg text-stone-400 hover:text-red-500 hover:bg-stone-100 dark:hover:bg-stone-800" title="Remove attachment"><i data-lucide="x" class="w-4 h-4"></i></button></div></div>';
}

function renderAttachments(note) {
  const wrapper = document.getElementById('attachments-wrapper');
  const grid = document.getElementById('attachments-grid');
  const countEl = document.getElementById('attachments-count');
  const attachments = note.attachments || [];
  if (!attachments.length) {
    setOpen(wrapper, false);
    grid.innerHTML = '';
    return;
  }
  setOpen(wrapper, true);
  countEl.textContent = String(attachments.length);
  grid.innerHTML = attachments.map(renderAttachmentCard).join('');
}

function renderEditor() {
  const note = activeNote();
  if (!note) {
    setOpen('empty-editor-state', true);
    setOpen('active-editor-container', false);
    return;
  }

  setOpen('empty-editor-state', false);
  setOpen('active-editor-container', true);

  const sectionSelect = document.getElementById('note-section-select');
  const sectionDot = document.getElementById('note-section-dot');
  sectionSelect.value = note.section;
  sectionDot.className = note.section === 'personal'
    ? 'w-2 h-2 rounded-full bg-amber-600 dark:bg-amber-400 absolute left-2.5 pointer-events-none'
    : 'w-2 h-2 rounded-full bg-slate-600 dark:bg-slate-400 absolute left-2.5 pointer-events-none';

  document.getElementById('note-date-input').value = note.date || getTodayISO();
  document.getElementById('note-quarter-badge').textContent = getQuarterInfo(note.date).label;
  document.getElementById('editor-formatted-date').textContent = formatDisplayDate(note.date);

  const titleInput = document.getElementById('note-title-input');
  const bodyInput = document.getElementById('note-body-input');
  if (document.activeElement !== titleInput) titleInput.value = note.title || '';
  if (document.activeElement !== bodyInput) bodyInput.value = note.body || '';
  autosizeBody();
  renderAttachments(note);
}

function renderAll(options) {
  options = options || {};
  updateSectionTabsUI();
  syncSearchChrome();
  renderNotesList({
    preserveScroll: !options.reveal,
    reveal: !!options.reveal
  });
  renderEditor();
  refreshIcons();
}

function switchSection(section) {
  if (section !== 'personal' && section !== 'work') return;
  appState.activeSection = section;
  if (appState.searchQuery) clearSearch(false);
  const sectionNotes = appState.notes.filter(function (note) { return note.section === section; }).sort(byDateDesc);
  if (!sectionNotes.some(function (note) { return note.id === appState.activeNoteId; })) {
    appState.activeNoteId = sectionNotes.length ? sectionNotes[0].id : null;
  }
  saveState();
  renderAll({ reveal: true });
}

function selectNote(noteId) {
  const note = appState.notes.find(function (item) { return item.id === noteId; });
  if (!note) return;
  appState.activeNoteId = note.id;
  appState.activeSection = note.section;
  saveState();
  renderAll({ reveal: true });
  hideMobileSidebarOnSmallScreens();
}

function createNewNote() {
  const targetSection = appState.activeSection === 'work' ? 'work' : 'personal';
  const newNote = {
    id: uid('note'),
    section: targetSection,
    title: '',
    body: '',
    date: getTodayISO(),
    updatedAt: new Date().toISOString(),
    attachments: []
  };
  appState.notes.unshift(newNote);
  appState.activeNoteId = newNote.id;
  if (appState.searchQuery) clearSearch(false);
  saveState();
  renderAll({ reveal: true });
  hideMobileSidebarOnSmallScreens();
  setTimeout(function () {
    const input = document.getElementById('note-title-input');
    if (input) input.focus();
  }, 50);
}

function updateActiveNoteTitle(val) {
  const note = activeNote();
  if (!note) return;
  note.title = val;
  note.updatedAt = new Date().toISOString();
  saveState();
  renderNotesList({ preserveScroll: true });
}

function updateActiveNoteBody(val) {
  const note = activeNote();
  if (!note) return;
  note.body = val;
  note.updatedAt = new Date().toISOString();
  autosizeBody();
  saveState();
  renderNotesList({ preserveScroll: true });
}

function updateActiveNoteSection(newSection) {
  if (newSection !== 'personal' && newSection !== 'work') return;
  const note = activeNote();
  if (!note || note.section === newSection) return;
  note.section = newSection;
  appState.activeSection = newSection;
  note.updatedAt = new Date().toISOString();
  saveState();
  renderAll({ reveal: true });
  showToast('Moved to ' + sectionName(newSection));
}

function updateActiveNoteDate(newDate) {
  if (!newDate) return;
  const note = activeNote();
  if (!note || note.date === newDate) return;
  note.date = newDate;
  note.updatedAt = new Date().toISOString();
  const qInfo = getQuarterInfo(newDate);
  saveState();
  renderAll({ reveal: true });
  showToast('Curated under ' + qInfo.label);
}

function requestDeleteActiveNote() {
  const note = activeNote();
  if (!note) return;
  const label = (note.title || '').trim() || 'Untitled Note';
  openConfirmModal(
    'Delete Note?',
    'Delete "' + label + '"? If no other notes remain in its quarter, that quarter header will automatically be removed.',
    function () {
      const section = note.section;
      appState.notes = appState.notes.filter(function (item) { return item.id !== note.id; });
      appState.activeSection = section;
      const remaining = appState.notes.filter(function (item) { return item.section === section; }).sort(byDateDesc);
      appState.activeNoteId = remaining.length ? remaining[0].id : null;
      saveState();
      renderAll({ reveal: true });
      showToast('Note deleted');
    },
    'Delete',
    true
  );
}

function resetDemoData() {
  openConfirmModal(
    'Reset Demo Workspace?',
    'This will restore the original Personal and Work sample notes across quarters.',
    function () {
      appState.notes = getDefaultSampleNotes();
      appState.activeSection = 'personal';
      appState.activeNoteId = appState.notes[0].id;
      clearSearch(false);
      saveState();
      renderAll({ reveal: true });
      showToast('Sample notes restored');
    },
    'Restore',
    false
  );
}

function clearSearch(shouldRender) {
  appState.searchQuery = '';
  const input = document.getElementById('global-search-input');
  if (input) input.value = '';
  syncSearchChrome();
  if (shouldRender !== false) {
    updateSectionTabsUI();
    renderNotesList();
  }
}

function onSearchInput(event) {
  appState.searchQuery = event.target.value;
  syncSearchChrome();
  updateSectionTabsUI();
  renderNotesList();
}

function formatBytes(bytes) {
  if (!bytes) return '0 KB';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function pushAttachment(noteId, partial) {
  const note = appState.notes.find(function (item) { return item.id === noteId; });
  if (!note) return;
  note.attachments = note.attachments || [];
  note.attachments.push({
    id: uid('att'),
    type: partial.type,
    name: partial.name || 'Attachment',
    size: partial.size || '',
    dataUrl: partial.dataUrl || ''
  });
  note.updatedAt = new Date().toISOString();
  saveState();
  renderAll();
}

function handleImageUpload(event) {
  const files = Array.from(event.target.files || []);
  const noteId = appState.activeNoteId;
  event.target.value = '';
  if (!noteId || !files.length) return;

  files.forEach(function (file) {
    const reader = new FileReader();
    reader.onload = function (e) {
      const img = new Image();
      img.onload = function () {
        const maxDim = 1000;
        let w = img.width || maxDim;
        let h = img.height || maxDim;
        if (w > maxDim || h > maxDim) {
          if (w > h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        let dataUrl = '';
        try {
          dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        } catch (err) {
          dataUrl = String(e.target.result || '');
        }
        pushAttachment(noteId, {
          type: 'image',
          name: file.name,
          size: formatBytes(file.size),
          dataUrl: dataUrl
        });
        showToast('Photo attached');
      };
      img.onerror = function () {
        showToast('Could not read that image');
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function handleDocumentUpload(event) {
  const files = Array.from(event.target.files || []);
  const noteId = appState.activeNoteId;
  event.target.value = '';
  if (!noteId || !files.length) return;

  files.forEach(function (file) {
    const reader = new FileReader();
    reader.onload = function (e) {
      const keepData = file.size <= 1500000;
      pushAttachment(noteId, {
        type: 'doc',
        name: file.name,
        size: formatBytes(file.size),
        dataUrl: keepData ? String(e.target.result || '') : ''
      });
      showToast(keepData ? 'Attached ' + file.name : file.name + ' is listed, but it is too large to store');
    };
    reader.readAsDataURL(file);
  });
}

function removeAttachment(attId) {
  const note = activeNote();
  if (!note) return;
  note.attachments = (note.attachments || []).filter(function (att) { return att.id !== attId; });
  note.updatedAt = new Date().toISOString();
  saveState();
  renderAll();
  showToast('Attachment removed');
}

function setScanFilterButtons(mode) {
  const ids = {
    bw: 'filter-bw-btn',
    color: 'filter-color-btn',
    original: 'filter-original-btn'
  };
  Object.keys(ids).forEach(function (key) {
    const btn = document.getElementById(ids[key]);
    if (!btn) return;
    const selected = key === mode;
    btn.className = selected
      ? 'px-2.5 py-1 rounded-md text-xs font-medium bg-white dark:bg-stone-700 shadow-sm text-stone-900 dark:text-stone-100'
      : 'px-2.5 py-1 rounded-md text-xs font-medium text-stone-600 dark:text-stone-400';
    btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
  });
}

function openScannerModal() {
  if (!appState.activeNoteId) {
    showToast('Select or create a note first');
    return;
  }
  scannerSourceImage = null;
  currentScanFilter = 'bw';
  stopWebcamStream();
  setOpen('scanner-preview-area', false);
  document.getElementById('attach-scan-btn').disabled = true;
  document.getElementById('scan-doc-title').value = 'Scan_' + getTodayISO();
  setScanFilterButtons('bw');
  setOpen('scanner-modal', true);
  refreshIcons(document.getElementById('scanner-modal'));
}

function closeScannerModal() {
  stopWebcamStream();
  setOpen('scanner-modal', false);
  setOpen('scanner-preview-area', false);
}

function stopWebcamStream() {
  if (activeWebcamStream) {
    activeWebcamStream.getTracks().forEach(function (track) { track.stop(); });
    activeWebcamStream = null;
  }
  const video = document.getElementById('webcam-video');
  if (video) video.srcObject = null;
  setOpen('webcam-container', false);
}

async function startWebcamCapture() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showToast('Camera unavailable — try Upload or Sample Page Scan');
    return;
  }
  try {
    stopWebcamStream();
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' }
    });
    activeWebcamStream = stream;
    const video = document.getElementById('webcam-video');
    video.srcObject = stream;
    setOpen('webcam-container', true);
    setOpen('scanner-preview-area', false);
    refreshIcons(document.getElementById('webcam-container'));
  } catch (err) {
    showToast('Camera unavailable — try Upload or Sample Page Scan');
  }
}

function captureWebcamFrame() {
  const video = document.getElementById('webcam-video');
  if (!video || !video.videoWidth) return;
  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = video.videoWidth;
  tempCanvas.height = video.videoHeight;
  tempCanvas.getContext('2d').drawImage(video, 0, 0);
  const img = new Image();
  img.onload = function () {
    scannerSourceImage = img;
    stopWebcamStream();
    setOpen('scanner-preview-area', true);
    document.getElementById('attach-scan-btn').disabled = false;
    applyScanFilter('bw');
  };
  img.src = tempCanvas.toDataURL('image/png');
}

function loadImage(src) {
  return new Promise(function (resolve, reject) {
    const img = new Image();
    img.onload = function () { resolve(img); };
    img.onerror = function () { reject(new Error('Image failed to load')); };
    img.src = src;
  });
}

function handleScannerImageInput(event) {
  const file = event.target.files && event.target.files[0];
  event.target.value = '';
  if (!file) return;
  stopWebcamStream();
  const reader = new FileReader();
  reader.onload = function (e) {
    loadImage(e.target.result).then(function (img) {
      scannerSourceImage = img;
      const baseName = file.name.replace(/\.[^/.]+$/, '');
      document.getElementById('scan-doc-title').value = baseName + '_Scan';
      setOpen('scanner-preview-area', true);
      document.getElementById('attach-scan-btn').disabled = false;
      applyScanFilter('bw');
    }).catch(function () {
      showToast('Could not read that page');
    });
  };
  reader.readAsDataURL(file);
}

function generateSimulatedReceiptScan() {
  stopWebcamStream();
  const sectionLabel = appState.activeSection === 'work'
    ? 'WORK EXPENSE & INVOICE MEMO'
    : 'PERSONAL RECEIPT & WARRANTY';
  const dataUrl = createSampleGraphicURI('scan', sectionLabel, 'SCANNED ON ' + getTodayISO() + ' • FOLIO SCANNER');
  loadImage(dataUrl).then(function (img) {
    scannerSourceImage = img;
    document.getElementById('scan-doc-title').value = (appState.activeSection === 'work' ? 'Invoice' : 'Receipt') + '_Scan_' + getTodayISO();
    setOpen('scanner-preview-area', true);
    document.getElementById('attach-scan-btn').disabled = false;
    applyScanFilter('bw');
  }).catch(function () {
    showToast('Could not build the sample scan');
  });
}

function applyScanFilter(mode) {
  currentScanFilter = mode === 'color' || mode === 'original' ? mode : 'bw';
  setScanFilterButtons(currentScanFilter);
  if (!scannerSourceImage) return;
  const canvas = document.getElementById('scanner-canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const maxW = 900;
  let w = scannerSourceImage.width;
  let h = scannerSourceImage.height;
  if (!w || !h) return;
  if (w > maxW) {
    h = Math.round((h * maxW) / w);
    w = maxW;
  }
  canvas.width = w;
  canvas.height = h;
  ctx.drawImage(scannerSourceImage, 0, 0, w, h);
  if (currentScanFilter === 'original') return;

  let imgData;
  try {
    imgData = ctx.getImageData(0, 0, w, h);
  } catch (err) {
    return;
  }
  const data = imgData.data;
  if (currentScanFilter === 'bw') {
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const val = lum > 155 ? 250 : lum < 85 ? 22 : Math.round(((lum - 85) * 228) / 70 + 22);
      data[i] = val;
      data[i + 1] = val;
      data[i + 2] = Math.max(0, val - 3);
    }
  } else {
    const contrast = 1.28;
    const intercept = 128 * (1 - contrast) + 12;
    for (let i = 0; i < data.length; i += 4) {
      data[i] = Math.min(255, Math.max(0, data[i] * contrast + intercept));
      data[i + 1] = Math.min(255, Math.max(0, data[i + 1] * contrast + intercept));
      data[i + 2] = Math.min(255, Math.max(0, data[i + 2] * contrast + intercept));
    }
  }
  ctx.putImageData(imgData, 0, 0);
}

function saveScannedDocumentToNote() {
  const note = activeNote();
  const canvas = document.getElementById('scanner-canvas');
  if (!note || !scannerSourceImage || !canvas || !canvas.width) return;
  let scannedDataUrl = '';
  try {
    scannedDataUrl = canvas.toDataURL('image/jpeg', 0.85);
  } catch (err) {
    showToast('Could not process this scan');
    return;
  }
  const rawTitle = document.getElementById('scan-doc-title').value.trim() || 'Scanned_Document';
  const finalName = /\.(png|jpe?g)$/i.test(rawTitle) ? rawTitle : rawTitle + '.jpg';
  pushAttachment(note.id, {
    type: 'scan',
    name: finalName,
    size: 'Scanned Page',
    dataUrl: scannedDataUrl
  });
  closeScannerModal();
  showToast('Scanned document attached');
}

function openLightbox(attId) {
  const note = activeNote();
  const att = note && (note.attachments || []).find(function (item) { return item.id === attId; });
  const src = att && safeImageUrl(att.dataUrl);
  if (!src) return;
  document.getElementById('lightbox-title').textContent = att.name || 'Preview';
  const img = document.getElementById('lightbox-img');
  img.src = src;
  img.alt = att.name || 'Attachment preview';
  setOpen('lightbox-modal', true);
  refreshIcons(document.getElementById('lightbox-modal'));
}

function closeLightbox(event) {
  if (event && event.currentTarget && event.target !== event.currentTarget) return;
  setOpen('lightbox-modal', false);
}

function openConfirmModal(title, message, onConfirm, confirmLabel, destructive) {
  document.getElementById('confirm-title').textContent = title;
  document.getElementById('confirm-message').textContent = message;
  const btn = document.getElementById('confirm-action-btn');
  btn.textContent = confirmLabel || 'Delete';
  btn.className = destructive
    ? 'px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-red-600 hover:bg-red-500 text-white shadow-sm'
    : 'px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-stone-800 hover:bg-stone-700 dark:bg-stone-100 dark:hover:bg-white text-stone-50 dark:text-stone-900 shadow-sm';
  confirmCallback = onConfirm;
  setOpen('confirm-modal', true);
}

function closeConfirmModal() {
  setOpen('confirm-modal', false);
  confirmCallback = null;
}

function onConfirmClick() {
  const callback = confirmCallback;
  closeConfirmModal();
  if (typeof callback === 'function') callback();
}

function toggleMobileSidebar() {
  document.getElementById('sidebar-panel').classList.toggle('-translate-x-full');
}

function showMobileSidebar() {
  document.getElementById('sidebar-panel').classList.remove('-translate-x-full');
}

function hideMobileSidebarOnSmallScreens() {
  if (window.innerWidth < 768) {
    document.getElementById('sidebar-panel').classList.add('-translate-x-full');
  }
}

function syncSidebarForViewport() {
  if (window.innerWidth >= 768) {
    document.getElementById('sidebar-panel').classList.remove('-translate-x-full');
  }
}

function showToast(msg) {
  const banner = document.getElementById('toast-banner');
  const message = document.getElementById('toast-message');
  if (!banner || !message) return;
  message.textContent = msg;
  banner.classList.remove('translate-y-16', 'opacity-0');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(function () {
    banner.classList.add('translate-y-16', 'opacity-0');
  }, 2600);
}

function onNotesListClick(event) {
  const card = event.target.closest('[data-note-id]');
  if (!card) return;
  selectNote(card.getAttribute('data-note-id'));
}

function onNotesListKeydown(event) {
  const card = event.target.closest('[data-note-id]');
  if (!card) return;
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    selectNote(card.getAttribute('data-note-id'));
  }
}

function onAttachmentsClick(event) {
  const removeBtn = event.target.closest('[data-remove-attachment]');
  if (removeBtn) {
    event.preventDefault();
    event.stopPropagation();
    removeAttachment(removeBtn.getAttribute('data-remove-attachment'));
    return;
  }
  const preview = event.target.closest('[data-preview-attachment]');
  if (preview) openLightbox(preview.getAttribute('data-preview-attachment'));
}

function onKeydown(event) {
  if ((event.metaKey || event.ctrlKey) && String(event.key).toLowerCase() === 'k') {
    event.preventDefault();
    const input = document.getElementById('global-search-input');
    if (!input) return;
    input.focus();
    input.select();
    return;
  }
  if (event.key !== 'Escape') return;
  if (isOpen('confirm-modal')) {
    closeConfirmModal();
    return;
  }
  if (isOpen('lightbox-modal')) {
    closeLightbox();
    return;
  }
  if (isOpen('scanner-modal')) {
    closeScannerModal();
    return;
  }
  const search = document.getElementById('global-search-input');
  if (appState.searchQuery && document.activeElement === search) clearSearch();
}

function wireEvents() {
  document.getElementById('global-search-input').addEventListener('input', onSearchInput);
  document.getElementById('confirm-action-btn').addEventListener('click', onConfirmClick);
  document.addEventListener('keydown', onKeydown);
  window.addEventListener('resize', syncSidebarForViewport);
  window.addEventListener('pagehide', stopWebcamStream);
  document.getElementById('notes-list-container').addEventListener('click', onNotesListClick);
  document.getElementById('notes-list-container').addEventListener('keydown', onNotesListKeydown);
  document.getElementById('attachments-wrapper').addEventListener('click', onAttachmentsClick);
}

function boot() {
  if (booted) return;
  booted = true;
  try {
    initTheme();
    initSearchShortcutHint();
    wireEvents();
    loadState();
    renderAll({ reveal: true });
    syncSidebarForViewport();
  } catch (err) {
    console.error(err);
    const container = document.getElementById('notes-list-container');
    if (container) container.textContent = 'Folio could not start. Reload the page to try again.';
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
