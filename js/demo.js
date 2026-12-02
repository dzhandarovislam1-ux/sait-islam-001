// Демо-режим для GitHub Pages: сервера нет, поэтому «API» работает прямо в браузере.
// Курс берётся из demo-data.json, прогресс ученика хранится в localStorage.

import { TEACHER, ADMIN, AUDIO_ID, demoAudioUrl, createWorld, upgradeWorld, teacherRoutes, adminRoutes } from "./demo-teacher.js";

const KEY = "tajwid-demo-v1";
const DAY = 864e5;
let data = null;
const files = new Map(); // id → blob URL (живут до перезагрузки страницы)

class DemoError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
const fail = (m, s) => {
  throw new DemoError(m, s);
};

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}
let db = load();
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {}
};
// Сбрасывает данные ученика, но сохраняет условную школу учителя
const reset = () => {
  db = { user: null, student: null, progress: {}, subs: [], notes: [], seq: 1, world: db.world };
  save();
};
const isTeacher = () => db.user?.role === "teacher" || db.user?.role === "admin";
const isAdmin = () => db.user?.role === "admin";
const S = () => db.world.settings;
if (!db.progress) reset();

const flat = () => data.modules.flatMap((m) => m.lessons.map((l) => ({ ...l, moduleId: m.id, moduleTitle: m.title })));
const byId = (id) => flat().find((l) => l.id === id);
const ASSIGNMENT = {
  key: "A:1",
  title: "Сура «Аль-Аср»",
  text: "Запишите суру целиком в медленном темпе:\n\nوَٱلْعَصْرِ\nإِنَّ ٱلْإِنسَٰنَ لَفِى خُسْرٍ\nإِلَّا ٱلَّذِينَ ءَامَنُوا۟ وَعَمِلُوا۟ ٱلصَّٰلِحَٰتِ وَتَوَاصَوْا۟ بِٱلْحَقِّ وَتَوَاصَوْا۟ بِٱلصَّبْرِ",
};

function stateMap() {
  const out = new Map();
  let prevDone = true;
  for (const l of flat()) {
    const p = db.progress[l.id] || {};
    const last = latest(`L:${l.id}`);
    out.set(l.id, {
      completed: !!p.completed,
      unlocked: prevDone || isTeacher() || !S().sequential,
      quizBest: p.quizBest ?? null,
      quizTries: p.quizTries || 0,
      hwStatus: l.homework ? last?.status || "none" : null,
      hwGrade: last?.grade ?? null,
    });
    prevDone = !!p.completed;
  }
  return out;
}
const latest = (key) => db.subs.filter((s) => s.taskKey === key).at(-1);

function taskInfo(key) {
  if (key === ASSIGNMENT.key) return { key, kind: "assignment", lessonId: null, title: ASSIGNMENT.title, module: "Задание учителя", text: ASSIGNMENT.text, needAudio: true, dueAt: Date.now() + 5 * DAY, groupId: null };
  const l = key.startsWith("L:") && byId(key.slice(2));
  if (!l?.homework) return null;
  return { key, kind: "lesson", lessonId: l.id, title: l.title, module: l.moduleTitle, text: l.homework.text, needAudio: l.homework.needAudio !== false, dueAt: null, groupId: null };
}

const subView = (s) => ({ ...s, fileMime: s.fileId ? "audio/" : null, comments: s.comments.map((c) => ({ ...c, fileMime: null })) });

function notify(text, link) {
  db.notes.unshift({ id: db.seq++, text, link, isRead: 0, createdAt: Date.now() });
}

// Через несколько секунд после сдачи «учитель» проверяет работу
function scheduleReview(id) {
  setTimeout(() => {
    const s = db.subs.find((x) => x.id === id);
    if (!s || s.status !== "submitted") return;
    s.status = "accepted";
    s.grade = 5;
    s.reviewer = "Учитель (демо)";
    s.reviewedAt = Date.now();
    s.comments.push({ id: db.seq++, body: "Это демо-версия школы. В настоящей школе здесь будет разбор вашего чтения от учителя: оценка, комментарий и голосовой ответ.", fileId: null, createdAt: Date.now(), name: "Учитель (демо)", role: "teacher", userId: 0 });
    notify(`Работа «${taskInfo(s.taskKey)?.title || "Задание"}» принята, оценка 5`, `#/task/${encodeURIComponent(s.taskKey)}`);
    save();
  }, 8000);
}

