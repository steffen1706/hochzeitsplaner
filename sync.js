// Gleicht den Store mit einem Backend ab (in der App: firebase.js).
// Jeder Eintrag ist ein eigenes Dokument, geändert werden nur die betroffenen
// Felder. Gelöschtes bleibt als leerer Vermerk stehen, damit ein Gerät, das
// länger offline war, es nicht wieder hochlädt.
const Sync = (() => {
  let backend = null;
  let user = null;
  let ready = false; // erster vollständiger Stand vom Server ist da
  let error = '';
  let stop = null;
  let timer = 0;
  let flushing = false;
  let starting = false;

  function state() {
    if (!backend) return ['', ''];
    if (error) return ['error', '⚠ ' + error];
    if (!navigator.onLine) return ['', Store.sync.pending.length ? 'Offline, wird nachgeholt' : 'Offline'];
    if (!user) return ['', 'Nicht angemeldet'];
    if (!ready) return ['', 'Verbinde …'];
    return Store.sync.pending.length ? ['', 'Gleiche ab …'] : ['ok', '✓ Synchron'];
  }

  function show() {
    const [className, text] = state();
    const chip = document.getElementById('sync');
    chip.className = className;
    chip.textContent = text;
    chip.hidden = !backend;
    document.getElementById('sync-card')?.replaceWith(syncCard());
  }

  function syncCard() {
    const el = card('Synchronisierung');
    el.id = 'sync-card';
    if (!backend) {
      el.append(hint('Noch nicht eingerichtet. Die Daten liegen nur auf diesem Gerät.'));
      return el;
    }
    el.append(hint(state()[1]));
    if (user) {
      el.append(hint(`Angemeldet als ${user.email}. Änderungen erscheinen auf allen verbundenen Geräten.`),
        h('button', { onclick: () => backend.signOut() }, 'Abmelden'));
    } else {
      el.append(hint('Melde dich auf jedem Gerät an, um dieselben Daten zu sehen.'),
        h('button', { onclick: signIn }, 'Mit Google anmelden'));
    }
    return el;
  }

  const MESSAGES = {
    'permission-denied': 'Dieses Konto ist nicht freigegeben',
    'auth/popup-blocked': 'Das Anmeldefenster wurde blockiert, bitte Pop-ups erlauben',
    'auth/unauthorized-domain': 'Diese Adresse ist in Firebase nicht als autorisierte Domain eingetragen',
    'auth/network-request-failed': 'Keine Verbindung zur Anmeldung',
    'resource-exhausted': 'Tageskontingent erreicht, es geht morgen weiter'
  };
  function fail(e) {
    if (['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(e?.code)) return;
    console.error(e);
    error = MESSAGES[e?.code] || 'Abgleich gestört';
    show();
  }

  async function signIn() {
    error = '';
    try { await backend.signIn(); } catch (e) { fail(e); }
  }

  function onUser(next) {
    stop?.();
    stop = null;
    ready = false;
    user = next;
    if (user) {
      error = '';
      stop = backend.listen(onChanges, fail);
    }
    show();
  }

  function onChanges(changes, first) {
    const changed = Store.sync.applyRemote(changes, first);
    if (first) ready = true;
    if (changed) renderWhenIdle();
    show();
    loadFiles();
    schedule(0);
  }

  // Fehlende Bilder einzeln holen, vorhandene nie erneut
  let loading = false;
  async function loadFiles() {
    if (loading) return;
    loading = true;
    let loaded = false;
    try {
      for (const id of Store.sync.missingFiles()) {
        const src = await backend.getFile(id);
        if (src) { await Store.sync.putFile(id, src); loaded = true; }
      }
    } catch (e) { console.warn('Bild noch nicht geladen', e); }
    loading = false;
    if (loaded) renderWhenIdle();
  }

  function schedule(delay = 800) {
    show();
    clearTimeout(timer);
    timer = setTimeout(flush, delay);
  }

  async function send(key) {
    const p = Store.sync.payload(key);
    if (key.startsWith('f:')) {
      const id = key.slice(2);
      if (p.del) await backend.deleteFile(id);
      else await backend.setFile(id, p.src.length > MAX_IMAGE ? await toJpeg(await (await fetch(p.src)).blob(), 1400) : p.src);
    } else if (p.doc) {
      await backend.setEntry(key.slice(2), p.doc, p.whole);
    }
    Store.sync.ack(key, p.v);
  }

  async function flush() {
    if (flushing || !ready || !Store.sync.pending.length) return;
    flushing = true;
    let failed = null;
    const attempt = key => send(key).catch(e => { failed = e; });
    // Bilder zuerst, damit kein Gerät einen Verweis ohne Bild bekommt
    for (const key of Store.sync.pending.filter(k => k.startsWith('f:'))) await attempt(key);
    await Promise.all(Store.sync.pending.filter(k => k.startsWith('e:')).map(attempt));
    flushing = false;
    if (failed) { fail(failed); return; } // nächster Versuch bei der nächsten Änderung oder neuem Netz
    error = '';
    show();
    if (Store.sync.pending.length) schedule();
  }

  async function start(next) {
    if (!next || starting) return;
    starting = true;
    backend = next;
    Store.sync.onlocal = () => schedule();
    show();
    try { await backend.connect(onUser); }
    catch (e) { starting = false; if (navigator.onLine) fail(e); else show(); }
  }

  addEventListener('online', () => {
    if (backend && !starting) start(backend);
    error = '';
    schedule(0);
    if (ready) loadFiles();
  });
  addEventListener('offline', show);

  return { start, card: syncCard };
})();
