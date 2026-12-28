/* To-dos in drei Ebenen: Thema -> Aufgabe -> Schritt.
   Aufgaben dürfen auch ohne Thema stehen. */
const openItems = new Set(); // aufgeklappte Einträge, überlebt das Neuzeichnen

const isDone = t => t.status === 'Erledigt';
const ofType = type => Store.data.todos.filter(t => t.type === type);
const children = (type, parent) => ofType(type).filter(t => t.parent === parent.id);
const themeOf = t => t.parent ? ofType('thema').find(x => x.id === t.parent) : undefined;
// In einem Thema für eine bestimmte Feier gelten auch die Aufgaben für diese Feier
const weddingOf = t => {
  const task = t.type === 'schritt' ? Store.data.todos.find(x => x.id === t.parent) || t : t;
  return themeOf(task)?.wedding || task.wedding || '';
};
// Das Datum des Themas gilt, solange die Aufgabe kein eigenes hat
const dueOf = t => t.date || themeOf(t)?.date || '';
// Aufgaben mit dem Datum, das für sie gilt (für Kalender, Dashboard und Zeitachse)
const datedTasks = () => ofType('aufgabe').map(t => ({ ...t, date: dueOf(t) }));
// Offenes zuerst, dann von Hand Sortiertes, der Rest nach Datum
const byProgress = (a, b) => {
  const x = a.order ?? Infinity, y = b.order ?? Infinity;
  return isDone(a) - isDone(b) || (x === y ? 0 : x - y)
    || (b.type === 'thema') - (a.type === 'thema') || byDate({ date: dueOf(a) }, { date: dueOf(b) });
};
const linkedNotes = t => Store.data.notes.filter(n => n.todos.includes(t.id));

const field = (label, control) => h('label', { className: 'field' }, h('span', {}, label), control);

function picker(label, options, current, onpick, name) {
  return h('select', { 'aria-label': label, ...(name ? { name } : {}), onchange: e => onpick(e.target.value) },
    options.map(([value, text]) => h('option', { value, selected: value === current }, text)));
}

// Verknüpfungen: anklicken springt zum Eintrag, × löst nur die Verbindung
function links(entries, addLabel, options, onadd) {
  return h('div', { className: 'links' },
    entries.map(e => h('span', { className: 'chip' },
      h('button', { type: 'button', onclick: e.go }, e.text),
      h('button', { type: 'button', title: 'Verknüpfung lösen', 'aria-label': `Verknüpfung mit ${e.text} lösen`, onclick: e.unlink }, '×'))),
    options.length ? picker(addLabel, [['', addLabel], ...options], '', v => { if (v) onadd(v); }) : null);
}

function link(noteId, todoId, on) {
  const note = Store.data.notes.find(n => n.id === noteId);
  const rest = note.todos.filter(t => t !== todoId);
  Store.update('notes', noteId, { todos: on ? [...rest, todoId] : rest });
}

function noteLinks(t) {
  const linked = linkedNotes(t);
  return links(
    linked.map(n => ({
      text: '📝 ' + (n.title || 'Ohne Titel'),
      go: () => jump('notizen', n.id),
      unlink: () => { link(n.id, t.id, false); render(); }
    })),
    '+ Notiz verknüpfen …',
    [['__neu__', 'Neue Notiz anlegen'], ...Store.data.notes.filter(n => !linked.includes(n)).map(n => [n.id, n.title || 'Ohne Titel'])],
    v => {
      if (v === '__neu__') {
        const noteId = Store.add('notes', {
          title: t.text, link: '', text: '', files: [], todos: [t.id],
          category: (themeOf(t) || t).category || ''
        });
        if (noteId) jump('notizen', noteId);
      } else { link(v, t.id, true); render(); }
    });
}

