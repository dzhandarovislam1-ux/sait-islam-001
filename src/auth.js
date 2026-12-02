// Пароли (scrypt), сессии в cookie, защита от перебора.
const crypto = require("node:crypto");

const SESSION_DAYS = 30;
const COOKIE = "sid";

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex");
  return { hash, salt };
}

function verifyPassword(password, hash, salt) {
  const a = Buffer.from(hashPassword(password, salt).hash, "hex");
  const b = Buffer.from(hash, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");

function randomCode(len = 6) {
  // Без похожих символов (0/O, 1/I), чтобы код было легко продиктовать.
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (const byte of crypto.randomBytes(len)) out += abc[byte % abc.length];
  return out;
}

function randomPassword() {
  return crypto.randomBytes(9).toString("base64url");
}

function createSession(db, userId) {
  const token = crypto.randomBytes(32).toString("base64url");
  const now = Date.now();
  db.run(
    "INSERT INTO sessions(token_hash, user_id, created_at, expires_at) VALUES(?, ?, ?, ?)",
    sha(token),
    userId,
    now,
    now + SESSION_DAYS * 864e5,
  );
  return token;
}

function parseCookies(header = "") {
  const out = {};
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function sessionCookie(token, secure) {
  const base = `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
  return token ? `${base}; Max-Age=${SESSION_DAYS * 86400}` : `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

function userFromRequest(db, req) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (!token) return null;
  const row = db.get(
    `SELECT u.*, s.expires_at AS session_expires FROM sessions s
     JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`,
    sha(token),
  );
  if (!row || row.session_expires < Date.now() || row.blocked) return null;
  // Отметку «был в сети» обновляем не чаще раза в минуту.
  if (Date.now() - row.last_seen > 60_000) db.run("UPDATE users SET last_seen = ? WHERE id = ?", Date.now(), row.id);
  return row;
}

function destroySession(db, req) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (token) db.run("DELETE FROM sessions WHERE token_hash = ?", sha(token));
}

// Ограничение попыток входа: не больше 8 неудач за 15 минут на пару IP + e-mail.
function createLimiter(max = 8, windowMs = 15 * 60_000) {
  const hits = new Map();
  return {
    blocked(key) {
      const rec = hits.get(key);
      if (!rec) return false;
      if (Date.now() - rec.first > windowMs) {
        hits.delete(key);
        return false;
      }
      return rec.count >= max;
    },
    fail(key) {
      const rec = hits.get(key);
      if (!rec || Date.now() - rec.first > windowMs) hits.set(key, { first: Date.now(), count: 1 });
      else rec.count++;
      if (hits.size > 5000) hits.clear();
    },
    reset: (key) => hits.delete(key),
  };
}

function publicUser(u) {
  return u && { id: u.id, name: u.name, email: u.email, role: u.role, groupId: u.group_id, mustChange: !!u.must_change };
}

module.exports = {
  hashPassword,
  verifyPassword,
  randomCode,
  randomPassword,
  createSession,
  destroySession,
  sessionCookie,
  userFromRequest,
  createLimiter,
  publicUser,
};
