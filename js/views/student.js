// Кабинет ученика: главная, уроки, тесты, домашние задания, профиль.
import { DEMO, h, get, post, patch, state, fmt, fmtLines, toast, fail, form, ring, count, date, dateTime, dayTime, statusBadge, refreshMe, isStaff, dateFull } from "../core.js";
import { renderBlocks } from "../blocks.js";
import { createRecorder, filePlayer } from "../recorder.js";

const taskHref = (key) => `#/task/${encodeURIComponent(key)}`;

// ---------- Главная ----------
export async function dashboard() {
  const [course, tasks, feed] = await Promise.all([get("/api/course"), get("/api/tasks"), get("/api/feed")]);
  const u = state.user;
  const percent = course.total ? Math.round((course.done / course.total) * 100) : 0;
  const flat = course.modules.flatMap((m) => m.lessons.map((l) => ({ ...l, module: m.title })));
  const next = flat.find((l) => l.id === course.nextId);
  const revision = tasks.tasks.filter((t) => t.status === "revision");
  const todo = tasks.tasks.filter((t) => t.status === "none" && !t.locked).slice(0, 4);
  const checking = tasks.tasks.filter((t) => t.status === "submitted").length;

  return h("div.page",
    h("div.page-head", h("div", h("h1", `Ас-саляму алейкум, ${u.name.split(" ")[0]}!`), h("p", "Продолжайте с того места, где остановились."))),

    u.mustChange && h("div.b-warn", h("b.t", "Временный пароль"), "Вы вошли с временным паролем. ", h("a", { href: "#/profile" }, "Смените его в профиле"), "."),
    revision.length > 0 && h("div.b-warn", h("b.t", "Учитель вернул работу"),
      revision.map((t) => h("div", h("a", { href: taskHref(t.key) }, t.title), " — прослушайте комментарий и запишите заново."))),

    h("div.split",
      h("div.stack",
        h("div.card",
          h("div.row", { style: "gap:22px;flex-wrap:nowrap;align-items:center" },
            ring(percent),
            h("div.stack-sm", { style: "min-width:0" },
              h("span.muted.small", `Пройдено ${course.done} из ${count(course.total, "урока", "уроков", "уроков")}`),
              next
                ? [h("h2", { style: "margin:0" }, next.title), h("span.muted", next.module), h("div", h("a.btn.primary", { href: `#/lesson/${next.id}` }, course.done ? "Продолжить" : "Начать первый урок"))]
                : [h("h2", { style: "margin:0" }, "Курс пройден"), h("span.muted", "Все уроки завершены. Ма ша Аллах!"), h("div", h("a.btn.gold", { href: "#/certificate" }, "Получить сертификат"))]))),

        h("div.card",
          h("div.card-head", h("h2", "Домашние задания"), h("span.spacer"), checking > 0 && h("span.badge.warn", `${checking} на проверке`), h("a.btn.sm", { href: "#/tasks" }, "Все задания")),
          todo.length
            ? h("div.list", todo.map((t) => h("a.item", { href: taskHref(t.key) }, h("div.item-main", h("b", t.title), h("span", t.module, t.dueAt ? ` · сдать до ${date(t.dueAt)}` : "")), statusBadge(t.status))))
            : h("div.empty", h("b", "Все доступные задания сданы"), "Новые появятся после следующего урока.")),

        h("div.grid.cols-3",
          [["#/makharij", "Махраджи", "Схема речевого аппарата"], ["#/alphabet", "Буквы", "Качества каждой буквы"], ["#/trainer", "Тренажёр", "Повторить правила"]].map(([href, title, text]) =>
            h("a.card.flat", { href, style: "text-decoration:none;color:inherit" }, h("b", title), h("div.muted.small", text))))),

      h("div.stack",
        !u.group && !DEMO && h("div.card.soft", h("h3", "Вы пока без группы"), h("p.muted.small", "Если учитель дал вам код группы, введите его — так он увидит ваши работы."), joinGroupForm()),
        h("div.card",
          h("h3", "Ближайшие занятия"),
          feed.events.length
            ? h("div.list", feed.events.map((e) => h("div.item", h("div.item-main", h("b", e.title), h("span", dayTime(e.startsAt)), e.note && h("div.small.muted", e.note)),
                e.link && h("a.btn.sm.primary", { href: e.link, target: "_blank", rel: "noopener noreferrer" }, "Войти"))))
            : h("p.muted.small", { style: "margin:0" }, "Живых занятий пока не назначено.")),
        h("div.card",
          h("h3", "Объявления"),
          feed.announcements.length
            ? h("div.stack", feed.announcements.slice(0, 5).map((a) => h("div", h("b", a.title), h("div.small.muted", `${a.teacher || "Учитель"} · ${date(a.createdAt)}`), h("div.pre", { style: "margin-top:4px", html: fmt(a.body) }))))
            : h("p.muted.small", { style: "margin:0" }, "Объявлений нет.")))),
  );
}

