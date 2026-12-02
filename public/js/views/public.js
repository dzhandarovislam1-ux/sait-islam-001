// Открытые страницы: главная, вход, регистрация.
import { h, get, post, form, state, icon, count, brand, themeButton, refreshMe, fmt, DEMO } from "../core.js";
import { createMouth } from "../mouth.js";
import { girihStar, rosette, lattice, arches, starFrame, seal, phoneScreens } from "../art.js";

// Демо: вход учителя или администратора одной кнопкой
async function enterDemo(role) {
  await post(`/api/auth/demo-${role}`);
  await refreshMe();
  location.hash = role === "admin" ? "#/teacher/settings" : "#/teacher";
}
const teacherDemoButton = (cls = "btn", label = "Войти как учитель (демо)") => DEMO && h(`button.${cls}`, { type: "button", onclick: () => enterDemo("teacher") }, label);
const adminDemoButton = (cls = "btn", label = "Войти как администратор (демо)") => DEMO && h(`button.${cls}`, { type: "button", onclick: () => enterDemo("admin") }, label);
const demoNote = () => DEMO && h("div.b-tip",
  h("b.t", "Демо-версия"),
  h("div", "Ученик: введите любое имя, любой e-mail и пароль от 8 символов. Прогресс сохранится только в этом браузере."),
  h("div", { style: "margin-top:10px" }, "Учитель и администратор входят без пароля:"),
  h("div.row", { style: "margin-top:8px" }, teacherDemoButton("btn.sm.primary"), adminDemoButton("btn.sm")));

const scrollToId = (id) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

const head = (withLinks = false) =>
  h("header.l-nav",
    h("div.l-nav-in",
      brand("#/"),
      withLinks && h("nav.l-links", { "aria-label": "Разделы" },
        [["about", "О школе"], ["live", "Махраджи"], ["program", "Программа"], ["contact", "Контакты"]].map(([id, label]) =>
          h("button", { type: "button", onclick: () => scrollToId(id) }, label))),
      h("span.spacer"),
      themeButton(),
      h("a.l-pill", { href: "#/login" }, "Войти")));

const FEATURES = [
  ["mouth", "Схемы махраджей", "Интерактивный разрез речевого аппарата: видно, где рождается каждая буква и как стоит язык."],
  ["mic", "Запись чтения", "В каждом задании вы записываете голос прямо в браузере, а учитель слушает и исправляет ошибки."],
  ["check", "Тесты после уроков", "Короткая проверка с разбором ответов. Следующий урок открывается, когда тема усвоена."],
  ["users", "Живой учитель", "Оценки, комментарии и голосовые ответы от преподавателя — как на занятии с устазом."],
  ["target", "Тренажёр правил", "Повторение пройденного в случайном порядке: правила нун сакина, мадды, калькаля."],
  ["star", "Сертификат", "После прохождения всех уроков вы получаете именной сертификат школы."],
];

const LIVE = ["halq-aqsa", "halq-wasat", "halq-adna", "lisan-aqsa", "lisan-wasat", "lisan-hafa", "lisan-ra", "lisan-asal", "lisan-lithawi", "shafatan", "khayshum"];

function liveMakharij(ref) {
  const mouth = createMouth({ labels: true });
  const big = h("div.lv-letters", { lang: "ar", dir: "rtl" });
  const name = h("h3.serif");
  const place = h("p.muted");
  const chips = h("div.chips");
  let i = 0;
  let auto = true;
  const show = (id) => {
    const m = ref.makhrajById[id];
    mouth.select(id);
    big.textContent = m.letters.join(" ");
    name.textContent = m.name;
    place.textContent = m.place;
    [big, name, place].forEach((n) => { n.classList.remove("pop"); void n.offsetWidth; n.classList.add("pop"); });
    [...chips.children].forEach((c) => c.classList.toggle("active", c.dataset.id === id));
  };
  LIVE.forEach((id) => chips.append(h("button.chip", { type: "button", "data-id": id, onclick: () => { auto = false; show(id); } }, h("span.ar", { lang: "ar", dir: "rtl" }, ref.makhrajById[id].letters.join(" ")))));
  show(LIVE[0]);
  const timer = setInterval(() => auto && !document.hidden && show(LIVE[(i = (i + 1) % LIVE.length)]), 2600);
  const node = h("section.l-live", { id: "live" },
    h("div.l-live-art.reveal", mouth),
    h("div.l-live-text.reveal",
      h("span.l-kicker", "Живая схема"),
      h("h2.l-h2", "Посмотрите, где рождается звук"),
      h("p.muted", "Семнадцать махраджей — мест выхода букв. Схема сама показывает их по очереди: где смыкается язык, как стоят губы, куда идёт воздух. Нажмите на буквы, чтобы остановиться на нужной."),
      h("div.lv-card", big, name, place),
      chips));
  node.stop = () => clearInterval(timer);
  return node;
}

