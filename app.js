// Nutzereingaben landen nur als Textknoten im DOM, nie als HTML.
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false));
  return el;
}

const euro = n => (Number(n) || 0).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const nice = s => s ? new Date(s + 'T00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
const sum = (arr, key) => arr.reduce((t, x) => t + (Number(x[key]) || 0), 0);
const byDate = (a, b) => (a.date || '9999').localeCompare(b.date || '9999') || (a.time || '').localeCompare(b.time || '');

// Die beiden Hochzeitstermine
const WEDDINGS = [
  { key: 'civil', label: 'Standesamt', until: 'bis zum Standesamt' },
  { key: 'date', label: 'Freie Trauung', until: 'bis zur freien Trauung' }
];
const weddings = () => WEDDINGS.map(w => ({ ...w, date: Store.data.settings[w.key] })).filter(w => w.date);

const card = (title, ...body) => h('section', { className: 'card' }, title ? h('h2', {}, title) : null, ...body);
const hint = text => h('p', { className: 'hint' }, text);
const delBtn = (list, item, label) => h('button', {
  className: 'del', title: 'Löschen', 'aria-label': `${label} löschen`,
  onclick: () => { if (confirm(`„${label}“ löschen?`)) { Store.remove(list, item.id); render(); } }
}, '×');

// Formular aus Feldbeschreibungen; ruft onSubmit mit den Werten auf
// Mit „key“ behält das Eingabefeld nach dem Hinzufügen den Fokus
function form(fields, button, onSubmit, key = '') {
  return h('form', {
    className: 'add', 'data-form': key,
    onsubmit: e => {
      e.preventDefault();
      onSubmit(Object.fromEntries(new FormData(e.target)));
      render();
      if (key) [...document.querySelectorAll('form')].find(f => f.dataset.form === key)?.querySelector('input').focus();
    }
  },
  fields.map(f => f instanceof Node ? f : f.options
    ? h('select', { name: f.name, 'aria-label': f.label }, f.options.map(o => h('option', { value: o }, o)))
    : h('input', {
        name: f.name, type: f.type || 'text', placeholder: f.label, 'aria-label': f.label,
        required: !!f.required, value: f.value || '',
        ...(f.type === 'number' ? { min: '0', step: f.step || '0.01' } : {})
      })),
  h('button', { type: 'submit' }, button));
}

// „Ich“ wäre auf jedem Gerät jemand anderes, deshalb gelten die Namen aus den Eckdaten
function people(current) {
  const names = Store.data.settings.names.split(/\s*(?:&|\+|,|\bund\b)\s*/).filter(Boolean);
  const list = ['Beide', ...(names.length === 2 ? names : ['Ich', 'Partner:in'])];
  return current && !list.includes(current) ? [...list, current] : list;
}

/* ---------- Kategorien (gemeinsam für To-dos und Notizen) ---------- */
const DEFAULT_CATEGORIES = ['Location', 'Essen & Trinken', 'Kleidung', 'Musik', 'Deko', 'Papierkram'];
const NEW_CATEGORY = '__neu__';
const NO_CATEGORY = 'Ohne Kategorie';
const lastCategory = { todos: '', notes: '' }; // Vorauswahl im Formular

// Eigene Kategorien ergeben sich aus den Einträgen, die sie verwenden
function categories() {
  const used = [...Store.data.todos, ...Store.data.notes].map(x => x.category).filter(Boolean);
  return [...new Set([...DEFAULT_CATEGORIES, ...used])].sort((a, b) => a.localeCompare(b, 'de'));
}

function categorySelect(current, label, onpick) {
  let value = current || '';
  const option = c => h('option', { value: c, selected: c === value }, c || NO_CATEGORY);
  const names = categories();
  if (value && !names.includes(value)) names.push(value);
  const select = h('select', {
    name: 'category', className: 'category', 'aria-label': label,
    onchange: () => {
      if (select.value === NEW_CATEGORY) {
        const name = (prompt('Name der neuen Kategorie:') || '').trim();
        if (!name) { select.value = value; return; }
        // „deko“ und „Deko“ sollen dieselbe Gruppe sein
        const known = [...select.options].map(o => o.value).find(c => c.toLowerCase() === name.toLowerCase());
        if (!known) select.lastElementChild.before(h('option', { value: name }, name));
        select.value = known || name;
      }
      value = select.value;
      onpick(value);
    }
  }, option(''), names.map(option), h('option', { value: NEW_CATEGORY }, '+ Neue Kategorie …'));
  return select;
}

// Liefert [Kategorie, Einträge] alphabetisch, Einträge ohne Kategorie zuletzt
function grouped(items) {
  const groups = new Map();
  for (const item of items) {
    const key = item.category || '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups].sort(([a], [b]) => !a - !b || a.localeCompare(b, 'de'));
}

/* ---------- Dashboard ---------- */
function dashboard() {
  const { settings: s, todos, events, guests, costs, images } = Store.data;
  const today = iso(new Date());
  const open = todos.filter(t => t.type === 'aufgabe' && !isDone(t)).sort(byDate);
  const next = events.filter(e => e.date >= today).sort(byDate).slice(0, 4);
  const yes = guests.filter(g => g.status === 'zugesagt');
  const spent = sum(costs, 'amount');

  const stat = (value, label, tab, look = '') => h('a', { className: 'card stat ' + look, href: '#' + tab }, h('strong', {}, value), h('span', {}, label));
  const rows = (items, text, empty) => items.length
    ? h('ul', {}, items.map(i => h('li', {}, h('span', {}, text(i)), h('small', {}, nice(i.date)))))
    : hint(empty);

  const countdown = w => {
    if (!s[w.key]) return stat('–', `${w.label}: Datum unten eintragen`, 'dashboard', 'ceremony ' + w.key);
    const days = Math.round((new Date(s[w.key] + 'T00:00') - new Date(today + 'T00:00')) / 864e5);
    const label = days > 0 ? `${days === 1 ? 'Tag' : 'Tage'} ${w.until}` : w.label;
    return stat(days > 0 ? String(days) : days === 0 ? 'Heute!' : '♥', `${label} · ${nice(s[w.key])}`, 'dashboard', 'ceremony ' + w.key);
  };

  return [
    h('div', { className: 'stats two' }, WEDDINGS.map(countdown)),
    h('div', { className: 'stats' },
      stat(String(open.length), 'offene To-dos', 'todos'),
      stat(`${sum(yes, 'count')} / ${sum(guests, 'count')}`, 'Personen zugesagt', 'gaeste'),
      stat(euro(s.budget - spent), 'Budget übrig', 'budget')),
    h('div', { className: 'grid' },
      card('Als Nächstes zu tun', rows(open.slice(0, 5), t => t.text, 'Noch keine To-dos.')),
      card('Kommende Termine', rows(next, e => e.title, 'Noch keine Termine.'))),
    card('Moodboard',
      h('div', { className: 'board' }, images.map(i => h('figure', {},
        h('img', { src: Store.file(i.file), alt: i.caption || 'Moodboard-Bild' }),
        i.caption ? h('figcaption', {}, i.caption) : null,
        delBtn('images', i, i.caption || 'Bild')))),
      h('label', { className: 'button' }, 'Bilder hinzufügen',
        h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: addImages }))),
    card('Eckdaten',
      form([
        field('Namen (A & B)', h('input', { name: 'names', value: s.names })),
        ...WEDDINGS.map(w => field(w.label, h('input', { name: w.key, type: 'date', value: s[w.key], className: 'ceremony ' + w.key }))),
        field('Gesamtbudget in €', h('input', { name: 'budget', type: 'number', min: '0', step: '0.01', value: s.budget || '' }))
      ], 'Speichern', v => Store.settings({ ...v, budget: Number(v.budget) || 0 }))),
    Sync.card(),
    card('Sicherung',
      hint('Eine Datei mit allen Einträgen und Bildern, lesbar für jeden, der sie öffnet. Gut als Reserve oder zum Umziehen auf ein anderes Gerät.'),
      h('div', { className: 'row' },
        h('button', { onclick: exportData }, 'Sicherung speichern'),
        h('label', { className: 'button' }, 'Sicherung laden',
          h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: importData }))))
  ];
}