function joinGroupForm(onDone) {
  return form([{ name: "code", label: "Код группы", placeholder: "Например, K7M2QX", required: true }], {
    submit: "Вступить",
    onSubmit: async (v) => {
      const { group } = await post("/api/me/group", v);
      await refreshMe();
      toast(`Вы в группе «${group.name}»`);
      if (onDone) onDone();
      else window.dispatchEvent(new HashChangeEvent("hashchange"));
    },
  });
}

// ---------- Список уроков ----------
export async function course() {
  const data = await get("/api/course");
  let n = 0;
  return h("div.page",
    h("div.page-head", h("div", h("h1", "Уроки"), h("p", `Пройдено ${data.done} из ${data.total}`)), h("span.spacer"),
      h("div", { style: "width:min(260px,100%)" }, h("div.progress", h("span", { style: `width:${data.total ? (data.done / data.total) * 100 : 0}%` })))),
    data.modules.map((m, i) =>
      h("section.card",
        h("div.module-head", h("span.module-n", i + 1), h("div", h("h2", { style: "margin:0" }, m.title), h("span.muted.small", m.summary))),
        h("div.list", { style: "margin-top:12px" },
          m.lessons.map((l) => {
            n++;
            const cls = l.completed ? "done" : !l.unlocked ? "locked" : l.id === data.nextId ? "current" : "";
            const inner = [
              h("span.state", l.completed ? "✓" : n),
              h("div.item-main", h("b", l.title), h("span", l.summary)),
              l.hidden && h("span.badge.danger", "Скрыт"),
              l.custom && h("span.badge.gold", "Урок учителя"),
              l.quizBest != null && h("span.badge", { class: l.completed ? "ok" : "warn" }, `Тест ${l.quizBest}%`),
              l.hwStatus && l.hwStatus !== "none" && statusBadge(l.hwStatus, l.hwGrade),
              h("span.muted.small.nowrap", `${l.minutes} мин`),
            ];
            return l.unlocked
              ? h("a.item.lesson-row", { class: cls, href: `#/lesson/${l.id}` }, inner)
              : h("div.item.lesson-row", { class: cls, title: "Откроется после предыдущего урока" }, inner);
          })))),
  );
}

// ---------- Тест ----------
function quiz(lesson, onPassed) {
  const answers = lesson.quiz.map(() => -1);
  const box = h("div.quiz");
  const draw = (result) => {
    box.replaceChildren(
      ...lesson.quiz.map((item, qi) =>
        h("div.q", { role: "group", "aria-label": `Вопрос ${qi + 1}` },
          h("b", { html: `${qi + 1}. ${fmt(item.q)}` }),
          item.options.map((opt, oi) => {
            const r = result?.result[qi];
            const cls = r ? (oi === r.answer ? "right" : oi === r.given ? "wrong" : "") : answers[qi] === oi ? "sel" : "";
            return h("button.opt", {
              type: "button", class: cls, disabled: !!result, "aria-pressed": answers[qi] === oi ? "true" : "false",
              onclick: () => { answers[qi] = oi; draw(); },
            }, h("span.mark", r ? (oi === r.answer ? "✓" : oi === r.given ? "✕" : "") : ""), h("span", { html: fmt(opt) }));
          }),
          result?.result[qi].explain && h("div.explain", { html: fmt(result.result[qi].explain) }))),
      result
        ? h("div.result", { class: result.passed ? "pass" : "fail", role: "status" },
            h("b", `${result.score}%`),
            h("div", h("div", h("b", { style: "font-size:1rem" }, result.passed ? "Тест пройден" : "Пока не пройден")),
              h("span.muted", `Верно ${result.right} из ${result.total}. Проходной балл — ${result.passScore}%.`)),
            h("span.spacer"),
            !result.passed && h("button.btn.primary", { type: "button", onclick: () => { answers.fill(-1); draw(); box.scrollIntoView({ behavior: "smooth" }); } }, "Пройти ещё раз"))
        : h("div.row", h("span.muted.small", `Отвечено ${answers.filter((a) => a >= 0).length} из ${answers.length}`), h("span.spacer"),
            h("button.btn.primary", {
              type: "button", disabled: answers.includes(-1),
              onclick: async (e) => {
                e.target.disabled = true;
                try {
                  const out = await post(`/api/lessons/${lesson.id}/quiz`, { answers });
                  draw(out);
                  if (out.passed) onPassed();
                } catch (err) {
                  fail(err);
                  e.target.disabled = false;
                }
              },
            }, "Проверить ответы")),
    );
  };
  draw();
  return box;
}

