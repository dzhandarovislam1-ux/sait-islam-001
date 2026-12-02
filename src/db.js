// База данных: встроенный в Node.js SQLite (node:sqlite), без внешних зависимостей.
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student',        -- student | teacher | admin
  pass_hash TEXT NOT NULL,
  pass_salt TEXT NOT NULL,
  group_id INTEGER REFERENCES groups(id) ON DELETE SET NULL,
  blocked INTEGER NOT NULL DEFAULT 0,
  must_change INTEGER NOT NULL DEFAULT 0,      -- временный пароль, нужно сменить
  note TEXT NOT NULL DEFAULT '',               -- заметка учителя об ученике
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,                   -- код для вступления
  teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS progress (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson_id TEXT NOT NULL,
  completed INTEGER NOT NULL DEFAULT 0,
  quiz_best INTEGER,                           -- лучший результат теста, %
  quiz_tries INTEGER NOT NULL DEFAULT 0,
  opened_at INTEGER,
  completed_at INTEGER,
  PRIMARY KEY (user_id, lesson_id)
);

CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  audience_id INTEGER,                         -- кому ещё разрешён доступ
  is_public INTEGER NOT NULL DEFAULT 0,        -- доступен всем ученикам (аудио к уроку)
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS assignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  need_audio INTEGER NOT NULL DEFAULT 1,
  group_id INTEGER REFERENCES groups(id) ON DELETE CASCADE,  -- NULL = всем
  due_at INTEGER,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  task_key TEXT NOT NULL,                      -- 'L:<lessonId>' или 'A:<assignmentId>'
  attempt INTEGER NOT NULL DEFAULT 1,
  body TEXT NOT NULL DEFAULT '',
  file_id TEXT REFERENCES files(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'submitted',    -- submitted | accepted | revision
  grade INTEGER,
  reviewer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  reviewed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_sub_user ON submissions(user_id, task_key);
CREATE INDEX IF NOT EXISTS idx_sub_status ON submissions(status);

CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL DEFAULT '',
  file_id TEXT REFERENCES files(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS announcements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  group_id INTEGER REFERENCES groups(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  group_id INTEGER REFERENCES groups(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  starts_at INTEGER NOT NULL,
  link TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  link TEXT NOT NULL DEFAULT '',
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, is_read);

CREATE TABLE IF NOT EXISTS lesson_overrides (
  lesson_id TEXT PRIMARY KEY,
  hidden INTEGER NOT NULL DEFAULT 0,
  homework TEXT,                               -- свой текст домашнего задания
  teacher_note TEXT NOT NULL DEFAULT '',       -- дополнение учителя к уроку
  audio_file_id TEXT REFERENCES files(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS custom_lessons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  module_id TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',               -- простой текстовый формат, см. course.js
  homework TEXT NOT NULL DEFAULT '',
  quiz TEXT NOT NULL DEFAULT '[]',             -- JSON
  published INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

const DEFAULT_SETTINGS = {
  schoolName: "Школа таджвида «Тартиль»",
  registrationOpen: true, // свободная регистрация учеников
  sequential: true, // уроки открываются по порядку
  passScore: 70, // проходной балл теста, %
  teacherCode: "", // код для регистрации учителя (пусто = только админ создаёт)
  contacts: "",
};

function openDb(dataDir) {
  fs.mkdirSync(path.join(dataDir, "uploads"), { recursive: true });
  const sqlite = new DatabaseSync(path.join(dataDir, "school.db"));
  sqlite.exec(SCHEMA);

  const cache = new Map();
  const stmt = (sql) => {
    let s = cache.get(sql);
    if (!s) cache.set(sql, (s = sqlite.prepare(sql)));
    return s;
  };

  const db = {
    dataDir,
    uploadsDir: path.join(dataDir, "uploads"),
    get: (sql, ...p) => stmt(sql).get(...p),
    all: (sql, ...p) => stmt(sql).all(...p),
    run: (sql, ...p) => stmt(sql).run(...p),
    insert: (sql, ...p) => Number(stmt(sql).run(...p).lastInsertRowid),
    tx(fn) {
      sqlite.exec("BEGIN");
      try {
        const out = fn();
        sqlite.exec("COMMIT");
        return out;
      } catch (e) {
        sqlite.exec("ROLLBACK");
        throw e;
      }
    },
    close: () => sqlite.close(),

    settings() {
      const out = { ...DEFAULT_SETTINGS };
      for (const row of db.all("SELECT key, value FROM settings")) {
        if (row.key in out) {
          try {
            out[row.key] = JSON.parse(row.value);
          } catch {}
        }
      }
      return out;
    },
    setSettings(patch) {
      for (const [k, v] of Object.entries(patch)) {
        if (!(k in DEFAULT_SETTINGS)) continue;
        if (typeof v !== typeof DEFAULT_SETTINGS[k]) continue;
        db.run(
          "INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
          k,
          JSON.stringify(v),
        );
      }
    },
    notify(userId, text, link = "") {
      db.run(
        "INSERT INTO notifications(user_id, text, link, created_at) VALUES(?, ?, ?, ?)",
        userId,
        text,
        link,
        Date.now(),
      );
    },
  };
  return db;
}

module.exports = { openDb, DEFAULT_SETTINGS };
