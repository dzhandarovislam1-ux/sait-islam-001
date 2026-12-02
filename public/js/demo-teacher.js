// Демо-режим: панель учителя с условной школой (ученики, работы, журнал).
// Всё хранится в браузере; изменения учителя сохраняются в localStorage.

const DAY = 864e5;
export const TEACHER = { id: 100, email: "teacher@demo", name: "Ибрагим Хасанов", role: "teacher", groupId: null };
export const AUDIO_ID = "a".repeat(32);

// Короткая «запись» для проигрывателя: мягкий тон с ритмом, похожим на слоги
export function demoAudioUrl() {
  const rate = 16000;
  const n = rate * 3;
  const buf = new DataView(new ArrayBuffer(44 + n * 2));
  const str = (o, s) => [...s].forEach((c, i) => buf.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF"); buf.setUint32(4, 36 + n * 2, true); str(8, "WAVEfmt ");
  buf.setUint32(16, 16, true); buf.setUint16(20, 1, true); buf.setUint16(22, 1, true);
  buf.setUint32(24, rate, true); buf.setUint32(28, rate * 2, true); buf.setUint16(32, 2, true); buf.setUint16(34, 16, true);
  str(36, "data"); buf.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const env = Math.max(0, Math.sin(Math.PI * ((t * 2.6) % 1))) ** 1.5 * Math.min(1, t * 4, (3 - t) * 4);
    const f = 170 + 18 * Math.sin(t * 1.7);
    const v = (Math.sin(2 * Math.PI * f * t) * 0.6 + Math.sin(4 * Math.PI * f * t) * 0.25 + Math.sin(6 * Math.PI * f * t) * 0.1) * env * 0.35;
    buf.setInt16(44 + i * 2, v * 32767, true);
  }
  return URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
}

const REMARKS = [
  "Буква ح звучит как ه — сожмите середину горла.",
  "Гунна короче двух харакятов. Считайте пальцами.",
  "ص произнесена мягко — поднимите корень языка.",
];
const PEOPLE = [
  ["Али Магомедов", "ali", 1, 14, 0],
  ["Умар Исаев", "umar", 1, 9, 1],
  ["Юсуф Алиев", "yusuf", 1, 5, 2],
  ["Хамза Ахмедов", "hamza", 1, 2, 12],
  ["Амина Гаджиева", "amina", 2, 30, 0],
  ["Марьям Юсупова", "maryam", 2, 11, 0],
  ["Хадиджа Омарова", "khadija", 2, 6, 3],
  ["Ибрагим Салихов", "ibrahim", null, 1, 20],
];