// Aufklappbarer Eintrag; merkt sich, ob er offen ist
function expandable(t, className, summary, ...body) {
  return h('details', {
    className, 'data-id': t.id, open: openItems.has(t.id),
    ontoggle: e => { if (e.target.open) openItems.add(t.id); else openItems.delete(t.id); }
  }, h('summary', {}, summary), h('div', { className: 'body' }, body));
}

function titleField(t, titleEl) {
  return field('Titel', h('input', {
    value: t.text,
    oninput: e => {
      if (!e.target.value.trim()) return;
      Store.update('todos', t.id, { text: e.target.value });
      titleEl.textContent = e.target.value;
    }
  }));
}

/* ---------- Verschieben und Einklappen ---------- */
// Eingeklappte Themen merkt sich jedes Gerät für sich
const FOLD_KEY = 'hochzeitsplaner.eingeklappt';
let folded = new Set();
try { folded = new Set(JSON.parse(localStorage.getItem(FOLD_KEY))); } catch { /* nichts gemerkt */ }
function fold(ids, on) {
  ids.forEach(x => { if (on) folded.add(x); else folded.delete(x); });
  try { localStorage.setItem(FOLD_KEY, JSON.stringify([...folded])); } catch { /* nur für diese Sitzung */ }
}

// Alle Einträge derselben Liste in ihrer Reihenfolge, auch gerade ausgefilterte
function siblingsOf(t) {
  const theme = themeOf(t);
  return Store.data.todos.filter(x => x.type !== 'schritt' && isDone(x) === isDone(t) && (theme
    ? themeOf(x) === theme
    : !themeOf(x) && (x.category || '') === (t.category || ''))).sort(byProgress);
}

// Setzt t hinter prevId oder, ohne Vorgänger, vor nextId. Meist ändert sich nur t selbst.
function moveTodo(t, prevId, nextId) {
  const list = siblingsOf(t).filter(x => x !== t);
  const at = id => list.findIndex(x => x.id === id);
  const i = at(prevId) >= 0 ? at(prevId) + 1 : Math.max(0, at(nextId));
  const before = list[i - 1]?.order, after = list[i]?.order;
  const known = list.slice(0, i).every(x => typeof x.order === 'number');
  const order = i === 0 ? (after ?? 1) - 1 : after === undefined ? before + 1 : (before + after) / 2;
  if (known && (i === 0 || order > before) && (after === undefined || order < after)) {
    Store.update('todos', t.id, { order });
    return;
  }
  list.splice(i, 0, t);
  list.forEach((x, n) => { if (x.order !== n) Store.update('todos', x.id, { order: n }); });
}

let dragging = false; // solange nichts neu zeichnen

const rowById = id => [...document.querySelectorAll('[data-sort]')].find(x => x.dataset.id === id);
const rowOf = el => el.closest('[data-sort]');
// Nachbar in derselben Liste; Erledigtes bleibt unter dem Offenen
function neighbour(row, step) {
  let el = row;
  do el = step < 0 ? el.previousElementSibling : el.nextElementSibling; while (el && !el.dataset.sort);
  return el?.dataset.sort === row.dataset.sort ? el : null;
}
function drop(row) {
  if (row.dataset.sort === 'kategorie') {
    moveCategory(row.dataset.category, neighbour(row, -1)?.dataset.category, neighbour(row, 1)?.dataset.category);
    render();
    return;
  }
  const t = Store.data.todos.find(x => x.id === row.dataset.id); // könnte inzwischen gelöscht sein
  if (t) moveTodo(t, neighbour(row, -1)?.dataset.id, neighbour(row, 1)?.dataset.id);
  render();
}

