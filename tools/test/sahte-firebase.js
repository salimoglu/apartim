/* Testler için bellekte çalışan Firebase taklidi (Auth + Realtime Database).
   window.__tohum: { kullanici, veri }  — sayfa yüklenmeden önce verilir.
   window.__sunucu: testin "başka cihaz" gibi yazmasını ve yazılanları görmesini sağlar. */
(function () {
  "use strict";
  const tohum = window.__tohum || { kullanici: null, veri: {} };
  let kok = JSON.parse(JSON.stringify(tohum.veri || {}));
  const dinleyiciler = [];
  const yazmalar = [];
  let donuk = false;

  const parcala = (yol) => String(yol || "").split("/").filter(Boolean);
  const kopya = (v) => (v === undefined || v === null ? null : JSON.parse(JSON.stringify(v)));

  function oku(yol) {
    let v = kok;
    for (const p of parcala(yol)) {
      if (v == null || typeof v !== "object") return null;
      v = v[p];
    }
    return kopya(v);
  }

  /* RTDB gibi: null ve boş nesne düğümü siler */
  function buda(v) {
    if (v === null || v === undefined) return null;
    if (typeof v !== "object") return v;
    if (Array.isArray(v)) return v.length ? v.map(buda) : null;
    const out = {};
    Object.keys(v).forEach((k) => { const c = buda(v[k]); if (c !== null) out[k] = c; });
    return Object.keys(out).length ? out : null;
  }

  function yaz(yol, deger) {
    const p = parcala(yol);
    if (!p.length) { kok = buda(deger) || {}; return; }
    let v = kok;
    for (let i = 0; i < p.length - 1; i++) {
      if (v[p[i]] == null || typeof v[p[i]] !== "object") v[p[i]] = {};
      v = v[p[i]];
    }
    const b = buda(deger);
    if (b === null) delete v[p[p.length - 1]];
    else v[p[p.length - 1]] = b;
    kok = buda(kok) || {};
  }

  function tanimsizKontrol(v, yol) {
    if (v === undefined) throw new Error("undefined yazılamaz: " + yol);
    if (v && typeof v === "object") Object.keys(v).forEach((k) => tanimsizKontrol(v[k], yol + "/" + k));
  }

  const snap = (yol) => {
    const v = oku(yol);
    return { val: () => kopya(v), exists: () => v !== null, key: parcala(yol).pop() || null };
  };

  function duyur() {
    if (donuk) return;
    dinleyiciler.slice().forEach((d) => {
      const simdi = JSON.stringify(oku(d.yol));
      if (simdi === d.son) return;
      d.son = simdi;
      d.fn(snap(d.yol));
    });
  }

  function ref(yol) {
    const tam = parcala(yol).join("/");
    return {
      key: parcala(tam).pop() || null,
      child: (alt) => ref(tam + "/" + alt),
      on(olay, fn) {
        const d = { yol: tam, fn, son: undefined };
        dinleyiciler.push(d);
        setTimeout(() => {
          if (!dinleyiciler.includes(d) || d.son !== undefined) return;
          d.son = JSON.stringify(oku(tam));
          fn(snap(tam));
        }, 0);
        return fn;
      },
      off(olay, fn) {
        for (let i = dinleyiciler.length - 1; i >= 0; i--) {
          if (dinleyiciler[i].yol === tam && (!fn || dinleyiciler[i].fn === fn)) dinleyiciler.splice(i, 1);
        }
      },
      once: async () => snap(tam),
      async set(v) {
        tanimsizKontrol(v, tam);
        yazmalar.push({ tur: "set", yol: tam, deger: kopya(v) });
        yaz(tam, v);
        duyur();
      },
      async update(v) {
        tanimsizKontrol(v, tam);
        const k = Object.keys(v);
        if (k.some((a) => k.some((b) => a !== b && b.startsWith(a + "/")))) {
          throw new Error("update: iç içe yol");
        }
        yazmalar.push({ tur: "update", yol: tam, deger: kopya(v) });
        k.forEach((a) => yaz(tam + "/" + a, v[a]));
        duyur();
      },
      async remove() { await this.set(null); }
    };
  }

  const auth = {
    currentUser: tohum.kullanici,
    setPersistence: async () => {},
    getRedirectResult: async () => ({ user: null }),
    onAuthStateChanged(fn) { setTimeout(() => fn(auth.currentUser), 0); return () => {}; },
    signOut: async () => { auth.currentUser = null; }
  };
  const authFn = () => auth;
  authFn.Auth = { Persistence: { LOCAL: "local", NONE: "none" } };
  authFn.GoogleAuthProvider = function () {};
  authFn.EmailAuthProvider = { credential: () => ({}) };
  const dbFn = () => ({ ref });
  dbFn.ServerValue = { TIMESTAMP: 1 };

  window.firebase = { initializeApp: () => ({}), app: () => ({ options: {} }), auth: authFn, database: dbFn };
  window.__sunucu = {
    oku,
    yazmalar,
    /* Başka cihazın yazması */
    yaz(yol, deger) { yaz(yol, deger); duyur(); },
    /* Bu cihaza değişiklik henüz ulaşmadı */
    dondur() { donuk = true; },
    coz() { donuk = false; duyur(); }
  };
})();
