'use strict';
/* IndexedDB: партии, ошибки, задачи и попытки лежат раздельно. Изменение формата = новая версия и шаг в upgrade(). */
const DB = (() => {
  const NAME = 'trainer', VERSION = 1;
  let db = null;

  function upgrade(d, from) {
    if (from < 1) {
      d.createObjectStore('games', { keyPath: 'id' });
      d.createObjectStore('mistakes', { keyPath: 'id' });
      d.createObjectStore('tasks', { keyPath: 'id' });
      d.createObjectStore('attempts', { keyPath: 'n', autoIncrement: true });
      d.createObjectStore('kv', { keyPath: 'k' });
    }
  }
  function open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open(NAME, VERSION);
      r.onupgradeneeded = e => upgrade(r.result, e.oldVersion);
      r.onsuccess = () => {
        db = r.result;
        db.onversionchange = () => { db.close(); location.reload(); };
        res(db);
      };
      r.onerror = () => rej(r.error);
    });
  }
  const all = store => new Promise((res, rej) => {
    const r = db.transaction(store).objectStore(store).getAll();
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  // ops: [store, 'put' | 'delete' | 'clear', значение или ключ]; всё одной транзакцией
  const write = ops => new Promise((res, rej) => {
    const stores = [...new Set(ops.map(o => o[0]))];
    const tx = db.transaction(stores, 'readwrite');
    tx.oncomplete = () => res();
    tx.onerror = tx.onabort = () => rej(tx.error);
    // иначе то, что успело встать в очередь до ошибки, записалось бы наполовину
    try { for (const [store, kind, val] of ops) tx.objectStore(store)[kind](val); }
    catch (e) { tx.abort(); rej(e); }
  });
  return { open, all, write, VERSION };
})();
