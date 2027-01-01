/* =========================================================
   APARTIM — Kayıt kontrolü (salt okunur)
   Tutarı hatalı görünen kayıtları listeler, hiçbir şey yazmaz.
   ========================================================= */

(function () {
  "use strict";

  /* Kur ve kuruş farkları uyarı üretmesin */
  const PAY = 1.05;

  function el(id) { return document.getElementById(id); }

  function gun(iso) {
    const p = String(iso || "").split("-");
    return p.length === 3 ? p[2] + "." + p[1] + "." + p[0] : "";
  }

  function tutarYaz(tl, usd) {
    const para = window.APARTIM.para;
    const parca = [];
    if (tl > 0) parca.push(para.formatTutar(tl, "TL"));
    if (usd > 0) parca.push(para.formatTutar(usd, "USD"));
    return parca.join(" + ");
  }

  function odemeBulgulari(rez) {
    const db = window.APARTIM.db;
    const para = window.APARTIM.para;
    const out = [];
    const toplam = db.rezervasyonToplamTl(rez);
    const liste = db.rezervasyonOdenenListe(rez);

    let katBulundu = false;
    liste.forEach((k) => {
      const tl = Number(k.tutarTl) || 0;
      if (!(toplam > 0) || tl <= toplam * PAY) return;
      /* 1.234,50 → 12.345 ve 1.234,56 → 123.456: virgülün kaybolduğu eski hata */
      const kat = [10, 100].find((n) => tl / n <= toplam * PAY);
      if (!kat) return;
      katBulundu = true;
      out.push({
        tur: "odeme",
        tarih: k.tarih,
        baslik: kat + " kat büyük olabilir",
        metin: gun(k.tarih) + " tahsilatı " + tutarYaz(tl, 0) + ", konaklama " +
          para.formatTutar(toplam, "TL") + ". Doğrusu " + para.formatTutar(tl / kat, "TL") + " olabilir."
      });
    });

    const gorulen = {};
    liste.forEach((k) => {
      const tl = Number(k.tutarTl) || 0;
      const usd = Number(k.tutarUsd) || 0;
      const ham = tl || usd ? 0 : Number(k.tutar) || 0;
      const iz = [k.tarih, tl, usd, ham, k.yontem].join("|");
      gorulen[iz] = gorulen[iz] || { k, tl, usd, ham, adet: 0 };
      gorulen[iz].adet++;
    });
    let ciftVar = false;
    Object.values(gorulen).filter((g) => g.adet > 1).forEach((g) => {
      ciftVar = true;
      out.push({
        tur: "odeme",
        tarih: g.k.tarih,
        baslik: "Aynı ödeme " + g.adet + " kez",
        metin: gun(g.k.tarih) + " günü " +
          (g.ham ? para.formatTutar(g.ham, para.rezParaBirimi(rez)) : tutarYaz(g.tl, g.usd)) + " " +
          g.adet + " kez yazılmış."
      });
    });

    const odenen = db.rezervasyonOdenenToplamTl(rez);
    if (!katBulundu && !ciftVar && toplam > 0 && odenen > toplam * PAY) {
      out.push({
        tur: "odeme",
        tarih: liste[liste.length - 1]?.tarih || rez.giris,
        baslik: "Tahsilat toplamı aşıyor",
        metin: "Konaklama " + para.formatTutar(toplam, "TL") + ", tahsilat " + para.formatTutar(odenen, "TL") + "."
      });
    }
    return out;
  }

  /** Birimi kaymış gece fiyatı: odanın fiyatının onda birinden az veya on katından çok */
  function fiyatBulgusu(rez) {
    const db = window.APARTIM.db;
    const para = window.APARTIM.para;
    const oda = Number(db.daireGetir(rez.daireId)?.gunlukUcret) || 0;
    if (!(oda > 0)) return [];
    const kur = para.kurlariGetir();
    const gece = db.geceSayisi(rez.giris, rez.cikis);
    for (let i = 1; i <= gece; i++) {
      const g = db.rezervasyonGeceKaydi(rez, i);
      const tl = para.tlKarsiligi(g.tutar, g.pb, {
        USD: Number(rez.kurUsd) || kur.USD,
        EUR: Number(rez.kurEur) || kur.EUR
      });
      if (!(tl > 0) || (tl >= oda / 10 && tl <= oda * 10)) continue;
      return [{
        tur: "fiyat",
        tarih: rez.giris,
        baslik: "Para birimi yanlış olabilir",
        metin: i + ". gece " + para.formatTutar(g.tutar, g.pb) + "; odanın günlük ücreti " +
          para.formatTutar(oda, "TL") + "."
      }];
    }
    return [];
  }

  function tara() {
    const db = window.APARTIM.db;
    const out = [];
    Object.values(db.durum.rezervasyonlar).forEach((rez) => {
      if (!rez) return;
      odemeBulgulari(rez).concat(fiyatBulgusu(rez)).forEach((b) => {
        out.push(Object.assign({ rezId: rez.id, giris: rez.giris, rez }, b));
      });
    });
    return out.sort((a, b) => (a.giris < b.giris ? 1 : a.giris > b.giris ? -1 : 0));
  }

  function satir(b) {
    const daire = window.APARTIM.db.daireGetir(b.rez.daireId);
    const li = document.createElement("li");
    li.className = "robust-oge";
    const metin = document.createElement("div");
    metin.className = "robust-oge-metin";
    const baslik = document.createElement("div");
    baslik.className = "robust-oge-baslik";
    baslik.textContent = (b.rez.misafirAdi || "Misafir") + " ";
    const rozet = document.createElement("span");
    rozet.className = "robust-rozet supheli";
    rozet.textContent = b.baslik;
    baslik.appendChild(rozet);
    const yer = document.createElement("div");
    yer.className = "robust-kaynak";
    yer.textContent = (daire?.ad || "Oda") + " · " + gun(b.rez.giris) + " – " + gun(b.rez.cikis);
    const aciklama = document.createElement("div");
    aciklama.className = "robust-ozet";
    aciklama.textContent = b.metin;
    metin.append(baslik, yer, aciklama);
    const ac = document.createElement("button");
    ac.type = "button";
    ac.className = "btn-secondary robust-geri-btn";
    ac.textContent = "Aç";
    ac.addEventListener("click", () => {
      modalKapat();
      if (b.tur === "odeme") window.APARTIM.rezOzet.tahsilatAc(b.rezId, b.tarih);
      else window.APARTIM.rezervasyon.duzenle(b.rezId);
    });
    li.append(metin, ac);
    return li;
  }

  function modalAc() {
    const db = window.APARTIM.db;
    if (!db?.durum?.yuklendi) {
      window.APARTIM.toast("Veriler henüz yüklenmedi", "uyari");
      return;
    }
    const bulgular = tara();
    const adet = Object.keys(db.durum.rezervasyonlar).length;
    el("kontrol-durum").textContent = bulgular.length
      ? adet + " rezervasyon tarandı, " + bulgular.length + " kayda bakmanız iyi olur."
      : adet + " rezervasyon tarandı, hatalı görünen kayıt yok.";
    el("kontrol-liste").replaceChildren(...bulgular.map(satir));
    el("modal-kontrol").classList.remove("hidden");
    window.APARTIM.app?.modalAcikGuncelle?.();
  }

  function modalKapat() {
    el("modal-kontrol").classList.add("hidden");
    window.APARTIM.app?.modalAcikGuncelle?.();
  }

  document.addEventListener("DOMContentLoaded", () => {
    el("ayar-kontrol")?.addEventListener("click", modalAc);
    el("kontrol-close")?.addEventListener("click", modalKapat);
    el("kontrol-kapat")?.addEventListener("click", modalKapat);
    el("modal-kontrol")?.addEventListener("click", (e) => {
      if (e.target.id === "modal-kontrol") modalKapat();
    });
  });

  window.APARTIM = window.APARTIM || {};
  window.APARTIM.kontrol = { tara };
})();
