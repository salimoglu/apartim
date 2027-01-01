/* Test sayfasına eklenen kısa yardımcılar */
var $ = (id) => document.getElementById(id);
var bekle = (ms) => new Promise((r) => setTimeout(r, ms));
var db = window.APARTIM.db;
async function kosul(fn, ad) {
  for (let i = 0; i < 100; i++) { if (fn()) return; await bekle(50); }
  throw new Error("Zaman aşımı: " + ad);
}
async function uygulamaHazir() {
  if (!window.APARTIM.firebaseAktif) $("lock-google")?.click();
  if (!window.APARTIM.firebaseAktif) {
    [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Yerel olarak başla")?.click();
  }
  /* Bulutta oturum yoksa test giriş ekranından başlar */
  if (window.__tohum && !window.__tohum.kullanici) { await bekle(300); return; }
  await kosul(() => db.durum.yuklendi, "veri yüklenmesi");
  await bekle(300);
}
function oda(i) { return db.dairelerListele()[i].id; }
function yaz(id, deger) {
  $(id).value = deger;
  $(id).dispatchEvent(new Event("input", { bubbles: true }));
}
function ekle(alanlar) {
  return db.rezervasyonEkle(Object.assign({
    kaynakId: db.musteriKaynaklariListele()[0].id, misafirAdi: "Test",
    gunlukUcret: 1000, paraBirimi: "TL", giris: "2027-07-05", cikis: "2027-07-08"
  }, alanlar));
}
/* Çalışan ekranında yazısı verilen düğmeye bas / alanı doldur */
function bas(metin) {
  const b = [...$("calisan").querySelectorAll("button")].find((x) => !x.disabled && x.textContent.includes(metin));
  if (!b) throw new Error("Düğme yok: " + metin + " | " + $("calisan").innerText.slice(0, 300));
  b.click();
}
function alanYaz(ad, deger) {
  const i = $("calisan").querySelector('[data-alan="' + ad + '"]');
  i.value = deger;
  i.dispatchEvent(new Event(i.type === "date" ? "change" : "input", { bubbles: true }));
}
function kayit(id) { return JSON.parse(JSON.stringify(db.durum.rezervasyonlar[id])); }
async function formKaydet() {
  $("rez-modal-kaydet").click();
  await kosul(() => $("modal-rez").classList.contains("hidden"), "form kapanması: " + ($("rez-modal-uyari")?.textContent || ""));
}
async function sekme(ad) {
  document.querySelector('.tab-btn[data-tab="' + ad + '"]').click();
  await bekle(300);
}