export async function landing() {
  const [meta, ref] = await Promise.all([get("/api/meta"), get("/api/reference")]);
  ref.makhrajById = Object.fromEntries(ref.makharij.map((m) => [m.id, m]));
  state.school = meta.school;
  document.title = meta.school;

  const phone = phoneScreens();
  const live = liveMakharij(ref);
  const stage = h("div.l-stage",
    starFrame(),
    h("div.l-phone", h("div.l-notch"), h("div.l-screen", phone)),
    h("span.l-spark.s1"), h("span.l-spark.s2"), h("span.l-spark.s3"),
    seal("ТАДЖВИД ОНЛАЙН · С ЖИВЫМ УЧИТЕЛЕМ · "));
  const hero = h("section.l-hero",
    h("div.l-plane.p1"), h("div.l-plane.p2"), h("div.l-plane.p3"),
    h("div.l-hero-text",
      h("span.l-kicker", "Онлайн-школа таджвида"),
      h("h1.l-title", "Читайте Коран", h("br"), h("em", "правильно")),
      h("p.l-sub", "Пошаговый курс по риваяту Хафса от Асыма: от махраджей букв до разбора суры «Аль-Фатиха». Ваше чтение слушает и исправляет живой учитель."),
      h("div.row",
        h("a.l-cta", { href: "#/register" }, "Начать обучение", h("span", { "aria-hidden": "true" }, " →")),
        h("button.l-ghost", { type: "button", onclick: () => scrollToId("live") }, "Посмотреть, как это работает")),
      DEMO && h("div.l-demo", h("span", "Демо-вход без пароля:"), teacherDemoButton("l-ghost", "как учитель"), adminDemoButton("l-ghost", "как администратор")),
      h("div.l-ayah", h("span.ar", { lang: "ar", dir: "rtl" }, "وَرَتِّلِ ٱلْقُرْءَانَ تَرْتِيلًا"), h("small", "«И читай Коран размеренным чтением» · 73:4"))),
    stage);

  // Параллакс от движения мыши
  hero.addEventListener("pointermove", (e) => {
    const r = hero.getBoundingClientRect();
    hero.style.setProperty("--mx", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    hero.style.setProperty("--my", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  });
  hero.addEventListener("pointerleave", () => { hero.style.setProperty("--mx", 0); hero.style.setProperty("--my", 0); });

  const cards = [
    [arches(), "Уроки", "30 уроков в 8 модулях: теория, примеры из Корана с цветной подсветкой правил и тест в конце."],
    [rosette(), "Махраджи и сыфаты", "Все 29 букв с качествами и схемой. Тренажёр помогает закрепить, откуда выходит каждый звук."],
    [lattice(), "Живой учитель", "Записываете чтение — учитель отвечает оценкой, текстом и голосом. Как на занятии с устазом."],
  ];

  const page = h("div.landing",
    head(true),
    h("main",
      hero,
      h("div.l-stats.reveal",
        [[meta.totals.lessons, "уроков"], [meta.modules.length, "модулей"], [meta.totals.quizzes, "вопросов в тестах"], [17, "махраджей на схеме"]].map(([n, label]) =>
          h("div", h("b.serif", n), h("span", label)))),

      h("section.l-section", { id: "about" },
        h("div.l-head.reveal", h("span.l-kicker", "Как устроено обучение"), h("h2.l-h2", "Таджвид перенимают на слух")),
        h("div.l-cards", cards.map(([art, title, text], i) =>
          h("article.l-card.reveal", { style: "transition-delay:" + i * 0.12 + "s" }, h("div.l-card-art", art), h("h3.serif", title), h("p.muted", text))))),

      live,

      h("section.l-section",
        h("div.l-head.reveal", h("span.l-kicker", "Возможности"), h("h2.l-h2", "Всё для занятий в одном месте")),
        h("div.l-features", FEATURES.map(([ic, title, text], i) =>
          h("div.l-feature.reveal", { style: "transition-delay:" + (i % 3) * 0.1 + "s" }, h("span.l-ic", icon(ic)), h("div", h("b", title), h("span.muted", text)))))),

      h("section.l-section", { id: "program" },
        h("div.l-head.reveal", h("span.l-kicker", "Программа"), h("h2.l-h2", count(meta.totals.lessons, "урок", "урока", "уроков") + " — от буквы до суры"),
          h("p.muted", "Около " + Math.round(meta.totals.minutes / 60) + " часов теории и практика после каждого урока.")),
        h("div.l-program", meta.modules.map((m, i) =>
          h("details.l-module.reveal", { open: i === 0 },
            h("summary", h("span.l-num.serif", String(i + 1).padStart(2, "0")), h("div", h("b", m.title), h("span.muted.small", m.summary)), h("span.l-plus", { "aria-hidden": "true" })),
            h("ol", m.lessons.map((l) => h("li", h("span", l.title), h("span.muted.small", l.minutes + " мин")))))))),

      h("section.l-final.reveal", { id: "contact" },
        girihStar("l-final-star"),
        h("div.l-final-in",
          h("h2.l-h2", "Начните с первого урока сегодня"),
          h("p", meta.registrationOpen ? "Регистрация занимает минуту. Если учитель дал вам код группы — укажите его при регистрации." : "Регистрация сейчас закрыта. Обратитесь к учителю школы."),
          meta.registrationOpen && h("a.l-cta", { href: "#/register" }, "Зарегистрироваться →"),
          meta.contacts && h("p.l-contacts", { html: fmt(meta.contacts) }))),
    ),
    h("footer.l-foot", h("span.ar", { lang: "ar", dir: "rtl" }, "ٱقْرَأْ"), h("span", "© " + new Date().getFullYear() + " " + meta.school)),
  );

  // Появление блоков при прокрутке
  let io = null;
  const reveal = () => page.querySelectorAll(".reveal").forEach((n) => io ? io.observe(n) : n.classList.add("in"));
  if ("IntersectionObserver" in window && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    io = new IntersectionObserver((entries) => entries.forEach((e) => e.isIntersecting && (e.target.classList.add("in"), io.unobserve(e.target))), { threshold: 0.12 });
  }
  requestAnimationFrame(reveal);
  page.cleanup = () => { phone.stop(); live.stop(); io?.disconnect(); };
  return page;
}

async function enter(url, values) {
  await post(url, values);
  await refreshMe();
  const after = sessionStorage.getItem("after-login");
  sessionStorage.removeItem("after-login");
  location.hash = state.user.mustChange ? "#/profile" : after && !after.startsWith("#/login") ? after : state.user.role === "student" ? "#/dashboard" : "#/teacher";
}

export async function login() {
  return h("div", head(),
    h("main.auth",
      demoNote(),
      h("div.card",
        h("h1", "Вход"),
        form(
          [
            { name: "email", label: "E-mail", type: "email", autocomplete: "username", required: true },
            { name: "password", label: "Пароль", type: "password", autocomplete: "current-password", required: true },
          ],
          { submit: "Войти", onSubmit: (v) => enter("/api/auth/login", v) },
        )),
      h("p.center.muted", "Ещё нет аккаунта? ", h("a", { href: "#/register" }, "Зарегистрироваться")),
      h("p.center.muted.small", "Забыли пароль? Попросите учителя сбросить его — он выдаст временный.")));
}

export async function register(params, query) {
  const meta = await get("/api/meta");
  const asTeacher = query.get("teacher") !== null;
  return h("div", head(),
    h("main.auth",
      demoNote(),
      h("div.card",
        h("h1", asTeacher ? "Регистрация учителя" : "Регистрация"),
        !meta.registrationOpen && !asTeacher
          ? h("p.muted", "Свободная регистрация закрыта. Обратитесь к учителю школы.")
          : form(
              [
                { name: "name", label: "Имя и фамилия", autocomplete: "name", required: true, hint: "Так вас будет видеть учитель" },
                { name: "email", label: "E-mail", type: "email", autocomplete: "username", required: true },
                { name: "password", label: "Пароль", type: "password", autocomplete: "new-password", required: true, minlength: 8, hint: "Не короче 8 символов" },
                asTeacher
                  ? { name: "teacherCode", label: "Код учителя", required: true, hint: "Его выдаёт администратор школы" }
                  : { name: "groupCode", label: "Код группы", value: query.get("group") || "", hint: "Необязательно. Если учитель дал вам код — введите его" },
              ],
              { submit: "Создать аккаунт", onSubmit: (v) => enter("/api/auth/register", v) },
            )),
      h("p.center.muted", "Уже есть аккаунт? ", h("a", { href: "#/login" }, "Войти")),
      !asTeacher && h("p.center.muted.small", h("a", { href: "#/register?teacher" }, "Я учитель и у меня есть код"))));
}
