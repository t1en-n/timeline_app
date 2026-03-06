// ── CSV Timeline App ────────────────────────────────────────
'use strict';

// ── State ───────────────────────────────────────────────────
let state = {
  rows: [],
  columns: [],
  timeCol: '',
  titleCol: '',
  descCol: '',
  catCol: '',
  categories: [],
  activeCategories: new Set(),
  searchQuery: '',
};

// ── Sample data ─────────────────────────────────────────────
const SAMPLE_CSV = `date,event,description,category
2024-01-05,Project Kickoff,Initial team meeting and scope definition,Planning
2024-01-18,Requirements Finalized,All stakeholders signed off on requirements doc,Planning
2024-02-03,Design Mockups Ready,UI/UX team delivered wireframes and prototypes,Design
2024-02-14,Database Schema Approved,Backend team approved the final schema design,Engineering
2024-02-28,Alpha Build,First internal build deployed to staging,Engineering
2024-03-10,QA Testing Begins,Quality assurance team started testing the alpha,Testing
2024-03-22,Bug Bash,Team-wide session to find and log bugs,Testing
2024-04-02,Beta Release,Public beta released to 500 early adopters,Release
2024-04-15,Performance Audit,Identified bottlenecks and memory leaks in API,Engineering
2024-04-29,Accessibility Review,WCAG 2.1 audit completed with 12 issues found,Design
2024-05-08,Issues Resolved,All critical accessibility and performance issues fixed,Engineering
2024-05-20,Load Testing,Simulated 10 000 concurrent users — system stable,Testing
2024-06-01,v1.0 Launch,Production launch on all platforms,Release
2024-06-15,Post-Launch Review,Retrospective: team alignment on lessons learned,Planning
2024-07-04,v1.1 Patch,Minor bug fixes and performance improvements,Release`;

// ── CSV Parser ──────────────────────────────────────────────
function parseCSV(text) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) throw new Error('CSV must have at least a header row and one data row.');

  // Handle quoted fields
  function parseLine(line) {
    const fields = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') { current += '"'; i++; }
        else { inQuotes = !inQuotes; }
      } else if (ch === ',' && !inQuotes) {
        fields.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    fields.push(current.trim());
    return fields;
  }

  const headers = parseLine(lines[0]);
  const rows = lines.slice(1)
    .filter(l => l.trim())
    .map(l => {
      const values = parseLine(l);
      const obj = {};
      headers.forEach((h, i) => { obj[h] = values[i] ?? ''; });
      return obj;
    });

  return { headers, rows };
}