function startDrag(e) {
  if (e.button || dragging) return;
  e.preventDefault();
  const row = rowOf(e.currentTarget);
  const pointer = e.pointerId;
  let y = e.clientY, moved = false, frame = 0;
  dragging = true;
  row.classList.add('dragging');
  // Beim Verschieben ganzer Kategorien nur die Überschriften zeigen, die gezogene bleibt unterm Finger
  const view = document.getElementById('view');
  const wholeCategory = row.dataset.sort === 'kategorie';
  if (wholeCategory) {
    const top = row.getBoundingClientRect().top;
    view.classList.add('sorting');
    scrollBy(0, row.getBoundingClientRect().top - top);
    view.style.marginTop = Math.max(0, top - row.getBoundingClientRect().top) + 'px';
  }

  // Verschoben werden die Nachbarn, damit das gezogene Element im Dokument bleibt
  const middle = el => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
  const place = () => {
    for (let el; (el = neighbour(row, -1)) && y < middle(el); moved = true) row.after(el);
    for (let el; (el = neighbour(row, 1)) && y > middle(el); moved = true) row.before(el);
  };
  const tick = () => { // am Rand mitscrollen
    const speed = y < 70 ? -10 : y > innerHeight - 70 ? 10 : 0;
    if (speed) { scrollBy(0, speed); place(); }
    frame = requestAnimationFrame(tick);
  };
  const move = ev => { if (ev.pointerId === pointer) { y = ev.clientY; place(); } };
  const end = ev => {
    if (ev.pointerId !== pointer) return;
    cancelAnimationFrame(frame);
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', end);
    removeEventListener('pointercancel', end);
    dragging = false;
    view.classList.remove('sorting');
    view.style.marginTop = '';
    if (moved && ev.type === 'pointerup') drop(row); else render();
    if (wholeCategory) rowById(row.dataset.id)?.scrollIntoView({ block: 'nearest' });
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);
  frame = requestAnimationFrame(tick);
}

const grip = label => h('span', {
  className: 'grip', role: 'button', tabIndex: 0, title: 'Ziehen zum Verschieben', 'aria-label': `${label} verschieben, mit Pfeiltasten hoch und runter`,
  onpointerdown: startDrag,
  onclick: e => { e.preventDefault(); e.stopPropagation(); },
  onkeydown: e => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const row = rowOf(e.currentTarget);
    const other = neighbour(row, step);
    if (!other) return;
    if (step < 0) row.after(other); else row.before(other);
    drop(row);
    rowById(row.dataset.id)?.querySelector('.grip').focus();
  }
}, '⠿');

