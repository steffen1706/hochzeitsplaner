// Einziger Ort, an dem Daten gelesen und geschrieben werden.
// Den Abgleich mit der Cloud macht sync.js; hier wird nur vorgemerkt, was noch fehlt.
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

  // Abgleich: „pending“ merkt sich bis zur Bestätigung durch den Server, was
  // hochzuladen ist. So überstehen Änderungen auch Neustarts ohne Netz.
  // Schlüssel: e:<Liste>_<ID> für Einträge, f:<ID> für Bilder.
  const SYNC_KEY = 'hochzeitsplaner.sync';
  let sync = { linked: false, pending: {} };
  try { sync = { ...sync, ...JSON.parse(localStorage.getItem(SYNC_KEY)) }; } catch { /* Neustart */ }
  let version = Date.now();
  let onlocal = () => {};

  const saveSync = () => { try { localStorage.setItem(SYNC_KEY, JSON.stringify(sync)); } catch { /* meldet save() */ } };

  // fields: geänderte Felder oder null für den ganzen Eintrag
  function track(key, fields, del = false) {
    if (!sync.linked) return; // vor der ersten Verbindung wird ohnehin alles verglichen
    const old = sync.pending[key];
    const whole = !fields || (old && (old.del || !old.fields));
    sync.pending[key] = { v: ++version, del, fields: whole ? null : [...new Set([...(old?.fields || []), ...fields])] };
    saveSync();
    onlocal();
  }

  const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const isImage = src => typeof src === 'string' && src.startsWith('data:image/');

  const empty = () => ({
    settings: { names: '', civil: '', date: '', budget: 0, categoryOrder: [] }, // civil: Standesamt, date: freie Trauung
    ...Object.fromEntries(LISTS.map(l => [l, []]))
  });

  // Früher hatte ein Gast nur eine Personenzahl und Essensangaben mit Anzahl.
  // Daraus entstehen Personen ohne Namen, auf jedem Gerät mit denselben IDs.
  function peopleOf(people, count, diets) {
    if (Array.isArray(people) && people.length) {
      return people.filter(p => p && typeof p === 'object').map((p, i) => ({
        ...p,
        id: String(p.id || 'p' + i),
        name: typeof p.name === 'string' ? p.name : '',
        diets: Array.isArray(p.diets) ? p.diets.filter(x => typeof x === 'string') : []
      }));
    }
    const size = Math.min(100, Math.max(1, Math.round(Number(count)) || 1));
    const list = Array.from({ length: size }, (_, i) => ({ id: 'p' + i, name: '', diets: [] }));
    let next = 0; // verschiedene Angaben möglichst auf verschiedene Personen verteilen
    for (const x of Array.isArray(diets) ? diets : []) {
      if (!x || typeof x.name !== 'string') continue;
      for (let n = Math.min(size, Number(x.count) || 0); n > 0; n--) list[next++ % size].diets.push(x.name);
    }
    return list;
  }

  // Fremde oder alte Daten auf die erwartete Form bringen
  function normalize(raw) {
    const d = empty();
    if (!raw || typeof raw !== 'object') return d;
    Object.assign(d.settings, raw.settings);
    if (!Array.isArray(d.settings.categoryOrder)) d.settings.categoryOrder = [];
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
    d.guests = d.guests.map(({ count, diets, ...g }) => ({ ...g, people: peopleOf(g.people, count, diets) }));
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

  function dropFile(fileId) {
    files.delete(fileId);
    write(s => s.delete(fileId)).catch(() => {});
  }

  function removeFile(fileId) {
    dropFile(fileId);
    track('f:' + fileId, null, true);
  }

  const filesOf = item => [item.file, ...(item.files || [])].filter(Boolean);
  const normalizeItem = (list, item) => normalize({ [list]: [item] })[list][0];

  function applyRemote(changes, first) {
    const before = JSON.stringify(data);
    const seen = new Set();
    const linking = !sync.linked;
    const keepSettings = [];
    for (const { key, data: { list, deleted, ...remote } } of changes) {
      seen.add(key);
      const p = sync.pending['e:' + key];
      if (list === 'settings') {
        for (const k of Object.keys(empty().settings)) {
          if (!(k in remote) || (p && (!p.fields || p.fields.includes(k)))) continue;
          if (linking && !remote[k] && data.settings[k]) keepSettings.push(k);
          else data.settings[k] = remote[k];
        }
        continue;
      }
      if (!LISTS.includes(list)) continue;
      const itemId = key.slice(list.length + 1);
      const existing = data[list].find(x => x.id === itemId);
      if (deleted) {
        if (p && !p.del && !p.fields) continue; // aus einer Sicherung wiederhergestellt
        delete sync.pending['e:' + key];
        if (existing) {
          data[list].splice(data[list].indexOf(existing), 1);
          filesOf(existing).forEach(dropFile);
        }
        continue;
      }
      if (p && !p.fields) continue; // hier gelöscht oder ganz neu: unsere Fassung gewinnt
      const next = normalizeItem(list, { ...remote, id: itemId });
      if (!existing) { data[list].push(next); continue; }
      for (const f of p?.fields || []) next[f] = existing[f];
      const kept = filesOf(next);
      filesOf(existing).filter(f => !kept.includes(f)).forEach(dropFile);
      // Objekt behalten, weil offene Eingabefelder darauf verweisen
      for (const k of Object.keys(existing)) if (!(k in next)) delete existing[k];
      Object.assign(existing, next);
    }
    for (const l of LISTS) data[l].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)); // IDs beginnen mit der Zeit

    if (first) {
      sync.linked = true;
      // Was die Cloud nicht kennt, auch nicht als gelöscht, wird hochgeladen
      for (const l of LISTS) for (const item of data[l]) {
        if (seen.has(`${l}_${item.id}`)) continue;
        track(`e:${l}_${item.id}`, null);
        filesOf(item).filter(f => files.has(f)).forEach(f => track('f:' + f, null));
      }
      if (!seen.has('settings_main')) track('e:settings_main', null);
      else if (keepSettings.length) track('e:settings_main', keepSettings);
    }
    saveSync();
    const changed = JSON.stringify(data) !== before;
    if (changed) save();
    return changed;
  }

  // Liefert, was für einen vorgemerkten Schlüssel zu senden ist
  function payload(key) {
    const p = sync.pending[key];
    const name = key.slice(2);
    if (key.startsWith('f:')) return { v: p.v, del: p.del || !files.has(name), src: files.get(name) };
    const cut = name.indexOf('_');
    const list = name.slice(0, cut);
    if (p.del) return { v: p.v, whole: true, doc: { list, deleted: true } };
    const item = list === 'settings' ? data.settings : data[list].find(x => x.id === name.slice(cut + 1));
    if (!item) return { v: p.v, doc: null };
    const doc = p.fields ? Object.fromEntries(p.fields.map(f => [f, item[f]])) : item;
    return { v: p.v, whole: !p.fields, doc: { list, ...JSON.parse(JSON.stringify(doc)) } };
  }

  return {
    ready: open().catch(() => alert('Der Bildspeicher ist nicht verfügbar. Bilder können gerade nicht gespeichert werden.')),
    get data() { return data; },
    add(list, item) {
      const entry = { id: id(), ...item };
      data[list].push(entry);
      if (save()) { track(`e:${list}_${entry.id}`, null); return entry.id; }
      data[list].pop();
      return null;
    },
    update(list, itemId, patch) {
      const item = data[list].find(x => x.id === itemId);
      if (item) { Object.assign(item, patch); save(); track(`e:${list}_${itemId}`, Object.keys(patch)); }
    },
    remove(list, itemId) {
      const item = data[list].find(x => x.id === itemId);
      if (!item) return;
      data[list] = data[list].filter(x => x !== item);
      if (list === 'todos') {
        for (const n of data.notes) {
          if (!n.todos.includes(itemId)) continue;
          n.todos = n.todos.filter(t => t !== itemId);
          track('e:notes_' + n.id, ['todos']);
        }
      }
      save();
      track(`e:${list}_${itemId}`, null, true);
      filesOf(item).forEach(removeFile);
    },
    file: fileId => files.get(fileId) || '',
    async addFile(src) {
      const fileId = id();
      await write(s => s.put(src, fileId));
      files.set(fileId, src);
      track('f:' + fileId, null);
      return fileId;
    },
    removeFile,
    settings(patch) {
      const fields = Object.keys(patch).filter(k => data.settings[k] !== patch[k]);
      Object.assign(data.settings, patch);
      save();
      if (fields.length) track('e:settings_main', fields);
    },
    export: () => JSON.stringify({ ...data, files: Object.fromEntries(files) }, null, 2),
    async import(text) {
      const raw = JSON.parse(text);
      if (!raw || !raw.settings) throw new Error('Keine Planer-Sicherung');
      const next = normalize(raw);
      const incoming = extractImages(next);
      for (const [k, src] of Object.entries(raw.files || {})) if (isImage(src)) incoming.set(k, src);
      await write(s => { s.clear(); incoming.forEach((src, k) => s.put(src, k)); });
      // Mit Abgleich gilt die Sicherung für alle Geräte
      for (const l of LISTS) for (const item of data[l]) {
        if (!next[l].some(x => x.id === item.id)) track(`e:${l}_${item.id}`, null, true);
      }
      for (const k of files.keys()) if (!incoming.has(k)) track('f:' + k, null, true);
      files.clear();
      incoming.forEach((src, k) => files.set(k, src));
      data = next;
      save();
      for (const l of LISTS) for (const item of data[l]) track(`e:${l}_${item.id}`, null);
      for (const k of files.keys()) track('f:' + k, null);
      track('e:settings_main', null);
    },

    // Nur für sync.js
    sync: {
      get linked() { return sync.linked; },
      get pending() { return Object.keys(sync.pending); },
      set onlocal(fn) { onlocal = fn; },
      payload,
      ack(key, v) {
        // Wurde inzwischen weitergeschrieben, bleibt der Eintrag vorgemerkt
        if (sync.pending[key]?.v === v) { delete sync.pending[key]; saveSync(); }
      },
      applyRemote,
      missingFiles: () => [...new Set(LISTS.flatMap(l => data[l].flatMap(filesOf)))].filter(f => !files.has(f)),
      async putFile(fileId, src) {
        if (!isImage(src)) return;
        await write(s => s.put(src, fileId));
        files.set(fileId, src);
      }
    },
    // Ein zweites Fenster hat gespeichert: dessen Stand übernehmen
    async reload() {
      try { data = normalize(JSON.parse(localStorage.getItem(KEY))); } catch { return; }
      try { sync = { linked: false, pending: {}, ...JSON.parse(localStorage.getItem(SYNC_KEY)) }; } catch { /* bleibt */ }
      if (!db) return;
      for (const f of this.sync.missingFiles()) {
        const src = await request(db.transaction('files').objectStore('files').get(f));
        if (src) files.set(f, src);
      }
    }
  };
})();
