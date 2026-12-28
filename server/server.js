// Local server: the API plus the built React app from web/dist.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeHandler } from "./app.js";
import { Store } from "./store.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "web", "dist");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };

export function startServer({ port = 3000, file = process.env.DATA_FILE || null } = {}) {
  const handle = makeHandler(new Store({ file }));
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    if (url.pathname.startsWith("/api/")) {
      let body = "";
      for await (const chunk of req) body += chunk;
      const out = await handle({ method: req.method, path: url.pathname, query: url.search.slice(1),
                                 headers: req.headers, body: body || null });
      res.writeHead(out.status, out.headers).end(out.body);
      return;
    }
    let f = path.join(root, url.pathname === "/" ? "index.html" : url.pathname);
    if (!f.startsWith(root) || !fs.existsSync(f)) f = path.join(root, "index.html");
    res.writeHead(200, { "content-type": types[path.extname(f)] ?? "application/octet-stream" }).end(fs.readFileSync(f));
  });
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 3000);
  startServer({ port }).then(() => console.log(`Permit tracker on http://localhost:${port}`));
}
