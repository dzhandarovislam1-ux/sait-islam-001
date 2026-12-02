// API для всех пользователей: вход, курс, уроки, тесты, домашние задания, файлы.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const auth = require("./auth");
const courseLib = require("./course");
const { fail, str, email, password } = require("./http");

const UPLOAD_TYPES = {
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "aac",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const MAX_UPLOAD = 20 * 1024 * 1024;

const isStaff = (u) => u.role === "teacher" || u.role === "admin";

function staffIdsFor(db, student) {
  // Кому сообщать о новой работе: учителю группы, а если его нет — всем учителям.
  if (student.group_id) {
    const g = db.get("SELECT teacher_id FROM groups WHERE id = ?", student.group_id);
    if (g?.teacher_id) return [g.teacher_id];
  }
  return db.all("SELECT id FROM users WHERE role IN ('teacher','admin') AND blocked = 0").map((r) => r.id);
}

function checkFile(db, user, fileId) {
  if (!fileId) return null;
  const file = db.get("SELECT * FROM files WHERE id = ?", String(fileId));
  if (!file || file.owner_id !== user.id) throw fail("Файл не найден");
  return file.id;
}

function submissionView(db, s, { withUser = false } = {}) {
  const comments = db
    .all(
      `SELECT c.id, c.body, c.file_id AS fileId, c.created_at AS createdAt, u.name, u.role, u.id AS userId
       FROM comments c JOIN users u ON u.id = c.user_id WHERE c.submission_id = ? ORDER BY c.id`,
      s.id,
    )
    .map((c) => ({ ...c, fileMime: c.fileId ? db.get("SELECT mime FROM files WHERE id = ?", c.fileId)?.mime : null }));
  const out = {
    id: s.id,
    taskKey: s.task_key,
    attempt: s.attempt,
    body: s.body,
    fileId: s.file_id,
    fileMime: s.file_id ? db.get("SELECT mime FROM files WHERE id = ?", s.file_id)?.mime : null,
    status: s.status,
    grade: s.grade,
    createdAt: s.created_at,
    reviewedAt: s.reviewed_at,
    reviewer: s.reviewer_id ? db.get("SELECT name FROM users WHERE id = ?", s.reviewer_id)?.name : null,
    comments,
  };
  if (withUser) {
    const u = db.get("SELECT u.id, u.name, u.email, g.name AS groupName FROM users u LEFT JOIN groups g ON g.id = u.group_id WHERE u.id = ?", s.user_id);
    out.student = u;
  }
  return out;
}

function register(router) {
  const { add } = router;

  // ---------- Публичная информация ----------
  add("GET", "/api/meta", null, ({ db }) => {
    const settings = db.settings();
    const course = courseLib.build(db);
    return {
      school: settings.schoolName,
      contacts: settings.contacts,
      registrationOpen: settings.registrationOpen,
      modules: course.modules.map((m) => ({
        id: m.id,
        title: m.title,
        summary: m.summary,
        lessons: m.lessons.map((l) => ({ title: l.title, minutes: l.minutes })),
      })),
      totals: {
        lessons: course.flat.length,
        quizzes: course.flat.reduce((n, l) => n + l.quiz.length, 0),
        minutes: course.flat.reduce((n, l) => n + l.minutes, 0),
      },
    };
  });

  // ---------- Вход и регистрация ----------
  add("POST", "/api/auth/register", null, ({ db, body, res, secure }) => {
    const settings = db.settings();
    const name = str(body.name, "Имя", { min: 2, max: 80 });
    const mail = email(body.email);
    const pass = password(body.password);
    const teacherCode = typeof body.teacherCode === "string" ? body.teacherCode.trim() : "";
    let role = "student";
    if (teacherCode) {
      if (!settings.teacherCode || teacherCode !== settings.teacherCode) throw fail("Неверный код учителя", 403);
      role = "teacher";
    } else if (!settings.registrationOpen) throw fail("Регистрация закрыта. Обратитесь к учителю.", 403);

    let groupId = null;
    const groupCode = typeof body.groupCode === "string" ? body.groupCode.trim().toUpperCase() : "";
    if (groupCode && role === "student") {
      const g = db.get("SELECT id FROM groups WHERE code = ?", groupCode);
      if (!g) throw fail("Группа с таким кодом не найдена");
      groupId = g.id;
    }
    if (db.get("SELECT 1 FROM users WHERE email = ?", mail)) throw fail("Этот e-mail уже зарегистрирован", 409);
    const { hash, salt } = auth.hashPassword(pass);
    const id = db.insert(
      "INSERT INTO users(email, name, role, pass_hash, pass_salt, group_id, created_at, last_seen) VALUES(?,?,?,?,?,?,?,?)",
      mail, name, role, hash, salt, groupId, Date.now(), Date.now(),
    );
    res.setHeader("Set-Cookie", auth.sessionCookie(auth.createSession(db, id), secure));
    return { user: auth.publicUser(db.get("SELECT * FROM users WHERE id = ?", id)) };
  });

  add("POST", "/api/auth/login", null, ({ db, body, res, req, secure, limiter }) => {
    const mail = email(body.email);
    const key = `${req.socket.remoteAddress}|${mail}`;
    if (limiter.blocked(key)) throw fail("Слишком много попыток. Подождите 15 минут.", 429);
    const user = db.get("SELECT * FROM users WHERE email = ?", mail);
    const ok = user && typeof body.password === "string" && auth.verifyPassword(body.password, user.pass_hash, user.pass_salt);
    if (!ok) {
      limiter.fail(key);
      throw fail("Неверный e-mail или пароль", 401);
    }
    if (user.blocked) throw fail("Аккаунт заблокирован. Обратитесь к учителю.", 403);
    limiter.reset(key);
    res.setHeader("Set-Cookie", auth.sessionCookie(auth.createSession(db, user.id), secure));
    return { user: auth.publicUser(user) };
  });

  add("POST", "/api/auth/logout", null, ({ db, req, res, secure }) => {
    auth.destroySession(db, req);
    res.setHeader("Set-Cookie", auth.sessionCookie("", secure));
    return { ok: true };
  });

  add("GET", "/api/me", null, ({ db, user }) => {
    if (!user) return { user: null, school: db.settings().schoolName };
    const group = user.group_id ? db.get("SELECT g.id, g.name, u.name AS teacher FROM groups g LEFT JOIN users u ON u.id = g.teacher_id WHERE g.id = ?", user.group_id) : null;
    const unread = db.get("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND is_read = 0", user.id).n;
    const pending = isStaff(user) ? db.get("SELECT COUNT(*) AS n FROM submissions WHERE status = 'submitted'").n : 0;
    return { user: { ...auth.publicUser(user), group, createdAt: user.created_at }, unread, pending, school: db.settings().schoolName };
  });

  add("PATCH", "/api/me", "any", ({ db, user, body }) => {
    db.run("UPDATE users SET name = ? WHERE id = ?", str(body.name, "Имя", { min: 2, max: 80 }), user.id);
    return { ok: true };
  });

  add("POST", "/api/me/password", "any", ({ db, user, body }) => {
    if (typeof body.current !== "string" || !auth.verifyPassword(body.current, user.pass_hash, user.pass_salt)) throw fail("Текущий пароль указан неверно", 403);
    const { hash, salt } = auth.hashPassword(password(body.next));
    db.run("UPDATE users SET pass_hash = ?, pass_salt = ?, must_change = 0 WHERE id = ?", hash, salt, user.id);
    return { ok: true };
  });

  add("POST", "/api/me/group", "any", ({ db, user, body }) => {
    const code = str(body.code, "Код группы", { min: 1, max: 20 }).toUpperCase();
    const g = db.get("SELECT id, name FROM groups WHERE code = ?", code);
    if (!g) throw fail("Группа с таким кодом не найдена", 404);
    db.run("UPDATE users SET group_id = ? WHERE id = ?", g.id, user.id);
    return { group: g };
  });

  // ---------- Справочник ----------
  add("GET", "/api/reference", null, () => courseLib.reference, { cache: true });

  // ---------- Курс ----------
  add("GET", "/api/course", "any", ({ db, user }) => {
    const course = courseLib.build(db, { all: isStaff(user) });
    const state = courseLib.stateFor(db, user, course);
    const done = course.flat.filter((l) => state.get(l.id).completed).length;
    const next = course.flat.find((l) => !state.get(l.id).completed && state.get(l.id).unlocked);
    return {
      modules: course.modules.map((m) => ({
        id: m.id,
        title: m.title,
        summary: m.summary,
        lessons: m.lessons.map((l) => ({
          id: l.id, title: l.title, minutes: l.minutes, summary: l.summary,
          hasQuiz: l.quiz.length > 0, hasHomework: !!l.homework, hidden: l.hidden, custom: !!l.custom,
          ...state.get(l.id),
        })),
      })),
      total: course.flat.length,
      done,
      nextId: next?.id || null,
    };
  });

  add("GET", "/api/lessons/:id", "any", ({ db, user, params }) => {
    const course = courseLib.build(db, { all: isStaff(user) });
    const lesson = course.byId.get(params.id);
    if (!lesson) throw fail("Урок не найден", 404);
    const state = courseLib.stateFor(db, user, course);
    const st = state.get(lesson.id);
    if (!st.unlocked) throw fail("Сначала пройдите предыдущий урок", 403);
    const now = Date.now();
    db.run(
      "INSERT INTO progress(user_id, lesson_id, opened_at) VALUES(?,?,?) ON CONFLICT(user_id, lesson_id) DO UPDATE SET opened_at = COALESCE(opened_at, excluded.opened_at)",
      user.id, lesson.id, now,
    );
    const i = course.flat.findIndex((l) => l.id === lesson.id);
    const nav = (l) => l && { id: l.id, title: l.title, unlocked: state.get(l.id).unlocked };
    return {
      id: lesson.id,
      title: lesson.title,
      module: lesson.moduleTitle,
      index: i + 1,
      total: course.flat.length,
      minutes: lesson.minutes,
      summary: lesson.summary,
      blocks: lesson.blocks,
      teacherNote: lesson.teacherNote,
      audioFileId: lesson.audioFileId,
      quiz: lesson.quiz.map((item) => ({ q: item.q, options: item.options })),
      homework: lesson.homework && { key: `L:${lesson.id}`, text: lesson.homework.text, needAudio: lesson.homework.needAudio !== false },
      state: st,
      passScore: db.settings().passScore,
      prev: nav(course.flat[i - 1]),
      next: nav(course.flat[i + 1]),
    };
  });

  add("POST", "/api/lessons/:id/quiz", "any", ({ db, user, params, body }) => {
    const course = courseLib.build(db, { all: isStaff(user) });
    const lesson = course.byId.get(params.id);
    if (!lesson || !lesson.quiz.length) throw fail("Тест не найден", 404);
    if (!courseLib.stateFor(db, user, course).get(lesson.id).unlocked) throw fail("Урок ещё закрыт", 403);
    const out = courseLib.grade(lesson, body.answers);
    const passed = out.score >= db.settings().passScore;
    const now = Date.now();
    db.run(
      `INSERT INTO progress(user_id, lesson_id, completed, quiz_best, quiz_tries, opened_at, completed_at)
       VALUES(?,?,?,?,1,?,?)
       ON CONFLICT(user_id, lesson_id) DO UPDATE SET
         quiz_tries = quiz_tries + 1,
         quiz_best = MAX(COALESCE(quiz_best, 0), excluded.quiz_best),
         completed = MAX(completed, excluded.completed),
         completed_at = COALESCE(completed_at, excluded.completed_at)`,
      user.id, lesson.id, passed ? 1 : 0, out.score, now, passed ? now : null,
    );
    return { ...out, passed, passScore: db.settings().passScore };
  });

  add("POST", "/api/lessons/:id/complete", "any", ({ db, user, params }) => {
    const course = courseLib.build(db, { all: isStaff(user) });
    const lesson = course.byId.get(params.id);
    if (!lesson) throw fail("Урок не найден", 404);
    if (lesson.quiz.length) throw fail("Чтобы завершить урок, пройдите тест");
    if (!courseLib.stateFor(db, user, course).get(lesson.id).unlocked) throw fail("Урок ещё закрыт", 403);
    const now = Date.now();
    db.run(
      `INSERT INTO progress(user_id, lesson_id, completed, opened_at, completed_at) VALUES(?,?,1,?,?)
       ON CONFLICT(user_id, lesson_id) DO UPDATE SET completed = 1, completed_at = COALESCE(completed_at, excluded.completed_at)`,
      user.id, lesson.id, now, now,
    );
    return { ok: true };
  });

  // ---------- Тренажёр ----------
  add("GET", "/api/trainer", "any", ({ db, user, query }) => {
    const course = courseLib.build(db, { all: isStaff(user) });
    const state = courseLib.stateFor(db, user, course);
    const scope = query.get("scope") === "all" ? "all" : "done";
    let pool = course.flat.filter((l) => l.quiz.length && (scope === "all" ? state.get(l.id).unlocked : state.get(l.id).completed));
    if (!pool.length) pool = course.flat.filter((l) => l.quiz.length && state.get(l.id).unlocked);
    const questions = pool.flatMap((l) => l.quiz.map((item) => ({ ...item, lesson: l.title, lessonId: l.id })));
    for (let i = questions.length - 1; i > 0; i--) {
      const j = crypto.randomInt(i + 1);
      [questions[i], questions[j]] = [questions[j], questions[i]];
    }
    const n = Math.min(Math.max(Number(query.get("n")) || 10, 3), 30);
    return { questions: questions.slice(0, n) };
  });

  // ---------- Домашние задания ----------
  add("GET", "/api/tasks", "any", ({ db, user }) => {
    const course = courseLib.build(db);
    const state = courseLib.stateFor(db, user, course);
    const latest = new Map();
    for (const s of db.all("SELECT * FROM submissions WHERE user_id = ? ORDER BY id", user.id)) latest.set(s.task_key, s);
    const row = (key, title, module, extra = {}) => {
      const s = latest.get(key);
      return { key, title, module, status: s?.status || "none", grade: s?.grade ?? null, attempt: s?.attempt || 0, updatedAt: s?.reviewed_at || s?.created_at || null, ...extra };
    };
    const tasks = [];
    for (const a of db.all("SELECT * FROM assignments WHERE group_id IS NULL OR group_id = ? ORDER BY id DESC", user.group_id ?? -1)) {
      tasks.push(row(`A:${a.id}`, a.title, "Задание учителя", { dueAt: a.due_at, extra: true }));
    }
    for (const l of course.flat) {
      if (!l.homework) continue;
      const st = state.get(l.id);
      tasks.push(row(`L:${l.id}`, l.title, l.moduleTitle, { lessonId: l.id, locked: !st.unlocked }));
    }
    return { tasks };
  });

  add("GET", "/api/tasks/:key", "any", ({ db, user, params }) => {
    const course = courseLib.build(db, { all: isStaff(user) });
    const task = courseLib.taskInfo(db, course, params.key);
    if (!task) throw fail("Задание не найдено", 404);
    if (task.groupId && !isStaff(user) && task.groupId !== user.group_id) throw fail("Задание не найдено", 404);
    const subs = db.all("SELECT * FROM submissions WHERE user_id = ? AND task_key = ? ORDER BY id DESC", user.id, task.key);
    return { task, submissions: subs.map((s) => submissionView(db, s)) };
  });

  add("POST", "/api/tasks/:key/submit", "any", ({ db, user, params, body }) => {
    const course = courseLib.build(db);
    const task = courseLib.taskInfo(db, course, params.key);
    if (!task) throw fail("Задание не найдено", 404);
    if (task.groupId && task.groupId !== user.group_id) throw fail("Задание не найдено", 404);
    if (task.lessonId && !courseLib.stateFor(db, user, course).get(task.lessonId).unlocked) throw fail("Урок ещё закрыт", 403);
    const text = str(body.text, "Ответ", { max: 5000 });
    const fileId = checkFile(db, user, body.fileId);
    if (!text && !fileId) throw fail("Добавьте запись или текст ответа");
    if (task.needAudio && !fileId) throw fail("К этому заданию нужно приложить аудиозапись");

    const last = db.get("SELECT * FROM submissions WHERE user_id = ? AND task_key = ? ORDER BY id DESC LIMIT 1", user.id, task.key);
    if (last?.status === "accepted") throw fail("Задание уже принято учителем");
    let id;
    if (last?.status === "submitted") {
      // Работа ещё не проверена — заменяем её.
      db.run("UPDATE submissions SET body = ?, file_id = ?, created_at = ? WHERE id = ?", text, fileId, Date.now(), last.id);
      id = last.id;
    } else {
      id = db.insert(
        "INSERT INTO submissions(user_id, task_key, attempt, body, file_id, created_at) VALUES(?,?,?,?,?,?)",
        user.id, task.key, (last?.attempt || 0) + 1, text, fileId, Date.now(),
      );
      for (const staffId of staffIdsFor(db, user)) db.notify(staffId, `${user.name} сдал(а) работу: ${task.title}`, `#/teacher/review/${id}`);
    }
    return { submission: submissionView(db, db.get("SELECT * FROM submissions WHERE id = ?", id)) };
  });

  add("GET", "/api/submissions/:id", "any", ({ db, user, params }) => {
    const s = db.get("SELECT * FROM submissions WHERE id = ?", Number(params.id));
    if (!s || (!isStaff(user) && s.user_id !== user.id)) throw fail("Работа не найдена", 404);
    const course = courseLib.build(db, { all: true });
    return { submission: submissionView(db, s, { withUser: isStaff(user) }), task: courseLib.taskInfo(db, course, s.task_key) };
  });

  add("POST", "/api/submissions/:id/comments", "any", ({ db, user, params, body }) => {
    const s = db.get("SELECT * FROM submissions WHERE id = ?", Number(params.id));
    if (!s || (!isStaff(user) && s.user_id !== user.id)) throw fail("Работа не найдена", 404);
    const text = str(body.text, "Комментарий", { max: 3000 });
    const fileId = checkFile(db, user, body.fileId);
    if (!text && !fileId) throw fail("Напишите комментарий или приложите запись");
    if (fileId && isStaff(user)) db.run("UPDATE files SET audience_id = ? WHERE id = ?", s.user_id, fileId);
    db.run("INSERT INTO comments(submission_id, user_id, body, file_id, created_at) VALUES(?,?,?,?,?)", s.id, user.id, text, fileId, Date.now());
    if (isStaff(user)) db.notify(s.user_id, `${user.name} ответил(а) на вашу работу`, `#/task/${encodeURIComponent(s.task_key)}`);
    else for (const staffId of staffIdsFor(db, user)) db.notify(staffId, `${user.name}: новый комментарий к работе`, `#/teacher/review/${s.id}`);
    return { submission: submissionView(db, s, { withUser: isStaff(user) }) };
  });

  // ---------- Файлы ----------
  add(
    "POST", "/api/upload", "any",
    ({ db, user, req }) =>
      new Promise((resolve, reject) => {
        const mime = String(req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
        const ext = UPLOAD_TYPES[mime];
        if (!ext) return reject(fail("Этот тип файла не поддерживается. Можно: аудио или фото."));
        if (Number(req.headers["content-length"]) > MAX_UPLOAD) return reject(fail("Файл больше 20 МБ", 413));
        const id = crypto.randomBytes(16).toString("hex");
        const file = path.join(db.uploadsDir, `${id}.${ext}`);
        const out = fs.createWriteStream(file);
        let size = 0;
        let aborted = false;
        const abort = (err) => {
          if (aborted) return;
          aborted = true;
          out.destroy();
          fs.rm(file, { force: true }, () => {});
          reject(err);
        };
        req.on("data", (chunk) => {
          size += chunk.length;
          if (size > MAX_UPLOAD) {
            abort(fail("Файл больше 20 МБ", 413));
            req.destroy();
          }
        });
        req.on("error", abort);
        req.on("aborted", () => abort(fail("Загрузка прервана")));
        out.on("error", abort);
        out.on("finish", () => {
          if (aborted) return;
          if (!size) return abort(fail("Пустой файл"));
          db.run("INSERT INTO files(id, owner_id, mime, size, created_at) VALUES(?,?,?,?,?)", id, user.id, mime, size, Date.now());
          resolve({ id, mime, size });
        });
        req.pipe(out);
      }),
    { raw: true },
  );

  add(
    "GET", "/api/files/:id", "any",
    ({ db, user, params, req, res }) => {
      if (!/^[a-f0-9]{32}$/.test(params.id)) throw fail("Файл не найден", 404);
      const file = db.get("SELECT * FROM files WHERE id = ?", params.id);
      const allowed = file && (isStaff(user) || file.owner_id === user.id || file.audience_id === user.id || file.is_public);
      if (!allowed) throw fail("Файл не найден", 404);
      const full = path.join(db.uploadsDir, `${file.id}.${UPLOAD_TYPES[file.mime]}`);
      if (!fs.existsSync(full)) throw fail("Файл не найден", 404);
      const total = fs.statSync(full).size;
      const headers = {
        "Content-Type": file.mime,
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline",
      };
      // Поддержка перемотки аудио (Range)
      const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
      if (range && (range[1] || range[2])) {
        let start = range[1] ? Number(range[1]) : Math.max(total - Number(range[2]), 0);
        let end = range[1] && range[2] ? Math.min(Number(range[2]), total - 1) : total - 1;
        if (start >= total || start > end) {
          res.writeHead(416, { "Content-Range": `bytes */${total}` });
          res.end();
          return undefined;
        }
        res.writeHead(206, { ...headers, "Content-Range": `bytes ${start}-${end}/${total}`, "Content-Length": end - start + 1 });
        fs.createReadStream(full, { start, end }).pipe(res);
      } else {
        res.writeHead(200, { ...headers, "Content-Length": total });
        fs.createReadStream(full).pipe(res);
      }
      return undefined; // ответ уже отправлен
    },
    { stream: true },
  );

  // ---------- Уведомления, объявления, расписание ----------
  add("GET", "/api/notifications", "any", ({ db, user }) => ({
    items: db.all("SELECT id, text, link, is_read AS isRead, created_at AS createdAt FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50", user.id),
  }));

  add("POST", "/api/notifications/read", "any", ({ db, user }) => {
    db.run("UPDATE notifications SET is_read = 1 WHERE user_id = ?", user.id);
    return { ok: true };
  });

  add("GET", "/api/feed", "any", ({ db, user }) => {
    const gid = user.group_id ?? -1;
    const staff = isStaff(user);
    return {
      announcements: db.all(
        `SELECT a.id, a.title, a.body, a.created_at AS createdAt, u.name AS teacher, g.name AS groupName
         FROM announcements a LEFT JOIN users u ON u.id = a.teacher_id LEFT JOIN groups g ON g.id = a.group_id
         WHERE ? OR a.group_id IS NULL OR a.group_id = ? ORDER BY a.id DESC LIMIT 20`,
        staff ? 1 : 0, gid,
      ),
      events: db.all(
        `SELECT e.id, e.title, e.starts_at AS startsAt, e.link, e.note, g.name AS groupName
         FROM events e LEFT JOIN groups g ON g.id = e.group_id
         WHERE e.starts_at > ? AND (? OR e.group_id IS NULL OR e.group_id = ?) ORDER BY e.starts_at LIMIT 20`,
        Date.now() - 2 * 3600_000, staff ? 1 : 0, gid,
      ),
    };
  });

  // ---------- Сертификат ----------
  add("GET", "/api/certificate", "any", ({ db, user }) => {
    const course = courseLib.build(db);
    const state = courseLib.stateFor(db, user, course);
    const done = course.flat.every((l) => state.get(l.id).completed);
    if (!done) return { ready: false, left: course.flat.filter((l) => !state.get(l.id).completed).length };
    const last = db.get("SELECT MAX(completed_at) AS at FROM progress WHERE user_id = ?", user.id).at;
    const avg = db.get("SELECT AVG(quiz_best) AS v FROM progress WHERE user_id = ? AND quiz_best IS NOT NULL", user.id).v;
    return { ready: true, name: user.name, school: db.settings().schoolName, date: last, lessons: course.flat.length, score: Math.round(avg || 0) };
  });
}

module.exports = { register, isStaff, submissionView, UPLOAD_TYPES };
