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
const byProgress = (a, b) => isDone(a) - isDone(b) || byDate(a, b);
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

function taskRow(t) {
  const steps = children('schritt', t);
  const theme = themeOf(t);
  const title = h('span', { className: 'title' }, t.text);
  const meta = h('small');
  const showMeta = () => {
    const late = !isDone(t) && t.date && t.date < iso(new Date());
    const notes = linkedNotes(t).length;
    meta.className = late ? 'late' : '';
    meta.textContent = [
      t.who, nice(t.date),
      steps.length && `${steps.filter(isDone).length}/${steps.length} Schritte`,
      notes && `📝 ${notes}`
    ].filter(Boolean).join(' · ');
  };
  showMeta();

  return expandable(t, 'task' + (isDone(t) ? ' done' : ''),
    [title, theme?.wedding ? null : weddingTag(t.wedding), meta, h('select', {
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
      field('Fällig am', h('input', { type: 'date', value: t.date || '', oninput: e => { Store.update('todos', t.id, { date: e.target.value }); showMeta(); } })),
      field('Wer?', picker('Wer?', people(t.who).map(w => [w, w]), t.who, who => { Store.update('todos', t.id, { who }); showMeta(); })),
      field('Thema', picker('Thema', [['', 'Kein Thema'], ...ofType('thema').map(x => [x.id, x.text])], theme ? theme.id : '', parent => {
        // Ohne Thema behält die Aufgabe dessen Kategorie
        Store.update('todos', t.id, { parent, category: parent ? '' : (theme && theme.category) || '', wedding: weddingOf(t) });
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
}

function themeBox(theme) {
  const all = children('aufgabe', theme);
  const tasks = all.filter(t => shows(weddingOf(t))).sort(byProgress);
  const done = tasks.filter(isDone).length;
  const title = h('span', { className: 'title' }, theme.text);
  return h('div', { className: 'theme' },
    expandable(theme, 'theme-head',
      [h('b', { className: 'badge' }, 'Thema'), title, weddingTag(theme.wedding), h('small', {}, `${done}/${tasks.length} erledigt`)],
      h('h4', {}, 'Notizen'), noteLinks(theme),
      h('h4', {}, 'Details'),
      h('div', { className: 'fields' },
        titleField(theme, title),
        field('Feier', weddingPicker(theme.wedding, wedding => { Store.update('todos', theme.id, { wedding }); render(); })),
        field('Kategorie', categorySelect(theme.category, 'Kategorie', c => { Store.update('todos', theme.id, { category: c }); render(); }))),
      h('button', {
        className: 'danger', onclick: () => {
          if (!confirm(`Thema „${theme.text}“ löschen?${all.length ? ' Die Aufgaben darin bleiben erhalten.' : ''}`)) return;
          all.forEach(t => Store.update('todos', t.id, { parent: '', category: theme.category || '', wedding: weddingOf(t) }));
          Store.remove('todos', theme.id);
          render();
        }
      }, 'Thema löschen')),
    h('progress', { max: tasks.length || 1, value: done, 'aria-label': `Fortschritt ${theme.text}` }),
    tasks.map(taskRow),
    form([{ name: 'text', label: 'Neue Aufgabe in diesem Thema', required: true }], '+', v =>
      Store.add('todos', { ...v, type: 'aufgabe', parent: theme.id, date: '', who: 'Beide', category: '', wedding: theme.wedding || newWedding(), status: 'Offen' }), 'task-' + theme.id));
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
  const loose = ofType('aufgabe').filter(t => !themeOf(t) && shows(t.wedding)).sort(byProgress);
  return [
    card('Neu anlegen',
      hint('Ein Thema bündelt Aufgaben, eine Aufgabe kann Schritte haben. Zum Bearbeiten antippen.'),
      form([
        { name: 'text', label: 'Was ist zu tun?', required: true },
        picker('Art', [['aufgabe', 'Aufgabe'], ['thema', 'Thema']], 'aufgabe', () => {}, 'type'),
        { name: 'date', label: 'Fällig am', type: 'date' },
        { name: 'who', label: 'Wer?', options: people() },
        weddingPicker(newWedding(), () => {}, 'wedding'),
        categorySelect(lastCategory.todos, 'Kategorie', c => { lastCategory.todos = c; })
      ], 'Hinzufügen', v => Store.add('todos', v.type === 'thema'
        ? { text: v.text, type: 'thema', category: v.category, wedding: v.wedding, status: 'Offen' }
        : { ...v, status: 'Offen' }))),
    ...grouped([...themes, ...loose]).map(([category, items]) => {
      const tasks = items.flatMap(i => i.type === 'thema' ? children('aufgabe', i).filter(t => shows(weddingOf(t))) : [i]);
      return card(`${category || NO_CATEGORY} (${tasks.filter(t => !isDone(t)).length} offen)`,
        items.map(i => i.type === 'thema' ? themeBox(i) : taskRow(i)));
    })
  ];
}