const MAX_IMAGE = 900_000; // Firestore erlaubt höchstens 1 MiB pro Dokument

async function toJpeg(blob, maxSize) {
  const bmp = await createImageBitmap(blob);
  for (let size = maxSize; ; size *= 0.8) {
    const scale = Math.min(1, size / Math.max(bmp.width, bmp.height));
    const c = h('canvas', { width: Math.max(1, Math.round(bmp.width * scale)), height: Math.max(1, Math.round(bmp.height * scale)) });
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; // JPEG kennt keine Transparenz
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    const src = c.toDataURL('image/jpeg', 0.85);
    if (src.length <= MAX_IMAGE || size < 200) return src;
  }
}

// Bild verkleinern und ablegen; liefert die Datei-ID oder null
async function storeImage(file, maxSize) {
  try {
    return await Store.addFile(await toJpeg(file, maxSize));
  } catch {
    alert(`„${file.name}“ konnte nicht gespeichert werden.`);
    return null;
  }
}

async function addImages(e) {
  for (const file of [...e.target.files]) {
    const fileId = await storeImage(file, 1000);
    if (fileId) Store.add('images', { file: fileId, caption: file.name.replace(/\.[^.]+$/, '') });
  }
  render();
}

function exportData() {
  const a = h('a', {
    href: URL.createObjectURL(new Blob([Store.export()], { type: 'application/json' })),
    download: `hochzeitsplaner-${iso(new Date())}.json`
  });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function importData(e) {
  const file = e.target.files[0];
  if (!file || !confirm(Store.sync.linked
    ? 'Die Sicherung ersetzt die Daten auf ALLEN verbundenen Geräten. Fortfahren?'
    : 'Die aktuellen Daten in diesem Browser werden ersetzt. Fortfahren?')) return;
  try { await Store.import(await file.text()); render(); }
  catch { alert('Das ist keine gültige Sicherungsdatei.'); }
}

/* ---------- Kalender ---------- */
let month = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let selected = iso(new Date());

function calendar() {
  const { events, todos } = Store.data;
  const y = month.getFullYear(), m = month.getMonth();
  const offset = (month.getDay() + 6) % 7; // Woche beginnt am Montag
  const length = new Date(y, m + 1, 0).getDate();
  const move = step => { month = new Date(y, m + step, 1); render(); };

  const cells = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(d => h('b', {}, d));
  for (let i = 0; i < offset; i++) cells.push(h('span'));
  for (let d = 1; d <= length; d++) {
    const date = iso(new Date(y, m, d));
    const items = [
      ...events.filter(e => e.date === date).map(e => e.title),
      ...todos.filter(t => t.date === date && !isDone(t)).map(t => '☐ ' + t.text)
    ];
    const wedding = weddings().filter(w => w.date === date);
    items.unshift(...wedding.map(w => '♥ ' + w.label));
    cells.push(h('button', {
      className: ['day', date === selected && 'selected', date === iso(new Date()) && 'today', wedding.length && 'wedding ' + wedding.at(-1).key].filter(Boolean).join(' '),
      'aria-label': `${nice(date)}, ${items.length} Einträge`,
      onclick: () => { selected = date; render(); }
    }, h('span', {}, String(d)), items.slice(0, 2).map(t => h('em', {}, t)), items.length > 2 ? h('em', {}, `+${items.length - 2}`) : null));
  }

  const list = events.filter(e => e.date === selected).sort(byDate);
  const due = todos.filter(t => t.date === selected);
  const wedding = weddings().filter(w => w.date === selected);
  return [
    card(null,
      h('div', { className: 'monthbar' },
        h('button', { onclick: () => move(-1), 'aria-label': 'Voriger Monat' }, '‹'),
        h('h2', {}, month.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })),
        h('button', { onclick: () => move(1), 'aria-label': 'Nächster Monat' }, '›')),
      h('div', { className: 'calendar' }, cells)),
    card('Am ' + nice(selected),
      h('ul', {},
        wedding.map(w => h('li', {}, h('span', { className: 'ceremony ' + w.key }, '♥ ' + w.label))),
        list.map(e => h('li', {}, h('span', {}, (e.time ? e.time + ' · ' : '') + e.title), delBtn('events', e, e.title))),
        due.map(t => h('li', {}, h('span', {}, `${isDone(t) ? '☑' : '☐'} ${t.text}`), h('small', {}, 'To-do')))),
      form([
        { name: 'title', label: 'Neuer Termin', required: true },
        { name: 'date', label: 'Datum', type: 'date', value: selected, required: true },
        { name: 'time', label: 'Uhrzeit', type: 'time' }
      ], 'Eintragen', v => {
        Store.add('events', v);
        selected = v.date;
        month = new Date(v.date.slice(0, 4), v.date.slice(5, 7) - 1, 1);
      }))
  ];
}

