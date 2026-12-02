// Справочные разделы: схема махраджей, буквы и сыфаты, тренажёр.
import { h, get, state, fmt, modal, fail } from "../core.js";
import { createMouth } from "../mouth.js";
import { makhrajInfo, letterCard, AREA_ORDER } from "../blocks.js";

// ---------- Махраджи ----------
export async function makharij(params, query) {
  const ref = state.ref;
  const mouth = createMouth({ labels: true });
  const info = h("div");
  const chips = [];
  const select = (m) => {
    mouth.select(m.id);
    info.replaceChildren(makhrajInfo(m));
    chips.forEach((c) => c.classList.toggle("active", c.dataset.id === m.id));
  };
  const areas = AREA_ORDER.map((areaId) => {
    const area = ref.areaById[areaId];
    return h("div.stack-sm",
      h("div", h("b", area.name), h("span.muted.small", ` — ${area.ru.toLowerCase()}`)),
      h("div.chips", ref.makharij.filter((m) => m.area === areaId).map((m) => {
        const chip = h("button.chip", { type: "button", "data-id": m.id, title: m.name, onclick: () => select(m) }, h("span.ar", { lang: "ar", dir: "rtl" }, m.letters.join(" ")));
        chips.push(chip);
        return chip;
      })));
  });
  select(ref.makhrajById[query.get("m")] || ref.makharij[1]);
  return h("div.page",
    h("div.page-head", h("div", h("h1", "Махраджи"), h("p", "17 мест выхода букв в пяти областях. Нажмите на буквы — схема покажет место и положение языка."))),
    h("div.split", { style: "grid-template-columns:minmax(0,1fr) minmax(0,1.15fr)" },
      h("div.card", { style: "position:sticky;top:16px" }, mouth),
      h("div.stack", h("div.card", h("div.stack", areas)), h("div.card", info))),
    h("div.card",
      h("h2", "Как найти махрадж буквы"),
      h("p", { html: fmt("Произнесите букву с сукуном, поставив перед ней хамзу с огласовкой: أَبْ، أَتْ، أَقْ. Там, где звук остановился, и находится её махрадж.") }),
      h("p.muted", { style: "margin:0" }, "Схема показывает разрез головы сбоку: лицо обращено влево. Красная точка — место, где смыкаются или сближаются органы речи.")),
  );
}

// ---------- Буквы и сыфаты ----------
const FILTERS = [
  ["all", "Все буквы"], ["istila", "Твёрдые (истиля)"], ["hams", "Хамс"], ["shidda", "Шидда"], ["tawassut", "Тавассут"],
  ["itbaq", "Итбак"], ["qalqala", "Калькаля"], ["safir", "Сафир"], ["idhlaq", "Изляк"], ["ghunna", "Гунна"],
];