export function createWorld(flat) {
  const now = Date.now();
  const w = {
    seq: 1000,
    groups: [
      { id: 1, name: "Начинающие, вечер", code: "DEMO01", teacherId: TEACHER.id, createdAt: now - 35 * DAY },
      { id: 2, name: "Сёстры, утро", code: "DEMO02", teacherId: TEACHER.id, createdAt: now - 30 * DAY },
    ],
    students: [],
    subs: [],
    notes: [],
    assignments: [{ id: 1, title: "Сура «Аль-Аср»", body: "Запишите суру целиком в медленном темпе:\n\nوَٱلْعَصْرِ\nإِنَّ ٱلْإِنسَٰنَ لَفِى خُسْرٍ", needAudio: true, groupId: null, dueAt: now + 5 * DAY, createdAt: now - DAY }],
    announcements: [{ id: 1, title: "Добро пожаловать в школу", body: "Проходите по одному уроку в день и обязательно записывайте домашние задания — без них таджвид не закрепляется.", createdAt: now - 2 * DAY, groupId: null }],
    events: [{ id: 1, title: "Живой урок: буквы горла", startsAt: now + 2 * DAY, link: "https://example.com/room", note: "Повторите урок про шесть букв горла", groupId: 1 }],
  };
  PEOPLE.forEach(([name, login, groupId, done, seen], si) => {
    const id = si + 1;
    const progress = {};
    flat.slice(0, done).forEach((lesson, i) => {
      const at = now - (done - i) * 1.3 * DAY - si * 3600_000;
      progress[lesson.id] = { completed: true, quizBest: 70 + ((si * 7 + i * 11) % 31), quizTries: 1 + ((si + i) % 3), completedAt: at };
      if (!lesson.homework || (si + i) % 5 === 4) return;
      const fresh = i >= done - 2;
      const status = fresh ? "submitted" : (si + i) % 7 === 3 ? "revision" : "accepted";
      const grade = status === "accepted" ? 5 - ((si + i) % 3 === 0 ? 1 : 0) - ((si + i) % 11 === 0 ? 1 : 0) : null;
      const sub = { id: w.seq++, userId: id, taskKey: `L:${lesson.id}`, attempt: 1, body: i % 2 ? "" : "Записал(а) после нескольких повторений.", fileId: AUDIO_ID, status, grade, reviewer: status === "submitted" ? null : TEACHER.name, createdAt: at + 3600_000, reviewedAt: status === "submitted" ? null : at + DAY / 2, comments: [] };
      if (status === "revision") sub.comments.push({ id: w.seq++, body: REMARKS[(si + i) % 3], fileId: null, createdAt: at + DAY / 2, name: TEACHER.name, role: "teacher", userId: TEACHER.id });
      if (grade === 5) sub.comments.push({ id: w.seq++, body: "Ма ша Аллах, чисто. Продолжайте в том же темпе.", fileId: null, createdAt: at + DAY / 2, name: TEACHER.name, role: "teacher", userId: TEACHER.id });
      if (status === "submitted") w.notes.unshift({ id: w.seq++, text: `${name} сдал(а) работу: ${lesson.title}`, link: `#/teacher/review/${sub.id}`, isRead: 0, createdAt: sub.createdAt });
      w.subs.push(sub);
    });
    w.students.push({ id, name, email: `${login}@demo.local`, groupId, blocked: false, note: "", createdAt: now - 40 * DAY, lastSeen: now - seen * DAY - si * 600_000, progress });
  });
  return w;
}

