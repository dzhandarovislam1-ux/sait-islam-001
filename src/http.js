// Мини-роутер и вспомогательные функции HTTP.
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (message, status = 400) => new HttpError(status, message);

function readJson(req, limit = 1_000_000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(fail("Слишком большой запрос", 413));
        req.destroy();
      } else chunks.push(chunk);
    });
    req.on("end", () => {
      if (!size) return resolve({});
      try {
        const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        resolve(data && typeof data === "object" && !Array.isArray(data) ? data : {});
      } catch {
        reject(fail("Некорректный JSON"));
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, body, headers = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
    "Cache-Control": "no-store",
    ...headers,
  });
  res.end(payload);
}

function createRouter() {
  const routes = [];
  const add = (method, pattern, role, handler, opts = {}) => {
    const keys = [];
    const regex = new RegExp(
      "^" + pattern.replace(/:([a-z]+)/gi, (_, k) => (keys.push(k), "([^/]+)")) + "$",
    );
    routes.push({ method, regex, keys, role, handler, ...opts });
  };
  const match = (method, pathname) => {
    let pathMatched = false;
    for (const route of routes) {
      const m = pathname.match(route.regex);
      if (!m) continue;
      pathMatched = true;
      if (route.method !== method) continue;
      const params = {};
      route.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
      return { route, params };
    }
    return { route: null, pathMatched };
  };
  return { add, match };
}

// Проверки входных данных
function str(value, name, { min = 0, max = 5000 } = {}) {
  const s = typeof value === "string" ? value.trim() : "";
  if (s.length < min) throw fail(min === 1 ? `Заполните поле «${name}»` : `Поле «${name}»: минимум ${min} символов`);
  if (s.length > max) throw fail(`Поле «${name}»: максимум ${max} символов`);
  return s;
}
function intOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  if (!Number.isInteger(n)) throw fail("Некорректное число");
  return n;
}
function email(value) {
  const s = str(value, "E-mail", { min: 1, max: 200 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw fail("Некорректный e-mail");
  return s;
}
function password(value) {
  if (typeof value !== "string" || value.length < 8) throw fail("Пароль должен быть не короче 8 символов");
  if (value.length > 200) throw fail("Слишком длинный пароль");
  return value;
}

module.exports = { HttpError, fail, readJson, sendJson, createRouter, str, intOrNull, email, password };
