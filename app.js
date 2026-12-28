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

// To-dos und Gäste gelten für eine der Feiern oder (leer) für beide
let weddingShown = ''; // Filter, gilt gemeinsam für To-dos und Gäste
const shows = key => !weddingShown || !key || key === weddingShown;
const newWedding = () => weddingShown; // Neues landet in der gerade gezeigten Liste
const weddingTag = key => {
  const w = WEDDINGS.find(x => x.key === key);
  return w ? h('b', { className: 'tag ' + w.key }, w.label) : null;
};
const weddingPicker = (current, onpick, name) =>
  picker('Für welche Feier?', [['', 'Beide Feiern'], ...WEDDINGS.map(w => [w.key, w.label])], current || '', onpick, name);
const weddingFilter = () => h('div', { className: 'modes', role: 'group', 'aria-label': 'Feier' },
  [{ key: '', label: 'Alle' }, ...WEDDINGS].map(w => h('button', {
    className: `filter ${w.key}${weddingShown === w.key ? ' active' : ''}`, 'aria-pressed': String(weddingShown === w.key),
    onclick: () => { weddingShown = w.key; render(); }
  }, w.label)));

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

// Von Hand sortierte Kategorien zuerst, neue alphabetisch dahinter, „Ohne Kategorie“ zuletzt
function byCategory(a, b) {
  const order = Store.data.settings.categoryOrder;
  const rank = c => order.includes(c) ? order.indexOf(c) : order.length + (c ? 0 : 1);
  return rank(a) - rank(b) || a.localeCompare(b, 'de');
}

// Setzt eine Kategorie hinter prev oder, ohne Vorgänger, vor next
function moveCategory(category, prev, next) {
  const { categoryOrder } = Store.data.settings;
  const list = [...new Set([...categoryOrder, ...categories(), ''])].sort(byCategory).filter(c => c !== category);
  list.splice(prev !== undefined ? list.indexOf(prev) + 1 : Math.max(0, list.indexOf(next)), 0, category);
  // Folgen auf „Ohne Kategorie“ nur ungenutzte, bleibt sie die letzte und neue landen davor
  const used = new Set([...Store.data.todos, ...Store.data.notes].map(x => x.category));
  const none = list.indexOf('');
  if (!list.slice(none + 1).some(c => used.has(c))) list.splice(none, 1);
  Store.settings({ categoryOrder: list });
}

// Macht eine Kategorie-Gruppe verschiebbar; der Griff steckt in der Überschrift
function sortableCategory(el, category) {
  el.dataset.sort = 'kategorie';
  el.dataset.id = 'kategorie:' + category;
  el.dataset.category = category;
  el.querySelector('h2').prepend(grip(category || NO_CATEGORY));
  return el;
}

