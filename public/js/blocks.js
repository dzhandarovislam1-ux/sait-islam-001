// Отрисовка блоков урока, схемы махраджей и карточек букв.
import { h, fmt, fmtAr, state } from "./core.js";
import { createMouth } from "./mouth.js";

const AREA_ORDER = ["jawf", "halq", "lisan", "shafatan", "khayshum"];

export function sifatTags(letter) {
  const ref = state.ref;
  return h("div.tags", letter.sifat.map((id) => h("span.badge", { title: ref.sifatById[id]?.ru || "" }, ref.sifatById[id]?.name || id)));
}

// Описание выбранного махраджа рядом со схемой
export function makhrajInfo(m) {
  const ref = state.ref;
  if (!m) return h("div.mk-info", h("p.muted", "Выберите махрадж, чтобы увидеть место выхода букв."));
  return h(
    "div.mk-info",
    h("span.badge.gold", `${m.n} из 17 · ${ref.areaById[m.area].name}`),
    h("h3", m.name, " ", h("span.ar", { lang: "ar", dir: "rtl" }, m.ar)),
    h("span.ar.big", { lang: "ar", dir: "rtl" }, m.letters.join(" ")),
    h("dl",
      h("div", h("dt", "Место"), h("dd", m.place)),
      h("div", h("dt", "Как произносить"), h("dd", { html: fmt(m.how) })),
      h("div", h("dt", "Частая ошибка"), h("dd", { html: fmt(m.mistake) }))),
  );
}

// Схема с переключателем махраджей. ids — какие махраджи показать (по умолчанию все)
export function mouthWidget(ids, { labels = false } = {}) {
  const ref = state.ref;
  const list = (ids?.length ? ids : ref.makharij.map((m) => m.id)).map((id) => ref.makhrajById[id]).filter(Boolean);
  const mouth = createMouth({ labels });
  const info = h("div");
  const chips = h("div.chips", { role: "tablist", "aria-label": "Махраджи" });
  const select = (m) => {
    mouth.select(m?.id || null);
    info.replaceChildren(makhrajInfo(m));
    for (const chip of chips.children) chip.classList.toggle("active", chip.dataset.id === m?.id);
  };
  for (const m of list) {
    chips.append(h("button.chip", { type: "button", "data-id": m.id, onclick: () => select(m) }, h("span.ar", { lang: "ar", dir: "rtl" }, m.letters.join(" "))));
  }
  const node = h("div.b-mouth", mouth, h("div.stack-sm", chips, info));
  node.select = (id) => select(ref.makhrajById[id]);
  select(list[0]);
  return node;
}

export function letterCard(letter) {
  const ref = state.ref;
  const m = ref.makhrajById[letter.makhraj];
  return h(
    "div.stack",
    h("div.row", { style: "align-items:flex-start" },
      h("span.ar", { lang: "ar", dir: "rtl", style: "font-size:4.4rem;line-height:1.3" }, letter.ch),
      h("div", h("h3", { style: "margin:0" }, letter.name, " ", h("span.ar", { lang: "ar", dir: "rtl" }, letter.nameAr)),
        h("div.muted", `Транскрипция: ${letter.tr}`), h("div.muted", `Похоже на: ${letter.like}`))),
    h("div", h("b", "Махрадж: "), `${m.name} — ${m.place.toLowerCase()}`),
    h("div", h("b", "Твёрдость: "), letter.weight),
    h("div.stack-sm", h("b", "Сыфаты"), sifatTags(letter)),
    h("div.row", { style: "gap:18px;align-items:center" },
      (letter.ch === "ا" ? ["بَا", "قَا"] : ["َ", "ِ", "ُ", "ْ"].map((mark) => letter.ch + mark)).map((s) => h("span.ar", { lang: "ar", dir: "rtl", style: "font-size:2.4rem" }, s))),
  );
}

const TITLES = { rule: "Правило", tip: "Совет", warn: "Важно" };

export function renderBlocks(blocks) {
  const ref = state.ref;
  const out = h("div.lesson");
  for (const b of blocks) {
    switch (b.t) {
      case "p":
        out.append(h("p", { html: fmt(b.text) }));
        break;
      case "h":
        out.append(h("h2", { html: fmt(b.text) }));
        break;
      case "rule":
      case "tip":
      case "warn":
        out.append(h(`div.b-${b.t}`, h("b.t", b.title || TITLES[b.t]), h("div", { html: fmt(b.text) })));
        break;
      case "list":
        out.append(h("ul", b.items.map((item) => h("li", { html: fmt(item) }))));
        break;
      case "steps":
        out.append(h("ol", b.items.map((item) => h("li", { html: fmt(item) }))));
        break;
      case "table":
        out.append(
          h("div.table-wrap", h("table",
            h("thead", h("tr", b.head.map((c) => h("th", c)))),
            h("tbody", b.rows.map((row) => h("tr", row.map((c) => h("td", { html: fmt(c) }))))))),
        );
        break;
      case "ex":
        out.append(
          h("div.b-ex", b.items.map((item) =>
            h("div.ex", h("span.ar", { lang: "ar", html: fmtAr(item.ar) }), item.tr && h("i", item.tr), item.note && h("span.note", { html: fmt(item.note) })))),
        );
        break;
      case "ayah":
        out.append(h("div.b-ayah", h("span.ar", { lang: "ar", html: fmtAr(b.ar) }), b.note && h("small", { class: b.note.length < 90 ? "c" : "", html: fmt(b.note) })));
        break;
      case "legend":
        out.append(h("div.b-legend", { "aria-label": "Цвета правил" }, b.keys.map((k) => h("span", { class: `tj-${k}` }, h("i"), ref.marks[k] || k))));
        break;
      case "mouth":
        out.append(mouthWidget(b.ids));
        break;
      case "letters":
        out.append(h("div.letter-grid", b.chars.map((ch) => h("div.letter", h("span.ar", { lang: "ar" }, ch), h("span", ref.letterByCh[ch]?.name || "")))));
        break;
    }
  }
  return out;
}

export { AREA_ORDER };
