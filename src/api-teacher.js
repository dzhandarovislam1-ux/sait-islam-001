// API панели учителя и администратора.
const auth = require("./auth");
const courseLib = require("./course");
const { submissionView } = require("./api");
const { fail, str, intOrNull, email } = require("./http");

const DAY = 864e5;

function groupOrNull(db, value) {
  const id = intOrNull(value);
  if (id === null) return null;
  if (!db.get("SELECT 1 FROM groups WHERE id = ?", id)) throw fail("Группа не найдена", 404);
  return id;
}

function studentRows(db, course, { groupId = undefined, search = "" } = {}) {
  const where = ["u.role = 'student'"];
  const args = [];
  if (groupId === "none") where.push("u.group_id IS NULL");
  else if (groupId) {
    where.push("u.group_id = ?");
    args.push(Number(groupId));
  }
  if (search) {
    where.push("(u.name LIKE ? OR u.email LIKE ?)");
    args.push(`%${search}%`, `%${search}%`);
  }
  const total = course.flat.length || 1;
  const ids = new Set(course.flat.map((l) => l.id));
  const done = new Map();
  for (const r of db.all("SELECT user_id, lesson_id FROM progress WHERE completed = 1")) {
    if (ids.has(r.lesson_id)) done.set(r.user_id, (done.get(r.user_id) || 0) + 1);
  }
  return db
    .all(
      `SELECT u.id, u.name, u.email, u.group_id AS groupId, g.name AS groupName, u.blocked, u.created_at AS createdAt,
              u.last_seen AS lastSeen, u.note,
              (SELECT COUNT(*) FROM submissions s WHERE s.user_id = u.id AND s.status = 'submitted') AS pending,
              (SELECT ROUND(AVG(s.grade), 1) FROM submissions s WHERE s.user_id = u.id AND s.grade IS NOT NULL) AS avgGrade,
              (SELECT ROUND(AVG(p.quiz_best)) FROM progress p WHERE p.user_id = u.id AND p.quiz_best IS NOT NULL) AS avgQuiz
       FROM users u LEFT JOIN groups g ON g.id = u.group_id
       WHERE ${where.join(" AND ")} ORDER BY u.name COLLATE NOCASE`,
      ...args,
    )
    .map((u) => ({ ...u, done: done.get(u.id) || 0, total, percent: Math.round(((done.get(u.id) || 0) / total) * 100) }));
}

function taskTitles(db, course) {
  const map = new Map();
  for (const l of course.flat) if (l.homework) map.set(`L:${l.id}`, l.title);
  for (const a of db.all("SELECT id, title FROM assignments")) map.set(`A:${a.id}`, a.title);
  return map;
}

