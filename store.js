// Einziger Ort, an dem Daten gelesen und geschrieben werden.
// Für die Synchronisation wird später nur diese Datei erweitert.
//
// Texte liegen im localStorage, Bilder wegen ihrer Größe in IndexedDB.
// Einträge verweisen über eine Datei-ID auf ihre Bilder.
const STATUS = ['Offen', 'In Arbeit', 'Erledigt'];

const Store = (() => {
  const KEY = 'hochzeitsplaner.v1';
  const LISTS = ['events', 'todos', 'notes', 'guests', 'costs', 'images'];
  const TYPES = ['thema', 'aufgabe', 'schritt'];
  const files = new Map(); // Datei-ID -> Bild als data:-URL
  let db = null;

  const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const isImage = src => typeof src === 'string' && src.startsWith('data:image/');

  const empty = () => ({
    settings: { names: '', date: '', budget: 0 },
    ...Object.fromEntries(LISTS.map(l => [l, []]))
  });

  // Fremde oder alte Daten auf die erwartete Form bringen
  function normalize(raw) {
    const d = empty();
    if (!raw || typeof raw !== 'object') return d;
    Object.assign(d.settings, raw.settings);
    for (const l of LISTS) {
      if (Array.isArray(raw[l])) d[l] = raw[l].filter(x => x && typeof x === 'object');
    }
    // Frühere To-dos kannten nur „done“ und keine Ebenen
    d.todos = d.todos.map(({ done, ...t }) => ({
      ...t,
      type: TYPES.includes(t.type) ? t.type : 'aufgabe',
      status: STATUS.includes(t.status) ? t.status : done ? 'Erledigt' : 'Offen'
    }));
    d.notes = d.notes.map(n => ({
      ...n,
      files: Array.isArray(n.files) ? n.files : [],
      todos: Array.isArray(n.todos) ? n.todos : []
    }));
    d.guests = d.guests.map(g => ({
      ...g,
      diets: Array.isArray(g.diets) ? g.diets.filter(x => x && typeof x.name === 'string') : []
    }));
    return d;
  }

  // Frühere Moodboard-Bilder steckten direkt im Eintrag
  function extractImages(d) {
    const found = new Map();
    d.images = d.images.map(({ src, ...image }) => {
      if (!isImage(src)) return image;
      const file = id();
      found.set(file, src);
      return { ...image, file };
    });
    return found;
  }

  const request = r => new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });

  function write(action) {
    return new Promise((ok, fail) => {
      if (!db) return fail(new Error('Kein Bildspeicher'));
      const tx = db.transaction('files', 'readwrite');
      tx.oncomplete = () => ok();
      tx.onerror = tx.onabort = () => fail(tx.error);
      action(tx.objectStore('files'));
    });
  }

  async function open() {
    const r = indexedDB.open('hochzeitsplaner', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    db = await request(r);
    const store = db.transaction('files').objectStore('files');
    const [keys, values] = await Promise.all([request(store.getAllKeys()), request(store.getAll())]);
    keys.forEach((k, i) => files.set(k, values[i]));

    if (data.images.some(i => i.src)) {
      const next = { ...data };
      const found = extractImages(next);
      // Erst sicher ablegen, dann aus dem alten Speicher entfernen
      await write(s => found.forEach((src, k) => s.put(src, k)));
      found.forEach((src, k) => files.set(k, src));
      data = next;
      save();
    }
    navigator.storage?.persist?.().catch(() => {});
  }

  let data;
  try { data = normalize(JSON.parse(localStorage.getItem(KEY))); }
  catch { data = empty(); }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
      return true;
    } catch {
      alert('Der Speicher im Browser ist voll. Die letzte Änderung wurde nicht gespeichert.');
      return false;
    }
  }

  function removeFile(fileId) {
    files.delete(fileId);
    write(s => s.delete(fileId)).catch(() => {});
  }

  return {
    ready: open().catch(() => alert('Der Bildspeicher ist nicht verfügbar. Bilder können gerade nicht gespeichert werden.')),
    get data() { return data; },
    add(list, item) {
      const entry = { id: id(), ...item };
      data[list].push(entry);
      if (save()) return entry.id;
      data[list].pop();
      return null;
    },
    update(list, itemId, patch) {
      const item = data[list].find(x => x.id === itemId);
      if (item) { Object.assign(item, patch); save(); }
    },
    remove(list, itemId) {
      const item = data[list].find(x => x.id === itemId);
      if (!item) return;
      data[list] = data[list].filter(x => x !== item);
      if (list === 'todos') {
        for (const n of data.notes) n.todos = n.todos.filter(t => t !== itemId);
      }
      save();
      [item.file, ...(item.files || [])].filter(Boolean).forEach(removeFile);
    },
    file: fileId => files.get(fileId) || '',
    async addFile(src) {
      const fileId = id();
      await write(s => s.put(src, fileId));
      files.set(fileId, src);
      return fileId;
    },
    removeFile,
    settings(patch) { Object.assign(data.settings, patch); save(); },
    export: () => JSON.stringify({ ...data, files: Object.fromEntries(files) }, null, 2),
    async import(text) {
      const raw = JSON.parse(text);
      if (!raw || !raw.settings) throw new Error('Keine Planer-Sicherung');
      const next = normalize(raw);
      const incoming = extractImages(next);
      for (const [k, src] of Object.entries(raw.files || {})) if (isImage(src)) incoming.set(k, src);
      await write(s => { s.clear(); incoming.forEach((src, k) => s.put(src, k)); });
      files.clear();
      incoming.forEach((src, k) => files.set(k, src));
      data = next;
      save();
    }
  };
})();
