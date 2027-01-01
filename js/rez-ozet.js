/* =========================================================
   APARTIM — Rezervasyon özet tablosu (tüm odalar)
   Varsayılan: tarih satırları × daire sütunları.
   Ayar: oda satırları × tek takvim (tarih her odada yenilenmez).
   ========================================================= */

(function () {
  "use strict";

  const GUN_KISA = ["PAZ", "PZT", "SAL", "ÇAR", "PER", "CUM", "CMT"];
  const AY_ADLARI = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
    "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];

  const SEZON_BAS_AY = 5;
  const SEZON_BIT_AY = 8;

  const IO_HUCRE_RENK = "#ffeb3b";

  const DAIRE_RENK = {
    "ust": "#ffcdd2",
    "orta-sol": "#c8e6c9",
    "orta-sag": "#bbdefb",
    "alt-sol": "#fff9c4",
    "alt-sag": "#e1bee7"
  };
  const DAIRE_RENK_YEDEK = ["#ffcdd2", "#c8e6c9", "#bbdefb", "#fff9c4", "#e1bee7", "#ffe0b2", "#b2dfdb"];

  const durum = {
    seciliTarih: null,
    buguneKaydir: false,
    ayKaydir: null
  };

  const FORMASYON_KEY = "apartim-rez-formasyon";
  const FORMASYON_ODA_UST = "oda-ust";
  const FORMASYON_TAKVIM_UST = "takvim-ust";
  let formasyon = FORMASYON_ODA_UST;
  let formasyonSabit = null;

  function formasyonTakvimUstMu() {
    return formasyon === FORMASYON_TAKVIM_UST;
  }

  function formasyonYukle() {
    try {
      const sabit = localStorage.getItem(FORMASYON_KEY);
      if (sabit === FORMASYON_ODA_UST || sabit === FORMASYON_TAKVIM_UST) {
        formasyonSabit = sabit;
        formasyon = sabit;
      }
    } catch (e) { /* yoksay */ }
  }

  function formasyonMenuGuncelle() {
    document.querySelectorAll(".ayar-formasyon-btn").forEach((btn) => {
      const secili = btn.dataset.formasyon === formasyon;
      btn.classList.toggle("active", secili);
      btn.setAttribute("aria-checked", secili ? "true" : "false");
    });
    const pin = document.getElementById("ayar-formasyon-sabitle");
    if (!pin) return;
    const sabit = formasyonSabit === formasyon;
    pin.classList.toggle("active", sabit);
    pin.setAttribute("aria-pressed", sabit ? "true" : "false");
    const metin = pin.querySelector(".ayar-formasyon-sabitle-metin");
    if (metin) metin.textContent = sabit ? "Sabitlendi" : "Sabitle";
  }

  function formasyonSec(deger) {
    if (deger !== FORMASYON_ODA_UST && deger !== FORMASYON_TAKVIM_UST) return;
    if (formasyon === deger) {
      formasyonMenuGuncelle();
      return;
    }
    formasyon = deger;
    sonOlculGenislik = 0;
    formasyonMenuGuncelle();
    buguneOrtalaAyarla(false);
    tabloCiz();
  }

  function formasyonSabitle() {
    try { localStorage.setItem(FORMASYON_KEY, formasyon); } catch (e) { /* yoksay */ }
    formasyonSabit = formasyon;
    formasyonMenuGuncelle();
    const ad = formasyon === FORMASYON_TAKVIM_UST
      ? "Oda solda, takvim üstte"
      : "Takvim solda, oda üstte";
    window.APARTIM.toast?.(ad + " sabitlendi", "basari");
  }

  formasyonYukle();

  function sezonYil() {
    return window.APARTIM.gorunum?.seciliYil?.() ?? new Date().getFullYear();
  }

  let renderToken = 0;
  let tabloTimer = null;
  let sonDaireler = [];
  let scrollKapsayici = null;
  let korunanScroll = null;

  function pad(n) { return String(n).padStart(2, "0"); }
  function iso(y, m, d) { return y + "-" + pad(m + 1) + "-" + pad(d); }
  function fmt(n) {
    return Number(Math.round((Number(n) || 0) * 100) / 100).toLocaleString("tr-TR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function formatHucreFiyat(rez, miktar, pbOverride) {
    const pb = pbOverride ||
      window.APARTIM.db?.rezervasyonGosterimPb?.(rez) ||
      window.APARTIM.para?.rezParaBirimi(rez) || "TL";
    if (window.APARTIM.para) return window.APARTIM.para.formatTutarKisa(miktar, pb);
    return fmt(miktar);
  }

  function rezPb(rez) {
    return window.APARTIM.db?.rezervasyonGosterimPb?.(rez) ||
      window.APARTIM.para?.rezParaBirimi(rez) || "TL";
  }

  function formatPb(rez, miktar) {
    const pb = rezPb(rez);
    if (window.APARTIM.para) return window.APARTIM.para.formatTutar(miktar, pb);
    return fmt(miktar) + " " + pb;
  }

  function formatPbKisa(rez, miktar) {
    const pb = rezPb(rez);
    if (window.APARTIM.para) return window.APARTIM.para.formatTutarKisa(miktar, pb);
    return fmt(miktar) + (pb === "USD" ? "$" : "₺");
  }

  function formatTlKisa(miktar) {
    if (window.APARTIM.para) return window.APARTIM.para.formatTutarKisa(miktar, "TL");
    return fmt(miktar) + "₺";
  }

  const ODEME_YONTEM_KISA = {
    kasa: "Nakit",
    elden: "Nakit",
    nakit: "Nakit",
    pos: "Pos",
    havale: "Havale",
    booking: "Booking",
    diger: "Diğer"
  };

  function odenenYontemAd(yontem) {
    const ham = String(yontem || "").toLowerCase();
    const y = ham === "elden" || ham === "nakit" ? "kasa" : ham;
    const ad = window.APARTIM.db?.odemeYontemiAd?.(y);
    if (ad) return ad;
    return ODEME_YONTEM_KISA[y] || ODEME_YONTEM_KISA[ham] || y || "Nakit";
  }

  function odenenHucreGoster(rez, info) {
    if (!info || !info.manuel) return "—";
    const para = window.APARTIM.para;
    const hasTl = (Number(info.tutarTl) || 0) > 0;
    const hasUsd = (Number(info.tutarUsd) || 0) > 0;
    /* Girilen tutarlar olduğu gibi: TL / USD / ikisi birden */
    if (hasTl || hasUsd) {
      const parcalar = [];
      if (hasTl) parcalar.push(formatTlKisa(info.tutarTl));
      if (hasUsd) {
        parcalar.push(para
          ? para.formatTutarKisa(info.tutarUsd, "USD")
          : (fmt(info.tutarUsd) + "$"));
      }
      return parcalar.join("+");
    }
    if (info.tutar) {
      const pb = info.tutarBirim === "TL" ? "TL" : rezPb(rez);
      if (para) return para.formatTutarKisa(info.tutar, pb);
      return formatPbKisa(rez, info.tutar);
    }
    return "—";
  }

  function kalanEsik(rez) {
    return rezPb(rez) === "USD" ? 0.01 : 0.5;
  }

  function rezervasyonBakiyeMetin(rez) {
    const db = window.APARTIM.db;
    if (!db) return "";
    const toplam = db.rezervasyonToplamTl
      ? db.rezervasyonToplamTl(rez)
      : db.rezervasyonToplamTutar(rez);
    if (toplam <= 0) return "";
    const kalan = db.rezervasyonKalanHesapla(rez);
    const esik = kalanEsik(rez);
    const tamam = !!rez.tahsilatTamamlandi;
    const ok = tamam ? " ✓" : "";
    if (kalan < -esik) return "Fazla " + formatPbKisa(rez, -kalan) + ok;
    if (kalan > esik) {
      return tamam
        ? formatPbKisa(rez, kalan) + " ✓"
        : "Kalan " + formatPbKisa(rez, kalan);
    }
    return tamam ? "Tamam ✓" : "Kalan " + formatPbKisa(rez, 0);
  }

  function rezOutKalanParca(rez) {
    const db = window.APARTIM.db;
    if (!db) return null;
    const toplam = db.rezervasyonToplamTl
      ? db.rezervasyonToplamTl(rez)
      : db.rezervasyonToplamTutar(rez);
    if (toplam <= 0) return null;
    const kalan = db.rezervasyonKalanHesapla(rez);
    const esik = kalanEsik(rez);
    const tamam = !!rez.tahsilatTamamlandi;
    if (kalan < -esik) {
      return { etiket: "Fazla", tutar: formatPbKisa(rez, -kalan), fazla: true, tamam };
    }
    if (kalan > esik) {
      return {
        etiket: tamam ? "" : "Kalan",
        tutar: formatPbKisa(rez, kalan),
        fazla: false,
        tamam
      };
    }
    return {
      etiket: tamam ? "Tamam" : "Kalan",
      tutar: tamam ? "" : formatPbKisa(rez, 0),
      fazla: false,
      tamam
    };
  }

  function rezOutKalanStackHtml(rez) {
    const p = rezOutKalanParca(rez);
    if (!p) return "";
    let cls = p.fazla ? " rez-ozet-out-fazla" : "";
    if (p.tamam) cls += " rez-ozet-tahsilat-tamam";
    const ok = p.tamam
      ? '<span class="rez-ozet-tahsilat-ok" aria-hidden="true">✓</span>'
      : "";
    /* Tamam + ✓ tek satır — alt alta binmesin, satır yüksekliğini şişirmesin */
    if (p.tamam && !p.fazla) {
      const parcalar = [];
      if (p.etiket) {
        parcalar.push('<span class="rez-ozet-out-kalan-etiket">' + esc(p.etiket) + "</span>");
      }
      if (p.tutar) {
        parcalar.push('<span class="rez-ozet-out-kalan-rakam">' + esc(p.tutar) + "</span>");
      }
      parcalar.push(ok);
      return (
        '<span class="rez-ozet-out-kalan-stack' + cls + '" title="Toplam − tahsilat">' +
          '<span class="rez-ozet-tahsilat-tamam-satir">' + parcalar.join("") + "</span>" +
        "</span>"
      );
    }
    return (
      '<span class="rez-ozet-out-kalan-stack' + cls + '" title="Toplam − tahsilat">' +
        (p.etiket ? '<span class="rez-ozet-out-kalan-etiket">' + esc(p.etiket) + "</span>" : "") +
        '<span class="rez-ozet-out-kalan-tutar">' +
          (p.tutar ? '<span class="rez-ozet-out-kalan-rakam">' + esc(p.tutar) + "</span>" : "") +
          ok +
        "</span>" +
      "</span>"
    );
  }

  function rezOutKalanHucreIcerik(rez) {
    return rezOutKalanStackHtml(rez) || "—";
  }

  function rezSonGeceMi(rez, tarih) {
    const db = window.APARTIM.db;
    if (!db || !rez?.cikis || !tarih) return false;
    return tarih === db.gunEkleISO(rez.cikis, -1);
  }

  function excelOdnHucre(rez, tarih, odenenInfo) {
    /* Son gece her zaman kalan */
    if (rezSonGeceMi(rez, tarih)) {
      return rezervasyonBakiyeMetin(rez) || "";
    }
    return excelOdemeGoster(rez, odenenInfo);
  }

  function sezonBasBit(y) {
    return {
      bas: iso(y, SEZON_BAS_AY, 1),
      bit: iso(y, SEZON_BIT_AY, ayinGunSayisi(y, SEZON_BIT_AY)),
      bitHaric: iso(y, SEZON_BIT_AY + 1, 1)
    };
  }

  function sezonGunleri(y) {
    const liste = [];
    for (let m = SEZON_BAS_AY; m <= SEZON_BIT_AY; m++) {
      const gunSay = ayinGunSayisi(y, m);
      for (let g = 1; g <= gunSay; g++) {
        liste.push({ tarih: iso(y, m, g), ay: m });
      }
    }
    return liste;
  }

  function varsayilanSezonYil() {
    return window.APARTIM.gorunum?.gercekYil?.() ?? new Date().getFullYear();
  }

  /** Sezon içindeyse o ay, değilse ilk ay (Haziran). */
  function aktifAyaHedefAy() {
    const gor = window.APARTIM.gorunum;
    if (gor?.arsivModu?.()) {
      const bugun = gor.bugunISO();
      return Number(bugun.slice(5, 7)) - 1;
    }
    const ay = new Date().getMonth();
    if (ay >= SEZON_BAS_AY && ay <= SEZON_BIT_AY) return ay;
    return SEZON_BAS_AY;
  }

  /**
   * Seçili sezonda bugüne (sezon dışındaysa o aya) kaydır.
   * buYilaDon yalnızca Bugün düğmesi içindir; sekme gezintisi yılı değiştirmez.
   */
  function buguneOrtalaAyarla(buYilaDon) {
    if (buYilaDon) {
      window.APARTIM.gorunum?.yilSec?.(varsayilanSezonYil());
    }
    const y = sezonYil();
    const { bas, bit } = sezonBasBit(y);
    const bugun = window.APARTIM.gorunum?.bugunISO?.() ||
      window.APARTIM.db?.bugunISO?.() ||
      iso(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
    korunanScroll = null;
    durum.ayKaydir = null;
    durum.buguneKaydir = bugun >= bas && bugun <= bit;
    if (durum.buguneKaydir) {
      durum.seciliTarih = bugun;
    } else {
      durum.seciliTarih = null;
      durum.ayKaydir = aktifAyaHedefAy();
    }
    return durum.buguneKaydir;
  }

  function rezSekmeAc() {
    buguneOrtalaAyarla(false);
    const ciz = () => tabloCiz();
    if (typeof requestIdleCallback === "function") {
      requestIdleCallback(ciz, { timeout: 600 });
    } else {
      setTimeout(ciz, 0);
    }
  }

  function tabloSekmesiAcikMi() {
    return document.getElementById("tab-rezervasyonlar")?.classList.contains("active");
  }

  let tabloIlkCizim = true;
  let sayfaIlkOrtala = true;

  function tabloCizPlanla() {
    if (!tabloSekmesiAcikMi()) return;
    clearTimeout(tabloTimer);
    if (tabloIlkCizim) {
      tabloIlkCizim = false;
      tabloCiz();
      return;
    }
    tabloTimer = setTimeout(tabloCiz, 50);
  }

  /** Daire × gün durum haritası — tablo çiziminde tekrarlı db sorgusunu önler */
  function daireGunHaritasi(db, daireId, basISO, bitISO) {
    const liste = db.rezervasyonlarListele(daireId);
    const cikisMap = Object.create(null);
    const girisMap = Object.create(null);
    liste.forEach((r) => {
      if (r.cikis >= basISO && r.cikis <= bitISO) {
        if (!cikisMap[r.cikis]) cikisMap[r.cikis] = [];
        cikisMap[r.cikis].push(r);
      }
      if (r.giris >= basISO && r.giris <= bitISO) {
        if (!girisMap[r.giris]) girisMap[r.giris] = [];
        girisMap[r.giris].push(r);
      }
    });
    const harita = Object.create(null);
    let t = basISO;
    while (t <= bitISO) {
      const cikisList = cikisMap[t] || [];
      const girisList = girisMap[t] || [];
      let sonuc = null;
      outer: for (let ci = 0; ci < cikisList.length; ci++) {
        for (let gi = 0; gi < girisList.length; gi++) {
          if (cikisList[ci].id !== girisList[gi].id) {
            sonuc = { tip: "turnover", cikis: cikisList[ci], giris: girisList[gi], rez: girisList[gi] };
            break outer;
          }
        }
      }
      if (!sonuc && cikisList.length) {
        sonuc = { tip: "checkout", rez: cikisList[0] };
      } else if (!sonuc && girisList.length) {
        sonuc = { tip: "checkin", rez: girisList[0] };
      } else if (!sonuc) {
        const konak = liste.find((r) => r.giris <= t && t < r.cikis);
        sonuc = konak ? { tip: "konak", rez: konak } : { tip: "bos", rez: null };
      }
      harita[t] = sonuc;
      t = db.gunEkleISO(t, 1);
    }
    return harita;
  }

  function gunHaritasiOlustur(db, daireler, basISO, bitISO) {
    const all = Object.create(null);
    daireler.forEach((d) => {
      all[d.id] = daireGunHaritasi(db, d.id, basISO, bitISO);
    });
    return all;
  }

  function ayinGunSayisi(y, m) { return new Date(y, m + 1, 0).getDate(); }

  function tarihGoster(isoStr) {
    const p = isoStr.split("-");
    return p[2] + "." + p[1] + "." + p[0];
  }

  function tarihGosterKisa(isoStr) {
    const p = isoStr.split("-");
    return p[2].padStart(2, "0") + "." + p[1].padStart(2, "0");
  }

  function gunAdi(isoStr) {
    return GUN_KISA[new Date(isoStr + "T12:00:00").getDay()];
  }

  function kaynakSimge(rez) {
    if (!rez || !rez.kaynakId) return "—";
    return window.APARTIM.db.musteriKaynagiSimge(rez.kaynakId);
  }

  function kaynakBaslik(rez) {
    if (!rez) return "";
    return window.APARTIM.db.musteriKaynagiGorunenAd(rez);
  }

  function kaynakSimgeHtml(rez) {
    const baslik = kaynakBaslik(rez);
    return '<span class="rez-ozet-kategori-simge" title="' + esc(baslik) + '">' +
      esc(kaynakSimge(rez)) + '</span>';
  }

  function daireBaslik(d) {
    return d.ad || d.id;
  }

  /** Özet tablo: alt kattan üste (kat 1 → 3) */
  function dairelerOzetSirasi(db) {
    const konumSira = { sol: 0, sag: 1, tek: 2 };
    return db.dairelerListele().slice().sort((a, b) => {
      const ka = a.kat || 0;
      const kb = b.kat || 0;
      if (ka !== kb) return ka - kb;
      const diff = (konumSira[a.konum] ?? 9) - (konumSira[b.konum] ?? 9);
      if (diff) return diff;
      return (a.sira || 0) - (b.sira || 0);
    });
  }

  function daireRenk(d, i) {
    return DAIRE_RENK[d.id] || DAIRE_RENK_YEDEK[i % DAIRE_RENK_YEDEK.length];
  }

  /** Önceden hesaplanmış haritadan gün durumu */
  function gunDurumuHarita(harita, daireId, tarih) {
    return harita[daireId]?.[tarih] || { tip: "bos", rez: null };
  }

  function ayAyiriciTr(y, m, colSpan) {
    const tr = document.createElement("tr");
    tr.className = "rez-ozet-ay-ayrac";
    tr.dataset.ay = String(m);
    const td = document.createElement("td");
    td.colSpan = colSpan;
    td.textContent = AY_ADLARI[m] + " " + y;
    td.style.background = "#1a2633";
    td.style.color = "#ffffff";
    td.style.fontWeight = "300";
    tr.appendChild(td);
    return tr;
  }

  /** Telefon / tablet / masaüstü — ekrana sığan oda sayısı genişliğe göre */
  function tabloGorunum(scrollGenislik) {
    const w = window.visualViewport?.width || window.innerWidth;
    const h = window.visualViewport?.height || window.innerHeight;
    const kisa = Math.min(w, h);
    const yatay =
      w > h ||
      window.matchMedia("(orientation: landscape)").matches ||
      (document.body.classList.contains("mobil-yatay-mod") && kisa <= 520);
    const dokunmatik =
      window.matchMedia("(pointer: coarse)").matches ||
      (navigator.maxTouchPoints || 0) > 1;

    let cihaz = "masaustu";
    if (kisa <= 520 || w < 720) cihaz = "telefon";
    else if (dokunmatik && kisa <= 900) cihaz = "tablet";

    if (cihaz === "masaustu") {
      return { cihaz, kompakt: false, yatay, odaHedef: 5, tarihPx: w >= 1200 ? 42 : 38 };
    }

    const tarihPx = cihaz === "tablet" ? 36 : 32;
    const genislik = Math.max(200, scrollGenislik || w);
    /* Her oda bloğu kendi tarih sütunuyla başlar */
    const minBlok = tarihPx + ODA_BLOK_KOMPAKT;
    const kullanilabilir = Math.max(80, genislik);
    const tavan = cihaz === "telefon" ? (yatay ? 3 : 2) : (yatay ? 5 : 3);

    let odaHedef = Math.floor(kullanilabilir / minBlok);
    if (odaHedef < 1) odaHedef = 1;
    if (odaHedef > tavan) odaHedef = tavan;

    return { cihaz, kompakt: true, yatay, odaHedef, tarihPx, minBlok };
  }

  function gSayiHtml(g) {
    const n = Number(g) || 0;
    const cls = "rez-ozet-g-sayi" + (n === 1 ? " rez-ozet-g-ilk" : "");
    return '<span class="' + cls + '">' + esc(String(n)) + "</span>";
  }

  /* Kompakt sütunlar sabit — ekran genişleyince Ad şişmesin */
  const GK_KOMPAKT = 18;  /* 15 → %20 (telefon/tablet); fark Ad'den */
  const FO_KOMPAKT = 58;   /* 10.000,00₺ */
  const AD_KOMPAKT = 104;  /* 110 − 2×3 (G+Kt büyütmesi) */
  const ODA_BLOK_KOMPAKT = 2 * GK_KOMPAKT + 2 * FO_KOMPAKT + AD_KOMPAKT; /* 256 */

  /** Oda bloğu: kompaktta G/Kt/Fyt/Odn/Ad sabit px (diğerlerine karışılmaz) */
  function odaSutunPaylari(odaBlokPx, kompakt) {
    if (kompakt) {
      return {
        g: GK_KOMPAKT,
        kt: GK_KOMPAKT,
        fyt: FO_KOMPAKT,
        odn: FO_KOMPAKT,
        ad: AD_KOMPAKT
      };
    }

    const blok = Math.max(50, Math.floor(Number(odaBlokPx) || 0));
    let gk = Math.max(11, Math.floor(blok * 0.11));
    let fo = Math.max(16, Math.floor(blok * 0.17));
    let ad = blok - 2 * gk - 2 * fo;
    if (ad <= fo) {
      fo = Math.max(12, Math.floor((blok - 2 * gk) / 3));
      ad = blok - 2 * gk - 2 * fo;
    }
    if (ad < 0) {
      gk = Math.max(8, Math.floor(blok / 8));
      fo = Math.max(10, Math.floor(blok / 5));
      ad = Math.max(0, blok - 2 * gk - 2 * fo);
    }
    return { g: gk, kt: gk, fyt: fo, odn: fo, ad };
  }

  function checkoutHucreleriEkle(tr, rez, tarih, renk, ioVurgu, daireId) {
    const bg = hucreBg(renk, ioVurgu);
    const odaId = daireId || rez?.daireId || "";
    const tdG = document.createElement("td");
    tdG.className = "rez-ozet-sayi rez-ozet-out-gun rez-ozet-bos rez-ozet-bos-gun" +
      (ioVurgu ? " rez-ozet-io-hucre" : "");
    tdG.style.background = bg;
    tdG.title = "Çıkış" + (rez?.misafirAdi ? ": " + rez.misafirAdi : "") +
      " · Yeni rezervasyon için diğer hücrelere tıklayın";
    tdG.textContent = "—";
    tr.appendChild(tdG);

    for (let i = 0; i < 4; i++) {
      const td = document.createElement("td");
      const kategori = i === 0;
      const ad = i === 3;
      td.className = (ad ? "rez-ozet-ad" : "rez-ozet-sayi") +
        (kategori ? " rez-ozet-kategori" : "") +
        (kategori ? " rez-ozet-bos" : " rez-ozet-bos rez-ozet-hucre-tik") +
        (ioVurgu ? " rez-ozet-io-hucre" : "");
      td.style.background = bg;
      if (!kategori) {
        td.dataset.daireId = odaId;
        td.dataset.tarih = tarih;
        td.title = "Yeni rezervasyon (çıkış günü)";
      }
      td.textContent = "—";
      tr.appendChild(td);
    }
  }

  /** Çakışan gün: yalnızca sarı vurgu — i/o simgesi yok, sütunlar korunur */
  function turnoverHucreleriEkle(tr, cikis, giris, tarih, renk) {
    const girisRid = rezIdAl(giris);
    const bg = hucreBg(renk, true);
    const det = konakDetay(giris, tarih);
    const fiyat = formatHucreFiyat(giris, det.prc, det.prcPb);
    const ad = det.misafir || "";
    const cikisAd = (cikis && cikis.misafirAdi) || "—";
    const girisAd = (giris && giris.misafirAdi) || "—";

    const tdG = document.createElement("td");
    tdG.className =
      "rez-ozet-sayi rez-ozet-g rez-ozet-turnover-hucre rez-ozet-turnover-bas rez-ozet-io-hucre";
    tdG.style.background = bg;
    tdG.title = "Çıkış: " + cikisAd + " → Giriş: " + girisAd;
    tdG.innerHTML = gSayiHtml(1);
    tr.appendChild(tdG);

    const tdKt = document.createElement("td");
    tdKt.className = "rez-ozet-kategori rez-ozet-turnover-hucre rez-ozet-io-hucre";
    tdKt.style.background = bg;
    tdKt.innerHTML = det.kategoriHtml;
    tr.appendChild(tdKt);

    const tdF = document.createElement("td");
    tdF.className = "rez-ozet-sayi rez-ozet-turnover-hucre rez-ozet-io-hucre";
    tdF.style.background = bg;
    tdF.textContent = fiyat;
    tr.appendChild(tdF);

    /* Giren misafirin Ödn hücresi — tek gecelik / son gece ödemesi burada girilir */
    const tdO = odnHucreTd(giris, tarih, renk, girisRid, true);
    tdO.classList.add("rez-ozet-turnover-hucre");
    tr.appendChild(tdO);

    const tdA = document.createElement("td");
    tdA.className =
      "rez-ozet-ad rez-ozet-turnover-hucre rez-ozet-turnover-son rez-ozet-tik rez-ozet-io-hucre";
    tdA.style.background = bg;
    if (girisRid) tdA.dataset.rezId = girisRid;
    tdA.textContent = ad;
    if (det.misafir) tdA.title = det.misafir;
    tr.appendChild(tdA);
  }

  function satirSiniflari(tarih, bugun, haftaSonu, ioGun) {
    let cls = "rez-ozet-tr";
    if (tarih === bugun) cls += " rez-ozet-bugun";
    if (haftaSonu === 0 || haftaSonu === 6) cls += " rez-ozet-haftasonu";
    if (ioGun) cls += " rez-ozet-io-gun";
    return cls;
  }

  function checkinHucreleriEkle(tr, rez, tarih, renk, ioVurgu) {
    const rid = rezIdAl(rez);
    const bg = hucreBg(renk, ioVurgu);
    checkinHucreler(rez, tarih).forEach((c, ci) => {
      const td = hucreTdOlustur(
        c, rez, tarih, bg, rid, ci === 4 ? (rez.misafirAdi || "") : "", ioVurgu
      );
      tr.appendChild(td);
    });
  }

  function konakHucreleriEkle(tr, rez, tarih, renk) {
    const det = konakDetay(rez, tarih);
    const rid = rezIdAl(rez);
    [
      { cls: "rez-ozet-sayi rez-ozet-g", html: gSayiHtml(det.g) },
      { cls: "rez-ozet-kategori", html: det.kategoriHtml },
      { cls: "rez-ozet-sayi", txt: formatHucreFiyat(rez, det.prc, det.prcPb) },
      { type: "odn" },
      { cls: "rez-ozet-ad", txt: det.misafir || "" }
    ].forEach((c, ci) => {
      const td = hucreTdOlustur(
        c, rez, tarih, renk, rid, ci === 4 ? (det.misafir || "") : ""
      );
      tr.appendChild(td);
    });
  }

  function bosHucreleriEkle(tr, daireId, tarih, renk) {
    for (let i = 0; i < 5; i++) {
      const td = document.createElement("td");
      td.style.background = renk;
      if (i === 0) {
        /* G sütunu: tıklayınca rezervasyon açılmaz */
        td.className = "rez-ozet-bos rez-ozet-bos-gun rez-ozet-g";
      } else if (i === 1) {
        /* Kt sütunu: tıklayınca rezervasyon açılmaz */
        td.className = "rez-ozet-bos rez-ozet-kategori";
      } else {
        td.className = "rez-ozet-bos rez-ozet-hucre-tik";
        td.dataset.daireId = daireId;
        td.dataset.tarih = tarih;
        td.title = "Yeni rezervasyon";
      }
      tr.appendChild(td);
    }
  }

  function hucreBg(renk, ioVurgu) {
    return ioVurgu ? IO_HUCRE_RENK : renk;
  }

  function tarihTdOlustur(tarih, yapiskan) {
    const tdTarih = document.createElement("td");
    const kisa = tarihGosterKisa(tarih);
    const ad = gunAdi(tarih);
    tdTarih.className = "rez-ozet-tarih" + (yapiskan ? " rez-ozet-tarih-yapiskan" : " rez-ozet-tarih-kisa");
    tdTarih.dataset.tarih = tarih;
    tdTarih.title = kisa + " " + ad;
    tdTarih.innerHTML = yapiskan
      ? '<span class="rez-ozet-tarih-gun">' + kisa + "</span>" +
        '<span class="rez-ozet-gun-ad">' + ad + "</span>"
      : '<span class="rez-ozet-tarih-gun">' + kisa + "</span>";
    return tdTarih;
  }

  function daireHucreleriTekSatir(tr, d, h, tarih, renk) {
    if (h.tip === "turnover") {
      turnoverHucreleriEkle(tr, h.cikis, h.giris, tarih, renk);
      return;
    }
    if (h.tip === "checkin") {
      checkinHucreleriEkle(tr, h.rez, tarih, renk, true);
      return;
    }
    if (h.tip === "checkout") {
      checkoutHucreleriEkle(tr, h.rez, tarih, renk, false, d.id);
      return;
    }
    if (h.tip === "konak") {
      konakHucreleriEkle(tr, h.rez, tarih, renk);
      return;
    }
    bosHucreleriEkle(tr, d.id, tarih, renk);
  }

  function satirlarOlustur(tarih, y, m, g, daireler, harita, bugun) {
    const haftaSonu = new Date(y, m, g).getDay();
    const ioGun = daireler.some((d) => {
      const tip = gunDurumuHarita(harita, d.id, tarih).tip;
      return tip === "checkin" || tip === "turnover";
    });
    const sinif = satirSiniflari(tarih, bugun, haftaSonu, ioGun);
    const secili = durum.seciliTarih === tarih;

    const tr = document.createElement("tr");
    tr.className = sinif;
    tr.dataset.tarih = tarih;
    if (secili) tr.classList.add("rez-ozet-satir-secili");
    daireler.forEach((d, di) => {
      tr.appendChild(tarihTdOlustur(tarih, di === 0));
      const h = gunDurumuHarita(harita, d.id, tarih);
      daireHucreleriTekSatir(tr, d, h, tarih, daireRenk(d, di));
    });
    return [tr];
  }

  function checkinHucreler(rez, tarih) {
    const det = konakDetay(rez, tarih);
    return [
      { cls: "rez-ozet-sayi rez-ozet-g", html: gSayiHtml(1) },
      { cls: "rez-ozet-kategori", html: det.kategoriHtml },
      { cls: "rez-ozet-sayi", txt: formatHucreFiyat(rez, det.prc, det.prcPb) },
      { type: "odn" },
      { cls: "rez-ozet-ad", txt: det.misafir || "" }
    ];
  }

  function konakDetay(rez, tarih) {
    const db = window.APARTIM.db;
    const g = db.geceSayisi(rez.giris, tarih) + 1;
    const geceKayit = db.rezervasyonGeceKaydi
      ? db.rezervasyonGeceKaydi(rez, g)
      : { tutar: db.rezervasyonGeceUcreti(rez, g), pb: rezPb(rez) };
    const prc = geceKayit.tutar;
    const prcPb = geceKayit.pb || rezPb(rez);
    const odenenInfo = db.rezervasyonOdenenGosterim(rez, tarih);
    return {
      g,
      kategoriHtml: kaynakSimgeHtml(rez),
      prc,
      prcPb,
      odenenInfo,
      misafir: rez.misafirAdi
    };
  }

  /** Ara geceler: günlük tahsilat tutarı görünmez, eksik hücredeki gibi tire. */
  function odnAraGeceYaz(td) {
    td.textContent = "—";
    td.title = "Tahsilat girmek için tıklayın";
    delete td.dataset.yontem;
  }

  function odnHucreTd(rez, tarih, renk, rid, ioVurgu) {
    const db = window.APARTIM.db;
    const info = db.rezervasyonOdenenGosterim(rez, tarih);
    const sonGece = rezSonGeceMi(rez, tarih);
    const td = document.createElement("td");
    td.className = "rez-ozet-sayi rez-ozet-odenen bos" +
      (sonGece ? " rez-ozet-out-kalan-hucre" : "") +
      (ioVurgu ? " rez-ozet-io-hucre" : "");
    td.style.background = hucreBg(renk, ioVurgu);
    if (rid) td.dataset.rezId = rid;
    td.dataset.tarih = tarih;
    /* Son gece: Kalan veya Tamam. Ara gecelerde tutar yazılmaz. */
    if (sonGece) {
      td.innerHTML = rezOutKalanHucreIcerik(rez);
      td.title = "Toplam − tahsilat · Tahsilat girmek için tıklayın";
      if (rez.tahsilatTamamlandi) td.classList.add("rez-ozet-tahsilat-tamam-hucre");
      if (info.manuel) td.dataset.yontem = info.yontem;
    } else {
      odnAraGeceYaz(td);
    }
    return td;
  }

  function hucreTiklenebilirMi(c) {
    if (!c || c.type === "odn") return false;
    return (c.cls || "").indexOf("rez-ozet-ad") >= 0;
  }

  function hucreTdOlustur(c, rez, tarih, renk, rid, misafirBaslik, ioVurgu) {
    if (c.type === "odn") return odnHucreTd(rez, tarih, renk, rid, ioVurgu);
    const td = document.createElement("td");
    const tik = hucreTiklenebilirMi(c);
    td.className = c.cls + (tik ? " rez-ozet-tik" : "") +
      (ioVurgu ? " rez-ozet-io-hucre" : "");
    td.style.background = hucreBg(renk, ioVurgu);
    if (rid && tik) td.dataset.rezId = rid;
    if (c.html) td.innerHTML = c.html;
    else {
      td.textContent = c.txt;
      if (misafirBaslik) td.title = misafirBaslik;
    }
    return td;
  }

  function esc(s) {
    return String(s || "").replace(/[&<>"]/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]));
  }

  function rezIdAl(rez) {
    if (window.APARTIM.rezervasyon?.rezIdAl) {
      return window.APARTIM.rezervasyon.rezIdAl(rez);
    }
    return rez?.id || "";
  }

  function rezAcYeni(daireId, tarih) {
    if (!window.APARTIM.rezervasyon) {
      window.APARTIM.toast("Rezervasyon modülü yüklenemedi", "hata");
      return;
    }
    window.APARTIM.rezervasyon.yeni({ daireId, girisOnseci: tarih });
    durum.seciliTarih = tarih;
  }

  let odemeDuzenleDurum = null;

  function odemeModal() { return document.getElementById("modal-odeme"); }

  function odemeModalAc() {
    tamEkranaModallariTasi(tamEkranAcikMi());
    document.getElementById("modal-rez")?.classList.add("hidden");
    const modal = odemeModal();
    if (!modal) return null;
    modal.classList.remove("hidden");
    window.APARTIM.app?.modalAcikGuncelle?.();
    return modal;
  }

  function odemeModalKapat() {
    odemeModal()?.classList.add("hidden");
    odemeDuzenleDurum = null;
    window.APARTIM.app?.modalAcikGuncelle?.();
  }

  function rezCikisKalanHucreleriYenile(rezId, rez) {
    if (!rezId || !rez) return;
    document.querySelectorAll('td.rez-ozet-out-kalan-hucre[data-rez-id="' + rezId + '"]')
      .forEach((td) => {
        td.innerHTML = rezOutKalanHucreIcerik(rez);
        td.classList.toggle("rez-ozet-tahsilat-tamam-hucre", !!rez.tahsilatTamamlandi);
      });
  }

  function odenenHucreyiYenile(hucre, rez) {
    const db = window.APARTIM.db;
    const tarih = hucre.dataset.tarih;
    if (!db || !tarih) return;
    const info = db.rezervasyonOdenenGosterim(rez, tarih);
    const sonGece = rezSonGeceMi(rez, tarih);
    hucre.classList.remove("manuel");
    hucre.classList.add("bos");
    hucre.classList.toggle("rez-ozet-out-kalan-hucre", sonGece);
    hucre.classList.toggle("rez-ozet-tahsilat-tamam-hucre", !!(rez.tahsilatTamamlandi && sonGece));
    if (sonGece) {
      hucre.innerHTML = rezOutKalanHucreIcerik(rez);
      hucre.title = "Toplam − tahsilat · Tahsilat girmek için tıklayın";
      if (info.manuel) hucre.dataset.yontem = info.yontem;
      else delete hucre.dataset.yontem;
    } else {
      odnAraGeceYaz(hucre);
    }
  }

  function tahsilatKurUsd() {
    return window.APARTIM.para?.kurlariGetir()?.USD || 0;
  }

  function tahsilatSeciliTarih() {
    const t = document.getElementById("odeme-tarih")?.value || "";
    return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : "";
  }

  let tahsilatCeviriciKilit = false;

  function tahsilatCeviriciTemizle() {
    const tl = document.getElementById("odeme-cevir-tl");
    const usd = document.getElementById("odeme-cevir-usd");
    if (tl) tl.value = "";
    if (usd) usd.value = "";
  }

  function tahsilatCeviriciYuvarla(n) {
    return Math.round(Number(n) * 100) / 100;
  }

  function tahsilatCeviriciYaz(el, n) {
    if (!el) return;
    if (!Number.isFinite(n) || n <= 0) {
      el.value = "";
      return;
    }
    el.value = String(tahsilatCeviriciYuvarla(n)).replace(".", ",");
  }

  function tahsilatCeviriciGuncelle(kaynak) {
    if (tahsilatCeviriciKilit) return;
    const kur = tahsilatKurUsd();
    if (!(kur > 0)) return;
    const tlEl = document.getElementById("odeme-cevir-tl");
    const usdEl = document.getElementById("odeme-cevir-usd");
    if (!tlEl || !usdEl) return;
    tahsilatCeviriciKilit = true;
    try {
      if (kaynak === "tl") {
        const ham = tlEl.value.trim();
        if (ham === "") {
          usdEl.value = "";
          return;
        }
        const tl = window.APARTIM.para.tutarOku(ham);
        if (!Number.isFinite(tl) || tl < 0) return;
        tahsilatCeviriciYaz(usdEl, tl / kur);
      } else if (kaynak === "usd") {
        const ham = usdEl.value.trim();
        if (ham === "") {
          tlEl.value = "";
          return;
        }
        const usd = window.APARTIM.para.tutarOku(ham);
        if (!Number.isFinite(usd) || usd < 0) return;
        tahsilatCeviriciYaz(tlEl, usd * kur);
      }
    } finally {
      tahsilatCeviriciKilit = false;
    }
  }

  function tahsilatCeviriciTakas() {
    const tlEl = document.getElementById("odeme-cevir-tl");
    const usdEl = document.getElementById("odeme-cevir-usd");
    if (!tlEl || !usdEl) return;
    const a = tlEl.value;
    tlEl.value = usdEl.value;
    usdEl.value = a;
    /* Takas sonrası TL kaynağı varsay: USD'yi kur ile yeniden hesapla */
    if (tlEl.value.trim() !== "") tahsilatCeviriciGuncelle("tl");
    else if (usdEl.value.trim() !== "") tahsilatCeviriciGuncelle("usd");
  }

  function tahsilatGirisOku() {
    const tlHam = document.getElementById("odeme-tutar-tl")?.value?.trim() || "";
    const usdHam = document.getElementById("odeme-tutar-usd")?.value?.trim() || "";
    const tl = tlHam === "" ? 0 : window.APARTIM.para.tutarOku(tlHam);
    const usd = usdHam === "" ? 0 : window.APARTIM.para.tutarOku(usdHam);
    return { tlHam, usdHam, tl, usd };
  }

  /** Tutarı yazma alanının beklediği biçimde (virgül, 2 basamak). */
  function tahsilatGirisMetni(n) {
    const y = Math.round(Math.abs(Number(n) || 0) * 100) / 100;
    return y.toFixed(2).replace(".", ",");
  }

  const tahsilatAktarZaman = {};

  function tahsilatAktarBayrakTemizle() {
    ["odeme-tutar-tl", "odeme-tutar-usd"].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      delete el.dataset.aktarildi;
      el.classList.remove("tahsilat-aktarildi");
      clearTimeout(tahsilatAktarZaman[id]);
    });
  }

  function tahsilatAlanVurgula(el) {
    if (!el?.id) return;
    el.classList.add("tahsilat-aktarildi");
    clearTimeout(tahsilatAktarZaman[el.id]);
    tahsilatAktarZaman[el.id] = setTimeout(() => {
      el.classList.remove("tahsilat-aktarildi");
    }, 900);
  }

  /**
   * Özet tutarını ilgili yazma alanına koyar.
   * Az önce dokunarak doldurulmuş diğer para birimini siler; elle yazılanı bırakır.
   */
  function tahsilatTutariAlanaYaz(pb, tutarHam) {
    const tutar = Number(tutarHam);
    if (!Number.isFinite(tutar) || tutar <= 0) return;
    const tlEl = document.getElementById("odeme-tutar-tl");
    const usdEl = document.getElementById("odeme-tutar-usd");
    const hedef = pb === "USD" ? usdEl : tlEl;
    const diger = pb === "USD" ? tlEl : usdEl;
    if (!hedef) return;
    hedef.value = tahsilatGirisMetni(tutar);
    hedef.dataset.aktarildi = "1";
    if (diger?.dataset.aktarildi === "1") {
      diger.value = "";
      delete diger.dataset.aktarildi;
      diger.classList.remove("tahsilat-aktarildi");
    }
    tahsilatAlanVurgula(hedef);
    tahsilatKalanOnizle();
  }

  function tahsilatOzetCiz(rez) {
    const db = window.APARTIM.db;
    const para = window.APARTIM.para;
    const ozet = document.getElementById("odeme-modal-ozet");
    if (!db || !rez || !ozet) return;
    /* Borç konaklama para biriminde. Dolar tahsilatı dolarla kapanır;
       lira satırı aynı bakiyenin tek kurdaki karşılığıdır. */
    const bakiye = db.rezervasyonBakiye
      ? db.rezervasyonBakiye(rez)
      : null;
    const toplamTl = bakiye ? bakiye.toplamTl : db.rezervasyonToplamTl(rez);
    const odenenTl = bakiye ? bakiye.odenenTl : db.rezervasyonOdenenToplamTl(rez);
    const bakiyeTl = bakiye ? bakiye.kalanTl : db.rezervasyonKalanTl(rez);
    const usdToplam = bakiye ? bakiye.toplamUsd : toplamTl;
    const usdOdenen = bakiye ? bakiye.odenenUsd : odenenTl;
    const usdBakiyeHam = bakiye ? bakiye.kalanUsd : bakiyeTl;
    /* Tamamlandı olsa bile gerçek kalan/fazla göster (0'a zorlama) */
    const fazlaMi = (bakiye ? bakiye.kalan : bakiyeTl) < -0.009;
    const bakiyeEtiket = fazlaMi ? "Fazla" : "Kalan";
    const bakiyeAbsTl = Math.abs(bakiyeTl);
    const usdBakiye = Math.abs(usdBakiyeHam);
    const yazUsd = (m) => para ? para.formatTutar(m, "USD") : (fmt(m) + " $");
    const yazTl = (m) => para ? para.formatTutar(m, "TL") : (fmt(m) + " ₺");
    /* Toplam ve Kalan tutarları düğme: dokununca aynı para biriminin alanına yazılır */
    const hucre = (etiket, tutar, tlMi, ekstraCls, aktarTutar) => {
      const cls = [tlMi ? "tl" : "", ekstraCls || ""].filter(Boolean).join(" ");
      const attr = cls ? ' class="' + cls + '"' : "";
      const pb = tlMi ? "TL" : "USD";
      const aktar = Math.round((Number(aktarTutar) || 0) * 100) / 100;
      let deger;
      if (aktar > 0.009) {
        const btnCls = ["tahsilat-ozet-aktar", tlMi ? "tl" : ""].filter(Boolean).join(" ");
        deger =
          '<button type="button" class="' + btnCls + '"' +
          ' data-aktar-pb="' + pb + '"' +
          ' data-aktar-tutar="' + String(aktar) + '"' +
          ' title="' + pb + ' alanına yaz"' +
          ' aria-label="' + esc(etiket + " " + tutar + " — " + pb + " alanına yaz") + '">' +
          esc(tutar) + "</button>";
      } else {
        deger = "<span" + attr + ">" + esc(tutar) + "</span>";
      }
      return "<b" + attr + ">" + esc(etiket) + "</b>" + deger;
    };
    const bakiyeCls = fazlaMi ? "tahsilat-ozet-fazla" : "";
    ozet.innerHTML =
      '<div class="tahsilat-ozet-grid">' +
        hucre("Toplam", yazUsd(usdToplam), false, "", usdToplam) +
        hucre("Ödenen", yazUsd(usdOdenen), false) +
        hucre(bakiyeEtiket, yazUsd(usdBakiye), false, bakiyeCls, fazlaMi ? 0 : usdBakiye) +
        hucre("Toplam", yazTl(toplamTl), true, "", toplamTl) +
        hucre("Ödenen", yazTl(odenenTl), true) +
        hucre(bakiyeEtiket, yazTl(bakiyeAbsTl), true, bakiyeCls, fazlaMi ? 0 : bakiyeAbsTl) +
      "</div>" +
      '<p class="tahsilat-ozet-ipucu">Toplam ya da kalana dokunun, alana yazılsın</p>';
  }

  function tahsilatGecmisCiz(rez) {
    const wrap = document.getElementById("odeme-gecmis");
    if (!wrap) return;
    const db = window.APARTIM.db;
    const liste = db?.rezervasyonOdenenListe?.(rez) || [];
    const seciliId = odemeDuzenleDurum?.odemeId || "";
    if (!liste.length) {
      wrap.innerHTML = '<div class="tahsilat-gecmis-bos">Henüz tahsilat yok</div>';
      return;
    }
    wrap.innerHTML = liste.map((k) => {
      const tutar = odenenHucreGoster(rez, Object.assign({ manuel: true }, k));
      const aktif = k.id && k.id === seciliId ? " aktif" : "";
      const not = String(k.not || "").trim();
      const orta =
        esc(odenenYontemAd(k.yontem)) +
        (k.giren ? ' <span class="tahsilat-gecmis-not">· ' + esc(k.giren) + "</span>" : "") +
        (not ? ' <span class="tahsilat-gecmis-not">· ' + esc(not) + "</span>" : "");
      return (
        '<button type="button" class="tahsilat-gecmis-satir' + aktif +
          '" data-tahsilat-tarih="' + esc(k.tarih) +
          '" data-tahsilat-id="' + esc(k.id || "") + '"' +
          (not ? ' title="' + esc(odenenYontemAd(k.yontem) + " · " + not) + '"' : "") + ">" +
          '<span class="tahsilat-gecmis-tarih">' + esc(tarihGoster(k.tarih)) + "</span>" +
          '<span class="tahsilat-gecmis-orta">' + orta + "</span>" +
          '<span class="tahsilat-gecmis-tutar">' + esc(tutar) + "</span>" +
        "</button>"
      );
    }).join("");
  }

  /** Yeni tahsilatta kalem: Booking kategorisi Booking, diğerleri Nakit. */
  function tahsilatVarsayilanYontem(rez) {
    const id = String(rez?.kaynakId || "").toLowerCase();
    if (id === "booking") return "booking";
    const ad = String(
      window.APARTIM.db?.musteriKaynagiGorunenAd?.(rez) || ""
    ).trim().toLocaleLowerCase("tr-TR");
    return ad === "booking" ? "booking" : "kasa";
  }

  function tahsilatFormaYukle(rez, tarih, odemeId) {
    const db = window.APARTIM.db;
    if (!db || !rez || !tarih) return;
    const kayit = odemeId ? db.rezervasyonOdenenKayitGetir?.(rez, odemeId) : null;
    const info = kayit || { manuel: false };
    const pb = rezPb(rez);
    const inpTl = document.getElementById("odeme-tutar-tl");
    const inpUsd = document.getElementById("odeme-tutar-usd");
    const sel = document.getElementById("odeme-yontem");
    const tarihInp = document.getElementById("odeme-tarih");
    if (tarihInp) tarihInp.value = kayit?.tarih || tarih;
    if (odemeDuzenleDurum) {
      odemeDuzenleDurum.tarih = kayit?.tarih || tarih;
      odemeDuzenleDurum.odemeId = kayit?.id || null;
    }

    let tlVal = 0;
    let usdVal = 0;
    if (info.manuel || kayit) {
      if ((info.tutarTl || 0) > 0 || (info.tutarUsd || 0) > 0) {
        tlVal = info.tutarTl || 0;
        usdVal = info.tutarUsd || 0;
      } else if (info.tutar > 0) {
        /* Eski tek tutarlı kayıt rezervasyonun birimindedir; EUR ise TL karşılığı yazılır */
        const kayitPb = info.tutarBirim === "TL"
          ? "TL"
          : (window.APARTIM.para?.rezParaBirimi(rez) || pb);
        if (kayitPb === "USD") usdVal = info.tutar;
        else if (kayitPb === "EUR" && pb === "TL") tlVal = info.tutarPb;
        else tlVal = info.tutar;
      }
    }
    tahsilatCeviriciYaz(inpTl, tlVal);
    tahsilatCeviriciYaz(inpUsd, usdVal);
    tahsilatAktarBayrakTemizle();
    if (sel) {
      const y = info.yontem === "elden"
        ? "kasa"
        : (info.yontem || tahsilatVarsayilanYontem(rez));
      if (window.APARTIM.db?.odemeYontemSelectDoldur) {
        window.APARTIM.db.odemeYontemSelectDoldur(sel, y);
      } else {
        sel.value = y;
      }
    }
    const notInp = document.getElementById("odeme-not");
    if (notInp) notInp.value = info.not || "";
    tahsilatOzetCiz(rez);
    tahsilatGecmisCiz(rez);
    tahsilatKalanOnizle();
  }

  function tahsilatFormuTemizleYeni(rez, tarihZorla) {
    const bugun = window.APARTIM.db?.bugunISO?.() || "";
    const tarihInp = document.getElementById("odeme-tarih");
    const hedef = tarihZorla || bugun || (rez?.giris || "");
    if (tarihInp) tarihInp.value = hedef;
    if (odemeDuzenleDurum) {
      odemeDuzenleDurum.tarih = hedef;
      odemeDuzenleDurum.odemeId = null;
    }
    document.getElementById("odeme-tutar-tl").value = "";
    document.getElementById("odeme-tutar-usd").value = "";
    tahsilatAktarBayrakTemizle();
    const yontemSel = document.getElementById("odeme-yontem");
    const varsayilanYontem = tahsilatVarsayilanYontem(rez);
    if (window.APARTIM.db?.odemeYontemSelectDoldur) {
      window.APARTIM.db.odemeYontemSelectDoldur(yontemSel, varsayilanYontem);
    } else if (yontemSel) {
      yontemSel.value = varsayilanYontem;
    }
    const notInp = document.getElementById("odeme-not");
    if (notInp) notInp.value = "";
    tahsilatCeviriciTemizle();
    tahsilatOzetCiz(rez);
    tahsilatGecmisCiz(rez);
    tahsilatKalanOnizle();
  }

  function tahsilatKalanOnizle() {
    const ctx = odemeDuzenleDurum;
    const el = document.getElementById("odeme-modal-kalan");
    if (!ctx || !el) return;
    const db = window.APARTIM.db;
    const rez = db?.durum.rezervasyonlar[ctx.rezId];
    if (!db || !rez) return;

    const para = window.APARTIM.para;
    const { tl, usd } = tahsilatGirisOku();
    const tlSafe = Number.isFinite(tl) && tl > 0 ? tl : 0;
    const usdSafe = Number.isFinite(usd) && usd > 0 ? usd : 0;
    /* Yeni satır günün kuruyla; düzenlenen satır kendi kayıtlı kuruyla. */
    let kurGiris = tahsilatKurUsd();
    if (ctx.odemeId && db.rezervasyonOdenenKayitGetir) {
      const eskiKur = Number(db.rezervasyonOdenenKayitGetir(rez, ctx.odemeId)?.kurUsd);
      if (eskiKur > 0) kurGiris = eskiKur;
    }

    const bakiye = db.rezervasyonBakiye
      ? db.rezervasyonBakiye(rez, {
          haricId: ctx.odemeId || "",
          tutarTl: tlSafe,
          tutarUsd: usdSafe,
          kurUsd: kurGiris
        })
      : null;
    const pb = bakiye?.fiyatPb === "USD" ? "USD" : "TL";
    const kalanPb = bakiye
      ? (pb === "USD" ? bakiye.kalanUsd : bakiye.kalanTl)
      : 0;
    const kalanTl = bakiye ? bakiye.kalanTl : 0;
    const esik = pb === "USD" ? 0.01 : 0.5;
    const tamam = !!document.getElementById("tahsilat-tamamla")?.checked;
    const ok = ' <span class="rez-ozet-tahsilat-ok" aria-hidden="true">✓</span>';
    const yaz = (m) => para ? para.formatTutar(m, pb) : (fmt(m) + " " + pb);
    const yazTl = (m) => para ? para.formatTutar(Math.abs(m), "TL") : (fmt(Math.abs(m)) + " ₺");
    const tlParantez = (mPb, mTl) =>
      pb !== "TL" ? ' <span class="tahsilat-kalan-tl">(' + esc(yazTl(mTl)) + ")</span>" : "";

    /* Tamamlandı işaretli olsa bile kalan/fazla tutarı her zaman yazılır */
    if (kalanPb < -esik) {
      el.innerHTML = "Fazla " + esc(yaz(-kalanPb)) + tlParantez(-kalanPb, -kalanTl) + (tamam ? ok : "");
      el.className = "tahsilat-kalan tahsilat-kalan-fazla";
      el.title = tamam ? "Fazla ödeme · tahsilat tamamlandı" : "Fazla ödeme";
    } else if (kalanPb > esik) {
      el.innerHTML =
        esc(yaz(kalanPb)) +
        tlParantez(kalanPb, kalanTl) +
        (tamam ? ok : "");
      el.className = "tahsilat-kalan" + (tamam ? " tahsilat-kalan-tamam" : "");
      el.title = tamam
        ? "Kalan tutar · tahsilat tamamlandı"
        : "Kalan";
    } else {
      el.innerHTML = esc(yaz(0)) + tlParantez(0, 0) + (tamam ? ok : "");
      el.className = "tahsilat-kalan tahsilat-kalan-tamam";
      el.title = tamam ? "Tahsilat tamam" : "Kalan";
    }
  }

  function odenenHucreDuzenle(hucre) {
    const rezId = hucre.dataset.rezId;
    const tarih = hucre.dataset.tarih;
    if (!rezId || !tarih) {
      window.APARTIM.toast?.("Tahsilat hücresi tanınmadı", "uyari");
      return;
    }
    durum.seciliTarih = tarih;

    const db = window.APARTIM.db;
    const rez = db?.durum.rezervasyonlar[rezId];
    if (!rez) {
      window.APARTIM.toast?.("Rezervasyon bulunamadı", "uyari");
      return;
    }

    const modal = odemeModalAc();
    if (!modal) {
      window.APARTIM.toast?.("Tahsilat formu yüklenemedi", "hata");
      return;
    }

    odemeDuzenleDurum = { rezId, tarih, hucre, odemeId: null };

    const para = window.APARTIM.para;
    const pb = rezPb(rez);
    const kur = tahsilatKurUsd();
    const baslik = document.getElementById("odeme-modal-baslik");
    const aciklama = document.getElementById("odeme-modal-aciklama");
    const kurEl = document.getElementById("odeme-kur-bilgi");
    const chk = document.getElementById("tahsilat-tamamla");

    if (baslik) {
      baslik.textContent = "Tahsilat — " + (rez.misafirAdi || "Misafir");
    }
    if (aciklama) {
      const toplamG = db.rezervasyonToplamGosterim
        ? db.rezervasyonToplamGosterim(rez)
        : db.rezervasyonToplamTutar(rez);
      aciklama.textContent = "Konaklama: " + formatPb(rez, toplamG) +
        " · Para birimi: " + pb;
    }
    if (kurEl) {
      kurEl.textContent = "1$ = " +
        (para ? para.formatKur(kur) : String(kur)) + "₺";
    }
    if (chk) chk.checked = !!rez.tahsilatTamamlandi;
    tahsilatCeviriciTemizle();

    /* Hücreden açılış: yeni tahsilat (aynı güne ekleme); düzeltme geçmişten */
    tahsilatFormuTemizleYeni(rez, tarih);
    setTimeout(() => {
      const hedef = document.getElementById("odeme-tutar-tl") ||
        document.getElementById("odeme-tutar-usd");
      hedef?.focus({ preventScroll: true });
      hedef?.select?.();
    }, 80);
  }

  async function odemeModalKaydet(temizle) {
    const ctx = odemeDuzenleDurum;
    /* Çift dokunuş aynı tahsilatı iki kez yazmasın */
    if (!ctx || ctx.kaydediliyor) return;
    const db = window.APARTIM.db;
    const rez = db?.durum.rezervasyonlar[ctx.rezId];
    if (!db || !rez) return odemeModalKapat();

    const tarih = tahsilatSeciliTarih();
    if (!tarih) {
      window.APARTIM.toast("Tarih seçin", "uyari");
      return;
    }
    ctx.tarih = tarih;

    const tamamla = !!document.getElementById("tahsilat-tamamla")?.checked;
    const oncekiTamam = !!rez.tahsilatTamamlandi;
    let kayit = null;

    if (!temizle) {
      const { tlHam, usdHam, tl, usd } = tahsilatGirisOku();
      if (tlHam !== "" && (!Number.isFinite(tl) || tl < 0)) {
        window.APARTIM.toast("Geçerli bir TL tutarı girin", "uyari");
        return;
      }
      if (usdHam !== "" && (!Number.isFinite(usd) || usd < 0)) {
        window.APARTIM.toast("Geçerli bir USD tutarı girin", "uyari");
        return;
      }
      const tlSafe = Number.isFinite(tl) && tl > 0 ? tl : 0;
      const usdSafe = Number.isFinite(usd) && usd > 0 ? usd : 0;
      /* Tutar yoksa: yalnızca tamamla tiki değiştiyse kaydet (kaldırma dahil) */
      if (tlSafe <= 0 && usdSafe <= 0 && tamamla === oncekiTamam) {
        window.APARTIM.toast("Tutar girin, tamamla seçin veya Temizle kullanın", "uyari");
        return;
      }
      if (tlSafe > 0 || usdSafe > 0) {
        const not = String(document.getElementById("odeme-not")?.value || "")
          .trim()
          .slice(0, 200);
        /* Düzenlenen tahsilat alındığı günün kurunu korur */
        const eskiKur = ctx.odemeId
          ? Number(db.rezervasyonOdenenKayitGetir(rez, ctx.odemeId)?.kurUsd)
          : 0;
        kayit = {
          tutarTl: tlSafe > 0 ? tlSafe : undefined,
          tutarUsd: usdSafe > 0 ? usdSafe : undefined,
          kurUsd: eskiKur > 0 ? eskiKur : tahsilatKurUsd(),
          yontem: document.getElementById("odeme-yontem")?.value || "kasa"
        };
        if (not) kayit.not = not;
      }
    }

    try {
      ctx.kaydediliyor = true;
      const ekstra = {
        tahsilatTamamlandi: temizle ? false : tamamla,
        odemeId: ctx.odemeId || undefined
      };
      if (temizle) {
        if (!ctx.odemeId) {
          window.APARTIM.toast("Silmek için geçmişten bir tahsilat seçin", "uyari");
          return;
        }
        await db.rezervasyonOdenenHucreKaydet(ctx.rezId, tarih, null, ekstra);
      } else if (kayit) {
        await db.rezervasyonOdenenHucreKaydet(ctx.rezId, tarih, kayit, ekstra);
      } else {
        await db.rezervasyonGuncelle(ctx.rezId, { tahsilatTamamlandi: tamamla });
      }
      const guncel = db.durum.rezervasyonlar[ctx.rezId] || rez;
      if (ctx.hucre?.isConnected) odenenHucreyiYenile(ctx.hucre, guncel);
      document.querySelectorAll('.rez-ozet-odenen[data-rez-id="' + ctx.rezId + '"]').forEach((td) => {
        odenenHucreyiYenile(td, guncel);
      });
      rezCikisKalanHucreleriYenile(ctx.rezId, guncel);

      /* Kayıt sonrası ekran açık kalır; çarpı / İptal ile kapatılır.
         Bu arada başka rezervasyonun formu açıldıysa ona dokunma. */
      if (odemeDuzenleDurum === ctx) {
        tahsilatFormuTemizleYeni(guncel, tarih);
        const chk = document.getElementById("tahsilat-tamamla");
        if (chk) chk.checked = !!guncel.tahsilatTamamlandi;
      }
      if (temizle) {
        window.APARTIM.toast?.("Tahsilat silindi", "basari");
      } else {
        window.APARTIM.toast?.(
          tamamla ? "Tahsilat tamamlandı" : "Tahsilat kaydedildi",
          "basari"
        );
      }
      if (document.getElementById("tab-tahsilat")?.classList.contains("active")) {
        window.APARTIM.tahsilat?.ciz?.();
      }
    } catch (err) {
      window.APARTIM.toast(err.message || "Kaydedilemedi", "hata");
    } finally {
      ctx.kaydediliyor = false;
    }
  }

  function odemeModalBagla() {
    document.getElementById("odeme-modal-kaydet")?.addEventListener("click", () => odemeModalKaydet(false));
    document.getElementById("odeme-modal-temizle")?.addEventListener("click", () => odemeModalKaydet(true));
    document.getElementById("odeme-modal-iptal")?.addEventListener("click", odemeModalKapat);
    document.getElementById("odeme-modal-close")?.addEventListener("click", odemeModalKapat);
    odemeModal()?.addEventListener("click", (ev) => {
      /* Yalnızca doğrudan karartmaya tıklanınca kapat (içerik yeniden çizilince bubble ile kapanmasın) */
      if (ev.target !== ev.currentTarget) return;
      odemeModalKapat();
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key !== "Escape") return;
      const m = odemeModal();
      if (m && !m.classList.contains("hidden")) odemeModalKapat();
    });
    document.getElementById("odeme-modal-ozet")?.addEventListener("click", (e) => {
      const btn = e.target.closest?.("[data-aktar-pb]");
      if (!btn) return;
      e.preventDefault();
      tahsilatTutariAlanaYaz(btn.dataset.aktarPb, btn.dataset.aktarTutar);
    });
    ["odeme-tutar-tl", "odeme-tutar-usd"].forEach((id) => {
      const el = document.getElementById(id);
      el?.addEventListener("input", () => {
        delete el.dataset.aktarildi;
        tahsilatKalanOnizle();
      });
      el?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          odemeModalKaydet(false);
        }
      });
    });
    document.getElementById("odeme-cevir-tl")?.addEventListener("input", () => {
      tahsilatCeviriciGuncelle("tl");
    });
    document.getElementById("odeme-cevir-usd")?.addEventListener("input", () => {
      tahsilatCeviriciGuncelle("usd");
    });
    document.getElementById("odeme-cevir-yon")?.addEventListener("click", tahsilatCeviriciTakas);
    document.getElementById("tahsilat-tamamla")?.addEventListener("change", tahsilatKalanOnizle);
    document.getElementById("odeme-tarih")?.addEventListener("change", () => {
      const ctx = odemeDuzenleDurum;
      if (!ctx) return;
      const t = tahsilatSeciliTarih();
      if (t) ctx.tarih = t;
      tahsilatKalanOnizle();
    });
    document.getElementById("odeme-gecmis")?.addEventListener("click", (e) => {
      const btn = e.target.closest?.("[data-tahsilat-id]");
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      const ctx = odemeDuzenleDurum;
      if (!ctx) return;
      const db = window.APARTIM.db;
      const rez = db?.durum.rezervasyonlar[ctx.rezId];
      const t = btn.dataset.tahsilatTarih;
      const id = btn.dataset.tahsilatId;
      if (rez && t && id) {
        tahsilatFormaYukle(rez, t, id);
        document.getElementById("odeme-tutar-tl")?.focus({ preventScroll: true });
      }
    });
  }

  function colgroupOlustur(daireler) {
    const cg = document.createElement("colgroup");
    daireler.forEach(() => {
      const tarihCol = document.createElement("col");
      tarihCol.className = "rez-ozet-col-tarih";
      cg.appendChild(tarihCol);
      ["g", "kt", "fyt", "odn", "ad"].forEach((tip) => {
        const col = document.createElement("col");
        col.className = "rez-ozet-col-" + tip;
        cg.appendChild(col);
      });
    });
    return cg;
  }

  function theadOlustur(daireler) {
    const table = document.createElement("table");
    table.className = "rez-ozet-table";
    table.appendChild(colgroupOlustur(daireler));
    const thead = document.createElement("thead");
    const tr1 = document.createElement("tr");
    tr1.className = "rez-ozet-tr-daire";
    daireler.forEach((d, i) => {
      const kose = document.createElement("th");
      kose.className = "rez-ozet-tarih-kose" + (i === 0 ? " rez-ozet-tarih-yapiskan" : "");
      kose.rowSpan = 2;
      kose.textContent = "G";
      kose.title = "Tarih";
      tr1.appendChild(kose);
      const th = document.createElement("th");
      th.className = "rez-ozet-daire-baslik";
      th.colSpan = 5;
      th.style.background = daireRenk(d, i);
      th.textContent = daireBaslik(d);
      tr1.appendChild(th);
    });
    thead.appendChild(tr1);
    const tr2 = document.createElement("tr");
    tr2.className = "rez-ozet-tr-alt";
    daireler.forEach((d, i) => {
      const renk = daireRenk(d, i);
      ["G", "Kt", "Fyt", "Ödn", "Ad"].forEach((lbl) => {
        const th = document.createElement("th");
        th.className = lbl === "Ad"
          ? "rez-ozet-misafir-baslik"
          : (lbl === "Kt" ? "rez-ozet-kategori-baslik" : "rez-ozet-mini");
        th.style.background = renk;
        th.textContent = lbl;
        tr2.appendChild(th);
      });
    });
    thead.appendChild(tr2);
    table.appendChild(thead);
    return table;
  }

  function tabloOdaUstOlustur(daireler, y, gunler, harita, bugun) {
    const colSpan = daireler.length * 6;
    const table = theadOlustur(daireler);
    const tbody = document.createElement("tbody");
    table.appendChild(tbody);
    satirlariEkle(tbody, 0, y, gunler, daireler, harita, bugun, colSpan);
    return table;
  }

  /** Tek takvim başlığı — tarih sütunu her oda için yenilenmez. */
  function theadTakvimUst(y, gunler, bugun) {
    const table = document.createElement("table");
    table.className = "rez-ozet-table rez-ozet-form-takvim-ust";
    const thead = document.createElement("thead");
    const trAy = document.createElement("tr");
    trAy.className = "rez-ozet-tr-ay";
    const kose = document.createElement("th");
    kose.className = "rez-ozet-oda-kose";
    kose.rowSpan = 2;
    kose.textContent = "Oda";
    kose.title = "Odalar";
    trAy.appendChild(kose);

    const trGun = document.createElement("tr");
    trGun.className = "rez-ozet-tr-gun";
    let i = 0;
    while (i < gunler.length) {
      const ay = gunler[i].ay;
      let span = 0;
      while (i + span < gunler.length && gunler[i + span].ay === ay) span++;
      const thAy = document.createElement("th");
      thAy.className = "rez-ozet-ay-baslik";
      thAy.colSpan = span;
      thAy.dataset.ay = String(ay);
      thAy.textContent = AY_ADLARI[ay] + " " + y;
      trAy.appendChild(thAy);
      i += span;
    }
    gunler.forEach(({ tarih, ay }) => {
      const dow = new Date(tarih + "T12:00:00").getDay();
      const th = document.createElement("th");
      th.className = "rez-ozet-gun-baslik" +
        (dow === 0 || dow === 6 ? " rez-ozet-haftasonu-sutun" : "") +
        (tarih === bugun ? " rez-ozet-bugun-sutun" : "");
      th.dataset.tarih = tarih;
      th.dataset.ay = String(ay);
      th.title = tarihGosterKisa(tarih) + " " + gunAdi(tarih);
      th.innerHTML =
        '<span class="rez-ozet-tarih-gun">' + tarih.slice(8, 10) + "</span>" +
        '<span class="rez-ozet-gun-ad">' + gunAdi(tarih) + "</span>";
      trGun.appendChild(th);
    });
    thead.appendChild(trAy);
    thead.appendChild(trGun);
    table.appendChild(thead);
    return table;
  }

  function gunKutuOlustur(d, h, tarih, renk, dow, bugun) {
    const td = document.createElement("td");
    td.className = "rez-ozet-gun-kutu" +
      (dow === 0 || dow === 6 ? " rez-ozet-haftasonu-sutun" : "") +
      (tarih === bugun ? " rez-ozet-bugun-sutun" : "");
    td.dataset.tarih = tarih;
    td.dataset.daireId = d.id;
    const ic = document.createElement("table");
    ic.className = "rez-ozet-gun-ic";
    const body = document.createElement("tbody");
    const gecici = document.createElement("tr");
    daireHucreleriTekSatir(gecici, d, h, tarih, renk);
    Array.from(gecici.children).forEach((hucre) => {
      const satir = document.createElement("tr");
      satir.appendChild(hucre);
      body.appendChild(satir);
    });
    ic.appendChild(body);
    td.appendChild(ic);
    /* İç tablo kısa kalırsa görünen şerit, alttaki ad hücresinin rengi olsun. */
    const sonHucre = body.lastElementChild && body.lastElementChild.querySelector("td");
    td.style.background = (sonHucre && sonHucre.style.background) || renk;
    return td;
  }

  function odaSatiriTakvimUst(d, di, gunler, harita, bugun) {
    const tr = document.createElement("tr");
    tr.className = "rez-ozet-oda-tr";
    tr.dataset.daireId = d.id;
    const th = document.createElement("th");
    th.className = "rez-ozet-oda-yapiskan";
    th.textContent = daireBaslik(d);
    th.title = daireBaslik(d);
    const renk = daireRenk(d, di);
    th.style.background = renk;
    tr.style.background = renk;
    tr.appendChild(th);
    gunler.forEach(({ tarih }) => {
      const dow = new Date(tarih + "T12:00:00").getDay();
      const h = gunDurumuHarita(harita, d.id, tarih);
      tr.appendChild(gunKutuOlustur(d, h, tarih, renk, dow, bugun));
    });
    return tr;
  }

  function tabloTakvimUstOlustur(y, gunler, daireler, harita, bugun) {
    const table = theadTakvimUst(y, gunler, bugun);
    const tbody = document.createElement("tbody");
    daireler.forEach((d, di) => {
      tbody.appendChild(odaSatiriTakvimUst(d, di, gunler, harita, bugun));
    });
    table.appendChild(tbody);
    return table;
  }

  function tabloTamamla(table, daireler) {
    sonDaireler = daireler;
    stickyBaslikOlcul(table);
    scheduleSutunOlcul(table, daireler);
    tabloScrollGozlem(table);
    scrollGeriYukleSonra(table);
  }

  function tabloScrollGozlem(table) {
    if (typeof ResizeObserver === "undefined") return;
    const scroll = table.closest(".rez-ozet-scroll");
    if (!scroll || scroll.dataset.rezOzetRo) return;
    scroll.dataset.rezOzetRo = "1";
    const ro = new ResizeObserver(() => sutunOlculPlanla(table));
    ro.observe(scroll);
  }

  function satirSecTiklenebilirMi(target) {
    if (target.closest(".rez-ozet-odenen, .rez-ozet-tik, .rez-ozet-bos, .rez-ozet-hucre-tik")) return null;
    const tr = target.closest("tbody tr.rez-ozet-tr");
    if (!tr?.dataset.tarih) return null;
    if (target.closest(".rez-ozet-tarih") || tr.dataset.tarih) return tr;
    return null;
  }

  function tekerlekPiksel(e, eksen, kapsayici) {
    let d = eksen === "x" ? e.deltaX : e.deltaY;
    if (e.deltaMode === 1) d *= 32;
    else if (e.deltaMode === 2) {
      d *= eksen === "x" ? kapsayici.clientWidth : kapsayici.clientHeight;
    }
    return d;
  }

  /** Oda solda, takvim üstte: fare tekerleği yukarı-aşağı iken takvim sola-sağa kayar. */
  function takvimUstTekerlek(e) {
    const kapsayici = e.currentTarget;
    if (!kapsayici?.querySelector(".rez-ozet-form-takvim-ust")) return;
    if (e.ctrlKey || e.metaKey) return;
    if (e.target?.closest?.("input, textarea, select, [contenteditable='true']")) return;
    const dy = tekerlekPiksel(e, "y", kapsayici);
    const dx = tekerlekPiksel(e, "x", kapsayici);
    if (!dy || Math.abs(dy) <= Math.abs(dx)) return;
    const max = kapsayici.scrollWidth - kapsayici.clientWidth;
    if (max <= 1) return;
    const hedef = Math.max(0, Math.min(max, kapsayici.scrollLeft + dy));
    if (hedef === kapsayici.scrollLeft) return;
    e.preventDefault();
    kapsayici.scrollLeft = hedef;
  }

  function etkilesimBagla(kapsayici) {
    if (!kapsayici || kapsayici.dataset.rezOzetBagli) return;
    kapsayici.dataset.rezOzetBagli = "1";
    scrollKapsayici = kapsayici;
    let satirSecDokunmaYapildi = false;

    kapsayici.addEventListener("wheel", takvimUstTekerlek, { passive: false });

    kapsayici.addEventListener("click", (ev) => {
      if (ev.target.closest("td.rez-ozet-kategori, td.rez-ozet-g, td.rez-ozet-bos-gun")) {
        ev.stopPropagation();
      }
    }, true);

    kapsayici.addEventListener("click", (ev) => {
      const odenen = ev.target.closest(".rez-ozet-odenen");
      if (odenen && !odenen.classList.contains("duzenleniyor")) {
        ev.preventDefault();
        ev.stopPropagation();
        ev.stopImmediatePropagation();
        odenenHucreDuzenle(odenen);
      }
    }, true);

    kapsayici.addEventListener("click", (ev) => {
      if (ev.target.closest(".rez-ozet-odenen")) return;
      if (ev.target.closest("td.rez-ozet-kategori, td.rez-ozet-g, td.rez-ozet-bos-gun")) {
        return;
      }
      const tik = ev.target.closest("td.rez-ozet-ad.rez-ozet-tik");
      if (tik) {
        ev.stopPropagation();
        const id = tik.dataset.rezId || tik.getAttribute("data-rez-id");
        if (id && window.APARTIM.rezervasyon) window.APARTIM.rezervasyon.duzenle(id);
        return;
      }
      const bos = ev.target.closest(".rez-ozet-bos");
      if (bos) {
        ev.stopPropagation();
        const daireId = bos.dataset.daireId;
        const tarih = bos.dataset.tarih;
        if (daireId && tarih) rezAcYeni(daireId, tarih);
        return;
      }
    });

    kapsayici.addEventListener("mouseover", (e) => {
      if (formasyonTakvimUstMu()) {
        const kutu = e.target.closest(".rez-ozet-gun-kutu, .rez-ozet-gun-baslik");
        kapsayici.querySelectorAll(".rez-ozet-sutun-hover").forEach((el) =>
          el.classList.remove("rez-ozet-sutun-hover"));
        const tarih = kutu?.dataset.tarih;
        if (!tarih) return;
        kapsayici.querySelectorAll(
          '.rez-ozet-gun-kutu[data-tarih="' + tarih + '"], .rez-ozet-gun-baslik[data-tarih="' + tarih + '"]'
        ).forEach((el) => el.classList.add("rez-ozet-sutun-hover"));
        return;
      }
      const tr = e.target.closest("tbody tr.rez-ozet-tr");
      if (!tr) return;
      const tbody = tr.parentElement;
      tbody.querySelectorAll(".rez-ozet-satir-hover").forEach((r) =>
        r.classList.remove("rez-ozet-satir-hover"));
      const tarih = tr.dataset.tarih;
      if (tarih) {
        tbody.querySelectorAll('tr.rez-ozet-tr[data-tarih="' + tarih + '"]').forEach((r) =>
          r.classList.add("rez-ozet-satir-hover"));
      } else {
        tr.classList.add("rez-ozet-satir-hover");
      }
    });

    kapsayici.addEventListener("mouseleave", () => {
      kapsayici.querySelectorAll(".rez-ozet-satir-hover, .rez-ozet-sutun-hover").forEach((r) =>
        r.classList.remove("rez-ozet-satir-hover", "rez-ozet-sutun-hover"));
    });

    kapsayici.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse") return;
      if (document.querySelector(
        ".modal-overlay:not(.hidden), .lock-screen:not(.hidden)"
      )) return;
      if (formasyonTakvimUstMu()) {
        const tarih = sutunSecTiklenebilirMi(e.target);
        if (!tarih) return;
        sutunSec(tarih);
        satirSecDokunmaYapildi = true;
        return;
      }
      const tr = satirSecTiklenebilirMi(e.target);
      if (!tr) return;
      satirSec(tr);
      satirSecDokunmaYapildi = true;
    }, { passive: true });

    kapsayici.addEventListener("click", (e) => {
      if (satirSecDokunmaYapildi) {
        satirSecDokunmaYapildi = false;
        return;
      }
      if (formasyonTakvimUstMu()) {
        const tarih = sutunSecTiklenebilirMi(e.target);
        if (tarih) sutunSec(tarih);
        return;
      }
      const tr = satirSecTiklenebilirMi(e.target);
      if (tr) satirSec(tr);
    });
  }

  function satirSec(tr) {
    if (!tr?.dataset.tarih) return;
    const tarih = tr.dataset.tarih;
    const tbody = tr.parentElement;
    if (durum.seciliTarih === tarih) {
      durum.seciliTarih = null;
      tbody?.querySelectorAll(".rez-ozet-satir-secili").forEach((r) =>
        r.classList.remove("rez-ozet-satir-secili"));
      return;
    }
    durum.seciliTarih = tarih;
    tbody?.querySelectorAll(".rez-ozet-satir-secili").forEach((r) =>
      r.classList.remove("rez-ozet-satir-secili"));
    tbody?.querySelectorAll('tr.rez-ozet-tr[data-tarih="' + tarih + '"]').forEach((r) =>
      r.classList.add("rez-ozet-satir-secili"));
  }

  function scrollKonumAl() {
    const sc = scrollKapsayici || document.querySelector(".rez-ozet-scroll");
    if (!sc) return { top: 0, left: 0 };
    return { top: sc.scrollTop || 0, left: sc.scrollLeft || 0 };
  }

  function scrollKonumKoru() {
    if (durum.buguneKaydir) return;
    if (korunanScroll == null) korunanScroll = scrollKonumAl();
  }

  /** Modal kayıt / düzenleme öncesi tarihi seç; scroll konumunu çizim anında tabloCiz alır */
  function konumKoru(tarih) {
    if (tarih) durum.seciliTarih = tarih;
  }

  function scrollElemana(sc, el, ortala) {
    if (!sc || !el) return;
    const scRect = sc.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    if (ortala) {
      sc.scrollTop += elRect.top - scRect.top - (sc.clientHeight - elRect.height) / 2;
      return;
    }
    if (elRect.top < scRect.top + 4) {
      sc.scrollTop += elRect.top - scRect.top - 40;
    } else if (elRect.bottom > scRect.bottom - 4) {
      sc.scrollTop += elRect.bottom - scRect.bottom + 40;
    }
  }

  function scrollYatayTarihe(sc, el, ortala) {
    if (!sc || !el) return;
    const oda = sc.querySelector(".rez-ozet-oda-kose, .rez-ozet-oda-yapiskan");
    const odaW = oda ? oda.getBoundingClientRect().width : 0;
    const scRect = sc.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const gorunen = Math.max(40, sc.clientWidth - odaW);
    if (ortala) {
      sc.scrollLeft += elRect.left - scRect.left - odaW - (gorunen - elRect.width) / 2;
      return;
    }
    if (elRect.left < scRect.left + odaW + 4) {
      sc.scrollLeft += elRect.left - scRect.left - odaW - 8;
    } else if (elRect.right > scRect.right - 4) {
      sc.scrollLeft += elRect.right - scRect.right + 8;
    }
  }

  function takvimUstMi(table) {
    return !!table?.classList.contains("rez-ozet-form-takvim-ust");
  }

  function sutunIsaretle(table, tarih) {
    const root = table || document.getElementById("rez-ozet-tablo");
    if (!root) return;
    root.querySelectorAll(".rez-ozet-sutun-secili").forEach((el) =>
      el.classList.remove("rez-ozet-sutun-secili"));
    if (!tarih) return;
    root.querySelectorAll(
      '.rez-ozet-gun-kutu[data-tarih="' + tarih + '"], .rez-ozet-gun-baslik[data-tarih="' + tarih + '"]'
    ).forEach((el) => el.classList.add("rez-ozet-sutun-secili"));
  }

  function sutunSec(tarih) {
    const table = document.querySelector("#rez-ozet-tablo .rez-ozet-table");
    if (durum.seciliTarih === tarih) {
      durum.seciliTarih = null;
      sutunIsaretle(table, null);
      return;
    }
    durum.seciliTarih = tarih;
    sutunIsaretle(table, tarih);
  }

  function sutunSecTiklenebilirMi(target) {
    if (target.closest(".rez-ozet-odenen, .rez-ozet-tik, .rez-ozet-bos, .rez-ozet-hucre-tik")) return null;
    const kutu = target.closest(".rez-ozet-gun-kutu, .rez-ozet-gun-baslik");
    return kutu?.dataset.tarih || null;
  }

  function scrollGeriYukle(table) {
    const sc = scrollKapsayici || document.querySelector(".rez-ozet-scroll");
    if (!sc) return;

    if (durum.buguneKaydir) {
      durum.buguneKaydir = false;
      const bugun = window.APARTIM.gorunum?.bugunISO?.() || window.APARTIM.db?.bugunISO?.();
      if (bugun) {
        durum.seciliTarih = bugun;
        if (takvimUstMi(table)) {
          sutunIsaretle(table, bugun);
          const el = table.querySelector('.rez-ozet-gun-baslik[data-tarih="' + bugun + '"]');
          if (el) scrollYatayTarihe(sc, el, true);
        } else {
          table.querySelectorAll(".rez-ozet-satir-secili").forEach((r) =>
            r.classList.remove("rez-ozet-satir-secili"));
          const rows = table.querySelectorAll('tr.rez-ozet-tr[data-tarih="' + bugun + '"]');
          rows.forEach((r) => r.classList.add("rez-ozet-satir-secili"));
          if (rows[0]) scrollElemana(sc, rows[0], true);
        }
      }
      korunanScroll = null;
      return;
    }

    if (durum.ayKaydir != null) {
      const hedefAy = durum.ayKaydir;
      const ayHedef = takvimUstMi(table)
        ? table.querySelector('th.rez-ozet-ay-baslik[data-ay="' + hedefAy + '"]')
        : table.querySelector('tr.rez-ozet-ay-ayrac[data-ay="' + hedefAy + '"]');
      if (ayHedef) {
        durum.ayKaydir = null;
        if (takvimUstMi(table)) scrollYatayTarihe(sc, ayHedef, false);
        else scrollElemana(sc, ayHedef, false);
        korunanScroll = null;
        return;
      }
    }

    if (korunanScroll != null && (korunanScroll.top > 0 || korunanScroll.left > 0)) {
      sc.scrollTop = korunanScroll.top;
      sc.scrollLeft = korunanScroll.left;
      if (takvimUstMi(table)) sutunIsaretle(table, durum.seciliTarih);
      return;
    }

    if (durum.seciliTarih) {
      if (takvimUstMi(table)) {
        sutunIsaretle(table, durum.seciliTarih);
        const el = table.querySelector('.rez-ozet-gun-baslik[data-tarih="' + durum.seciliTarih + '"]');
        if (el) scrollYatayTarihe(sc, el, true);
      } else {
        const row = table.querySelector('tr.rez-ozet-tr[data-tarih="' + durum.seciliTarih + '"]');
        if (row) scrollElemana(sc, row, true);
      }
    }
  }

  let scrollSira = 0;

  function scrollGeriYukleSonra(table) {
    const sira = ++scrollSira;
    /* Kullanıcının kaydırdığı yer geri yükleniyorsa seçili tarihe atlama */
    const yerinde = !durum.buguneKaydir && durum.ayKaydir == null &&
      korunanScroll != null && (korunanScroll.top > 0 || korunanScroll.left > 0);
    const hedefTarih = yerinde ? null : durum.seciliTarih;
    requestAnimationFrame(() => {
      if (sira !== scrollSira) return;
      scrollGeriYukle(table);
      /* Konum ancak son denemeden sonra unutulur; erken silinirse seçili tarihe atlar */
      requestAnimationFrame(() => {
        if (sira !== scrollSira) return;
        scrollGeriYukle(table);
        korunanScroll = null;
      });
      setTimeout(() => {
        if (!hedefTarih || sira !== scrollSira) return;
        const sc = scrollKapsayici || document.querySelector(".rez-ozet-scroll");
        if (takvimUstMi(table)) {
          const el = table.querySelector('.rez-ozet-gun-baslik[data-tarih="' + hedefTarih + '"]');
          if (sc && el) scrollYatayTarihe(sc, el, true);
          return;
        }
        const row = table.querySelector('tr.rez-ozet-tr[data-tarih="' + hedefTarih + '"]');
        if (sc && row) scrollElemana(sc, row, true);
      }, 120);
    });
  }

  function applyColGenislik(table, pct) {
    const map = [
      ["rez-ozet-col-tarih", pct.tarih, "--rez-col-tarih"],
      ["rez-ozet-col-g", pct.g, "--rez-col-g"],
      ["rez-ozet-col-kt", pct.kt, "--rez-col-kt"],
      ["rez-ozet-col-fyt", pct.fyt, "--rez-col-fyt"],
      ["rez-ozet-col-odn", pct.odn, "--rez-col-odn"],
      ["rez-ozet-col-ad", pct.ad, "--rez-col-ad"]
    ];
    const sabitPx = pct.birim === "px";
    map.forEach(([cls, val, varName]) => {
      const w = val + pct.birim;
      table.querySelectorAll("col." + cls).forEach((c) => {
        c.style.width = w;
        if (sabitPx) {
          c.style.minWidth = w;
          c.style.maxWidth = w;
        } else {
          c.style.minWidth = "";
          c.style.maxWidth = "";
        }
      });
      table.style.setProperty(varName, w);
    });
  }

  let sonOlculGenislik = 0;

  function takvimUstOlcul(table) {
    const n = table.querySelectorAll(".rez-ozet-gun-baslik").length || 1;
    const scroll = table.closest(".rez-ozet-scroll");
    const panel = document.getElementById("tab-rezervasyonlar");
    let genislik = scroll?.clientWidth || 0;
    if (genislik < 200 && panel) genislik = panel.clientWidth;
    if (genislik < 200) genislik = window.innerWidth;
    const dar = genislik < 720;
    const odaPx = dar ? 72 : 96;
    const gunPx = dar ? 64 : 72;
    table.style.setProperty("--rez-oda-w", odaPx + "px");
    table.style.setProperty("--rez-gun-w", gunPx + "px");
    const tabloW = odaPx + n * gunPx;
    const wrap = document.getElementById("rez-ozet-tablo");
    if (wrap) {
      wrap.style.width = tabloW + "px";
      wrap.style.minWidth = tabloW + "px";
      wrap.style.maxWidth = tabloW + "px";
    }
    table.style.width = tabloW + "px";
    table.style.minWidth = tabloW + "px";
    table.style.maxWidth = tabloW + "px";
    table.style.fontSize = dar ? "8px" : "9px";
    table.dataset.sutunOlculdu = "1";
    sonOlculGenislik = genislik;
  }

  function tabloSutunOlcul(table, daireler) {
    if (table.classList.contains("rez-ozet-form-takvim-ust")) {
      takvimUstOlcul(table);
      return;
    }
    const n = Math.max((daireler || sonDaireler || []).length, 1);
    const scroll = table.closest(".rez-ozet-scroll");
    const panel = document.getElementById("tab-rezervasyonlar");
    const wrap = document.getElementById("rez-ozet-tablo");

    let genislik = scroll?.clientWidth || 0;
    if (genislik < 200 && panel) genislik = panel.clientWidth;
    if (genislik < 200) {
      genislik = document.querySelector(".content")?.clientWidth || window.innerWidth;
    }
    const gorunum = tabloGorunum(genislik);
    const ayniGenislik = Math.abs(genislik - sonOlculGenislik) < 2;
    if (
      ayniGenislik &&
      table.dataset.sutunOlculdu === "1" &&
      table.dataset.odaHedef === String(gorunum.odaHedef)
    ) {
      return;
    }
    sonOlculGenislik = genislik;
    table.dataset.sutunOlculdu = "1";

    const kompakt = gorunum.kompakt;
    const mobilYatay = document.body.classList.contains("mobil-yatay-mod");

    if (wrap) wrap.style.width = "100%";
    table.classList.toggle("rez-ozet-tablo-telefon", kompakt);
    table.classList.toggle("rez-ozet-tablo-masaustu", !kompakt);
    table.classList.toggle("rez-ozet-tablo-tablet", gorunum.cihaz === "tablet");
    table.dataset.odaHedef = String(gorunum.odaHedef);

    if (kompakt) {
      /* Sabit oda genişliği — Ad şişmesin, diğer sütunlar aynı kalsın */
      const tarihPx = gorunum.tarihPx || 32;
      const odaBlokPx = ODA_BLOK_KOMPAKT;
      const pay = odaSutunPaylari(odaBlokPx, true);
      const tabloW = n * (tarihPx + odaBlokPx);

      applyColGenislik(table, {
        birim: "px",
        tarih: tarihPx,
        g: pay.g,
        kt: pay.kt,
        fyt: pay.fyt,
        odn: pay.odn,
        ad: pay.ad
      });
      if (wrap) {
        wrap.style.width = tabloW + "px";
        wrap.style.minWidth = tabloW + "px";
        wrap.style.maxWidth = tabloW + "px";
      }
      table.style.width = tabloW + "px";
      table.style.minWidth = tabloW + "px";
      table.style.maxWidth = tabloW + "px";
      table.style.fontSize = mobilYatay || gorunum.yatay ? "10px" : "11px";
      return;
    }

    const MASAUSTU_ODA_HEDEF = gorunum.odaHedef;
    const tarihPx = gorunum.tarihPx || (genislik >= 1200 ? 42 : 38);
    const masaGorunen = Math.max(1, Math.min(n, MASAUSTU_ODA_HEDEF));
    const odaBlokPx = Math.max(76, (genislik - masaGorunen * tarihPx) / masaGorunen);
    const pay = odaSutunPaylari(odaBlokPx, false);
    const tabloW = n * (tarihPx + odaBlokPx);

    applyColGenislik(table, {
      birim: "px",
      tarih: tarihPx,
      g: pay.g,
      kt: pay.kt,
      fyt: pay.fyt,
      odn: pay.odn,
      ad: pay.ad
    });
    if (wrap) {
      wrap.style.width = tabloW + "px";
      wrap.style.minWidth = tabloW + "px";
      wrap.style.maxWidth = tabloW + "px";
    }
    table.style.width = tabloW + "px";
    table.style.minWidth = tabloW + "px";
    table.style.maxWidth = tabloW + "px";
    table.style.fontSize = genislik >= 1200 ? "12px" : "11px";
  }

  function sutunOlculYenile() {
    const table = document.querySelector("#rez-ozet-tablo .rez-ozet-table");
    if (table) tabloSutunOlcul(table, sonDaireler);
  }

  function scheduleSutunOlcul(table, daireler) {
    requestAnimationFrame(() => tabloSutunOlcul(table, daireler));
  }

  function stickyBaslikOlcul(table) {
    requestAnimationFrame(() => {
      const tr1 = table.querySelector(".rez-ozet-tr-daire, .rez-ozet-tr-ay");
      if (!tr1) return;
      const h = tr1.getBoundingClientRect().height;
      table.style.setProperty("--rez-ozet-head1-h", h + "px");
    });
  }

  function sutunOlculPlanla(table) {
    if (!table) return;
    clearTimeout(sutunOlculTimer);
    sutunOlculTimer = setTimeout(() => tabloSutunOlcul(table, sonDaireler), 80);
  }

  let sutunOlculTimer = null;

  function tabloCiz() {
    const wrap = document.getElementById("rez-ozet-tablo");
    if (!wrap) return;

    const db = window.APARTIM.db;
    if (!db || !db.durum.yuklendi) {
      wrap.innerHTML = '<div class="rez-bos">Yükleniyor...</div>';
      return;
    }

    const y = sezonYil();
    const myToken = ++renderToken;

    sonOlculGenislik = 0;
    scrollKonumKoru();
    const ilkYukleme = !wrap.querySelector(".rez-ozet-table");

    const daireler = dairelerOzetSirasi(db);
    const gunler = sezonGunleri(y);
    if (!gunler.length) return;

    const { bas, bit } = sezonBasBit(y);
    const bugun = window.APARTIM.gorunum?.bugunISO?.() || db.bugunISO();

    const harita = gunHaritasiOlustur(db, daireler, bas, bit);
    if (myToken !== renderToken) return;

    if (sayfaIlkOrtala && tabloSekmesiAcikMi()) {
      sayfaIlkOrtala = false;
      if (!durum.buguneKaydir) buguneOrtalaAyarla(false);
    }

    const table = formasyonTakvimUstMu()
      ? tabloTakvimUstOlustur(y, gunler, daireler, harita, bugun)
      : tabloOdaUstOlustur(daireler, y, gunler, harita, bugun);

    if (ilkYukleme) {
      wrap.innerHTML = "";
      wrap.appendChild(table);
    } else {
      const eski = wrap.querySelector(".rez-ozet-table");
      if (eski) wrap.replaceChild(table, eski);
      else wrap.appendChild(table);
    }

    tabloTamamla(table, daireler);
  }

  function satirlariEkle(hedef, basIdx, y, gunler, daireler, harita, bugun, colSpan) {
    let i = basIdx;
    let oncekiAy = basIdx > 0 ? gunler[basIdx - 1].ay : -1;
    const frag = document.createDocumentFragment();
    while (i < gunler.length) {
      const { tarih, ay } = gunler[i];
      const gun = Number(tarih.slice(8, 10));
      if (ay !== oncekiAy) {
        frag.appendChild(ayAyiriciTr(y, ay, colSpan));
        oncekiAy = ay;
      }
      const satirlar = satirlarOlustur(tarih, y, ay, gun, daireler, harita, bugun);
      satirlar.forEach((tr) => frag.appendChild(tr));
      i++;
    }
    hedef.appendChild(frag);
  }

  function buguneGit() {
    const ortalandi = buguneOrtalaAyarla(true);
    if (!ortalandi) {
      window.APARTIM.toast?.("Bugün sezon dışında (Haziran–Eylül)", "bilgi");
    }
    tabloCiz();
  }

  function excelOdemeGoster(rez, info) {
    if (!info || !info.manuel) return "—";
    const dolu =
      (Number(info.tutarTl) || 0) > 0 ||
      (Number(info.tutarUsd) || 0) > 0 ||
      (Number(info.tutar) || 0) > 0;
    if (!dolu) return "—";
    const yontem = window.APARTIM.db?.ODEME_YONTEMLERI?.[info.yontem] || info.yontem || "";
    return odenenHucreGoster(rez, info) + (yontem ? " (" + yontem + ")" : "");
  }

  const XL_DAIRE_COL = 6;

  function rezNotMetni(rez) {
    if (!rez) return "";
    return String(rez.notlar || rez.not || "").trim();
  }

  /** Excel Kt sütunu: kategori adı (simge değil) — import ile aynı referans */
  function excelKategoriAd(rez) {
    const ad = kaynakBaslik(rez);
    return ad || "—";
  }

  function excelDaireHucreleri(h, tarih) {
    if (h.tip === "turnover") {
      const det = konakDetay(h.giris, tarih);
      return {
        hucreler: [
          "1",
          excelKategoriAd(h.giris),
          formatHucreFiyat(h.giris, det.prc, det.prcPb),
          excelOdnHucre(h.giris, tarih, det.odenenInfo),
          det.misafir || "",
          rezNotMetni(h.giris)
        ]
      };
    }
    if (h.tip === "checkout") {
      return {
        hucreler: [
          "—",
          "—",
          "—",
          "",
          "—",
          rezNotMetni(h.rez)
        ]
      };
    }
    if (h.tip === "checkin") {
      const det = konakDetay(h.rez, tarih);
      return {
        hucreler: [
          "1",
          excelKategoriAd(h.rez),
          formatHucreFiyat(h.rez, det.prc, det.prcPb),
          excelOdnHucre(h.rez, tarih, det.odenenInfo),
          det.misafir || "",
          rezNotMetni(h.rez)
        ]
      };
    }
    if (h.tip === "konak") {
      const det = konakDetay(h.rez, tarih);
      return {
        hucreler: [
          String(det.g),
          excelKategoriAd(h.rez),
          formatHucreFiyat(h.rez, det.prc, det.prcPb),
          excelOdnHucre(h.rez, tarih, det.odenenInfo),
          det.misafir || "",
          rezNotMetni(h.rez)
        ]
      };
    }
    return { hucreler: ["", "", "", "", "", ""] };
  }

  function excelSezonOzetMetni(y) {
    const db = window.APARTIM.db;
    if (!db || !window.APARTIM.para) return "";
    const { bas, bitHaric } = sezonBasBit(y);
    const { toplam, tlToplam } = window.APARTIM.para.aralikToplamlari(db, bas, bitHaric);
    const parcalar = [];
    if (toplam.TL > 0) parcalar.push(window.APARTIM.para.formatTutar(toplam.TL, "TL"));
    if (toplam.USD > 0) parcalar.push(window.APARTIM.para.formatTutar(toplam.USD, "USD"));
    if (toplam.EUR > 0) {
      parcalar.push(window.APARTIM.para.formatTutar(
        window.APARTIM.para.tlKarsiligi(toplam.EUR, "EUR"), "TL"
      ));
    }
    const gelir = parcalar.length ? parcalar.join("  |  ") : "0 ₺";
    return gelir + "  —  Sezon toplam ≈ " + fmt(Math.round(tlToplam)) + " ₺";
  }

  const XL_KENAR = "6B7280";

  function xlArayuz(kitap) {
    const ek = window.APARTIM.excelKitap;
    const onbellek = Object.create(null);
    function s(anahtar, opts) {
      if (onbellek[anahtar] == null) onbellek[anahtar] = ek.stil(kitap, opts);
      return onbellek[anahtar];
    }
    function h(v, stilId, span, asagi) {
      return { v: v == null ? "" : String(v), s: stilId || 0, span: span || 1, asagi: asagi || 0 };
    }
    function hex(renk) {
      return String(renk || "FFFFFF").replace("#", "").toUpperCase();
    }
    const st = {
      banner: () => s("banner", { bg: "15202B", color: "FFFFFF", bold: true, size: 14, align: "left", border: XL_KENAR }),
      alt: () => s("alt", { bg: "1E2D3D", color: "FFFFFF", bold: false, size: 11, align: "left", border: XL_KENAR }),
      kose: () => s("kose", { bg: "1E2D3D", color: "FFFFFF", bold: true, size: 10, align: "center", border: XL_KENAR }),
      ay: () => s("ay", { bg: "1A2633", color: "FFFFFF", bold: false, size: 11, align: "center", border: XL_KENAR }),
      bolum: () => s("bolum", { bg: "1A2633", color: "FFFFFF", bold: true, size: 11, align: "left", border: XL_KENAR }),
      th: () => s("th", { bg: "1E2D3D", color: "FFFFFF", bold: true, size: 10, align: "center", border: XL_KENAR }),
      tarih: (hs) => s(hs ? "ths" : "thn", {
        bg: hs ? "243446" : "1E2D3D", color: "FFFFFF", bold: true, size: 10, align: "center", border: XL_KENAR
      }),
      daireTh: (r) => s("dth-" + r, { bg: r, color: "111827", bold: true, size: 10, align: "center", border: XL_KENAR }),
      daireMini: (r) => s("dmi-" + r, { bg: r, color: "111827", bold: true, size: 9, align: "center", border: XL_KENAR }),
      daireTd: (r) => s("dtd-" + r, { bg: r, color: "111827", bold: false, size: 10, align: "center", border: XL_KENAR }),
      daireNot: (r) => s("dno-" + r, { bg: r, color: "374151", bold: false, size: 9, align: "left", wrap: true, border: XL_KENAR }),
      td: () => s("td", { bg: "FFFFFF", color: "111827", bold: false, size: 10, align: "center", border: XL_KENAR }),
      tdSol: () => s("tdsol", { bg: "FFFFFF", color: "111827", bold: false, size: 10, align: "left", wrap: true, border: XL_KENAR }),
      tamam: () => s("tamam", { bg: "D8F3DF", color: "245C3A", bold: false, size: 10, align: "center", border: XL_KENAR }),
      tamamSol: () => s("tamamsol", { bg: "D8F3DF", color: "245C3A", bold: false, size: 10, align: "left", wrap: true, border: XL_KENAR }),
      acik: () => s("acik", { bg: "FDE8EA", color: "7A4450", bold: false, size: 10, align: "center", border: XL_KENAR }),
      acikSol: () => s("aciksol", { bg: "FDE8EA", color: "7A4450", bold: false, size: 10, align: "left", wrap: true, border: XL_KENAR }),
      kirinti: () => s("kirinti", { bg: "FFF4D6", color: "8A4B08", bold: true, size: 10, align: "center", border: XL_KENAR }),
      kirintiSol: () => s("kirintisol", { bg: "FFF4D6", color: "8A4B08", bold: false, size: 10, align: "left", wrap: true, border: XL_KENAR }),
      toplam: () => s("toplam", { bg: "1E2D3D", color: "FFFFFF", bold: true, size: 10, align: "center", border: XL_KENAR }),
      toplamSol: () => s("toplamsol", { bg: "1E2D3D", color: "FFFFFF", bold: true, size: 10, align: "left", border: XL_KENAR })
    };
    return { h, hex, st };
  }

  function xlSatir(hucreler, yukseklik, basSutun) {
    return { hucreler, yukseklik: yukseklik || 16, basSutun: basSutun || 1 };
  }

  function excelTutarYaz(miktar, pb) {
    const para = window.APARTIM.para;
    const p = pb || "TL";
    if (para?.formatTutar) return para.formatTutar(miktar, p);
    return String(miktar || 0) + " " + p;
  }

  function excelPbMetin(tutar, pb) {
    const n = Number(tutar) || 0;
    if (!n) return "—";
    return excelTutarYaz(Math.abs(n), pb);
  }

  function excelGelirMetin(gelirPB, eksi) {
    const pb = gelirPB || {};
    const parcalar = [];
    const tlGoster = (pb.TL || 0) +
      (window.APARTIM.para && pb.EUR ? window.APARTIM.para.tlKarsiligi(pb.EUR, "EUR") : 0);
    const on = eksi ? "−" : "";
    if (tlGoster) parcalar.push(on + excelPbMetin(Math.abs(tlGoster), "TL"));
    if (pb.USD) parcalar.push(on + excelPbMetin(Math.abs(pb.USD), "USD"));
    if (!parcalar.length) return (eksi ? "−" : "") + "0 ₺";
    return parcalar.join(" · ");
  }

  function excelNetMetin(netPB) {
    const pb = netPB || {};
    const parcalar = [];
    if (pb.TL) parcalar.push((pb.TL < 0 ? "−" : "") + excelPbMetin(Math.abs(pb.TL), "TL"));
    if (pb.USD) parcalar.push((pb.USD < 0 ? "−" : "") + excelPbMetin(Math.abs(pb.USD), "USD"));
    return parcalar.length ? parcalar.join(" · ") : "0 ₺";
  }

  function excelPbToplamTl(gelirPB) {
    const para = window.APARTIM.para;
    const pb = gelirPB || {};
    if (!para) return (pb.TL || 0) + (pb.USD || 0) + (pb.EUR || 0);
    return (pb.TL || 0) +
      para.tlKarsiligi(pb.USD || 0, "USD") +
      para.tlKarsiligi(pb.EUR || 0, "EUR");
  }

  function excelSayfaRezervasyon(kitap, y, daireler, gunler, harita) {
    const ui = xlArayuz(kitap);
    const colSpan = 1 + daireler.length * XL_DAIRE_COL;
    const satirlar = [];
    satirlar.push(xlSatir([
      ui.h("APARTIM — Rezervasyon · Haziran – Eylül " + y, ui.st.banner(), colSpan)
    ], 22));
    satirlar.push(xlSatir([
      ui.h(excelSezonOzetMetni(y), ui.st.alt(), colSpan)
    ], 18));

    const bas1 = [ui.h("Tarih", ui.st.kose(), 1, 1)];
    daireler.forEach((d, i) => {
      bas1.push(ui.h(daireBaslik(d), ui.st.daireTh(ui.hex(daireRenk(d, i))), XL_DAIRE_COL));
    });
    satirlar.push(xlSatir(bas1, 18));

    const bas2 = [];
    daireler.forEach((d, i) => {
      const renk = ui.hex(daireRenk(d, i));
      ["G", "Kt", "Fyt", "Ödn", "Ad", "Not"].forEach((lbl) => {
        bas2.push(ui.h(lbl, ui.st.daireMini(renk)));
      });
    });
    satirlar.push(xlSatir(bas2, 16, 2));

    let oncekiAy = -1;
    gunler.forEach(({ tarih, ay }) => {
      const gun = Number(tarih.slice(8, 10));
      const hs = new Date(y, ay, gun).getDay();
      const haftaSonu = hs === 0 || hs === 6;
      if (ay !== oncekiAy) {
        satirlar.push(xlSatir([ui.h(AY_ADLARI[ay] + " " + y, ui.st.ay(), colSpan)], 18));
        oncekiAy = ay;
      }
      const hucreler = [ui.h(tarihGoster(tarih) + " " + gunAdi(tarih), ui.st.tarih(haftaSonu))];
      daireler.forEach((d, di) => {
        const renk = ui.hex(daireRenk(d, di));
        const hucre = excelDaireHucreleri(gunDurumuHarita(harita, d.id, tarih), tarih);
        (hucre.hucreler || []).forEach((txt, ci) => {
          hucreler.push(ui.h(txt, ci === 5 ? ui.st.daireNot(renk) : ui.st.daireTd(renk)));
        });
      });
      satirlar.push(xlSatir(hucreler, 16));
    });

    const kolonlar = [18];
    daireler.forEach(() => kolonlar.push(6, 14, 12, 16, 18, 24));
    window.APARTIM.excelKitap.sayfa(kitap, {
      ad: "Rezervasyon",
      satirlar,
      kolonlar,
      dondur: { satir: 4, sutun: 1 },
      secili: true,
      sekme: "1E2D3D"
    });
  }

  function excelKirintiOzet(ozet) {
    if (!ozet || !ozet.adet) return "";
    const sira = { TL: 0, USD: 1, EUR: 2 };
    const pbs = Object.keys(ozet.parca || {}).sort((a, b) => (sira[a] ?? 9) - (sira[b] ?? 9) || a.localeCompare(b));
    const tutarlar = pbs.map((pb) => excelTutarYaz(ozet.parca[pb], pb));
    return "Kırıntı " + ozet.adet + (tutarlar.length ? " · " + tutarlar.join(" + ") : "");
  }

  function excelGeceSayisi(rez) {
    const db = window.APARTIM.db;
    if (db?.geceTarihleri && rez?.giris && rez?.cikis) {
      return db.geceTarihleri(rez.giris, rez.cikis).length;
    }
    return Number(rez?.toplamGece) || 0;
  }

  function excelSayfaTahsilat(kitap, y, daireler) {
    const ui = xlArayuz(kitap);
    const db = window.APARTIM.db;
    const tah = window.APARTIM.tahsilat;
    const { bas, bitHaric } = sezonBasBit(y);
    const rezervasyonlar = Object.values(db.durum.rezervasyonlar || {});
    const liste = tah?.odaListeleri
      ? tah.odaListeleri(daireler, rezervasyonlar, bas, bitHaric, "tumu")
      : { map: {}, tamam: 0, acik: 0 };
    const kir = tah?.kirintiTopla?.(liste.map);
    const col = 11;
    const basliklar = ["Oda", "Giriş", "Çıkış", "Gece", "Kategori", "Misafir", "Toplam", "Ödenen", "Kalan", "Durum", "Not"];
    let ozet = (liste.tamam || 0) + " tamam · " + (liste.acik || 0) + " açık";
    const kirMetin = excelKirintiOzet(kir);
    if (kirMetin) ozet += "  —  " + kirMetin;
    if (!liste.tamam && !liste.acik) ozet = "Bu sezonda rezervasyon yok";

    const satirlar = [
      xlSatir([ui.h("APARTIM — Tahsilat · Haziran – Eylül " + y, ui.st.banner(), col)], 22),
      xlSatir([ui.h(ozet, ui.st.alt(), col)], 18),
      xlSatir(basliklar.map((lbl) => ui.h(lbl, ui.st.th())), 18)
    ];

    daireler.forEach((d, di) => {
      const renk = ui.hex(daireRenk(d, di));
      (liste.map?.[d.id] || []).forEach((rez) => {
        const bakiye = db.rezervasyonBakiye?.(rez);
        const pb = bakiye?.fiyatPb || db.rezervasyonGosterimPb?.(rez) || "TL";
        const tamam = !!rez.tahsilatTamamlandi;
        const kirinti = tah?.kirintiBilgi?.(rez);
        const durum = tamam ? (kirinti ? "Kırıntı" : "Tamam") : "Açık";
        const orta = kirinti ? ui.st.kirinti() : (tamam ? ui.st.tamam() : ui.st.acik());
        const sol = kirinti ? ui.st.kirintiSol() : (tamam ? ui.st.tamamSol() : ui.st.acikSol());
        const toplam = bakiye ? excelTutarYaz(bakiye.toplam, pb) : "—";
        const odenen = bakiye ? excelTutarYaz(bakiye.odenen, pb) : "—";
        const kalan = bakiye ? excelTutarYaz(bakiye.kalan, pb) : "—";
        satirlar.push(xlSatir([
          ui.h(daireBaslik(d), ui.st.daireTd(renk)),
          ui.h(rez.giris ? tarihGoster(rez.giris) : "—", orta),
          ui.h(rez.cikis ? tarihGoster(rez.cikis) : "—", orta),
          ui.h(String(excelGeceSayisi(rez)), orta),
          ui.h(excelKategoriAd(rez), orta),
          ui.h(rez.misafirAdi || "—", sol),
          ui.h(toplam, orta),
          ui.h(odenen, orta),
          ui.h(kalan, orta),
          ui.h(durum, orta),
          ui.h(rezNotMetni(rez), sol)
        ], 16));
      });
    });

    if (satirlar.length === 3) {
      satirlar.push(xlSatir([ui.h("Bu sezonda rezervasyon yok", ui.st.tdSol(), col)], 18));
    }

    window.APARTIM.excelKitap.sayfa(kitap, {
      ad: "Tahsilat",
      satirlar,
      kolonlar: [16, 14, 14, 8, 14, 22, 16, 16, 16, 12, 28],
      dondur: { satir: 3 },
      sekme: "245C3A"
    });
  }

  function excelYontemSatirlari(r) {
    const db = window.APARTIM.db;
    const liste = db?.odemeYontemleriListele?.() || [];
    const gorulen = new Set();
    const satirlar = [];
    const ekle = (key, ad) => {
      if (!key || gorulen.has(key)) return;
      gorulen.add(key);
      const pb = (r.tahsilatYontem || {})[key] || { TL: 0, USD: 0, EUR: 0 };
      const tlY = (pb.TL || 0) +
        (window.APARTIM.para && pb.EUR ? window.APARTIM.para.tlKarsiligi(pb.EUR, "EUR") : 0);
      if (!tlY && !pb.USD) return;
      satirlar.push({ ad: ad || db?.odemeYontemiAd?.(key) || key, tl: tlY, usd: pb.USD || 0 });
    };
    liste.forEach((y) => ekle(y.id, y.ad));
    Object.keys(r.tahsilatYontem || {}).forEach((key) => ekle(key, db?.odemeYontemiAd?.(key) || key));
    return satirlar;
  }

  function excelSayfaRapor(kitap, y, daireler) {
    const ui = xlArayuz(kitap);
    const col = 7;
    const app = window.APARTIM.app;
    const sezon = app?.raporVerisi?.({ mod: "yil", yil: y });
    const satirlar = [];
    if (!sezon) {
      satirlar.push(xlSatir([ui.h("APARTIM — Rapor · Haziran – Eylül " + y, ui.st.banner(), col)], 22));
      satirlar.push(xlSatir([ui.h("Rapor verisi hazır değil", ui.st.alt(), col)], 18));
      window.APARTIM.excelKitap.sayfa(kitap, {
        ad: "Rapor", satirlar, kolonlar: [18, 12, 12, 18, 18, 18, 12], dondur: { satir: 2 }, sekme: "15202B"
      });
      return;
    }

    const netEksi = (sezon.netPB?.TL || 0) < 0 || (sezon.netPB?.USD || 0) < 0;
    satirlar.push(xlSatir([
      ui.h("APARTIM — Rapor · Haziran – Eylül " + y, ui.st.banner(), col)
    ], 22));
    satirlar.push(xlSatir([
      ui.h(
        "Gelir " + excelGelirMetin(sezon.gelirPB) +
        "  —  Tahsilat " + excelGelirMetin(sezon.tahsilatPB) +
        "  —  Net " + excelNetMetin(sezon.netPB),
        ui.st.alt(),
        col
      )
    ], 18));

    function bolum(ad) {
      satirlar.push(xlSatir([ui.h(ad, ui.st.bolum(), col)], 18));
    }
    function baslik(etiketler) {
      satirlar.push(xlSatir(etiketler.map((lbl) => ui.h(lbl, ui.st.th())), 16));
    }
    function ozetSatir(ad, deger, eksi) {
      const stil = eksi ? ui.st.acik() : ui.st.td();
      const sol = eksi ? ui.st.acikSol() : ui.st.tdSol();
      satirlar.push(xlSatir([ui.h(ad, sol), ui.h(deger, stil, col - 1)], 16));
    }

    bolum("Özet");
    satirlar.push(xlSatir([
      ui.h("Kalem", ui.st.th()),
      ui.h("Değer", ui.st.th(), col - 1)
    ], 16));
    ozetSatir("Gelir (gece)", excelGelirMetin(sezon.gelirPB));
    ozetSatir("Tahsilat", excelGelirMetin(sezon.tahsilatPB));
    ozetSatir("Harcama (kasa)", excelGelirMetin(sezon.harcamaPB, true), true);
    ozetSatir("Net (tahsilat − harcama)", excelNetMetin(sezon.netPB), netEksi);
    ozetSatir("Toplam gece", String(sezon.toplamGece) + " gece");
    ozetSatir("Doluluk", "%" + Math.round(sezon.doluluk || 0));
    ozetSatir("Rezervasyon", String(sezon.rezSayisi || 0));

    bolum("Tahsilat (ödeme yöntemi)");
    satirlar.push(xlSatir([
      ui.h("Yöntem", ui.st.th()),
      ui.h("TL", ui.st.th()),
      ui.h("USD", ui.st.th()),
      ui.h("", ui.st.th(), 4)
    ], 16));
    const yontemler = excelYontemSatirlari(sezon);
    if (!yontemler.length) {
      satirlar.push(xlSatir([ui.h("Bu dönemde tahsilat yok", ui.st.tdSol(), col)], 16));
    } else {
      yontemler.forEach((yontem) => {
        satirlar.push(xlSatir([
          ui.h(yontem.ad, ui.st.tdSol()),
          ui.h(excelPbMetin(yontem.tl, "TL"), ui.st.td()),
          ui.h(excelPbMetin(yontem.usd, "USD"), ui.st.td()),
          ui.h("", ui.st.td(), 4)
        ], 16));
      });
    }

    bolum("Daire özeti");
    baslik(["Daire", "Rez", "Gece", "Gelir TL", "Gelir USD", "Toplam ≈ TL", "Doluluk"]);
    daireler.forEach((d, di) => {
      const o = sezon.daireOzet?.[d.id] || { gece: 0, rez: 0, gelirPB: { TL: 0, USD: 0, EUR: 0 } };
      const doluluk = sezon.gunSayisi > 0 ? Math.round(o.gece * 100 / sezon.gunSayisi) : 0;
      const tlD = (o.gelirPB.TL || 0) +
        (window.APARTIM.para && o.gelirPB.EUR ? window.APARTIM.para.tlKarsiligi(o.gelirPB.EUR, "EUR") : 0);
      const renk = ui.hex(daireRenk(d, di));
      satirlar.push(xlSatir([
        ui.h(daireBaslik(d), ui.st.daireTd(renk)),
        ui.h(String(o.rez || 0), ui.st.daireTd(renk)),
        ui.h(String(o.gece || 0), ui.st.daireTd(renk)),
        ui.h(excelPbMetin(tlD, "TL"), ui.st.daireTd(renk)),
        ui.h(excelPbMetin(o.gelirPB.USD, "USD"), ui.st.daireTd(renk)),
        ui.h(excelTutarYaz(Math.round(excelPbToplamTl(o.gelirPB)), "TL"), ui.st.daireTd(renk)),
        ui.h("%" + doluluk, ui.st.daireTd(renk))
      ], 16));
    });

    bolum("Aylık kırılım");
    baslik(["Ay", "Gelir", "Tahsilat", "Harcama", "Net", "Gece", "Doluluk"]);
    for (let ay = SEZON_BAS_AY; ay <= SEZON_BIT_AY; ay++) {
      const r = app.raporVerisi({ mod: "ay", yil: y, ay });
      const eksi = (r.netPB?.TL || 0) < 0 || (r.netPB?.USD || 0) < 0;
      const hucre = eksi ? ui.st.acik() : ui.st.td();
      const sol = eksi ? ui.st.acikSol() : ui.st.tdSol();
      satirlar.push(xlSatir([
        ui.h(AY_ADLARI[ay] + " " + y, sol),
        ui.h(excelGelirMetin(r.gelirPB), hucre),
        ui.h(excelGelirMetin(r.tahsilatPB), hucre),
        ui.h(excelGelirMetin(r.harcamaPB, true), hucre),
        ui.h(excelNetMetin(r.netPB), hucre),
        ui.h(String(r.toplamGece || 0), hucre),
        ui.h("%" + Math.round(r.doluluk || 0), hucre)
      ], 16));
    }
    satirlar.push(xlSatir([
      ui.h("Sezon", ui.st.toplamSol()),
      ui.h(excelGelirMetin(sezon.gelirPB), ui.st.toplam()),
      ui.h(excelGelirMetin(sezon.tahsilatPB), ui.st.toplam()),
      ui.h(excelGelirMetin(sezon.harcamaPB, true), ui.st.toplam()),
      ui.h(excelNetMetin(sezon.netPB), ui.st.toplam()),
      ui.h(String(sezon.toplamGece || 0), ui.st.toplam()),
      ui.h("%" + Math.round(sezon.doluluk || 0), ui.st.toplam())
    ], 18));

    window.APARTIM.excelKitap.sayfa(kitap, {
      ad: "Rapor",
      satirlar,
      kolonlar: [28, 22, 22, 22, 22, 16, 12],
      dondur: { satir: 2 },
      sekme: "15202B"
    });
  }

  function excelGiderMi(h) {
    return h?.tip === "gider" || h?.tip === "harcama";
  }

  function excelKalemAd(yontem) {
    const ham = String(yontem || "kasa").toLowerCase();
    const y = ham === "elden" || ham === "nakit" ? "kasa" : ham;
    return window.APARTIM.db?.odemeYontemiAd?.(y) || y || "Nakit";
  }

  function excelKasaOzetMetin(liste) {
    let gelirTl = 0, gelirUsd = 0, giderTl = 0, giderUsd = 0;
    (liste || []).forEach((h) => {
      const t = Number(h.tutar) || 0;
      const gider = excelGiderMi(h);
      if (h.pb === "USD") {
        if (gider) giderUsd += t;
        else gelirUsd += t;
      } else if (gider) giderTl += t;
      else gelirTl += t;
    });
    const netTl = gelirTl - giderTl;
    const netUsd = gelirUsd - giderUsd;
    const imza = (n, pb) => (n < 0 ? "−" : "") + excelTutarYaz(Math.abs(n), pb);
    return "Gelir " + excelTutarYaz(gelirTl, "TL") + " · " + excelTutarYaz(gelirUsd, "USD") +
      "  —  Gider " + excelTutarYaz(giderTl, "TL") + " · " + excelTutarYaz(giderUsd, "USD") +
      "  —  Net " + imza(netTl, "TL") + " · " + imza(netUsd, "USD");
  }

  function excelSayfaKasa(kitap, y, daireler) {
    const ui = xlArayuz(kitap);
    const db = window.APARTIM.db;
    const col = 7;
    const liste = (db.kasaHareketListele?.("tumu") || [])
      .filter((h) => String(h.tarih || "").slice(0, 4) === String(y))
      .sort((a, b) => {
        if (a.tarih !== b.tarih) return String(a.tarih).localeCompare(String(b.tarih));
        return String(a.id).localeCompare(String(b.id));
      });
    const satirlar = [
      xlSatir([ui.h("APARTIM — Kasa · " + y, ui.st.banner(), col)], 22),
      xlSatir([ui.h(liste.length ? excelKasaOzetMetin(liste) : y + " yılında kasa kaydı yok", ui.st.alt(), col)], 18),
      xlSatir(["Tarih", "Oda", "Müşteri", "Kalem", "Tür", "Not", "Miktar"].map((lbl) => ui.h(lbl, ui.st.th())), 18)
    ];
    let oncekiAy = -1;
    liste.forEach((h) => {
      const ay = Number(String(h.tarih || "").slice(5, 7)) - 1;
      if (ay !== oncekiAy && ay >= 0) {
        satirlar.push(xlSatir([ui.h(AY_ADLARI[ay] + " " + y, ui.st.ay(), col)], 18));
        oncekiAy = ay;
      }
      const gider = excelGiderMi(h);
      const orta = gider ? ui.st.acik() : ui.st.tamam();
      const sol = gider ? ui.st.acikSol() : ui.st.tamamSol();
      let oda = "Harici";
      if (h.daireId) {
        const d = daireler.find((x) => x.id === h.daireId);
        oda = d ? daireBaslik(d) : (h.oda || "—");
      }
      const tutar = (gider ? "−" : "+") + excelTutarYaz(h.tutar, h.pb === "USD" ? "USD" : "TL");
      satirlar.push(xlSatir([
        ui.h(h.tarih ? tarihGoster(h.tarih) : "—", orta),
        ui.h(oda, orta),
        ui.h(h.musteri || "—", sol),
        ui.h(excelKalemAd(h.yontem), orta),
        ui.h(gider ? "Gider" : "Gelir", orta),
        ui.h(h.not || "—", sol),
        ui.h(tutar, orta)
      ], 16));
    });
    if (!liste.length) {
      satirlar.push(xlSatir([ui.h(y + " yılında kasa kaydı yok", ui.st.tdSol(), col)], 18));
    }
    window.APARTIM.excelKitap.sayfa(kitap, {
      ad: "Kasa",
      satirlar,
      kolonlar: [14, 16, 22, 14, 10, 28, 16],
      dondur: { satir: 3 },
      sekme: "7A4450"
    });
  }

  async function excelRaporIndir() {
    const db = window.APARTIM.db;
    if (!db?.durum.yuklendi) {
      window.APARTIM.toast?.("Veriler henüz yüklenmedi", "uyari");
      return;
    }

    const ek = window.APARTIM.excelKitap;
    if (!ek?.yeni || !ek.uint8) {
      window.APARTIM.toast?.("Excel oluşturucu yüklenmedi", "hata");
      return;
    }

    try {
      const y = sezonYil();
      const daireler = dairelerOzetSirasi(db);
      const gunler = sezonGunleri(y);
      const { bas, bit } = sezonBasBit(y);
      const harita = gunHaritasiOlustur(db, daireler, bas, bit);
      const kitap = ek.yeni();
      excelSayfaRezervasyon(kitap, y, daireler, gunler, harita);
      excelSayfaTahsilat(kitap, y, daireler);
      excelSayfaRapor(kitap, y, daireler);
      excelSayfaKasa(kitap, y, daireler);

      const dosyaAdi = "Apartim-" + y + "-Haziran-Eylul.xlsx";
      const blob = ek.blob ? ek.blob(kitap) : new Blob([ek.uint8(kitap)], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      });

      if (window.APARTIM.dosyaIndir) {
        await window.APARTIM.dosyaIndir(blob, dosyaAdi, {
          baslik: "Apartım raporu",
          basariMesaj: "Excel indirildi — sayfalar: Rezervasyon, Tahsilat, Rapor, Kasa",
          mobilPaylasMesaj: "Excel veya Numbers seçin — dört sayfa alttaki sekmelerde",
          mobilIndirMesaj: "Excel indirildi — alttaki sayfalar: Rezervasyon, Tahsilat, Rapor, Kasa"
        });
        return;
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = dosyaAdi;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      window.APARTIM.toast?.("Excel indirildi — sayfalar: Rezervasyon, Tahsilat, Rapor, Kasa", "basari");
    } catch (err) {
      console.error("excelRaporIndir", err);
      window.APARTIM.toast?.("Rapor oluşturulamadı", "hata");
    }
  }

  function yatayModGuncelle() {
    window.APARTIM.app?.yatayModGuncelle?.();
  }

  async function yonKilidiAc() {
    return window.APARTIM.app?.yonKilidiAc?.();
  }

  const TAM_EKRAN_MODAL_IDLER = ["modal-odeme"];

  function tamEkranWrap() {
    return document.querySelector("#tab-rezervasyonlar .rez-ozet-wrap");
  }

  function tamEkranAcikMi() {
    const wrap = tamEkranWrap();
    if (!wrap) return false;
    return document.fullscreenElement === wrap || wrap.classList.contains("rez-ozet-tam-ekran");
  }

  function rezAraclarEl() {
    return document.getElementById("rez-ozet-araclar");
  }

  function rezAraclarSlot() {
    return document.getElementById("rez-ozet-araclar-slot");
  }

  function rezAraclarUstHost() {
    return document.getElementById("rez-ozet-ust-host");
  }

  /** Araç çubuğu: normalde sekme satırında; tam ekranda tablo sarmalayıcısında */
  function rezAraclarYerlestir(tamEkrana) {
    const el = rezAraclarEl();
    const slot = rezAraclarSlot();
    const host = rezAraclarUstHost();
    if (!el || !slot || !host) return;
    if (tamEkrana) {
      if (el.parentElement !== host) host.appendChild(el);
      host.hidden = false;
      host.setAttribute("aria-hidden", "false");
    } else {
      if (el.parentElement !== slot) slot.appendChild(el);
      host.hidden = true;
      host.setAttribute("aria-hidden", "true");
    }
  }

  function modalRezBodyeAl() {
    const el = document.getElementById("modal-rez");
    if (!el) return;
    const host = modalHost();
    const tamEkran = tamEkranAcikMi();

    if (tamEkran && host) {
      if (!el._rezModalKaynak) {
        el._rezModalKaynak = { parent: el.parentElement, next: el.nextSibling };
      }
      host.setAttribute("aria-hidden", "false");
      if (el.parentElement !== host) host.appendChild(el);
      return;
    }

    if (el.parentElement?.id === "rez-ozet-modal-host") {
      document.body.appendChild(el);
    } else if (el.parentElement !== document.body) {
      document.body.appendChild(el);
    }
    host?.setAttribute("aria-hidden", "true");
  }

  function modalHost() {
    return document.getElementById("rez-ozet-modal-host");
  }

  function tamEkranaModallariTasi(tasi) {
    const host = modalHost();
    if (!host) return;
    TAM_EKRAN_MODAL_IDLER.forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (tasi) {
        if (!el._tamEkranKaynak) {
          el._tamEkranKaynak = { parent: el.parentElement, next: el.nextSibling };
        }
        host.appendChild(el);
      } else if (el._tamEkranKaynak) {
        const k = el._tamEkranKaynak;
        k.parent.insertBefore(el, k.next);
        delete el._tamEkranKaynak;
      }
    });
    host.setAttribute("aria-hidden", tasi ? "false" : "true");
  }

  async function tamEkranKapat() {
    const wrap = tamEkranWrap();
    if (!wrap) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
    } catch (e) { /* yoksay */ }
    wrap.classList.remove("rez-ozet-tam-ekran");
    document.body.classList.remove("rez-ozet-tam-ekran");
    rezAraclarYerlestir(false);
    tamEkranaModallariTasi(false);
    try {
      if (screen.orientation && typeof screen.orientation.unlock === "function") {
        screen.orientation.unlock();
      }
    } catch (e) { /* yoksay */ }
    yatayModGuncelle();
    modalRezBodyeAl();
  }

  async function tamEkranYatay() {
    const wrap = tamEkranWrap();
    if (!wrap) return;

    if (tamEkranAcikMi()) {
      await tamEkranKapat();
      return;
    }

    try {
      rezAraclarYerlestir(true);
      tamEkranaModallariTasi(true);
      await yonKilidiAc();

      if (wrap.requestFullscreen) {
        await wrap.requestFullscreen();
      } else if (wrap.webkitRequestFullscreen) {
        wrap.webkitRequestFullscreen();
      } else {
        wrap.classList.add("rez-ozet-tam-ekran");
        document.body.classList.add("rez-ozet-tam-ekran");
      }

      try {
        if (screen.orientation && typeof screen.orientation.lock === "function") {
          await screen.orientation.lock("landscape");
        }
      } catch (e) { /* yoksay */ }

      yatayModGuncelle();
      modalRezBodyeAl();
      window.APARTIM.toast?.("Tam ekran — çıkmak için Yatay'a tekrar dokunun", "bilgi");
    } catch (err) {
      await tamEkranKapat();
      window.APARTIM.toast?.("Tam ekran açılamadı; telefonu yan çevirin", "uyari");
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    modalRezBodyeAl();
    tamEkranaModallariTasi(false);
    rezAraclarYerlestir(false);
    odemeModalBagla();
    etkilesimBagla(document.querySelector("#tab-rezervasyonlar .rez-ozet-scroll"));
    formasyonMenuGuncelle();
    document.querySelectorAll(".ayar-formasyon-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        formasyonSec(btn.dataset.formasyon);
      });
    });
    document.getElementById("ayar-formasyon-sabitle")?.addEventListener("click", (e) => {
      e.stopPropagation();
      formasyonSabitle();
    });
    document.getElementById("rez-ozet-bugun")?.addEventListener("click", buguneGit);
    document.getElementById("rez-ozet-tam")?.addEventListener("click", tamEkranYatay);
    document.getElementById("rez-ozet-rapor")?.addEventListener("click", excelRaporIndir);
    window.addEventListener("resize", () => {
      const table = document.querySelector("#rez-ozet-tablo .rez-ozet-table");
      if (table) stickyBaslikOlcul(table);
    });
    document.addEventListener("fullscreenchange", () => {
      modalRezBodyeAl();
      if (document.fullscreenElement === tamEkranWrap()) {
        rezAraclarYerlestir(true);
        return;
      }
      const wrap = tamEkranWrap();
      if (wrap?.classList.contains("rez-ozet-tam-ekran")) {
        tamEkranKapat();
      } else {
        rezAraclarYerlestir(false);
        tamEkranaModallariTasi(false);
      }
    });
  });

  document.addEventListener("apartim:gorunum-degisti", tabloCizPlanla);

  document.addEventListener("apartim:veri-degisti", (ev) => {
    const sebep = ev.detail?.sebep;
    /* Kasa/kur/temizlik değişince ağır özet tablosunu yeniden çizme */
    if (
      sebep === "kasa-harcama" ||
      sebep === "temizlik-kayit" ||
      sebep === "doviz-kurlari"
    ) {
      return;
    }
    tabloCizPlanla();
  });

  document.addEventListener("apartim:gun-degisti", tabloCizPlanla);

  /** Tahsilat listesinden ödeme ekranını açar. */
  function tahsilatAc(rezId, tarih) {
    const hucre = document.createElement("td");
    hucre.dataset.rezId = rezId || "";
    hucre.dataset.tarih = tarih || "";
    odenenHucreDuzenle(hucre);
  }

  window.APARTIM.rezOzet = {
    tabloCiz, tabloCizPlanla, rezSekmeAc, buguneGit, konumKoru,
    tamEkranKapat, modalRezBodyeAl, sutunOlculYenile, tahsilatAc
  };
})();
