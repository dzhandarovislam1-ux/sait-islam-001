// Панель учителя: группы, задания, объявления, расписание, уроки, настройки школы.
import { h, get, post, patch, del, state, fmt, fmtLines, toast, fail, modal, confirmBox, form, count, date, dateTime, dayTime, ago, refreshMe } from "../core.js";
import { renderBlocks } from "../blocks.js";
import { createRecorder, filePlayer } from "../recorder.js";
import { rerender } from "./teacher.js";

const act = async (fn, message) => {
  try {
    await fn();
    if (message) toast(message);
    rerender();
  } catch (err) {
    fail(err);
  }
};
const groupOptions = (groups, allLabel = "Все ученики") => [["", allLabel], ...groups.map((g) => [g.id, g.name])];
const toLocalInput = (ts) => {
  const d = new Date(ts - new Date(ts).getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
};

// ---------- Группы ----------
export async function groups() {
  const { groups: list, teachers } = await get("/api/teacher/groups");
  const create = () => {
    const close = modal("Новая группа", form([{ name: "name", label: "Название", placeholder: "Например: Начинающие, вечер", required: true }], {
      submit: "Создать", onSubmit: async (v) => { await post("/api/teacher/groups", v); close(); toast("Группа создана"); rerender(); },
    }));
  };
  const edit = (g) => {
    const close = modal("Группа", form(
      [{ name: "name", label: "Название", value: g.name, required: true },
       { name: "teacherId", label: "Учитель", type: "select", value: g.teacherId ?? "", options: [["", "Не назначен"], ...teachers.map((t) => [t.id, t.name])] }],
      { onSubmit: async (v) => { await patch(`/api/teacher/groups/${g.id}`, { name: v.name, teacherId: v.teacherId || null }); close(); rerender(); },
        extra: h("button.btn.danger", { type: "button", onclick: async () => {
          if (!(await confirmBox("Удалить группу?", "Ученики останутся в школе, но окажутся без группы. Задания и объявления этой группы будут удалены.", "Удалить", true))) return;
          close();
          act(() => del(`/api/teacher/groups/${g.id}`), "Группа удалена");
        } }, "Удалить") },
    ));
  };
  const link = (g) => `${location.origin}/#/register?group=${g.code}`;
  return h("div.page",
    h("div.page-head", h("div", h("h1", "Группы"), h("p", "Ученик попадает в группу по коду — при регистрации или в своём профиле.")), h("span.spacer"), h("button.btn.primary", { type: "button", onclick: create }, "Создать группу")),
    list.length
      ? h("div.grid.cols-2", list.map((g) => h("div.card",
          h("div.card-head", h("h2", g.name), h("span.spacer"), h("button.btn.sm", { type: "button", onclick: () => edit(g) }, "Изменить")),
          h("div.stack-sm",
            h("div.row", h("span.muted", "Код группы:"), h("span.code", g.code),
              h("button.btn.sm.ghost", { type: "button", onclick: () => navigator.clipboard.writeText(link(g)).then(() => toast("Ссылка для регистрации скопирована"), () => toast("Не удалось скопировать", "error")) }, "Копировать ссылку")),
            h("div.muted.small", `Учитель: ${g.teacher || "не назначен"} · создана ${date(g.createdAt)}`),
            h("div.row", h("a.btn.sm", { href: `#/teacher/students?group=${g.id}` }, count(g.students, "ученик", "ученика", "учеников")), h("a.btn.sm", { href: `#/teacher/journal?group=${g.id}` }, "Журнал"),
              h("span.spacer"),
              h("button.btn.sm.ghost", { type: "button", onclick: async () => (await confirmBox("Выдать новый код?", "Старый код перестанет работать. Ученики, которые уже в группе, останутся в ней.", "Выдать")) && act(() => patch(`/api/teacher/groups/${g.id}`, { newCode: true }), "Код обновлён") }, "Новый код"))))))
      : h("div.card.empty", h("b", "Групп пока нет"), "Создайте группу и отправьте ученикам её код или ссылку для регистрации."),
  );
}

// ---------- Отдельные задания ----------
export async function assignments() {
  const [{ assignments: list }, { groups: groupList }] = await Promise.all([get("/api/teacher/assignments"), get("/api/teacher/groups")]);
  const edit = (a) => {
    const close = modal(a ? "Изменить задание" : "Новое задание", form(
      [
        { name: "title", label: "Название", value: a?.title, placeholder: "Например: Сура «Аль-Аср»", required: true },
        { name: "body", label: "Что нужно сделать", type: "textarea", rows: 6, value: a?.body, hint: "Арабский текст можно вставлять прямо сюда — он будет показан крупно." },
        { name: "groupId", label: "Кому", type: "select", value: a?.groupId ?? "", options: groupOptions(groupList) },
        { name: "dueAt", label: "Срок сдачи (необязательно)", type: "datetime-local", value: a?.dueAt ? toLocalInput(a.dueAt) : "" },
        { name: "needAudio", label: "Обязательна аудиозапись", type: "checkbox", value: a ? a.needAudio : true, hint: "Без неё ученик сможет ответить текстом или фото." },
      ],
      { submit: a ? "Сохранить" : "Выдать задание",
        onSubmit: async (v) => {
          const body = { ...v, groupId: v.groupId || null, dueAt: v.dueAt ? new Date(v.dueAt).getTime() : null };
          await (a ? patch(`/api/teacher/assignments/${a.id}`, body) : post("/api/teacher/assignments", body));
          close();
          toast(a ? "Сохранено" : "Задание выдано, ученики получили уведомление");
          rerender();
        } },
    ), { wide: true });
  };
  return h("div.page",
    h("div.page-head", h("div", h("h1", "Задания"), h("p", "Дополнительные задания сверх домашних работ из уроков: суры, повторение, подготовка к занятию.")), h("span.spacer"), h("button.btn.primary", { type: "button", onclick: () => edit(null) }, "Новое задание")),
    list.length
      ? h("div.stack", list.map((a) => h("div.card",
          h("div.card-head", h("h2", a.title), h("span.badge", a.groupName || "Все ученики"), a.dueAt && h("span.badge.warn", `до ${dateTime(a.dueAt)}`), a.needAudio ? h("span.badge.brand", "Аудио") : null,
            h("span.spacer"),
            h("a.btn.sm", { href: `#/teacher/review?status=all&task=${encodeURIComponent("A:" + a.id)}` }, `Сдали: ${a.submitted}`, a.pending > 0 && ` · ждут ${a.pending}`),
            h("button.btn.sm", { type: "button", onclick: () => edit(a) }, "Изменить"),
            h("button.btn.sm.danger", { type: "button", onclick: async () => (await confirmBox("Удалить задание?", "Сданные работы останутся в базе, но задание пропадёт у учеников.", "Удалить", true)) && act(() => del(`/api/teacher/assignments/${a.id}`), "Задание удалено") }, "Удалить")),
          h("div", { html: fmtLines(a.body) }))))
      : h("div.card.empty", h("b", "Заданий пока нет"), "Домашние работы из уроков выдаются автоматически. Здесь можно добавить свои."),
  );
}

// ---------- Объявления и расписание ----------
export async function feed() {
  const [data, { groups: groupList }] = await Promise.all([get("/api/feed"), get("/api/teacher/groups")]);
  const announce = form(
    [{ name: "title", label: "Заголовок", required: true }, { name: "body", label: "Текст", type: "textarea", rows: 4 },
     { name: "groupId", label: "Кому", type: "select", options: groupOptions(groupList) }],
    { submit: "Опубликовать", onSubmit: async (v) => { await post("/api/teacher/announcements", { ...v, groupId: v.groupId || null }); toast("Объявление опубликовано"); rerender(); } });
  const event = form(
    [{ name: "title", label: "Название", placeholder: "Например: Разбор суры «Аль-Фатиха»", required: true },
     { name: "startsAt", label: "Дата и время", type: "datetime-local", required: true },
     { name: "link", label: "Ссылка на занятие", placeholder: "https://…", hint: "Zoom, Google Meet, Telegram и т. п." },
     { name: "note", label: "Примечание", placeholder: "Что подготовить" },
     { name: "groupId", label: "Кому", type: "select", options: groupOptions(groupList) }],
    { submit: "Назначить", onSubmit: async (v) => {
      if (!v.startsAt) throw new Error("Укажите дату и время занятия");
      await post("/api/teacher/events", { ...v, startsAt: new Date(v.startsAt).getTime(), groupId: v.groupId || null });
      toast("Занятие назначено");
      rerender();
    } });
  const remove = (url, text) => h("button.btn.sm.danger", { type: "button", onclick: async () => (await confirmBox("Удалить?", text, "Удалить", true)) && act(() => del(url), "Удалено") }, "Удалить");
  return h("div.page",
    h("div.page-head", h("div", h("h1", "Объявления и занятия"), h("p", "Ученики видят их на своей главной странице."))),
    h("div.grid.cols-2",
      h("div.stack",
        h("div.card", h("h2", "Новое объявление"), announce),
        h("div.card", h("h2", "Опубликованные"),
          data.announcements.length
            ? h("div.stack", data.announcements.map((a) => h("div", h("div.row", h("b", a.title), h("span.badge", a.groupName || "Все"), h("span.spacer"), remove(`/api/teacher/announcements/${a.id}`, "Объявление исчезнет у учеников.")),
                h("div.small.muted", `${a.teacher || ""} · ${dateTime(a.createdAt)}`), h("div.pre", { html: fmt(a.body) }))))
            : h("p.muted", { style: "margin:0" }, "Объявлений пока нет."))),
      h("div.stack",
        h("div.card", h("h2", "Назначить живое занятие"), event),
        h("div.card", h("h2", "Ближайшие занятия"),
          data.events.length
            ? h("div.list", data.events.map((e) => h("div.item", h("div.item-main", h("b", e.title), h("span", `${dayTime(e.startsAt)} · ${e.groupName || "все ученики"}`), e.note && h("div.small.muted", e.note)),
                remove(`/api/teacher/events/${e.id}`, "Занятие исчезнет из расписания учеников."))))
            : h("p.muted", { style: "margin:0" }, "Занятий не назначено.")))),
  );
}

// ---------- Уроки курса ----------
export async function lessons() {
  const { modules } = await get("/api/teacher/lessons");
  let n = 0;
  const editBuiltin = (l) => {
    const recorder = createRecorder({ label: "Записать аудио к уроку" });
    let audioId = l.audioFileId;
    const audioBox = h("div.stack-sm");
    const drawAudio = () => audioBox.replaceChildren(
      audioId ? h("div.stack-sm", filePlayer(audioId, "audio/"), h("div", h("button.btn.sm.danger", { type: "button", onclick: () => { audioId = null; drawAudio(); } }, "Убрать аудио"))) : recorder);
    drawAudio();
    const close = modal(l.title, form(
      [
        { name: "homework", label: "Домашнее задание", type: "textarea", rows: 7, value: l.homework, hint: l.homeworkEdited ? "Вы изменили текст. Очистите поле, чтобы вернуть задание из курса." : "Можно изменить под своих учеников." },
        { name: "teacherNote", label: "Дополнение учителя к уроку", type: "textarea", rows: 4, value: l.teacherNote, hint: "Показывается ученикам после текста урока." },
        { node: h("div.field", h("span", "Аудио от учителя"), h("small", "Запишите, как правильно читаются примеры из урока. Ученики увидят проигрыватель в начале урока."), audioBox) },
        { name: "hidden", label: "Скрыть урок от учеников", type: "checkbox", value: l.hidden, hint: "Урок пропадёт из программы, прогресс учеников сохранится." },
      ],
      { onSubmit: async (v) => {
        const newAudio = audioId ? audioId : await recorder.getFile();
        await patch(`/api/teacher/lessons/${l.id}`, { ...v, audioFileId: newAudio });
        recorder.destroy();
        close();
        toast("Урок обновлён");
        rerender();
      } },
    ), { wide: true });
  };
  return h("div.page",
    h("div.page-head", h("div", h("h1", "Уроки курса"), h("p", "Меняйте домашние задания, добавляйте своё аудио и собственные уроки.")), h("span.spacer"), h("a.btn.primary", { href: "#/teacher/lesson-edit/new" }, "Добавить свой урок")),
    modules.map((m, i) => h("section.card",
      h("div.module-head", h("span.module-n", i + 1), h("h2", { style: "margin:0" }, m.title)),
      h("div.list", { style: "margin-top:10px" }, m.lessons.map((l) => {
        n++;
        return h("div.item",
          h("span.muted.num", { style: "width:26px" }, n),
          h("div.item-main", h("b", l.title), h("span", `Вопросов в тесте: ${l.quiz}${l.homework ? " · есть домашнее задание" : ""}`)),
          l.custom ? h("span.badge.gold", "Ваш урок") : null, l.hidden ? h("span.badge.danger", "Скрыт") : null,
          l.homeworkEdited ? h("span.badge.brand", "Задание изменено") : null, l.audioFileId ? h("span.badge.brand", "Аудио") : null,
          h("a.btn.sm.ghost", { href: `#/lesson/${l.id}` }, "Открыть"),
          l.custom ? h("a.btn.sm", { href: `#/teacher/lesson-edit/${l.customId}` }, "Изменить") : h("button.btn.sm", { type: "button", onclick: () => editBuiltin(l) }, "Настроить"));
      })))),
  );
}

const FORMAT_HELP = `# Заголовок раздела
Обычный абзац текста. **Жирный** — в двойных звёздочках.

> Текст правила в рамке
! Важное предупреждение
* Полезный совет
- пункт списка
- ещё пункт

ar: مِنْ خَوْفٍ | мин хауфин | пояснение к примеру
== قُلْ هُوَ ٱللَّهُ أَحَدٌ | подпись под аятом
[mouth: halq-wasat, lisan-aqsa]

Подсветка правила в арабском тексте: مِ{i:ن شَ}رِّ
g — гунна, i — ихфа, d — идгам, l — икляб, z — изхар,
q — калькаля, m — мадд, t — твёрдо, r — мягко`;

export async function lessonEdit({ id }) {
  const { modules } = await get("/api/teacher/lessons");
  const existing = id === "new" ? null : modules.flatMap((m) => m.lessons.map((l) => ({ ...l, moduleId: m.id }))).find((l) => String(l.customId) === id);
  if (id !== "new" && !existing) throw new Error("Урок не найден");
  const quiz = structuredClone(existing?.raw?.quiz || []);
  const quizBox = h("div.stack");
  const drawQuiz = () => {
    quizBox.replaceChildren(
      ...quiz.map((item, qi) => h("div.card.soft",
        h("div.row", h("b", `Вопрос ${qi + 1}`), h("span.spacer"), h("button.btn.sm.danger", { type: "button", onclick: () => { quiz.splice(qi, 1); drawQuiz(); } }, "Удалить")),
        h("div.stack-sm", { style: "margin-top:8px" },
          h("input", { type: "text", placeholder: "Текст вопроса", value: item.q, "aria-label": "Вопрос", oninput: (e) => (item.q = e.target.value) }),
          item.options.map((opt, oi) => h("div.row", { style: "flex-wrap:nowrap" },
            h("input", { type: "radio", name: `q${qi}`, checked: item.answer === oi, title: "Правильный ответ", "aria-label": `Вариант ${oi + 1} правильный`, style: "width:20px;height:20px;accent-color:var(--brand)", onchange: () => (item.answer = oi) }),
            h("input", { type: "text", placeholder: `Вариант ${oi + 1}`, value: opt, "aria-label": `Вариант ${oi + 1}`, oninput: (e) => (item.options[oi] = e.target.value) }))),
          h("input", { type: "text", placeholder: "Пояснение к ответу (необязательно)", value: item.explain || "", "aria-label": "Пояснение", oninput: (e) => (item.explain = e.target.value) }),
          h("small.muted", "Отметьте кружком правильный вариант. Пустые варианты не сохраняются.")))),
      h("div", h("button.btn", { type: "button", onclick: () => { quiz.push({ q: "", options: ["", "", "", ""], answer: 0, explain: "" }); drawQuiz(); } }, "Добавить вопрос")),
    );
  };
  drawQuiz();

  const preview = h("div.card", h("p.muted", { style: "margin:0" }, "Нажмите «Предпросмотр», чтобы увидеть урок глазами ученика."));
  const editor = form(
    [
      { name: "title", label: "Название урока", value: existing?.title, required: true },
      { name: "moduleId", label: "Модуль", type: "select", value: existing?.moduleId, options: modules.map((m) => [m.id, m.title]) },
      { name: "summary", label: "Краткое описание", value: existing?.raw?.summary, hint: "Одна строка в списке уроков" },
      { name: "body", label: "Текст урока", type: "textarea", rows: 16, value: existing?.raw?.body },
      { name: "homework", label: "Домашнее задание", type: "textarea", rows: 4, value: existing?.raw?.homework, hint: "Оставьте пустым, если задания нет" },
      { node: h("div.field", h("span", "Тест"), h("small", "Если добавить вопросы, урок будет засчитан только после теста."), quizBox) },
      { name: "published", label: "Опубликовать для учеников", type: "checkbox", value: existing ? !existing.hidden : true },
    ],
    {
      submit: existing ? "Сохранить урок" : "Создать урок",
      extra: [
        h("button.btn", { type: "button", onclick: async () => {
          try {
            const { blocks } = await post("/api/teacher/preview", { body: editor.inputs.body.value });
            preview.replaceChildren(h("h2", editor.inputs.title.value || "Без названия"), renderBlocks(blocks));
            preview.scrollIntoView({ behavior: "smooth" });
          } catch (err) { fail(err); }
        } }, "Предпросмотр"),
        existing && h("button.btn.danger", { type: "button", onclick: async () => {
          if (!(await confirmBox("Удалить урок?", "Урок исчезнет из курса. Это действие нельзя отменить.", "Удалить", true))) return;
          try { await del(`/api/teacher/custom-lessons/${existing.customId}`); toast("Урок удалён"); location.hash = "#/teacher/lessons"; } catch (err) { fail(err); }
        } }, "Удалить"),
      ],
      onSubmit: async (v) => {
        const body = { ...v, quiz: quiz.map((item) => {
          const options = item.options.map((o) => o.trim());
          const right = options[item.answer];
          const kept = options.filter(Boolean);
          return { q: item.q, options: kept, answer: Math.max(0, kept.indexOf(right)), explain: item.explain };
        }) };
        if (existing) await patch(`/api/teacher/custom-lessons/${existing.customId}`, body);
        else await post("/api/teacher/custom-lessons", body);
        toast("Урок сохранён");
        location.hash = "#/teacher/lessons";
      },
    },
  );
  return h("div.page",
    h("div.crumbs", h("a", { href: "#/teacher/lessons" }, "Уроки курса")),
    h("div.page-head", h("h1", existing ? "Изменить урок" : "Новый урок")),
    h("div.split", h("div.card", editor), h("div.card.soft", { style: "position:sticky;top:16px" }, h("h3", "Как оформить текст"), h("pre.help-pre", FORMAT_HELP))),
    preview,
  );
}

// ---------- Настройки школы (администратор) ----------
export async function settings() {
  const [{ settings: s }, { staff }] = await Promise.all([get("/api/admin/settings"), get("/api/admin/staff")]);
  const addTeacher = () => {
    const close = modal("Новый учитель", form(
      [{ name: "name", label: "Имя и фамилия", required: true }, { name: "email", label: "E-mail", type: "email", required: true }],
      { submit: "Создать", onSubmit: async (v) => {
        const out = await post("/api/admin/staff", v);
        close();
        modal("Учитель создан", h("div.stack", h("p", `Передайте учителю данные для входа. E-mail: ${v.email}`), h("div.center", h("span.code", out.password)), h("p.muted.small", "Это временный пароль — при первом входе его нужно сменить. Он показывается один раз.")));
        rerender();
      } }));
  };
  const roles = { admin: "Администратор", teacher: "Учитель" };
  return h("div.page",
    h("div.page-head", h("div", h("h1", "Настройки школы"))),
    h("div.split",
      h("div.card", h("h2", "Общие"),
        form(
          [
            { name: "schoolName", label: "Название школы", value: s.schoolName, required: true },
            { name: "contacts", label: "Контакты", value: s.contacts, placeholder: "Телефон, Telegram, адрес", hint: "Показываются на главной странице" },
            { name: "passScore", label: "Проходной балл теста, %", type: "number", min: 0, max: 100, value: s.passScore },
            { name: "sequential", label: "Открывать уроки по порядку", type: "checkbox", value: s.sequential, hint: "Следующий урок открывается после теста предыдущего." },
            { name: "registrationOpen", label: "Свободная регистрация учеников", type: "checkbox", value: s.registrationOpen, hint: "Если выключить, новые ученики не смогут зарегистрироваться сами." },
            { name: "teacherCode", label: "Код для регистрации учителей", value: s.teacherCode, hint: "Кто знает код, может зарегистрироваться как учитель. Оставьте пустым, чтобы учителей создавал только администратор." },
          ],
          { onSubmit: async (v) => { await patch("/api/admin/settings", { ...v, passScore: Number(v.passScore) }); await refreshMe(); toast("Настройки сохранены"); rerender(); } },
        )),
      h("div.card",
        h("div.card-head", h("h2", "Учителя"), h("span.spacer"), h("button.btn.sm.primary", { type: "button", onclick: addTeacher }, "Добавить")),
        h("div.list", staff.map((t) => h("div.item", { style: "flex-wrap:wrap" },
          h("div.item-main", { style: "flex-basis:100%" }, h("b", t.name), h("span", `${t.email} · ${ago(t.lastSeen)}`)),
          h("span.badge", { class: t.role === "admin" ? "gold" : t.blocked ? "danger" : "" }, t.blocked ? "Заблокирован" : roles[t.role]),
          t.id !== state.user.id && h("select", { "aria-label": `Действие для ${t.name}`, style: "width:auto;min-height:34px;padding:2px 8px",
            onchange: async (e) => {
              const v = e.target.value;
              e.target.value = "";
              const body = v === "block" ? { blocked: true } : v === "unblock" ? { blocked: false } : v ? { role: v } : null;
              if (!body) return;
              if (v === "student" && !(await confirmBox("Снять права учителя?", "Пользователь станет обычным учеником.", "Снять", true))) return;
              act(() => patch(`/api/admin/staff/${t.id}`, body), "Изменено");
            } },
            h("option", { value: "" }, "Действие…"),
            t.role !== "admin" && h("option", { value: "admin" }, "Сделать администратором"),
            t.role !== "teacher" && h("option", { value: "teacher" }, "Сделать учителем"),
            h("option", { value: "student" }, "Снять права учителя"),
            t.blocked ? h("option", { value: "unblock" }, "Разблокировать") : h("option", { value: "block" }, "Заблокировать")))))),
    ),
  );
}