// ── Date parsing ─────────────────────────────────────────────
const DATE_FORMATS = [
  // ISO-like
  /^(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?/,
  // US format MM/DD/YYYY
  /^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/,
  // Epoch ms / s
  /^\d{10,13}$/,
];

function parseDate(str) {
  if (!str) return null;
  str = str.trim();

  // Epoch
  if (/^\d{10}$/.test(str)) return new Date(parseInt(str) * 1000);
  if (/^\d{13}$/.test(str)) return new Date(parseInt(str));

  // ISO
  const iso = /^(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(str);
  if (iso) {
    const [, y, m, d, h = 0, mn = 0, s = 0] = iso;
    return new Date(+y, +m - 1, +d, +h, +mn, +s);
  }

  // US
  const us = /^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(str);
  if (us) {
    const [, m, d, y, h = 0, mn = 0, s = 0] = us;
    return new Date(+y, +m - 1, +d, +h, +mn, +s);
  }

  // Fallback — let the browser try
  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d;
}

function formatDate(d) {
  if (!d) return '';
  const opts = { year: 'numeric', month: 'short', day: 'numeric' };
  if (d.getHours() + d.getMinutes() + d.getSeconds() > 0) {
    opts.hour = '2-digit';
    opts.minute = '2-digit';
  }
  return d.toLocaleString(undefined, opts);
}

function formatAxisLabel(d) {
  if (!d) return '';
  // Only show date without time for axis
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

// ── Category colors ──────────────────────────────────────────
const CATEGORY_COLORS = [
  '#6366f1', '#ec4899', '#22c55e', '#eab308',
  '#ef4444', '#14b8a6', '#f97316', '#8b5cf6',
];

function catClass(idx) {
  return idx < 8 ? `cat-${idx}` : 'cat-other';
}
function catColor(idx) {
  return idx < 8 ? CATEGORY_COLORS[idx] : '#94a3b8';
}

// ── DOM helpers ──────────────────────────────────────────────
const $ = id => document.getElementById(id);

function populateSelect(sel, cols, allowEmpty = false) {
  sel.innerHTML = '';
  if (allowEmpty) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = '— none —';
    sel.appendChild(opt);
  }
  cols.forEach(c => {
    const opt = document.createElement('option');
    opt.value = c;
    opt.textContent = c;
    sel.appendChild(opt);
  });
}

// ── Load data ────────────────────────────────────────────────
function loadData(text) {
  const { headers, rows } = parseCSV(text);
  state.rows = rows;
  state.columns = headers;

  // Auto-detect time column
  const timeCandidates = headers.filter(h =>
    /^(date|time|timestamp|datetime|when|at|on|created|updated|occurred)$/i.test(h.trim())
  );

  const timeColSel = $('timeColumn');
  const titleColSel = $('titleColumn');
  const descColSel = $('descColumn');
  const catColSel = $('categoryColumn');

  populateSelect(timeColSel, headers);
  populateSelect(titleColSel, headers);
  populateSelect(descColSel, headers, true);
  populateSelect(catColSel, headers, true);

  if (timeCandidates.length > 0) timeColSel.value = timeCandidates[0];
  // Pick a different column for title
  const nonTime = headers.filter(h => h !== timeColSel.value);
  if (nonTime.length > 0) titleColSel.value = nonTime[0];
  // Guess description
  const descGuess = headers.find(h =>
    /^(desc|description|detail|note|notes|body|text|content|summary)$/i.test(h)
  );
  if (descGuess) descColSel.value = descGuess;
  // Guess category
  const catGuess = headers.find(h =>
    /^(cat|category|type|kind|tag|label|group|status)$/i.test(h)
  );
  if (catGuess) catColSel.value = catGuess;

  $('configSection').hidden = false;
  $('timelineSection').hidden = true;
}

// ── Build timeline ───────────────────────────────────────────
function buildTimeline() {
  state.timeCol  = $('timeColumn').value;
  state.titleCol = $('titleColumn').value;
  state.descCol  = $('descColumn').value;
  state.catCol   = $('categoryColumn').value;

  // Parse and sort
  let events = state.rows.map((row, i) => ({
    raw: row,
    date: parseDate(row[state.timeCol]),
    title: row[state.titleCol] || `Event ${i + 1}`,
    desc: state.descCol ? row[state.descCol] : '',
    cat: state.catCol ? row[state.catCol] : '',
    index: i,
  })).filter(e => e.date !== null);

  if (events.length === 0) {
    alert('No valid dates found in the selected time column. Please choose a different column or check your date format.');
    return;
  }

  events.sort((a, b) => a.date - b.date);

  // Build category index
  const catMap = {};
  let catIdx = 0;
  events.forEach(e => {
    if (e.cat && !(e.cat in catMap)) catMap[e.cat] = catIdx++;
  });
  state.categories = Object.keys(catMap);
  state.activeCategories = new Set(state.categories);

  // Render filter chips
  const filterGroup = $('categoryFilters');
  filterGroup.innerHTML = '';
  state.categories.forEach(cat => {
    const chip = document.createElement('span');
    chip.className = `filter-chip ${catClass(catMap[cat])}`;
    chip.textContent = cat;
    chip.dataset.cat = cat;
    chip.addEventListener('click', () => toggleCategory(cat, chip));
    filterGroup.appendChild(chip);
  });

  // Render events
  const eventsEl = $('timelineEvents');
  eventsEl.innerHTML = '';

  let lastPeriod = '';

  events.forEach(e => {
    const period = e.date.toLocaleDateString(undefined, { year: 'numeric', month: 'long' });
    if (period !== lastPeriod) {
      lastPeriod = period;
      const divWrapper = document.createElement('div');
      divWrapper.className = 'period-divider';
      divWrapper.dataset.period = period;
      divWrapper.appendChild(Object.assign(document.createElement('div'), { className: 'period-divider-line' }));
      eventsEl.appendChild(divWrapper);
    }

    const catIndex = e.cat ? catMap[e.cat] : -1;
    const color = catIndex >= 0 ? catColor(catIndex) : '#6366f1';

    const wrapper = document.createElement('div');
    wrapper.className = 'event-wrapper';
    wrapper.dataset.cats = e.cat;
    wrapper.dataset.title = e.title.toLowerCase();
    wrapper.dataset.desc = (e.desc || '').toLowerCase();

    wrapper.innerHTML = `
      <div class="date-group-label">${formatAxisLabel(e.date)}</div>
      <div class="event-dot" style="background:${color};border-color:var(--bg)"></div>
      <div class="event-connector" style="background:${color}"></div>
      <div class="event-card" tabindex="0" role="button" aria-label="${e.title}">
        <div class="event-time">${formatDate(e.date)}</div>
        <div class="event-title">${escHtml(e.title)}</div>
        ${e.desc ? `<div class="event-desc">${escHtml(e.desc)}</div>` : ''}
        ${e.cat ? `<span class="event-category ${catClass(catIndex)}" style="border:1px solid ${color}">${escHtml(e.cat)}</span>` : ''}
      </div>`;

    const card = wrapper.querySelector('.event-card');
    card.addEventListener('click', () => openModal(e, catIndex));
    card.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') openModal(e, catIndex); });

    eventsEl.appendChild(wrapper);
  });

  $('timelineSection').hidden = false;
  $('timelineSection').scrollIntoView({ behavior: 'smooth' });
}

// ── Filtering ────────────────────────────────────────────────
function toggleCategory(cat, chip) {
  if (state.activeCategories.has(cat)) {
    state.activeCategories.delete(cat);
    chip.classList.add('inactive');
  } else {
    state.activeCategories.add(cat);
    chip.classList.remove('inactive');
  }
  applyFilters();
}

function applyFilters() {
  const q = state.searchQuery.toLowerCase();
  document.querySelectorAll('.event-wrapper').forEach(el => {
    const cat = el.dataset.cats;
    const catOk = !cat || state.activeCategories.has(cat) || state.activeCategories.size === 0;
    const searchOk = !q || el.dataset.title.includes(q) || el.dataset.desc.includes(q);
    el.classList.toggle('hidden', !(catOk && searchOk));
  });
}

// ── Modal ────────────────────────────────────────────────────
function openModal(event, catIndex) {
  $('modalTitle').textContent = event.title;
  $('modalTime').textContent = formatDate(event.date);
  $('modalDesc').textContent = event.desc || '';

  const table = $('modalTable');
  table.innerHTML = '';
  Object.entries(event.raw).forEach(([k, v]) => {
    if (!v) return;
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${escHtml(k)}</td><td>${escHtml(String(v))}</td>`;
    table.appendChild(tr);
  });

  $('modal').hidden = false;
}

function closeModal() { $('modal').hidden = true; }

// ── Zoom ─────────────────────────────────────────────────────
$('zoomRange').addEventListener('input', e => {
  const gap = e.target.value;
  document.querySelectorAll('.event-wrapper').forEach(el => {
    el.style.minHeight = `${gap}px`;
  });
});

// ── Search ───────────────────────────────────────────────────
$('searchInput').addEventListener('input', e => {
  state.searchQuery = e.target.value;
  applyFilters();
});

// ── Drag & Drop ──────────────────────────────────────────────
const dropZone = $('dropZone');
dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag-over'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
dropZone.addEventListener('drop', e => {
  e.preventDefault();
  dropZone.classList.remove('drag-over');
  const file = e.dataTransfer.files[0];
  if (file) readFile(file);
});

$('fileInput').addEventListener('change', e => {
  const file = e.target.files[0];
  if (file) readFile(file);
});

// Click anywhere in the drop zone to trigger file input
dropZone.addEventListener('click', e => {
  if (e.target.tagName !== 'LABEL') $('fileInput').click();
});

function readFile(file) {
  if (!file.name.endsWith('.csv') && file.type !== 'text/csv') {
    alert('Please upload a .csv file.');
    return;
  }
  const reader = new FileReader();
  reader.onload = ev => { try { loadData(ev.target.result); } catch (err) { alert('Error parsing CSV: ' + err.message); } };
  reader.readAsText(file);
}

// ── Sample data ──────────────────────────────────────────────
$('loadSample').addEventListener('click', () => {
  try { loadData(SAMPLE_CSV); } catch (err) { alert('Error: ' + err.message); }
});

// ── Build button ─────────────────────────────────────────────
$('buildBtn').addEventListener('click', buildTimeline);

// ── Modal events ─────────────────────────────────────────────
$('modalClose').addEventListener('click', closeModal);
$('modal').querySelector('.modal-backdrop').addEventListener('click', closeModal);
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

// ── Utility ──────────────────────────────────────────────────
function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
