/* Keeps everything in this browser: the working data in IndexedDB (or
 * localStorage, or memory as a last resort) and the uploaded invoice files
 * beside it. Nothing here talks to a server. */
(function (T) {
  'use strict';

  const DB_NAME = 'tax-pack', STATE_KEY = 'tax-pack-state';
  let db = null, mode = 'memory', timer = null;
  const memFiles = {};
  const listeners = [];

  function emptyState() {
    return {
      version: 1,
      settings: { fy: T.tax.DEFAULT_FY, household: 'single', scope: '', example: false },
      people: { me: { name: '' }, spouse: { name: '' } },
      businesses: [], accounts: [], transactions: [], invoices: [], imports: [], learned: {}, checklist: {}
    };
  }

  function normalise(s) {
    const base = emptyState();
    if (!s || typeof s !== 'object') return base;
    const out = Object.assign(base, s);
    out.settings = Object.assign(emptyState().settings, s.settings || {});
    out.people = Object.assign(emptyState().people, s.people || {});
    ['businesses', 'accounts', 'transactions', 'invoices', 'imports'].forEach((k) => { if (!Array.isArray(out[k])) out[k] = []; });
    ['learned', 'checklist'].forEach((k) => { if (!out[k] || typeof out[k] !== 'object') out[k] = {}; });
    if (!T.tax.FY[out.settings.fy]) out.settings.fy = T.tax.DEFAULT_FY;
    return out;
  }

  const uid = (p) => (p || 'x') + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);

  function openDb() {
    return new Promise((resolve, reject) => {
      let req;
      try { req = indexedDB.open(DB_NAME, 1); } catch (e) { reject(e); return; }
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
        if (!d.objectStoreNames.contains('files')) d.createObjectStore('files');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('blocked'));
      setTimeout(() => reject(new Error('timeout')), 4000);
    });
  }
  function idb(store, rw, fn) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, rw ? 'readwrite' : 'readonly');
      const req = fn(tx.objectStore(store));
      tx.oncomplete = () => resolve(req && req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  /* Resolves with the saved state, or null on a first visit. */
  async function init() {
    try {
      db = await openDb();
      mode = 'indexeddb';
      const saved = await idb('kv', false, (s) => s.get(STATE_KEY));
      T.state = saved ? normalise(saved) : null;
    } catch (e) {
      db = null;
      try {
        const raw = localStorage.getItem(STATE_KEY);
        localStorage.setItem(STATE_KEY + '-probe', '1'); localStorage.removeItem(STATE_KEY + '-probe');
        mode = 'localstorage';
        T.state = raw ? normalise(JSON.parse(raw)) : null;
      } catch (e2) { mode = 'memory'; T.state = null; }
    }
    const first = !T.state;
    if (first) T.state = emptyState();
    return { first, mode };
  }

  async function writeNow() {
    timer = null;
    try {
      if (mode === 'indexeddb') await idb('kv', true, (s) => s.put(T.state, STATE_KEY));
      else if (mode === 'localstorage') localStorage.setItem(STATE_KEY, JSON.stringify(T.state));
    } catch (e) { mode = 'memory'; }
    listeners.forEach((fn) => fn(mode));
  }
  function save() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(writeNow, 250);
  }

  async function putFile(id, blob, name) {
    const rec = { blob, name, type: blob.type || '' };
    if (mode === 'indexeddb') { try { await idb('files', true, (s) => s.put(rec, id)); return; } catch (e) { /* fall through */ } }
    memFiles[id] = rec;
  }
  async function getFile(id) {
    if (memFiles[id]) return memFiles[id];
    if (mode === 'indexeddb') { try { return (await idb('files', false, (s) => s.get(id))) || null; } catch (e) { return null; } }
    return null;
  }
  async function deleteFile(id) {
    delete memFiles[id];
    if (mode === 'indexeddb') { try { await idb('files', true, (s) => s.delete(id)); } catch (e) { /* nothing to remove */ } }
  }
  async function clearFiles() {
    Object.keys(memFiles).forEach((k) => delete memFiles[k]);
    if (mode === 'indexeddb') { try { await idb('files', true, (s) => s.clear()); } catch (e) { /* already empty */ } }
  }

  const toDataUrl = (blob) => new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result); fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(blob);
  });
  function fromDataUrl(url) {
    const m = /^data:([^;,]*)(;base64)?,([\s\S]*)$/.exec(url);
    if (!m) throw new Error('bad attachment');
    const bin = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: m[1] || 'application/octet-stream' });
  }

  async function exportBackup(includeFiles) {
    const out = { app: 'tax-pack', version: 1, exported: new Date().toISOString(), state: T.state, files: {} };
    if (includeFiles) {
      for (const inv of T.state.invoices) {
        if (!inv.fileId) continue;
        const f = await getFile(inv.fileId);
        if (f) out.files[inv.fileId] = { name: f.name, data: await toDataUrl(f.blob) };
      }
    }
    return JSON.stringify(out);
  }
  async function importBackup(text) {
    let data;
    try { data = JSON.parse(text); } catch (e) { throw new Error('That file is not a Tax Pack backup (it is not valid JSON).'); }
    if (!data || data.app !== 'tax-pack' || !data.state) throw new Error('That file is not a Tax Pack backup.');
    T.state = normalise(data.state);
    await clearFiles();
    for (const id of Object.keys(data.files || {})) {
      try { await putFile(id, fromDataUrl(data.files[id].data), data.files[id].name); } catch (e) { /* skip a damaged attachment */ }
    }
    await writeNow();
  }
  async function reset() {
    T.state = emptyState();
    await clearFiles();
    await writeNow();
  }

  T.store = {
    init, save, saveNow: writeNow, uid, emptyState, putFile, getFile, deleteFile, exportBackup, importBackup, reset,
    mode: () => mode, onSave: (fn) => listeners.push(fn)
  };
})(globalThis.TaxApp = globalThis.TaxApp || {});
if (typeof module !== 'undefined') module.exports = globalThis.TaxApp;