/* ---------- Gäste ---------- */
const GUEST_STATES = ['offen', 'zugesagt', 'abgesagt'];
const PINNED = ['Vegetarisch', 'Vegan']; // haben bei jedem Gast ein festes Zählfeld
const DEFAULT_DIETS = [...PINNED, 'Kein Schweinefleisch', 'Glutenfrei', 'Laktosefrei', 'Nussallergie', 'Kindermenü'];

function dietNames() {
  const used = Store.data.guests.flatMap(g => g.diets.map(d => d.name));
  return [...new Set([...DEFAULT_DIETS, ...used])];
}

// Eine Person kann mehrere Angaben haben, deshalb zählt jede für sich
function dietEditor(g) {
  const save = diets => { Store.update('guests', g.id, { diets }); render(); };
  const listId = 'diets-' + g.id;
  const others = g.diets.filter(d => !PINNED.includes(d.name));
  const pinned = PINNED.map(name => g.diets.find(d => d.name === name) || { name, count: 0 });
  return [
    h('ul', {}, [...pinned, ...others].map(d => h('li', {},
      h('span', {}, d.name, d.count > g.count ? h('small', { className: 'late' }, ' mehr als Personen im Eintrag') : null),
      h('input', {
        type: 'number', className: 'count', min: pinned.includes(d) ? '0' : '1', max: String(g.count), step: '1', value: d.count, 'aria-label': `Personen: ${d.name}`,
        onchange: e => {
          const n = Math.min(g.count, Math.max(pinned.includes(d) ? 0 : 1, Math.round(Number(e.target.value)) || 0));
          save([...pinned, ...others].map(x => x === d ? { ...d, count: n } : x).filter(x => x.count > 0));
        }
      }),
      pinned.includes(d) ? null : h('button', { className: 'del', title: 'Entfernen', 'aria-label': `${d.name} entfernen`, onclick: () => save(g.diets.filter(x => x !== d)) }, '×')))),
    form([
      h('input', { name: 'name', list: listId, required: true, autocomplete: 'off', placeholder: 'Weitere, z. B. Nussallergie', 'aria-label': 'Essgewohnheit oder Unverträglichkeit' }),
      h('input', { name: 'count', className: 'count', type: 'number', min: '1', max: String(g.count), step: '1', value: '1', required: true, 'aria-label': 'Anzahl Personen' })
    ], '+', v => {
      const typed = v.name.trim();
      if (!typed) return;
      // „vegan“ und „Vegan“ gemeinsam zählen
      const name = dietNames().find(x => x.toLowerCase() === typed.toLowerCase()) || typed;
      Store.update('guests', g.id, { diets: [...g.diets.filter(d => d.name !== name), { name, count: Number(v.count) }] });
    }, listId),
    h('datalist', { id: listId }, dietNames().filter(n => !PINNED.includes(n)).map(n => h('option', { value: n })))
  ];
}