export async function alphabet() {
  const ref = state.ref;
  let filter = "all";
  const grid = h("div.letter-grid");
  const chips = h("div.chips");
  const note = h("p.muted", { style: "margin:0" });
  const open = (letter) => {
    const mouth = createMouth({ labels: false });
    mouth.select(letter.makhraj);
    modal(`Буква «${letter.name}»`, h("div.b-mouth", { style: "border:0;padding:0;background:none" }, mouth, letterCard(letter)), { wide: true });
  };
  const draw = () => {
    const info = ref.sifatById[filter];
    note.textContent = info ? `${info.name}: ${info.ru}.` : "Нажмите на букву, чтобы увидеть её махрадж и качества.";
    chips.replaceChildren(...FILTERS.map(([id, label]) => h("button.chip", { type: "button", class: filter === id ? "active" : "", onclick: () => { filter = id; draw(); } }, label)));
    grid.replaceChildren(...ref.letters.map((l) => {
      const on = filter === "all" || l.sifat.includes(filter);
      return h("button.letter", { type: "button", style: on ? "" : "opacity:.28", "aria-label": l.name, onclick: () => open(l) }, h("span.ar", { lang: "ar" }, l.ch), h("span", l.name));
    }));
  };
  draw();
  const paired = ref.sifatInfo.filter((s) => s.pair);
  const single = ref.sifatInfo.filter((s) => !s.pair);
  const row = (s) => h("tr", h("td", h("b", s.name), " ", h("span.ar", { lang: "ar", dir: "rtl" }, s.ar)), h("td", s.ru),
    h("td", s.mnemonic ? h("span.ar", { lang: "ar", dir: "rtl" }, s.mnemonic) : h("span.muted", "остальные буквы")));
  return h("div.page",
    h("div.page-head", h("div", h("h1", "Буквы и сыфаты"), h("p", "29 букв арабского алфавита: место выхода и качества каждой."))),
    h("div.card", h("div.stack", chips, note, grid)),
    h("div.card", h("h2", "Сыфаты, имеющие противоположность"),
      h("div.table-wrap", h("table", h("thead", h("tr", h("th", "Качество"), h("th", "Значение"), h("th", "Буквы"))), h("tbody", paired.map(row))))),
    h("div.card", h("h2", "Сыфаты без противоположности"),
      h("div.table-wrap", h("table", h("thead", h("tr", h("th", "Качество"), h("th", "Значение"), h("th", "Буквы"))),
        h("tbody", single.map((s) => h("tr", h("td", h("b", s.name), " ", h("span.ar", { lang: "ar", dir: "rtl" }, s.ar)), h("td", s.ru),
          h("td", h("span.ar", { lang: "ar", dir: "rtl" }, ref.letters.filter((l) => l.sifat.includes(s.id)).map((l) => l.ch).join(" "))))))))),
  );
}

// ---------- Тренажёр ----------
const shuffle = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

function makhrajQuestions(ref, n = 10) {
  return shuffle(ref.letters.filter((l) => l.ch !== "ا")).slice(0, n).map((l) => {
    const right = ref.makhrajById[l.makhraj];
    const options = shuffle([right, ...shuffle(ref.makharij.filter((m) => m.id !== right.id && m.id !== "khayshum")).slice(0, 3)]);
    return { q: `Откуда выходит буква ${l.ch} (${l.name})?`, options: options.map((m) => m.place), answer: options.indexOf(right), explain: `${right.name}: ${right.letters.join(" ")}`, makhraj: right.id };
  });
}

function sifatQuestions(ref, n = 10) {
  const pool = ["hams", "shidda", "istila", "itbaq", "qalqala", "safir", "idhlaq", "tawassut"];
  return shuffle([...pool, ...pool]).slice(0, n).map((id) => {
    const s = ref.sifatById[id];
    const yes = shuffle(ref.letters.filter((l) => l.sifat.includes(id)))[0];
    const no = shuffle(ref.letters.filter((l) => !l.sifat.includes(id) && l.ch !== "ا")).slice(0, 3);
    const options = shuffle([yes, ...no]);
    return { q: `Какая буква обладает качеством «${s.name}» (${s.ru.toLowerCase()})?`, options: options.map((l) => l.ch), answer: options.indexOf(yes), explain: `Буквы с качеством «${s.name}»: ${ref.letters.filter((l) => l.sifat.includes(id)).map((l) => l.ch).join(" ")}` };
  });
}

