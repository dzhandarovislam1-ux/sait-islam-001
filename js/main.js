// Точка входа: маршруты, каркас страницы, меню.
import { h, state, get, post, icon, initials, isStaff, toast, loadRef, brand, themeButton, refreshMe } from "./core.js";
import * as pub from "./views/public.js";
import * as student from "./views/student.js";
import * as reference from "./views/reference.js";
import * as teacher from "./views/teacher.js";
import * as manage from "./views/manage.js";

// [шаблон адреса, страница, кому доступна: null — всем, "any" — вошедшим, "staff", "admin"]
const ROUTES = [
  ["", pub.landing, null],
  ["login", pub.login, null],
  ["register", pub.register, null],
  ["dashboard", student.dashboard, "any"],
  ["course", student.course, "any"],
  ["lesson/:id", student.lesson, "any"],
  ["tasks", student.tasks, "any"],
  ["task/:key", student.task, "any"],
  ["notifications", student.notifications, "any"],
  ["profile", student.profile, "any"],
  ["certificate", student.certificate, "any"],
  ["makharij", reference.makharij, "any"],
  ["alphabet", reference.alphabet, "any"],
  ["trainer", reference.trainer, "any"],
  ["teacher", teacher.overview, "staff"],
  ["teacher/review", teacher.queue, "staff"],
  ["teacher/review/:id", teacher.review, "staff"],
  ["teacher/students", teacher.students, "staff"],
  ["teacher/student/:id", teacher.studentCard, "staff"],
  ["teacher/journal", teacher.journal, "staff"],
  ["teacher/groups", manage.groups, "staff"],
  ["teacher/assignments", manage.assignments, "staff"],
  ["teacher/feed", manage.feed, "staff"],
  ["teacher/lessons", manage.lessons, "staff"],
  ["teacher/lesson-edit/:id", manage.lessonEdit, "staff"],
  ["teacher/settings", manage.settings, "admin"],
].map(([pattern, view, access]) => {
  const keys = [];
  const regex = new RegExp("^" + pattern.replace(/:([a-z]+)/g, (_, k) => (keys.push(k), "([^/]+)")) + "$");
  return { regex, keys, view, access };
});

const STUDENT_NAV = [
  ["dashboard", "Главная", "home"],
  ["course", "Уроки", "book"],
  ["tasks", "Домашние задания", "mic"],
  ["makharij", "Махраджи", "mouth"],
  ["alphabet", "Буквы и сыфаты", "abc"],
  ["trainer", "Тренажёр", "target"],
];
const TEACHER_NAV = [
  ["teacher", "Сводка", "chart"],
  ["teacher/review", "Проверка работ", "check"],
  ["teacher/students", "Ученики", "users"],
  ["teacher/journal", "Журнал", "table"],
  ["teacher/groups", "Группы", "group"],
  ["teacher/assignments", "Задания", "task"],
  ["teacher/feed", "Объявления и занятия", "megaphone"],
  ["teacher/lessons", "Уроки курса", "edit"],
];

const root = document.getElementById("app");
let cleanup = null;
let pendingCount = 0;

// ---------- Каркас ----------
function navLink([path, label, ic], current) {
  const active = current === path || (path !== "teacher" && current.startsWith(path + "/")) || (path === "course" && current.startsWith("lesson/")) || (path === "tasks" && current.startsWith("task/")) || (path === "teacher/students" && current.startsWith("teacher/student/")) || (path === "teacher/lessons" && current.startsWith("teacher/lesson-edit"));
  return h("a", { href: `#/${path}`, class: active ? "active" : "", "aria-current": active ? "page" : null }, icon(ic), label,
    path === "teacher/review" && pendingCount > 0 && h("span.count", pendingCount));
}