// Übersicht fürs Catering, ohne Absagen
function dietSummary() {
  if (!Store.data.guests.length) return null;
  const totals = new Map(PINNED.map(name => [name, { zugesagt: 0, offen: 0, who: [] }]));
  for (const g of Store.data.guests) {
    if (g.status === 'abgesagt') continue;
    for (const d of g.diets) {
      const t = totals.get(d.name) || { zugesagt: 0, offen: 0, who: [] };
      t[g.status === 'zugesagt' ? 'zugesagt' : 'offen'] += Number(d.count) || 0;
      t.who.push(`${g.name} (${d.count})`);
      totals.set(d.name, t);
    }
  }
  return card('Essen & Unverträglichkeiten',
    hint('Ohne Absagen. Wer mehrere Angaben hat, zählt bei jeder mit.'),
    h('ul', {}, [...totals].sort(([a], [b]) => a.localeCompare(b, 'de')).map(([name, t]) => h('li', {},
      h('span', {}, name, h('small', { className: 'who' }, t.who.join(', '))),
      h('small', {}, `${t.zugesagt} zugesagt · ${t.offen} offen`)))));
}

function guestRow(g, onchange) {
  const title = h('span', { className: 'title' });
  const info = h('small');
  const show = () => {
    title.textContent = `${g.name} (${g.count})`;
    info.textContent = [...g.diets.map(d => `${d.count}× ${d.name}`), g.info].filter(Boolean).join(' · ');
  };
  show();
  // Direkt speichern, ohne neu zu zeichnen: so bleibt der Cursor im Feld
  const save = patch => { Store.update('guests', g.id, patch); show(); onchange(); };

  return expandable(g, 'task',
    [title, info, h('select', {
      className: 'status' + (g.status === 'zugesagt' ? ' s2' : ''), 'aria-label': 'Status von ' + g.name,
      onchange: e => { save({ status: e.target.value }); render(); }
    }, GUEST_STATES.map(s => h('option', { value: s, selected: s === g.status }, s)))],
    h('div', { className: 'fields' },
      field('Name oder Familie', h('input', { value: g.name, oninput: e => { if (e.target.value.trim()) save({ name: e.target.value }); } })),
      field('Personen', h('input', { type: 'number', min: '1', step: '1', value: g.count, oninput: e => {
        const n = Number(e.target.value);
        if (!Number.isInteger(n) || n < 1) return;
        save({ count: n });
        // Obergrenze der Essensfelder sofort mitziehen
        e.target.closest('details').querySelectorAll('input.count').forEach(x => { x.max = n; });
      } })),
      field('Notiz (Tisch, Anreise …)', h('input', { value: g.info || '', oninput: e => save({ info: e.target.value }) }))),
    h('h4', {}, 'Essen & Unverträglichkeiten (mit Personenzahl)'),
    dietEditor(g),
    h('button', {
      className: 'danger',
      onclick: () => { if (confirm(`„${g.name}“ löschen?`)) { Store.remove('guests', g.id); render(); } }
    }, 'Gast löschen'));
}

