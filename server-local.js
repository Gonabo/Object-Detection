// Local development server: node server-local.js  (or npm start)
// On Vercel the same files are served by the platform: public/ as static
// files and api/models.js as a Node.js function.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const modelsApi = require("./api/models.js");

const PUBLIC = path.join(__dirname, "public");
const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".wasm": "application/wasm",
  ".onnx": "application/octet-stream", ".jpg": "image/jpeg", ".png": "image/png",
  ".svg": "image/svg+xml", ".txt": "text/plain; charset=utf-8"
};

const server = http.createServer((req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch {
    res.writeHead(400).end("Bad request");
    return;
  }
  if (pathname === "/api/models") return modelsApi(req, res);
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }
  const file = path.resolve(PUBLIC, "." + (pathname === "/" ? "/index.html" : pathname));
  if (!file.startsWith(PUBLIC + path.sep)) {
    res.writeHead(404).end("Not found");
    return;
  }
  fs.stat(file, (err, info) => {
    if (err || !info.isFile()) return res.writeHead(404).end("File not found");
    res.writeHead(200, {
      "Content-Type": TYPES[path.extname(file)] || "application/octet-stream",
      "Content-Length": info.size,
      "Cache-Control": "no-cache"
    });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(file).on("error", () => res.destroy()).pipe(res);
  });
});

const port = Number(process.env.PORT || 3000);
server.listen(port, "127.0.0.1", () => {
  console.log("Bat, ball and eraser detector: http://localhost:" + port);
});
