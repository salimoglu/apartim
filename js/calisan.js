/* =========================================================
   APARTIM — Çalışan ekranı
   Yalnızca rezervasyon ve ödeme giren çalışan bu ekranı görür;
   takvim, rapor ve kasa burada hiç çizilmez.
   ========================================================= */

(function () {
  "use strict";

  const IKON = {
    takvim: '<path d="M7 2v3M17 2v3M3.5 9h17M5 4.5h14A1.5 1.5 0 0 1 20.5 6v13a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19V6A1.5 1.5 0 0 1 5 4.5zM12 12v5M9.5 14.5h5"/>',
    odeme: '<path d="M3.5 7.5A1.5 1.5 0 0 1 5 6h14a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 18H5a1.5 1.5 0 0 1-1.5-1.5zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM6.5 12h.01M17.5 12h.01"/>',
    geri: '<path d="M15 5l-7 7 7 7"/>',
    ileri: '<path d="M9 5l7 7-7 7"/>',
    tamam: '<path d="M5 12.5l4.5 4.5L19 7.5"/>'
  };
  const GECE_SECENEK = [1, 2, 3, 7];
  /* Ödeme listesi: bitmiş ama borcu kalmış konaklamalar bu kadar gün daha görünür */
  const GECMIS_GUN = 30;

  let gorunum = "ana"; // ana | rez | odeme | tahsil | bitti
  let form = null;
  let arama = "";
  let bitti = null;
  let kaydediyor = false;

  function db() { return window.APARTIM.db; }
  function para() { return window.APARTIM.para; }
  function yetki() { return window.APARTIM.yetki; }
  function kok() { return document.getElementById("calisan"); }
  function toast(m, t) { window.APARTIM.toast?.(m, t || "bilgi"); }

  function svg(ad, boy) {
    return '<svg viewBox="0 0 24 24" width="' + (boy || 24) + '" height="' + (boy || 24) +
      '" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      IKON[ad] + "</svg>";
  }

  /** el("div.sinif", {ozellik}, çocuklar…) — metinler her zaman düz metindir */
  function el(tanim, ozellik, ...cocuk) {
    const [etiket, ...sinif] = tanim.split(".");
    const n = document.createElement(etiket);
    if (sinif.length) n.className = sinif.join(" ");
    Object.entries(ozellik || {}).forEach(([k, v]) => {
      if (v == null || v === false) return;
      if (k === "tik") n.addEventListener("click", v);
      else if (k === "gir") n.addEventListener("input", v);
      else if (k === "ikon") n.innerHTML = v;
      else if (k === "value") n.value = v;
      else n.setAttribute(k, v === true ? "" : v);
    });
    if (etiket === "button") n.type = "button";
    n.append(...cocuk.flat().filter((c) => c != null && c !== false));
    return n;
  }

  function gunKisa(iso) {
    return new Date(iso + "T00:00:00").toLocaleDateString("tr-TR", { day: "numeric", month: "short" });
  }
  function gunUzun(iso) {
    return new Date(iso + "T00:00:00").toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "long" });
  }
  function odaAd(id) { return db().daireGetir(id)?.ad || "Oda"; }
  function aralik(r) { return gunKisa(r.giris) + " – " + gunKisa(r.cikis); }
  function kalan(r) { return { tutar: db().rezervasyonKalanHesapla(r), pb: db().rezervasyonGosterimPb(r) }; }
  function borcVar(r) { return !r.tahsilatTamamlandi && kalan(r).tutar > 0.009; }
  function yerelGun(ms) {
    const d = new Date(ms);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  // ---------- Ortak parçalar ----------
  function baslik(metin, geri) {
    return el("div.cls-baslik", null,
      el("button.cls-geri", { tik: geri || (() => git("ana")), "aria-label": "Geri", ikon: svg("geri", 22) }),
      el("h2", null, metin));
  }

  function alan(etiket, girdi, ipucu) {
    return el("label.cls-alan", null, el("span.cls-etiket", null, etiket), girdi,
      ipucu && el("span.cls-ipucu", null, ipucu));
  }

  function secenekler(liste, secili, onSec, ad) {
    return el("div.cls-secenekler", { role: "group", "aria-label": ad },
      liste.map((s) => el("button.cls-secenek" + (s.id === secili ? ".secili" : ""), {
        "aria-pressed": s.id === secili ? "true" : "false",
        disabled: !!s.kapali,
        tik: () => onSec(s.id)
      }, s.ad, s.alt && el("small", null, s.alt))));
  }

  function tutarAlani(anahtar, pbAnahtar, yenile) {
    const simge = para().simge(form[pbAnahtar]);
    return el("div.cls-tutar", null,
      el("input", {
        type: "text", inputmode: "decimal", placeholder: "0", value: form[anahtar], "data-alan": anahtar,
        "aria-label": "Tutar",
        gir: (e) => { form[anahtar] = e.target.value; yenile(); }
      }),
      el("button.cls-pb", {
        "aria-label": "Para birimi: " + form[pbAnahtar] + ". Dokununca değişir.",
        tik: (e) => {
          form[pbAnahtar] = form[pbAnahtar] === "USD" ? "TL" : "USD";
          e.currentTarget.textContent = para().simge(form[pbAnahtar]);
          e.currentTarget.setAttribute("aria-label", "Para birimi: " + form[pbAnahtar] + ". Dokununca değişir.");
          yenile();
        }
      }, simge));
  }

  function yontemler() {
    return db().odemeYontemleriListele().map((y) => ({ id: y.id, ad: y.ad }));
  }

  function yontemSecimi() {
    const kutu = el("div");
    const ciz = () => kutu.replaceChildren(secenekler(yontemler(), form.yontem, (id) => { form.yontem = id; ciz(); }, "Ödeme şekli"));
    ciz();
    return kutu;
  }

  function odemeDegeri(tutar, pb, not) {
    return {
      tutarTl: pb === "TL" ? tutar : 0,
      tutarUsd: pb === "USD" ? tutar : 0,
      kurUsd: para().kurlariGetir().USD,
      yontem: form.yontem,
      not: not || ""
    };
  }

  function kayitDugmesi(metin, fn) {
    return el("button.cls-kaydet", { "data-alan": "kaydet", tik: fn }, metin);
  }

  async function kaydetSar(fn) {
    if (kaydediyor) return;
    const btn = kok().querySelector("[data-alan=kaydet]");
    const metin = btn?.textContent;
    kaydediyor = true;
    if (btn) { btn.disabled = true; btn.textContent = "Kaydediliyor…"; }
    try {
      await fn();
    } catch (err) {
      console.error("calisan.kaydet", err);
      hata(err?.message || "Kaydedilemedi. Tekrar deneyin.");
    } finally {
      kaydediyor = false;
      if (btn) { btn.disabled = false; btn.textContent = metin; }
    }
  }

  function hata(metin) {
    const h = kok().querySelector(".cls-hata");
    if (!h) { toast(metin, "hata"); return; }
    h.textContent = metin || "";
    if (metin) h.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  // ---------- Ana ekran ----------
  function bugunGirilenler() {
    const uid = window.APARTIM.kullanici?.uid;
    const bugun = yerelGun(Date.now());
    const out = [];
    Object.values(db().durum.rezervasyonlar).forEach((r) => {
      if (!r) return;
      if (r.girenUid === uid && yerelGun(r.olusturulma) === bugun) {
        out.push({ zaman: r.olusturulma, rez: r });
      }
      db().rezervasyonOdenenListe(r).forEach((k) => {
        if (k.girenUid === uid && yerelGun(k.zaman) === bugun) out.push({ zaman: k.zaman, rez: r, odeme: k });
      });
    });
    return out.sort((a, b) => b.zaman - a.zaman);
  }

  function odemeMetni(k) {
    return [
      k.tutarTl > 0 && para().formatTutar(k.tutarTl, "TL"),
      k.tutarUsd > 0 && para().formatTutar(k.tutarUsd, "USD")
    ].filter(Boolean).join(" + ");
  }

  function anaCiz() {
    const ad = String(window.APARTIM.kullanici?.ad || "").trim();
    const kartlar = el("div.cls-kartlar");
    const kart = (sinif, ikon, b, a, fn) => el("button.cls-kart." + sinif, { tik: fn },
      el("span.cls-kart-ikon", { ikon: svg(ikon, 30) }),
      el("span.cls-kart-metin", null, el("strong", null, b), el("span", null, a)),
      el("span.cls-kart-ok", { ikon: svg("ileri", 20) }));
    if (yetki().yazabilir("rezervasyonYaz")) {
      kartlar.append(kart("cls-kart-rez", "takvim", "Rezervasyon gir", "Tarihi seçin, boş odalar çıksın", rezBaslat));
    }
    if (yetki().yazabilir("tahsilatYaz")) {
      kartlar.append(kart("cls-kart-odeme", "odeme", "Ödeme al", "Misafiri bulun, aldığınız tutarı yazın", () => { arama = ""; git("odeme"); }));
    }
    const liste = bugunGirilenler();
    return [
      el("div.cls-selam", null,
        el("h1", null, ad ? "Merhaba " + ad : "Merhaba"),
        el("p", null, gunUzun(yerelGun(Date.now())))),
      kartlar,
      el("h3.cls-altbaslik", null, "Bugün girdikleriniz"),
      liste.length
        ? el("ul.cls-liste", null, liste.map((g) => {
          const ic = [
            el("span.cls-liste-ikon" + (g.odeme ? ".odeme" : ""), { ikon: svg(g.odeme ? "odeme" : "takvim", 18) }),
            el("span.cls-liste-metin", null,
              el("strong", null, g.rez.misafirAdi || "Misafir"),
              el("small", null, odaAd(g.rez.daireId) + " · " + aralik(g.rez))),
            el("span.cls-liste-sag", null, g.odeme ? odemeMetni(g.odeme) : "Düzelt")
          ];
          return el("li", null, g.odeme
            ? el("div.cls-satir", null, ic)
            : el("button.cls-satir", { tik: () => window.APARTIM.rezervasyon.duzenle(g.rez.id) }, ic));
        }))
        : el("p.cls-bos", null, "Henüz kayıt yok. Girdikleriniz burada görünür.")
    ];
  }

  // ---------- Rezervasyon ----------
  function rezBaslat() {
    const bugun = db().bugunISO();
    form = {
      giris: bugun, cikis: db().gunEkleISO(bugun, 1), daireId: "",
      ad: "", telefon: "", kaynakId: "", ucret: "", ucretElle: false, pb: "TL", not: "",
      odemeVar: false, odeme: "", odemePb: "TL", yontem: yontemler()[0]?.id || "kasa"
    };
    git("rez");
  }

  function gece() {
    return form.giris && form.cikis > form.giris ? db().geceSayisi(form.giris, form.cikis) : 0;
  }

  function rezCiz() {
    const tarih = el("div");
    const oda = el("div");
    const ucret = el("div");
    const odeme = el("div");
    const toplam = el("div.cls-toplam");

    const toplamCiz = () => {
      const n = gece();
      const u = para().tutarOku(form.ucret);
      toplam.replaceChildren(
        el("small", null, n ? n + " gece" : "Tarih seçin"),
        el("strong", null, n && u > 0 ? para().formatTutar(n * u, form.pb) : "—"));
    };
    const odaCiz = () => {
      if (!gece()) {
        oda.replaceChildren(el("p.cls-bos", null, "Önce giriş ve çıkış tarihini seçin."));
        return;
      }
      const liste = db().dairelerListele().map((d) => ({
        id: d.id, ad: d.ad || d.id, kapali: !!db().dairedeCakisanRez(d.id, form.giris, form.cikis)
      }));
      if (form.daireId && liste.find((d) => d.id === form.daireId)?.kapali !== false) form.daireId = "";
      const bos = liste.filter((d) => !d.kapali).length;
      oda.replaceChildren(
        el("p.cls-ipucu", null, bos ? bos + " oda boş" : "Bu tarihlerde boş oda yok. Tarihi değiştirin."),
        secenekler(liste.map((d) => Object.assign(d, { alt: d.kapali ? "Dolu" : "Boş" })), form.daireId, (id) => {
          form.daireId = id;
          if (!form.ucretElle) {
            form.ucret = String(db().daireGetir(id)?.gunlukUcret || "");
            form.pb = "TL";
            ucretCiz();
          }
          odaCiz();
          toplamCiz();
        }, "Oda"));
    };
    const tarihCiz = () => {
      const degis = (k) => (e) => {
        form[k] = e.target.value;
        if (k === "giris" && form.giris && form.cikis <= form.giris) form.cikis = db().gunEkleISO(form.giris, 1);
        tarihCiz(); odaCiz(); toplamCiz();
      };
      const girdi = (k, min) => {
        const i = el("input", { type: "date", value: form[k], min, "data-alan": k });
        i.addEventListener("change", degis(k));
        return i;
      };
      tarih.replaceChildren(
        el("div.cls-iki", null,
          alan("Giriş", girdi("giris")),
          alan("Çıkış", girdi("cikis", form.giris ? db().gunEkleISO(form.giris, 1) : null))),
        secenekler(GECE_SECENEK.map((n) => ({ id: n, ad: n + " gece" })), gece(), (n) => {
          if (!form.giris) return;
          form.cikis = db().gunEkleISO(form.giris, n);
          tarihCiz(); odaCiz(); toplamCiz();
        }, "Gece sayısı"));
    };
    const ucretCiz = () => {
      ucret.replaceChildren(el("div.cls-alan", null, el("span.cls-etiket", null, "Gecelik ücret"),
        tutarAlani("ucret", "pb", () => { form.ucretElle = true; toplamCiz(); })));
    };
    const odemeCiz = () => {
      odeme.replaceChildren(
        secenekler([{ id: false, ad: "Hayır" }, { id: true, ad: "Evet, aldım" }], form.odemeVar,
          (v) => { form.odemeVar = v; odemeCiz(); }, "Ödeme alındı mı"));
      if (!form.odemeVar) return;
      odeme.append(
        el("div.cls-alan", null, el("span.cls-etiket", null, "Alınan tutar"), tutarAlani("odeme", "odemePb", () => {})),
        el("div.cls-alan", null, el("span.cls-etiket", null, "Ödeme şekli"), yontemSecimi()));
    };
    const metin = (k, ozellik) => el("input", Object.assign({
      type: "text", value: form[k], "data-alan": k, gir: (e) => { form[k] = e.target.value; }
    }, ozellik));
    const kaynak = el("div");
    const kaynakCiz = () => kaynak.replaceChildren(secenekler(
      db().musteriKaynaklariListele().map((k) => ({ id: k.id, ad: (k.simge ? k.simge + " " : "") + k.ad })),
      form.kaynakId, (id) => { form.kaynakId = id; kaynakCiz(); }, "Nereden geldi"));

    tarihCiz(); odaCiz(); ucretCiz(); odemeCiz(); kaynakCiz(); toplamCiz();
    const bolum = (no, ad, ...ic) => el("section.cls-bolum", null,
      el("h3", null, el("span.cls-no", null, String(no)), ad), ic);
    return [
      baslik("Rezervasyon gir"),
      bolum(1, "Ne zaman kalacak?", tarih),
      bolum(2, "Hangi oda?", oda),
      bolum(3, "Misafir",
        alan("Ad soyad", metin("ad", { maxlength: 80, autocomplete: "off" })),
        alan("Telefon", metin("telefon", { type: "tel", inputmode: "tel", maxlength: 20, autocomplete: "off" }), "İsteğe bağlı"),
        el("div.cls-alan", null, el("span.cls-etiket", null, "Nereden geldi?"), kaynak),
        ucret,
        alan("Not", metin("not", { maxlength: 200, autocomplete: "off" }), "İsteğe bağlı")),
      yetki().yazabilir("tahsilatYaz") && bolum(4, "Ödeme aldınız mı?", odeme),
      el("p.cls-hata", { role: "alert" }),
      el("div.cls-alt", null, toplam, kayitDugmesi("Kaydet", () => kaydetSar(rezKaydet)))
    ];
  }

  async function rezKaydet() {
    hata("");
    if (!gece()) return hata("Giriş ve çıkış tarihini seçin.");
    if (!form.daireId) return hata("Boş bir oda seçin.");
    if (!form.ad.trim()) return hata("Misafirin adını yazın.");
    if (!form.kaynakId) return hata("Misafirin nereden geldiğini seçin.");
    const ucret = para().tutarOku(form.ucret);
    if (!(ucret > 0)) return hata("Gecelik ücreti yazın.");
    let alinan = 0;
    if (form.odemeVar) {
      alinan = para().tutarOku(form.odeme);
      if (!(alinan > 0)) return hata("Aldığınız tutarı yazın.");
    }
    const veri = {
      daireId: form.daireId, kaynakId: form.kaynakId, misafirAdi: form.ad.trim(), telefon: form.telefon.trim(),
      giris: form.giris, cikis: form.cikis, gunlukUcret: ucret, paraBirimi: form.pb, notlar: form.not.trim(),
      kurUsd: form.pb === "USD" ? para().kurlariGetir().USD : null
    };
    if (alinan) {
      veri.odenenGunleri = { [db().bugunISO()]: [db().odemeKaydiYap(odemeDegeri(alinan, form.odemePb))] };
    }
    const rez = await db().rezervasyonEkle(veri);
    bitti = {
      baslik: "Rezervasyon kaydedildi",
      satirlar: [
        ["Misafir", rez.misafirAdi], ["Oda", odaAd(rez.daireId)], ["Tarih", aralik(rez) + " · " + rez.toplamGece + " gece"],
        ["Toplam", para().formatTutar(db().rezervasyonToplamGosterim(rez), db().rezervasyonGosterimPb(rez))],
        alinan && ["Alınan", para().formatTutar(alinan, form.odemePb)]
      ].filter(Boolean),
      yeni: ["Yeni rezervasyon", rezBaslat]
    };
    git("bitti");
  }

  // ---------- Ödeme ----------
  function odemeListesi() {
    const bugun = db().bugunISO();
    const sinir = db().gunEkleISO(bugun, -GECMIS_GUN);
    const ara = arama.trim().toLocaleLowerCase("tr-TR");
    const sira = (r) => (r.giris <= bugun && r.cikis >= bugun ? 0 : r.giris > bugun ? 1 : 2);
    return Object.values(db().durum.rezervasyonlar)
      .filter((r) => r && r.cikis >= sinir && borcVar(r))
      .filter((r) => !ara || (r.misafirAdi + " " + odaAd(r.daireId)).toLocaleLowerCase("tr-TR").includes(ara))
      .sort((a, b) => sira(a) - sira(b) || (a.giris < b.giris ? -1 : 1));
  }

  function odemeCiz() {
    const liste = el("div", { id: "cls-odeme-liste" });
    const doldur = () => {
      const bugun = db().bugunISO();
      const l = odemeListesi();
      liste.replaceChildren(l.length
        ? el("ul.cls-liste", null, l.map((r) => {
          const k = kalan(r);
          return el("li", null, el("button.cls-satir", { tik: () => tahsilBaslat(r.id) },
            el("span.cls-oda", null, odaAd(r.daireId)),
            el("span.cls-liste-metin", null,
              el("strong", null, r.misafirAdi || "Misafir"),
              el("small", null, aralik(r) + (r.giris <= bugun && r.cikis >= bugun ? " · şu an kalıyor" : ""))),
            el("span.cls-liste-sag", null, el("small", null, "Kalan"), para().formatTutar(k.tutar, k.pb))));
        }))
        : el("p.cls-bos", null, arama ? "Bu adla borcu olan misafir bulunamadı." : "Ödemesi kalan misafir yok."));
    };
    doldur();
    return [
      baslik("Kimden ödeme aldınız?"),
      el("input.cls-ara", {
        type: "search", placeholder: "Misafir adı veya oda", value: arama, "aria-label": "Misafir ara",
        gir: (e) => { arama = e.target.value; doldur(); }
      }),
      liste
    ];
  }

  function tahsilBaslat(rezId) {
    const r = db().durum.rezervasyonlar[rezId];
    form = { rezId, tutar: "", pb: kalan(r).pb === "USD" ? "USD" : "TL", yontem: yontemler()[0]?.id || "kasa", not: "" };
    git("tahsil");
  }

  function tahsilCiz() {
    const r = db().durum.rezervasyonlar[form.rezId];
    const k = kalan(r);
    const uyari = el("p.cls-uyari");
    const girdi = el("div");
    const uyariCiz = () => {
      const t = para().tutarOku(form.tutar) || 0;
      const kur = para().kurlariGetir();
      const fazla = para().tlKarsiligi(t, form.pb, kur) > para().tlKarsiligi(k.tutar, k.pb, kur) * 1.05;
      uyari.textContent = fazla ? "Yazdığınız tutar kalan borçtan fazla. Doğruysa kaydedebilirsiniz." : "";
    };
    const girdiCiz = () => girdi.replaceChildren(tutarAlani("tutar", "pb", uyariCiz));
    girdiCiz();
    return [
      baslik("Ödeme al", () => git("odeme")),
      el("div.cls-borc", null,
        el("strong", null, r.misafirAdi || "Misafir"),
        el("span", null, odaAd(r.daireId) + " · " + aralik(r)),
        el("small", null, "Kalan borç"),
        el("b", null, para().formatTutar(k.tutar, k.pb))),
      el("section.cls-bolum", null,
        el("div.cls-alan", null, el("span.cls-etiket", null, "Aldığınız tutar"), girdi),
        el("button.cls-tamami", {
          tik: () => {
            form.pb = k.pb;
            form.tutar = (Math.round(k.tutar * 100) / 100).toLocaleString("tr-TR", { maximumFractionDigits: 2 });
            girdiCiz();
            uyariCiz();
          }
        }, "Tamamını aldım"),
        uyari,
        el("div.cls-alan", null, el("span.cls-etiket", null, "Ödeme şekli"), yontemSecimi()),
        alan("Not", el("input", { type: "text", maxlength: 200, value: form.not, gir: (e) => { form.not = e.target.value; } }), "İsteğe bağlı")),
      el("p.cls-hata", { role: "alert" }),
      el("div.cls-alt", null, kayitDugmesi("Ödemeyi kaydet", () => kaydetSar(tahsilKaydet)))
    ];
  }

  async function tahsilKaydet() {
    hata("");
    const tutar = para().tutarOku(form.tutar);
    if (!(tutar > 0)) return hata("Aldığınız tutarı yazın.");
    const { rezId, pb } = form;
    const gun = db().bugunISO();
    const rez = await db().rezervasyonOdenenHucreKaydet(rezId, gun, odemeDegeri(tutar, pb, form.not.trim()));
    const odemeId = rez.odenenGunleri[gun][rez.odenenGunleri[gun].length - 1].id;
    const k = kalan(rez);
    bitti = {
      baslik: para().formatTutar(tutar, pb) + " kaydedildi",
      satirlar: [
        ["Misafir", rez.misafirAdi], ["Oda", odaAd(rez.daireId)],
        ["Kalan borç", k.tutar > 0.009 ? para().formatTutar(k.tutar, k.pb) : "Kalmadı"]
      ],
      yeni: ["Başka ödeme al", () => { arama = ""; git("odeme"); }],
      geriAl: async () => {
        await db().rezervasyonOdenenHucreKaydet(rezId, gun, null, { odemeId });
        toast("Ödeme geri alındı", "basari");
        tahsilBaslat(rezId);
      }
    };
    git("bitti");
  }

  // ---------- Sonuç ----------
  function bittiCiz() {
    return [el("div.cls-bitti", null,
      el("span.cls-bitti-ikon", { ikon: svg("tamam", 40) }),
      el("h2", null, bitti.baslik),
      el("dl", null, bitti.satirlar.map(([a, b]) => el("div", null, el("dt", null, a), el("dd", null, b)))),
      el("button.cls-kaydet", { tik: () => git("ana") }, "Ana ekrana dön"),
      el("button.cls-ikincil", { tik: bitti.yeni[1] }, bitti.yeni[0]),
      bitti.geriAl && el("button.cls-metin", { "data-alan": "kaydet", tik: () => kaydetSar(bitti.geriAl) }, "Yanlış girdim, geri al"))];
  }

  // ---------- Akış ----------
  function ciz() {
    const k = kok();
    if (!k || !yetki()?.kayitci?.()) return;
    if (!db().durum.yuklendi) {
      k.replaceChildren(el("p.cls-bos", null, "Yükleniyor…"));
      return;
    }
    const ekran = { ana: anaCiz, rez: rezCiz, odeme: odemeCiz, tahsil: tahsilCiz, bitti: bittiCiz }[gorunum];
    k.replaceChildren(...ekran().filter(Boolean));
  }

  function git(ad) {
    gorunum = ad;
    ciz();
    kok().scrollTop = 0;
  }

  /** Veri gelince yazılan form bozulmaz; yalnızca listeler tazelenir */
  function veriGeldi() {
    if (!yetki()?.kayitci?.()) return;
    if (gorunum === "tahsil" && !db().durum.rezervasyonlar[form.rezId]) return git("odeme");
    const aramada = gorunum === "odeme" && document.activeElement?.matches?.(".cls-ara");
    if (gorunum === "ana" || (gorunum === "odeme" && !aramada) || kok()?.querySelector(":scope > .cls-bos")) ciz();
  }

  document.addEventListener("apartim:veri-degisti", veriGeldi);
  document.addEventListener("apartim:gun-degisti", veriGeldi);
  document.addEventListener("apartim:yetki-degisti", () => {
    if (yetki().kayitci()) { if (!kok()?.childElementCount) ciz(); else veriGeldi(); }
    else kok()?.replaceChildren();
  });
  document.addEventListener("apartim:oturum-kapandi", () => {
    gorunum = "ana"; form = null; bitti = null; arama = "";
    kok()?.replaceChildren();
  });
  document.addEventListener("DOMContentLoaded", () => {
    document.getElementById("topbar-home")?.addEventListener("click", () => {
      if (yetki()?.kayitci?.()) git("ana");
    });
    ciz();
  });
})();