function guestView() {
  const { guests } = Store.data;
  const totals = hint('');
  const showTotals = () => {
    totals.textContent = GUEST_STATES.map(s => `${sum(guests.filter(g => g.status === s), 'count')} ${s}`).join(' · ');
  };
  showTotals();
  return [card('Gästeliste',
    totals,
    form([
      { name: 'name', label: 'Name oder Familie', required: true },
      field('Personen', h('input', { name: 'count', type: 'number', min: '1', step: '1', value: '1', required: true })),
      ...PINNED.map(d => field('davon ' + d.toLowerCase(), h('input', { name: d, type: 'number', min: '0', step: '1', value: '0' }))),
      { name: 'info', label: 'Notiz (Tisch, Anreise …)' }
    ], 'Hinzufügen', v => {
      const count = Number(v.count);
      const diets = PINNED.map(name => ({ name, count: Math.min(count, Number(v[name]) || 0) })).filter(d => d.count);
      Store.add('guests', { name: v.name, info: v.info, count, status: 'offen', diets });
    }),
    [...guests].sort((a, b) => String(a.name).localeCompare(String(b.name), 'de')).map(g => guestRow(g, showTotals))), dietSummary()].filter(Boolean);
}

/* ---------- Budget ---------- */
function budget() {
  const { costs, settings } = Store.data;
  const spent = sum(costs, 'amount');
  const paid = sum(costs.filter(c => c.paid), 'amount');
  return [card('Budget',
    hint(`Geplant ${euro(spent)} von ${euro(settings.budget)} · bezahlt ${euro(paid)}`),
    h('progress', { max: settings.budget || spent || 1, value: spent, 'aria-label': 'Verplantes Budget' }),
    settings.budget && spent > settings.budget ? h('p', { className: 'late' }, `${euro(spent - settings.budget)} über dem Budget`) : null,
    form([
      { name: 'title', label: 'Posten (z. B. Fotograf)', required: true },
      { name: 'amount', label: 'Betrag in €', type: 'number', required: true }
    ], 'Hinzufügen', v => Store.add('costs', { ...v, amount: Number(v.amount), paid: false })),
    h('ul', {}, costs.map(c => h('li', {},
      h('label', {},
        h('input', { type: 'checkbox', checked: !!c.paid, onchange: e => { Store.update('costs', c.id, { paid: e.target.checked }); render(); } }),
        h('span', {}, c.title)),
      h('small', {}, euro(c.amount) + (c.paid ? ' · bezahlt' : '')),
      delBtn('costs', c, c.title)))))];
}

