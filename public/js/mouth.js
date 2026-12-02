// Схема речевого аппарата в разрезе (лицо смотрит влево).
// Для каждого махраджа задано: подсветка места, положение языка и губ.

const NS = "http://www.w3.org/2000/svg";

// Формы языка: одинаковая структура команд, чтобы форма плавно менялась.
const ROOT = "C 251 312, 250 322, 246 332 L 150 324";
const TONGUE = {
  rest: `M 114 268 C 122 252, 150 246, 186 246 C 222 246, 248 262, 250 296 ${ROOT} C 128 320, 114 304, 112 286 Z`,
  tipUp: `M 111 249 C 120 244, 150 249, 186 248 C 222 248, 248 262, 250 296 ${ROOT} C 128 320, 116 304, 112 276 Z`,
  tipRidge: `M 106 251 C 118 246, 150 249, 186 248 C 222 248, 248 262, 250 296 ${ROOT} C 128 320, 116 304, 110 276 Z`,
  tipTeeth: `M 95 262 C 116 254, 150 248, 186 247 C 222 247, 248 262, 250 296 ${ROOT} C 128 320, 116 304, 108 272 Z`,
  tipLow: `M 111 266 C 118 249, 150 243, 186 245 C 222 246, 248 262, 250 296 ${ROOT} C 128 320, 114 304, 111 286 Z`,
  mid: `M 114 268 C 122 248, 150 231, 186 231 C 224 233, 248 262, 250 296 ${ROOT} C 128 320, 114 304, 112 286 Z`,
  side: `M 113 264 C 120 246, 150 238, 186 238 C 224 240, 248 262, 250 296 ${ROOT} C 128 320, 114 304, 112 286 Z`,
  kaf: `M 114 270 C 124 260, 160 256, 200 242 C 234 230, 256 252, 252 296 ${ROOT} C 128 320, 114 304, 112 286 Z`,
  qaf: `M 114 270 C 124 262, 170 262, 214 250 C 246 240, 262 258, 252 296 ${ROOT} C 128 320, 114 304, 112 286 Z`,
  back: `M 114 268 C 122 254, 150 250, 190 250 C 232 250, 262 268, 256 300 ${ROOT} C 128 320, 114 304, 112 286 Z`,
};

const AIR_MOUTH = "M 270 440 C 274 340, 270 280, 232 240 C 190 228, 130 248, 44 259";
const AIR_NOSE = "M 270 440 C 280 320, 290 230, 250 192 C 200 172, 120 184, 62 236";

// spot: [cx, cy, rx, ry] или path; tongue — форма языка; lip — положение нижней губы
export const POINTS = {
  jawf: { path: "M 110 251 C 126 235, 170 229, 214 233 C 236 235, 250 248, 255 268 L 290 252 C 294 300, 290 360, 285 420 L 254 420 C 250 380, 254 350, 249 330 C 252 296, 240 252, 186 246 C 150 246, 122 252, 114 266 Z", tongue: "rest", air: AIR_MOUTH },
  "halq-aqsa": { spot: [269, 404, 19, 13], tongue: "rest" },
  "halq-wasat": { spot: [271, 352, 19, 14], tongue: "back" },
  "halq-adna": { spot: [268, 296, 17, 14], tongue: "back" },
  "lisan-aqsa": { spot: [248, 256, 12, 12], tongue: "qaf" },
  "lisan-kaf": { spot: [226, 238, 12, 11], tongue: "kaf" },
  "lisan-wasat": { spot: [176, 231, 22, 9], tongue: "mid" },
  "lisan-hafa": { spot: [162, 240, 38, 8], tongue: "side" },
  "lisan-lam": { spot: [119, 245, 11, 8], tongue: "tipUp" },
  "lisan-nun": { spot: [114, 247, 9, 8], tongue: "tipUp", air: AIR_NOSE },
  "lisan-ra": { spot: [122, 245, 10, 8], tongue: "tipUp" },
  "lisan-nit": { spot: [108, 251, 9, 8], tongue: "tipRidge" },
  "lisan-asal": { spot: [110, 263, 9, 8], tongue: "tipLow" },
  "lisan-lithawi": { spot: [98, 261, 9, 7], tongue: "tipTeeth" },
  "shafa-fa": { spot: [95, 262, 9, 8], tongue: "rest", lip: "fa" },
  shafatan: { spot: [80, 258, 13, 10], tongue: "rest", lip: "closed" },
  khayshum: { path: "M 84 219 C 88 196, 114 172, 150 168 C 196 164, 242 174, 266 197 C 280 210, 286 226, 288 240 L 268 258 C 266 242, 258 226, 240 216 L 112 216 C 100 216, 90 217, 84 219 Z", tongue: "rest", lip: "closed", air: AIR_NOSE },
};

const LABELS = [
  [176, 200, "нос"],
  [300, 236, "нёбо", "out", [262, 238, 296, 232]],
  [176, 296, "язык"],
  [300, 318, "горло", "out", [288, 312, 296, 314]],
  [6, 256, "губы", "out", [44, 252, 66, 256]],
  [300, 412, "связки", "out", [286, 406, 296, 408]],
];

