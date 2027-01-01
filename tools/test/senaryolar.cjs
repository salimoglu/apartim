/* Tarayıcı senaryoları. Her fonksiyon uygulama sayfasının içinde çalışır
   (yardımcılar: sayfa-yardimci.js). Dönen [ad, bulunan, beklenen] üçlüleri karşılaştırılır. */
"use strict";

const SAHIP = { uid: "s1", email: "sahip@test.local", displayName: "Sahip", providerData: [{ providerId: "password" }] };
const PERSONEL = { uid: "p1", email: "personel@test.local", displayName: "Personel", providerData: [{ providerId: "password" }] };
const bayrak = (liste, acik) => Object.fromEntries(liste.map((k) => [k, acik.includes(k)]));
const GORE = ["rezervasyonlar", "tahsilat", "odalar", "rapor", "kasa"];
const YAP = ["rezervasyonYaz", "tahsilatYaz", "odaDuzenle", "kasaYaz", "kaynaklar", "odemeKalemleri", "doviz"];

function bulut(kullanici, ek) {
  return {
    kullanici,
    veri: {
      apartim: {
        uyelik: { s1: "s1", p1: "s1" },
        oteller: {
          s1: Object.assign({
            uyeler: {
              s1: { rol: "sahip", ad: "Sahip", gorebilir: bayrak(GORE, GORE), yapabilir: bayrak(YAP, YAP) },
              p1: {
                rol: "personel", ad: "Ayşe", gorebilir: bayrak(GORE, ["rezervasyonlar", "tahsilat"]),
                yapabilir: bayrak(YAP, ["rezervasyonYaz", "tahsilatYaz"])
              }
            },
            daireler: {
              "oda-1": { id: "oda-1", ad: "1. Oda", gunlukUcret: 1000, sira: 1 },
              "oda-2": { id: "oda-2", ad: "2. Oda", gunlukUcret: 1000, sira: 2 }
            },
            "musteri-kaynaklari": { kapi: { id: "kapi", ad: "Benim Kapım", sira: 1, simge: "K", sistem: true } },
            rezervasyonlar: {
              r1: {
                id: "r1", daireId: "oda-1", misafirAdi: "Ali", giris: "2027-07-01", cikis: "2027-07-04",
                gunlukUcret: 1000, paraBirimi: "TL", kaynakId: "kapi", notlar: "eski not", toplamGece: 3, toplamTutar: 3000
              }
            }
          }, ek || {})
        }
      }
    }
  };
}

