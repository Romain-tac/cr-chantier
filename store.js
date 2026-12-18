// Stockage local (IndexedDB) : chantiers, comptes rendus, photos (blobs)
const Store = (() => {
  let dbp;
  function db() {
    if (!dbp) dbp = new Promise((res, rej) => {
      const r = indexedDB.open('cr-chantier', 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore('chantiers', { keyPath: 'id' });
        const c = d.createObjectStore('crs', { keyPath: 'id' });
        c.createIndex('chantier', 'chantierId');
        d.createObjectStore('photos', { keyPath: 'id' });
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  async function tx(store, mode, fn) {
    const d = await db();
    return new Promise((res, rej) => {
      const t = d.transaction(store, mode);
      const s = t.objectStore(store);
      let out;
      Promise.resolve(fn(s)).then(v => { out = v; });
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  }
  const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  return {
    all: store => tx(store, 'readonly', s => req(s.getAll())),
    get: (store, id) => tx(store, 'readonly', s => req(s.get(id))),
    put: (store, obj) => tx(store, 'readwrite', s => { s.put(obj); }),
    del: (store, id) => tx(store, 'readwrite', s => { s.delete(id); }),
    crsOf: id => tx('crs', 'readonly', s => req(s.index('chantier').getAll(id))),
    clearAll: () => Promise.all(['chantiers', 'crs', 'photos'].map(n => tx(n, 'readwrite', s => { s.clear(); })))
  };
})();

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// Date locale du jour au format AAAA-MM-JJ
function todayISO(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function parseISO(s) { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
function frDate(s) { const d = parseISO(s); return d ? d.toLocaleDateString('fr-FR') : ''; }
function frLong(s) { const d = parseISO(s); return d ? d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : ''; }
function addDays(s, n) { const d = parseISO(s); d.setDate(d.getDate() + n); return todayISO(d); }

function dataURLtoBlob(u) {
  const [h, b] = u.split(',');
  const mime = h.match(/:(.*?);/)[1];
  const bin = atob(b); const a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return new Blob([a], { type: mime });
}
function blobToDataURL(b) { return new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }); }

// Réduit une photo de tablette (souvent 4000 px) à 1600 px en JPEG
async function compressImage(file, max = 1600, q = 0.82) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  let src = bmp, w, h;
  if (!bmp) {
    src = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  }
  w = src.width; h = src.height;
  const k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', q));
  return { blob, w: c.width, h: c.height };
}

async function savePhoto(file) {
  const { blob, w, h } = await compressImage(file);
  const p = { id: uid(), blob, w, h, legende: '', date: new Date().toISOString() };
  await Store.put('photos', p);
  return p.id;
}
async function saveImageDataURL(u) {
  const blob = dataURLtoBlob(u);
  const bmp = await createImageBitmap(blob);
  const p = { id: uid(), blob, w: bmp.width, h: bmp.height, legende: '' };
  await Store.put('photos', p);
  return p.id;
}
