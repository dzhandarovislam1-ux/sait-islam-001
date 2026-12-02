// Проверка основных сценариев: регистрация, уроки, тест, домашняя работа, проверка учителем.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

process.env.ADMIN_EMAIL = "admin@test.local";
process.env.ADMIN_PASSWORD = "admin-password-1";
const { createApp } = require("../server");

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "tajwid-test-"));
let app, base;

function client() {
  let cookie = "";
  return async function call(method, url, body, { raw, type } = {}) {
    const headers = { "X-Requested-With": "tajwid" };
    if (cookie) headers.Cookie = cookie;
    let payload;
    if (raw) {
      headers["Content-Type"] = type;
      payload = raw;
    } else if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      payload = JSON.stringify(body);
    }
    const res = await fetch(base + url, { method, headers, body: payload });
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    const text = await res.text();
    let data = text;
    try {
      data = JSON.parse(text);
    } catch {}
    return { status: res.status, data, headers: res.headers };
  };
}

test.before(async () => {
  app = createApp({ dataDir, quiet: true });
  await new Promise((r) => app.server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${app.server.address().port}`;
});
test.after(async () => {
  await app.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const admin = client();
const student = client();
const other = client();
let groupCode, submissionId, fileId;

test("публичная информация и статика", async () => {
  const meta = await client()("GET", "/api/meta");
  assert.equal(meta.status, 200);
  assert.equal(meta.data.modules.length, 8);
  assert.ok(meta.data.totals.lessons >= 30);
  const page = await fetch(base + "/");
  assert.equal(page.status, 200);
  assert.match(page.headers.get("content-security-policy"), /default-src 'self'/);
  assert.equal((await fetch(base + "/../server.js")).status, 404);
  assert.equal((await fetch(base + "/%2e%2e/package.json")).status, 404);
});

test("курс закрыт без входа, запросы без заголовка отклоняются", async () => {
  assert.equal((await client()("GET", "/api/course")).status, 401);
  const res = await fetch(base + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  assert.equal(res.status, 403);
});

test("администратор создаёт группу", async () => {
  assert.equal((await admin("POST", "/api/auth/login", { email: "admin@test.local", password: "wrong" })).status, 401);
  const login = await admin("POST", "/api/auth/login", { email: "admin@test.local", password: "admin-password-1" });
  assert.equal(login.data.user.role, "admin");
  const group = await admin("POST", "/api/teacher/groups", { name: "Группа А" });
  assert.equal(group.status, 200);
  groupCode = group.data.code;
  assert.match(groupCode, /^[A-Z2-9]{6}$/);
});

test("регистрация ученика", async () => {
  assert.equal((await student("POST", "/api/auth/register", { name: "Али", email: "ali@test.local", password: "short" })).status, 400);
  assert.equal((await student("POST", "/api/auth/register", { name: "Али", email: "ali@test.local", password: "password-1", groupCode: "NOPE00" })).status, 400);
  const ok = await student("POST", "/api/auth/register", { name: "Али", email: "ali@test.local", password: "password-1", groupCode });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.user.role, "student");
  assert.equal((await other("POST", "/api/auth/register", { name: "Али", email: "ali@test.local", password: "password-1" })).status, 409);
  // Код учителя не задан — стать учителем через регистрацию нельзя
  assert.equal((await other("POST", "/api/auth/register", { name: "Хитрец", email: "x@test.local", password: "password-1", teacherCode: "anything" })).status, 403);
  await other("POST", "/api/auth/register", { name: "Умар", email: "umar@test.local", password: "password-1" });
  const me = await student("GET", "/api/me");
  assert.equal(me.data.user.group.name, "Группа А");
});

test("ученику недоступна панель учителя", async () => {
  assert.equal((await student("GET", "/api/teacher/overview")).status, 403);
  assert.equal((await student("GET", "/api/admin/settings")).status, 403);
  assert.equal((await student("POST", "/api/teacher/groups", { name: "X" })).status, 403);
});

test("уроки открываются по порядку, тест проверяется на сервере", async () => {
  const course = await student("GET", "/api/course");
  const [first, second] = course.data.modules[0].lessons;
  assert.equal(first.unlocked, true);
  assert.equal(second.unlocked, false);
  assert.equal((await student("GET", `/api/lessons/${second.id}`)).status, 403);

  const lesson = await student("GET", `/api/lessons/${first.id}`);
  assert.equal(lesson.status, 200);
  assert.ok(lesson.data.blocks.length > 5);
  assert.equal(lesson.data.quiz[0].answer, undefined, "правильные ответы не уходят клиенту");

  const wrong = await student("POST", `/api/lessons/${first.id}/quiz`, { answers: [0, 0, 0, 0, 0] });
  assert.equal(wrong.data.passed, false);
  const right = await student("POST", `/api/lessons/${first.id}/quiz`, { answers: wrong.data.result.map((r) => r.answer) });
  assert.equal(right.data.score, 100);
  assert.equal(right.data.passed, true);

  const after = await student("GET", "/api/course");
  assert.equal(after.data.done, 1);
  assert.equal(after.data.modules[0].lessons[1].unlocked, true);
  assert.equal(after.data.modules[0].lessons[0].quizBest, 100);
});

test("загрузка аудио и сдача домашней работы", async () => {
  assert.equal((await student("POST", "/api/upload", undefined, { raw: "<script>", type: "text/html" })).status, 400);
  const up = await student("POST", "/api/upload", undefined, { raw: Buffer.from("fake-audio-data-0123456789"), type: "audio/webm;codecs=opus" });
  assert.equal(up.status, 200);
  fileId = up.data.id;

  // Аудио обязательно
  assert.equal((await student("POST", "/api/tasks/L%3Am1-l1/submit", { text: "Читаю два года" })).status, 400);
  // Чужой файл приложить нельзя
  assert.equal((await other("POST", "/api/tasks/L%3Am1-l1/submit", { text: "x", fileId })).status, 400);

  const sub = await student("POST", "/api/tasks/L%3Am1-l1/submit", { text: "Читаю два года", fileId });
  assert.equal(sub.status, 200);
  submissionId = sub.data.submission.id;
  assert.equal(sub.data.submission.status, "submitted");

  // Файл виден владельцу и учителю, но не другому ученику
  const mine = await student("GET", `/api/files/${fileId}`);
  assert.equal(mine.status, 200);
  assert.equal(mine.headers.get("content-type"), "audio/webm");
  assert.equal((await other("GET", `/api/files/${fileId}`)).status, 404);
  assert.equal((await admin("GET", `/api/files/${fileId}`)).status, 200);
  const res = await fetch(`${base}/api/files/${fileId}`, { headers: { Range: "bytes=0-3", Cookie: "" } });
  assert.equal(res.status, 401);

  assert.equal((await other("GET", `/api/submissions/${submissionId}`)).status, 404);
  // Закрытый урок — сдать работу нельзя
  assert.equal((await student("POST", "/api/tasks/L%3Am8-l3/submit", { text: "x", fileId })).status, 403);
});

test("учитель проверяет работу, ученик получает уведомление", async () => {
  const queue = await admin("GET", "/api/teacher/submissions");
  assert.equal(queue.data.items.length, 1);
  assert.equal(queue.data.items[0].name, "Али");
  assert.equal((await admin("GET", "/api/me")).data.unread, 1);

  assert.equal((await admin("POST", `/api/teacher/submissions/${submissionId}/review`, { status: "accepted" })).status, 400);
  assert.equal((await admin("POST", `/api/teacher/submissions/${submissionId}/review`, { status: "revision", comment: "" })).status, 400);
  const back = await admin("POST", `/api/teacher/submissions/${submissionId}/review`, { status: "revision", comment: "Буква ح звучит как ه" });
  assert.equal(back.data.submission.status, "revision");

  const task = await student("GET", "/api/tasks/L%3Am1-l1");
  assert.equal(task.data.submissions[0].comments[0].body, "Буква ح звучит как ه");
  assert.equal((await student("GET", "/api/me")).data.unread, 1);

  const again = await student("POST", "/api/tasks/L%3Am1-l1/submit", { text: "Исправил", fileId });
  assert.equal(again.data.submission.attempt, 2);
  const done = await admin("POST", `/api/teacher/submissions/${again.data.submission.id}/review`, { status: "accepted", grade: 5, comment: "Отлично" });
  assert.equal(done.data.submission.grade, 5);
  assert.equal((await student("POST", "/api/tasks/L%3Am1-l1/submit", { text: "Ещё раз", fileId })).status, 400);
});

test("задания, объявления, журнал и настройки", async () => {
  const a = await admin("POST", "/api/teacher/assignments", { title: "Сура Аль-Аср", body: "Запишите суру", needAudio: true, groupId: null });
  assert.equal(a.status, 200);
  const tasks = await student("GET", "/api/tasks");
  assert.equal(tasks.data.tasks[0].key, `A:${a.data.id}`);

  await admin("POST", "/api/teacher/announcements", { title: "Занятие", body: "В субботу", groupId: null });
  await admin("POST", "/api/teacher/events", { title: "Живой урок", startsAt: Date.now() + 864e5, link: "https://example.com/room" });
  assert.equal((await admin("POST", "/api/teacher/events", { title: "Плохая ссылка", startsAt: Date.now() + 864e5, link: "javascript:alert(1)" })).status, 400);
  const feed = await student("GET", "/api/feed");
  assert.equal(feed.data.announcements.length, 1);
  assert.equal(feed.data.events.length, 1);

  const book = await admin("GET", "/api/teacher/gradebook");
  const ali = book.data.rows.find((r) => r.name === "Али");
  assert.equal(ali.cells.find(Boolean).grade, 5);
  const csv = await admin("GET", "/api/teacher/gradebook.csv");
  assert.match(csv.data, /Али/);

  const overview = await admin("GET", "/api/teacher/overview");
  assert.equal(overview.data.stats.students, 2);

  // Свой урок учителя
  const custom = await admin("POST", "/api/teacher/custom-lessons", {
    moduleId: "m1", title: "Дополнительный урок", body: "# Тема\nТекст урока\n- раз\n- два\nar: قُلْ | куль | пример",
    homework: "Прочитайте", quiz: [{ q: "Вопрос?", options: ["да", "нет"], answer: 0 }, { q: "", options: [] }],
  });
  assert.equal(custom.status, 200);
  const lessons = await admin("GET", "/api/teacher/lessons");
  const added = lessons.data.modules[0].lessons.find((l) => l.id === custom.data.id);
  assert.equal(added.quiz, 1, "некорректный вопрос отброшен");

  // Отключаем последовательное открытие
  const set = await admin("PATCH", "/api/admin/settings", { sequential: false, passScore: 80 });
  assert.equal(set.data.settings.sequential, false);
  assert.equal((await student("GET", "/api/lessons/m8-l3")).status, 200);
});

test("сброс пароля и блокировка", async () => {
  const students = await admin("GET", "/api/teacher/students?q=Умар");
  const id = students.data.students[0].id;
  const reset = await admin("POST", `/api/teacher/students/${id}/reset-password`);
  assert.ok(reset.data.password.length >= 10);
  assert.equal((await other("GET", "/api/course")).status, 401, "старые сессии сброшены");
  const login = await other("POST", "/api/auth/login", { email: "umar@test.local", password: reset.data.password });
  assert.equal(login.data.user.mustChange, true);
  await admin("PATCH", `/api/teacher/students/${id}`, { blocked: true });
  assert.equal((await other("GET", "/api/course")).status, 401);
  assert.equal((await other("POST", "/api/auth/login", { email: "umar@test.local", password: reset.data.password })).status, 403);
});

test("справочник: 17 махраджей и 29 букв", async () => {
  const ref = await student("GET", "/api/reference");
  assert.equal(ref.data.makharij.length, 17);
  assert.equal(ref.data.letters.length, 29);
  const known = new Set(ref.data.makharij.map((m) => m.id));
  for (const l of ref.data.letters) assert.ok(known.has(l.makhraj), l.ch);
  const ta = ref.data.letters.find((l) => l.ch === "ط");
  assert.deepEqual(ta.sifat.slice(0, 5), ["jahr", "shidda", "istila", "itbaq", "ismat"]);
});
