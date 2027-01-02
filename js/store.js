// Datenspeicher mit zwei Ausführungen und gleicher Schnittstelle:
// lokal (Vorschau, nur dieses Gerät) und Firebase (gemeinsam, live, offline-fähig).
export const COLS = ['people', 'recipes', 'plan', 'presence', 'checks', 'ratings', 'wishes', 'shopping', 'basics', 'feedback', 'settings', 'devices'];
const blank = () => Object.fromEntries(COLS.map(c => [c, {}]));
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), b => 'abcdefghijklmnopqrstuvwxyz234567'[b % 32]).join('');
const deep = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = v && typeof v === 'object' && !Array.isArray(v) ? deep(o[k] && typeof o[k] === 'object' ? o[k] : {}, v) : v; return o; };

export function localStore(onChange, onError) {
  const KEY = 'kh-daten', PK = 'kh-foto-', photos = {};
  let data = blank();
  try { data = { ...blank(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* Speicher nicht verfügbar */ }
  let t;
  const save = () => { clearTimeout(t); t = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { onError('Der Speicher auf diesem Gerät ist voll.'); } }, 50); onChange(); };
  return {
    kind: 'lokal', data,
    set(c, id, o) { data[c][id] = o; save(); },
    merge(c, id, o) { data[c][id] = deep(data[c][id] || {}, o); save(); },
    del(c, id) { delete data[c][id]; save(); },
    async photo(id) { try { return photos[id] || localStorage.getItem(PK + id); } catch { return photos[id] || null; } },
    setPhoto(id, url) { photos[id] = url; try { url ? localStorage.setItem(PK + id, url) : localStorage.removeItem(PK + id); } catch { onError('Das Foto passt nicht mehr in den Speicher der Vorschau.'); } },
  };
}

export async function cloud(config, emulator) {
  const fb = await import('../vendor/firebase.js');
  const app = fb.initializeApp(config), auth = fb.getAuth(app);
  auth.languageCode = 'de';
  const db = fb.initializeFirestore(app, { localCache: fb.persistentLocalCache({ tabManager: fb.persistentMultipleTabManager() }) });
  if (emulator) { fb.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); fb.connectFirestoreEmulator(db, '127.0.0.1', 8085); }
  const ref = (...p) => fb.doc(db, ...p);
  return {
    onUser: f => fb.onAuthStateChanged(auth, f),
    signIn: () => fb.signInWithPopup(auth, new fb.GoogleAuthProvider()),
    testSignIn: mail => fb.signInWithCredential(auth, fb.GoogleAuthProvider.credential(JSON.stringify({ sub: mail, email: mail, email_verified: true }))),
    // Anmeldung für Erinnerungen: liefert die Adresse dieses Handys
    async pushToken(key) {
      if (!await fb.isSupported()) throw new Error('nicht unterstützt');
      return fb.getToken(fb.getMessaging(app), { vapidKey: key, serviceWorkerRegistration: await navigator.serviceWorker.ready });
    },
    ausweis: () => auth.currentUser.getIdToken(),
    signOut: () => fb.signOut(auth),
    async household(uid) { const s = await fb.getDoc(ref('users', uid)); return s.exists() ? s.data().hid : null; },
    async create(uid) {
      const hid = newId(), b = fb.writeBatch(db);
      b.set(ref('households', hid), { members: [uid], created: Date.now() });
      b.set(ref('meta', 'haushalt'), { hid, by: uid });
      b.set(ref('users', uid), { hid });
      await b.commit(); return hid;
    },
    async join(uid, hid) {
      await fb.updateDoc(ref('households', hid), { members: fb.arrayUnion(uid) });
      await fb.setDoc(ref('users', uid), { hid });
    },
    open(hid, onChange, onError) {
      const data = blank(), fail = e => onError(e.code === 'permission-denied' ? 'Kein Zugriff auf diesen Haushalt.' : 'Speichern oder Laden hat nicht geklappt: ' + e.code);
      const waiting = new Set(COLS);
      const stops = COLS.map(c => fb.onSnapshot(fb.collection(db, 'households', hid, c), { includeMetadataChanges: true }, s => {
        for (const ch of s.docChanges()) { if (ch.type === 'removed') delete data[c][ch.doc.id]; else data[c][ch.doc.id] = ch.doc.data(); }
        // Ein leerer Zwischenspeicher heißt noch nicht, dass es keine Daten gibt.
        if (!s.metadata.fromCache || !s.empty) waiting.delete(c);
        const was = store.online; store.online = !s.metadata.fromCache; // wechselt auch, wenn die Verbindung abreißt
        store.ready = !waiting.has('people') && (!waiting.has('checks') || !Object.keys(data.people).length);
        if (s.docChanges().length || !s.metadata.fromCache || was !== store.online) onChange();
      }, fail));
      // Sofort sichtbar, gespeichert wird im Hintergrund. Ohne Netz wird nachgereicht.
      const store = {
        kind: 'cloud', data, ready: false, online: false,
        set(c, id, o) { data[c][id] = o; fb.setDoc(ref('households', hid, c, id), o).catch(fail); },
        merge(c, id, o) { data[c][id] = deep(data[c][id] || {}, o); fb.setDoc(ref('households', hid, c, id), o, { merge: true }).catch(fail); },
        del(c, id) { delete data[c][id]; fb.deleteDoc(ref('households', hid, c, id)).catch(fail); },
        async photo(id) { try { const s = await fb.getDoc(ref('households', hid, 'photos', id)); return s.exists() ? s.data().url : null; } catch { return null; } },
        setPhoto(id, url) { (url ? fb.setDoc(ref('households', hid, 'photos', id), { url }) : fb.deleteDoc(ref('households', hid, 'photos', id))).catch(fail); },
        close() { stops.forEach(f => f()); },
      };
      return store;
    },
  };
}