// ---------- Домашнее задание: текст, история попыток, форма сдачи ----------
function messages(sub) {
  return sub.comments.map((c) =>
    h("div.msg", { class: c.role !== "student" ? "staff" : "" },
      h("div.msg-head", h("b", c.name), c.role !== "student" && h("span.badge.brand", "Учитель"), h("span", dateTime(c.createdAt))),
      c.body && h("div.pre", { html: fmt(c.body) }),
      filePlayer(c.fileId, c.fileMime)));
}

export function submissionCard(sub, { reload, canReply = true } = {}) {
  const reply = h("textarea", { rows: 2, placeholder: "Вопрос или ответ учителю", "aria-label": "Комментарий" });
  return h("div.stack-sm",
    h("div.row", h("b", `Попытка ${sub.attempt}`), statusBadge(sub.status, sub.grade), h("span.muted.small", dateTime(sub.createdAt)),
      sub.reviewer && h("span.muted.small", `· проверил(а) ${sub.reviewer}`)),
    filePlayer(sub.fileId, sub.fileMime),
    sub.body && h("div.pre", { html: fmt(sub.body) }),
    sub.comments.length > 0 && h("div.thread", messages(sub)),
    canReply && h("div.row", { style: "align-items:flex-end;flex-wrap:nowrap" }, reply,
      h("button.btn", {
        type: "button",
        onclick: async () => {
          if (!reply.value.trim()) return;
          try {
            await post(`/api/submissions/${sub.id}/comments`, { text: reply.value });
            reload();
          } catch (err) {
            fail(err);
          }
        },
      }, "Отправить")),
  );
}

export function taskPanel(key) {
  const box = h("div.stack", h("div.muted", "Загрузка задания…"));
  let recorder = null;
  const load = async () => {
    let data;
    try {
      data = await get(`/api/tasks/${encodeURIComponent(key)}`);
    } catch (err) {
      return box.replaceChildren(h("div.muted", err.message));
    }
    const { task, submissions } = data;
    const [last, ...older] = submissions;
    const canSubmit = !isStaff() && (!last || last.status !== "accepted");
    recorder?.destroy();
    recorder = canSubmit ? createRecorder({ allowImage: !task.needAudio }) : null;
    const text = h("textarea", { rows: 3, placeholder: task.needAudio ? "Комментарий к записи (необязательно)" : "Ваш ответ", "aria-label": "Текст ответа" }, last?.status === "submitted" ? last.body : "");
    const send = h("button.btn.primary", {
      type: "button",
      onclick: async () => {
        send.disabled = true;
        try {
          const fileId = await recorder.getFile();
          await post(`/api/tasks/${encodeURIComponent(key)}/submit`, { text: text.value, fileId });
          toast("Работа отправлена учителю");
          load();
        } catch (err) {
          fail(err);
          send.disabled = false;
        }
      },
    }, last?.status === "submitted" ? "Заменить работу" : last?.status === "revision" ? "Отправить исправленную работу" : "Отправить на проверку");

    box.replaceChildren(
      h("div.card.soft", h("div.row", h("b", "Задание"), task.needAudio && h("span.badge.brand", "Нужна аудиозапись"), task.dueAt && h("span.badge.warn", `Сдать до ${date(task.dueAt)}`)),
        h("div", { style: "margin-top:8px", html: fmtLines(task.text) })),
      last && h("div.card.flat", submissionCard(last, { reload: load, canReply: !isStaff() })),
      canSubmit && h("div.stack-sm",
        h("b", !last ? "Ваш ответ" : last.status === "revision" ? "Новая попытка" : "Работа ещё не проверена — её можно заменить"),
        recorder, text, h("div.row", h("span.spacer"), send)),
      isStaff() && h("p.muted.small", "Вы смотрите задание как учитель. Работы учеников — в разделе «Проверка работ»."),
      older.length > 0 && h("details", h("summary", { style: "cursor:pointer;font-weight:600" }, `Предыдущие попытки (${older.length})`),
        h("div.stack", { style: "margin-top:12px" }, older.map((s) => h("div.card.flat", submissionCard(s, { canReply: false }))))),
    );
  };
  load();
  box.cleanup = () => recorder?.destroy();
  return box;
}

