// Онлайн-школа таджвида. Запуск: node server.js → http://localhost:3000
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { openDb } = require("./src/db");
const auth = require("./src/auth");
const { HttpError, readJson, sendJson, createRouter } = require("./src/http");

const PUBLIC = path.join(__dirname, "public");
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
};
const SECURITY = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "same-origin",
  "Permissions-Policy": "microphone=(self), camera=(), geolocation=()",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
    "font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; media-src 'self' blob:; " +
    "connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
};

// При первом запуске создаём администратора. Пароль берётся из ADMIN_PASSWORD
// или генерируется случайно и сохраняется в data/ADMIN.txt.
function ensureAdmin(db, quiet) {
  if (db.get("SELECT 1 FROM users WHERE role = 'admin'")) return;
  const mail = (process.env.ADMIN_EMAIL || "admin@tajwid.local").toLowerCase();
  const pass = process.env.ADMIN_PASSWORD || auth.randomPassword();
  const { hash, salt } = auth.hashPassword(pass);
  db.run(
    "INSERT INTO users(email, name, role, pass_hash, pass_salt, must_change, created_at) VALUES(?,?,?,?,?,?,?)",
    mail, "Администратор", "admin", hash, salt, process.env.ADMIN_PASSWORD ? 0 : 1, Date.now(),
  );
  if (!process.env.ADMIN_PASSWORD) {
    fs.writeFileSync(path.join(db.dataDir, "ADMIN.txt"), `Вход администратора\nE-mail: ${mail}\nПароль: ${pass}\n\nСмените пароль после первого входа и удалите этот файл.\n`);
    if (!quiet) console.log(`\n  Создан администратор:\n    e-mail: ${mail}\n    пароль: ${pass}\n  (также сохранено в data/ADMIN.txt)\n`);
  }
}

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === "/") rel = "/index.html";
  const full = path.normalize(path.join(PUBLIC, rel));
  if (!full.startsWith(PUBLIC + path.sep)) return false;
  let stat;
  try {
    stat = fs.statSync(full);
  } catch {
    return false;
  }
  if (!stat.isFile()) return false;
  const ext = path.extname(full).toLowerCase();
  const etag = `"${stat.size.toString(16)}-${Math.round(stat.mtimeMs).toString(16)}"`;
  const headers = { "Content-Type": TYPES[ext] || "application/octet-stream", ETag: etag, "Cache-Control": "no-cache" };
  if (req.headers["if-none-match"] === etag) {
    res.writeHead(304, headers);
    res.end();
    return true;
  }
  res.writeHead(200, { ...headers, "Content-Length": stat.size });
  if (req.method === "HEAD") res.end();
  else fs.createReadStream(full).pipe(res);
  return true;
}

function createApp({ dataDir = process.env.DATA_DIR || path.join(__dirname, "data"), quiet = false } = {}) {
  const db = openDb(dataDir);
  ensureAdmin(db, quiet);
  const router = createRouter();
  require("./src/api").register(router);
  require("./src/api-teacher").register(router);
  const limiter = auth.createLimiter();

  // Раз в час чистим просроченные сессии.
  const cleanup = setInterval(() => db.run("DELETE FROM sessions WHERE expires_at < ?", Date.now()), 3600_000);
  cleanup.unref();

  async function handleApi(req, res, url) {
    const { route, params, pathMatched } = router.match(req.method, url.pathname);
    if (!route) throw new HttpError(pathMatched ? 405 : 404, pathMatched ? "Метод не поддерживается" : "Не найдено");

    // Защита от CSRF: изменяющие запросы принимаем только от нашего интерфейса.
    if (req.method !== "GET") {
      if (req.headers["x-requested-with"] !== "tajwid") throw new HttpError(403, "Запрос отклонён");
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) throw new HttpError(403, "Запрос отклонён");
    }

    const user = auth.userFromRequest(db, req);
    if (route.role) {
      if (!user) throw new HttpError(401, "Войдите в аккаунт");
      if (route.role === "teacher" && user.role === "student") throw new HttpError(403, "Доступно только учителю");
      if (route.role === "admin" && user.role !== "admin") throw new HttpError(403, "Доступно только администратору");
    }
    const body = req.method === "GET" || route.raw ? {} : await readJson(req);
    const secure = process.env.COOKIE_SECURE === "1" || req.headers["x-forwarded-proto"] === "https";
    const result = await route.handler({ req, res, db, user, params, query: url.searchParams, body, limiter, secure });
    if (result !== undefined && !res.headersSent) sendJson(res, 200, result);
  }

  const server = http.createServer(async (req, res) => {
    for (const [k, v] of Object.entries(SECURITY)) res.setHeader(k, v);
    let url;
    try {
      url = new URL(req.url, "http://localhost");
    } catch {
      return sendJson(res, 400, { error: "Некорректный адрес" });
    }
    if (url.pathname.startsWith("/api/")) {
      try {
        await handleApi(req, res, url);
      } catch (err) {
        const status = err instanceof HttpError ? err.status : 500;
        if (status === 500 && !quiet) console.error(err);
        if (!res.headersSent) sendJson(res, status, { error: status === 500 ? "Внутренняя ошибка сервера" : err.message });
        else res.end();
      }
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Метод не поддерживается");
    }
    if (serveStatic(req, res, url.pathname)) return;
    // Страницы приложения живут на хэш-адресах, поэтому всё остальное — 404.
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Страница не найдена");
  });

  return { server, db, close: () => new Promise((resolve) => server.close(() => (clearInterval(cleanup), db.close(), resolve()))) };
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const { server } = createApp();
  server.listen(port, () => console.log(`Школа таджвида запущена: http://localhost:${port}`));
}

module.exports = { createApp };
