#!/usr/bin/env node
/* Bütün testler: node tools/test.cjs   (Node 22+, Chrome gerekir; internete bağlanmaz) */
"use strict";

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { tarayiciAc } = require("./test/tarayici.cjs");
const senaryolar = require("./test/senaryolar.cjs");

const kok = path.join(__dirname, "..");
let hata = 0;
function sonuc(ad, sorun) {
  if (sorun) hata++;
  console.log((sorun ? "HATA  " : "tamam ") + ad + (sorun ? "\n      " + sorun : ""));
}

function betik(ad, dosya) {
  const r = spawnSync(process.execPath, [path.join(__dirname, dosya)], { encoding: "utf8" });
  sonuc(ad, r.status === 0 ? "" : (r.stderr || r.stdout).trim());
}

/* index.html'deki her betik sw.js önbelleğinde ve diskte olmalı, sürümler eşit olmalı */
function dosyaListesi() {
  const html = fs.readFileSync(path.join(kok, "index.html"), "utf8");
  const sw = fs.readFileSync(path.join(kok, "sw.js"), "utf8");
  const surum = fs.readFileSync(path.join(kok, "js", "version.js"), "utf8").match(/APP = "([^"]+)"/)[1];
  const sorun = [];
  [...html.matchAll(/(?:src|href)="((?:js|css)\/[^"?]+)\?v=([^"]+)"/g)].forEach(([, yol, v]) => {
    if (!fs.existsSync(path.join(kok, yol))) sorun.push("dosya yok: " + yol);
    if (!sw.includes('"./' + yol + '?v="')) sorun.push("sw.js listesinde yok: " + yol);
    if (v !== surum) sorun.push("sürüm farklı: " + yol + " " + v);
  });
  [...sw.matchAll(/"\.\/([^"?]+)/g)].forEach(([, yol]) => {
    if (!fs.existsSync(path.join(kok, yol))) sorun.push("önbellek dosyası yok: " + yol);
  });
  return sorun.join("; ");
}

(async () => {
  sonuc("Dosya listesi ve sürüm", dosyaListesi());
  betik("Yedek çekirdeği", "robust-selftest.cjs");
  betik("Excel dosyası", "excel-kitap-selftest.cjs");
  const t = await tarayiciAc();
  try {
    for (const s of senaryolar) {
      let sorun = "";
      try {
        const liste = await t.calistir("(" + s.fn.toString().replace(/^async fn/, "async function") + ")", s.tohum);
        sorun = liste
          .filter(([, bulunan, beklenen]) => JSON.stringify(bulunan) !== JSON.stringify(beklenen))
          .map(([ad, bulunan, beklenen]) => ad + ": " + JSON.stringify(bulunan) + " ≠ " + JSON.stringify(beklenen))
          .join("\n      ");
      } catch (e) {
        sorun = e.message;
      }
      sonuc(s.ad, sorun);
    }
  } finally {
    await t.kapat();
  }
  console.log(hata ? "\n" + hata + " test başarısız" : "\nBütün testler geçti");
  process.exit(hata ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