function shell(content, current) {
  const u = state.user;
  const app = h("div.app");
  const close = () => app.classList.remove("nav-open");
  const bell = () => h("a.icon-btn", { href: "#/notifications", title: "Уведомления", "aria-label": `Уведомления${state.unread ? `: ${state.unread} новых` : ""}` }, icon("bell"), state.unread > 0 && h("span.dot"));
  const sidebar = h("aside.sidebar", { onclick: (e) => e.target.closest("a") && close() },
    brand(isStaff() ? "#/teacher" : "#/dashboard"),
    isStaff() && h("div.nav-title", "Учитель"),
    isStaff() && h("nav.nav", { "aria-label": "Панель учителя" }, TEACHER_NAV.map((n) => navLink(n, current)),
      u.role === "admin" && navLink(["teacher/settings", "Настройки школы", "cog"], current)),
    h("div.nav-title", isStaff() ? "Курс" : "Обучение"),
    h("nav.nav", { "aria-label": "Обучение" }, STUDENT_NAV.filter((n) => !isStaff() || !["dashboard", "tasks"].includes(n[0])).map((n) => navLink(n, current))),
    h("div.side-foot",
      h("div.row", { style: "flex-wrap:nowrap" },
        h("a.me", { href: "#/profile", style: "flex:1" }, h("span.avatar", initials(u.name)), h("div", h("b", u.name), h("span", u.role === "admin" ? "Администратор" : u.role === "teacher" ? "Учитель" : u.group?.name || "Без группы"))),
        bell()),
      h("div.row", themeButton(), h("button.btn.ghost.sm", { type: "button", onclick: logout }, icon("out"), "Выйти"))),
  );
  const topbar = h("header.topbar",
    h("button.icon-btn", { type: "button", "aria-label": "Меню", onclick: () => app.classList.toggle("nav-open") }, icon("menu")),
    brand(isStaff() ? "#/teacher" : "#/dashboard"), bell());
  app.addEventListener("click", (e) => e.target === app && close());
  app.append(sidebar, h("div.main", topbar, h("main", { id: "main" }, content)));
  return app;
}

async function logout() {
  await post("/api/auth/logout").catch(() => {});
  state.user = null;
  location.hash = "#/";
}

// ---------- Маршрутизация ----------
async function render() {
  const [path, queryString = ""] = location.hash.replace(/^#\/?/, "").split("?");
  const current = path.replace(/\/$/, "");
  const query = new URLSearchParams(queryString);
  let match = null;
  for (const route of ROUTES) {
    const m = current.match(route.regex);
    if (m) {
      const params = {};
      route.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
      match = { route, params };
      break;
    }
  }
  if (!match) return (location.hash = state.user ? (isStaff() ? "#/teacher" : "#/dashboard") : "#/");

  const { route, params } = match;
  if (route.access && !state.user) {
    sessionStorage.setItem("after-login", location.hash);
    return (location.hash = "#/login");
  }
  if (!route.access && state.user) return (location.hash = isStaff() ? "#/teacher" : "#/dashboard");
  if ((route.access === "staff" && !isStaff()) || (route.access === "admin" && state.user.role !== "admin")) return (location.hash = "#/dashboard");
  if (isStaff() && current === "dashboard") return (location.hash = "#/teacher");

  cleanup?.();
  cleanup = null;
  if (!root.firstChild) root.append(h("div.loading", "Загрузка…"));

  let content;
  try {
    if (state.user) {
      await loadRef();
      pendingCount = (await refreshMe()).pending || 0;
    }
    content = await route.view(params, query);
  } catch (err) {
    if (err.status === 401) return;
    content = h("div.page.narrow", h("div.card.empty", h("b", "Не удалось открыть страницу"), err.message,
      h("div", { style: "margin-top:14px" }, h("a.btn", { href: state.user ? "#/course" : "#/" }, "Вернуться"))));
  }
  cleanup = content.cleanup || null;
  root.replaceChildren(state.user ? shell(content, current) : content);
  window.scrollTo(0, 0);
  document.getElementById("main")?.querySelector("h1")?.setAttribute("tabindex", "-1");
}

window.addEventListener("hashchange", render);

// Раз в минуту обновляем счётчик уведомлений
setInterval(async () => {
  if (!state.user || document.hidden) return;
  try {
    const before = state.unread;
    const me = await get("/api/me");
    state.unread = me.unread || 0;
    if (state.unread > before) {
      toast("Новое уведомление");
      document.querySelectorAll(".icon-btn[href='#/notifications']").forEach((b) => !b.querySelector(".dot") && b.append(h("span.dot")));
    }
  } catch {}
}, 60_000);

(async function boot() {
  try {
    await refreshMe();
  } catch {
    root.replaceChildren(h("div.loading", "Сервер недоступен. Обновите страницу позже."));
    return;
  }
  render();
})();
