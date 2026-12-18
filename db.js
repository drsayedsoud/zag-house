/* =====================================================================
   طبقة التخزين — ZagHouse Store
   كل البيانات على التليفون (IndexedDB). الواجهة كلها async، وكل
   العمليات بتعدي من الكائن Store بس. لو حبينا نضيف Firebase بعدين،
   بنعمل نفس الدوال بواجهة Firebase ونستبدل Store من غير ما نلمس الواجهة.
   ===================================================================== */
(function (global) {
  'use strict';

  var DB_NAME = 'zaghouse';
  var DB_VER = 1;
  var S = { EXP: 'expenses', CAT: 'categories', STAGE: 'stages', PHOTO: 'photos', META: 'meta' };
  var dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      var req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(S.EXP)) {
          var s = db.createObjectStore(S.EXP, { keyPath: 'id' });
          s.createIndex('date', 'date');
        }
        if (!db.objectStoreNames.contains(S.CAT)) db.createObjectStore(S.CAT, { keyPath: 'id' });
        if (!db.objectStoreNames.contains(S.STAGE)) {
          var st = db.createObjectStore(S.STAGE, { keyPath: 'id' });
          st.createIndex('date', 'date');
        }
        if (!db.objectStoreNames.contains(S.PHOTO)) db.createObjectStore(S.PHOTO);
        if (!db.objectStoreNames.contains(S.META)) db.createObjectStore(S.META);
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
    return dbPromise;
  }

  function wrap(request) {
    return new Promise(function (resolve, reject) {
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error); };
    });
  }

  function store(name, mode) {
    return openDB().then(function (db) {
      return db.transaction(name, mode).objectStore(name);
    });
  }

  function getAll(name) {
    return store(name, 'readonly').then(function (s) { return wrap(s.getAll()); });
  }

  function put(name, value, key) {
    return store(name, 'readwrite').then(function (s) {
      return wrap(key === undefined ? s.put(value) : s.put(value, key));
    });
  }

  function del(name, key) {
    return store(name, 'readwrite').then(function (s) { return wrap(s.delete(key)); });
  }

  function get(name, key) {
    return store(name, 'readonly').then(function (s) { return wrap(s.get(key)); });
  }

  function clearStore(name) {
    return store(name, 'readwrite').then(function (s) { return wrap(s.clear()); });
  }

  function blobToDataURL(blob) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(fr.result); };
      fr.onerror = function () { reject(fr.error); };
      fr.readAsDataURL(blob);
    });
  }

  function dataURLToBlob(dataUrl) {
    var parts = String(dataUrl).split(',');
    var mime = (parts[0].match(/:(.*?);/) || [])[1] || 'image/jpeg';
    var bin = atob(parts[1] || '');
    var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  var Store = {
    init: function () { return openDB(); },

    /* ---- المصاريف ---- */
    listExpenses: function () {
      return getAll(S.EXP).then(function (rows) {
        rows.sort(function (a, b) {
          if (a.date === b.date) return (b.createdAt || 0) - (a.createdAt || 0);
          return a.date < b.date ? 1 : -1;
        });
        return rows;
      });
    },
    putExpense: function (e) { return put(S.EXP, e); },
    deleteExpense: function (id) { return del(S.EXP, id); },

    /* ---- البنود ---- */
    listCategories: function () {
      return getAll(S.CAT).then(function (rows) {
        rows.sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
        return rows;
      });
    },
    putCategory: function (c) { return put(S.CAT, c); },
    deleteCategory: function (id) { return del(S.CAT, id); },

    /* ---- المراحل والصور ---- */
    listStages: function () {
      return getAll(S.STAGE).then(function (rows) {
        rows.sort(function (a, b) {
          if (a.date === b.date) return (b.createdAt || 0) - (a.createdAt || 0);
          return a.date < b.date ? 1 : -1;
        });
        return rows;
      });
    },
    putStage: function (s) { return put(S.STAGE, s); },
    deleteStage: function (id) {
      return del(S.STAGE, id).then(function () { return del(S.PHOTO, id); });
    },
    putPhoto: function (id, blob) { return put(S.PHOTO, blob, id); },
    getPhoto: function (id) { return get(S.PHOTO, id); },
    deletePhoto: function (id) { return del(S.PHOTO, id); },

    /* ---- إعدادات ---- */
    getMeta: function (k, def) {
      return get(S.META, k).then(function (v) { return v === undefined ? def : v; });
    },
    setMeta: function (k, v) { return put(S.META, v, k); },

    /* ---- نسخة احتياطية كاملة ---- */
    exportAllFull: function () {
      var exp, cats, stages, meta, photoPairs;
      return Promise.all([
        getAll(S.EXP), getAll(S.CAT), getAll(S.STAGE), getAll(S.META),
        store(S.PHOTO, 'readonly').then(function (s) {
          return new Promise(function (resolve, reject) {
            var out = [];
            var cursorReq = s.openCursor();
            cursorReq.onsuccess = function () {
              var c = cursorReq.result;
              if (!c) return resolve(out);
              out.push({ id: c.key, blob: c.value });
              c.continue();
            };
            cursorReq.onerror = function () { reject(cursorReq.error); };
          });
        })
      ]).then(function (res) {
        exp = res[0]; cats = res[1]; stages = res[2]; meta = res[3]; photoPairs = res[4];
        return Promise.all(photoPairs.map(function (p) { return blobToDataURL(p.blob); }))
          .then(function (urls) {
            return {
              app: 'zag-house', version: 1, exportedAt: new Date().toISOString(),
              expenses: exp, categories: cats, stages: stages, meta: meta,
              photos: photoPairs.map(function (p, i) { return { id: p.id, data: urls[i] }; })
            };
          });
      });
    },

    importAll: function (data) {
      if (!data || !Array.isArray(data.expenses)) return Promise.reject(new Error('bad file'));
      var jobs = [];
      jobs.push(clearStore(S.EXP), clearStore(S.CAT), clearStore(S.STAGE), clearStore(S.PHOTO));
      return Promise.all(jobs)
        .then(function () {
          var writes = [];
          (data.categories || []).forEach(function (c) { writes.push(put(S.CAT, c)); });
          (data.expenses || []).forEach(function (e) { writes.push(put(S.EXP, e)); });
          (data.stages || []).forEach(function (s) { writes.push(put(S.STAGE, s)); });
          (data.photos || []).forEach(function (p) {
            if (p && p.id && p.data) writes.push(put(S.PHOTO, dataURLToBlob(p.data), p.id));
          });
          return Promise.all(writes);
        });
    },

    wipe: function () {
      return Promise.all([clearStore(S.EXP), clearStore(S.CAT), clearStore(S.STAGE),
        clearStore(S.PHOTO), clearStore(S.META)]);
    },

    estimate: function () {
      if (navigator.storage && navigator.storage.estimate) return navigator.storage.estimate();
      return Promise.resolve({ usage: 0, quota: 0 });
    }
  };

  global.Store = Store;
})(window);
