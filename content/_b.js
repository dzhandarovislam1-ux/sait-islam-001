// Короткие конструкторы блоков урока. Арабский текст в строках подсвечивается
// разметкой {k:текст}, где k — ключ правила из reference.marks.
const p = (text) => ({ t: "p", text });
const h = (text) => ({ t: "h", text });
const rule = (title, text) => ({ t: "rule", title, text });
const tip = (text) => ({ t: "tip", text });
const warn = (text) => ({ t: "warn", text });
const list = (...items) => ({ t: "list", items });
const steps = (...items) => ({ t: "steps", items });
const table = (head, ...rows) => ({ t: "table", head, rows });
// Примеры: ["арабский", "транскрипция", "пояснение"]
const ex = (...items) => ({ t: "ex", items: items.map(([ar, tr = "", note = ""]) => ({ ar, tr, note })) });
// Крупная арабская строка (аят, стих-памятка)
const ayah = (ar, note = "") => ({ t: "ayah", ar, note });
// Схема речевого аппарата с выбором махраджей
const mouth = (...ids) => ({ t: "mouth", ids });
// Карточки букв
const letters = (...chars) => ({ t: "letters", chars });
const legend = (...keys) => ({ t: "legend", keys });

const q = (text, options, answer, explain = "") => ({ q: text, options, answer, explain });
const hw = (text, needAudio = true) => ({ text, needAudio });

const lesson = (id, title, minutes, summary, blocks, quiz = [], homework = null) => ({
  id, title, minutes, summary, blocks, quiz, homework,
});

module.exports = { p, h, rule, tip, warn, list, steps, table, ex, ayah, mouth, letters, legend, q, hw, lesson };
