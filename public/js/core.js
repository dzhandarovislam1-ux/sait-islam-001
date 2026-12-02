// Общие функции интерфейса: создание элементов, запросы к серверу, окна, форматирование.

// Демо-режим (GitHub Pages): страница помечена атрибутом data-demo, сервера нет
export const DEMO = document.documentElement.hasAttribute("data-demo");
const demo = DEMO ? import("./demo.js") : null;
export const fileUrl = (id) => (DEMO ? demoFileUrlSync(id) : `/api/files/${id}`);
let demoFileUrlSync = () => "";
demo?.then((m) => (demoFileUrlSync = m.demoFileUrl));

// Шрифты подключаем без блокировки: если Google Fonts недоступен, сайт всё равно откроется
document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,600&display=swap" }));

export const state = { user: null, unread: 0, school: "Школа таджвида", ref: null };

// h("div.card", { onclick }, "текст", узел, [узлы]) — короткая запись для DOM
export function h(tag, attrs, ...children) {
  if (attrs == null || typeof attrs !== "object" || attrs instanceof Node || Array.isArray(attrs)) {
    children.unshift(attrs);
    attrs = {};
  }
  const [name, ...classes] = tag.split(".");
  const node = document.createElement(name || "div");
  if (classes.length) node.className = classes.join(" ");
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key === "html") node.innerHTML = value; // только для строк, прошедших fmt()
    else if (key === "class") node.className += (node.className ? " " : "") + value;
    else if (key === "value") node.value = value;
    else if (key === "checked" || key === "disabled" || key === "selected") node[key] = !!value;
    else node.setAttribute(key, value === true ? "" : value);
  }
  append(node, children);
  return node;
}
function append(node, children) {
  for (const child of children) {
    if (child == null || child === false) continue;
    if (Array.isArray(child)) append(node, child);
    else node.append(child instanceof Node ? child : String(child));
  }
}

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

const AR = "\\u0600-\\u06FF\\u0750-\\u077F\\u08A0-\\u08FF\\uFB50-\\uFDFF\\uFE70-\\uFEFF";
const AR_RUN = new RegExp(`(?:[${AR}]|\\uE000[a-z])(?:(?:[${AR}\\uE001 \\u00A0]|\\uE000[a-z])*(?:[${AR}\\uE001]))?`, "g");
const AR_CHARS = new RegExp(`[${AR}]`, "g");