function run(box, title, questions, restart) {
  let i = 0;
  let right = 0;
  const wrong = [];
  const step = () => {
    if (i >= questions.length) {
      const percent = Math.round((right / questions.length) * 100);
      return box.replaceChildren(
        h("div.card.center", { style: "padding:32px 20px" },
          h("div.stat", h("b", { style: "font-size:3rem" }, `${percent}%`), h("span", `Верно ${right} из ${questions.length}`)),
          h("p", { style: "margin-top:12px" }, percent === 100 ? "Без единой ошибки. Ма ша Аллах!" : percent >= 70 ? "Хороший результат. Повторите темы, где были ошибки." : "Стоит повторить уроки и попробовать снова."),
          wrong.length > 0 && h("div.stack-sm", { style: "text-align:left;margin:0 auto 16px;max-width:560px" }, h("b", "Где были ошибки"),
            wrong.map((q) => h("div.small", h("span", { html: fmt(q.q) }), q.lesson && h("span.muted", " — урок «", h("a", { href: `#/lesson/${q.lessonId}` }, q.lesson), "»")))),
          h("div.row", { style: "justify-content:center" }, h("button.btn.primary", { type: "button", onclick: restart }, "Ещё раз"), h("button.btn", { type: "button", onclick: () => window.dispatchEvent(new HashChangeEvent("hashchange")) }, "Выбрать режим"))));
    }
    const item = questions[i];
    let answered = false;
    const mouth = item.makhraj ? createMouth({ labels: false }) : null;
    const explain = h("div.explain", { hidden: true, html: fmt(item.explain || "") });
    const nextBtn = h("button.btn.primary", { type: "button", hidden: true, onclick: () => { i++; step(); } }, i + 1 < questions.length ? "Дальше →" : "Результат");
    const options = item.options.map((opt, oi) =>
      h("button.opt", {
        type: "button",
        onclick: () => {
          if (answered) return;
          answered = true;
          const ok = oi === item.answer;
          if (ok) right++;
          else wrong.push(item);
          options.forEach((b, bi) => {
            b.disabled = true;
            if (bi === item.answer) (b.classList.add("right"), (b.firstChild.textContent = "✓"));
            else if (bi === oi) (b.classList.add("wrong"), (b.firstChild.textContent = "✕"));
          });
          explain.hidden = !item.explain;
          mouth?.select(item.makhraj);
          nextBtn.hidden = false;
          nextBtn.focus();
        },
      }, h("span.mark"), h("span", { html: fmt(opt) })));
    box.replaceChildren(
      h("div.card",
        h("div.row", h("b", title), h("span.spacer"), h("span.muted.small", `Вопрос ${i + 1} из ${questions.length} · верно ${right}`)),
        h("div.progress", { style: "margin:12px 0 18px" }, h("span", { style: `width:${(i / questions.length) * 100}%` })),
        h("div", { class: mouth ? "b-mouth" : "", style: mouth ? "border:0;padding:0;background:none" : "" },
          mouth,
          h("div.q", h("b", { style: "font-size:1.15rem", html: fmt(item.q) }), options, explain, h("div.row", h("span.spacer"), nextBtn)))));
  };
  step();
}

export async function trainer() {
  const ref = state.ref;
  const box = h("div.stack");
  const modes = [
    ["Правила по урокам", "Вопросы из тестов пройденных уроков в случайном порядке.", async () => (await get("/api/trainer?n=10")).questions],
    ["Махрадж буквы", "Показана буква — выберите, откуда она выходит. После ответа схема покажет место.", async () => makhrajQuestions(ref)],
    ["Сыфаты букв", "Найдите букву с нужным качеством: хамс, шидда, истиля, калькаля и другие.", async () => sifatQuestions(ref)],
  ];
  const start = async ([title, , make]) => {
    try {
      const questions = await make();
      if (!questions.length) return fail(new Error("Пока нет вопросов — пройдите первый урок"));
      run(box, title, questions, () => start([title, "", make]));
    } catch (err) {
      fail(err);
    }
  };
  box.append(h("div.grid.cols-3", modes.map((m) =>
    h("div.card", h("h2", m[0]), h("p.muted", m[1]), h("button.btn.primary", { type: "button", onclick: () => start(m) }, "Начать")))));
  return h("div.page", h("div.page-head", h("div", h("h1", "Тренажёр"), h("p", "Десять вопросов за подход. Ошибки разбираются сразу."))), box);
}