const el = (name, attrs = {}, ...kids) => {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...kids);
  return node;
};

export function createMouth({ labels = true } = {}) {
  const tongue = el("path", { class: "m-tongue", d: TONGUE.rest });
  const lip = el("path", { class: "m-skin m-lip", d: "M 92 263 C 80 262, 64 266, 68 277 C 70 286, 82 289, 92 286 Z" });
  const hl = el("g", { class: "m-hl" });
  const air = el("path", { class: "m-airflow", d: "", "marker-end": "url(#m-arrow)" });

  const molars = el("g", { class: "m-molars" });
  for (let x = 128; x <= 198; x += 14) molars.append(el("rect", { x, y: 231 + Math.abs(x - 166) * 0.035, width: 11, height: 10, rx: 3 }));

  const labelLayer = el("g", { class: "m-labels" });
  for (const [x, y, text, kind = "", line] of LABELS) {
    if (line) labelLayer.append(el("line", { x1: line[0], y1: line[1], x2: line[2], y2: line[3] }));
    labelLayer.append(el("text", { x, y, class: kind, "text-anchor": kind.startsWith("out") ? "start" : "middle" }, text));
  }

  const svg = el(
    "svg",
    { viewBox: "0 0 420 470", class: "mouth-svg", role: "img", "aria-label": "Схема речевого аппарата в разрезе" },
    el("defs", {}, el("marker", { id: "m-arrow", viewBox: "0 0 10 10", refX: 7, refY: 5, markerWidth: 5, markerHeight: 5, orient: "auto-start-reverse" }, el("path", { d: "M 0 0 L 10 5 L 0 10 z", class: "m-arrowhead" }))),
    // Голова
    el("path", {
      class: "m-skin",
      d: "M 190 14 C 128 14, 98 62, 100 122 C 100 136, 94 146, 90 154 C 80 172, 60 192, 52 206 C 48 214, 56 222, 72 221 C 80 221, 86 222, 88 226 C 86 232, 80 236, 76 240 C 66 246, 70 255, 90 255 L 98 255 L 98 263 L 90 263 C 78 262, 64 266, 68 277 C 70 286, 82 289, 86 288 C 78 298, 82 316, 96 326 C 116 338, 150 340, 178 334 C 196 340, 204 372, 202 470 L 380 470 C 372 420, 384 360, 396 300 C 430 150, 330 14, 190 14 Z",
    }),
    // Воздушные полости: нос, рот, глотка
    el("path", {
      class: "m-air",
      d: "M 80 222 C 84 196, 112 170, 150 166 C 196 162, 244 172, 268 196 C 282 208, 290 222, 292 240 C 296 290, 292 350, 286 400 L 284 470 L 252 470 L 252 420 C 250 396, 256 380, 250 366 C 244 352, 250 340, 246 330 L 150 322 C 126 318, 112 304, 110 286 L 110 268 L 96 265 L 88 263 L 88 255 L 98 254 L 110 248 C 126 232, 170 226, 214 230 C 236 232, 252 246, 256 264 C 258 272, 266 270, 266 262 C 266 244, 258 226, 240 216 L 112 216 C 100 216, 88 218, 80 222 Z",
    }),
    molars,
    // Нижние резцы
    el("path", { class: "m-tooth", d: "M 100 266 C 103 263, 107 265, 108 270 L 109 286 L 100 286 Z" }),
    tongue,
    // Верхние резцы
    el("path", { class: "m-tooth", d: "M 99 244 L 109 246 C 110 254, 107 260, 103 261 C 100 258, 98 250, 99 244 Z" }),
    // Надгортанник и голосовые связки
    el("path", { class: "m-line", d: "M 247 330 C 258 322, 266 334, 260 348" }),
    el("path", { class: "m-line", d: "M 252 404 L 264 408 M 286 404 L 275 408" }),
    lip,
    hl,
    air,
    labelLayer,
  );

  const wrap = document.createElement("div");
  wrap.className = "mouth" + (labels ? "" : " no-labels");
  wrap.append(svg);

  wrap.select = (id) => {
    const point = POINTS[id];
    hl.replaceChildren();
    wrap.classList.toggle("has-point", !!point);
    const shape = TONGUE[point?.tongue || "rest"];
    tongue.setAttribute("d", shape);
    tongue.style.d = `path("${shape}")`; // плавная смена формы там, где браузер это умеет
    lip.setAttribute("class", `m-skin m-lip ${point?.lip ? "lip-" + point.lip : ""}`);
    air.setAttribute("d", point?.air || "");
    air.style.display = point?.air ? "" : "none";
    if (!point) return;
    if (point.path) hl.append(el("path", { d: point.path, class: "m-zone" }));
    if (point.spot) {
      const [cx, cy, rx, ry] = point.spot;
      hl.append(el("ellipse", { cx, cy, rx: rx + 7, ry: ry + 7, class: "m-ring" }), el("ellipse", { cx, cy, rx, ry, class: "m-spot" }));
    }
  };
  wrap.select(null);
  return wrap;
}
