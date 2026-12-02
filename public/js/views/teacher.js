// Панель учителя: сводка, проверка работ, ученики, журнал.
import { DEMO, h, get, post, patch, state, fmt, fmtLines, toast, fail, modal, confirmBox, count, date, dateTime, ago, shortDate, statusBadge, initials } from "../core.js";

// Журнал в CSV прямо в браузере (в демо нет сервера, который его отдаёт)
function downloadCsv(book) {
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const mark = (c) => (!c ? "" : c.status === "accepted" ? c.grade : c.status === "revision" ? "доработка" : "на проверке");
  const lines = [["Ученик", "Группа", "Прогресс, %", "Средняя оценка", ...book.tasks.map((t) => t.title)].map(esc).join(";")];
  for (const r of book.rows) lines.push([r.name, r.groupName || "", r.percent, r.avgGrade ?? "", ...r.cells.map(mark)].map(esc).join(";"));
  const a = h("a", { href: URL.createObjectURL(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv" })), download: "journal.csv" });
  document.body.append(a);
  a.click();
  a.remove();
}
import { createRecorder } from "../recorder.js";
import { submissionCard } from "./student.js";

const rerender = () => window.dispatchEvent(new HashChangeEvent("hashchange"));
const setQuery = (base, params) => {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
  location.hash = `#/${base}${q.size ? "?" + q : ""}`;
};

async function groupSelect(value, onChange, { none = true, all = "Все группы" } = {}) {
  const { groups } = await get("/api/teacher/groups");
  return h("select", { "aria-label": "Группа", style: "width:auto;min-width:170px", onchange: (e) => onChange(e.target.value) },
    h("option", { value: "" }, all),
    groups.map((g) => h("option", { value: g.id, selected: String(g.id) === String(value) }, g.name)),
    none && h("option", { value: "none", selected: value === "none" }, "Без группы"));
}

// ---------- Сводка ----------
export async function overview() {
  const d = await get("/api/teacher/overview");
  const s = d.stats;
  const maxDay = Math.max(1, ...d.days.map((x) => Math.max(x.lessons, x.works)));
  const maxFunnel = Math.max(1, s.students);
  return h("div.page",
    h("div.page-head", h("div", h("h1", "Сводка"), h("p", "Что происходит в школе сейчас."))),
    h("div.grid.cols-4",
      h("a.card.stat", { href: "#/teacher/review", style: "text-decoration:none;color:inherit" }, h("b", { style: s.pending ? "color:var(--danger)" : "" }, s.pending), h("span", "работ ждут проверки")),
      h("div.card.stat", h("b", s.students), h("span", `${count(s.students, "ученик", "ученика", "учеников")}, активны за неделю: ${s.active7}`)),
      h("div.card.stat", h("b", `${s.avgProgress}%`), h("span", "средний прогресс по курсу")),
      h("div.card.stat", h("b", s.reviewed7), h("span", "работ проверено за неделю"))),

    h("div.split",
      h("div.stack",
        h("div.card",
          h("div.card-head", h("h2", "Ждут проверки"), h("span.spacer"), h("a.btn.sm", { href: "#/teacher/review" }, "Вся очередь")),
          d.pending.length
            ? h("div.list", d.pending.map((p) => h("a.item", { href: `#/teacher/review/${p.id}` }, h("span.avatar", initials(p.name)),
                h("div.item-main", h("b", p.name), h("span", `${p.title}${p.attempt > 1 ? ` · попытка ${p.attempt}` : ""}`)),
                h("span.muted.small.nowrap", ago(p.createdAt)))))
            : h("div.empty", h("b", "Всё проверено"), "Новых работ нет.")),
        h("div.card",
          h("div.card-head", h("h2", "Активность за 14 дней"), h("span.spacer"), h("div.dots", h("span", h("i"), "уроки пройдены"), h("span", h("i.b2"), "работы сданы"))),
          h("div.bars", { role: "img", "aria-label": "График активности" }, d.days.map((x) =>
            h("div", { title: `${shortDate(x.day)}: уроков ${x.lessons}, работ ${x.works}` },
              h("i", { style: `height:${(x.lessons / maxDay) * 100}%` }), h("i.b2", { style: `height:${(x.works / maxDay) * 100}%` })))),
          h("div.bars-x", d.days.map((x, i) => h("span", i % 2 ? "" : shortDate(x.day))))),
        h("div.card",
          h("h2", "Сколько учеников прошли каждый урок"),
          h("p.muted.small", "Резкое падение показывает урок, на котором ученики застревают."),
          h("div.stack-sm", d.funnel.map((f) => h("div.row", { style: "gap:10px;flex-wrap:nowrap" },
            h("span.muted.small.num", { style: "width:22px;text-align:right;flex:none" }, f.n),
            h("div", { style: "flex:1;min-width:0" }, h("div.small", { style: "overflow:hidden;text-overflow:ellipsis;white-space:nowrap" }, f.title), h("div.progress", h("span", { style: `width:${(f.count / maxFunnel) * 100}%` }))),
            h("span.small.num", { style: "width:28px;text-align:right;flex:none" }, f.count)))))),

      h("div.stack",
        h("div.card", h("h3", "Давно не заходили"),
          d.inactive.length
            ? h("div.list", d.inactive.map((u) => h("a.item", { href: `#/teacher/student/${u.id}` }, h("div.item-main", h("b", u.name), h("span", ago(u.lastSeen))), h("span.badge", `${u.percent}%`))))
            : h("p.muted.small", { style: "margin:0" }, "Все ученики заходили на этой неделе.")),
        h("div.card.soft", h("h3", "Школа"),
          h("div.stack-sm.small",
            h("div", `Групп: ${s.groups}`),
            h("div", `Прошли курс полностью: ${s.finished}`),
            h("div.row", { style: "margin-top:6px" }, h("a.btn.sm", { href: "#/teacher/groups" }, "Группы"), h("a.btn.sm", { href: "#/teacher/feed" }, "Объявление"), h("a.btn.sm", { href: "#/teacher/assignments" }, "Задание")))))),
  );
}

// ---------- Очередь работ ----------
export async function queue(params, query) {
  const filters = { status: query.get("status") || "submitted", group: query.get("group") || "", task: query.get("task") || "" };
  const q = new URLSearchParams(Object.entries(filters).filter(([, v]) => v));
  const [data, groupBox] = await Promise.all([
    get(`/api/teacher/submissions?${q}`),
    groupSelect(filters.group, (v) => setQuery("teacher/review", { ...filters, group: v })),
  ]);
  const tabs = [["submitted", "Ждут проверки"], ["revision", "На доработке"], ["accepted", "Принятые"], ["all", "Все"]];
  return h("div.page",
    h("div.page-head", h("div", h("h1", "Проверка работ"), h("p", "Сначала показаны работы, которые ждут дольше всего."))),
    h("div.row",
      h("div.chips", tabs.map(([id, label]) => h("a.chip", { class: filters.status === id ? "active" : "", href: `#/teacher/review?${new URLSearchParams({ ...filters, status: id })}` }, label))),
      h("span.spacer"), groupBox,
      h("select", { "aria-label": "Задание", style: "width:auto;max-width:240px", onchange: (e) => setQuery("teacher/review", { ...filters, task: e.target.value }) },
        h("option", { value: "" }, "Все задания"), data.tasks.map((t) => h("option", { value: t.key, selected: t.key === filters.task }, t.title)))),
    data.items.length
      ? h("div.table-wrap", h("table",
          h("thead", h("tr", h("th", "Ученик"), h("th", "Задание"), h("th", "Сдано"), h("th", "Статус"), h("th", ""))),
          h("tbody", data.items.map((s) => h("tr.link", { onclick: () => (location.hash = `#/teacher/review/${s.id}`) },
            h("td", h("b", s.name), h("div.muted.small", s.groupName || "Без группы")),
            h("td", s.title, s.attempt > 1 && h("div.muted.small", `Попытка ${s.attempt}`)),
            h("td.nowrap", ago(s.createdAt)),
            h("td", statusBadge(s.status, s.grade)),
            h("td", h("a.btn.sm", { href: `#/teacher/review/${s.id}`, onclick: (e) => e.stopPropagation() }, s.status === "submitted" ? "Проверить" : "Открыть")))))))
      : h("div.card.empty", h("b", filters.status === "submitted" ? "Всё проверено" : "Ничего не найдено"), "Измените фильтры или загляните позже."),
  );
}

// ---------- Проверка одной работы ----------
const QUICK = [
  "Буква ح звучит как ه — сожмите середину горла.",
  "Буква ع звучит как хамза.",
  "ص и ط произнесены мягко — поднимите корень языка.",
  "Гунна короче двух харакятов.",
  "Мадд короче, чем нужно. Считайте харакяты.",
  "Калькаля с гласным призвуком — отскок должен быть чистым.",
  "Буквы ث ذ ظ — язык должен выходить между зубами.",
  "Ра раскатистый — нужно одно касание.",
];

export async function review({ id }) {
  const { submission: sub, task } = await get(`/api/submissions/${id}`);
  let grade = sub.grade || null;
  const recorder = createRecorder({ label: "Записать голосовой ответ" });
  const comment = h("textarea", { rows: 4, placeholder: "Что получилось, что исправить", "aria-label": "Комментарий учителя" });
  const grades = h("div.grade-pick", { role: "group", "aria-label": "Оценка" },
    [5, 4, 3, 2, 1].map((g) => h("button", { type: "button", class: grade === g ? "active" : "", onclick: (e) => { grade = g; [...grades.children].forEach((b) => b.classList.toggle("active", b === e.target)); } }, g)));

  const send = async (status, button) => {
    button.disabled = true;
    try {
      const fileId = await recorder.getFile();
      const out = await post(`/api/teacher/submissions/${id}/review`, { status, grade: status === "accepted" ? grade : null, comment: comment.value, fileId });
      toast(status === "accepted" ? "Работа принята" : "Работа возвращена на доработку");
      location.hash = out.nextId ? `#/teacher/review/${out.nextId}` : "#/teacher/review";
    } catch (err) {
      fail(err);
      button.disabled = false;
    }
  };

  const page = h("div.page",
    h("div.crumbs", h("a", { href: "#/teacher/review" }, "Проверка работ"), ` / ${task?.module || ""}`),
    h("div.page-head", h("div", h("h1", task?.title || "Задание удалено"),
      h("p", h("a", { href: `#/teacher/student/${sub.student.id}` }, sub.student.name), ` · ${sub.student.groupName || "без группы"} · сдано ${dateTime(sub.createdAt)}`))),
    h("div.split",
      h("div.stack",
        task && h("details.card.soft", h("summary", { style: "cursor:pointer;font-weight:700" }, "Текст задания"), h("div", { style: "margin-top:10px", html: fmtLines(task.text) })),
        h("div.card", h("h2", "Работа ученика"), submissionCard(sub, { reload: rerender }))),
      h("div.card", { style: "position:sticky;top:16px" },
        h("h2", sub.status === "submitted" ? "Ваше решение" : "Изменить решение"),
        h("div.stack",
          h("div.stack-sm", h("b.small", "Оценка"), grades),
          h("div.stack-sm", h("b.small", "Комментарий"), comment,
            h("details", h("summary.small.muted", { style: "cursor:pointer" }, "Частые замечания"),
              h("div.chips", { style: "margin-top:8px" }, QUICK.map((text) => h("button.chip.small", { type: "button", style: "font-weight:500;text-align:left;border-radius:10px", onclick: () => { comment.value += (comment.value ? "\n" : "") + text; }, html: fmt(text) }))))),
          h("div.stack-sm", h("b.small", "Голосовой ответ"), h("span.muted.small", "Покажите правильное произношение своим голосом — это лучше любого текста."), recorder),
          h("div.row",
            h("button.btn.primary", { type: "button", style: "flex:1", onclick: (e) => send("accepted", e.currentTarget) }, "Принять"),
            h("button.btn.danger", { type: "button", style: "flex:1", onclick: (e) => send("revision", e.currentTarget) }, "На доработку"))))),
  );
  page.cleanup = () => recorder.destroy();
  return page;
}

// ---------- Ученики ----------
export async function students(params, query) {
  const filters = { group: query.get("group") || "", q: query.get("q") || "" };
  const [data, groupBox] = await Promise.all([
    get(`/api/teacher/students?${new URLSearchParams(Object.entries(filters).filter(([, v]) => v))}`),
    groupSelect(filters.group, (v) => setQuery("teacher/students", { ...filters, group: v })),
  ]);
  const search = h("input", { type: "search", placeholder: "Поиск по имени или e-mail", value: filters.q, "aria-label": "Поиск", style: "max-width:300px",
    onkeydown: (e) => e.key === "Enter" && setQuery("teacher/students", { ...filters, q: e.target.value.trim() }) });
  return h("div.page",
    h("div.page-head", h("div", h("h1", "Ученики"), h("p", count(data.students.length, "ученик", "ученика", "учеников")))),
    h("div.row", search, h("button.btn", { type: "button", onclick: () => setQuery("teacher/students", { ...filters, q: search.value.trim() }) }, "Найти"), h("span.spacer"), groupBox),
    data.students.length
      ? h("div.table-wrap", h("table",
          h("thead", h("tr", h("th", "Ученик"), h("th", "Группа"), h("th", "Прогресс"), h("th", "Тесты"), h("th", "Оценка"), h("th", "Был(а) в сети"))),
          h("tbody", data.students.map((u) => h("tr.link", { onclick: () => (location.hash = `#/teacher/student/${u.id}`) },
            h("td", h("a", { href: `#/teacher/student/${u.id}`, style: "font-weight:700;text-decoration:none;color:inherit" }, u.name), u.blocked ? h("span.badge.danger", { style: "margin-left:8px" }, "Заблокирован") : null,
              u.pending > 0 && h("span.badge.warn", { style: "margin-left:8px" }, `${u.pending} на проверке`), h("div.muted.small", u.email)),
            h("td", u.groupName || h("span.muted", "—")),
            h("td", { style: "min-width:150px" }, h("div.small.num", `${u.done} из ${u.total} · ${u.percent}%`), h("div.progress", h("span", { style: `width:${u.percent}%` }))),
            h("td.num", u.avgQuiz != null ? `${u.avgQuiz}%` : "—"),
            h("td.num", u.avgGrade ?? "—"),
            h("td.nowrap.small", ago(u.lastSeen)))))))
      : h("div.card.empty", h("b", "Учеников пока нет"), "Создайте группу и отправьте ученикам её код — они укажут его при регистрации.",
          h("div", { style: "margin-top:14px" }, h("a.btn.primary", { href: "#/teacher/groups" }, "К группам"))),
  );
}

export async function studentCard({ id }) {
  const [{ student: u, lessons, submissions }, { groups }] = await Promise.all([get(`/api/teacher/students/${id}`), get("/api/teacher/groups")]);
  const note = h("textarea", { rows: 4, placeholder: "Например: трудности с буквой ض, занимается по вечерам", "aria-label": "Заметка" }, u.note);
  const save = async (body, message) => {
    try {
      await patch(`/api/teacher/students/${id}`, body);
      toast(message);
    } catch (err) {
      fail(err);
    }
  };
  return h("div.page",
    h("div.crumbs", h("a", { href: "#/teacher/students" }, "Ученики")),
    h("div.page-head", h("span.avatar", { style: "width:56px;height:56px;font-size:1.2rem" }, initials(u.name)),
      h("div", h("h1", u.name), h("p", `${u.email} · в школе с ${date(u.createdAt)} · ${ago(u.lastSeen)}`)), h("span.spacer"), u.blocked ? h("span.badge.danger", "Заблокирован") : null),
    h("div.grid.cols-4",
      h("div.card.flat.stat", h("b", `${u.percent}%`), h("span", `пройдено ${u.done} из ${u.total}`)),
      h("div.card.flat.stat", h("b", u.avgQuiz != null ? `${u.avgQuiz}%` : "—"), h("span", "средний результат тестов")),
      h("div.card.flat.stat", h("b", u.avgGrade ?? "—"), h("span", "средняя оценка за работы")),
      h("div.card.flat.stat", h("b", u.pending), h("span", "работ на проверке"))),
    h("div.split",
      h("div.stack",
        h("div.card", h("h2", "Работы"),
          submissions.length
            ? h("div.list", submissions.map((s) => h("a.item", { href: `#/teacher/review/${s.id}` }, h("div.item-main", h("b", s.title), h("span", `${dateTime(s.createdAt)}${s.attempt > 1 ? ` · попытка ${s.attempt}` : ""}`)), statusBadge(s.status, s.grade))))
            : h("p.muted", { style: "margin:0" }, "Ученик ещё не сдавал работы.")),
        h("div.card", h("h2", "Уроки"),
          h("div.table-wrap", h("table", h("thead", h("tr", h("th", "№"), h("th", "Урок"), h("th", "Тест"), h("th", "Попыток"), h("th", "Домашняя"))),
            h("tbody", lessons.map((l) => h("tr",
              h("td.num", l.n),
              h("td", l.completed ? h("span", { style: "color:var(--ok);font-weight:700" }, "✓ ") : null, l.title),
              h("td.num", l.quizBest != null ? `${l.quizBest}%` : "—"),
              h("td.num", l.quizTries || "—"),
              h("td", l.hwStatus && l.hwStatus !== "none" ? statusBadge(l.hwStatus, l.hwGrade) : h("span.muted", "—"))))))))),
      h("div.stack",
        h("div.card", h("h3", "Группа"),
          h("select", { "aria-label": "Группа ученика", onchange: (e) => save({ groupId: e.target.value || null }, "Группа изменена") },
            h("option", { value: "" }, "Без группы"), groups.map((g) => h("option", { value: g.id, selected: g.id === u.groupId }, g.name)))),
        h("div.card", h("h3", "Заметка учителя"), h("p.muted.small", "Видна только учителям."), note,
          h("div.row", { style: "margin-top:10px" }, h("span.spacer"), h("button.btn.sm.primary", { type: "button", onclick: () => save({ note: note.value }, "Заметка сохранена") }, "Сохранить"))),
        h("div.card", h("h3", "Доступ"),
          h("div.stack-sm",
            h("button.btn", { type: "button", onclick: async () => {
              if (!(await confirmBox("Сбросить пароль?", "Ученик выйдет со всех устройств. Вы получите временный пароль, который нужно передать ученику.", "Сбросить"))) return;
              try {
                const out = await post(`/api/teacher/students/${id}/reset-password`);
                modal("Временный пароль", h("div.stack", h("p", "Передайте ученику этот пароль. При входе он должен будет сменить его."), h("div.center", h("span.code", out.password)), h("p.muted.small", "Пароль показывается один раз.")));
              } catch (err) { fail(err); }
            } }, "Сбросить пароль"),
            h("button.btn.danger", { type: "button", onclick: async () => {
              if (!u.blocked && !(await confirmBox("Заблокировать ученика?", "Он не сможет входить в школу. Его работы и прогресс сохранятся.", "Заблокировать", true))) return;
              await save({ blocked: !u.blocked }, u.blocked ? "Доступ восстановлен" : "Ученик заблокирован");
              rerender();
            } }, u.blocked ? "Разблокировать" : "Заблокировать"))))),
  );
}

// ---------- Журнал ----------
export async function journal(params, query) {
  const group = query.get("group") || "";
  const [book, groupBox] = await Promise.all([
    get(`/api/teacher/gradebook${group ? `?group=${group}` : ""}`),
    groupSelect(group, (v) => setQuery("teacher/journal", { group: v })),
  ]);
  const cell = (c) => {
    if (!c) return h("td", h("span.muted", "·"));
    const text = c.status === "accepted" ? c.grade : c.status === "revision" ? "↺" : "?";
    const title = c.status === "accepted" ? `Принято, оценка ${c.grade}` : c.status === "revision" ? "На доработке" : "Ждёт проверки";
    return h("td", h("a", { href: `#/teacher/review/${c.id}`, title, class: c.status === "accepted" ? `cell-${c.grade}` : "", style: c.status === "submitted" ? "color:var(--warn)" : c.status === "revision" ? "color:var(--danger)" : "" }, text));
  };
  return h("div.page", { style: "max-width:none" },
    h("div.page-head", h("div", h("h1", "Журнал"), h("p", "Оценки за домашние работы. Нажмите на клетку, чтобы открыть работу."))),
    h("div.row", groupBox, h("span.spacer"),
      h("div.dots", h("span", h("b", "5"), " оценка"), h("span", h("b", { style: "color:var(--warn)" }, "?"), " ждёт проверки"), h("span", h("b", { style: "color:var(--danger)" }, "↺"), " на доработке")),
      DEMO
        ? h("button.btn", { type: "button", onclick: () => downloadCsv(book) }, "Скачать для Excel")
        : h("a.btn", { href: `/api/teacher/gradebook.csv${group ? `?group=${group}` : ""}`, download: "journal.csv" }, "Скачать для Excel")),
    book.rows.length
      ? h("div.table-wrap", h("table.gb",
          h("thead", h("tr", h("th", "Ученик"), h("th", "Ср."), book.tasks.map((t) => h("th.rot", { title: t.title }, h("span", t.title))))),
          h("tbody", book.rows.map((r) => h("tr",
            h("td", h("a", { href: `#/teacher/student/${r.id}`, style: "color:inherit" }, r.name), h("div.muted.small", { style: "font-weight:400" }, `${r.groupName || "Без группы"} · ${r.percent}%`)),
            h("td.num", h("b", r.avgGrade ?? "—")),
            r.cells.map(cell))))))
      : h("div.card.empty", h("b", "В журнале пока пусто"), "Здесь появятся ученики и их оценки."),
  );
}

export { groupSelect, rerender };
