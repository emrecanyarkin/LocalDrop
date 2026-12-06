// Basit yerel test sunucusu (bağımlılık yok).
// Repo kök klasöründe çalıştır:   node receiver/serve.cjs
// Sonra tarayıcıda aç:            http://127.0.0.1:8000/receiver/manual-test.html
//
// Yalnızca 127.0.0.1'de dinler; ağdaki başka cihazlar erişemez.
// Gerçek iki bilgisayarlı test için Zeynep'in helper servisini kullan.

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const PORT = Number(process.env.PORT) || 8000;

const TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".cjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".md": "text/plain; charset=utf-8"
};

http.createServer((req, res) => {
    const urlPath = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const file = path.resolve(ROOT, "." + urlPath);

    if (!file.startsWith(ROOT + path.sep) || file.includes("node_modules")) {
        res.writeHead(403).end("Yasak");
        return;
    }

    fs.readFile(file, (error, data) => {
        if (error) {
            res.writeHead(404).end("Bulunamadı: " + urlPath);
            return;
        }

        res.writeHead(200, {
            "Content-Type": TYPES[path.extname(file)] || "application/octet-stream",
            "Cache-Control": "no-store"
        });
        res.end(data);
    });
}).listen(PORT, "127.0.0.1", () => {
    console.log("Sunucu hazır: http://127.0.0.1:" + PORT + "/receiver/manual-test.html");
    console.log("Durdurmak için: Ctrl + C");
});