function taskRow(t) {
  const steps = children('schritt', t);
  const theme = themeOf(t);
  const title = h('span', { className: 'title' }, t.text);
  const meta = h('small');
  const showMeta = () => {
    const due = dueOf(t);
    const late = !isDone(t) && due && due < iso(new Date());
    const notes = linkedNotes(t).length;
    meta.className = late ? 'late' : '';
    meta.textContent = [
      t.who, due && nice(due) + (t.date ? '' : ' (Thema)'),
      steps.length && `${steps.filter(isDone).length}/${steps.length} Schritte`,
      notes && `📝 ${notes}`
    ].filter(Boolean).join(' · ');
  };
  showMeta();

  const row = expandable(t, 'task' + (isDone(t) ? ' done' : ''),
    [grip(t.text), title, theme?.wedding ? null : weddingTag(t.wedding), meta, h('select', {
      className: 'status s' + STATUS.indexOf(t.status), 'aria-label': `Status von ${t.text}`,
      onchange: e => { Store.update('todos', t.id, { status: e.target.value }); render(); }
    }, STATUS.map(s => h('option', { value: s, selected: s === t.status }, s)))],
    h('h4', {}, 'Schritte'),
    steps.length ? h('ul', {}, steps.map(s => h('li', { className: isDone(s) ? 'done' : '' },
      h('label', {},
        h('input', { type: 'checkbox', checked: isDone(s), onchange: e => { Store.update('todos', s.id, { status: e.target.checked ? 'Erledigt' : 'Offen' }); render(); } }),
        h('span', {}, s.text)),
      delBtn('todos', s, s.text)))) : null,
    form([{ name: 'text', label: 'Neuer Schritt', required: true }], '+', v =>
      Store.add('todos', { ...v, type: 'schritt', parent: t.id, status: 'Offen' }), 'step-' + t.id),
    h('h4', {}, 'Notizen'), noteLinks(t),
    h('h4', {}, 'Details'),
    h('div', { className: 'fields' },
      titleField(t, title),
      field('Beginn (optional)', h('input', { type: 'date', value: t.start || '', oninput: e => Store.update('todos', t.id, { start: e.target.value }) })),
      field(theme?.date ? `Fällig am (leer: ${nice(theme.date)} vom Thema)` : 'Fällig am', h('input', { type: 'date', value: t.date || '', oninput: e => { Store.update('todos', t.id, { date: e.target.value }); showMeta(); } })),
      field('Wer?', picker('Wer?', people(t.who).map(w => [w, w]), t.who, who => { Store.update('todos', t.id, { who }); showMeta(); })),
      field('Thema', picker('Thema', [['', 'Kein Thema'], ...ofType('thema').map(x => [x.id, x.text])], theme ? theme.id : '', parent => {
        // Ohne Thema behält die Aufgabe dessen Kategorie
        Store.update('todos', t.id, { parent, category: parent ? '' : (theme && theme.category) || '', wedding: weddingOf(t), date: parent ? t.date || '' : dueOf(t) });
        render();
      })),
      theme?.wedding ? null : field('Feier', weddingPicker(t.wedding, wedding => { Store.update('todos', t.id, { wedding }); render(); })),
      theme ? null : field('Kategorie', categorySelect(t.category, 'Kategorie', c => { Store.update('todos', t.id, { category: c }); render(); }))),
    h('button', {
      className: 'danger', onclick: () => {
        if (!confirm(`Aufgabe „${t.text}“${steps.length ? ` mit ${steps.length} Schritten` : ''} löschen?`)) return;
        steps.forEach(s => Store.remove('todos', s.id));
        Store.remove('todos', t.id);
        render();
      }
    }, 'Aufgabe löschen'));
  row.dataset.sort = isDone(t) ? '1' : '0';
  return row;
}

function themeBox(theme) {
  const all = children('aufgabe', theme);
  const tasks = all.filter(t => shows(weddingOf(t))).sort(byProgress);
  const done = tasks.filter(isDone).length;
  const title = h('span', { className: 'title' }, theme.text);
  const meta = h('small');
  const showMeta = () => {
    meta.textContent = [`${done}/${tasks.length} erledigt`, theme.date && `fällig ${nice(theme.date)}`].filter(Boolean).join(' · ');
  };
  showMeta();
  const closed = folded.has(theme.id);
  const editing = openItems.has(theme.id);

  return h('div', { className: 'theme' + (closed ? ' folded' : ''), 'data-id': theme.id, 'data-sort': '0' },
    h('div', { className: 'theme-head' },
      grip(theme.text),
      h('button', { className: 'fold', 'aria-expanded': String(!closed), title: closed ? 'Ausklappen' : 'Einklappen', onclick: () => { fold([theme.id], !closed); render(); } },
        h('b', { className: 'badge' }, 'Thema'), title, weddingTag(theme.wedding), meta),
      h('button', {
        className: 'edit' + (editing ? ' active' : ''), title: 'Thema bearbeiten', 'aria-label': `Thema ${theme.text} bearbeiten`, 'aria-expanded': String(editing),
        onclick: () => { if (editing) openItems.delete(theme.id); else openItems.add(theme.id); render(); }
      }, '✎')),
    editing ? h('div', { className: 'body' },
      h('div', { className: 'fields' },
        titleField(theme, title),
        field('Fällig am (für alle Aufgaben ohne eigenes Datum)', h('input', {
          type: 'date', value: theme.date || '',
          oninput: e => { Store.update('todos', theme.id, { date: e.target.value }); showMeta(); },
          onblur: () => { renderWaiting = true; } // danach zeigen auch die Aufgaben das neue Datum
        })),
        field('Feier', weddingPicker(theme.wedding, wedding => { Store.update('todos', theme.id, { wedding }); render(); })),
        field('Kategorie', categorySelect(theme.category, 'Kategorie', c => { Store.update('todos', theme.id, { category: c }); render(); }))),
      h('h4', {}, 'Notizen'), noteLinks(theme),
      h('button', {
        className: 'danger', onclick: () => {
          if (!confirm(`Thema „${theme.text}“ löschen?${all.length ? ' Die Aufgaben darin bleiben erhalten.' : ''}`)) return;
          all.forEach(t => Store.update('todos', t.id, { parent: '', category: theme.category || '', wedding: weddingOf(t), date: dueOf(t) }));
          Store.remove('todos', theme.id);
          render();
        }
      }, 'Thema löschen')) : null,
    h('progress', { max: tasks.length || 1, value: done, 'aria-label': `Fortschritt ${theme.text}` }),
    closed ? null : [
      tasks.map(taskRow),
      form([{ name: 'text', label: 'Neue Aufgabe in diesem Thema', required: true }], '+', v =>
        Store.add('todos', { ...v, type: 'aufgabe', parent: theme.id, date: '', who: 'Beide', category: '', wedding: theme.wedding || newWedding(), status: 'Offen' }), 'task-' + theme.id)
    ]);
}