/* ---------- Navigation ---------- */
const TABS = {
  dashboard: ['Dashboard', dashboard],
  kalender: ['Kalender', calendar],
  todos: ['To-dos', todoView],
  notizen: ['Notizen', notes],
  gaeste: ['Gäste', guestView],
  budget: ['Budget', budget]
};

let focusId = null; // Eintrag, der nach dem Zeichnen gezeigt werden soll

function jump(tab, itemId) {
  focusId = itemId;
  if (tab === 'todos') todoMode = 'liste';
  openItems.add(itemId);
  if (location.hash === '#' + tab) render();
  else location.hash = tab;
}

// Änderungen von anderen Geräten zeigen, ohne eine laufende Eingabe zu zerstören
let renderWaiting = false;
function renderWhenIdle() {
  renderWaiting = true;
  const active = document.activeElement;
  const typing = active?.matches('#view input, #view textarea, #view select');
  if (!typing && !document.querySelector('#view form[data-dirty]')) render();
}
addEventListener('input', e => { const f = e.target.closest?.('#view form'); if (f) f.dataset.dirty = '1'; });
// Kurz warten, damit ein Klick, der das Feld verlässt, noch ankommt
addEventListener('focusout', () => setTimeout(() => { if (renderWaiting) renderWhenIdle(); }, 400));

function render() {
  renderWaiting = false;
  const key = TABS[location.hash.slice(1)] ? location.hash.slice(1) : 'dashboard';
  document.getElementById('title').textContent = Store.data.settings.names || 'Unsere Hochzeit';
  document.getElementById('tabs').replaceChildren(...Object.entries(TABS).map(([k, [label]]) =>
    h('a', { href: '#' + k, className: k === key ? 'active' : '' }, label)));
  document.getElementById('view').replaceChildren(...TABS[key][1]());
  if (focusId) {
    const el = [...document.querySelectorAll('[data-id]')].find(x => x.dataset.id === focusId);
    el?.scrollIntoView({ block: 'center' });
    el?.classList.add('flash');
    focusId = null;
  }
}

addEventListener('hashchange', render);
// Änderungen aus einem zweiten Fenster übernehmen
addEventListener('storage', () => Store.reload().then(renderWhenIdle));
Store.ready.then(() => {
  render();
  Sync.start(FIREBASE_CONFIG && firebaseBackend(FIREBASE_CONFIG));
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
