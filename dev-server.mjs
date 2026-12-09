/*
 * Local dev server for the website: `npm run dev` → http://127.0.0.1:5502
 * Works like Vercel (vercel.json): blogs open at /<slug>.html (and old /<slug> links), which serve blog.html.
 * Live Server can't do that rewrite, so use this one for the blog pages.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 5502;
const HOST = process.env.HOST || "127.0.0.1";
const SLUG_RE = /^\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\.html)?$/; // same patterns as vercel.json

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".pdf": "application/pdf",
  ".glb": "model/gltf-binary",
  ".txt": "text/plain; charset=utf-8",
};

function resolveFile(urlPath) {
  const file = path.join(ROOT, urlPath);
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) return null; // no ../ outside the site
  try {
    const stat = fs.statSync(file);
    if (stat.isFile()) return file;
    if (stat.isDirectory()) {
      const index = path.join(file, "index.html");
      if (fs.existsSync(index)) return index;
    }
  } catch {
    /* not found */
  }
  return null;
}

http
  .createServer((req, res) => {
    let urlPath;
    try {
      urlPath = decodeURIComponent(new URL(req.url, "http://x").pathname);
    } catch {
      res.writeHead(400).end("Bad request");
      return;
    }
    if (urlPath.split("/").some((seg) => seg === "node_modules" || (seg.startsWith(".") && seg.length > 1))) {
      res.writeHead(404).end("Not found");
      return;
    }

    // Real files first, then /<slug> → blog.html (exactly like Vercel)
    let file = resolveFile(urlPath);
    if (!file && SLUG_RE.test(urlPath)) file = path.join(ROOT, "blog.html");
    if (!file) {
      // Like Vercel: the missing URL stays in the address bar and 404.html is served with a 404 status
      res.writeHead(404, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      if (req.method === "HEAD") return res.end();
      fs.createReadStream(path.join(ROOT, "404.html")).pipe(res);
      return;
    }

    const stat = fs.statSync(file);
    const type = TYPES[path.extname(file).toLowerCase()] || "application/octet-stream";
    const headers = { "Content-Type": type, "Cache-Control": "no-store", "Accept-Ranges": "bytes" };

    // Range requests, so videos can seek
    const range = req.headers.range && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    if (range) {
      const start = range[1] ? Number(range[1]) : Math.max(0, stat.size - Number(range[2]));
      const end = range[1] && range[2] ? Math.min(Number(range[2]), stat.size - 1) : stat.size - 1;
      if (start > end || start >= stat.size) {
        res.writeHead(416, { "Content-Range": `bytes */${stat.size}` }).end();
        return;
      }
      res.writeHead(206, { ...headers, "Content-Range": `bytes ${start}-${end}/${stat.size}`, "Content-Length": end - start + 1 });
      if (req.method === "HEAD") return res.end();
      fs.createReadStream(file, { start, end }).pipe(res);
      return;
    }

    res.writeHead(200, { ...headers, "Content-Length": stat.size });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(file).pipe(res);
  })
  .listen(PORT, HOST, () => {
    console.log(`Vedvan website: http://${HOST}:${PORT}`);
    console.log(`Blogs open at http://${HOST}:${PORT}/<slug>.html`);
  });