const routes = [
  ["GET", /^\/api\/meta$/, () => ({ ...data.meta, school: S().schoolName, contacts: S().contacts, registrationOpen: S().registrationOpen })],
  ["GET", /^\/api\/reference$/, () => data.reference],
  ["GET", /^\/api\/me$/, () => {
    if (!db.user) return { user: null, school: S().schoolName };
    const notes = isTeacher() ? db.world.notes : db.notes;
    const pending = isTeacher() ? db.world.subs.filter((s) => s.status === "submitted").length : 0;
    return { user: { ...db.user, group: null, mustChange: false }, unread: notes.filter((n) => !n.isRead).length, pending, school: S().schoolName };
  }],
  ["POST", /^\/api\/auth\/demo-teacher$/, () => ((db.user = { ...TEACHER, createdAt: Date.now() - 40 * DAY }), save(), { user: db.user })],
  ["POST", /^\/api\/auth\/demo-admin$/, () => ((db.user = { ...ADMIN, createdAt: Date.now() - 60 * DAY }), save(), { user: db.user })],
  ["POST", /^\/api\/auth\/(register|login)$/, (m, body) => {
    if (body.teacherCode) fail("В демо-версии учитель входит кнопкой «Войти как учитель (демо)»", 403);
    if (m[1] === "register" && !S().registrationOpen) fail("Регистрация закрыта администратором. В демо её можно открыть: «Войти как администратор» → «Настройки школы».", 403);
    const email = String(body.email || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail("Введите e-mail — подойдёт любой, например demo@mail.ru");
    if (String(body.password || "").length < 8) fail("Пароль — не короче 8 символов (подойдёт любой)");
    if (db.student && db.student.email !== email.toLowerCase()) reset();
    db.student = db.user = { id: 1, email: email.toLowerCase(), name: String(body.name || "").trim() || db.student?.name || "Гость", role: "student", groupId: null, createdAt: db.student?.createdAt || Date.now() };
    if (!db.notes.length) notify("Добро пожаловать! Это демо-версия: прогресс хранится только в вашем браузере.", "#/dashboard");
    save();
    return { user: db.user };
  }],
  ["POST", /^\/api\/auth\/logout$/, () => ((db.user = null), save(), { ok: true })],
  ["PATCH", /^\/api\/me$/, (m, body) => {
    if (isTeacher()) fail("В демо-версии профиль учителя и администратора не меняется");
    db.user.name = db.student.name = String(body.name || "").trim() || db.user.name;
    save();
    return { ok: true };
  }],
  ["POST", /^\/api\/me\/password$/, () => ({ ok: true })],
  ["POST", /^\/api\/me\/group$/, () => fail("В демо-версии групп нет")],

  ["GET", /^\/api\/course$/, () => {
    const st = stateMap();
    const list = flat();
    const next = list.find((l) => !st.get(l.id).completed && st.get(l.id).unlocked);
    return {
      modules: data.modules.map((m) => ({ id: m.id, title: m.title, summary: m.summary, lessons: m.lessons.map((l) => ({ id: l.id, title: l.title, minutes: l.minutes, summary: l.summary, hasQuiz: l.quiz.length > 0, hasHomework: !!l.homework, hidden: false, custom: false, ...st.get(l.id) })) })),
      total: list.length,
      done: list.filter((l) => st.get(l.id).completed).length,
      nextId: next?.id || null,
    };
  }],
  ["GET", /^\/api\/lessons\/([\w-]+)$/, (m) => {
    const list = flat();
    const i = list.findIndex((l) => l.id === m[1]);
    if (i < 0) fail("Урок не найден", 404);
    const st = stateMap();
    if (!st.get(m[1]).unlocked) fail("Сначала пройдите предыдущий урок", 403);
    const l = list[i];
    const nav = (x) => x && { id: x.id, title: x.title, unlocked: st.get(x.id).unlocked };
    return {
      id: l.id, title: l.title, module: l.moduleTitle, index: i + 1, total: list.length, minutes: l.minutes, summary: l.summary, blocks: l.blocks,
      teacherNote: "", audioFileId: null, quiz: l.quiz.map((q) => ({ q: q.q, options: q.options })),
      homework: l.homework && { key: `L:${l.id}`, text: l.homework.text, needAudio: l.homework.needAudio !== false },
      state: st.get(l.id), passScore: S().passScore, prev: nav(list[i - 1]), next: nav(list[i + 1]),
    };
  }],
  ["POST", /^\/api\/lessons\/([\w-]+)\/quiz$/, (m, body) => {
    const l = byId(m[1]);
    if (!l?.quiz.length) fail("Тест не найден", 404);
    const result = l.quiz.map((q, i) => ({ correct: body.answers?.[i] === q.answer, given: body.answers?.[i] ?? -1, answer: q.answer, explain: q.explain || "" }));
    const right = result.filter((r) => r.correct).length;
    const score = Math.round((right / l.quiz.length) * 100);
    const passed = score >= S().passScore;
    if (isTeacher()) return { result, right, total: l.quiz.length, score, passed, passScore: S().passScore };
    const p = (db.progress[l.id] ||= {});
    p.quizTries = (p.quizTries || 0) + 1;
    p.quizBest = Math.max(p.quizBest || 0, score);
    if (passed && !p.completed) Object.assign(p, { completed: true, completedAt: Date.now() });
    save();
    return { result, right, total: l.quiz.length, score, passed, passScore: S().passScore };
  }],
  ["POST", /^\/api\/lessons\/([\w-]+)\/complete$/, (m) => {
    db.progress[m[1]] = { ...(db.progress[m[1]] || {}), completed: true, completedAt: Date.now() };
    save();
    return { ok: true };
  }],

  ["GET", /^\/api\/trainer/, (m, body, url) => {
    const st = stateMap();
    let pool = flat().filter((l) => l.quiz.length && st.get(l.id).completed);
    if (!pool.length) pool = flat().filter((l) => l.quiz.length && st.get(l.id).unlocked);
    const qs = pool.flatMap((l) => l.quiz.map((q) => ({ ...q, lesson: l.title, lessonId: l.id }))).sort(() => Math.random() - 0.5);
    return { questions: qs.slice(0, Number(url.searchParams.get("n")) || 10) };
  }],

  ["GET", /^\/api\/tasks$/, () => {
    const st = stateMap();
    const row = (key, title, module, extra = {}) => {
      const s = latest(key);
      return { key, title, module, status: s?.status || "none", grade: s?.grade ?? null, attempt: s?.attempt || 0, updatedAt: s?.reviewedAt || s?.createdAt || null, ...extra };
    };
    return {
      tasks: [
        row(ASSIGNMENT.key, ASSIGNMENT.title, "Задание учителя", { dueAt: Date.now() + 5 * DAY, extra: true }),
        ...flat().filter((l) => l.homework).map((l) => row(`L:${l.id}`, l.title, l.moduleTitle, { lessonId: l.id, locked: !st.get(l.id).unlocked })),
      ],
    };
  }],
  ["GET", /^\/api\/tasks\/([^/]+)$/, (m) => {
    const task = taskInfo(decodeURIComponent(m[1]));
    if (!task) fail("Задание не найдено", 404);
    return { task, submissions: db.subs.filter((s) => s.taskKey === task.key).reverse().map(subView) };
  }],
  ["POST", /^\/api\/tasks\/([^/]+)\/submit$/, (m, body) => {
    const task = taskInfo(decodeURIComponent(m[1]));
    if (!task) fail("Задание не найдено", 404);
    if (task.lessonId && !stateMap().get(task.lessonId).unlocked) fail("Урок ещё закрыт", 403);
    const text = String(body.text || "").trim();
    if (!text && !body.fileId) fail("Добавьте запись или текст ответа");
    if (task.needAudio && !body.fileId) fail("К этому заданию нужно приложить аудиозапись");
    const last = latest(task.key);
    if (last?.status === "accepted") fail("Задание уже принято учителем");
    let s = last;
    if (last?.status === "submitted") Object.assign(last, { body: text, fileId: body.fileId || null, createdAt: Date.now() });
    else {
      s = { id: db.seq++, taskKey: task.key, attempt: (last?.attempt || 0) + 1, body: text, fileId: body.fileId || null, status: "submitted", grade: null, createdAt: Date.now(), reviewedAt: null, reviewer: null, comments: [] };
      db.subs.push(s);
    }
    scheduleReview(s.id);
    save();
    return { submission: subView(s) };
  }],
  ["GET", /^\/api\/submissions\/(\d+)$/, (m) => {
    const s = db.subs.find((x) => x.id === Number(m[1]));
    if (!s) fail("Работа не найдена", 404);
    return { submission: subView(s), task: taskInfo(s.taskKey) };
  }],
  ["POST", /^\/api\/submissions\/(\d+)\/comments$/, (m, body) => {
    const s = db.subs.find((x) => x.id === Number(m[1]));
    if (!s) fail("Работа не найдена", 404);
    s.comments.push({ id: db.seq++, body: String(body.text || "").trim(), fileId: null, createdAt: Date.now(), name: db.user.name, role: "student", userId: 1 });
    save();
    return { submission: subView(s) };
  }],

  ["GET", /^\/api\/notifications$/, () => ({ items: db.notes.slice(0, 50) })],
  ["POST", /^\/api\/notifications\/read$/, () => (db.notes.forEach((n) => (n.isRead = 1)), save(), { ok: true })],
  ["GET", /^\/api\/feed$/, () => ({
    announcements: [{ id: 1, title: "Добро пожаловать в демо-версию", body: "Здесь можно пройти уроки, тесты и записать домашнее задание. Прогресс сохраняется только в вашем браузере.", createdAt: Date.now() - DAY, teacher: "Школа «Тартиль»", groupName: null }],
    events: [{ id: 1, title: "Живой урок: буквы горла", startsAt: Date.now() + 2 * DAY, link: "", note: "Пример занятия в расписании", groupName: null }],
  })],
  ["GET", /^\/api\/certificate$/, () => {
    const st = stateMap();
    const list = flat();
    const left = list.filter((l) => !st.get(l.id).completed).length;
    if (left) return { ready: false, left };
    const scores = Object.values(db.progress).map((p) => p.quizBest).filter((v) => v != null);
    return { ready: true, name: db.user.name, school: S().schoolName, date: Math.max(...Object.values(db.progress).map((p) => p.completedAt || 0)), lessons: list.length, score: Math.round(scores.reduce((a, b) => a + b, 0) / (scores.length || 1)) };
  }],
];

let teacher = null;
export async function demoApi(method, path, body = {}) {
  if (!data) {
    data = await (await fetch(new URL("../demo-data.json", import.meta.url))).json();
    if (!db.world) db.world = createWorld(flat());
    upgradeWorld(db.world);
    save();
    files.set(AUDIO_ID, demoAudioUrl());
    const ctx = { world: () => db.world, flat, modules: () => data.modules, save, fail };
    teacher = [...adminRoutes(ctx), ...teacherRoutes(ctx)];
  }
  const url = new URL(path, location.href);
  if (url.pathname.startsWith("/api/teacher/") && !isTeacher()) fail("Доступно только учителю", 403);
  if (url.pathname.startsWith("/api/admin/") && !isAdmin()) fail("Доступно только администратору", 403);
  for (const [m, re, fn] of isTeacher() ? [...teacher, ...routes] : routes) {
    const match = url.pathname.match(re);
    if (match && m === method) {
      if (!/^\/api\/(meta|reference|me|auth\/)/.test(url.pathname) && !db.user) fail("Войдите в аккаунт", 401);
      return structuredClone(fn(match, body, url));
    }
  }
  fail("В демо-версии этот раздел недоступен", 404);
}

export function demoUpload(blob) {
  const id = Math.random().toString(16).slice(2).padEnd(32, "0").slice(0, 32);
  files.set(id, URL.createObjectURL(blob));
  return { id, mime: blob.type, size: blob.size };
}

export const demoFileUrl = (id) => files.get(id) || "";
