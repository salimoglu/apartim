/* =========================================================
   APARTIM — Aylık takvim
   Belirli bir daire için ay görünümü; dolu/boş gün renkleri.
   Hücreye tıklamak: boşsa yeni rezervasyon, doluysa detay açar.
   ========================================================= */

(function () {
  "use strict";

  const AY_ADLARI = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
                     "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
  const GUN_ADLARI = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];

  const durum = { daireId: null, yil: null, ay: null }; // ay: 0-11

  function bugun() { return new Date(); }
  function pad(n) { return String(n).padStart(2, "0"); }
  function iso(y, m, d) { return y + "-" + pad(m + 1) + "-" + pad(d); }

  function ayOlustur(daireId, yil, ay) {
    durum.daireId = daireId;
    if (yil == null || ay == null) {
      const gor = window.APARTIM.gorunum;
      if (gor) {
        durum.yil = gor.seciliYil();
        const bugun = gor.bugunISO();
        durum.ay = Number(bugun.slice(5, 7)) - 1;
      } else {
        const b = bugun();
        durum.yil = b.getFullYear();
        durum.ay = b.getMonth();
      }
    } else {
      durum.yil = yil;
      durum.ay = ay;
    }
    ciz();
  }

  function git(yon) {
    let y = durum.yil, m = durum.ay + yon;
    if (m < 0) { m = 11; y--; }
    else if (m > 11) { m = 0; y++; }
    /* yilSec eşzamanlı olarak ayı bugüne çeker; hedef ay ondan sonra yazılır */
    window.APARTIM.gorunum?.yilSec?.(y);
    durum.yil = y; durum.ay = m;
    ciz();
  }
  function bugunYap() {
    window.APARTIM.gorunum?.yilSec?.(window.APARTIM.gorunum?.gercekYil?.() ?? new Date().getFullYear());
    const gor = window.APARTIM.gorunum;
    if (gor) {
      durum.yil = gor.seciliYil();
      const bugun = gor.bugunISO();
      durum.ay = Number(bugun.slice(5, 7)) - 1;
    } else {
      const b = bugun();
      durum.yil = b.getFullYear();
      durum.ay = b.getMonth();
    }
    ciz();
  }

  function fmt(n) { return Number(n || 0).toLocaleString("tr-TR"); }

  function tarihEtiket(isoT) {
    const p = String(isoT || "").split("-").map(Number);
    if (p.length < 3 || !p[0]) return isoT || "";
    const dt = new Date(p[0], p[1] - 1, p[2]);
    return dt.toLocaleDateString("tr-TR", {
      weekday: "long", day: "numeric", month: "long", year: "numeric"
    });
  }

  function hoverDestekli() {
    return window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  }

  function esc(s) {
    return String(s || "").replace(/[&<>"]/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]));
  }

  function kisaAd(ad, maxLen) {
    const s = String(ad || "");
    const m = maxLen || 10;
    return s.length > m ? s.slice(0, m - 1) + "…" : s;
  }

  /** Özet tablo ile uyumlu: gece no, kategori, o gecenin ücreti */
  function konakBilgi(rez, tarih, hucreTip) {
    const db = window.APARTIM.db;
    if (!db || !rez) return null;
    const toplamGece = db.geceSayisi(rez.giris, rez.cikis);
    let geceNo = db.geceSayisi(rez.giris, tarih) + 1;
    let geceEtiket = "";

    if (hucreTip === "checkout") {
      geceNo = Math.max(1, toplamGece);
      geceEtiket = toplamGece + " gece";
    } else if (hucreTip === "checkin") {
      geceNo = 1;
      geceEtiket = "1/" + toplamGece;
    } else {
      geceNo = Math.min(Math.max(1, geceNo), Math.max(1, toplamGece));
      geceEtiket = geceNo + "/" + toplamGece;
    }

    const gece = db.rezervasyonGeceKaydi(rez, geceNo);
    const para = window.APARTIM.para;
    const ucretTam = para ? para.formatTutar(gece.tutar, gece.pb) : fmt(gece.tutar) + " " + gece.pb;
    return {
      ad: kisaAd(rez.misafirAdi || "Misafir", 12),
      geceEtiket,
      simge: db.musteriKaynagiSimge(rez.kaynakId),
      ucretKisa: fmt(gece.tutar) + (gece.pb === "TL" ? "" : para?.simge(gece.pb) || gece.pb),
      ucretTam,
      title: (rez.misafirAdi || "Misafir") + " • " + rez.giris + " → " + rez.cikis +
        " • " + geceEtiket + " • " + ucretTam
    };
  }

  function rezBilgiHtml(bilgi) {
    if (!bilgi) return "";
    return (
      '<div class="takvim-rez">' +
        '<div class="takvim-rez-ad">' + esc(bilgi.ad) + '</div>' +
        '<div class="takvim-rez-meta">' +
          '<span class="takvim-rez-gece">' + esc(bilgi.geceEtiket) + '</span>' +
          '<span class="takvim-rez-kat" title="Kaynak">' + esc(bilgi.simge) + '</span>' +
          '<span class="takvim-rez-ucret">' + esc(bilgi.ucretKisa) + '</span>' +
        '</div>' +
      '</div>'
    );
  }

  const UZUN_BAS_MS = 450;

  function rezDetayHtml(rez, isoT, hucreTip, baslikEtiket) {
    const db = window.APARTIM.db;
    if (!db || !rez) return "";
    const bilgi = konakBilgi(rez, isoT, hucreTip);
    if (!bilgi) return "";
    const toplam = db.rezervasyonToplamGosterim(rez);
    const toplamGece = db.geceSayisi(rez.giris, rez.cikis);
    const kaynak = db.musteriKaynagiAd(rez.kaynakId) || "—";
    const odenen = db.rezervasyonOdenenToplam(rez);
    const kalan = db.rezervasyonKalanHesapla(rez);
    const pb = db.rezervasyonGosterimPb?.(rez) ||
      window.APARTIM.para?.rezParaBirimi(rez) || "TL";
    const fmtPb = (n) => window.APARTIM.para
      ? window.APARTIM.para.formatTutar(n, pb)
      : fmt(n) + " TL";
    const esik = pb === "USD" ? 0.01 : 0.5;
    const tamam = !!rez.tahsilatTamamlandi;
    const ok = ' <span class="rez-ozet-tahsilat-ok">✓</span>';
    let durumSatir = "";
    if (kalan < -esik) {
      durumSatir = '<div class="takvim-detay-satir"><span>Fazla</span><strong>' +
        esc(fmtPb(-kalan)) + (tamam ? ok : "") + "</strong></div>";
    } else if (kalan > esik) {
      durumSatir = '<div class="takvim-detay-satir"><span>' +
        (tamam ? "Durum" : "Kalan") + "</span><strong>" +
        esc(fmtPb(kalan)) + (tamam ? ok : "") + "</strong></div>";
    } else if (tamam || odenen > 0) {
      durumSatir = '<div class="takvim-detay-satir"><span>Durum</span><strong>Tahsilat tamam' +
        ok + "</strong></div>";
    }

    return (
      '<div class="takvim-detay-blok">' +
        (baslikEtiket
          ? '<div class="takvim-detay-etiket">' + esc(baslikEtiket) + "</div>"
          : "") +
        '<div class="takvim-detay-ad">' + esc(rez.misafirAdi || "Misafir") + "</div>" +
        '<div class="takvim-detay-satir"><span>Giriş</span><strong>' + esc(rez.giris) + "</strong></div>" +
        '<div class="takvim-detay-satir"><span>Çıkış</span><strong>' + esc(rez.cikis) + "</strong></div>" +
        '<div class="takvim-detay-satir"><span>Kalacağı gün</span><strong>' +
          esc(bilgi.geceEtiket) + "</strong></div>" +
        '<div class="takvim-detay-satir"><span>Kaynak</span><strong>' +
          esc(bilgi.simge + " " + kaynak) + "</strong></div>" +
        '<div class="takvim-detay-satir"><span>Bu gece</span><strong>' +
          esc(bilgi.ucretTam) + "</strong></div>" +
        '<div class="takvim-detay-satir"><span>Ort. fiyat</span><strong>' +
          esc(fmtPb(toplamGece ? toplam / toplamGece : 0)) + "</strong></div>" +
        '<div class="takvim-detay-satir"><span>Toplam</span><strong>' +
          esc(fmtPb(toplam)) + "</strong></div>" +
        (odenen > 0
          ? '<div class="takvim-detay-satir"><span>Tahsilat</span><strong>' +
            esc(fmtPb(odenen)) + "</strong></div>"
          : "") +
        durumSatir +
      "</div>"
    );
  }

  function turnoverDetayHtml(isoT, cikis, giris) {
    return (
      rezDetayHtml(cikis, isoT, "checkout", "CHECK OUT") +
      rezDetayHtml(giris, isoT, "checkin", "CHECK IN")
    );
  }

  function daireGunDetayHtml(daireId, isoT) {
    const db = window.APARTIM.db;
    if (!db || !daireId || !isoT) return "";
    const gd = db.daireGunDurumu(daireId, isoT);
    if (gd.tip === "turnover") {
      return turnoverDetayHtml(isoT, gd.cikis, gd.giris);
    }
    const rez = gd.rez;
    if (!rez) return "";
    let hucreTip = "konak";
    if (gd.tip === "checkin") hucreTip = "checkin";
    else if (gd.tip === "checkout") hucreTip = "checkout";
    return rezDetayHtml(rez, isoT, hucreTip, null);
  }

  function takvimDetayKapat() {
    document.getElementById("takvim-detay-pop")?.classList.add("hidden");
  }

  function takvimDetayGoster(html, tarih, onDuzenle) {
    if (!html) return;
    let pop = document.getElementById("takvim-detay-pop");
    if (!pop) {
      pop = document.createElement("div");
      pop.id = "takvim-detay-pop";
      pop.className = "takvim-detay-pop hidden";
      pop.innerHTML =
        '<div class="takvim-detay-kutu" role="dialog" aria-modal="true">' +
          '<div class="takvim-detay-baslik">' +
            '<span class="takvim-detay-tarih"></span>' +
            '<button type="button" class="takvim-detay-kapat" aria-label="Kapat">×</button>' +
          "</div>" +
          '<div class="takvim-detay-icerik"></div>' +
          '<div class="takvim-detay-alt">' +
            '<button type="button" class="takvim-detay-duzenle hidden">Düzenle</button>' +
            '<p class="takvim-detay-ipucu">Kapatmak için dışarıya veya ×’e dokunun</p>' +
          "</div>" +
        "</div>";
      document.body.appendChild(pop);
      pop.addEventListener("click", (e) => {
        if (e.target === pop || e.target.closest(".takvim-detay-kapat")) {
          takvimDetayKapat();
        }
      });
      /* Kutu tıklamayı dışarıya taşımasın; × bu kutunun içinde olduğu için
         kapat düğmesinde durdurma — yoksa X kartı kapatamaz. */
      pop.querySelector(".takvim-detay-kutu").addEventListener("click", (e) => {
        if (e.target.closest(".takvim-detay-kapat")) return;
        e.stopPropagation();
      });
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && !pop.classList.contains("hidden")) {
          takvimDetayKapat();
        }
      });
    }
    pop.querySelector(".takvim-detay-tarih").textContent = tarihEtiket(tarih) || tarih || "";
    pop.querySelector(".takvim-detay-icerik").innerHTML = html;
    const duzenleBtn = pop.querySelector(".takvim-detay-duzenle");
    if (onDuzenle) {
      duzenleBtn.classList.remove("hidden");
      duzenleBtn.onclick = () => {
        takvimDetayKapat();
        onDuzenle();
      };
    } else {
      duzenleBtn.classList.add("hidden");
      duzenleBtn.onclick = null;
    }
    ozetHoverGizle();
    pop.classList.remove("hidden");
  }

  let hoverZaman = null;

  function ozetHoverElemani() {
    let el = document.getElementById("takvim-ozet-hover");
    if (!el) {
      el = document.createElement("div");
      el.id = "takvim-ozet-hover";
      el.className = "takvim-ozet-hover hidden";
      el.setAttribute("role", "tooltip");
      el.innerHTML = '<div class="takvim-ozet-hover-icerik"></div>';
      document.body.appendChild(el);
    }
    return el;
  }

  function ozetKartKonumla(anchor, kart) {
    const r = anchor.getBoundingClientRect();
    kart.classList.remove("hidden");
    const kr = kart.getBoundingClientRect();
    let top = r.bottom + 8;
    let left = r.left + (r.width / 2) - (kr.width / 2);
    left = Math.max(8, Math.min(left, window.innerWidth - kr.width - 8));
    if (top + kr.height > window.innerHeight - 8) {
      top = r.top - kr.height - 8;
    }
    kart.style.top = Math.max(8, top) + "px";
    kart.style.left = left + "px";
  }

  function ozetHoverGoster(anchorEl, daireId, isoT) {
    if (!hoverDestekli() || !anchorEl) return;
    const html = daireGunDetayHtml(daireId, isoT);
    if (!html) return;
    if (hoverZaman) clearTimeout(hoverZaman);
    hoverZaman = setTimeout(() => {
      hoverZaman = null;
      const kart = ozetHoverElemani();
      kart.querySelector(".takvim-ozet-hover-icerik").innerHTML = html;
      ozetKartKonumla(anchorEl, kart);
    }, 180);
  }

  function ozetHoverGizle() {
    if (hoverZaman) {
      clearTimeout(hoverZaman);
      hoverZaman = null;
    }
    document.getElementById("takvim-ozet-hover")?.classList.add("hidden");
  }

  function ozetKartGoster(daireId, isoT, onDuzenle) {
    const html = daireGunDetayHtml(daireId, isoT);
    if (!html) return;
    takvimDetayGoster(html, isoT, onDuzenle || null);
  }

  function ozetHoverBagla(el, daireId, isoT, onDuzenle) {
    if (!el || !daireId || !isoT) return;
    el.addEventListener("mouseenter", () => ozetHoverGoster(el, daireId, isoT));
    el.addEventListener("mouseleave", ozetHoverGizle);
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      ozetKartGoster(daireId, isoT, onDuzenle);
    });
  }

  function hucreTiklamaBagla(h, onKisa, onUzun) {
    let timer = null;
    let uzunBasildi = false;
    let baslangic = null;

    function temizle() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    }

    h.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      uzunBasildi = false;
      if (!onUzun) return;
      baslangic = { x: e.clientX, y: e.clientY };
      timer = setTimeout(() => {
        uzunBasildi = true;
        temizle();
        try { navigator.vibrate?.(12); } catch (_) { /* yoksay */ }
        onUzun();
      }, UZUN_BAS_MS);
    });

    h.addEventListener("pointermove", (e) => {
      if (!timer || !baslangic) return;
      const dx = e.clientX - baslangic.x;
      const dy = e.clientY - baslangic.y;
      if (dx * dx + dy * dy > 144) temizle();
    });

    h.addEventListener("pointerup", temizle);
    h.addEventListener("pointercancel", temizle);
    h.addEventListener("pointerleave", temizle);

    h.addEventListener("click", (e) => {
      if (uzunBasildi) {
        e.preventDefault();
        e.stopPropagation();
        uzunBasildi = false;
        return;
      }
      onKisa();
    });

    h.addEventListener("contextmenu", (e) => {
      if (onUzun) e.preventDefault();
    });
  }

  function turnoverBilgiHtml(isoT, cikis, giris) {
    const bOut = konakBilgi(cikis, isoT, "checkout");
    const bIn = konakBilgi(giris, isoT, "checkin");
    const satir = (b) => b ? (
      '<div class="takvim-turnover-satir">' +
        '<span class="takvim-turnover-ad">' + esc(b.ad) + '</span>' +
        '<span class="takvim-rez-gece">' + esc(b.geceEtiket) + '</span>' +
        '<span class="takvim-rez-kat">' + esc(b.simge) + '</span>' +
        '<span class="takvim-rez-ucret">' + esc(b.ucretKisa) + '</span>' +
      '</div>'
    ) : "";
    return (
      '<div class="takvim-turnover-stack">' +
        satir(bOut) +
        satir(bIn) +
      "</div>"
    );
  }

  function hucreBilgiEkle(h, gd, rez, isoT) {
    if (gd.tip === "turnover") {
      const info = document.createElement("div");
      info.className = "takvim-gun-bilgi takvim-gun-bilgi-dolu";
      info.innerHTML = turnoverBilgiHtml(isoT, gd.cikis, gd.giris);
      info.title = "OUT: " + (gd.cikis.misafirAdi || "—") + " → IN: " + (gd.giris.misafirAdi || "—");
      h.appendChild(info);
      return;
    }
    if (!rez) return;

    let hucreTip = "konak";
    if (gd.tip === "checkin") hucreTip = "checkin";
    else if (gd.tip === "checkout") hucreTip = "checkout";

    const bilgi = konakBilgi(rez, isoT, hucreTip);
    if (!bilgi) return;

    const info = document.createElement("div");
    info.className = "takvim-gun-bilgi takvim-gun-bilgi-dolu";
    info.innerHTML = rezBilgiHtml(bilgi);
    info.title = bilgi.title;
    h.appendChild(info);
  }

  function gunSinifi(isoTarih) {
    const gd = window.APARTIM.db.daireGunDurumu(durum.daireId, isoTarih);
    const sinif = [];

    if (gd.tip === "turnover") {
      sinif.push("dolu", "turnover", "cikis", "giris");
      return { sinif: sinif.join(" "), gd, rez: gd.giris };
    }
    if (gd.tip === "checkin") {
      sinif.push("dolu", "giris");
      return { sinif: sinif.join(" "), gd, rez: gd.rez };
    }
    if (gd.tip === "checkout") {
      sinif.push("cikis");
      return { sinif: sinif.join(" "), gd, rez: gd.rez };
    }
    if (gd.tip === "konak") {
      sinif.push("dolu");
      return { sinif: sinif.join(" "), gd, rez: gd.rez };
    }
    return { sinif: sinif.join(" "), gd, rez: null };
  }

  function ciz() {
    const baslikEl = document.getElementById("takvim-ay-baslik");
    const grid = document.getElementById("takvim-grid");
    if (!baslikEl || !grid) return;
    baslikEl.textContent = AY_ADLARI[durum.ay] + " " + durum.yil;
    grid.innerHTML = "";

    // Gün başlıkları
    GUN_ADLARI.forEach((g) => {
      const h = document.createElement("div");
      h.className = "takvim-gun-basligi";
      h.textContent = g;
      grid.appendChild(h);
    });

    const ilk = new Date(durum.yil, durum.ay, 1);
    const sonGun = new Date(durum.yil, durum.ay + 1, 0).getDate();
    let hafGun = ilk.getDay() - 1;
    if (hafGun < 0) hafGun = 6;

    // Önceki ay padding (disabled)
    const oncekiSonGun = new Date(durum.yil, durum.ay, 0).getDate();
    for (let i = hafGun - 1; i >= 0; i--) {
      const h = document.createElement("div");
      h.className = "takvim-hucre disabled";
      const no = document.createElement("span");
      no.className = "takvim-gun-no";
      no.textContent = oncekiSonGun - i;
      h.appendChild(no);
      grid.appendChild(h);
    }

    const db = window.APARTIM.db;
    const bg = window.APARTIM.gorunum?.bugunISO?.() || (db ? db.bugunISO() : "");

    for (let d = 1; d <= sonGun; d++) {
      const isoT = iso(durum.yil, durum.ay, d);
      const { sinif, gd, rez } = gunSinifi(isoT);
      const h = document.createElement("div");
      h.className = "takvim-hucre " + sinif;
      if (isoT === bg) h.classList.add("bugun");
      h.dataset.tarih = isoT;

      const no = document.createElement("span");
      no.className = "takvim-gun-no";
      no.textContent = d;
      h.appendChild(no);

      hucreBilgiEkle(h, gd, rez, isoT);

      const duzenle = () => {
        const rezervasyon = window.APARTIM.rezervasyon;
        if (!rezervasyon) {
          window.APARTIM.toast("Rezervasyon modülü yüklenemedi", "hata");
          return;
        }
        if (gd.tip === "turnover") {
          const sec = confirm(
            "CHECK OUT: " + (gd.cikis.misafirAdi || "—") + "\nCHECK IN: " + (gd.giris.misafirAdi || "—") +
            "\n\nGiriş rezervasyonunu düzenlemek için Tamam, çıkış için İptal'e basın."
          );
          const id = rezervasyon.rezIdAl(sec ? gd.giris : gd.cikis);
          if (id) rezervasyon.duzenle(id);
          return;
        }
        if (rez) {
          const id = rezervasyon.rezIdAl(rez);
          if (id) rezervasyon.duzenle(id);
        }
      };

      const kartGoster = () => {
        ozetKartGoster(durum.daireId, isoT, duzenle);
      };

      const bosTik = () => {
        const rezervasyon = window.APARTIM.rezervasyon;
        if (!rezervasyon) {
          window.APARTIM.toast("Rezervasyon modülü yüklenemedi", "hata");
          return;
        }
        rezervasyon.yeni({
          daireId: durum.daireId,
          girisOnseci: isoT
        });
      };

      if (gd.tip === "checkout") {
        /* Out günü: kısa tık → yeni rezervasyon; uzun bas → çıkan misafiri düzenle */
        if (hoverDestekli()) {
          h.addEventListener("mouseenter", () => ozetHoverGoster(h, durum.daireId, isoT));
          h.addEventListener("mouseleave", ozetHoverGizle);
        }
        hucreTiklamaBagla(h, bosTik, () => {
          const id = window.APARTIM.rezervasyon?.rezIdAl?.(gd.rez);
          if (id) window.APARTIM.rezervasyon.duzenle(id);
        });
      } else if (gd.tip === "turnover" || rez) {
        if (hoverDestekli()) {
          h.addEventListener("mouseenter", () => ozetHoverGoster(h, durum.daireId, isoT));
          h.addEventListener("mouseleave", ozetHoverGizle);
        }
        /* Kısa tık: ortadaki bilgi kartı; uzun bas: doğrudan düzenle */
        hucreTiklamaBagla(h, kartGoster, duzenle);
      } else {
        h.addEventListener("click", bosTik);
      }
      grid.appendChild(h);
    }

    // Sonraki ay padding
    const toplam = grid.children.length - 7; // başlıklar hariç
    const eksik = (7 - (toplam % 7)) % 7;
    for (let i = 1; i <= eksik; i++) {
      const h = document.createElement("div");
      h.className = "takvim-hucre disabled";
      const no = document.createElement("span");
      no.className = "takvim-gun-no";
      no.textContent = i;
      h.appendChild(no);
      grid.appendChild(h);
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    document.getElementById("takvim-prev")?.addEventListener("click", () => git(-1));
    document.getElementById("takvim-next")?.addEventListener("click", () => git(1));
    document.getElementById("takvim-bugun")?.addEventListener("click", bugunYap);
  });
  function takvimGorunurMu() {
    if (!durum.daireId) return false;
    const wrap = document.getElementById("daire-wrap");
    return !!(wrap && !wrap.classList.contains("hidden"));
  }

  document.addEventListener("apartim:gorunum-degisti", () => {
    if (!takvimGorunurMu()) return;
    const gor = window.APARTIM.gorunum;
    if (gor) {
      durum.yil = gor.seciliYil();
      const bugun = gor.bugunISO();
      durum.ay = Number(bugun.slice(5, 7)) - 1;
    }
    ciz();
  });
  document.addEventListener("apartim:veri-degisti", (ev) => {
    if (!takvimGorunurMu()) return;
    const sebep = ev.detail?.sebep;
    if (sebep === "kasa-harcama" || sebep === "doviz-kurlari") return;
    ciz();
  });

  window.APARTIM.takvim = {
    ayOlustur,
    yenidenCiz: ciz,
    durum,
    ozetHoverBagla,
    ozetHoverGoster,
    ozetHoverGizle
  };
})();