module.exports = [
  {
    ad: "Para birimleri kayıtta korunur",
    async fn() {
      const e = await ekle({ gunlukUcret: 50, paraBirimi: "EUR", daireId: oda(0) });
      await db.rezervasyonGuncelle(e.id, { notlar: "x" });
      const not = kayit(e.id);
      /* Eski EUR kayıt formdan kaydedilince de EUR kalır */
      APARTIM.rezervasyon.duzenle(e.id);
      yaz("rez-ucret", "60");
      await formKaydet();
      const form = kayit(e.id);
      const m = await ekle({
        daireId: oda(1), tarihFiyatlari: { "2027-07-05": { tutar: 1000, pb: "TL" }, "2027-07-06": { tutar: 50, pb: "USD" } }
      });
      const geceler = [1, 2, 3].map((n) => { const g = db.rezervasyonGeceKaydi(kayit(m.id), n); return g.tutar + g.pb; });
      /* Yeni kayıtta EUR seçeneği yok */
      APARTIM.rezervasyon.yeni({ daireId: oda(2), girisOnseci: "2027-07-20" });
      const b = $("rez-para-birimi");
      const tur = [b.dataset.pb]; b.click(); tur.push(b.dataset.pb); b.click(); tur.push(b.dataset.pb);
      return [
        ["EUR not değişimi", [not.paraBirimi, not.gunlukUcret], ["EUR", 50]],
        ["EUR formdan", [form.paraBirimi, form.gunlukUcret], ["EUR", 60]],
        ["Karışık geceler", geceler, ["1000TL", "50USD", "1000TL"]],
        ["Yeni kayıt birimleri", tur, ["TL", "USD", "TL"]]
      ];
    }
  },
  {
    ad: "Dolarlı kayıt kendi kurunu korur",
    async fn() {
      const r = await ekle({ daireId: oda(0), gunlukUcret: 100, paraBirimi: "USD", kurUsd: 30 });
      APARTIM.rezervasyon.duzenle(r.id);
      yaz("rez-notlar", "yeni not");
      await formKaydet();
      const a = kayit(r.id);
      APARTIM.rezervasyon.duzenle(r.id);
      yaz("rez-ucret", "110");
      await formKaydet();
      const b = kayit(r.id);
      APARTIM.rezervasyon.yeni({ daireId: oda(1), girisOnseci: "2027-07-20" });
      yaz("rez-misafir", "Yeni");
      yaz("rez-ucret", "100");
      $("rez-para-birimi").click();
      await formKaydet();
      const y = Object.values(db.durum.rezervasyonlar).find((x) => x.misafirAdi === "Yeni");
      return [
        ["Not değişince kur", [a.kurUsd, a.notlar], [30, "yeni not"]],
        ["Fiyat değişince kur", [b.kurUsd, b.gunlukUcret, b.paraBirimi], [30, 110, "USD"]],
        ["Yeni kayıt güncel kur", y.kurUsd, APARTIM.para.kurlariGetir().USD]
      ];
    }
  },
  {
    ad: "Tahsilat düzenleme ve çift dokunuş",
    async fn() {
      const r = await ekle({ daireId: oda(0) });
      const liste = () => db.rezervasyonOdenenListe(kayit(r.id)).map((k) => [k.tutarTl, k.kurUsd]);
      await db.rezervasyonOdenenHucreKaydet(r.id, "2027-07-05", { tutarTl: 1234.5, kurUsd: 30, yontem: "pos" });
      APARTIM.rezOzet.tahsilatAc(r.id, "2027-07-05");
      await bekle(200);
      document.querySelector(".tahsilat-gecmis-satir").click();
      await bekle(100);
      $("odeme-modal-kaydet").click();
      await bekle(300);
      const duzenlenen = liste();
      APARTIM.rezOzet.tahsilatAc(r.id, "2027-07-06");
      await bekle(200);
      yaz("odeme-tutar-tl", "100");
      $("odeme-modal-kaydet").click();
      $("odeme-modal-kaydet").click();
      await bekle(300);
      const oku = APARTIM.para.tutarOku;
      return [
        ["Kuruşlu düzenleme", duzenlenen, [[1234.5, 30]]],
        ["Çift dokunuş", liste().length, 2],
        ["Tutar okuma", ["1.234,50", "1,234.50", "1234.5", "1.000", "0,5", ""].map(oku), [1234.5, 1234.5, 1234.5, 1000, 0.5, null]]
      ];
    }
  },
  {
    ad: "Rapor para birimlerini ayırır",
    async fn() {
      await ekle({
        daireId: oda(0), tarihFiyatlari: {
          "2027-07-05": { tutar: 1000, pb: "TL" }, "2027-07-06": { tutar: 50, pb: "USD" }, "2027-07-07": { tutar: 1000, pb: "TL" }
        }
      });
      await sekme("rapor");
      for (let i = 0; i < 12 && $("rapor-ay-baslik").textContent !== "Temmuz 2027"; i++) $("rapor-next").click();
      const g = APARTIM.app.raporVerisi().gelirPB;
      return [["Gelir", [g.TL, g.USD], [2000, 50]]];
    }
  },
  {
    ad: "Excel içe aktarma mevcut kaydı korur",
    async fn() {
      const r = await ekle({ daireId: oda(0), misafirAdi: "Ali Kaya", giris: "2027-07-10", cikis: "2027-07-14" });
      const ode = (t, tl) => db.rezervasyonOdenenHucreKaydet(r.id, t, { tutarTl: tl, kurUsd: 30, yontem: "pos", not: "n" });
      await ode("2027-07-11", 500); await ode("2027-07-13", 700); await ode("2027-07-20", 100);
      const ad = db.daireGetir(oda(0)).ad;
      const plan = APARTIM.excelImport.planOlustur([
        ["Tarih", ad, "", "", "", "", ""], ["", "G", "Kt", "Fyt", "Ödn", "Ad", "Not"],
        ["11.07.2027", "2", "", "1.000,00₺", "500,00₺", "Ali Kaya", ""],
        ["12.07.2027", "3", "", "1.250,50₺", "", "Ali Kaya", ""],
        ["13.07.2027", "4", "", "1.000,00₺", "Kalan: 2.700₺", "Ali Kaya", ""]
      ]);
      await APARTIM.excelImport.planUygula(plan);
      const k = kayit(r.id);
      return [
        ["Tarihler", [k.giris, k.cikis], ["2027-07-10", "2027-07-14"]],
        ["Fiyatlar", Object.values(k.tarihFiyatlari), [1000, 1000, 1250.5, 1000]],
        ["Tahsilatlar", db.rezervasyonOdenenListe(k).map((o) => [o.tarih, o.tutarTl, o.yontem, o.not]),
          [["2027-07-11", 500, "pos", "n"], ["2027-07-13", 700, "pos", "n"], ["2027-07-20", 100, "pos", "n"]]]
      ];
    }
  },
  {
    ad: "Takvim yıl geçişi, oda ücreti ve kaydırma",
    async fn() {
      await sekme("bina");
      const aylar = "Ocak,Şubat,Mart,Nisan,Mayıs,Haziran,Temmuz,Ağustos,Eylül,Ekim,Kasım,Aralık".split(",");
      const sira = () => { const p = $("bina-ay-baslik").textContent.split(" "); return Number(p[1]) * 12 + aylar.indexOf(p[0]); };
      const bas = sira();
      const adim = [];
      for (let i = 0; i < 13; i++) { $("bina-ay-prev").click(); await bekle(30); adim.push(bas - sira()); }
      for (let i = 0; i < 13; i++) { $("bina-ay-next").click(); await bekle(30); }
      const donus = bas - sira();
      await db.daireGuncelle(oda(1), { gunlukUcret: 900 });
      APARTIM.daire.ac(oda(1));
      yaz("daire-ucret-inp", "");
      await bekle(800);
      const bos = db.daireGetir(oda(1)).gunlukUcret;
      APARTIM.daire.kapat();
      await sekme("rezervasyonlar");
      await bekle(500);
      const sc = document.querySelector(".rez-ozet-scroll");
      APARTIM.rezOzet.konumKoru("2027-07-05");
      sc.scrollTop = 1500;
      await bekle(200);
      await db.daireGuncelle(oda(2), { gunlukUcret: 777 });
      await bekle(700);
      return [
        ["Ay adımları", adim, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]],
        ["Geri dönüş", donus, 0],
        ["Boş ücret kaydedilmez", bos, 900],
        ["Kaydırma yerinde", sc.scrollTop, 1500]
      ];
    }
  },
  {
    ad: "Kayıt kontrolü yalnızca hatalıları bulur ve yazmaz",
    async fn() {
      for (let i = 0; i < 5; i++) await db.daireGuncelle(oda(i), { gunlukUcret: 1000 });
      const ode = (r, tl) => db.rezervasyonOdenenHucreKaydet(r.id, "2027-07-05", { tutarTl: tl, kurUsd: 40, yontem: "pos" });
      const temiz = await ekle({ daireId: oda(0), misafirAdi: "Temiz" });
      await ode(temiz, 1500); await ode(temiz, 1499.5);
      const kat = await ekle({ daireId: oda(1), misafirAdi: "Kat" });
      await ode(kat, 12345);
      const cift = await ekle({ daireId: oda(2), misafirAdi: "Cift" });
      await ode(cift, 500); await ode(cift, 500);
      await ekle({ daireId: oda(3), misafirAdi: "Birim", gunlukUcret: 50 });
      const fazla = await ekle({ daireId: oda(4), misafirAdi: "Fazla" });
      await ode(fazla, 2000); await ode(fazla, 1500);
      await ekle({ daireId: oda(0), misafirAdi: "Dolar", giris: "2027-08-01", cikis: "2027-08-03", gunlukUcret: 40, paraBirimi: "USD", kurUsd: 40 });
      const once = JSON.stringify(db.durum.rezervasyonlar);
      const b = APARTIM.kontrol.tara().map((x) => x.rez.misafirAdi + ":" + x.baslik).sort();
      $("ayar-kontrol").click();
      const satirlar = document.querySelectorAll("#kontrol-liste li");
      const adet = satirlar.length;
      const katSatir = [...satirlar].find((s) => s.textContent.includes("Kat "));
      const metin = katSatir.querySelector(".robust-ozet").textContent;
      katSatir.querySelector("button").click();
      await bekle(200);
      return [
        ["Bulgular", b, ["Birim:Para birimi yanlış olabilir", "Cift:Aynı ödeme 2 kez", "Fazla:Tahsilat toplamı aşıyor", "Kat:10 kat büyük olabilir"]],
        ["Liste", adet, 4],
        ["Öneri", metin.includes("1.234,50"), true],
        ["Tahsilat açıldı", $("odeme-modal-baslik").textContent, "Tahsilat — Kat"],
        ["Veri değişmedi", JSON.stringify(db.durum.rezervasyonlar) === once, true]
      ];
    }
  },
  {
    ad: "Bulut: aynı anda düzenleme ve tahsilat birbirini ezmez",
    tohum: bulut(SAHIP),
    async fn() {
      const yol = "apartim/oteller/s1/rezervasyonlar/r1";
      const s = window.__sunucu;
      /* Form açıkken başka cihaz not ve tahsilat yazar */
      APARTIM.rezervasyon.duzenle("r1");
      const odeme = { id: "p_x", tutar: 500, tutarBirim: "TL", tutarTl: 500, yontem: "pos" };
      s.yaz(yol + "/notlar", "başka cihazın notu");
      s.yaz(yol + "/odenenGunleri/2027-07-01", [odeme]);
      yaz("rez-misafir", "Ali Kaya");
      await formKaydet();
      const a = s.oku(yol);
      /* Diğer cihazın tahsilatı henüz bu cihaza ulaşmamışken tahsilat ekle */
      s.dondur();
      s.yaz(yol + "/odenenGunleri/2027-07-02", [Object.assign({}, odeme, { id: "p_y" })]);
      await db.rezervasyonOdenenHucreKaydet("r1", "2027-07-03", { tutarTl: 250, kurUsd: 30, yontem: "pos" });
      s.coz();
      const b = s.oku(yol);
      const sonYazma = s.yazmalar.filter((y) => y.yol === yol).pop();
      /* Kayıt başka cihazda silinirse kalan parça listede görünmez */
      s.yaz("apartim/oteller/s1/rezervasyonlar/artik", { notlar: "x" });
      await bekle(100);
      /* Değişiklik yoksa yazma yok */
      const n = s.yazmalar.length;
      APARTIM.rezervasyon.duzenle("r1");
      await formKaydet();
      const bosYazma = s.yazmalar.slice(n).filter((y) => y.yol === yol).length;
      /* Tahsilat silme */
      await db.rezervasyonOdenenHucreKaydet("r1", "2027-07-02", null, { odemeId: "p_y" });
      return [
        ["Form yalnızca adı yazar", [a.misafirAdi, a.notlar, a.odenenGunleri["2027-07-01"].length], ["Ali Kaya", "başka cihazın notu", 1]],
        ["Tahsilatlar birleşir", Object.keys(b.odenenGunleri).sort(), ["2027-07-01", "2027-07-02", "2027-07-03"]],
        ["Tahsilat fiyat alanına dokunmaz", Object.keys(sonYazma.deger), ["odenenGunleri/2027-07-03"]],
        ["Artık parça gizli", Object.keys(db.durum.rezervasyonlar), ["r1"]],
        ["Boş kayıt yazmaz", bosYazma, 0],
        ["Silinen tahsilat", Object.keys(s.oku(yol).odenenGunleri).sort(), ["2027-07-01", "2027-07-03"]]
      ];
    }
  },
  {
    ad: "Bulut: fiyat ve tarih alanları birlikte yazılır, kaynak adı korunur",
    tohum: bulut(SAHIP),
    async fn() {
      const yol = "apartim/oteller/s1/rezervasyonlar/r1";
      const s = window.__sunucu;
      APARTIM.rezervasyon.duzenle("r1");
      yaz("rez-ucret", "1200");
      await formKaydet();
      const k = s.oku(yol);
      const anahtar = Object.keys(s.yazmalar.filter((y) => y.yol === yol).pop().deger);
      await bekle(3000);
      return [
        ["Sunucudaki kayıt", [k.gunlukUcret, k.toplamTutar, k.notlar, k.giris], [1200, 3600, "eski not", "2027-07-01"]],
        ["Grup birlikte", ["giris", "cikis", "paraBirimi", "toplamTutar"].every((x) => anahtar.includes(x)), true],
        ["Not yazılmadı", anahtar.includes("notlar"), false],
        ["Kaynak adı", s.oku("apartim/oteller/s1/musteri-kaynaklari/kapi/ad"), "Benim Kapım"]
      ];
    }
  },
  {
    ad: "Bulut: personel durdurulup yeniden açılır, yetkisiz kur uyarısı yok",
    tohum: bulut(PERSONEL),
    async fn() {
      const yol = "apartim/oteller/s1/uyeler/p1";
      const s = window.__sunucu;
      const tostlar = [];
      const asil = APARTIM.toast;
      APARTIM.toast = (m, t) => { tostlar.push(m); asil(m, t); };
      await APARTIM.app.dovizKurlariCanliGuncelle().catch(() => {});
      const uye = s.oku(yol);
      s.yaz(yol, null);
      await bekle(300);
      const durdu = Object.keys(db.durum.rezervasyonlar).length;
      const kilit = document.body.innerText.includes("Girişiniz durduruldu");
      s.yaz(yol, uye);
      await bekle(600);
      return [
        ["Yetki uyarısı yok", tostlar.filter((m) => /yetki/i.test(m)), []],
        ["Durdurulunca", [durdu, kilit], [0, true]],
        ["Açılınca", [Object.keys(db.durum.rezervasyonlar), document.body.innerText.includes("Girişiniz durduruldu")], [["r1"], false]],
        ["Kontrol personelde gizli", $("ayar-kontrol").classList.contains("hidden"), true]
      ];
    }
  }
];