// Liefert [Kategorie, Einträge] in der Reihenfolge der Kategorien
function grouped(items) {
  const groups = new Map();
  for (const item of items) {
    const key = item.category || '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups].sort(([a], [b]) => byCategory(a, b));
}

/* ---------- Dashboard ---------- */
function dashboard() {
  const { settings: s, events, costs, images } = Store.data;
  const today = iso(new Date());
  const open = datedTasks().filter(t => !isDone(t)).sort(byDate);
  const next = events.filter(e => e.date >= today).sort(byDate).slice(0, 4);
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
      WEDDINGS.map(w => stat(`${headcount(w, 'zugesagt')} / ${headcount(w)}`, `zugesagt · ${w.label}`, 'gaeste', 'reply ' + w.key)),
      stat(String(open.length), 'offene To-dos', 'todos'),
      stat(euro(s.budget - spent), 'Budget übrig', 'budget')),
    h('div', { className: 'grid' },
      card('Als Nächstes zu tun', rows(open.slice(0, 5), t => [t.text, weddingTag(weddingOf(t))], 'Noch keine To-dos.')),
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
  const { events } = Store.data;
  const todos = datedTasks();
  const y = month.getFullYear(), m = month.getMonth();
  const offset = (month.getDay() + 6) % 7; // Woche beginnt am Montag
  const length = new Date(y, m + 1, 0).getDate();
  const move = step => { month = new Date(y, m + step, 1); render(); };

  const cells = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(d => h('b', {}, d));
  for (let i = 0; i < offset; i++) cells.push(h('span'));
  for (let d = 1; d <= length; d++) {
    const date = iso(new Date(y, m, d));
    const items = [
      ...events.filter(e => e.date === date).map(e => [e.title, '']),
      ...todos.filter(t => t.date === date && !isDone(t)).map(t => ['☐ ' + t.text, weddingOf(t)])
    ];
    const wedding = weddings().filter(w => w.date === date);
    items.unshift(...wedding.map(w => ['♥ ' + w.label, w.key]));
    cells.push(h('button', {
      className: ['day', date === selected && 'selected', date === iso(new Date()) && 'today', wedding.length && 'wedding ' + wedding.at(-1).key].filter(Boolean).join(' '),
      'aria-label': `${nice(date)}, ${items.length} Einträge`,
      onclick: () => { selected = date; render(); }
    }, h('span', {}, String(d)), items.slice(0, 2).map(([text, key]) => h('em', { className: key }, text)), items.length > 2 ? h('em', {}, `+${items.length - 2}`) : null));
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
        due.map(t => h('li', {}, h('span', {}, `${isDone(t) ? '☑' : '☐'} ${t.text}`), weddingTag(weddingOf(t)), h('small', {}, 'To-do')))),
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

/* ---------- Gäste: Gruppe (Familie, Paar) -> einzelne Personen ---------- */
const GUEST_STATES = ['offen', 'zugesagt', 'abgesagt'];
const PINNED = ['Vegetarisch', 'Vegan']; // haben bei jeder Person einen festen Knopf
const DEFAULT_DIETS = [...PINNED, 'Kein Schweinefleisch', 'Glutenfrei', 'Laktosefrei', 'Nussallergie', 'Kindermenü'];

const newPerson = (name = '') => ({ id: Math.random().toString(36).slice(2, 10), name, diets: [] });
const invitedTo = g => WEDDINGS.filter(w => !g.wedding || g.wedding === w.key);
// Zu- und Absage gilt je Feier; „status“ stammt aus der Zeit mit nur einem Termin
const replyField = { civil: 'statusCivil', date: 'statusDate' };
const replyOf = (g, w) => g[replyField[w.key]] || g.status || 'offen';
const headcount = (w, state) => Store.data.guests
  .filter(g => invitedTo(g).includes(w) && (!state || replyOf(g, w) === state))
  .reduce((n, g) => n + g.people.length, 0);

function dietNames() {
  const used = Store.data.guests.flatMap(g => g.people.flatMap(p => p.diets));
  return [...new Set([...DEFAULT_DIETS, ...used])];
}

// Übersicht fürs Catering, je Feier und ohne Absagen
function dietSummary(w) {
  const totals = new Map(PINNED.map(name => [name, { zugesagt: 0, offen: 0, who: [] }]));
  for (const g of Store.data.guests) {
    const reply = replyOf(g, w);
    if (!invitedTo(g).includes(w) || reply === 'abgesagt') continue;
    g.people.forEach((p, i) => p.diets.forEach(d => {
      const t = totals.get(d) || { zugesagt: 0, offen: 0, who: [] };
      t[reply === 'zugesagt' ? 'zugesagt' : 'offen']++;
      t.who.push(p.name ? `${p.name} (${g.name})` : g.people.length > 1 ? `${g.name}, Person ${i + 1}` : g.name);
      totals.set(d, t);
    }));
  }
  return card(null,
    h('h2', { className: 'ceremony ' + w.key }, 'Essen: ' + w.label),
    hint('Ohne Absagen. Wer mehrere Angaben hat, zählt bei jeder mit.'),
    h('ul', {}, [...totals].sort(([a], [b]) => a.localeCompare(b, 'de')).map(([name, t]) => h('li', {},
      h('span', {}, name, h('small', { className: 'who' }, t.who.join(', '))),
      h('small', {}, `${t.zugesagt} zugesagt · ${t.offen} offen`)))));
}

function personRow(g, p, index, savePeople) {
  const label = () => p.name || `Person ${index + 1}`;
  const patch = change => savePeople(list => list.map(x => x.id === p.id ? { ...x, ...change } : x));
  const setDiets = diets => { patch({ diets }); render(); };
  const has = d => p.diets.includes(d);
  const toggle = d => setDiets(has(d)
    ? p.diets.filter(x => x !== d)
    // Vegetarisch und Vegan schließen sich aus, sonst würde doppelt gezählt
    : [...p.diets.filter(x => !(PINNED.includes(d) && PINNED.includes(x))), d]);

  return h('div', { className: 'person' },
    h('input', {
      value: p.name, placeholder: `Vorname (Person ${index + 1})`, 'aria-label': `Vorname Person ${index + 1}`,
      oninput: e => { p = { ...p, name: e.target.value.trim() }; patch({ name: p.name }); }
    }),
    h('div', { className: 'links' },
      PINNED.map(d => h('button', { className: 'toggle' + (has(d) ? ' on' : ''), 'aria-pressed': String(has(d)), onclick: () => toggle(d) }, d)),
      p.diets.filter(d => !PINNED.includes(d)).map(d => h('button', {
        className: 'toggle on', title: 'Entfernen', 'aria-label': `${d} entfernen`, onclick: () => toggle(d)
      }, d + ' ×')),
      picker('Weitere Angabe', [['', '+ Weitere …'], ...dietNames().filter(d => !PINNED.includes(d) && !has(d)).map(d => [d, d]), ['__neu__', 'Eigene Angabe …']], '', v => {
        if (v === '__neu__') {
          const typed = (prompt('Essgewohnheit oder Unverträglichkeit:') || '').trim();
          // „vegan“ und „Vegan“ gemeinsam zählen
          v = dietNames().find(d => d.toLowerCase() === typed.toLowerCase()) || typed;
        }
        if (v && !has(v)) toggle(v); else render();
      })),
    g.people.length > 1 ? h('button', {
      className: 'del', title: 'Person entfernen', 'aria-label': `${label()} entfernen`,
      onclick: () => {
        if (!confirm(`${label()} aus „${g.name}“ entfernen?`)) return;
        savePeople(list => list.filter(x => x.id !== p.id));
        render();
      }
    }, '×') : null);
}

function guestRow(g, onchange) {
  const title = h('span', { className: 'title' });
  const info = h('small');
  const show = () => {
    title.textContent = `${g.name} (${g.people.length})`;
    const names = g.people.map(p => [p.name, p.diets.join(', ')]).filter(([n, d]) => n || d);
    info.textContent = [names.map(([n, d]) => d ? `${n || '?'} (${d})` : n).join(', '), g.info].filter(Boolean).join(' · ');
  };
  show();
  // Direkt speichern, ohne neu zu zeichnen: so bleibt der Cursor im Feld
  const save = patch => { Store.update('guests', g.id, patch); show(); onchange(); };
  const savePeople = change => save({ people: change(g.people) });

  return expandable(g, 'task guest',
    [title, weddingTag(g.wedding), info, h('div', { className: 'replies' }, invitedTo(g).filter(w => shows(w.key)).map(w =>
      field(w.label, h('select', {
        className: 'status ceremony ' + w.key, 'aria-label': `${w.label}: Antwort von ${g.name}`,
        onchange: e => { save({ [replyField[w.key]]: e.target.value }); render(); }
      }, GUEST_STATES.map(s => h('option', { value: s, selected: s === replyOf(g, w) }, s))))))],
    h('h4', {}, 'Personen'),
    g.people.map((p, i) => personRow(g, p, i, savePeople)),
    h('button', { onclick: () => { savePeople(list => [...list, newPerson()]); render(); } }, '+ Person'),
    h('h4', {}, 'Gruppe'),
    h('div', { className: 'fields' },
      field('Familie, Paar oder Name', h('input', { value: g.name, oninput: e => { if (e.target.value.trim()) save({ name: e.target.value }); } })),
      field('Eingeladen zu', weddingPicker(g.wedding, wedding => { save({ wedding }); render(); })),
      field('Notiz (Tisch, Anreise …)', h('input', { value: g.info || '', oninput: e => save({ info: e.target.value }) }))),
    h('button', {
      className: 'danger',
      onclick: () => { if (confirm(`„${g.name}“ mit ${g.people.length} Person(en) löschen?`)) { Store.remove('guests', g.id); render(); } }
    }, 'Gruppe löschen'));
}

function guestView() {
  const shownWeddings = WEDDINGS.filter(w => shows(w.key));
  const guests = Store.data.guests.filter(g => shows(g.wedding));
  const totals = shownWeddings.map(() => hint(''));
  const showTotals = () => shownWeddings.forEach((w, i) => totals[i].replaceChildren(
    h('b', { className: 'ceremony ' + w.key }, w.label + ': '),
    GUEST_STATES.map(s => `${headcount(w, s)} ${s}`).join(' · ')));
  showTotals();
  return [weddingFilter(), card('Gästeliste',
    totals,
    form([
      field('Familie, Paar oder Name', h('input', { name: 'name', required: true })),
      field('Vornamen, mit Komma', h('input', { name: 'names', placeholder: 'Lena, Tom', autocomplete: 'off' })),
      field('Personen', h('input', { name: 'count', type: 'number', min: '1', max: '30', step: '1', placeholder: 'auto' })),
      field('Eingeladen zu', weddingPicker(newWedding(), () => {}, 'wedding')),
      field('Notiz', h('input', { name: 'info', placeholder: 'Tisch, Anreise …' }))
    ], 'Hinzufügen', v => {
      const names = v.names.split(',').map(n => n.trim()).filter(Boolean);
      const size = Math.max(1, names.length, Number(v.count) || 0);
      const added = Store.add('guests', {
        name: v.name, info: v.info, wedding: v.wedding, status: 'offen',
        people: Array.from({ length: size }, (_, i) => newPerson(names[i]))
      });
      if (added) openItems.add(added); // gleich aufklappen, um das Essen einzutragen
    }),
    guests.sort((a, b) => String(a.name).localeCompare(String(b.name), 'de')).map(g => guestRow(g, showTotals))),
  ...(guests.length ? shownWeddings.map(dietSummary) : [])];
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
  weddingShown = ''; // sonst könnte der Filter das Ziel verstecken
  if (tab === 'todos') todoMode = 'liste';
  openItems.add(itemId);
  const theme = tab === 'todos' && themeOf(Store.data.todos.find(t => t.id === itemId) || {});
  if (theme) fold([theme.id], false);
  if (location.hash === '#' + tab) render();
  else location.hash = tab;
}

// Änderungen von anderen Geräten zeigen, ohne eine laufende Eingabe zu zerstören
let renderWaiting = false;
function renderWhenIdle() {
  renderWaiting = true;
  const active = document.activeElement;
  const typing = active?.matches('#view input, #view textarea, #view select');
  if (!dragging && !typing && !document.querySelector('#view form[data-dirty]')) render();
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