// ---------- Урок ----------
export async function lesson({ id }) {
  const data = await get(`/api/lessons/${id}`);
  const panel = data.homework ? taskPanel(data.homework.key) : null;
  const done = h("div");
  const drawDone = (completed) =>
    done.replaceChildren(
      h("div.row",
        data.prev && h("a.btn", { href: `#/lesson/${data.prev.id}` }, "← Предыдущий"),
        h("span.spacer"),
        data.next
          ? completed || data.next.unlocked
            ? h("a.btn.primary", { href: `#/lesson/${data.next.id}` }, "Следующий урок →")
            : h("span.muted.small", "Следующий урок откроется после теста")
          : completed && h("a.btn.gold", { href: "#/certificate" }, "Курс пройден — сертификат")));
  drawDone(data.state.completed);

  const page = h("div.page.narrow",
    h("div.crumbs", h("a", { href: "#/course" }, "Уроки"), ` / ${data.module}`),
    h("div.page-head", h("div", h("h1", data.title), h("p", `Урок ${data.index} из ${data.total} · ${data.minutes} мин`)), h("span.spacer"),
      data.state.completed && h("span.badge.ok", "Пройден")),

    data.audioFileId && h("div.card.soft", h("b", "Аудио от учителя"), h("div", { style: "margin-top:8px" }, filePlayer(data.audioFileId, "audio/"))),
    h("article.card", renderBlocks(data.blocks)),
    data.teacherNote && h("div.b-tip", h("b.t", "Дополнение учителя"), h("div.pre", { html: fmt(data.teacherNote) })),

    data.quiz.length
      ? h("section.card", h("div.card-head", h("h2", "Проверьте себя"), h("span.spacer"),
          data.state.quizBest != null && h("span.badge", { class: data.state.completed ? "ok" : "warn" }, `Лучший результат: ${data.state.quizBest}%`)),
          quiz(data, () => { drawDone(true); toast("Урок пройден"); }))
      : !data.state.completed && h("div.card.center", h("p", "В этом уроке нет теста."),
          h("button.btn.primary", { type: "button", onclick: async (e) => { try { await post(`/api/lessons/${id}/complete`); e.target.closest(".card").remove(); drawDone(true); toast("Урок пройден"); } catch (err) { fail(err); } } }, "Отметить урок пройденным")),

    panel && h("section.card", h("h2", "Домашнее задание"), panel),
    done,
  );
  page.cleanup = () => panel?.cleanup();
  return page;
}

// ---------- Все задания ----------
export async function tasks() {
  const { tasks: all } = await get("/api/tasks");
  const groups = [
    ["Нужно исправить", all.filter((t) => t.status === "revision")],
    ["Нужно сдать", all.filter((t) => t.status === "none" && !t.locked)],
    ["На проверке", all.filter((t) => t.status === "submitted")],
    ["Принято", all.filter((t) => t.status === "accepted")],
    ["Откроются позже", all.filter((t) => t.status === "none" && t.locked)],
  ];
  const accepted = all.filter((t) => t.grade);
  const avg = accepted.length ? (accepted.reduce((n, t) => n + t.grade, 0) / accepted.length).toFixed(1) : "—";
  return h("div.page",
    h("div.page-head", h("div", h("h1", "Домашние задания"), h("p", "Записывайте чтение — учитель послушает и ответит."))),
    h("div.grid.cols-4",
      h("div.card.flat.stat", h("b", groups[1][1].length + groups[0][1].length), h("span", "нужно сдать")),
      h("div.card.flat.stat", h("b", groups[2][1].length), h("span", "на проверке")),
      h("div.card.flat.stat", h("b", groups[3][1].length), h("span", "принято")),
      h("div.card.flat.stat", h("b", avg), h("span", "средняя оценка"))),
    groups.filter(([, list]) => list.length).map(([title, list]) =>
      h("section.card", h("h2", title),
        h("div.list", list.map((t) => {
          const inner = [h("div.item-main", h("b", t.title), h("span", t.module, t.dueAt ? ` · сдать до ${date(t.dueAt)}` : "")), t.extra && h("span.badge.gold", "От учителя"), statusBadge(t.status, t.grade)];
          return t.locked ? h("div.item", { style: "opacity:.55" }, inner) : h("a.item", { href: taskHref(t.key) }, inner);
        })))),
  );
}

