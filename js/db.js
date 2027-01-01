/* =========================================================
   APARTIM — Veri katmanı
   Hem Firebase Realtime DB hem de yerel localStorage'ı saran
   ortak bir API sağlar. Diğer modüller window.APARTIM.db üzerinden
   konuşur, alttaki kaynakla ilgilenmez.
   ========================================================= */

(function () {
  "use strict";

  const VARSAYILAN_MUSTERI_KAYNAKLARI = [
    { id: "booking",       ad: "Booking",         simge: "🌐", sira: 1, sistem: true },
    { id: "eski-musteri",  ad: "Eski müşteri",    simge: "⭐", sira: 2, sistem: true },
    { id: "kapi",          ad: "Kapıdan gelen",   simge: "🚪", sira: 3, sistem: true },
    { id: "misafir",       ad: "Misafir",         simge: "👋", sira: 4, sistem: true },
    { id: "albatros",      ad: "Albatros",        simge: "🦅", sira: 5, sistem: true }
  ];

  const KATEGORI_SIMGELER = [
    "🌐", "⭐", "🚪", "👋", "🦅", "📞", "✈️", "🏠", "💼", "❤️",
    "📱", "🧳", "🏖️", "🎯", "💰", "🔵", "🟢", "🟡", "🏷️", "👤",
    "🏨", "🛏️", "🔑", "🛎️", "🗺️", "🚗", "🚌", "🚢", "🏝️", "🌅",
    "👥", "💬", "📧", "🤝", "📸", "🔗", "📍", "📌", "🏢", "💻",
    "💳", "💵", "🎁", "🎉", "🏆", "🔁", "🌸", "🌴", "☀️", "🔥",
    "🐦", "🐟", "🐚", "🟣", "🟠", "🔴", "⚪", "⚫", "🔍", "✉️"
  ];

  const SABIT_DAIRELER = [
    { id: "oda-1", ad: "1. Oda", kat: 0, konum: "tek", gunlukUcret: 1000, sira: 1 },
    { id: "oda-2", ad: "2. Oda", kat: 0, konum: "tek", gunlukUcret: 1000, sira: 2 },
    { id: "oda-3", ad: "3. Oda", kat: 0, konum: "tek", gunlukUcret: 1000, sira: 3 },
    { id: "oda-4", ad: "4. Oda", kat: 0, konum: "tek", gunlukUcret: 1000, sira: 4 },
    { id: "oda-5", ad: "5. Oda", kat: 0, konum: "tek", gunlukUcret: 1000, sira: 5 }
  ];

  /* id sabittir: kasa filtresi ve eski tahsilatlar bu koda bağlıdır. ad değişince id değişmez. */
  const VARSAYILAN_ODEME_YONTEMLERI = [
    { id: "kasa", ad: "Nakit", sira: 1, sistem: true },
    { id: "pos", ad: "Pos", sira: 2, sistem: true },
    { id: "booking", ad: "Booking", sira: 3, sistem: true },
    { id: "havale", ad: "Havale", sira: 4, sistem: true },
    { id: "diger", ad: "Diğer", sira: 5, sistem: true }
  ];
  const ODEME_YONTEM_VARSAYILAN = "kasa";
  const ODEME_YONTEM_AYRIK = { tumu: true, elden: true, nakit: true };

  const durum = {
    daireler: {},      // { id: {ad, gunlukUcret, temizlik, ...} }
    rezervasyonlar: {},// { rezId: {...} }
    temizlikKayit: {}, // { kayitId: {...} }
    musteriKaynaklari: {}, // { id: { id, ad, simge, sira, sistem } }
    odemeYontemleri: {}, // { id: { id, ad, sira, sistem } } — id kalıcı, ad düzenlenir
    kasaHarcama: {},   // { id: { id, tarih, not, tutar, pb, tip: gelir|gider, olusturulma } }
    dovizKurlari: { USD: 46.5, EUR: 50.5 },
    yuklendi: false
  };
  function bildir(olay, veri) {
    document.dispatchEvent(new CustomEvent("apartim:" + olay, { detail: veri }));
  }

  let fbIlkSenkronBitti = false;
  let fbIlkSenkronTimer = null;
  let fbIlkDaireler = false;
  let fbIlkRez = false;
  /* Kaynak kataloğu buluttan gelmeden varsayılanlar yazılmaz; yoksa düzenlenmiş adlar ezilir */
  let fbKaynaklarGeldi = false;

  function fbYuklemeDurumuGuncelle() {
    if (fbIlkDaireler && fbIlkRez) durum.yuklendi = true;
  }

  function veriDegistiBildir(sebep) {
    if (window.APARTIM.firebaseAktif && !fbIlkSenkronBitti) {
      fbYuklemeDurumuGuncelle();
      clearTimeout(fbIlkSenkronTimer);
      fbIlkSenkronTimer = setTimeout(() => {
        fbIlkSenkronBitti = true;
        fbYuklemeDurumuGuncelle();
        bildir("veri-degisti", { sebep: "ilk-senkron" });
      }, 16);
      return;
    }
    fbYuklemeDurumuGuncelle();
    bildir("veri-degisti", { sebep });
  }

  // ---------- Tarih yardımcıları ----------
  function tarihNormal(s) {
    if (!s) return "";
    if (s instanceof Date) {
      const y = s.getFullYear();
      const m = String(s.getMonth() + 1).padStart(2, "0");
      const d = String(s.getDate()).padStart(2, "0");
      return y + "-" + m + "-" + d;
    }
    return String(s);
  }
  function bugunISO() { return tarihNormal(new Date()); }
  function geceSayisi(giris, cikis) {
    if (!giris || !cikis) return 0;
    const a = new Date(giris + "T00:00:00");
    const b = new Date(cikis + "T00:00:00");
    const fark = Math.round((b - a) / 86400000);
    return Math.max(0, fark);
  }
  function gunEkleISO(iso, ekle) {
    const d = new Date(iso + "T00:00:00");
    d.setDate(d.getDate() + ekle);
    return tarihNormal(d);
  }
  function geceTarihleri(giris, cikis) {
    const n = geceSayisi(giris, cikis);
    const liste = [];
    for (let i = 0; i < n; i++) liste.push(gunEkleISO(giris, i));
    return liste;
  }

  /** Tek gece fiyat kaydı: { tutar, pb } — sayı veya nesne kabul eder */
  function tarihFiyatKaydiNorm(deger, varsayilanPb) {
    const para = window.APARTIM.para;
    const defPb = para?.paraBirimiNorm(varsayilanPb) || "TL";
    if (deger == null || deger === "") return null;
    if (typeof deger === "number" || typeof deger === "string") {
      const tutar = Number(deger);
      if (!Number.isFinite(tutar) || tutar <= 0) return null;
      return { tutar, pb: defPb };
    }
    if (typeof deger === "object") {
      const raw = deger.tutar != null ? deger.tutar
        : (deger.ucret != null ? deger.ucret : deger.fiyat);
      const tutar = Number(raw);
      if (!Number.isFinite(tutar) || tutar <= 0) return null;
      const pb = para?.paraBirimiNorm(deger.pb || deger.paraBirimi) || defPb;
      return { tutar, pb };
    }
    return null;
  }

  /** { tarih: { tutar, pb } } */
  function tarihFiyatlariNorm(fiyatlar, varsayilanPb) {
    if (!fiyatlar || typeof fiyatlar !== "object" || Array.isArray(fiyatlar)) return null;
    const out = {};
    Object.keys(fiyatlar).forEach((k) => {
      const kayit = tarihFiyatKaydiNorm(fiyatlar[k], varsayilanPb);
      if (kayit) out[k] = kayit;
    });
    return Object.keys(out).length ? out : null;
  }

  /**
   * Kayıt biçimi:
   * - Tek PB ise { tarih: tutar }
   * - Karışık PB ise { tarih: { tutar, pb } }
   * İç kullanım için tarihFiyatlariNorm tercih edin.
   */
  function tarihFiyatlariToObject(fiyatlar, varsayilanPb) {
    const norm = tarihFiyatlariNorm(fiyatlar, varsayilanPb);
    if (!norm) return null;
    const pbs = new Set(Object.values(norm).map((k) => k.pb));
    if (pbs.size <= 1) {
      const out = {};
      Object.keys(norm).forEach((k) => { out[k] = norm[k].tutar; });
      return out;
    }
    const out = {};
    Object.keys(norm).forEach((k) => {
      out[k] = { tutar: norm[k].tutar, pb: norm[k].pb };
    });
    return out;
  }

  /** Tüm geceler aynı fiyat ve aynı para birimiyse true (tek fiyat modu) */
  function tarihFiyatlariTekMi(giris, cikis, fiyatlar, varsayilanUcret, varsayilanPb) {
    const defPb = window.APARTIM.para?.paraBirimiNorm(varsayilanPb) || "TL";
    const tf = tarihFiyatlariNorm(fiyatlar, defPb);
    if (!tf) return true;
    const tarihler = geceTarihleri(giris, cikis);
    if (!tarihler.length) return true;
    const fallback = Number(varsayilanUcret) || 0;
    const kayitlar = tarihler.map((t) => tf[t] || { tutar: fallback, pb: defPb });
    const ilk = kayitlar[0];
    return kayitlar.every((k) => k.tutar === ilk.tutar && k.pb === ilk.pb);
  }

  /** Gece fiyatlarından gösterim PB: yalnızca TL → TL; TL+döviz → döviz */
  function fiyatPbListesindenGosterim(pbs) {
    const list = [...new Set((pbs || []).map((p) =>
      window.APARTIM.para?.paraBirimiNorm(p) || "TL"
    ))];
    if (!list.length) return "TL";
    if (list.includes("USD")) return "USD";
    if (list.length === 1) return list[0] === "EUR" ? "TL" : list[0];
    return "TL";
  }

  /** Kademeleri nesne olarak döndürebilir */
  function ucretKademeleriToArray(kademeler) {
    if (!kademeler) return null;
    if (Array.isArray(kademeler)) return kademeler.slice();
    if (typeof kademeler === "object") {
      return Object.keys(kademeler)
        .sort((a, b) => Number(a) - Number(b))
        .map((k) => kademeler[k])
        .filter(Boolean);
    }
    return null;
  }

  /** Kademeleri sırala / normalize et */
  function ucretKademeleriNormalize(kademeler, varsayilanUcret) {
    const dizi = ucretKademeleriToArray(kademeler);
    if (!dizi || !dizi.length) {
      const u = Number(varsayilanUcret) || 0;
      return u > 0 ? [{ basGece: 1, bitGece: null, ucret: u }] : [];
    }
    return dizi
      .map((k) => ({
        basGece: Math.max(1, Number(k.basGece) || 1),
        bitGece: k.bitGece != null && k.bitGece !== "" ? Number(k.bitGece) : null,
        ucret: Number(k.ucret) || 0
      }))
      .filter((k) => k.ucret > 0)
      .sort((a, b) => a.basGece - b.basGece);
  }

  function rezervasyonlariNormalize(obj) {
    if (!obj || typeof obj !== "object") return {};
    const out = {};
    Object.keys(obj).forEach((key) => {
      const r = obj[key];
      /* Alan alan yazmada, o sırada silinen kayıttan artık parça kalabilir; gösterme */
      if (r && typeof r === "object" && r.giris && r.cikis && r.daireId) {
        const kayit = Object.assign({}, r, { id: r.id || key });
        if (!kayit.paraBirimi) kayit.paraBirimi = "TL";
        delete kayit.kalanGunleri;
        out[key] = kayit;
      }
    });
    return out;
  }

  function dovizKurlariSenkron() {
    if (window.APARTIM.para) {
      window.APARTIM.para.kurlariYukle(durum.dovizKurlari);
    }
  }

  function dovizKurlariNorm(kurlar) {
    const v = window.APARTIM.para?.VARSAYILAN || { USD: 46.5, EUR: 50.5 };
    const out = {
      USD: Number(kurlar?.USD) > 0 ? Number(kurlar.USD) : v.USD,
      EUR: Number(kurlar?.EUR) > 0 ? Number(kurlar.EUR) : v.EUR
    };
    if (kurlar?.guncelleme) out.guncelleme = kurlar.guncelleme;
    if (kurlar?.kaynak) out.kaynak = kurlar.kaynak;
    return out;
  }

  function dovizKurlariKaydet(kurlar) {
    yetkiYazmaKontrol("doviz");
    durum.dovizKurlari = dovizKurlariNorm(kurlar);
    dovizKurlariSenkron();
    if (window.APARTIM.firebaseAktif) {
      return kaydet("doviz-kurlari", durum.dovizKurlari);
    }
    yereliKaydet();
    bildir("veri-degisti", { sebep: "doviz-kurlari" });
    return Promise.resolve();
  }

  /** Konak gecesi (1 tabanlı) için ücret */
  function geceUcretiBul(kademeler, geceNo, varsayilanUcret) {
    const liste = ucretKademeleriNormalize(kademeler, varsayilanUcret);
    if (!liste.length) return Number(varsayilanUcret) || 0;
    for (let i = liste.length - 1; i >= 0; i--) {
      const k = liste[i];
      if (geceNo >= k.basGece && (k.bitGece == null || geceNo <= k.bitGece)) {
        return k.ucret;
      }
    }
    return liste[0].ucret;
  }

  function rezervasyonKurCift(rez) {
    const para = window.APARTIM.para;
    const canli = para?.kurlariGetir?.() || { USD: 46.5, EUR: 50.5 };
    let usd = Number(rez?.kurUsd) > 0 ? Number(rez.kurUsd) : 0;
    let eur = Number(rez?.kurEur) > 0 ? Number(rez.kurEur) : 0;
    const og = rez?.odenenGunleri;
    if (og && typeof og === "object") {
      Object.keys(og).sort().forEach((t) => {
        odenenGunDegerListe(og[t], t).forEach((kayit) => {
          if (Number(kayit?.kurUsd) > 0) usd = Number(kayit.kurUsd);
          if (Number(kayit?.kurEur) > 0) eur = Number(kayit.kurEur);
        });
      });
    }
    return {
      USD: usd > 0 ? usd : canli.USD,
      EUR: eur > 0 ? eur : canli.EUR
    };
  }

  function rezervasyonGeceKaydi(rez, geceNo) {
    const fallback = Number(rez.gunlukUcret) || 0;
    const defPb = window.APARTIM.para?.rezParaBirimi(rez) || "TL";
    const tarih = gunEkleISO(rez.giris, geceNo - 1);
    const tf = tarihFiyatlariNorm(rez.tarihFiyatlari, defPb);
    if (tf && tf[tarih]) return tf[tarih];
    const kademeler = ucretKademeleriToArray(rez.ucretKademeleri);
    if (kademeler && kademeler.length) {
      return { tutar: geceUcretiBul(kademeler, geceNo, fallback), pb: defPb };
    }
    return { tutar: fallback, pb: defPb };
  }

  function rezervasyonGeceUcreti(rez, geceNo) {
    return rezervasyonGeceKaydi(rez, geceNo).tutar;
  }

  function rezervasyonTutarHesapla(rez) {
    const para = window.APARTIM.para;
    const gece = geceSayisi(rez.giris, rez.cikis);
    const kur = rezervasyonKurCift(rez);
    const gecelik = [];
    let toplamTl = 0;
    for (let i = 1; i <= gece; i++) {
      const tarih = gunEkleISO(rez.giris, i - 1);
      const kayit = rezervasyonGeceKaydi(rez, i);
      const ucretTl = para
        ? para.tlKarsiligi(kayit.tutar, kayit.pb, kur)
        : kayit.tutar;
      gecelik.push({
        gece: i,
        tarih,
        ucret: kayit.tutar,
        pb: kayit.pb,
        ucretTl
      });
      toplamTl += ucretTl;
    }
    const gosterimPb = fiyatPbListesindenGosterim(gecelik.map((g) => g.pb));
    const toplam = para
      ? para.tlDenPb(toplamTl, gosterimPb, kur)
      : toplamTl;
    return { gece, toplam, toplamTl, gecelik, gosterimPb };
  }

  function rezervasyonToplamTutar(rez) {
    if (rez.toplamTutar != null) return Number(rez.toplamTutar) || 0;
    return rezervasyonTutarHesapla(rez).toplam;
  }

  /**
   * Kalan / özet gösterim PB:
   * yalnızca TL → TL; TL yanında başka birim varsa o birim (USD tercih).
   * Fiyat geceleri + tahsilat girdileri birlikte değerlendirilir.
   */
  function rezervasyonGosterimPb(rez) {
    const para = window.APARTIM.para;
    const pbs = [];
    const defPb = para?.rezParaBirimi(rez) || "TL";
    pbs.push(defPb);
    const gece = geceSayisi(rez?.giris, rez?.cikis);
    for (let i = 1; i <= gece; i++) {
      pbs.push(rezervasyonGeceKaydi(rez, i).pb);
    }
    const og = odenenGunleriTemizle(rez) || rez?.odenenGunleri;
    if (og && typeof og === "object") {
      Object.keys(og).forEach((t) => {
        odenenGunDegerListe(og[t], t).forEach((kayit) => {
          if (!kayit) return;
          if ((Number(kayit.tutarTl) || 0) > 0) pbs.push("TL");
          if ((Number(kayit.tutarUsd) || 0) > 0) pbs.push("USD");
          if (
            !(Number(kayit.tutarTl) > 0) &&
            !(Number(kayit.tutarUsd) > 0) &&
            (Number(kayit.tutar) || 0) > 0
          ) {
            pbs.push(kayit.tutarBirim === "TL" ? "TL" : defPb);
          }
        });
      });
    }
    return fiyatPbListesindenGosterim(pbs);
  }

  function odemeYontemleriBellekteDoldur() {
    if (Object.keys(durum.odemeYontemleri).length) return;
    VARSAYILAN_ODEME_YONTEMLERI.forEach((t) => {
      durum.odemeYontemleri[t.id] = Object.assign({}, t);
    });
  }

  function odemeYontemIdGecerli(id) {
    return /^[a-z][a-z0-9-]{0,40}$/.test(id) && !ODEME_YONTEM_AYRIK[id];
  }

  function odemeYontemNorm(yontem) {
    const y = String(yontem || "").trim().toLowerCase();
    /* Eski kayıtlar: elden / görünen ad nakit → kasa */
    if (!y) return ODEME_YONTEM_VARSAYILAN;
    if (y === "elden" || y === "nakit") return "kasa";
    if (durum.odemeYontemleri[y]) return y;
    if (VARSAYILAN_ODEME_YONTEMLERI.some((t) => t.id === y)) return y;
    /* Katalog gecikse veya özel kalem sonra silinse bile kaydı nakite çevirme */
    if (odemeYontemIdGecerli(y)) return y;
    return ODEME_YONTEM_VARSAYILAN;
  }

  function odemeYontemleriNesne() {
    const nesne = {};
    odemeYontemleriListele().forEach((y) => {
      nesne[y.id] = y.ad;
    });
    return nesne;
  }

  function odenenKayitDoluMu(kayit) {
    if (!kayit) return false;
    if ((Number(kayit.tutarTl) || 0) > 0) return true;
    if ((Number(kayit.tutarUsd) || 0) > 0) return true;
    return (Number(kayit.tutar) || 0) > 0;
  }

  function odemeIdUret() {
    return "p_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  }

  /** Kaydı kimin girdiği; yerel ve eski modelde yazılmaz */
  function girenBilgi() {
    const k = window.APARTIM.kullanici;
    if (window.APARTIM.yetki?.model?.() !== "otel" || !k?.uid) return {};
    return { girenUid: k.uid, giren: String(k.ad || k.kullaniciAdi || "").trim().slice(0, 80) };
  }

  function girenKopyala(kaynak, hedef) {
    if (kaynak.girenUid) {
      hedef.girenUid = String(kaynak.girenUid);
      hedef.giren = String(kaynak.giren || "");
    }
    if (Number(kaynak.zaman) > 0) hedef.zaman = Number(kaynak.zaman);
    return hedef;
  }

  /** Yeni tahsilat: kimlik, zaman ve giren kişiyle */
  function odemeKaydiYap(deger) {
    const kayit = odenenGunKaydiNorm(deger);
    if (!kayit) return null;
    return Object.assign(kayit, { id: odemeIdUret(), zaman: Date.now() }, girenBilgi());
  }

  function odenenGunKaydiNorm(deger) {
    if (deger == null || deger === "") return null;
    if (Array.isArray(deger)) return null;
    if (typeof deger === "number" || typeof deger === "string") {
      const tutar = Number(deger);
      if (!Number.isFinite(tutar) || tutar < 0) return null;
      return { tutar, yontem: ODEME_YONTEM_VARSAYILAN };
    }
    if (typeof deger === "object") {
      const yontem = odemeYontemNorm(deger.yontem);
      const not = String(deger.not || "").trim().slice(0, 200);
      const id = deger.id != null && String(deger.id).trim() ? String(deger.id).trim() : "";
      const tutarTl = Number(deger.tutarTl);
      const tutarUsd = Number(deger.tutarUsd);
      const hasSplit =
        (Number.isFinite(tutarTl) && tutarTl > 0) ||
        (Number.isFinite(tutarUsd) && tutarUsd > 0);
      if (hasSplit) {
        const kurUsd = Number(deger.kurUsd) > 0 ? Number(deger.kurUsd) : undefined;
        const para = window.APARTIM.para;
        const tlTop = para
          ? para.tahsilatTlToplam(
            Number.isFinite(tutarTl) && tutarTl > 0 ? tutarTl : 0,
            Number.isFinite(tutarUsd) && tutarUsd > 0 ? tutarUsd : 0,
            kurUsd
          )
          : (Number.isFinite(tutarTl) ? tutarTl : 0);
        const out = { tutar: tlTop, tutarBirim: "TL", yontem };
        if (Number.isFinite(tutarTl) && tutarTl > 0) out.tutarTl = tutarTl;
        if (Number.isFinite(tutarUsd) && tutarUsd > 0) out.tutarUsd = tutarUsd;
        if (kurUsd) out.kurUsd = kurUsd;
        if (not) out.not = not;
        if (id) out.id = id;
        return girenKopyala(deger, out);
      }
      const tutar = Number(deger.tutar);
      if (!Number.isFinite(tutar) || tutar < 0) return null;
      const out = { tutar, yontem };
      if (deger.tutarBirim === "TL") out.tutarBirim = "TL";
      if (Number(deger.kurUsd) > 0) out.kurUsd = Number(deger.kurUsd);
      if (not) out.not = not;
      if (id) out.id = id;
      return girenKopyala(deger, out);
    }
    return null;
  }

  /** Eski tek kayıt veya dizi → id'li kayıt listesi (id yoksa kararlı parmak izi) */
  function odenenGunDegerListe(deger, tarihHint) {
    if (deger == null || deger === "") return [];
    const arr = Array.isArray(deger) ? deger : [deger];
    const out = [];
    arr.forEach((item, idx) => {
      const kayit = odenenGunKaydiNorm(item);
      if (!kayit || !odenenKayitDoluMu(kayit)) return;
      if (!kayit.id) {
        const hamId = item && typeof item === "object" && item.id != null
          ? String(item.id).trim()
          : "";
        if (hamId) {
          kayit.id = hamId;
        } else {
          const iz =
            String(tarihHint || "") + "|" + idx + "|" +
            (Number(kayit.tutarTl) || 0) + "|" +
            (Number(kayit.tutarUsd) || 0) + "|" +
            (Number(kayit.tutar) || 0) + "|" +
            (kayit.yontem || "") + "|" +
            String(kayit.not || "").slice(0, 40);
          kayit.id = "p_leg_" + iz.replace(/\s+/g, "_").slice(0, 96);
        }
      }
      out.push(kayit);
    });
    return out;
  }

  /** Tek tahsilat kaydının TL karşılığı (kayıtlı kur tercih edilir) */
  function odenenKayitTl(kayit, rez) {
    if (!kayit) return 0;
    const para = window.APARTIM.para;
    const pb = para?.rezParaBirimi(rez) || "TL";
    const kur = rezervasyonKurCift(rez);
    if (Number(kayit.kurUsd) > 0) kur.USD = Number(kayit.kurUsd);
    if ((Number(kayit.tutarTl) || 0) > 0 || (Number(kayit.tutarUsd) || 0) > 0) {
      return para
        ? para.tahsilatTlToplam(kayit.tutarTl, kayit.tutarUsd, kur.USD)
        : (Number(kayit.tutarTl) || 0);
    }
    const tutar = Number(kayit.tutar) || 0;
    if (!para) return tutar;
    /* Yeni kayıtlar: tutar TL toplamı; eski kayıtlar: rezervasyon PB'si */
    if (kayit.tutarBirim === "TL") return tutar;
    return para.tlKarsiligi(tutar, pb, kur);
  }

  function kurus(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  function odemeKurUsd(kayit, rez) {
    if (Number(kayit?.kurUsd) > 0) return Number(kayit.kurUsd);
    return rezervasyonKurCift(rez).USD;
  }

  /**
   * Konaklamanın borç para birimi: gece fiyatları.
   * Tahsilatın para birimi borcu değiştirmez.
   */
  function rezervasyonFiyatPb(rez) {
    const para = window.APARTIM.para;
    const defPb = para?.rezParaBirimi(rez) || "TL";
    const pbs = [];
    const gece = geceSayisi(rez?.giris, rez?.cikis);
    for (let i = 1; i <= gece; i++) pbs.push(rezervasyonGeceKaydi(rez, i).pb);
    if (!pbs.length) pbs.push(defPb);
    return fiyatPbListesindenGosterim(pbs);
  }

  /**
   * Tahsilatı konaklama para biriminde say.
   * Dolar borcunda dolar yüz değeri; lira kısmı o tahsilatın kendi kurundan.
   * Lira borcunda tahsilat, kayıt gününün kuruyla liraya çevrilir.
   */
  function odenenKayitFiyatPb(kayit, rez, fiyatPb) {
    const para = window.APARTIM.para;
    const pb = fiyatPb || rezervasyonFiyatPb(rez);
    const tutarTl = Number(kayit?.tutarTl) || 0;
    const tutarUsd = Number(kayit?.tutarUsd) || 0;
    if (tutarTl > 0 || tutarUsd > 0) {
      if (pb === "USD") {
        const kur = odemeKurUsd(kayit, rez);
        const tlUsd = tutarTl > 0 && kur > 0 ? tutarTl / kur : 0;
        return tutarUsd + tlUsd;
      }
      return odenenKayitTl(kayit, rez);
    }
    const tutar = Number(kayit?.tutar) || 0;
    if (pb === "TL" || kayit?.tutarBirim === "TL") return odenenKayitTl(kayit, rez);
    const defPb = para?.rezParaBirimi(rez) || "TL";
    if (defPb === pb) return tutar;
    const kur = odemeKurUsd(kayit, rez);
    if (!para) return tutar;
    return para.tlDenPb(para.tlKarsiligi(tutar, defPb, { USD: kur }), pb, { USD: kur });
  }

  /** Tahsilatın gösterim para birimindeki karşılığı */
  function odenenKayitPb(kayit, rez) {
    const para = window.APARTIM.para;
    const pb = rezervasyonGosterimPb(rez);
    if (!para || pb === "TL") return odenenKayitTl(kayit, rez);
    if (pb === "USD") return odenenKayitFiyatPb(kayit, rez, "USD");
    const tl = odenenKayitTl(kayit, rez);
    const kur = rezervasyonKurCift(rez);
    if (Number(kayit?.kurUsd) > 0) kur.USD = Number(kayit.kurUsd);
    return para.tlDenPb(tl, pb, kur);
  }

  function odenenGunleriTemizle(rez) {
    if (!rez.odenenGunleri || typeof rez.odenenGunleri !== "object") return undefined;
    const out = {};
    Object.keys(rez.odenenGunleri).forEach((t) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return;
      const liste = odenenGunDegerListe(rez.odenenGunleri[t], t);
      if (liste.length) out[t] = liste;
    });
    return Object.keys(out).length ? out : undefined;
  }

  /** Rezervasyonun tüm tahsilat kayıtları (tarih artan; aynı günde birden fazla olabilir) */
  function rezervasyonOdenenListe(rez) {
    const og = odenenGunleriTemizle(rez) || rez?.odenenGunleri;
    if (!og) return [];
    const liste = [];
    Object.keys(og).sort().forEach((tarih) => {
      odenenGunDegerListe(og[tarih], tarih).forEach((kayit) => {
        liste.push(Object.assign(
          { tarih, manuel: true, tutarPb: odenenKayitPb(kayit, rez) },
          kayit
        ));
      });
    });
    return liste;
  }

  function rezervasyonOdenenKayitGetir(rez, odemeId) {
    if (!rez || !odemeId) return null;
    const liste = rezervasyonOdenenListe(rez);
    return liste.find((k) => k.id === odemeId) || null;
  }

  function rezervasyonToplamTl(rez) {
    const para = window.APARTIM.para;
    const hesap = rezervasyonTutarHesapla(rez);
    if (hesap.gece > 0 && hesap.toplamTl != null) return hesap.toplamTl;
    const toplam = rezervasyonToplamTutar(rez);
    const pb = para?.rezParaBirimi(rez) || "TL";
    return para ? para.tlKarsiligi(toplam, pb, rezervasyonKurCift(rez)) : toplam;
  }

  function rezervasyonOdenenToplamTl(rez) {
    const og = odenenGunleriTemizle(rez) || rez.odenenGunleri;
    if (!og) return 0;
    return Object.keys(og).reduce((s, t) => {
      return s + odenenGunDegerListe(og[t], t).reduce((s2, kayit) => {
        return s2 + odenenKayitTl(kayit, rez);
      }, 0);
    }, 0);
  }

  /** Konaklama para biriminde toplam (dolar geceler yüz değeriyle toplanır) */
  function rezervasyonToplamFiyatPb(rez) {
    const para = window.APARTIM.para;
    const pb = rezervasyonFiyatPb(rez);
    if (!para || pb === "TL") return rezervasyonToplamTl(rez);
    const kur = rezervasyonKurCift(rez);
    const hesap = rezervasyonTutarHesapla(rez);
    let toplam = 0;
    let n = 0;
    (hesap.gecelik || []).forEach((g) => {
      n++;
      const gecePb = para.paraBirimiNorm(g.pb);
      if (gecePb === pb) toplam += Number(g.ucret) || 0;
      else toplam += para.tlDenPb(para.tlKarsiligi(g.ucret, g.pb, kur), pb, kur);
    });
    if (!n) return para.tlDenPb(rezervasyonToplamTl(rez), pb, kur);
    return kurus(toplam);
  }

  /** Konaklama para biriminde tahsilat. haricId düzenlenen kaydı dışarıda bırakır. */
  function rezervasyonOdenenFiyatPb(rez, haricId) {
    const pb = rezervasyonFiyatPb(rez);
    const og = odenenGunleriTemizle(rez) || rez?.odenenGunleri;
    if (!og) return 0;
    const toplam = Object.keys(og).reduce((s, t) => {
      return s + odenenGunDegerListe(og[t], t).reduce((s2, kayit) => {
        if (haricId && kayit.id === haricId) return s2;
        if (pb === "TL") return s2 + odenenKayitTl(kayit, rez);
        return s2 + odenenKayitFiyatPb(kayit, rez, pb);
      }, 0);
    }, 0);
    return kurus(toplam);
  }

  function tutariGosterimeCevir(miktar, kaynakPb, hedefPb, rez) {
    const para = window.APARTIM.para;
    if (!para || kaynakPb === hedefPb) return miktar;
    const kur = rezervasyonKurCift(rez);
    if (kaynakPb === "TL") return para.tlDenPb(miktar, hedefPb, kur);
    if (hedefPb === "TL") return para.tlKarsiligi(miktar, kaynakPb, kur);
    return para.tlDenPb(para.tlKarsiligi(miktar, kaynakPb, kur), hedefPb, kur);
  }

  /** Gösterim PB'sinde ödenen toplam. Dolar borcu dolar yüz değeriyle kapanır. */
  function rezervasyonOdenenToplam(rez) {
    const fiyatPb = rezervasyonFiyatPb(rez);
    const gosterim = rezervasyonGosterimPb(rez);
    return tutariGosterimeCevir(rezervasyonOdenenFiyatPb(rez), fiyatPb, gosterim, rez);
  }

  function rezervasyonKalanTl(rez) {
    return rezervasyonToplamTl(rez) - rezervasyonOdenenToplamTl(rez);
  }

  /** Gösterim PB'sinde toplam tutar */
  function rezervasyonToplamGosterim(rez) {
    const fiyatPb = rezervasyonFiyatPb(rez);
    const gosterim = rezervasyonGosterimPb(rez);
    return tutariGosterimeCevir(rezervasyonToplamFiyatPb(rez), fiyatPb, gosterim, rez);
  }

  /**
   * Toplam − ödemeler.
   * Borç, konaklama para birimindedir: dolar fiyat dolar tahsilatla kapanır.
   * Kur farkı yeniden borç yazılmaz.
   */
  function rezervasyonKalanHesapla(rez) {
    const fiyatPb = rezervasyonFiyatPb(rez);
    const gosterim = rezervasyonGosterimPb(rez);
    const kalan = kurus(rezervasyonToplamFiyatPb(rez) - rezervasyonOdenenFiyatPb(rez));
    return tutariGosterimeCevir(kalan, fiyatPb, gosterim, rez);
  }

  /**
   * Tahsilat özeti. taslak, formda yazılıp henüz kaydedilmemiş tutarı ekler.
   * Dolar ve lira satırları aynı bakiyenin tek kurdaki karşılığıdır.
   */
  function rezervasyonBakiye(rez, taslak) {
    const para = window.APARTIM.para;
    const fiyatPb = rezervasyonFiyatPb(rez);
    const kur = rezervasyonKurCift(rez);
    const toplam = rezervasyonToplamFiyatPb(rez);
    let odenen = rezervasyonOdenenFiyatPb(rez, taslak?.haricId);
    const taslakTl = Number(taslak?.tutarTl) || 0;
    const taslakUsd = Number(taslak?.tutarUsd) || 0;
    if (taslakTl > 0 || taslakUsd > 0) {
      odenen = kurus(odenen + odenenKayitFiyatPb({
        tutarTl: taslakTl,
        tutarUsd: taslakUsd,
        kurUsd: taslak?.kurUsd
      }, rez, fiyatPb));
    }
    const kalan = kurus(toplam - odenen);
    const usd = (m) => fiyatPb === "USD" || !para
      ? m
      : para.tlDenPb(m, "USD", kur);
    const tl = (m) => fiyatPb === "TL" || !para
      ? m
      : para.tlKarsiligi(m, fiyatPb, kur);
    return {
      fiyatPb,
      kur,
      toplam,
      odenen,
      kalan,
      toplamUsd: usd(toplam),
      odenenUsd: usd(odenen),
      kalanUsd: usd(kalan),
      toplamTl: tl(toplam),
      odenenTl: tl(odenen),
      kalanTl: tl(kalan)
    };
  }

  function rezervasyonOdenenGosterim(rez, tarih) {
    const og = rez.odenenGunleri;
    const liste = og && Object.prototype.hasOwnProperty.call(og, tarih)
      ? odenenGunDegerListe(og[tarih], tarih)
      : [];
    if (liste.length) {
      let tutarTl = 0;
      let tutarUsd = 0;
      let tutar = 0;
      let kurUsd;
      liste.forEach((kayit) => {
        tutarTl += Number(kayit.tutarTl) || 0;
        tutarUsd += Number(kayit.tutarUsd) || 0;
        tutar += odenenKayitTl(kayit, rez);
        if (Number(kayit.kurUsd) > 0) kurUsd = Number(kayit.kurUsd);
      });
      const son = liste[liste.length - 1];
      return {
        tutar,
        tutarBirim: "TL",
        tutarTl,
        tutarUsd,
        kurUsd,
        tutarPb: odenenKayitPb(
          { tutar, tutarBirim: "TL", tutarTl, tutarUsd, kurUsd, yontem: son.yontem },
          rez
        ),
        manuel: true,
        yontem: son.yontem,
        not: son.not || "",
        adet: liste.length,
        kayitlar: liste
      };
    }
    return {
      tutar: 0,
      tutarTl: 0,
      tutarUsd: 0,
      tutarPb: 0,
      manuel: false,
      yontem: ODEME_YONTEM_VARSAYILAN,
      not: "",
      adet: 0,
      kayitlar: []
    };
  }

  /**
   * Tahsilat ekle / güncelle / sil.
   * ekstra.odemeId varsa o kayıt; yoksa yeni ekler. deger null → sil.
   */
  function rezervasyonOdenenHucreKaydet(rezId, tarih, deger, ekstra) {
    const mevcut = durum.rezervasyonlar[rezId];
    if (!mevcut) throw new Error("Rezervasyon bulunamadı");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tarih || "")) {
      throw new Error("Geçersiz tahsilat tarihi");
    }
    const odenenGunleri = Object.assign({}, mevcut.odenenGunleri || {});
    const odemeId = ekstra && ekstra.odemeId ? String(ekstra.odemeId) : "";

    const onceki = odemeId ? rezervasyonOdenenKayitGetir(mevcut, odemeId) : null;

    /* Aynı id başka günde varsa önce oradan çıkar (tarih taşıma / silme) */
    if (odemeId) {
      Object.keys(odenenGunleri).forEach((t) => {
        const L = odenenGunDegerListe(odenenGunleri[t], t).filter((k) => k.id !== odemeId);
        if (L.length) odenenGunleri[t] = L;
        else delete odenenGunleri[t];
      });
    }

    let liste = odenenGunDegerListe(odenenGunleri[tarih], tarih);

    if (deger == null || deger === "") {
      if (!odemeId) liste = [];
      /* odemeId varsa yukarıda tüm günlerden silindi */
    } else {
      const kayit = odenenGunKaydiNorm(deger);
      if (kayit && odenenKayitDoluMu(kayit)) {
        /* Düzeltmede kaydı ilk giren kişi korunur */
        liste.push(onceki
          ? girenKopyala(onceki, Object.assign(kayit, { id: odemeId }))
          : odemeKaydiYap(deger));
      }
    }

    if (liste.length) odenenGunleri[tarih] = liste;
    else delete odenenGunleri[tarih];

    const partial = {
      odenenGunleri: Object.keys(odenenGunleri).length ? odenenGunleri : null
    };
    if (ekstra && Object.prototype.hasOwnProperty.call(ekstra, "tahsilatTamamlandi")) {
      partial.tahsilatTamamlandi = !!ekstra.tahsilatTamamlandi;
    }
    return rezervasyonGuncelle(rezId, partial);
  }

  /** Dönem içindeki tahsilatları ödeme yöntemi × para birimi olarak toplar */
  function rezervasyonOdemeDonemToplam(rez, donemBas, donemBit) {
    const og = odenenGunleriTemizle(rez) || rez.odenenGunleri;
    if (!og) return null;
    const pb = window.APARTIM.para?.rezParaBirimi(rez) || "TL";
    const yontemToplam = {};
    Object.keys(og).forEach((t) => {
      if (t < donemBas || t >= donemBit) return;
      odenenGunDegerListe(og[t], t).forEach((kayit) => {
        if (!kayit || !odenenKayitDoluMu(kayit)) return;
        const y = kayit.yontem;
        if (!yontemToplam[y]) yontemToplam[y] = { TL: 0, USD: 0, EUR: 0 };
        if ((kayit.tutarTl || 0) > 0 || (kayit.tutarUsd || 0) > 0) {
          if ((kayit.tutarTl || 0) > 0) yontemToplam[y].TL += kayit.tutarTl;
          if ((kayit.tutarUsd || 0) > 0) yontemToplam[y].USD += kayit.tutarUsd;
        } else {
          yontemToplam[y][kayit.tutarBirim === "TL" ? "TL" : pb] += kayit.tutar;
        }
      });
    });
    return Object.keys(yontemToplam).length ? yontemToplam : null;
  }

  function rezervasyonOzeti(rez) {
    const { gece, toplam, gecelik, gosterimPb } = rezervasyonTutarHesapla(rez);
    const gunluk = Number(rez.gunlukUcret) || 0;
    const defPb = window.APARTIM.para?.rezParaBirimi(rez) || "TL";
    const tfNorm = tarihFiyatlariNorm(rez.tarihFiyatlari, defPb);
    const tarihliFiyat = tfNorm &&
      !tarihFiyatlariTekMi(rez.giris, rez.cikis, tfNorm, gunluk, defPb);
    const kademeler = ucretKademeleriNormalize(
      rez.ucretKademeleri,
      rez.gunlukUcret
    );
    const tekKademe = kademeler.length <= 1 &&
      kademeler[0] && kademeler[0].basGece === 1 && kademeler[0].bitGece == null;
    /* Tarihsiz kalan geceler de kendi para birimiyle yazılır; kayıt birimi değişince kaymaz */
    const tumFiyatlar = tarihliFiyat ? Object.assign({}, tfNorm) : null;
    if (tumFiyatlar) {
      gecelik.forEach((g) => { tumFiyatlar[g.tarih] = { tutar: g.ucret, pb: g.pb }; });
    }
    /* Tek birimli konaklama kendi birimini korur (eski EUR kayıtlar TL sayılmasın) */
    const gecePbleri = new Set(gecelik.map((g) => g.pb));
    const kayitPb = gecePbleri.size === 1 ? gecelik[0].pb : (gece ? gosterimPb : defPb);
    let ucret = gunluk || kademeler[0]?.ucret || 0;
    if (tfNorm && !tarihliFiyat && gecelik.length) ucret = gecelik[0].ucret;
    else if (kayitPb !== defPb) ucret = gecelik.find((g) => g.pb === kayitPb)?.ucret || ucret;
    return {
      toplamGece: gece,
      toplamTutar: toplam,
      kayitPb,
      tarihFiyatlari: tumFiyatlar ? tarihFiyatlariToObject(tumFiyatlar, defPb) : null,
      kademeler: !tarihliFiyat && !tekKademe ? kademeler : null,
      gunlukUcret: ucret
    };
  }

  function rezervasyonKayitHazirla(rez) {
    const ozet = rezervasyonOzeti(rez);
    const kayit = Object.assign({}, rez, {
      toplamGece: ozet.toplamGece,
      toplamTutar: ozet.toplamTutar,
      gunlukUcret: ozet.gunlukUcret,
      paraBirimi: ozet.kayitPb
    });
    if (ozet.tarihFiyatlari) {
      kayit.tarihFiyatlari = ozet.tarihFiyatlari;
      delete kayit.ucretKademeleri;
    } else {
      delete kayit.tarihFiyatlari;
      if (ozet.kademeler) kayit.ucretKademeleri = ozet.kademeler;
      else delete kayit.ucretKademeleri;
    }
    const og = odenenGunleriTemizle(kayit);
    if (og) kayit.odenenGunleri = og;
    else delete kayit.odenenGunleri;
    if (kayit.tahsilatTamamlandi) kayit.tahsilatTamamlandi = true;
    else delete kayit.tahsilatTamamlandi;
    if (!(Number(kayit.kurUsd) > 0)) delete kayit.kurUsd;
    if (!(Number(kayit.kurEur) > 0)) delete kayit.kurEur;
    delete kayit.kalanGunleri;
    return kayit;
  }

  // ---------- Çakışma kontrolü ----------
  // Yarı açık aralık [giris, cikis) — çıkış günü dolu sayılmaz
  function tarihCakisiyorMu(rezA, rezB) {
    if (rezA.daireId !== rezB.daireId) return false;
    const a1 = rezA.giris, a2 = rezA.cikis;
    const b1 = rezB.giris, b2 = rezB.cikis;
    return a1 < b2 && b1 < a2;
  }

  function dairedeCakisanRez(daireId, giris, cikis, hariRezId) {
    const rezList = Object.values(durum.rezervasyonlar);
    const test = { daireId, giris, cikis };
    return rezList.find((r) =>
      r && r.id !== hariRezId && tarihCakisiyorMu(r, test)
    );
  }

  // ---------- Daire varsayılan seed ----------
  function slugId(ad) {
    const temel = String(ad || "")
      .toLowerCase()
      .replace(/ğ/g, "g").replace(/ü/g, "u").replace(/ş/g, "s")
      .replace(/ı/g, "i").replace(/ö/g, "o").replace(/ç/g, "c")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    return temel || "kaynak";
  }

  /** Eksik varsayılanları belleğe koyar; kalıcı yazma yalnızca katalog geldikten sonra. */
  function musteriKaynaklariSeedEt() {
    let degisti = false;
    VARSAYILAN_MUSTERI_KAYNAKLARI.forEach((t) => {
      if (!durum.musteriKaynaklari[t.id]) {
        durum.musteriKaynaklari[t.id] = Object.assign({}, t);
        degisti = true;
      } else {
        const k = durum.musteriKaynaklari[t.id];
        if (k.ad == null) { k.ad = t.ad; degisti = true; }
        if (k.sira == null) { k.sira = t.sira; degisti = true; }
        if (k.sistem == null) { k.sistem = true; degisti = true; }
        if (!k.simge) { k.simge = t.simge || "🏷️"; degisti = true; }
      }
    });
    Object.values(durum.musteriKaynaklari).forEach((k) => {
      if (!k.simge) {
        k.simge = "🏷️";
        degisti = true;
      }
    });
    const yazilabilir = (!window.APARTIM.firebaseAktif || fbKaynaklarGeldi) &&
      yetkiYazabilirMi("kaynaklar");
    if (degisti && yazilabilir) {
      Object.values(durum.musteriKaynaklari).forEach((k) =>
        kaydet("musteri-kaynaklari/" + k.id, k)
      );
    }
  }

  function odemeYontemleriSeedEt() {
    if (!yetkiYazabilirMi("odemeKalemleri")) return;
    let degisti = false;
    VARSAYILAN_ODEME_YONTEMLERI.forEach((t) => {
      if (!durum.odemeYontemleri[t.id]) {
        durum.odemeYontemleri[t.id] = Object.assign({}, t);
        degisti = true;
      } else {
        const k = durum.odemeYontemleri[t.id];
        if (!k.id) { k.id = t.id; degisti = true; }
        if (k.ad == null || !String(k.ad).trim()) { k.ad = t.ad; degisti = true; }
        if (k.sira == null) { k.sira = t.sira; degisti = true; }
        if (k.sistem == null) { k.sistem = true; degisti = true; }
      }
    });
    if (degisti) {
      Object.values(durum.odemeYontemleri).forEach((k) => {
        if (k && k.id) kaydet("odeme-yontemleri/" + k.id, k);
      });
    }
  }

  function daireAlanTamamla(d, tanim) {
    const patch = {};
    if (!d.id) patch.id = tanim.id;
    if (d.kat == null) patch.kat = tanim.kat;
    if (d.konum == null) patch.konum = tanim.konum;
    if (d.sira == null) patch.sira = tanim.sira;
    if (d.gunlukUcret == null) patch.gunlukUcret = tanim.gunlukUcret;
    if (d.temizlik == null) patch.temizlik = "temiz";
    if (!Object.keys(patch).length) return false;
    Object.assign(d, patch);
    guncelle("daireler/" + d.id, patch);
    return true;
  }

  let daireSeedKilit = false;

  function dairelerSeedEt() {
    if (daireSeedKilit) return;
    daireSeedKilit = true;
    try {
      dairelerSeedUygula();
    } finally {
      daireSeedKilit = false;
    }
  }

  function dairelerSeedUygula() {
    if (!yetkiYazabilirMi("odaDuzenle")) return;
    const mevcut = Object.values(durum.daireler).filter((d) => d && d.id);
    /* İlk kurulum: hiç oda yoksa varsayılan beşi ekle.
       Sonraki açılışlarda silinen oda-1…oda-5 geri yazılmaz. */
    if (!mevcut.length) {
      SABIT_DAIRELER.forEach((tanim) => {
        durum.daireler[tanim.id] = {
          id: tanim.id,
          ad: tanim.ad,
          kat: tanim.kat,
          konum: tanim.konum,
          sira: tanim.sira,
          gunlukUcret: tanim.gunlukUcret,
          temizlik: "temiz",
          temizlikGuncelleme: Date.now()
        };
      });
      Object.values(durum.daireler).forEach((d) => {
        if (d && d.id) kaydet("daireler/" + d.id, d);
      });
      return;
    }

    SABIT_DAIRELER.forEach((tanim) => {
      const d = durum.daireler[tanim.id];
      if (!d) return;
      daireAlanTamamla(d, tanim);
    });
    daireSiralariniDuzelt();
  }

  /** Aynı veya boş sıra numarası tablo sırasını bozar; görünen sırayı 1..n yap. */
  function daireSiralariniDuzelt() {
    dairelerListele().forEach((d, i) => {
      const sira = i + 1;
      if (Number(d.sira) === sira) return;
      d.sira = sira;
      guncelle("daireler/" + d.id, { sira });
    });
  }

  // ---------- Firebase / yerel kaynak ----------
  let kullaniciUid = null;
  let fbRef = null; // otel veya (eski) kullanıcı kökü
  let profilRef = null;
  let profilDinlenen = null;
  let uyeRef = null;
  let otelIdAktif = null;
  let hazirNesil = 0;
  const OTEL_VERI_YOLLARI = [
    "daireler", "rezervasyonlar", "kasa-harcama", "temizlik-kayit",
    "musteri-kaynaklari", "odeme-yontemleri", "doviz-kurlari", "robust"
  ];
  const FB_COCUK_YOLLAR = [
    "daireler", "rezervasyonlar", "kasa-harcama",
    "temizlik-kayit", "musteri-kaynaklari", "odeme-yontemleri", "doviz-kurlari", "profil"
  ];
  let fbIdleIds = [];
  let fbTimeoutIds = [];

  function fbZamanlayiciIptal() {
    if (typeof cancelIdleCallback === "function") {
      fbIdleIds.forEach((id) => { try { cancelIdleCallback(id); } catch (e) {} });
    }
    fbIdleIds = [];
    fbTimeoutIds.forEach((id) => clearTimeout(id));
    fbTimeoutIds = [];
  }

  function fbGecikmeli(fn, timeoutMs, delayMs) {
    if (typeof requestIdleCallback === "function") {
      fbIdleIds.push(requestIdleCallback(fn, { timeout: timeoutMs }));
    } else {
      fbTimeoutIds.push(setTimeout(fn, delayMs));
    }
  }

  function veriDinleyicileriniKopar() {
    fbZamanlayiciIptal();
    if (!fbRef) return;
    FB_COCUK_YOLLAR.forEach((yol) => {
      try { fbRef.child(yol).off(); } catch (e) {}
    });
  }

  function uyeDinlemeyiKaldir() {
    if (!uyeRef) return;
    try { uyeRef.off(); } catch (e) {}
    uyeRef = null;
  }

  function firebaseDinlemeyiKaldir() {
    veriDinleyicileriniKopar();
    profilAvatarDinlemeyiKaldir();
    uyeDinlemeyiKaldir();
    fbRef = null;
    profilRef = null;
    otelIdAktif = null;
  }

  function oturumuKapat() {
    hazirNesil += 1;
    firebaseDinlemeyiKaldir();
    kullaniciUid = null;
    durum.yuklendi = false;
    fbIlkSenkronBitti = false;
    fbIlkDaireler = false;
    fbIlkRez = false;
    clearTimeout(fbIlkSenkronTimer);
    durum.daireler = {};
    durum.rezervasyonlar = {};
    durum.temizlikKayit = {};
    durum.musteriKaynaklari = {};
    durum.odemeYontemleri = {};
    durum.kasaHarcama = {};
    durum.dovizKurlari = dovizKurlariNorm(null);
    dovizKurlariSenkron();
    fbKaynaklarGeldi = false;
    window.APARTIM.yetki?.sifirla?.();
    document.dispatchEvent(new CustomEvent("apartim:oturum-kapandi"));
  }
  let yerelAktif = !window.APARTIM.firebaseAktif;
  let profilAvatarListener = null;

  function profilKok() {
    return profilRef || fbRef;
  }

  function profilAvatarDinlemeyiKaldir() {
    if (profilAvatarListener && profilDinlenen) {
      profilDinlenen.child("profil").off("value", profilAvatarListener);
    }
    profilAvatarListener = null;
    profilDinlenen = null;
  }

  function profilAvatarUygula(kullanici) {
    if (!window.APARTIM.kullanici || !kullanici) return;
    const patch = {};
    if (Object.prototype.hasOwnProperty.call(kullanici, "avatarId")) {
      patch.avatarId = kullanici.avatarId || null;
    }
    window.APARTIM.kullanici = Object.assign({}, window.APARTIM.kullanici, patch);
    if (window.APARTIM.avatar) {
      window.APARTIM.kullanici = window.APARTIM.avatar.kullaniciyaEkle(window.APARTIM.kullanici);
      window.APARTIM.avatar.guncelle(
        document.getElementById("ayar-avatar"),
        window.APARTIM.kullanici
      );
    }
  }

  function profilAvatarFirebaseUygula(p) {
    const uid = kullaniciUid || window.APARTIM.kullanici?.uid;
    if (!uid) return;
    const avatarId = p && p.avatarId ? p.avatarId : null;
    if (avatarId) {
      profilAvatarUygula({ avatarId });
      window.APARTIM.avatar?.depoYaz?.(uid, avatarId);
      return;
    }
    const yerel = window.APARTIM.avatar?.depoOku?.(uid);
    const kok = profilKok();
    if (yerel && kok) {
      kok.child("profil").update({ avatarId: yerel }).catch(() => {});
      return;
    }
    if (yerel && window.APARTIM.avatar?.depoSil) {
      window.APARTIM.avatar.depoSil(uid);
    }
    profilAvatarUygula({ avatarId: null });
  }

  function profilAvatarFirebaseBagla() {
    const kok = profilKok();
    if (!window.APARTIM.firebaseAktif || !kok) return;
    profilAvatarDinlemeyiKaldir();
    profilDinlenen = kok;
    profilAvatarListener = (snap) => {
      profilAvatarFirebaseUygula(snap.val() || {});
    };
    kok.child("profil").on("value", profilAvatarListener);
  }

  function profilAvatarKaydet(avatarId) {
    const uid = kullaniciUid || window.APARTIM.kullanici?.uid;
    if (!uid || !avatarId) return Promise.resolve();
    window.APARTIM.kullanici = Object.assign({}, window.APARTIM.kullanici || {}, { avatarId });
    profilAvatarUygula(window.APARTIM.kullanici);
    if (window.APARTIM.avatar?.depoYaz) {
      window.APARTIM.avatar.depoYaz(uid, avatarId);
    } else {
      try { localStorage.setItem("apartim-avatar-" + uid, avatarId); } catch (e) {}
    }
    const kok = profilKok();
    if (window.APARTIM.firebaseAktif && kok) {
      return kok.child("profil").update({ avatarId }).catch(() => {});
    }
    return Promise.resolve();
  }

  function profilAvatarYukle(kullanici) {
    const uid = kullanici?.uid;
    if (!uid || window.APARTIM.firebaseAktif) return;
    const yerel = window.APARTIM.avatar?.depoOku?.(uid);
    if (yerel) {
      profilAvatarUygula({ avatarId: yerel });
    }
  }

  function izinReddi(err) {
    const kod = String((err && err.code) || "");
    const mesaj = String((err && err.message) || "");
    return kod === "PERMISSION_DENIED" || /PERMISSION_DENIED|permission_denied/i.test(mesaj);
  }

  async function jetonBekle() {
    const user = window.APARTIM.fbAuth && window.APARTIM.fbAuth.currentUser;
    if (!user || typeof user.getIdToken !== "function") return;
    try { await user.getIdToken(); } catch (e) {}
  }

  function bekle(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function uyelikOku(db, uid) {
    const yol = db.ref("apartim/uyelik/" + uid);
    await jetonBekle();
    try {
      return await yol.once("value");
    } catch (err) {
      if (!izinReddi(err)) throw err;
      try { db.goOffline(); db.goOnline(); } catch (e) {}
      await bekle(500);
      await jetonBekle();
      return await yol.once("value");
    }
  }

  function dinleyiciHata(err) {
    if (izinReddi(err)) return;
    window.APARTIM.syncDurum("hata");
  }

  function rezOkunur() {
    const y = window.APARTIM.yetki;
    if (!y || y.model() !== "otel") return true;
    return y.gorebilir("rezervasyonlar") || y.gorebilir("tahsilat") ||
      y.gorebilir("rapor") || y.gorebilir("kasa");
  }

  function kasaOkunur() {
    const y = window.APARTIM.yetki;
    if (!y || y.model() !== "otel") return true;
    return y.gorebilir("kasa");
  }

  function profilKimlikYaz(kullanici) {
    const kok = profilKok();
    if (!kok || !kullanici) return;
    const profilPatch = {
      ad: kullanici.ad || "",
      kullaniciAdi: kullanici.kullaniciAdi || "",
      eposta: kullanici.eposta || "",
      son: firebase.database.ServerValue.TIMESTAMP
    };
    fbGecikmeli(() => {
      profilKok()?.child("profil").update(profilPatch).catch(() => {});
    }, 3000, 300);
  }

  function veriDinleyicileriniBagla() {
    if (!fbRef) return;
    fbRef.child("daireler").on("value", (snap) => {
      if (daireSeedKilit) return;
      durum.daireler = snap.val() || {};
      dairelerSeedEt();
      fbIlkDaireler = true;
      fbYuklemeDurumuGuncelle();
      veriDegistiBildir("daireler");
      window.APARTIM.syncDurum("aktif");
    }, dinleyiciHata);

    if (rezOkunur()) {
      fbRef.child("rezervasyonlar").on("value", (snap) => {
        durum.rezervasyonlar = rezervasyonlariNormalize(snap.val() || {});
        fbIlkRez = true;
        fbYuklemeDurumuGuncelle();
        veriDegistiBildir("rezervasyonlar");
      }, dinleyiciHata);
    } else {
      durum.rezervasyonlar = {};
      fbIlkRez = true;
      fbYuklemeDurumuGuncelle();
    }

    if (kasaOkunur()) {
      fbRef.child("kasa-harcama").on("value", (snap) => {
        durum.kasaHarcama = snap.val() || {};
        veriDegistiBildir("kasa-harcama");
      }, dinleyiciHata);
    } else {
      durum.kasaHarcama = {};
    }

    const ikincilDinleyicileriBagla = () => {
      if (!fbRef) return;
      fbRef.child("temizlik-kayit").on("value", (snap) => {
        durum.temizlikKayit = snap.val() || {};
      }, dinleyiciHata);
      fbRef.child("musteri-kaynaklari").on("value", (snap) => {
        durum.musteriKaynaklari = snap.val() || {};
        fbKaynaklarGeldi = true;
        musteriKaynaklariSeedEt();
        veriDegistiBildir("musteri-kaynaklari");
      }, dinleyiciHata);
      fbRef.child("odeme-yontemleri").on("value", (snap) => {
        durum.odemeYontemleri = snap.val() || {};
        odemeYontemleriSeedEt();
        veriDegistiBildir("odeme-yontemleri");
      }, dinleyiciHata);
      fbRef.child("doviz-kurlari").on("value", (snap) => {
        const v = snap.val();
        if (v) durum.dovizKurlari = dovizKurlariNorm(v);
        dovizKurlariSenkron();
        veriDegistiBildir("doviz-kurlari");
      }, dinleyiciHata);
    };
    fbGecikmeli(ikincilDinleyicileriBagla, 2500, 400);
  }

  function girisKapi() {
    try { return String(sessionStorage.getItem("apartim-giris-kapi") || ""); }
    catch (e) { return ""; }
  }

  async function otelOlusturVeyaTasi(uid, kullanici, eskiHazir) {
    const db = window.APARTIM.fbDb;
    const otelKok = "apartim/oteller/" + uid;
    const uyeSnap = await db.ref(otelKok + "/uyeler/" + uid).once("value");
    if (!uyeSnap.exists()) {
      await db.ref(otelKok + "/uyeler/" + uid).set(window.APARTIM.yetki.sahipKaydi(kullanici));
    }
    let eski = eskiHazir;
    if (!eski) {
      const eskiSnap = await db.ref("apartim/kullanicilar/" + uid).once("value");
      eski = eskiSnap.val() || {};
    }
    const guncelleme = {};
    for (let i = 0; i < OTEL_VERI_YOLLARI.length; i++) {
      const yol = OTEL_VERI_YOLLARI[i];
      if (!eski || eski[yol] == null) continue;
      const parca = await db.ref(otelKok + "/" + yol).once("value");
      if (parca.val() == null) guncelleme[otelKok + "/" + yol] = eski[yol];
    }
    if (Object.keys(guncelleme).length) await db.ref().update(guncelleme);
    await db.ref("apartim/uyelik/" + uid).set(uid);
    return uid;
  }

  function uyeDinle(otelId, uid) {
    uyeDinlemeyiKaldir();
    uyeRef = window.APARTIM.fbDb.ref("apartim/oteller/" + otelId + "/uyeler/" + uid);
    let durduruldu = false;
    uyeRef.on("value", (snap) => {
      const uye = snap.val();
      if (!uye) {
        durduruldu = true;
        veriDinleyicileriniKopar();
        durum.rezervasyonlar = {};
        durum.kasaHarcama = {};
        window.APARTIM.yetki?.uygula?.(null, "otel");
        window.APARTIM.yetki?.kapiGoster?.("red", "Girişiniz durduruldu. Otel sahibi Çalışanlar ekranından açınca yeniden girebilirsiniz.");
        return;
      }
      const once = window.APARTIM.yetki?.ozet?.() || "";
      window.APARTIM.yetki?.uygula?.(uye, "otel");
      const sonra = window.APARTIM.yetki?.ozet?.() || "";
      if (durduruldu || (once && once !== sonra)) {
        if (durduruldu) window.APARTIM.yetki?.kapiGoster?.("gizli");
        durduruldu = false;
        veriDinleyicileriniKopar();
        veriDinleyicileriniBagla();
        document.dispatchEvent(new CustomEvent("apartim:otel-hazir", { detail: { otelId } }));
      }
    }, dinleyiciHata);
  }

  async function otelAc(kullanici, otelId, nesil) {
    const uid = kullanici.uid;
    const uyeSnap = await window.APARTIM.fbDb.ref("apartim/oteller/" + otelId + "/uyeler/" + uid).once("value");
    if (nesil !== hazirNesil) return;
    const uye = uyeSnap.val();
    if (!uye || (uye.rol !== "sahip" && uye.rol !== "personel")) {
      window.APARTIM.yetki?.uygula?.(null, "otel");
      window.APARTIM.yetki?.kapiGoster?.("red", "Girişiniz durduruldu. Otel sahibi Çalışanlar ekranından açınca yeniden girebilirsiniz.");
      return;
    }
    otelIdAktif = otelId;
    window.APARTIM.yetki?.kapiGoster?.("gizli");
    window.APARTIM.yetki?.uygula?.(uye, "otel");
    profilRef = window.APARTIM.fbDb.ref("apartim/kullanicilar/" + uid);
    fbRef = window.APARTIM.fbDb.ref("apartim/oteller/" + otelId);
    profilAvatarFirebaseBagla();
    profilKimlikYaz(kullanici);
    veriDinleyicileriniBagla();
    uyeDinle(otelId, uid);
    document.dispatchEvent(new CustomEvent("apartim:otel-hazir", { detail: { otelId } }));
  }

  function pencereEskiKullanici(kullanici) {
    window.APARTIM.yetki?.kapiGoster?.("gizli");
    window.APARTIM.yetki?.uygula?.(null, "eski");
    profilRef = null;
    otelIdAktif = null;
    fbRef = window.APARTIM.fbDb.ref("apartim/kullanicilar/" + kullanici.uid);
    profilAvatarFirebaseBagla();
    profilKimlikYaz(kullanici);
    veriDinleyicileriniBagla();
  }

  async function otelHazirla(kullanici, nesil) {
    const uid = kullanici.uid;
    const db = window.APARTIM.fbDb;
    let uyelikSnap;
    try {
      uyelikSnap = await uyelikOku(db, uid);
    } catch (err) {
      if (izinReddi(err)) {
        if (nesil === hazirNesil) pencereEskiKullanici(kullanici);
        return;
      }
      throw err;
    }
    let otelId = typeof uyelikSnap.val() === "string" ? uyelikSnap.val() : "";
    if (!otelId) {
      if (girisKapi() === "personel") {
        if (nesil !== hazirNesil) return;
        window.APARTIM.yetki?.uygula?.(null, "otel");
        window.APARTIM.yetki?.kapiGoster?.(
          "red",
          "Bu hesap bir çalışana ait değil. Otel sahibinin size verdiği kullanıcı adı ve şifreyle Çalışan girişinden girin."
        );
        return;
      }
      let eski = null;
      try {
        const eskiSnap = await db.ref("apartim/kullanicilar/" + uid).once("value");
        eski = eskiSnap.val();
      } catch (err) {
        if (!izinReddi(err)) throw err;
      }
      otelId = await otelOlusturVeyaTasi(uid, kullanici, eski);
    }
    if (nesil !== hazirNesil) return;
    await otelAc(kullanici, otelId, nesil);
  }

  function kullaniciHazir(kullanici) {
    const nesil = ++hazirNesil;
    firebaseDinlemeyiKaldir();
    kullaniciUid = kullanici.uid;
    fbIlkSenkronBitti = false;
    fbIlkDaireler = false;
    fbIlkRez = false;
    fbKaynaklarGeldi = false;
    durum.yuklendi = false;
    clearTimeout(fbIlkSenkronTimer);
    profilAvatarYukle(kullanici);
    if (window.APARTIM.firebaseAktif) {
      window.APARTIM.yetki?.beklet?.();
      otelHazirla(kullanici, nesil).catch((err) => {
        console.warn("otelHazirla", err);
        if (nesil !== hazirNesil) return;
        if (!fbRef) pencereEskiKullanici(kullanici);
        if (izinReddi(err)) {
          window.APARTIM.toast?.("Çalışan ayrımı sunucuda henüz açık değil.", "uyari");
          return;
        }
        window.APARTIM.toast?.("Otel verisi açılamadı", "hata");
      });
    } else {
      window.APARTIM.yetki?.uygula?.(null, "yerel");
      window.APARTIM.yetki?.kapiGoster?.("gizli");
      const v = window.APARTIM.yerelOku();
      durum.daireler = v.daireler || {};
      durum.rezervasyonlar = rezervasyonlariNormalize(v.rezervasyonlar || {});
      durum.temizlikKayit = v.temizlikKayit || {};
      durum.musteriKaynaklari = v.musteriKaynaklari || {};
      durum.odemeYontemleri = v.odemeYontemleri || {};
      durum.kasaHarcama = v.kasaHarcama || {};
      if (v.dovizKurlari) durum.dovizKurlari = dovizKurlariNorm(v.dovizKurlari);
      dovizKurlariSenkron();
      musteriKaynaklariSeedEt();
      odemeYontemleriSeedEt();
      dairelerSeedEt();
      durum.yuklendi = true;
      bildir("veri-degisti", { sebep: "yerel-yuklendi" });
      window.APARTIM.syncDurum("beklemede");
    }
  }

  function yereliKaydet() {
    if (!yerelAktif) return;
    window.APARTIM.yerelYaz({
      daireler: durum.daireler,
      rezervasyonlar: durum.rezervasyonlar,
      temizlikKayit: durum.temizlikKayit,
      musteriKaynaklari: durum.musteriKaynaklari,
      odemeYontemleri: durum.odemeYontemleri,
      kasaHarcama: durum.kasaHarcama,
      dovizKurlari: durum.dovizKurlari
    });
  }

  function yetkiYazabilirMi(anahtar) {
    const y = window.APARTIM.yetki;
    if (!y || typeof y.yazabilir !== "function") return true;
    return !!y.yazabilir(anahtar);
  }

  function yetkiIstegiReddet(anahtarlar) {
    const liste = Array.isArray(anahtarlar) ? anahtarlar : [anahtarlar];
    if (liste.some((k) => yetkiYazabilirMi(k))) return null;
    const err = new Error("Bu işlem için yetkiniz yok");
    window.APARTIM.toast?.(err.message, "hata");
    return err;
  }

  function yetkiYazmaKontrol(anahtarlar) {
    const err = yetkiIstegiReddet(anahtarlar);
    if (err) throw err;
  }

  const TAHSILAT_ALANLARI = { odenenGunleri: 1, tahsilatTamamlandi: 1 };

  function yalnizcaTahsilat(partial) {
    const anahtarlar = Object.keys(partial || {});
    return anahtarlar.length > 0 && anahtarlar.every((k) => TAHSILAT_ALANLARI[k]);
  }

  // path örnek: "daireler/ust", "rezervasyonlar/abc"
  function nesneTemizle(obj) {
    if (obj == null || typeof obj !== "object") return obj;
    if (Array.isArray(obj)) return obj.map(nesneTemizle);
    const out = {};
    Object.keys(obj).forEach((k) => {
      if (obj[k] !== undefined) out[k] = nesneTemizle(obj[k]);
    });
    return out;
  }

  function kaydet(yol, deger) {
    if (window.APARTIM.firebaseAktif) {
      if (!fbRef) {
        return Promise.reject(new Error("Bulut bağlantısı henüz hazır değil. Birkaç saniye bekleyin."));
      }
      const temiz = deger == null ? null : nesneTemizle(deger);
      return fbRef.child(yol).set(temiz).catch((err) => {
        console.warn("Firebase yazma hatası:", yol, err);
        window.APARTIM.toast("Sunucuya kaydedilemedi", "hata");
        throw err;
      });
    }
    // yerel mod
    if (yol === "doviz-kurlari") {
      if (deger != null) durum.dovizKurlari = dovizKurlariNorm(deger);
      yereliKaydet();
      bildir("veri-degisti", { sebep: "doviz-kurlari" });
      return Promise.resolve();
    }
    const [tip, id] = yol.split("/");
    const kok = tipKovasi(tip);
    if (!kok) return Promise.resolve();
    if (deger == null) delete kok[id];
    else kok[id] = deger;
    yereliKaydet();
    bildir("veri-degisti", { sebep: tip });
    return Promise.resolve();
  }
  function guncelle(yol, partialDeger) {
    if (window.APARTIM.firebaseAktif) {
      if (!fbRef) {
        return Promise.reject(new Error("Bulut bağlantısı henüz hazır değil."));
      }
      return fbRef.child(yol).update(partialDeger).catch((err) => {
        console.warn("Firebase update hatası:", yol, err);
        window.APARTIM.toast("Güncelleme başarısız", "hata");
        throw err;
      });
    }
    const [tip, id] = yol.split("/");
    const kok = tipKovasi(tip);
    if (!kok) return Promise.resolve();
    kok[id] = Object.assign({}, kok[id] || {}, partialDeger);
    yereliKaydet();
    bildir("veri-degisti", { sebep: tip });
    return Promise.resolve();
  }
  function sil(yol) { return kaydet(yol, null); }

  /* Birbirine bağlı alanlar: biri değişince hepsi birlikte yazılır */
  const REZ_FIYAT_GRUBU = [
    "giris", "cikis", "gunlukUcret", "paraBirimi", "tarihFiyatlari", "ucretKademeleri",
    "kurUsd", "kurEur", "toplamGece", "toplamTutar"
  ];

  /** Anahtar sırasından bağımsız karşılaştırma metni */
  function kararliMetin(v) {
    if (v == null) return "null";
    if (typeof v !== "object") return JSON.stringify(v);
    if (Array.isArray(v)) return "[" + v.map(kararliMetin).join(",") + "]";
    return "{" + Object.keys(v).filter((k) => v[k] != null).sort()
      .map((k) => JSON.stringify(k) + ":" + kararliMetin(v[k])).join(",") + "}";
  }

  /** Yalnızca değişen alanlar; tahsilatlar gün gün. Başka cihazın aynı anda yazdığı alan ezilmez. */
  function rezervasyonFark(once, sonra) {
    const yama = {};
    const anahtarlar = new Set(Object.keys(once).concat(Object.keys(sonra)));
    anahtarlar.delete("odenenGunleri");
    anahtarlar.forEach((k) => {
      if (kararliMetin(once[k]) !== kararliMetin(sonra[k])) yama[k] = sonra[k] ?? null;
    });
    if (REZ_FIYAT_GRUBU.some((k) => k in yama)) {
      REZ_FIYAT_GRUBU.forEach((k) => { yama[k] = sonra[k] ?? null; });
    }
    const eski = odenenGunleriTemizle(once) || {};
    const yeni = odenenGunleriTemizle(sonra) || {};
    new Set(Object.keys(eski).concat(Object.keys(yeni))).forEach((t) => {
      if (kararliMetin(eski[t]) !== kararliMetin(yeni[t])) yama["odenenGunleri/" + t] = yeni[t] || null;
    });
    return yama;
  }

  function rezervasyonYaz(id, once, sonra) {
    const yol = "rezervasyonlar/" + id;
    if (!window.APARTIM.firebaseAktif || !fbRef) return kaydet(yol, sonra);
    const yama = rezervasyonFark(once, sonra);
    if (!Object.keys(yama).length) return Promise.resolve();
    return fbRef.child(yol).update(nesneTemizle(yama)).catch((err) => {
      console.warn("Firebase yazma hatası:", yol, err);
      window.APARTIM.toast("Sunucuya kaydedilemedi", "hata");
      throw err;
    });
  }

  function tipKovasi(tip) {
    if (tip === "daireler") return durum.daireler;
    if (tip === "rezervasyonlar") return durum.rezervasyonlar;
    if (tip === "temizlik-kayit") return durum.temizlikKayit;
    if (tip === "musteri-kaynaklari") return durum.musteriKaynaklari;
    if (tip === "odeme-yontemleri") return durum.odemeYontemleri;
    if (tip === "kasa-harcama") return durum.kasaHarcama;
    return null;
  }

  function kasaHarcamaNorm(deger) {
    if (!deger || typeof deger !== "object") return null;
    const tarih = tarihNormal(deger.tarih);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tarih)) return null;
    const tutar = Number(deger.tutar);
    if (!Number.isFinite(tutar) || tutar <= 0) return null;
    const pb = window.APARTIM.para?.paraBirimiSecimNorm?.(deger.pb) ||
      (String(deger.pb || "TL").toUpperCase() === "USD" ? "USD" : "TL");
    const not = String(deger.not || "").trim().slice(0, 200);
    const tipHam = String(deger.tip || deger.yon || "gider").toLowerCase();
    const tip = tipHam === "gelir" ? "gelir" : "gider";
    const yontem = odemeYontemNorm(deger.yontem);
    const id = deger.id != null && String(deger.id).trim()
      ? String(deger.id).trim()
      : yeniId();
    return {
      id,
      tarih,
      not,
      tutar,
      pb,
      tip,
      yontem,
      olusturulma: Number(deger.olusturulma) || Date.now()
    };
  }

  function kasaHarcamaListele() {
    return Object.values(durum.kasaHarcama || {})
      .map(kasaHarcamaNorm)
      .filter(Boolean)
      .sort((a, b) => {
        if (a.tarih !== b.tarih) return b.tarih.localeCompare(a.tarih);
        return (b.olusturulma || 0) - (a.olusturulma || 0);
      });
  }

  function kasaHarcamaEkle(veri) {
    yetkiYazmaKontrol("kasaYaz");
    const id = veri?.id || yeniId();
    const eski = durum.kasaHarcama[id];
    const kayit = kasaHarcamaNorm(Object.assign({}, veri, {
      id,
      olusturulma: eski?.olusturulma || Date.now()
    }));
    if (!kayit) return Promise.reject(new Error("Geçersiz kasa kaydı"));
    durum.kasaHarcama[kayit.id] = kayit;
    return kaydet("kasa-harcama/" + kayit.id, kayit).then(() => kayit);
  }

  function kasaHarcamaGuncelle(id, veri) {
    if (!id || !durum.kasaHarcama[id]) {
      return Promise.reject(new Error("Harcama bulunamadı"));
    }
    return kasaHarcamaEkle(Object.assign({}, durum.kasaHarcama[id], veri, { id }));
  }

  function kasaHarcamaSil(id) {
    yetkiYazmaKontrol("kasaYaz");
    if (!id || !durum.kasaHarcama[id]) return Promise.resolve();
    delete durum.kasaHarcama[id];
    return sil("kasa-harcama/" + id);
  }

  /** Kasa listesinden gelir (tahsilat) satırını güncelle */
  function kasaGelirGuncelle(rezId, odemeId, eskiPb, form) {
    yetkiYazmaKontrol(["tahsilatYaz", "rezervasyonYaz"]);
    const rez = durum.rezervasyonlar[rezId];
    if (!rez) return Promise.reject(new Error("Rezervasyon bulunamadı"));
    if (!odemeId) return Promise.reject(new Error("Ödeme kaydı yok"));
    const mevcut = rezervasyonOdenenKayitGetir(rez, odemeId);
    if (!mevcut) return Promise.reject(new Error("Ödeme bulunamadı"));
    const tarih = tarihNormal(form.tarih);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tarih)) {
      return Promise.reject(new Error("Geçersiz tarih"));
    }
    const tutar = Number(form.tutar);
    if (!Number.isFinite(tutar) || tutar <= 0) {
      return Promise.reject(new Error("Geçerli bir miktar girin"));
    }
    const pbYeni = window.APARTIM.para?.paraBirimiSecimNorm?.(form.pb) ||
      (String(form.pb || "TL").toUpperCase() === "USD" ? "USD" : "TL");
    const pbEski = window.APARTIM.para?.paraBirimiSecimNorm?.(eskiPb) ||
      (String(eskiPb || "TL").toUpperCase() === "USD" ? "USD" : "TL");
    const not = String(form.not || "").trim().slice(0, 200);

    let tl = 0;
    let usd = 0;
    const hasSplit =
      (Number(mevcut.tutarTl) || 0) > 0 || (Number(mevcut.tutarUsd) || 0) > 0;
    if (hasSplit) {
      tl = Number(mevcut.tutarTl) || 0;
      usd = Number(mevcut.tutarUsd) || 0;
      if (pbEski === pbYeni) {
        if (pbYeni === "USD") usd = tutar;
        else tl = tutar;
      } else {
        /* Diğer para birimini koru; taşınan tutarı yeni birime ekle */
        if (pbEski === "USD") usd = 0;
        else tl = 0;
        if (pbYeni === "USD") usd += tutar;
        else tl += tutar;
      }
    } else if (pbEski === "USD") {
      if (pbYeni === "USD") usd = tutar;
      else tl = tutar;
    } else {
      if (pbYeni === "TL") tl = tutar;
      else usd = tutar;
    }

    /* Kasa ekranından düzenlenen tahsilat kendi kalemini korur (Booking, Pos, Havale…). */
    const yontem = form.yontem
      ? odemeYontemNorm(form.yontem)
      : odemeYontemNorm(mevcut.yontem);
    const deger = { yontem, not, id: odemeId };
    if (tl > 0) deger.tutarTl = tl;
    if (usd > 0) deger.tutarUsd = usd;
    if (Number(mevcut.kurUsd) > 0) deger.kurUsd = Number(mevcut.kurUsd);
    if (!tl && !usd) return Promise.reject(new Error("Geçerli bir miktar girin"));

    return rezervasyonOdenenHucreKaydet(rezId, tarih, deger, { odemeId });
  }

  /**
   * Tüm tahsilat kalemleri (Nakit, Pos, Booking, Havale, Diğer) + manuel gelir/gider.
   * pbFiltre: null/"tumu" | "TL" | "USD"
   * Her satırda yontem: kasa | pos | booking | havale | diger
   * Manuel kayıtlar seçilen kalemdedir (varsayılan kasa).
   */
  function kasaHareketListele(pbFiltre) {
    const para = window.APARTIM.para;
    const filtre = !pbFiltre || pbFiltre === "tumu"
      ? null
      : (para?.paraBirimiSecimNorm?.(pbFiltre) || String(pbFiltre).toUpperCase());
    const hareketler = [];

    Object.values(durum.rezervasyonlar || {}).forEach((rez) => {
      if (!rez) return;
      const misafir = String(rez.misafirAdi || rez.misafir || "").trim() || "—";
      const daire = daireGetir(rez.daireId);
      const odaHam = String(daire?.ad || "").trim();
      /* Minimal etiket: "1. Oda" → "1", aksi halde kısa ad */
      let oda = odaHam;
      const odaSayi = /^(\d+)\s*\.?\s*(oda)?$/i.exec(odaHam);
      if (odaSayi) oda = odaSayi[1];
      else if (odaHam.length > 8) oda = odaHam.slice(0, 8);
      const rezPb = para?.rezParaBirimi?.(rez) || "TL";
      rezervasyonOdenenListe(rez).forEach((kayit) => {
        const yontem = odemeYontemNorm(kayit.yontem);
        const not = String(kayit.not || "").trim();
        const ortak = {
          tip: "gelir",
          yontem,
          tarih: kayit.tarih,
          oda,
          daireId: rez.daireId || "",
          musteri: misafir,
          not,
          rezId: rez.id,
          odemeId: kayit.id || ""
        };
        const hasSplit =
          (Number(kayit.tutarTl) || 0) > 0 || (Number(kayit.tutarUsd) || 0) > 0;
        if (hasSplit) {
          if ((Number(kayit.tutarTl) || 0) > 0) {
            hareketler.push(Object.assign({}, ortak, {
              id: "g-" + (kayit.id || kayit.tarih) + "-tl",
              tutar: Number(kayit.tutarTl),
              pb: "TL"
            }));
          }
          if ((Number(kayit.tutarUsd) || 0) > 0) {
            hareketler.push(Object.assign({}, ortak, {
              id: "g-" + (kayit.id || kayit.tarih) + "-usd",
              tutar: Number(kayit.tutarUsd),
              pb: "USD"
            }));
          }
        } else {
          const tutar = Number(kayit.tutar) || 0;
          if (tutar <= 0) return;
          const pb = kayit.tutarBirim === "TL" ? "TL" : rezPb;
          const pbSec = pb === "USD" ? "USD" : "TL";
          hareketler.push(Object.assign({}, ortak, {
            id: "g-" + (kayit.id || kayit.tarih) + "-" + pbSec.toLowerCase(),
            tutar,
            pb: pbSec
          }));
        }
      });
    });

    kasaHarcamaListele().forEach((h) => {
      const gelirMi = h.tip === "gelir";
      hareketler.push({
        tip: gelirMi ? "gelir" : "gider",
        yontem: h.yontem || "kasa",
        id: "h-" + h.id,
        harcamaId: h.id,
        manuel: true,
        tarih: h.tarih,
        oda: "",
        daireId: "",
        musteri: gelirMi ? "Gelir" : "Gider",
        not: h.not || "",
        tutar: h.tutar,
        pb: h.pb,
        olusturulma: h.olusturulma
      });
    });

    const filtreli = filtre
      ? hareketler.filter((h) => h.pb === filtre)
      : hareketler;

    return filtreli.sort((a, b) => {
      if (a.tarih !== b.tarih) return b.tarih.localeCompare(a.tarih);
      const ao = a.olusturulma || 0;
      const bo = b.olusturulma || 0;
      if (ao !== bo) return bo - ao;
      return String(a.id).localeCompare(String(b.id));
    });
  }

  function yeniId() {
    return "id_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  }

  // ---------- Domain API ----------
  function rezAyKesisimGelir(rez, ayBas, ayBit) {
    const para = window.APARTIM.para;
    const kur = rezervasyonKurCift(rez);
    const tarihler = geceTarihleri(rez.giris, rez.cikis);
    let gece = 0;
    let gelirTl = 0;
    const gelirPb = { TL: 0, USD: 0, EUR: 0 };
    tarihler.forEach((t, idx) => {
      if (t >= ayBas && t < ayBit) {
        gece++;
        const kayit = rezervasyonGeceKaydi(rez, idx + 1);
        gelirPb[kayit.pb] = (gelirPb[kayit.pb] || 0) + kayit.tutar;
        gelirTl += para
          ? para.tlKarsiligi(kayit.tutar, kayit.pb, kur)
          : kayit.tutar;
      }
    });
    /* gelir: geriye uyumluluk — TL karşılığı */
    return { gece, gelir: gelirTl, gelirTl, gelirPb };
  }

  function daireAylikOzet(daireId, yil, ay) {
    const m = Number(ay);
    const y = Number(yil);
    const ayGun = new Date(y, m + 1, 0).getDate();
    const pad = (n) => String(n).padStart(2, "0");
    const ayBas = y + "-" + pad(m + 1) + "-01";
    const ayBit = gunEkleISO(y + "-" + pad(m + 1) + "-" + pad(ayGun), 1);
    let gece = 0;
    let gelir = 0;
    Object.values(durum.rezervasyonlar).forEach((rez) => {
      if (!rez || rez.daireId !== daireId) return;
      const k = rezAyKesisimGelir(rez, ayBas, ayBit);
      gece += k.gece;
      gelir += k.gelirTl != null ? k.gelirTl : k.gelir;
    });
    return {
      gece,
      gelir,
      ortalama: gece > 0 ? Math.round(gelir / gece) : 0,
      ayGun,
      doluluk: ayGun > 0 ? Math.round(gece * 100 / ayGun) : 0
    };
  }

  function dairelerListele() {
    return Object.values(durum.daireler)
      .filter((d) => d && d.id)
      .sort((a, b) =>
        (a.sira || 0) - (b.sira || 0) ||
        (a.ad || "").localeCompare(b.ad || "", "tr")
      );
  }
  function daireGetir(id) { return durum.daireler[id] || null; }
  function daireGuncelle(id, partial) {
    yetkiYazmaKontrol("odaDuzenle");
    durum.daireler[id] = Object.assign({}, durum.daireler[id] || {}, partial);
    return guncelle("daireler/" + id, partial);
  }
  function sonrakiOdaIdVeSira() {
    let maxN = 0;
    let maxSira = 0;
    let adet = 0;
    Object.values(durum.daireler).forEach((d) => {
      if (!d || !d.id) return;
      adet += 1;
      const m = /^oda-(\d+)$/.exec(String(d.id));
      if (m) maxN = Math.max(maxN, Number(m[1]));
      maxSira = Math.max(maxSira, Number(d.sira) || 0);
    });
    let n = maxN + 1;
    let id = "oda-" + n;
    while (durum.daireler[id]) {
      n += 1;
      id = "oda-" + n;
    }
    return { id, sira: Math.max(maxSira, adet) + 1 };
  }
  function daireEkle(ad) {
    yetkiYazmaKontrol("odaDuzenle");
    const metin = String(ad || "").trim();
    if (!metin) throw new Error("Oda adı boş olamaz.");
    if (metin.length > 40) throw new Error("Oda adı en fazla 40 karakter olabilir.");
    const ayni = dairelerListele().find((d) =>
      (d.ad || "").toLocaleLowerCase("tr") === metin.toLocaleLowerCase("tr")
    );
    if (ayni) throw new Error("Bu isimde oda zaten var.");
    const { id, sira } = sonrakiOdaIdVeSira();
    const kayit = {
      id,
      ad: metin,
      kat: 0,
      konum: "tek",
      sira,
      gunlukUcret: 1000,
      temizlik: "temiz",
      temizlikGuncelleme: Date.now()
    };
    durum.daireler[id] = kayit;
    const yazma = kaydet("daireler/" + id, kayit);
    daireSiralariniDuzelt();
    return yazma.then(() => kayit);
  }
  function daireSil(id) {
    yetkiYazmaKontrol("odaDuzenle");
    const d = durum.daireler[id];
    if (!d) throw new Error("Oda bulunamadı.");
    if (dairelerListele().length <= 1) {
      throw new Error("En az bir oda kalmalı.");
    }
    const kullanan = Object.values(durum.rezervasyonlar).filter((r) => r && r.daireId === id);
    if (kullanan.length) {
      throw new Error("Bu odada " + kullanan.length + " rezervasyon var; silinemez.");
    }
    delete durum.daireler[id];
    /* Önce sil: sıra yazmaları silinen odayı belleğe geri getirmesin */
    const silme = sil("daireler/" + id);
    daireSiralariniDuzelt();
    return silme;
  }

  function rezervasyonlarListele(daireId) {
    const liste = Object.values(durum.rezervasyonlar);
    const filtreli = daireId ? liste.filter((r) => r.daireId === daireId) : liste;
    return filtreli.sort((a, b) => (a.giris || "").localeCompare(b.giris || ""));
  }
  function musteriKaynaklariListele() {
    if (!Object.keys(durum.musteriKaynaklari).length) {
      musteriKaynaklariSeedEt();
    }
    return Object.values(durum.musteriKaynaklari).sort((a, b) =>
      (a.sira || 0) - (b.sira || 0) || (a.ad || "").localeCompare(b.ad || "", "tr")
    );
  }
  function musteriKaynagiGetir(id) { return durum.musteriKaynaklari[id] || null; }
  function musteriKaynagiAd(id) {
    const k = musteriKaynagiGetir(id);
    return k ? k.ad : "";
  }
  function musteriKaynagiSimge(id) {
    const k = musteriKaynagiGetir(id);
    return k?.simge || "🏷️";
  }
  /** Katalogdaki güncel ad; kaynak silinmişse rezervasyondaki eski ada düşer. */
  function musteriKaynagiGorunenAd(rez) {
    if (!rez) return "";
    const canli = rez.kaynakId ? musteriKaynagiAd(rez.kaynakId) : "";
    return canli || rez.kaynakAd || "";
  }
  function musteriKaynagiSimgeNorm(simge) {
    const metin = String(simge || "").trim();
    if (!metin) return "🏷️";
    if (Array.from(metin).length > 4) throw new Error("Geçersiz simge.");
    return metin;
  }
  function musteriKaynagiEkle(ad, simge) {
    yetkiYazmaKontrol("kaynaklar");
    const metin = String(ad || "").trim();
    if (!metin) throw new Error("Kategori adı boş olamaz.");
    const simgeMetin = musteriKaynagiSimgeNorm(simge);
    const mevcut = musteriKaynaklariListele().find((k) =>
      (k.ad || "").toLocaleLowerCase("tr") === metin.toLocaleLowerCase("tr")
    );
    if (mevcut) throw new Error("Bu isimde kategori zaten var.");
    let id = slugId(metin);
    let n = 2;
    while (durum.musteriKaynaklari[id]) {
      id = slugId(metin) + "-" + n;
      n++;
    }
    const sira = musteriKaynaklariListele().reduce((m, k) => Math.max(m, k.sira || 0), 0) + 1;
    const kayit = { id, ad: metin, simge: simgeMetin, sira, sistem: false };
    durum.musteriKaynaklari[id] = kayit;
    return kaydet("musteri-kaynaklari/" + id, kayit).then(() => kayit);
  }
  function musteriKaynagiGuncelle(id, partial) {
    yetkiYazmaKontrol("kaynaklar");
    const k = durum.musteriKaynaklari[id];
    if (!k) throw new Error("Kategori bulunamadı.");
    const ad = partial && partial.ad != null ? String(partial.ad).trim() : String(k.ad || "").trim();
    const simge = partial && partial.simge != null ? musteriKaynagiSimgeNorm(partial.simge) : (k.simge || "🏷️");
    if (!ad) throw new Error("Kategori adı boş olamaz.");
    if (ad.length > 40) throw new Error("Kategori adı en fazla 40 karakter olabilir.");
    const cakisan = musteriKaynaklariListele().find((x) =>
      x.id !== id && (x.ad || "").toLocaleLowerCase("tr") === ad.toLocaleLowerCase("tr")
    );
    if (cakisan) throw new Error("Bu isimde kategori zaten var.");
    if (ad === k.ad && simge === (k.simge || "🏷️")) return Promise.resolve(k);
    const oncekiAd = k.ad;
    const oncekiSimge = k.simge;
    k.ad = ad;
    k.simge = simge;
    return kaydet("musteri-kaynaklari/" + id, k).then(() => k).catch((err) => {
      k.ad = oncekiAd;
      k.simge = oncekiSimge;
      throw err;
    });
  }
  function musteriKaynagiSil(id) {
    yetkiYazmaKontrol("kaynaklar");
    const k = durum.musteriKaynaklari[id];
    if (!k) throw new Error("Kategori bulunamadı.");
    if (k.sistem) throw new Error("Varsayılan kategoriler silinemez.");
    const kullanan = Object.values(durum.rezervasyonlar).filter((r) => r && r.kaynakId === id);
    if (kullanan.length) {
      throw new Error("Bu kategoride " + kullanan.length + " rezervasyon var; önce onları değiştirin.");
    }
    delete durum.musteriKaynaklari[id];
    return sil("musteri-kaynaklari/" + id);
  }

  function odemeYontemleriListele() {
    if (!Object.keys(durum.odemeYontemleri).length) odemeYontemleriBellekteDoldur();
    return Object.values(durum.odemeYontemleri)
      .filter((y) => y && y.id)
      .sort((a, b) =>
        (Number(a.sira) || 0) - (Number(b.sira) || 0) ||
        String(a.ad || "").localeCompare(String(b.ad || ""), "tr")
      );
  }

  function odemeYontemiGetir(id) {
    const y = odemeYontemNorm(id);
    return durum.odemeYontemleri[y] || null;
  }

  function odemeYontemiAd(id) {
    const y = String(id || "").trim().toLowerCase();
    const anahtar = y === "elden" || y === "nakit" ? "kasa" : y;
    const kayit = durum.odemeYontemleri[anahtar];
    if (kayit && String(kayit.ad || "").trim()) return String(kayit.ad).trim();
    const vars = VARSAYILAN_ODEME_YONTEMLERI.find((t) => t.id === anahtar);
    return vars ? vars.ad : "";
  }

  function odemeYontemAdTemizle(ad) {
    const metin = String(ad || "").trim().replace(/\s+/g, " ");
    if (!metin) throw new Error("Kalem adı boş olamaz.");
    if (metin.length > 32) throw new Error("Kalem adı en fazla 32 karakter olabilir.");
    const kucuk = metin.toLocaleLowerCase("tr");
    if (kucuk === "tümü" || kucuk === "tumu") {
      throw new Error("\"Tümü\" kasa filtresinde ayrılmıştır.");
    }
    return metin;
  }

  function odemeYontemAdCakisiyor(ad, haricId) {
    const n = ad.toLocaleLowerCase("tr");
    return odemeYontemleriListele().find((y) =>
      y.id !== haricId && String(y.ad || "").toLocaleLowerCase("tr") === n
    );
  }

  function odemeYontemIdUret(ad) {
    let temel = slugId(ad).replace(/[^a-z0-9-]/g, "").replace(/^-+|-+$/g, "");
    if (!temel || temel === "kaynak" || !/^[a-z]/.test(temel)) temel = "kalem";
    temel = temel.slice(0, 24);
    let id = temel;
    let n = 2;
    while (durum.odemeYontemleri[id] || !odemeYontemIdGecerli(id)) {
      id = (temel + "-" + n).slice(0, 41);
      n++;
      if (n > 80) throw new Error("Kalem eklenemedi.");
    }
    return id;
  }

  function odemeYontemiEkle(ad) {
    yetkiYazmaKontrol("odemeKalemleri");
    const metin = odemeYontemAdTemizle(ad);
    if (odemeYontemAdCakisiyor(metin)) throw new Error("Bu isimde kalem zaten var.");
    const id = odemeYontemIdUret(metin);
    const sira = odemeYontemleriListele().reduce((m, y) => Math.max(m, Number(y.sira) || 0), 0) + 1;
    const kayit = { id, ad: metin, sira, sistem: false };
    durum.odemeYontemleri[id] = kayit;
    return kaydet("odeme-yontemleri/" + id, kayit).then(() => kayit);
  }

  function odemeYontemiGuncelle(id, partial) {
    yetkiYazmaKontrol("odemeKalemleri");
    const mevcut = durum.odemeYontemleri[id];
    if (!mevcut) throw new Error("Kalem bulunamadı.");
    const ad = odemeYontemAdTemizle(partial && partial.ad != null ? partial.ad : mevcut.ad);
    if (odemeYontemAdCakisiyor(ad, id)) throw new Error("Bu isimde kalem zaten var.");
    if (ad === mevcut.ad) return Promise.resolve(mevcut);
    durum.odemeYontemleri[id] = Object.assign({}, mevcut, { ad });
    return guncelle("odeme-yontemleri/" + id, { ad }).then(() => durum.odemeYontemleri[id]);
  }

  function odemeYontemiKullanimSayisi(id) {
    let n = 0;
    Object.values(durum.rezervasyonlar).forEach((rez) => {
      if (!rez) return;
      rezervasyonOdenenListe(rez).forEach((k) => {
        if (odemeYontemNorm(k.yontem) === id) n++;
      });
    });
    Object.values(durum.kasaHarcama).forEach((h) => {
      if (h && odemeYontemNorm(h.yontem) === id) n++;
    });
    return n;
  }

  function odemeYontemiSil(id) {
    yetkiYazmaKontrol("odemeKalemleri");
    const k = durum.odemeYontemleri[id];
    if (!k) throw new Error("Kalem bulunamadı.");
    if (k.sistem) throw new Error("Varsayılan kalemler silinemez. Adını değiştirebilirsiniz.");
    const kullanan = odemeYontemiKullanimSayisi(id);
    if (kullanan) {
      throw new Error("Bu kalemde " + kullanan + " kayıt var; silinemez.");
    }
    delete durum.odemeYontemleri[id];
    return sil("odeme-yontemleri/" + id);
  }

  function odemeYontemIdBul(etiket) {
    const e = String(etiket || "").trim().toLocaleLowerCase("tr");
    if (!e) return "";
    const liste = odemeYontemleriListele();
    const adla = liste.find((y) =>
      String(y.ad || "").toLocaleLowerCase("tr") === e || y.id === e
    );
    if (adla) return adla.id;
    const alias = {
      nakit: "kasa",
      elden: "kasa",
      kasa: "kasa",
      pos: "pos",
      booking: "booking",
      havale: "havale",
      "hesaba havale": "havale",
      diger: "diger",
      "diğer": "diger"
    };
    return alias[e] || "";
  }

  function odemeYontemSelectDoldur(el, secili) {
    if (!el) return;
    const liste = odemeYontemleriListele();
    const norm = odemeYontemNorm(secili != null ? secili : el.value);
    const frag = document.createDocumentFragment();
    liste.forEach((y) => {
      const opt = document.createElement("option");
      opt.value = y.id;
      opt.textContent = y.ad;
      frag.appendChild(opt);
    });
    if (norm && !liste.some((y) => y.id === norm)) {
      const opt = document.createElement("option");
      opt.value = norm;
      opt.textContent = odemeYontemiAd(norm) || norm;
      frag.appendChild(opt);
    }
    el.replaceChildren(frag);
    const varMi = Array.from(el.options).some((o) => o.value === norm);
    el.value = varMi ? norm : (liste[0]?.id || ODEME_YONTEM_VARSAYILAN);
  }

  function rezervasyonKaynakDogrula(rez) {
    if (!rez.kaynakId) throw new Error("Müşteri kaynağı seçin.");
    if (!musteriKaynagiGetir(rez.kaynakId)) throw new Error("Geçersiz müşteri kaynağı.");
  }

  function rezervasyonEkle(rez) {
    yetkiYazmaKontrol("rezervasyonYaz");
    rezervasyonKaynakDogrula(rez);
    const cakis = dairedeCakisanRez(rez.daireId, rez.giris, rez.cikis);
    if (cakis) {
      throw new Error("Bu tarih aralığı " + cakis.misafirAdi + " ile çakışıyor (" + cakis.giris + " → " + cakis.cikis + ")");
    }
    const id = rez.id || yeniId();
    const tam = rezervasyonKayitHazirla(Object.assign({}, rez, {
      id,
      kaynakAd: musteriKaynagiAd(rez.kaynakId),
      olusturulma: Date.now()
    }, girenBilgi()));
    durum.rezervasyonlar[id] = tam;
    return kaydet("rezervasyonlar/" + id, tam).then(() => tam);
  }
  function rezervasyonGuncelle(id, partial) {
    yetkiYazmaKontrol(yalnizcaTahsilat(partial) ? ["tahsilatYaz", "rezervasyonYaz"] : "rezervasyonYaz");
    const mevcut = durum.rezervasyonlar[id];
    if (!mevcut) throw new Error("Rezervasyon bulunamadı");
    const yeni = Object.assign({}, mevcut, partial);
    if (Object.prototype.hasOwnProperty.call(partial, "ucretKademeleri") && partial.ucretKademeleri == null) {
      delete yeni.ucretKademeleri;
    }
    if (Object.prototype.hasOwnProperty.call(partial, "tarihFiyatlari") && partial.tarihFiyatlari == null) {
      delete yeni.tarihFiyatlari;
    }
    if (Object.prototype.hasOwnProperty.call(partial, "odenenGunleri") && partial.odenenGunleri == null) {
      delete yeni.odenenGunleri;
    }
    if (Object.prototype.hasOwnProperty.call(partial, "tahsilatTamamlandi") && !partial.tahsilatTamamlandi) {
      delete yeni.tahsilatTamamlandi;
    }
    if (Object.prototype.hasOwnProperty.call(partial, "kurUsd") && !(Number(partial.kurUsd) > 0)) {
      delete yeni.kurUsd;
    }
    if (Object.prototype.hasOwnProperty.call(partial, "kurEur") && !(Number(partial.kurEur) > 0)) {
      delete yeni.kurEur;
    }
    delete yeni.kalanGunleri;
    if (partial.kaynakId != null) {
      rezervasyonKaynakDogrula(yeni);
      yeni.kaynakAd = musteriKaynagiAd(yeni.kaynakId);
    }
    const cakis = dairedeCakisanRez(yeni.daireId, yeni.giris, yeni.cikis, id);
    if (cakis) {
      throw new Error("Bu tarih aralığı " + cakis.misafirAdi + " ile çakışıyor (" + cakis.giris + " → " + cakis.cikis + ")");
    }
    let hazir;
    if (yalnizcaTahsilat(partial)) {
      /* Tahsilat kaydı fiyat alanlarına dokunmaz */
      hazir = yeni;
      const og = odenenGunleriTemizle(hazir);
      if (og) hazir.odenenGunleri = og;
      else delete hazir.odenenGunleri;
    } else {
      hazir = rezervasyonKayitHazirla(yeni);
    }
    durum.rezervasyonlar[id] = hazir;
    return rezervasyonYaz(id, mevcut, hazir).then(() => hazir);
  }
  function rezervasyonSil(id) {
    yetkiYazmaKontrol("rezervasyonYaz");
    delete durum.rezervasyonlar[id];
    return sil("rezervasyonlar/" + id);
  }

  // ---------- Yardımcı: bugün için durum hesabı ----------
  /** Daire rezervasyonları — sıralamasız (sıcak yollar için) */
  function daireRezleriHam(daireId) {
    const out = [];
    const tum = Object.values(durum.rezervasyonlar);
    for (let i = 0; i < tum.length; i++) {
      const r = tum[i];
      if (r && r.daireId === daireId) out.push(r);
    }
    return out;
  }

  function dairedeBuTariheRez(daireId, isoTarih) {
    const tum = Object.values(durum.rezervasyonlar);
    for (let i = 0; i < tum.length; i++) {
      const r = tum[i];
      if (!r || r.daireId !== daireId) continue;
      if (r.giris <= isoTarih && isoTarih < r.cikis) return r;
    }
    return null;
  }

  /** Özet/takvim: [giris,cikis) + aynı gün çıkış+giriş (turnover) */
  function daireGunDurumuListe(liste, isoTarih) {
    const cikisList = [];
    const girisList = [];
    let konak = null;
    for (let i = 0; i < liste.length; i++) {
      const r = liste[i];
      if (!r) continue;
      if (r.cikis === isoTarih) cikisList.push(r);
      if (r.giris === isoTarih) girisList.push(r);
      if (!konak && r.giris <= isoTarih && isoTarih < r.cikis) konak = r;
    }

    for (let i = 0; i < cikisList.length; i++) {
      const cikis = cikisList[i];
      for (let j = 0; j < girisList.length; j++) {
        const giris = girisList[j];
        if (cikis.id !== giris.id) {
          return { tip: "turnover", cikis, giris, rez: giris };
        }
      }
    }

    if (cikisList.length) return { tip: "checkout", rez: cikisList[0] };
    if (girisList.length) return { tip: "checkin", rez: girisList[0] };
    if (konak) return { tip: "konak", rez: konak };
    return { tip: "bos", rez: null };
  }

  function daireGunDurumu(daireId, isoTarih) {
    return daireGunDurumuListe(daireRezleriHam(daireId), isoTarih);
  }
  function daireDurumuBugun(daireId) {
    const daire = daireGetir(daireId);
    if (!daire) return { durum: "yok", rez: null };
    const bg = bugunISO();
    const rez = dairedeBuTariheRez(daireId, bg);
    if (rez) return { durum: "dolu", rez, temizlik: daire.temizlik };
    return {
      durum: daire.temizlik === "temizleniyor" ? "temizleniyor" :
             daire.temizlik === "kirli" ? "bos-kirli" : "bos-temiz",
      rez: null,
      temizlik: daire.temizlik
    };
  }

  // ---------- Auth eventine bağlan ----------
  document.addEventListener("apartim:auth-hazir", (e) => {
    kullaniciHazir(e.detail);
  });
  /* auth.js bazen db'den önce oturum açar — kaçırılan olayı yakala */
  if (window.APARTIM.kullanici) {
    kullaniciHazir(window.APARTIM.kullanici);
  }

  function anlikVeriAl() {
    return {
      daireler: nesneTemizle(durum.daireler) || {},
      rezervasyonlar: nesneTemizle(durum.rezervasyonlar) || {},
      temizlikKayit: nesneTemizle(durum.temizlikKayit) || {},
      musteriKaynaklari: nesneTemizle(durum.musteriKaynaklari) || {},
      odemeYontemleri: nesneTemizle(durum.odemeYontemleri) || {},
      kasaHarcama: nesneTemizle(durum.kasaHarcama) || {},
      dovizKurlari: nesneTemizle(durum.dovizKurlari) || {}
    };
  }

  function koleksiyonBos(obj) {
    return !obj || typeof obj !== "object" || Array.isArray(obj) || !Object.keys(obj).length;
  }

  /** Tüm kullanıcı verisini yedeğin içeriğiyle değiştirir. Firebase update atomiktir. */
  function anlikVeriUygula(veri) {
    if (window.APARTIM.yetki && !window.APARTIM.yetki.sahipMi()) {
      const err = new Error("Yedek yüklemek yalnızca otel sahibine açıktır");
      window.APARTIM.toast?.(err.message, "hata");
      return Promise.reject(err);
    }
    if (!veri || typeof veri !== "object") {
      return Promise.reject(new Error("Yedek verisi boş."));
    }
    const odemeGeldi = veri.odemeYontemleri &&
      typeof veri.odemeYontemleri === "object" &&
      !Array.isArray(veri.odemeYontemleri);
    const paket = {
      daireler: nesneTemizle(veri.daireler) || {},
      rezervasyonlar: rezervasyonlariNormalize(veri.rezervasyonlar || {}),
      temizlikKayit: nesneTemizle(veri.temizlikKayit) || {},
      musteriKaynaklari: nesneTemizle(veri.musteriKaynaklari) || {},
      odemeYontemleri: odemeGeldi ? (nesneTemizle(veri.odemeYontemleri) || {}) : null,
      kasaHarcama: nesneTemizle(veri.kasaHarcama) || {},
      dovizKurlari: dovizKurlariNorm(veri.dovizKurlari || {})
    };
    if (window.APARTIM.firebaseAktif) {
      if (!fbRef) {
        return Promise.reject(new Error("Bulut bağlantısı henüz hazır değil."));
      }
      const guncelleme = {
        daireler: koleksiyonBos(paket.daireler) ? null : paket.daireler,
        rezervasyonlar: koleksiyonBos(paket.rezervasyonlar) ? null : paket.rezervasyonlar,
        "temizlik-kayit": koleksiyonBos(paket.temizlikKayit) ? null : paket.temizlikKayit,
        "musteri-kaynaklari": koleksiyonBos(paket.musteriKaynaklari) ? null : paket.musteriKaynaklari,
        "kasa-harcama": koleksiyonBos(paket.kasaHarcama) ? null : paket.kasaHarcama,
        "doviz-kurlari": nesneTemizle(paket.dovizKurlari)
      };
      if (odemeGeldi) {
        guncelleme["odeme-yontemleri"] = koleksiyonBos(paket.odemeYontemleri)
          ? null
          : paket.odemeYontemleri;
      }
      const yaz = otelIdAktif
        ? window.APARTIM.fbDb.ref().update(Object.keys(guncelleme).reduce((acc, anahtar) => {
          acc["apartim/oteller/" + otelIdAktif + "/" + anahtar] = guncelleme[anahtar];
          return acc;
        }, {}))
        : fbRef.update(guncelleme);
      return yaz.catch((err) => {
        console.warn("Robust geri yükleme hatası:", err);
        window.APARTIM.toast?.("Geri yükleme sunucuya yazılamadı", "hata");
        throw err;
      });
    }
    durum.daireler = paket.daireler;
    durum.rezervasyonlar = paket.rezervasyonlar;
    durum.temizlikKayit = paket.temizlikKayit;
    durum.musteriKaynaklari = paket.musteriKaynaklari;
    if (odemeGeldi) durum.odemeYontemleri = paket.odemeYontemleri;
    durum.kasaHarcama = paket.kasaHarcama;
    durum.dovizKurlari = paket.dovizKurlari;
    musteriKaynaklariSeedEt();
    odemeYontemleriSeedEt();
    dairelerSeedEt();
    dovizKurlariSenkron();
    yereliKaydet();
    bildir("veri-degisti", { sebep: "robust-geri-yukle" });
    return Promise.resolve();
  }

  function robustBulutHazir() {
    if (window.APARTIM.yetki && !window.APARTIM.yetki.sahipMi()) return false;
    return !!(window.APARTIM.firebaseAktif && fbRef);
  }

  function robustBulutOku() {
    if (!robustBulutHazir()) return Promise.resolve(null);
    return fbRef.child("robust").once("value").then((s) => s.val() || null).catch((err) => {
      console.warn("Robust bulut okuma:", err);
      return null;
    });
  }

  function robustBulutYaz(yol, deger) {
    if (!robustBulutHazir()) return Promise.resolve(false);
    const temiz = deger == null ? null : nesneTemizle(deger);
    return fbRef.child("robust").child(yol).set(temiz).then(() => true).catch((err) => {
      console.warn("Robust bulut yazma:", yol, err);
      return false;
    });
  }

  // ---------- Public API ----------
  window.APARTIM.db = {
    durum,
    bugunISO,
    geceSayisi,
    gunEkleISO,
    geceTarihleri,
    tarihFiyatlariNorm,
    tarihFiyatlariTekMi,
    rezervasyonGeceKaydi,
    rezervasyonGeceUcreti,
    rezervasyonTutarHesapla,
    rezervasyonToplamTutar,
    rezervasyonToplamGosterim,
    rezervasyonGosterimPb,
    rezervasyonOdenenToplam,
    rezervasyonOdenenToplamTl,
    rezervasyonToplamTl,
    rezervasyonKalanTl,
    rezervasyonKalanHesapla,
    rezervasyonBakiye,
    rezervasyonOdenenGosterim,
    rezervasyonOdenenListe,
    rezervasyonOdenenKayitGetir,
    rezervasyonOdenenHucreKaydet,
    odemeKaydiYap,
    rezervasyonOdemeDonemToplam,
    odemeYontemNorm,
    get ODEME_YONTEMLERI() { return odemeYontemleriNesne(); },
    odemeYontemleriListele,
    odemeYontemiGetir,
    odemeYontemiAd,
    odemeYontemiEkle,
    odemeYontemiGuncelle,
    odemeYontemiSil,
    odemeYontemIdBul,
    odemeYontemSelectDoldur,
    rezAyKesisimGelir,
    daireAylikOzet,
    tarihNormal,
    dairelerListele,
    daireGetir,
    daireGuncelle,
    daireEkle,
    daireSil,
    rezervasyonlarListele,
    rezervasyonEkle,
    rezervasyonGuncelle,
    rezervasyonSil,
    daireRezleriHam,
    daireGunDurumuListe,
    daireGunDurumu,
    dairedeCakisanRez,
    daireDurumuBugun,
    oturumuKapat,
    otelId: () => otelIdAktif,
    kasaHarcamaListele,
    kasaHarcamaEkle,
    kasaHarcamaGuncelle,
    kasaHarcamaSil,
    kasaGelirGuncelle,
    kasaHareketListele,
    dovizKurlariKaydet,
    musteriKaynaklariListele,
    musteriKaynagiAd,
    musteriKaynagiSimge,
    musteriKaynagiGorunenAd,
    musteriKaynagiEkle,
    musteriKaynagiGuncelle,
    musteriKaynagiSil,
    profilAvatarKaydet,
    anlikVeriAl,
    anlikVeriUygula,
    robustBulutHazir,
    robustBulutOku,
    robustBulutYaz,
    KATEGORI_SIMGELER
  };
})();
