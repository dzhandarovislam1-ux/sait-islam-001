// Сборка курса: встроенные уроки + правки учителя + собственные уроки учителя.
const builtin = ["m1", "m2", "m3", "m4", "m5", "m6", "m7", "m8"].map((m) => require(`../content/${m}.js`));
const reference = require("../content/reference.js");

const makhrajIds = new Set(reference.makharij.map((m) => m.id));

// Простой текстовый формат для уроков, которые пишет учитель:
//   # Заголовок            > Правило            ! Важно            * Совет
//   - пункт списка         ar: арабский | транскрипция | пояснение
//   == арабская строка | примечание              [mouth: halq-aqsa, halq-wasat]
function parseBody(text) {
  const blocks = [];
  const last = () => blocks[blocks.length - 1];
  for (const rawLine of String(text || "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      blocks.push({ t: "gap" });
      continue;
    }
    let m;
    if ((m = line.match(/^#\s*(.+)/))) blocks.push({ t: "h", text: m[1] });
    else if ((m = line.match(/^>\s*(.+)/))) blocks.push({ t: "rule", title: "Правило", text: m[1] });
    else if ((m = line.match(/^!\s*(.+)/))) blocks.push({ t: "warn", text: m[1] });
    else if ((m = line.match(/^\*\s+(.+)/))) blocks.push({ t: "tip", text: m[1] });
    else if ((m = line.match(/^-\s*(.+)/))) {
      if (last()?.t === "list") last().items.push(m[1]);
      else blocks.push({ t: "list", items: [m[1]] });
    } else if ((m = line.match(/^ar:\s*(.+)/i))) {
      const [ar = "", tr = "", note = ""] = m[1].split("|").map((s) => s.trim());
      const item = { ar, tr, note };
      if (last()?.t === "ex") last().items.push(item);
      else blocks.push({ t: "ex", items: [item] });
    } else if ((m = line.match(/^==\s*(.+)/))) {
      const [ar = "", note = ""] = m[1].split("|").map((s) => s.trim());
      blocks.push({ t: "ayah", ar, note });
    } else if ((m = line.match(/^\[mouth:\s*([^\]]+)\]/i))) {
      const ids = m[1].split(",").map((s) => s.trim()).filter((id) => makhrajIds.has(id));
      if (ids.length) blocks.push({ t: "mouth", ids });
    } else if (last()?.t === "p") last().text += " " + line;
    else blocks.push({ t: "p", text: line });
  }
  return blocks.filter((b) => b.t !== "gap");
}

function cleanQuiz(input) {
  if (!Array.isArray(input)) return [];
  const out = [];
  for (const item of input.slice(0, 30)) {
    const text = String(item?.q || "").trim().slice(0, 500);
    const options = (Array.isArray(item?.options) ? item.options : [])
      .map((o) => String(o).trim().slice(0, 300))
      .filter(Boolean)
      .slice(0, 6);
    const answer = Number(item?.answer);
    if (!text || options.length < 2 || !Number.isInteger(answer) || answer < 0 || answer >= options.length) continue;
    out.push({ q: text, options, answer, explain: String(item?.explain || "").trim().slice(0, 500) });
  }
  return out;
}

function customToLesson(row) {
  let quiz = [];
  try {
    quiz = cleanQuiz(JSON.parse(row.quiz));
  } catch {}
  return {
    id: `c${row.id}`,
    custom: true,
    customId: row.id,
    title: row.title,
    minutes: Math.max(3, Math.round(row.body.length / 600)),
    summary: row.summary,
    blocks: parseBody(row.body),
    quiz,
    homework: row.homework.trim() ? { text: row.homework, needAudio: true } : null,
    published: !!row.published,
    raw: { body: row.body, homework: row.homework, quiz, summary: row.summary },
  };
}

// Возвращает курс с учётом правок. all = true — вместе со скрытыми уроками (для учителя).
function build(db, { all = false } = {}) {
  const overrides = new Map(db.all("SELECT * FROM lesson_overrides").map((o) => [o.lesson_id, o]));
  const custom = db.all("SELECT * FROM custom_lessons ORDER BY id");
  const modules = builtin.map((mod) => {
    const lessons = [];
    for (const base of mod.lessons) {
      const o = overrides.get(base.id);
      if (o?.hidden && !all) continue;
      const lesson = { ...base, hidden: !!o?.hidden, teacherNote: o?.teacher_note || "", audioFileId: o?.audio_file_id || null };
      if (o?.homework != null && o.homework.trim()) lesson.homework = { ...(base.homework || { needAudio: true }), text: o.homework, edited: true };
      lessons.push(lesson);
    }
    for (const row of custom) {
      if (row.module_id !== mod.id) continue;
      if (!row.published && !all) continue;
      const lesson = customToLesson(row);
      const o = overrides.get(lesson.id);
      lessons.push({ ...lesson, hidden: !row.published, teacherNote: "", audioFileId: o?.audio_file_id || null });
    }
    return { id: mod.id, title: mod.title, summary: mod.summary, lessons };
  });
  const flat = modules.flatMap((m) => m.lessons.map((l) => ({ ...l, moduleId: m.id, moduleTitle: m.title })));
  return { modules, flat, byId: new Map(flat.map((l) => [l.id, l])) };
}

// Состояние курса для конкретного ученика: что пройдено и что открыто.
function stateFor(db, user, course) {
  const settings = db.settings();
  const staff = user.role !== "student";
  const progress = new Map(db.all("SELECT * FROM progress WHERE user_id = ?", user.id).map((r) => [r.lesson_id, r]));
  const latest = new Map();
  for (const s of db.all("SELECT task_key, status, grade, attempt FROM submissions WHERE user_id = ? ORDER BY id", user.id)) {
    latest.set(s.task_key, s);
  }
  const state = new Map();
  let prevDone = true;
  for (const lesson of course.flat) {
    const pr = progress.get(lesson.id);
    const completed = !!pr?.completed;
    const unlocked = staff || !settings.sequential || prevDone;
    const sub = latest.get(`L:${lesson.id}`);
    state.set(lesson.id, {
      completed,
      unlocked,
      quizBest: pr?.quiz_best ?? null,
      quizTries: pr?.quiz_tries ?? 0,
      hwStatus: lesson.homework ? sub?.status || "none" : null,
      hwGrade: sub?.grade ?? null,
    });
    prevDone = completed;
  }
  return state;
}

function grade(lesson, answers) {
  const result = lesson.quiz.map((item, i) => {
    const given = Number.isInteger(answers?.[i]) ? answers[i] : -1;
    return { correct: given === item.answer, given, answer: item.answer, explain: item.explain || "" };
  });
  const right = result.filter((r) => r.correct).length;
  const score = lesson.quiz.length ? Math.round((right / lesson.quiz.length) * 100) : 100;
  return { result, right, total: lesson.quiz.length, score };
}

// Задание: домашняя работа урока ('L:<id>') или отдельное задание учителя ('A:<id>').
function taskInfo(db, course, key) {
  const [kind, id] = [key.slice(0, 1), key.slice(2)];
  if (key[1] !== ":" || !id) return null;
  if (kind === "L") {
    const lesson = course.byId.get(id);
    if (!lesson?.homework) return null;
    return { key, kind: "lesson", lessonId: id, title: lesson.title, module: lesson.moduleTitle, text: lesson.homework.text, needAudio: lesson.homework.needAudio !== false, dueAt: null, groupId: null };
  }
  if (kind === "A") {
    const a = db.get("SELECT * FROM assignments WHERE id = ?", Number(id));
    if (!a) return null;
    return { key, kind: "assignment", lessonId: null, title: a.title, module: "Задание учителя", text: a.body, needAudio: !!a.need_audio, dueAt: a.due_at, groupId: a.group_id };
  }
  return null;
}

module.exports = { build, stateFor, grade, taskInfo, cleanQuiz, parseBody, reference };
