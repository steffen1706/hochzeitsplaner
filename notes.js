/* Notizen: Titel, Link, Text, Bilder und verknüpfte To-dos */

// Nur echte Webadressen werden anklickbar (kein javascript: o. Ä.)
function webUrl(text) {
  const value = (text || '').trim();
  if (!value) return '';
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(value) ? value : 'https://' + value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch { return ''; }
}

async function addNoteImages(noteId, fileList) {
  for (const file of fileList) {
    const fileId = await storeImage(file, 1600);
    const note = Store.data.notes.find(n => n.id === noteId);
    if (fileId && note) Store.update('notes', noteId, { files: [...note.files, fileId] });
  }
  render();
}

const imagesIn = transfer => [...transfer.files].filter(f => f.type.startsWith('image/'));

function noteCard(n) {
  const save = patch => Store.update('notes', n.id, patch);
  const open = h('a', { className: 'button', target: '_blank', rel: 'noopener noreferrer' }, 'Öffnen ↗');
  const showLink = () => { const url = webUrl(n.link); open.hidden = !url; if (url) open.href = url; };
  showLink();

  const linked = Store.data.todos.filter(t => n.todos.includes(t.id));
  const label = t => {
    const theme = themeOf(t);
    return t.type === 'thema' ? `Thema: ${t.text}` : theme ? `${theme.text} › ${t.text}` : t.text;
  };

  return h('article', {
    className: 'card note', 'data-id': n.id,
    onpaste: e => {
      const images = imagesIn(e.clipboardData);
      // Aus Word oder Excel kommt Text samt Bild: dann zählt der Text
      if (!images.length || e.clipboardData.types.includes('text/plain')) return;
      e.preventDefault();
      addNoteImages(n.id, images);
    },
    ondragover: e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); },
    ondrop: e => {
      if (!e.dataTransfer.types.includes('Files')) return;
      e.preventDefault();
      addNoteImages(n.id, imagesIn(e.dataTransfer));
    }
  },
  h('div', { className: 'row between' },
    h('input', { className: 'note-title', value: n.title || '', placeholder: 'Titel', 'aria-label': 'Titel', oninput: e => save({ title: e.target.value }) }),
    delBtn('notes', n, n.title || 'Ohne Titel')),
  h('div', { className: 'row between' },
    h('input', { className: 'grow', inputMode: 'url', value: n.link || '', placeholder: 'Link (https://…)', 'aria-label': 'Link', oninput: e => { save({ link: e.target.value }); showLink(); } }),
    open),
  h('textarea', { rows: 6, value: n.text || '', placeholder: 'Schreib los …', 'aria-label': 'Text', oninput: e => save({ text: e.target.value }) }),
  n.files.length ? h('div', { className: 'thumbs' }, n.files.map(f => h('figure', {},
    h('button', { className: 'thumb', 'aria-label': 'Bild vergrößern', onclick: () => showImage(f) }, h('img', { src: Store.file(f), alt: '' })),
    h('button', {
      className: 'del', title: 'Bild löschen', 'aria-label': 'Bild löschen',
      onclick: () => {
        if (!confirm('Dieses Bild löschen?')) return;
        save({ files: n.files.filter(x => x !== f) });
        Store.removeFile(f);
        render();
      }
    }, '×')))) : null,
  h('div', { className: 'row' },
    h('label', { className: 'button' }, 'Bilder hinzufügen',
      h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: e => addNoteImages(n.id, [...e.target.files]) })),
    h('small', {}, 'oder Screenshot mit Strg+V einfügen')),
  links(
    linked.map(t => ({ text: '☑ ' + label(t), go: () => jump('todos', t.id), unlink: () => { link(n.id, t.id, false); render(); } })),
    '+ To-do verknüpfen …',
    Store.data.todos.filter(t => t.type !== 'schritt' && !linked.includes(t)).map(t => [t.id, label(t)]),
    todoId => { link(n.id, todoId, true); render(); }),
  categorySelect(n.category, 'Kategorie', c => { save({ category: c }); render(); }));
}

function showImage(fileId) {
  const dialog = h('dialog', { className: 'viewer', onclick: () => dialog.close(), onclose: () => dialog.remove() },
    h('img', { src: Store.file(fileId), alt: 'Bild in voller Größe' }));
  document.body.append(dialog);
  dialog.showModal();
}

function notes() {
  return [
    card('Neue Notiz', form([
      { name: 'title', label: 'Titel', required: true },
      { name: 'link', label: 'Link (optional)' },
      categorySelect(lastCategory.notes, 'Kategorie', c => { lastCategory.notes = c; })
    ], 'Anlegen', v => { focusId = Store.add('notes', { ...v, text: '', files: [], todos: [] }); })),
    ...grouped([...Store.data.notes].reverse()).map(([category, group]) => sortableCategory(h('section', { className: 'group' },
      h('h2', {}, `${category || NO_CATEGORY} (${group.length})`),
      h('div', { className: 'grid' }, group.map(noteCard))), category))
  ];
}