function marks(text) {
  // {k:текст} → цветная подсветка правила
  return esc(text).replace(/\{([a-z]):([^{}]*)\}/g, "$1$2");
}
function unmark(html) {
  return html.replace(/([a-z])/g, '<span class="tj tj-$1">').replace(//g, "</span>");
}

// Безопасное форматирование: экранирует HTML, **жирный**, подсветка правил, арабские вставки
export function fmt(text) {
  const html = marks(text)
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(AR_RUN, (run) => `<span class="ar" lang="ar" dir="rtl">${run}</span>`);
  return unmark(html);
}
// Только арабская строка (без обёрток)
export const fmtAr = (text) => unmark(marks(text));

// Многострочный текст: строки, где преобладает арабский, выводятся крупно справа налево
export function fmtLines(text) {
  return String(text ?? "")
    .split(/\r?\n/)
    .map((line) => {
      if (!line.trim()) return '<div style="height:.6em"></div>';
      const ar = (line.match(AR_CHARS) || []).length;
      const cyr = (line.match(/[а-яё]/gi) || []).length;
      return ar > cyr ? `<div class="ar ar-line" lang="ar">${fmtAr(line)}</div>` : `<div>${fmt(line)}</div>`;
    })
    .join("");
}

// ---------- Запросы ----------
export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export async function api(method, url, body) {
  if (DEMO) {
    try {
      return await (await demo).demoApi(method, url, body);
    } catch (err) {
      if (err.status === 401 && state.user) {
        state.user = null;
        location.hash = "#/login";
      }
      throw new ApiError(err.message || "Ошибка", err.status || 400);
    }
  }
  const options = { method, headers: { "X-Requested-With": "tajwid" }, credentials: "same-origin" };
  if (body !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(url, options);
  } catch {
    throw new ApiError("Нет связи с сервером. Проверьте интернет.", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && state.user) {
      state.user = null;
      location.hash = "#/login";
    }
    throw new ApiError(data.error || "Что-то пошло не так", res.status);
  }
  return data;
}
export const get = (url) => api("GET", url);
export const post = (url, body = {}) => api("POST", url, body);
export const patch = (url, body = {}) => api("PATCH", url, body);
export const del = (url) => api("DELETE", url);

export async function upload(blob) {
  if (DEMO) return (await demo).demoUpload(blob);
  let res;
  try {
    res = await fetch("/api/upload", {
      method: "POST",
      headers: { "X-Requested-With": "tajwid", "Content-Type": blob.type || "application/octet-stream" },
      body: blob,
      credentials: "same-origin",
    });
  } catch {
    throw new ApiError("Не удалось загрузить файл. Проверьте интернет.", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || "Не удалось загрузить файл", res.status);
  return data;
}

export async function loadRef() {
  if (!state.ref) {
    const ref = await get("/api/reference");
    ref.makhrajById = Object.fromEntries(ref.makharij.map((m) => [m.id, m]));
    ref.letterByCh = Object.fromEntries(ref.letters.map((l) => [l.ch, l]));
    ref.sifatById = Object.fromEntries(ref.sifatInfo.map((s) => [s.id, s]));
    ref.areaById = Object.fromEntries(ref.areas.map((a) => [a.id, a]));
    state.ref = ref;
  }
  return state.ref;
}

// ---------- Сообщения и окна ----------
let toastBox;
export function toast(message, kind = "") {
  if (!toastBox) document.body.append((toastBox = h("div.toasts", { role: "status", "aria-live": "polite" })));
  const node = h("div.toast", { class: kind }, message);
  toastBox.append(node);
  setTimeout(() => node.remove(), kind === "error" ? 6000 : 3500);
}
export const fail = (err) => toast(err?.message || "Ошибка", "error");

export function modal(title, content, { wide = false } = {}) {
  const close = () => {
    back.remove();
    document.removeEventListener("keydown", onKey);
  };
  const onKey = (e) => e.key === "Escape" && close();
  const box = h("div.modal", { class: wide ? "wide" : "", role: "dialog", "aria-modal": "true", "aria-label": title }, h("h2", title), content);
  const back = h("div.modal-back", { onmousedown: (e) => e.target === back && close() }, box);
  document.addEventListener("keydown", onKey);
  document.body.append(back);
  box.querySelector("input, textarea, select, button")?.focus();
  return close;
}

export function confirmBox(title, text, okLabel = "Да", danger = false) {
  return new Promise((resolve) => {
    const close = modal(
      title,
      h("div.stack", h("p.muted", { style: "margin:0" }, text),
        h("div.row", h("span.spacer"),
          h("button.btn", { onclick: () => (close(), resolve(false)) }, "Отмена"),
          h(`button.btn.${danger ? "danger" : "primary"}`, { onclick: () => (close(), resolve(true)) }, okLabel))),
    );
  });
}

// Форма: возвращает узел; onSubmit получает объект значений и может бросить ошибку
export function form(fields, { submit = "Сохранить", onSubmit, extra = null }) {
  const error = h("div.form-error", { hidden: true, role: "alert" });
  const button = h("button.btn.primary", { type: "submit" }, submit);
  const inputs = {};
  const rows = fields.map((f) => {
    if (f.node) return f.node;
    let input;
    if (f.type === "textarea") input = h("textarea", { name: f.name, rows: f.rows || 4, placeholder: f.placeholder, value: f.value ?? "" });
    else if (f.type === "select") input = h("select", { name: f.name }, f.options.map(([v, label]) => h("option", { value: v, selected: String(v) === String(f.value ?? "") }, label)));
    else if (f.type === "checkbox") {
      input = h("input", { type: "checkbox", name: f.name, checked: !!f.value });
      inputs[f.name] = input;
      return h("label.check", input, h("span", f.label, f.hint && h("small.muted", { style: "display:block" }, f.hint)));
    } else input = h("input", { type: f.type || "text", name: f.name, value: f.value ?? "", placeholder: f.placeholder, autocomplete: f.autocomplete, required: f.required, minlength: f.minlength, min: f.min, max: f.max });
    inputs[f.name] = input;
    return h("label.field", h("span", f.label), input, f.hint && h("small", f.hint));
  });
  const node = h("form.form", { novalidate: true }, rows, error, h("div.row", extra, h("span.spacer"), button));
  node.addEventListener("submit", async (e) => {
    e.preventDefault();
    const values = {};
    for (const [name, input] of Object.entries(inputs)) values[name] = input.type === "checkbox" ? input.checked : input.value;
    error.hidden = true;
    button.disabled = true;
    try {
      await onSubmit(values, node);
    } catch (err) {
      error.textContent = err.message || "Ошибка";
      error.hidden = false;
    } finally {
      button.disabled = false;
    }
  });
  node.inputs = inputs;
  return node;
}

// ---------- Форматирование ----------
const dateFmt = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long" });
const dateYearFmt = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit" });
const shortFmt = new Intl.DateTimeFormat("ru-RU", { day: "2-digit", month: "2-digit" });
const weekdayFmt = new Intl.DateTimeFormat("ru-RU", { weekday: "long", day: "numeric", month: "long" });

export const date = (ts) => (ts ? (new Date(ts).getFullYear() === new Date().getFullYear() ? dateFmt : dateYearFmt).format(ts) : "—");
export const dateFull = (ts) => (ts ? dateYearFmt.format(ts) : "—");
export const dateTime = (ts) => (ts ? `${date(ts)}, ${timeFmt.format(ts)}` : "—");
export const dayTime = (ts) => `${weekdayFmt.format(ts)}, ${timeFmt.format(ts)}`;
export const shortDate = (ts) => shortFmt.format(ts);

export function plural(n, one, few, many) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  return b === 1 ? one : many;
}
export const count = (n, one, few, many) => `${n} ${plural(n, one, few, many)}`;

export function ago(ts) {
  if (!ts) return "не заходил(а)";
  const min = Math.round((Date.now() - ts) / 60000);
  if (min < 2) return "только что";
  if (min < 60) return `${count(min, "минуту", "минуты", "минут")} назад`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `${count(hours, "час", "часа", "часов")} назад`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${count(days, "день", "дня", "дней")} назад`;
  return date(ts);
}

export const STATUS = {
  none: ["Не сдано", ""],
  submitted: ["На проверке", "warn"],
  accepted: ["Принято", "ok"],
  revision: ["На доработку", "danger"],
};
export const statusBadge = (status, grade) => {
  const [label, kind] = STATUS[status] || STATUS.none;
  return h("span.badge", { class: kind }, status === "accepted" && grade ? `Принято · ${grade}` : label);
};
export const initials = (name) => (name || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

// Значки (контур, 24×24)
const ICONS = {
  home: "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10",
  book: "M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 21V5M8 7h7M8 11h7",
  mic: "M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zM5 11a7 7 0 0014 0M12 18v3",
  mouth: "M3 12c3-5 6-5 9-3 3-2 6-2 9 3-3 5-6 6-9 6s-6-1-9-6zM3 12h18",
  abc: "M4 18l4-12 4 12M5.5 14h5M15 6v12M15 12a3 3 0 106 0 3 3 0 00-6 0",
  target: "M12 3a9 9 0 100 18 9 9 0 000-18zM12 8a4 4 0 100 8 4 4 0 000-8zM12 12h.01",
  check: "M4 12l5 5L20 6",
  users: "M16 19v-1a4 4 0 00-4-4H7a4 4 0 00-4 4v1M9.500 10a3.500 3.500 0 100-7 3.500 3.500 0 000 7zM21 19v-1a4 4 0 00-3-3.850M15.500 3.200a3.500 3.500 0 010 6.600",
  group: "M4 6h16v12H4zM4 10h16M9 6v12",
  bell: "M6 9a6 6 0 0112 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 004 0",
  chart: "M4 20V10M10 20V4M16 20v-8M22 20H2",
  edit: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4",
  cal: "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5",
  cog: "M12 9a3 3 0 100 6 3 3 0 000-6zM4 12h2M18 12h2M12 4v2M12 18v2M6.300 6.300l1.400 1.400M16.300 16.300l1.400 1.400M6.300 17.700l1.400-1.400M16.300 7.700l1.400-1.400",
  menu: "M4 7h16M4 12h16M4 17h16",
  sun: "M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M4 12H2M22 12h-2M5 5l1.500 1.500M17.500 17.500L19 19M5 19l1.500-1.500M17.500 6.500L19 5",
  out: "M10 4H5v16h5M15 8l4 4-4 4M19 12H9",
  star: "M12 3l2.700 5.700 6.300.800-4.600 4.300 1.200 6.200L12 17l-5.600 3 1.200-6.200L3 9.500l6.300-.800z",
  table: "M4 5h16v14H4zM4 10h16M4 15h16M10 5v14",
  megaphone: "M4 10v4h3l6 4V6l-6 4zM16 9a4 4 0 010 6M18.500 6.500a8 8 0 010 11",
  task: "M6 4h12v16H6zM9 9h6M9 13h6M9 17h3",
};
export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", ICONS[name] || ICONS.book);
  svg.append(path);
  return svg;
}

export function ring(percent) {
  const r = 54;
  const len = 2 * Math.PI * r;
  const node = h("div.ring", { role: "img", "aria-label": `Пройдено ${percent}%` });
  node.innerHTML = `<svg viewBox="0 0 132 132" width="132" height="132"><circle cx="66" cy="66" r="${r}"/><circle class="v" cx="66" cy="66" r="${r}" stroke-dasharray="${len}" stroke-dashoffset="${len * (1 - percent / 100)}"/></svg><b>${Math.round(percent)}%</b>`;
  return node;
}

export const go = (hash) => (location.hash = hash);
export const isStaff = () => state.user && state.user.role !== "student";

// ---------- Тема, логотип, текущий пользователь ----------
function applyTheme(theme) {
  if (theme) document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
}
try {
  applyTheme(localStorage.getItem("theme"));
} catch {}
function toggleTheme() {
  const set = document.documentElement.dataset.theme;
  const dark = set ? set === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  const next = dark ? "light" : "dark";
  applyTheme(next);
  try {
    localStorage.setItem("theme", next);
  } catch {}
}
export const themeButton = () => h("button.icon-btn", { type: "button", title: "Светлая / тёмная тема", "aria-label": "Сменить тему", onclick: toggleTheme }, icon("sun"));
export const brand = (href = "#/") => h("a.brand", { href }, h("span.brand-mark", { "aria-hidden": "true" }, "ت"), h("span", state.school));

export async function refreshMe() {
  const me = await get("/api/me");
  state.user = me.user;
  state.unread = me.unread || 0;
  if (me.school) state.school = me.school;
  document.title = state.school;
  return me;
}