export async function task({ key }) {
  const { task: info } = await get(`/api/tasks/${encodeURIComponent(key)}`);
  const panel = taskPanel(key);
  const page = h("div.page.narrow",
    h("div.crumbs", h("a", { href: "#/tasks" }, "Домашние задания"), ` / ${info.module}`),
    h("div.page-head", h("h1", info.title), h("span.spacer"), info.lessonId && h("a.btn.sm", { href: `#/lesson/${info.lessonId}` }, "Открыть урок")),
    panel);
  page.cleanup = () => panel.cleanup();
  return page;
}

// ---------- Уведомления ----------
export async function notifications() {
  const { items } = await get("/api/notifications");
  if (state.unread) {
    post("/api/notifications/read").catch(() => {});
    state.unread = 0;
  }
  return h("div.page.narrow",
    h("div.page-head", h("h1", "Уведомления")),
    h("div.card", items.length
      ? h("div.list", items.map((n) => h(n.link ? "a.item" : "div.item", { href: n.link || null },
          h("div.item-main", h("b", { style: n.isRead ? "font-weight:500" : "" }, n.text), h("span", dateTime(n.createdAt))), !n.isRead && h("span.badge.brand", "Новое"))))
      : h("div.empty", h("b", "Пока пусто"), "Здесь появятся ответы учителя и новые задания.")));
}

// ---------- Профиль ----------
export async function profile() {
  const u = state.user;
  return h("div.page.narrow",
    h("div.page-head", h("h1", "Профиль")),
    u.mustChange && h("div.b-warn", h("b.t", "Временный пароль"), "Придумайте свой пароль — временный знает учитель."),
    h("div.card", h("h2", "Личные данные"),
      form([{ name: "name", label: "Имя и фамилия", value: u.name, required: true }, { node: h("div.muted.small", `E-mail: ${u.email} · в школе с ${dateFull(u.createdAt)}`) }], {
        onSubmit: async (v) => { await patch("/api/me", v); await refreshMe(); toast("Сохранено"); },
      })),
    h("div.card", h("h2", "Пароль"),
      form(
        [
          { name: "current", label: u.mustChange ? "Временный пароль" : "Текущий пароль", type: "password", autocomplete: "current-password", required: true },
          { name: "next", label: "Новый пароль", type: "password", autocomplete: "new-password", minlength: 8, hint: "Не короче 8 символов", required: true },
        ],
        { submit: "Сменить пароль", onSubmit: async (v, node) => { await post("/api/me/password", v); await refreshMe(); node.reset(); toast("Пароль изменён"); if (u.mustChange) location.hash = isStaff() ? "#/teacher" : "#/dashboard"; } },
      )),
    !isStaff() && !DEMO && h("div.card", h("h2", "Группа"),
      h("p.muted", u.group ? `Вы в группе «${u.group.name}»${u.group.teacher ? `, учитель — ${u.group.teacher}` : ""}. Чтобы перейти в другую, введите её код.` : "Вы пока не состоите в группе."),
      joinGroupForm()),
  );
}

// ---------- Сертификат ----------
export async function certificate() {
  const c = await get("/api/certificate");
  if (!c.ready) {
    return h("div.page.narrow", h("div.page-head", h("h1", "Сертификат")),
      h("div.card.empty", h("b", "Сертификат ещё не готов"), `Осталось пройти ${count(c.left, "урок", "урока", "уроков")}.`,
        h("div", { style: "margin-top:14px" }, h("a.btn.primary", { href: "#/course" }, "К урокам"))));
  }
  return h("div.page.narrow",
    h("div.page-head.no-print", h("h1", "Сертификат"), h("span.spacer"), h("button.btn.primary", { type: "button", onclick: () => window.print() }, "Распечатать или сохранить в PDF")),
    h("div.cert",
      h("span.ar", { lang: "ar", dir: "rtl" }, "وَرَتِّلِ ٱلْقُرْءَانَ تَرْتِيلًا"),
      h("div.muted", c.school),
      h("h1", "Сертификат"),
      h("div.muted", "подтверждает, что"),
      h("div.name", c.name),
      h("div", `прошёл(а) курс таджвида по риваяту Хафса от Асыма: ${count(c.lessons, "урок", "урока", "уроков")}, средний результат тестов — ${c.score}%.`),
      h("div.muted", { style: "margin-top:14px" }, dateFull(c.date))));
}