// Разбор простого текстового формата уроков (как на сервере) — для предпросмотра
function parseBody(text) {
  const blocks = [];
  const last = () => blocks[blocks.length - 1];
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.trim();
    let m;
    if (!line) blocks.push({ t: "gap" });
    else if ((m = line.match(/^#\s*(.+)/))) blocks.push({ t: "h", text: m[1] });
    else if ((m = line.match(/^>\s*(.+)/))) blocks.push({ t: "rule", title: "Правило", text: m[1] });
    else if ((m = line.match(/^!\s*(.+)/))) blocks.push({ t: "warn", text: m[1] });
    else if ((m = line.match(/^\*\s+(.+)/))) blocks.push({ t: "tip", text: m[1] });
    else if ((m = line.match(/^-\s*(.+)/))) last()?.t === "list" ? last().items.push(m[1]) : blocks.push({ t: "list", items: [m[1]] });
    else if ((m = line.match(/^ar:\s*(.+)/i))) {
      const [ar = "", tr = "", note = ""] = m[1].split("|").map((s) => s.trim());
      last()?.t === "ex" ? last().items.push({ ar, tr, note }) : blocks.push({ t: "ex", items: [{ ar, tr, note }] });
    } else if ((m = line.match(/^==\s*(.+)/))) {
      const [ar = "", note = ""] = m[1].split("|").map((s) => s.trim());
      blocks.push({ t: "ayah", ar, note });
    } else if ((m = line.match(/^\[mouth:\s*([^\]]+)\]/i))) blocks.push({ t: "mouth", ids: m[1].split(",").map((s) => s.trim()) });
    else if (last()?.t === "p") last().text += " " + line;
    else blocks.push({ t: "p", text: line });
  }
  return blocks.filter((b) => b.t !== "gap");
}

const code = () => Array.from({ length: 6 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");

// ctx: { world(), flat(), save(), fail(), q(url, name) }
export function teacherRoutes(ctx) {
  const { fail } = ctx;
  const W = () => ctx.world();
  const group = (id) => W().groups.find((g) => g.id === id);
  const student = (id) => W().students.find((s) => s.id === id) || fail("Ученик не найден", 404);
  const titles = () => {
    const map = new Map();
    for (const l of ctx.flat()) if (l.homework) map.set(`L:${l.id}`, l.title);
    for (const a of W().assignments) map.set(`A:${a.id}`, a.title);
    return map;
  };
  const taskInfo = (key) => {
    if (key.startsWith("A:")) {
      const a = W().assignments.find((x) => x.id === Number(key.slice(2)));
      return a && { key, kind: "assignment", lessonId: null, title: a.title, module: "Задание учителя", text: a.body, needAudio: a.needAudio, dueAt: a.dueAt, groupId: a.groupId };
    }
    const l = ctx.flat().find((x) => `L:${x.id}` === key);
    return l?.homework && { key, kind: "lesson", lessonId: l.id, title: l.title, module: l.moduleTitle, text: l.homework.text, needAudio: l.homework.needAudio !== false, dueAt: null, groupId: null };
  };
  const rows = (groupId, search = "") => {
    const total = ctx.flat().length;
    return W().students
      .filter((s) => (groupId === "none" ? !s.groupId : groupId ? s.groupId === Number(groupId) : true))
      .filter((s) => !search || (s.name + s.email).toLowerCase().includes(search.toLowerCase()))
      .map((s) => {
        const subs = W().subs.filter((x) => x.userId === s.id);
        const grades = subs.filter((x) => x.grade).map((x) => x.grade);
        const quizzes = Object.values(s.progress).map((p) => p.quizBest).filter((v) => v != null);
        const done = Object.values(s.progress).filter((p) => p.completed).length;
        return {
          id: s.id, name: s.name, email: s.email, groupId: s.groupId, groupName: group(s.groupId)?.name || null, blocked: s.blocked, createdAt: s.createdAt, lastSeen: s.lastSeen, note: s.note,
          pending: subs.filter((x) => x.status === "submitted").length,
          avgGrade: grades.length ? Math.round((grades.reduce((a, b) => a + b, 0) / grades.length) * 10) / 10 : null,
          avgQuiz: quizzes.length ? Math.round(quizzes.reduce((a, b) => a + b, 0) / quizzes.length) : null,
          done, total, percent: Math.round((done / total) * 100),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, "ru"));
  };
  const view = (s) => {
    const st = student(s.userId);
    return { ...s, fileMime: s.fileId ? "audio/wav" : null, comments: s.comments.map((c) => ({ ...c, fileMime: c.fileId ? "audio/" : null })), student: { id: st.id, name: st.name, email: st.email, groupName: group(st.groupId)?.name || null } };
  };
  const gid = (v) => (v === "" || v == null ? null : Number(v));
  const str = (v, name, min = 0) => {
    const s = String(v ?? "").trim();
    if (s.length < min) fail(`Заполните поле «${name}»`);
    return s;
  };
  const done = (out = { ok: true }) => (ctx.save(), out);

  return [
    ["GET", /^\/api\/teacher\/overview$/, () => {
      const list = rows();
      const now = Date.now();
      const t = titles();
      const completedBy = new Map();
      W().students.forEach((s) => Object.entries(s.progress).forEach(([id, p]) => p.completed && completedBy.set(id, (completedBy.get(id) || 0) + 1)));
      const days = Array.from({ length: 14 }, (_, k) => {
        const start = new Date(now - (13 - k) * DAY).setHours(0, 0, 0, 0);
        const inDay = (ts) => ts >= start && ts < start + DAY;
        return {
          day: start,
          lessons: W().students.reduce((n, s) => n + Object.values(s.progress).filter((p) => inDay(p.completedAt)).length, 0),
          works: W().subs.filter((s) => inDay(s.createdAt)).length,
        };
      });
      return {
        stats: {
          students: list.length,
          active7: list.filter((s) => now - s.lastSeen < 7 * DAY).length,
          pending: W().subs.filter((s) => s.status === "submitted").length,
          reviewed7: W().subs.filter((s) => s.reviewedAt > now - 7 * DAY).length,
          avgProgress: Math.round(list.reduce((n, s) => n + s.percent, 0) / (list.length || 1)),
          groups: W().groups.length,
          finished: list.filter((s) => s.percent === 100).length,
        },
        pending: W().subs.filter((s) => s.status === "submitted").sort((a, b) => a.createdAt - b.createdAt).slice(0, 8)
          .map((s) => ({ id: s.id, taskKey: s.taskKey, createdAt: s.createdAt, attempt: s.attempt, name: student(s.userId).name, groupName: group(student(s.userId).groupId)?.name, title: t.get(s.taskKey) || "Задание" })),
        funnel: ctx.flat().map((l, i) => ({ n: i + 1, id: l.id, title: l.title, count: completedBy.get(l.id) || 0 })),
        days,
        inactive: list.filter((s) => now - s.lastSeen > 7 * DAY && s.percent < 100).map((s) => ({ id: s.id, name: s.name, lastSeen: s.lastSeen, percent: s.percent })),
      };
    }],

    ["GET", /^\/api\/teacher\/submissions/, (m, b, url) => {
      const q = url.searchParams;
      const t = titles();
      const status = q.get("status") || "submitted";
      let list = W().subs.filter((s) => status === "all" || s.status === status);
      if (q.get("group") === "none") list = list.filter((s) => !student(s.userId).groupId);
      else if (q.get("group")) list = list.filter((s) => student(s.userId).groupId === Number(q.get("group")));
      if (q.get("task")) list = list.filter((s) => s.taskKey === q.get("task"));
      list.sort((a, b) => (status === "submitted" ? a.createdAt - b.createdAt : b.id - a.id));
      return {
        items: list.map((s) => ({ id: s.id, taskKey: s.taskKey, status: s.status, grade: s.grade, attempt: s.attempt, createdAt: s.createdAt, reviewedAt: s.reviewedAt, fileId: s.fileId, userId: s.userId, name: student(s.userId).name, groupName: group(student(s.userId).groupId)?.name || null, title: t.get(s.taskKey) || "Задание" })),
        tasks: [...t].map(([key, title]) => ({ key, title })),
      };
    }],
    ["GET", /^\/api\/submissions\/(\d+)$/, (m) => {
      const s = W().subs.find((x) => x.id === Number(m[1])) || fail("Работа не найдена", 404);
      return { submission: view(s), task: taskInfo(s.taskKey) };
    }],
    ["POST", /^\/api\/submissions\/(\d+)\/comments$/, (m, body) => {
      const s = W().subs.find((x) => x.id === Number(m[1])) || fail("Работа не найдена", 404);
      s.comments.push({ id: W().seq++, body: str(body.text, "Комментарий", 1), fileId: body.fileId || null, createdAt: Date.now(), name: TEACHER.name, role: "teacher", userId: TEACHER.id });
      return done({ submission: view(s) });
    }],
    ["POST", /^\/api\/teacher\/submissions\/(\d+)\/review$/, (m, body) => {
      const s = W().subs.find((x) => x.id === Number(m[1])) || fail("Работа не найдена", 404);
      if (!["accepted", "revision"].includes(body.status)) fail("Выберите решение: принять или вернуть на доработку");
      if (body.status === "accepted" && !body.grade) fail("Поставьте оценку");
      const comment = String(body.comment || "").trim();
      if (body.status === "revision" && !comment && !body.fileId) fail("Напишите, что нужно исправить");
      Object.assign(s, { status: body.status, grade: body.status === "accepted" ? Number(body.grade) : null, reviewer: TEACHER.name, reviewedAt: Date.now() });
      if (comment || body.fileId) s.comments.push({ id: W().seq++, body: comment, fileId: body.fileId || null, createdAt: Date.now(), name: TEACHER.name, role: "teacher", userId: TEACHER.id });
      const next = W().subs.filter((x) => x.status === "submitted" && x.id !== s.id).sort((a, b) => a.createdAt - b.createdAt)[0];
      return done({ submission: view(s), nextId: next?.id || null });
    }],

    ["GET", /^\/api\/teacher\/students$/, (m, b, url) => ({ students: rows(url.searchParams.get("group") || undefined, (url.searchParams.get("q") || "").trim()) })],
    ["GET", /^\/api\/teacher\/students\/(\d+)$/, (m) => {
      const s = student(Number(m[1]));
      const t = titles();
      const subs = W().subs.filter((x) => x.userId === s.id);
      let prev = true;
      return {
        student: rows().find((r) => r.id === s.id),
        lessons: ctx.flat().map((l, i) => {
          const p = s.progress[l.id] || {};
          const last = subs.filter((x) => x.taskKey === `L:${l.id}`).at(-1);
          const row = { n: i + 1, id: l.id, title: l.title, module: l.moduleTitle, completed: !!p.completed, unlocked: prev, quizBest: p.quizBest ?? null, quizTries: p.quizTries || 0, hwStatus: l.homework ? last?.status || "none" : null, hwGrade: last?.grade ?? null };
          prev = !!p.completed;
          return row;
        }),
        submissions: subs.slice().reverse().map((x) => ({ id: x.id, taskKey: x.taskKey, status: x.status, grade: x.grade, attempt: x.attempt, createdAt: x.createdAt, title: t.get(x.taskKey) || "Задание" })),
      };
    }],
    ["PATCH", /^\/api\/teacher\/students\/(\d+)$/, (m, body) => {
      const s = student(Number(m[1]));
      if ("groupId" in body) s.groupId = gid(body.groupId);
      if ("note" in body) s.note = String(body.note || "");
      if ("blocked" in body) s.blocked = !!body.blocked;
      return done();
    }],
    ["POST", /^\/api\/teacher\/students\/(\d+)\/reset-password$/, () => ({ password: "demo-" + code().toLowerCase() })],

    ["GET", /^\/api\/teacher\/groups$/, () => ({
      groups: W().groups.map((g) => ({ ...g, teacher: (W().staff || []).find((t) => t.id === g.teacherId)?.name || TEACHER.name, students: W().students.filter((s) => s.groupId === g.id).length })),
      teachers: (W().staff || [TEACHER]).filter((t) => !t.blocked).map((t) => ({ id: t.id, name: t.name })),
    })],
    ["POST", /^\/api\/teacher\/groups$/, (m, body) => {
      const g = { id: W().seq++, name: str(body.name, "Название", 1), code: code(), teacherId: TEACHER.id, createdAt: Date.now() };
      W().groups.push(g);
      return done({ id: g.id, code: g.code });
    }],
    ["PATCH", /^\/api\/teacher\/groups\/(\d+)$/, (m, body) => {
      const g = group(Number(m[1])) || fail("Группа не найдена", 404);
      if ("name" in body) g.name = str(body.name, "Название", 1);
      if ("teacherId" in body) g.teacherId = gid(body.teacherId);
      if (body.newCode) g.code = code();
      return done();
    }],
    ["DELETE", /^\/api\/teacher\/groups\/(\d+)$/, (m) => {
      const id = Number(m[1]);
      W().groups = W().groups.filter((g) => g.id !== id);
      W().students.forEach((s) => s.groupId === id && (s.groupId = null));
      return done();
    }],

    ["GET", /^\/api\/teacher\/assignments$/, () => ({
      assignments: W().assignments.slice().reverse().map((a) => ({
        ...a, groupName: group(a.groupId)?.name || null,
        submitted: new Set(W().subs.filter((s) => s.taskKey === `A:${a.id}`).map((s) => s.userId)).size,
        pending: W().subs.filter((s) => s.taskKey === `A:${a.id}` && s.status === "submitted").length,
      })),
    })],
    ["POST", /^\/api\/teacher\/assignments$/, (m, body) => {
      const a = { id: W().seq++, title: str(body.title, "Название", 1), body: str(body.body, "Текст задания", 1), needAudio: body.needAudio !== false, groupId: gid(body.groupId), dueAt: body.dueAt || null, createdAt: Date.now() };
      W().assignments.push(a);
      return done({ id: a.id });
    }],
    ["PATCH", /^\/api\/teacher\/assignments\/(\d+)$/, (m, body) => {
      const a = W().assignments.find((x) => x.id === Number(m[1])) || fail("Задание не найдено", 404);
      Object.assign(a, { title: str(body.title, "Название", 1), body: str(body.body, "Текст задания", 1), needAudio: body.needAudio !== false, groupId: gid(body.groupId), dueAt: body.dueAt || null });
      return done();
    }],
    ["DELETE", /^\/api\/teacher\/assignments\/(\d+)$/, (m) => ((W().assignments = W().assignments.filter((a) => a.id !== Number(m[1]))), done())],

    ["GET", /^\/api\/feed$/, () => ({
      announcements: W().announcements.slice().reverse().map((a) => ({ ...a, teacher: TEACHER.name, groupName: group(a.groupId)?.name || null })),
      events: W().events.filter((e) => e.startsAt > Date.now() - 2 * 3600_000).sort((a, b) => a.startsAt - b.startsAt).map((e) => ({ ...e, groupName: group(e.groupId)?.name || null })),
    })],
    ["POST", /^\/api\/teacher\/announcements$/, (m, body) => {
      W().announcements.push({ id: W().seq++, title: str(body.title, "Заголовок", 1), body: str(body.body, "Текст", 1), groupId: gid(body.groupId), createdAt: Date.now() });
      return done({ id: W().seq });
    }],
    ["DELETE", /^\/api\/teacher\/announcements\/(\d+)$/, (m) => ((W().announcements = W().announcements.filter((a) => a.id !== Number(m[1]))), done())],
    ["POST", /^\/api\/teacher\/events$/, (m, body) => {
      if (!body.startsAt) fail("Укажите дату и время занятия");
      if (body.link && !/^https?:\/\//i.test(body.link)) fail("Ссылка должна начинаться с http:// или https://");
      W().events.push({ id: W().seq++, title: str(body.title, "Название", 1), startsAt: Number(body.startsAt), link: body.link || "", note: body.note || "", groupId: gid(body.groupId) });
      return done({ id: W().seq });
    }],
    ["DELETE", /^\/api\/teacher\/events\/(\d+)$/, (m) => ((W().events = W().events.filter((e) => e.id !== Number(m[1]))), done())],

    ["GET", /^\/api\/teacher\/lessons$/, () => ({
      modules: ctx.modules().map((mod) => ({
        id: mod.id, title: mod.title,
        lessons: mod.lessons.map((l) => ({ id: l.id, title: l.title, hidden: false, custom: false, customId: null, quiz: l.quiz.length, homework: l.homework?.text || "", homeworkEdited: false, teacherNote: "", audioFileId: null, raw: null })),
      })),
    })],
    ["PATCH", /^\/api\/teacher\/lessons\/([\w-]+)$/, () => fail("В демо-версии уроки не меняются. В настоящей школе ученики сразу увидят ваши правки.")],
    ["POST", /^\/api\/teacher\/custom-lessons$/, () => fail("В демо-версии свои уроки не сохраняются. Попробуйте «Предпросмотр» — он работает.")],
    ["POST", /^\/api\/teacher\/preview$/, (m, body) => ({ blocks: parseBody(body.body) })],

    ["GET", /^\/api\/teacher\/gradebook$/, (m, b, url) => {
      const t = titles();
      const tasks = [...t].map(([key, title]) => ({ key, title }));
      return {
        tasks,
        rows: rows(url.searchParams.get("group") || undefined).map((r) => ({
          id: r.id, name: r.name, groupName: r.groupName, percent: r.percent, avgGrade: r.avgGrade,
          cells: tasks.map((task) => {
            const s = W().subs.filter((x) => x.userId === r.id && x.taskKey === task.key).at(-1);
            return s ? { id: s.id, status: s.status, grade: s.grade } : null;
          }),
        })),
      };
    }],

    ["GET", /^\/api\/notifications$/, () => ({ items: W().notes.slice(0, 50) })],
    ["POST", /^\/api\/notifications\/read$/, () => (W().notes.forEach((n) => (n.isRead = 1)), done())],
    ["GET", /^\/api\/tasks\/([^/]+)$/, (m) => ({ task: taskInfo(decodeURIComponent(m[1])) || fail("Задание не найдено", 404), submissions: [] })],
  ];
}


// ---------- Администратор ----------
export const ADMIN = { id: 101, email: "admin@demo", name: "Администратор", role: "admin", groupId: null };

export const defaultSettings = () => ({
  schoolName: "Школа таджвида «Тартиль»",
  registrationOpen: true,
  sequential: true,
  passScore: 70,
  teacherCode: "",
  contacts: "",
});

export const defaultStaff = () => [
  { id: ADMIN.id, name: ADMIN.name, email: ADMIN.email, role: "admin", blocked: false, lastSeen: Date.now() },
  { id: TEACHER.id, name: TEACHER.name, email: TEACHER.email, role: "teacher", blocked: false, lastSeen: Date.now() - 3600_000 },
  { id: 102, name: "Халид Курбанов", email: "khalid@demo.local", role: "teacher", blocked: false, lastSeen: Date.now() - 3 * DAY },
];

// Для сохранённых раньше демо-данных, где ещё не было настроек
export function upgradeWorld(w) {
  w.settings ||= defaultSettings();
  w.staff ||= defaultStaff();
  return w;
}

export function adminRoutes(ctx) {
  const { fail } = ctx;
  const W = () => ctx.world();
  const done = (out = { ok: true }) => (ctx.save(), out);
  return [
    ["GET", /^\/api\/admin\/settings$/, () => ({ settings: W().settings })],
    ["PATCH", /^\/api\/admin\/settings$/, (m, body) => {
      const s = W().settings;
      if ("schoolName" in body) {
        const name = String(body.schoolName || "").trim();
        if (!name) fail("Заполните поле «Название школы»");
        s.schoolName = name.slice(0, 100);
      }
      if ("contacts" in body) s.contacts = String(body.contacts || "").trim().slice(0, 500);
      if ("teacherCode" in body) s.teacherCode = String(body.teacherCode || "").trim().slice(0, 50);
      if ("registrationOpen" in body) s.registrationOpen = !!body.registrationOpen;
      if ("sequential" in body) s.sequential = !!body.sequential;
      if ("passScore" in body) {
        const n = Number(body.passScore);
        if (!Number.isInteger(n) || n < 0 || n > 100) fail("Проходной балл — от 0 до 100");
        s.passScore = n;
      }
      return done({ settings: s });
    }],
    ["GET", /^\/api\/admin\/staff$/, () => ({
      staff: W().staff.map((t) => ({ ...t, groups: W().groups.filter((g) => g.teacherId === t.id).length })),
    })],
    ["POST", /^\/api\/admin\/staff$/, (m, body) => {
      const name = String(body.name || "").trim();
      const email = String(body.email || "").trim().toLowerCase();
      if (name.length < 2) fail("Имя — минимум 2 символа");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail("Некорректный e-mail");
      if (W().staff.some((t) => t.email === email)) fail("Этот e-mail уже зарегистрирован", 409);
      const id = W().seq++;
      W().staff.push({ id, name, email, role: "teacher", blocked: false, lastSeen: 0 });
      return done({ id, password: "demo-" + Math.random().toString(36).slice(2, 10) });
    }],
    ["PATCH", /^\/api\/admin\/staff\/(\d+)$/, (m, body) => {
      const t = W().staff.find((x) => x.id === Number(m[1])) || fail("Пользователь не найден", 404);
      if (t.id === ADMIN.id) fail("Нельзя менять собственную роль и доступ");
      if ("blocked" in body) t.blocked = !!body.blocked;
      if ("role" in body) {
        if (body.role === "student") W().staff = W().staff.filter((x) => x.id !== t.id);
        else if (["teacher", "admin"].includes(body.role)) t.role = body.role;
      }
      return done();
    }],
  ];
}
