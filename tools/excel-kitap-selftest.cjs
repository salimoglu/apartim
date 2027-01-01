#!/usr/bin/env node
/* Çok sayfalı xlsx: sayfa adları, birleşik hücre ve Rezervasyon başlığı */
"use strict";

const zlib = require("zlib");
const kitap = require("../js/excel-kitap.js");

const k = kitap.yeni();
const banner = kitap.stil(k, { bg: "15202B", color: "FFFFFF", bold: true, size: 14, align: "left", border: "6B7280" });
const kose = kitap.stil(k, { bg: "1E2D3D", color: "FFFFFF", bold: true, size: 10, align: "center", border: "6B7280" });
const oda = kitap.stil(k, { bg: "FFCDD2", color: "111827", bold: true, size: 10, align: "center", border: "6B7280" });
const mini = kitap.stil(k, { bg: "FFCDD2", color: "111827", bold: true, size: 9, align: "center", border: "6B7280" });
const h = (v, s, span, asagi) => ({ v, s, span: span || 1, asagi: asagi || 0 });

function sayfa(ad, satirlar) {
  kitap.sayfa(k, { ad, satirlar, kolonlar: [18, 8, 8, 8, 8, 8, 8], sekme: "1E2D3D", secili: ad === "Rezervasyon" });
}

kitap.sayfa(k, {
  ad: "Rezervasyon",
  secili: true,
  dondur: { satir: 4, sutun: 1 },
  sekme: "1E2D3D",
  kolonlar: [18, 8, 8, 8, 8, 8, 8],
  satirlar: [
    { hucreler: [h("APARTIM — Rezervasyon", banner, 7)], yukseklik: 22 },
    { hucreler: [h("özet", banner, 7)], yukseklik: 18 },
    { hucreler: [h("Tarih", kose, 1, 1), h("1. Oda", oda, 6)], yukseklik: 18 },
    { hucreler: ["G", "Kt", "Fyt", "Ödn", "Ad", "Not"].map((lbl) => h(lbl, mini)), yukseklik: 16, basSutun: 2 },
    { hucreler: [h("Haziran 2026", banner, 7)], yukseklik: 18 },
    { hucreler: [h("01.06.2026 PZT", mini), h("1", mini), h("Booking", mini), h("100₺", mini), h("—", mini), h("Ali", mini), h("not", mini)] }
  ]
});
sayfa("Tahsilat", [{ hucreler: [h("APARTIM — Tahsilat", banner, 2)] }]);
sayfa("Rapor", [{ hucreler: [h("APARTIM — Rapor", banner, 2)] }]);
sayfa("Kasa", [{ hucreler: [h("APARTIM — Kasa", banner, 2)] }]);

const bytes = kitap.uint8(k);

/** Zip'i merkezi dizinden okur (dış araç gerekmez) */
function zipOku(ham) {
  const buf = Buffer.from(ham);
  const son = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (son < 0) throw new Error("zip sonu yok");
  const out = {};
  let p = buf.readUInt32LE(son + 16);
  for (let i = buf.readUInt16LE(son + 10); i > 0; i--) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("zip dizini bozuk");
    const yontem = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const boy = buf.readUInt32LE(p + 20);
    const adBoy = buf.readUInt16LE(p + 28);
    const ad = buf.toString("utf8", p + 46, p + 46 + adBoy);
    const yerel = buf.readUInt32LE(p + 42);
    const bas = yerel + 30 + buf.readUInt16LE(yerel + 26) + buf.readUInt16LE(yerel + 28);
    const parca = buf.subarray(bas, bas + boy);
    const veri = yontem === 8 ? zlib.inflateRawSync(parca) : parca;
    if (zlib.crc32(veri) !== crc) throw new Error("crc yanlış: " + ad);
    out[ad] = veri.toString("utf8");
    p += 46 + adBoy + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return out;
}

function gerekli(kosul, mesaj) { if (!kosul) throw new Error(mesaj); }

const z = zipOku(bytes);
["[Content_Types].xml", "xl/workbook.xml", "xl/styles.xml", "xl/worksheets/sheet1.xml",
  "xl/worksheets/sheet2.xml", "xl/worksheets/sheet3.xml", "xl/worksheets/sheet4.xml"]
  .forEach((ad) => gerekli(z[ad], "eksik: " + ad));
["Rezervasyon", "Tahsilat", "Rapor", "Kasa"]
  .forEach((ad) => gerekli(z["xl/workbook.xml"].includes('name="' + ad + '"'), "sayfa yok: " + ad));
const s1 = z["xl/worksheets/sheet1.xml"];
["Tarih", "1. Oda", "G", "Kt", "Fyt", "Ödn", "Ad", "Not", "01.06.2026 PZT"]
  .forEach((metin) => gerekli(s1.includes(metin), "hücre yok: " + metin));
gerekli(s1.includes('mergeCell ref="A3:A4"') && s1.includes('mergeCell ref="B3:G3"'), "birleşim yok");
gerekli(s1.includes("<tabColor"), "sekme rengi yok");
gerekli(s1.includes('ySplit="4"') && s1.includes('xSplit="1"') && s1.includes('state="frozen"'), "dondurulmuş başlık yok");
console.log("Excel self-test OK", Object.keys(z).length, "parça");
