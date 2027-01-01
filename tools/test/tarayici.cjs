/* Uygulamayı başsız Chrome'da açan küçük sürücü. Dış ağ kapalıdır; canlı veriye ulaşamaz. */
"use strict";

const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const KOK = path.join(__dirname, "..", "..");
const TURLER = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml"
};
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

function chromeBul() {
  const adaylar = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  ];
  const yol = adaylar.find((y) => y && fs.existsSync(y));
  if (!yol) throw new Error("Chrome bulunamadı. CHROME_PATH ile yolunu verin.");
  return yol;
}

/* Saat sabit başlar; testler hangi yıl ve mevsimde çalışırsa çalışsın aynı sonucu verir */
const SAAT = `<script>(() => {
  const Asil = Date;
  const fark = new Asil(2027, 0, 15, 12).getTime() - Asil.now();
  window.Date = class extends Asil {
    constructor(...a) { if (a.length) super(...a); else super(Asil.now() + fark); }
    static now() { return Asil.now() + fark; }
  };
})();</script>`;

/* Her test ayrı portta açılır: ayrı köken, temiz depo */
function sunucuAc(tohum) {
  return new Promise((coz) => {
    const s = http.createServer((istek, yanit) => {
      const yol = decodeURIComponent(istek.url.split("?")[0]);
      if (yol === "/__firebase.js") {
        yanit.writeHead(200, { "content-type": TURLER[".js"] });
        yanit.end("window.__tohum=" + JSON.stringify(tohum) + ";\n" +
          fs.readFileSync(path.join(__dirname, "sahte-firebase.js"), "utf8"));
        return;
      }
      const dosya = path.join(KOK, yol === "/" ? "index.html" : yol);
      if (!dosya.startsWith(KOK) || !fs.existsSync(dosya) || fs.statSync(dosya).isDirectory()) {
        yanit.writeHead(404);
        yanit.end();
        return;
      }
      let icerik = fs.readFileSync(dosya);
      if (yol === "/") {
        let ilk = true;
        icerik = icerik.toString("utf8").replace(
          /<script src="https:\/\/www\.gstatic\.com\/firebasejs[^"]*"><\/script>/g,
          () => {
            const etiket = tohum && ilk ? '<script src="/__firebase.js"></script>' : "";
            ilk = false;
            return etiket;
          }
        ).replace("<head>", "<head>" + SAAT);
      }
      yanit.writeHead(200, { "content-type": TURLER[path.extname(dosya)] || "application/octet-stream" });
      yanit.end(icerik);
    }).listen(0, "127.0.0.1", () => coz(s));
  });
}

async function tarayiciAc() {
  const profil = fs.mkdtempSync(path.join(os.tmpdir(), "apartim-test-"));
  const surec = spawn(chromeBul(), [
    "--headless=new", "--remote-debugging-port=0", "--user-data-dir=" + profil,
    "--no-first-run", "--no-sandbox", "--window-size=1300,900",
    "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1", "about:blank"
  ], { stdio: "ignore" });
  const portDosya = path.join(profil, "DevToolsActivePort");
  let hedef = null;
  for (let i = 0; i < 120 && !hedef; i++) {
    await bekle(250);
    try {
      const port = fs.readFileSync(portDosya, "utf8").split("\n")[0];
      const liste = await (await fetch("http://127.0.0.1:" + port + "/json")).json();
      hedef = liste.find((t) => t.type === "page");
    } catch (e) { /* henüz açılmadı */ }
  }
  if (!hedef) { surec.kill(); throw new Error("Chrome açılamadı"); }

  const ws = new WebSocket(hedef.webSocketDebuggerUrl);
  await new Promise((coz, hata) => { ws.onopen = coz; ws.onerror = hata; });
  let no = 0;
  const bekleyen = {};
  let hatalar = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) { bekleyen[d.id]?.(d); delete bekleyen[d.id]; return; }
    if (d.method === "Runtime.exceptionThrown") {
      const x = d.params.exceptionDetails;
      hatalar.push(x.exception?.description || x.text);
    }
  };
  const komut = (method, params) => new Promise((coz) => {
    bekleyen[++no] = coz;
    ws.send(JSON.stringify({ id: no, method, params: params || {} }));
  });
  await komut("Runtime.enable");
  await komut("Page.enable");

  /** fn sayfada çalışır; sonucu döner. Yakalanmayan sayfa hatası testi düşürür. */
  async function calistir(fn, tohum) {
    const s = await sunucuAc(tohum || null);
    hatalar = [];
    try {
      await komut("Page.navigate", { url: "http://127.0.0.1:" + s.address().port + "/" });
      const yardimci = fs.readFileSync(path.join(__dirname, "sayfa-yardimci.js"), "utf8");
      for (let i = 0; i < 80; i++) {
        await bekle(100);
        const r = await komut("Runtime.evaluate", {
          expression: "document.readyState==='complete' && !!window.APARTIM?.app", returnByValue: true
        });
        if (r.result?.result?.value) break;
      }
      const r = await komut("Runtime.evaluate", {
        expression: yardimci + ";(async()=>{await uygulamaHazir();return (" + fn + ")()})()",
        awaitPromise: true, returnByValue: true
      });
      const x = r.result?.exceptionDetails;
      if (x) throw new Error(x.exception?.description || x.text);
      if (hatalar.length) throw new Error("Sayfa hatası: " + hatalar.join("\n"));
      return r.result.result.value;
    } finally {
      await komut("Page.navigate", { url: "about:blank" });
      s.close();
      s.closeAllConnections();
    }
  }

  async function kapat() {
    const bitti = new Promise((coz) => surec.once("exit", coz));
    ws.close();
    surec.kill();
    await Promise.race([bitti, bekle(3000)]);
    try { fs.rmSync(profil, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) {}
  }

  return { calistir, kapat, komut };
}

module.exports = { tarayiciAc };