let todoMode = 'liste';

function todoView() {
  const mode = (key, label) => h('button', {
    className: todoMode === key ? 'active' : '', 'aria-pressed': String(todoMode === key),
    onclick: () => { todoMode = key; render(); }
  }, label);
  return [
    weddingFilter(),
    h('div', { className: 'modes' }, mode('liste', 'Liste'), mode('zeitachse', 'Zeitachse')),
    ...(todoMode === 'liste' ? todoList() : timelineView())
  ];
}

function todoList() {
  // Ein Thema bleibt ausgeblendet, wenn alle seine Aufgaben zur anderen Feier gehören
  const themes = ofType('thema').filter(x => {
    const tasks = children('aufgabe', x);
    return shows(x.wedding) && (!tasks.length || tasks.some(t => shows(weddingOf(t))));
  });
  const loose = ofType('aufgabe').filter(t => !themeOf(t) && shows(t.wedding));
  return [
    card('Neu anlegen',
      hint('Ein Thema bündelt Aufgaben, eine Aufgabe kann Schritte haben. Am Griff ⠿ lässt sich alles verschieben.'),
      form([
        { name: 'text', label: 'Was ist zu tun?', required: true },
        picker('Art', [['aufgabe', 'Aufgabe'], ['thema', 'Thema']], 'aufgabe', () => {}, 'type'),
        { name: 'date', label: 'Fällig am', type: 'date' },
        { name: 'who', label: 'Wer?', options: people() },
        weddingPicker(newWedding(), () => {}, 'wedding'),
        categorySelect(lastCategory.todos, 'Kategorie', c => { lastCategory.todos = c; })
      ], 'Hinzufügen', v => Store.add('todos', v.type === 'thema'
        ? { text: v.text, type: 'thema', date: v.date, category: v.category, wedding: v.wedding, status: 'Offen' }
        : { ...v, status: 'Offen' }))),
    themes.length ? h('div', { className: 'modes' },
      h('button', { onclick: () => { fold(themes.map(x => x.id), true); openItems.clear(); render(); } }, 'Alle einklappen'),
      h('button', { onclick: () => { fold(themes.map(x => x.id), false); render(); } }, 'Alle ausklappen')) : null,
    ...grouped([...themes, ...loose].sort(byProgress)).map(([category, items]) => {
      const tasks = items.flatMap(i => i.type === 'thema' ? children('aufgabe', i).filter(t => shows(weddingOf(t))) : [i]);
      return sortableCategory(card(`${category || NO_CATEGORY} (${tasks.filter(t => !isDone(t)).length} offen)`,
        items.map(i => i.type === 'thema' ? themeBox(i) : taskRow(i))), category);
    })
  ].filter(Boolean);
}
