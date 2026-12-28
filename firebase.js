// Verbindung zu Firebase: Google-Anmeldung und Firestore.
// Ablage: planer/hochzeit/eintraege/<Liste>_<ID> und planer/hochzeit/bilder/<ID>
const SDK_URL = 'https://www.gstatic.com/firebasejs/13.5.1/firebase-';

function firebaseBackend(config) {
  let auth, authSdk, db, fs;
  const entry = key => fs.doc(db, 'planer', 'hochzeit', 'eintraege', key);
  const file = id => fs.doc(db, 'planer', 'hochzeit', 'bilder', id);

  return {
    async connect(onUser) {
      const [app, a, f] = await Promise.all(['app', 'auth', 'firestore'].map(m => import(`${SDK_URL}${m}.js`)));
      authSdk = a;
      fs = f;
      const instance = app.getApps()[0] || app.initializeApp(config);
      db = fs.getFirestore(instance);
      auth = authSdk.getAuth(instance);
      authSdk.onAuthStateChanged(auth, u => onUser(u && { email: u.email }));
    },
    // Fenster statt Weiterleitung: die scheitert, wenn der Browser fremden Speicher blockiert
    signIn: () => authSdk.signInWithPopup(auth, new authSdk.GoogleAuthProvider()),
    signOut: () => authSdk.signOut(auth),
    listen(onChanges, onError) {
      let first = true;
      const entries = fs.collection(db, 'planer', 'hochzeit', 'eintraege');
      return fs.onSnapshot(entries, { includeMetadataChanges: true }, snap => {
        // Ohne Netz meldet Firestore einen leeren Stand; erst der Server zählt
        if (first && snap.metadata.fromCache) return;
        const docs = first ? snap.docs : snap.docChanges().filter(c => c.type !== 'removed').map(c => c.doc);
        const changes = docs.map(d => ({ key: d.id, data: d.data() }));
        if (first || changes.length) onChanges(changes, first);
        first = false;
      }, onError);
    },
    setEntry: (key, data, whole) => whole ? fs.setDoc(entry(key), data) : fs.setDoc(entry(key), data, { merge: true }),
    getFile: async id => (await fs.getDoc(file(id))).data()?.src,
    setFile: (id, src) => fs.setDoc(file(id), { src }),
    deleteFile: id => fs.deleteDoc(file(id))
  };
}