function register(router) {
  const { add } = router;
  const T = "teacher";

  // ---------- Сводка ----------
  add("GET", "/api/teacher/overview", T, ({ db }) => {
    const course = courseLib.build(db, { all: true });
    const students = studentRows(db, course);
    const now = Date.now();
    const titles = taskTitles(db, course);
    const one = (sql, ...a) => db.get(sql, ...a).n;
    const completedBy = new Map();
    for (const r of db.all("SELECT lesson_id, COUNT(*) AS n FROM progress p JOIN users u ON u.id = p.user_id WHERE p.completed = 1 AND u.role = 'student' GROUP BY lesson_id")) {
      completedBy.set(r.lesson_id, r.n);
    }
    const days = [];
    for (let i = 13; i >= 0; i--) {
      const start = new Date(now - i * DAY).setHours(0, 0, 0, 0);
      days.push({
        day: start,
        lessons: one("SELECT COUNT(*) AS n FROM progress WHERE completed_at >= ? AND completed_at < ?", start, start + DAY),
        works: one("SELECT COUNT(*) AS n FROM submissions WHERE created_at >= ? AND created_at < ?", start, start + DAY),
      });
    }
    return {
      stats: {
        students: students.length,
        active7: students.filter((s) => now - s.lastSeen < 7 * DAY).length,
        pending: one("SELECT COUNT(*) AS n FROM submissions WHERE status = 'submitted'"),
        reviewed7: one("SELECT COUNT(*) AS n FROM submissions WHERE reviewed_at > ?", now - 7 * DAY),
        avgProgress: students.length ? Math.round(students.reduce((n, s) => n + s.percent, 0) / students.length) : 0,
        groups: one("SELECT COUNT(*) AS n FROM groups"),
        finished: students.filter((s) => s.percent === 100).length,
      },
      pending: db
        .all(
          `SELECT s.id, s.task_key AS taskKey, s.created_at AS createdAt, s.attempt, u.name, g.name AS groupName
           FROM submissions s JOIN users u ON u.id = s.user_id LEFT JOIN groups g ON g.id = u.group_id
           WHERE s.status = 'submitted' ORDER BY s.created_at LIMIT 8`,
        )
        .map((s) => ({ ...s, title: titles.get(s.taskKey) || "Задание" })),
      funnel: course.flat.map((l, i) => ({ n: i + 1, id: l.id, title: l.title, count: completedBy.get(l.id) || 0 })),
      days,
      inactive: students.filter((s) => now - s.lastSeen > 7 * DAY && s.percent < 100).slice(0, 8).map((s) => ({ id: s.id, name: s.name, lastSeen: s.lastSeen, percent: s.percent })),
    };
  });

  // ---------- Проверка работ ----------
  add("GET", "/api/teacher/submissions", T, ({ db, query }) => {
    const course = courseLib.build(db, { all: true });
    const titles = taskTitles(db, course);
    const where = [];
    const args = [];
    const status = query.get("status") || "submitted";
    if (status !== "all") {
      where.push("s.status = ?");
      args.push(status);
    }
    if (query.get("group") === "none") where.push("u.group_id IS NULL");
    else if (query.get("group")) {
      where.push("u.group_id = ?");
      args.push(Number(query.get("group")));
    }
    if (query.get("student")) {
      where.push("s.user_id = ?");
      args.push(Number(query.get("student")));
    }
    if (query.get("task")) {
      where.push("s.task_key = ?");
      args.push(query.get("task"));
    }
    const rows = db.all(
      `SELECT s.id, s.task_key AS taskKey, s.status, s.grade, s.attempt, s.created_at AS createdAt, s.reviewed_at AS reviewedAt,
              s.file_id AS fileId, u.id AS userId, u.name, g.name AS groupName
       FROM submissions s JOIN users u ON u.id = s.user_id LEFT JOIN groups g ON g.id = u.group_id
       ${where.length ? "WHERE " + where.join(" AND ") : ""}
       ORDER BY ${status === "submitted" ? "s.created_at ASC" : "s.id DESC"} LIMIT 200`,
      ...args,
    );
    return {
      items: rows.map((r) => ({ ...r, title: titles.get(r.taskKey) || "Задание удалено" })),
      tasks: [...titles].map(([key, title]) => ({ key, title })),
    };
  });

  add("POST", "/api/teacher/submissions/:id/review", T, ({ db, user, params, body }) => {
    const s = db.get("SELECT * FROM submissions WHERE id = ?", Number(params.id));
    if (!s) throw fail("Работа не найдена", 404);
    if (!["accepted", "revision"].includes(body.status)) throw fail("Выберите решение: принять или вернуть на доработку");
    const grade = intOrNull(body.grade);
    if (grade !== null && (grade < 1 || grade > 5)) throw fail("Оценка — от 1 до 5");
    if (body.status === "accepted" && grade === null) throw fail("Поставьте оценку");
    const comment = str(body.comment, "Комментарий", { max: 3000 });
    if (body.status === "revision" && !comment && !body.fileId) throw fail("Напишите, что нужно исправить");
    let fileId = null;
    if (body.fileId) {
      const f = db.get("SELECT * FROM files WHERE id = ?", String(body.fileId));
      if (!f || f.owner_id !== user.id) throw fail("Файл не найден");
      db.run("UPDATE files SET audience_id = ? WHERE id = ?", s.user_id, f.id);
      fileId = f.id;
    }
    const course = courseLib.build(db, { all: true });
    const task = courseLib.taskInfo(db, course, s.task_key);
    db.tx(() => {
      db.run("UPDATE submissions SET status = ?, grade = ?, reviewer_id = ?, reviewed_at = ? WHERE id = ?", body.status, grade, user.id, Date.now(), s.id);
      if (comment || fileId) db.run("INSERT INTO comments(submission_id, user_id, body, file_id, created_at) VALUES(?,?,?,?,?)", s.id, user.id, comment, fileId, Date.now());
      const verdict = body.status === "accepted" ? `принята, оценка ${grade}` : "возвращена на доработку";
      db.notify(s.user_id, `Работа «${task?.title || "Задание"}» ${verdict}`, `#/task/${encodeURIComponent(s.task_key)}`);
    });
    const next = db.get("SELECT id FROM submissions WHERE status = 'submitted' AND id != ? ORDER BY created_at LIMIT 1", s.id);
    return { submission: submissionView(db, db.get("SELECT * FROM submissions WHERE id = ?", s.id), { withUser: true }), nextId: next?.id || null };
  });

  // ---------- Ученики ----------
  add("GET", "/api/teacher/students", T, ({ db, query }) => {
    const course = courseLib.build(db, { all: true });
    return { students: studentRows(db, course, { groupId: query.get("group") || undefined, search: (query.get("q") || "").trim().slice(0, 80) }) };
  });

  add("GET", "/api/teacher/students/:id", T, ({ db, params }) => {
    const course = courseLib.build(db, { all: true });
    const row = studentRows(db, course).find((s) => s.id === Number(params.id));
    if (!row) throw fail("Ученик не найден", 404);
    const user = db.get("SELECT * FROM users WHERE id = ?", row.id);
    const state = courseLib.stateFor(db, { ...user, role: "student" }, course);
    const titles = taskTitles(db, course);
    return {
      student: row,
      lessons: course.flat.map((l, i) => ({ n: i + 1, id: l.id, title: l.title, module: l.moduleTitle, ...state.get(l.id) })),
      submissions: db
        .all("SELECT id, task_key AS taskKey, status, grade, attempt, created_at AS createdAt FROM submissions WHERE user_id = ? ORDER BY id DESC", row.id)
        .map((s) => ({ ...s, title: titles.get(s.taskKey) || "Задание удалено" })),
    };
  });

  add("PATCH", "/api/teacher/students/:id", T, ({ db, params, body }) => {
    const u = db.get("SELECT * FROM users WHERE id = ? AND role = 'student'", Number(params.id));
    if (!u) throw fail("Ученик не найден", 404);
    if ("groupId" in body) db.run("UPDATE users SET group_id = ? WHERE id = ?", groupOrNull(db, body.groupId), u.id);
    if ("note" in body) db.run("UPDATE users SET note = ? WHERE id = ?", str(body.note, "Заметка", { max: 2000 }), u.id);
    if ("blocked" in body) {
      db.run("UPDATE users SET blocked = ? WHERE id = ?", body.blocked ? 1 : 0, u.id);
      if (body.blocked) db.run("DELETE FROM sessions WHERE user_id = ?", u.id);
    }
    return { ok: true };
  });

  add("POST", "/api/teacher/students/:id/reset-password", T, ({ db, params }) => {
    const u = db.get("SELECT id FROM users WHERE id = ? AND role = 'student'", Number(params.id));
    if (!u) throw fail("Ученик не найден", 404);
    const temp = auth.randomPassword();
    const { hash, salt } = auth.hashPassword(temp);
    db.run("UPDATE users SET pass_hash = ?, pass_salt = ?, must_change = 1 WHERE id = ?", hash, salt, u.id);
    db.run("DELETE FROM sessions WHERE user_id = ?", u.id);
    return { password: temp };
  });

  // ---------- Группы ----------
  add("GET", "/api/teacher/groups", T, ({ db }) => ({
    groups: db.all(
      `SELECT g.id, g.name, g.code, g.teacher_id AS teacherId, u.name AS teacher, g.created_at AS createdAt,
              (SELECT COUNT(*) FROM users s WHERE s.group_id = g.id AND s.role = 'student') AS students
       FROM groups g LEFT JOIN users u ON u.id = g.teacher_id ORDER BY g.name COLLATE NOCASE`,
    ),
    teachers: db.all("SELECT id, name FROM users WHERE role IN ('teacher','admin') AND blocked = 0 ORDER BY name"),
  }));

  add("POST", "/api/teacher/groups", T, ({ db, user, body }) => {
    const name = str(body.name, "Название", { min: 1, max: 80 });
    let code;
    do code = auth.randomCode(6);
    while (db.get("SELECT 1 FROM groups WHERE code = ?", code));
    const id = db.insert("INSERT INTO groups(name, code, teacher_id, created_at) VALUES(?,?,?,?)", name, code, user.id, Date.now());
    return { id, code };
  });

  add("PATCH", "/api/teacher/groups/:id", T, ({ db, params, body }) => {
    const g = db.get("SELECT * FROM groups WHERE id = ?", Number(params.id));
    if (!g) throw fail("Группа не найдена", 404);
    if ("name" in body) db.run("UPDATE groups SET name = ? WHERE id = ?", str(body.name, "Название", { min: 1, max: 80 }), g.id);
    if ("teacherId" in body) {
      const tid = intOrNull(body.teacherId);
      if (tid !== null && !db.get("SELECT 1 FROM users WHERE id = ? AND role IN ('teacher','admin')", tid)) throw fail("Учитель не найден", 404);
      db.run("UPDATE groups SET teacher_id = ? WHERE id = ?", tid, g.id);
    }
    if (body.newCode) {
      let code;
      do code = auth.randomCode(6);
      while (db.get("SELECT 1 FROM groups WHERE code = ?", code));
      db.run("UPDATE groups SET code = ? WHERE id = ?", code, g.id);
    }
    return { ok: true };
  });

  add("DELETE", "/api/teacher/groups/:id", T, ({ db, params }) => {
    db.run("DELETE FROM groups WHERE id = ?", Number(params.id));
    return { ok: true };
  });

  // ---------- Объявления ----------
  add("POST", "/api/teacher/announcements", T, ({ db, user, body }) => {
    const title = str(body.title, "Заголовок", { min: 1, max: 150 });
    const text = str(body.body, "Текст", { min: 1, max: 4000 });
    const groupId = groupOrNull(db, body.groupId);
    const id = db.insert("INSERT INTO announcements(teacher_id, group_id, title, body, created_at) VALUES(?,?,?,?,?)", user.id, groupId, title, text, Date.now());
    const targets = groupId
      ? db.all("SELECT id FROM users WHERE role = 'student' AND group_id = ?", groupId)
      : db.all("SELECT id FROM users WHERE role = 'student'");
    db.tx(() => targets.forEach((t) => db.notify(t.id, `Объявление: ${title}`, "#/dashboard")));
    return { id };
  });

  add("DELETE", "/api/teacher/announcements/:id", T, ({ db, params }) => {
    db.run("DELETE FROM announcements WHERE id = ?", Number(params.id));
    return { ok: true };
  });

  // ---------- Расписание занятий ----------
  add("POST", "/api/teacher/events", T, ({ db, user, body }) => {
    const title = str(body.title, "Название", { min: 1, max: 150 });
    const startsAt = Number(body.startsAt);
    if (!Number.isFinite(startsAt) || startsAt < Date.now() - DAY) throw fail("Укажите дату и время занятия");
    const link = str(body.link, "Ссылка", { max: 500 });
    if (link && !/^https?:\/\//i.test(link)) throw fail("Ссылка должна начинаться с http:// или https://");
    const id = db.insert(
      "INSERT INTO events(teacher_id, group_id, title, starts_at, link, note) VALUES(?,?,?,?,?,?)",
      user.id, groupOrNull(db, body.groupId), title, startsAt, link, str(body.note, "Примечание", { max: 1000 }),
    );
    return { id };
  });

  add("DELETE", "/api/teacher/events/:id", T, ({ db, params }) => {
    db.run("DELETE FROM events WHERE id = ?", Number(params.id));
    return { ok: true };
  });

  // ---------- Отдельные задания ----------
  add("GET", "/api/teacher/assignments", T, ({ db }) => ({
    assignments: db.all(
      `SELECT a.id, a.title, a.body, a.need_audio AS needAudio, a.group_id AS groupId, g.name AS groupName, a.due_at AS dueAt, a.created_at AS createdAt,
              (SELECT COUNT(DISTINCT user_id) FROM submissions s WHERE s.task_key = 'A:' || a.id) AS submitted,
              (SELECT COUNT(*) FROM submissions s WHERE s.task_key = 'A:' || a.id AND s.status = 'submitted') AS pending
       FROM assignments a LEFT JOIN groups g ON g.id = a.group_id ORDER BY a.id DESC`,
    ),
  }));

  add("POST", "/api/teacher/assignments", T, ({ db, user, body }) => {
    const title = str(body.title, "Название", { min: 1, max: 150 });
    const text = str(body.body, "Текст задания", { min: 1, max: 5000 });
    const groupId = groupOrNull(db, body.groupId);
    const dueAt = intOrNull(body.dueAt);
    const id = db.insert(
      "INSERT INTO assignments(title, body, need_audio, group_id, due_at, created_by, created_at) VALUES(?,?,?,?,?,?,?)",
      title, text, body.needAudio === false ? 0 : 1, groupId, dueAt, user.id, Date.now(),
    );
    const targets = groupId
      ? db.all("SELECT id FROM users WHERE role = 'student' AND group_id = ?", groupId)
      : db.all("SELECT id FROM users WHERE role = 'student'");
    db.tx(() => targets.forEach((t) => db.notify(t.id, `Новое задание: ${title}`, `#/task/${encodeURIComponent("A:" + id)}`)));
    return { id };
  });

  add("PATCH", "/api/teacher/assignments/:id", T, ({ db, params, body }) => {
    const a = db.get("SELECT * FROM assignments WHERE id = ?", Number(params.id));
    if (!a) throw fail("Задание не найдено", 404);
    db.run(
      "UPDATE assignments SET title = ?, body = ?, need_audio = ?, group_id = ?, due_at = ? WHERE id = ?",
      str(body.title, "Название", { min: 1, max: 150 }),
      str(body.body, "Текст задания", { min: 1, max: 5000 }),
      body.needAudio === false ? 0 : 1,
      groupOrNull(db, body.groupId),
      intOrNull(body.dueAt),
      a.id,
    );
    return { ok: true };
  });

  add("DELETE", "/api/teacher/assignments/:id", T, ({ db, params }) => {
    db.run("DELETE FROM assignments WHERE id = ?", Number(params.id));
    return { ok: true };
  });

  // ---------- Уроки ----------
  add("GET", "/api/teacher/lessons", T, ({ db }) => {
    const course = courseLib.build(db, { all: true });
    return {
      modules: course.modules.map((m) => ({
        id: m.id,
        title: m.title,
        lessons: m.lessons.map((l) => ({
          id: l.id, title: l.title, hidden: l.hidden, custom: !!l.custom, customId: l.customId || null,
          quiz: l.quiz.length, homework: l.homework?.text || "", homeworkEdited: !!l.homework?.edited,
          teacherNote: l.teacherNote, audioFileId: l.audioFileId, raw: l.raw || null,
        })),
      })),
    };
  });

  add("PATCH", "/api/teacher/lessons/:id", T, ({ db, user, params, body }) => {
    const course = courseLib.build(db, { all: true });
    const lesson = course.byId.get(params.id);
    if (!lesson) throw fail("Урок не найден", 404);
    db.run("INSERT OR IGNORE INTO lesson_overrides(lesson_id) VALUES(?)", lesson.id);
    if ("hidden" in body && !lesson.custom) db.run("UPDATE lesson_overrides SET hidden = ? WHERE lesson_id = ?", body.hidden ? 1 : 0, lesson.id);
    if ("homework" in body && !lesson.custom) db.run("UPDATE lesson_overrides SET homework = ? WHERE lesson_id = ?", str(body.homework, "Домашнее задание", { max: 5000 }) || null, lesson.id);
    if ("teacherNote" in body) db.run("UPDATE lesson_overrides SET teacher_note = ? WHERE lesson_id = ?", str(body.teacherNote, "Дополнение", { max: 5000 }), lesson.id);
    if ("audioFileId" in body) {
      let fileId = null;
      if (body.audioFileId) {
        const f = db.get("SELECT * FROM files WHERE id = ?", String(body.audioFileId));
        if (!f || f.owner_id !== user.id || !f.mime.startsWith("audio/")) throw fail("Аудиофайл не найден");
        db.run("UPDATE files SET is_public = 1 WHERE id = ?", f.id);
        fileId = f.id;
      }
      db.run("UPDATE lesson_overrides SET audio_file_id = ? WHERE lesson_id = ?", fileId, lesson.id);
    }
    return { ok: true };
  });

  const customFields = (db, body) => {
    const moduleId = String(body.moduleId || "");
    if (!courseLib.build(db).modules.some((m) => m.id === moduleId)) throw fail("Выберите модуль");
    return [
      moduleId,
      str(body.title, "Название", { min: 1, max: 150 }),
      str(body.summary, "Краткое описание", { max: 300 }),
      str(body.body, "Текст урока", { min: 1, max: 40000 }),
      str(body.homework, "Домашнее задание", { max: 5000 }),
      JSON.stringify(courseLib.cleanQuiz(body.quiz)),
      body.published === false ? 0 : 1,
    ];
  };

  add("POST", "/api/teacher/custom-lessons", T, ({ db, user, body }) => {
    const id = db.insert(
      "INSERT INTO custom_lessons(module_id, title, summary, body, homework, quiz, published, created_by, created_at) VALUES(?,?,?,?,?,?,?,?,?)",
      ...customFields(db, body), user.id, Date.now(),
    );
    return { id: `c${id}` };
  });

  add("PATCH", "/api/teacher/custom-lessons/:id", T, ({ db, params, body }) => {
    const id = Number(params.id);
    if (!db.get("SELECT 1 FROM custom_lessons WHERE id = ?", id)) throw fail("Урок не найден", 404);
    db.run("UPDATE custom_lessons SET module_id = ?, title = ?, summary = ?, body = ?, homework = ?, quiz = ?, published = ? WHERE id = ?", ...customFields(db, body), id);
    return { ok: true };
  });

  add("DELETE", "/api/teacher/custom-lessons/:id", T, ({ db, params }) => {
    db.run("DELETE FROM custom_lessons WHERE id = ?", Number(params.id));
    db.run("DELETE FROM lesson_overrides WHERE lesson_id = ?", `c${Number(params.id)}`);
    return { ok: true };
  });

  add("POST", "/api/teacher/preview", T, ({ body }) => ({ blocks: courseLib.parseBody(String(body.body || "").slice(0, 40000)) }));

  // ---------- Журнал ----------
  const gradebook = (db, groupId) => {
    const course = courseLib.build(db, { all: true });
    const titles = taskTitles(db, course);
    const students = studentRows(db, course, { groupId });
    const cells = new Map();
    for (const s of db.all("SELECT id, user_id, task_key, status, grade FROM submissions ORDER BY id")) {
      cells.set(`${s.user_id}|${s.task_key}`, { id: s.id, status: s.status, grade: s.grade });
    }
    const tasks = [...titles].map(([key, title]) => ({ key, title }));
    return {
      tasks,
      rows: students.map((s) => ({
        id: s.id, name: s.name, groupName: s.groupName, percent: s.percent, avgGrade: s.avgGrade,
        cells: tasks.map((t) => cells.get(`${s.id}|${t.key}`) || null),
      })),
    };
  };

  add("GET", "/api/teacher/gradebook", T, ({ db, query }) => gradebook(db, query.get("group") || undefined));

  add(
    "GET", "/api/teacher/gradebook.csv", T,
    ({ db, query, res }) => {
      const book = gradebook(db, query.get("group") || undefined);
      const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const mark = (c) => (!c ? "" : c.status === "accepted" ? c.grade : c.status === "revision" ? "доработка" : "на проверке");
      const lines = [["Ученик", "Группа", "Прогресс, %", "Средняя оценка", ...book.tasks.map((t) => t.title)].map(esc).join(";")];
      for (const r of book.rows) lines.push([r.name, r.groupName || "", r.percent, r.avgGrade ?? "", ...r.cells.map(mark)].map(esc).join(";"));
      // BOM — чтобы Excel правильно открыл кириллицу
      res.writeHead(200, { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="journal.csv"' });
      res.end("﻿" + lines.join("\r\n"));
      return undefined;
    },
    { stream: true },
  );

  // ---------- Администратор ----------
  const A = "admin";
  add("GET", "/api/admin/settings", A, ({ db }) => ({ settings: db.settings() }));

  add("PATCH", "/api/admin/settings", A, ({ db, body }) => {
    const patch = {};
    if ("schoolName" in body) patch.schoolName = str(body.schoolName, "Название школы", { min: 1, max: 100 });
    if ("contacts" in body) patch.contacts = str(body.contacts, "Контакты", { max: 500 });
    if ("teacherCode" in body) patch.teacherCode = str(body.teacherCode, "Код учителя", { max: 50 });
    if ("registrationOpen" in body) patch.registrationOpen = !!body.registrationOpen;
    if ("sequential" in body) patch.sequential = !!body.sequential;
    if ("passScore" in body) {
      const n = Number(body.passScore);
      if (!Number.isInteger(n) || n < 0 || n > 100) throw fail("Проходной балл — от 0 до 100");
      patch.passScore = n;
    }
    db.setSettings(patch);
    return { settings: db.settings() };
  });

  add("GET", "/api/admin/staff", A, ({ db }) => ({
    staff: db.all(
      `SELECT u.id, u.name, u.email, u.role, u.blocked, u.last_seen AS lastSeen,
              (SELECT COUNT(*) FROM groups g WHERE g.teacher_id = u.id) AS groups
       FROM users u WHERE u.role IN ('teacher','admin') ORDER BY u.role, u.name`,
    ),
  }));

  add("POST", "/api/admin/staff", A, ({ db, body }) => {
    const name = str(body.name, "Имя", { min: 2, max: 80 });
    const mail = email(body.email);
    if (db.get("SELECT 1 FROM users WHERE email = ?", mail)) throw fail("Этот e-mail уже зарегистрирован", 409);
    const temp = auth.randomPassword();
    const { hash, salt } = auth.hashPassword(temp);
    const id = db.insert(
      "INSERT INTO users(email, name, role, pass_hash, pass_salt, must_change, created_at) VALUES(?,?,?,?,?,1,?)",
      mail, name, "teacher", hash, salt, Date.now(),
    );
    return { id, password: temp };
  });

  add("PATCH", "/api/admin/staff/:id", A, ({ db, user, params, body }) => {
    const target = db.get("SELECT * FROM users WHERE id = ?", Number(params.id));
    if (!target) throw fail("Пользователь не найден", 404);
    if (target.id === user.id) throw fail("Нельзя менять собственную роль и доступ");
    if ("role" in body) {
      if (!["student", "teacher", "admin"].includes(body.role)) throw fail("Неизвестная роль");
      db.run("UPDATE users SET role = ? WHERE id = ?", body.role, target.id);
    }
    if ("blocked" in body) {
      db.run("UPDATE users SET blocked = ? WHERE id = ?", body.blocked ? 1 : 0, target.id);
      if (body.blocked) db.run("DELETE FROM sessions WHERE user_id = ?", target.id);
    }
    return { ok: true };
  });
}

module.exports = { register };
