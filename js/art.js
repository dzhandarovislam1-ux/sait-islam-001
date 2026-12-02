// Живые иллюстрации в исламском геометрическом стиле (SVG + CSS-анимация).
import { h } from "./core.js";
import { createMouth } from "./mouth.js";

const pts = (n, R, r, rot = 0) => {
  const out = [];
  for (let i = 0; i < n * 2; i++) {
    const a = ((i * 180) / n + rot - 90) * (Math.PI / 180);
    const rad = i % 2 ? r : R;
    out.push(`${(Math.cos(a) * rad).toFixed(2)},${(Math.sin(a) * rad).toFixed(2)}`);
  }
  return out.join(" ");
};
const poly = (n, R, rot = 0) => {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = ((i * 360) / n + rot - 90) * (Math.PI / 180);
    out.push(`${(Math.cos(a) * R).toFixed(2)},${(Math.sin(a) * R).toFixed(2)}`);
  }
  return out.join(" ");
};

function svg(markup, cls, viewBox = "-100 -100 200 200", fit = "slice") {
  const wrap = h("div", { class: `art ${cls}`, "aria-hidden": "true" });
  wrap.innerHTML = `<svg viewBox="${viewBox}" preserveAspectRatio="xMidYMid ${fit}">${markup}</svg>`;
  return wrap;
}

// Восьмиконечная звезда-гирих, которая «прорисовывается» и медленно вращается
export function girihStar(cls = "") {
  return svg(
    `<g class="spin-slow">
      <polygon class="g-draw" points="${pts(8, 96, 70)}"/>
      <rect class="g-line" x="-62" y="-62" width="124" height="124"/>
      <rect class="g-line" x="-62" y="-62" width="124" height="124" transform="rotate(45)"/>
      <polygon class="g-line" points="${poly(8, 46, 22.5)}"/>
      <polygon class="g-fill" points="${pts(8, 42, 24)}"/>
      <circle class="g-line" r="12"/>
    </g>`,
    `girih ${cls}`,
    "-104 -104 208 208",
    "meet",
  );
}

// Розетка из 16 лепестков: кольца вращаются в разные стороны
export function rosette(cls = "") {
  const petals = Array.from({ length: 16 }, (_, i) => `<path d="M0 -18 C 14 -40, 12 -66, 0 -90 C -12 -66, -14 -40, 0 -18Z" transform="rotate(${i * 22.5})"/>`).join("");
  const small = Array.from({ length: 16 }, (_, i) => `<circle cx="0" cy="-96" r="3.2" transform="rotate(${i * 22.5 + 11.25})"/>`).join("");
  return svg(
    `<rect x="-200" y="-200" width="400" height="400" class="r-bg"/>
     <g class="spin-slow r-petals">${petals}</g>
     <g class="spin-rev">${small}<circle r="96" class="r-ring"/><circle r="104" class="r-ring thin"/></g>
     <g class="spin-rev"><polygon class="r-star" points="${pts(8, 30, 16)}"/></g>
     <circle r="8" class="r-dot pulse"/>`,
    `rosette ${cls}`,
  );
}

// Машрабия — резная решётка, по которой скользит свет
export function lattice(cls = "") {
  return svg(
    `<defs>
      <pattern id="lat" width="40" height="40" patternUnits="userSpaceOnUse">
        <polygon points="${pts(8, 15, 8).split(" ").map((p) => p.split(",").map((v) => (+v + 20).toFixed(2)).join(",")).join(" ")}" class="l-star"/>
        <path d="M20 0V5 M20 35V40 M0 20H5 M35 20H40 M0 0L8 8 M40 0L32 8 M0 40L8 32 M40 40L32 32" class="l-line"/>
      </pattern>
      <linearGradient id="shine" x1="0" x2="1" y1="0" y2="0">
        <stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
      </linearGradient>
      <mask id="latm"><rect width="300" height="200" fill="url(#lat)"/></mask>
    </defs>
    <rect width="300" height="200" class="l-back"/>
    <rect width="300" height="200" fill="url(#lat)"/>
    <g mask="url(#latm)"><rect class="l-shine" x="-120" y="-40" width="110" height="280" fill="url(#shine)" transform="rotate(18)"/></g>
    <rect x="0" y="0" width="300" height="200" class="l-frame"/>`,
    `lattice ${cls}`,
    "0 0 300 200",
  );
}

// Коридор арок с лучами света и пылинками
export function arches(cls = "") {
  const arch = (s) => {
    const w = 120 * s;
    const x1 = 150 - w / 2;
    const x2 = 150 + w / 2;
    const top = 200 - 200 * s;
    const spring = 200 - 105 * s;
    return `M${x1} 200 V${spring} C ${x1} ${spring - 45 * s}, 150 ${top + 18 * s}, 150 ${top} C 150 ${top + 18 * s}, ${x2} ${spring - 45 * s}, ${x2} ${spring} V200Z`;
  };
  const dust = Array.from({ length: 14 }, (_, i) => `<circle class="dust" cx="${60 + ((i * 37) % 180)}" cy="${40 + ((i * 53) % 130)}" r="${1 + (i % 3) * 0.6}" style="animation-delay:${(i * 0.7) % 6}s"/>`).join("");
  return svg(
    `<rect width="300" height="200" class="a-wall"/>
     <path d="${arch(1.05)}" class="a-1"/>
     <path d="${arch(0.82)}" class="a-2"/>
     <path d="${arch(0.62)}" class="a-3"/>
     <path d="${arch(0.44)}" class="a-4"/>
     <path d="${arch(0.3)}" class="a-glow"/>
     <polygon points="40,0 95,0 185,200 120,200" class="ray r1"/>
     <polygon points="110,0 140,0 215,200 180,200" class="ray r2"/>
     ${dust}`,
    `arches ${cls}`,
    "0 0 300 200",
  );
}

// Рамка из двух повёрнутых квадратов (как на референсе) — за телефоном
export function starFrame() {
  return svg(
    `<g class="spin-xslow">
      <rect x="-70" y="-70" width="140" height="140" class="f-sq"/>
      <rect x="-70" y="-70" width="140" height="140" class="f-sq" transform="rotate(45)"/>
      <rect x="-56" y="-56" width="112" height="112" class="f-in"/>
      <rect x="-56" y="-56" width="112" height="112" class="f-in" transform="rotate(45)"/>
    </g>`,
    "frame",
    "-112 -112 224 224",
    "meet",
  );
}

// Круглая печать с бегущей надписью
export function seal(text) {
  const wrap = h("div.seal", { "aria-hidden": "true" });
  wrap.innerHTML = `<svg viewBox="0 0 120 120">
    <defs><path id="sealpath" d="M60,60 m-43,0 a43,43 0 1,1 86,0 a43,43 0 1,1 -86,0"/></defs>
    <circle cx="60" cy="60" r="58" class="s-bg"/>
    <circle cx="60" cy="60" r="31" class="s-ring"/>
    <g class="s-spin"><text><textPath href="#sealpath" textLength="268" lengthAdjust="spacing">${text}</textPath></text></g>
    <polygon transform="translate(60 60)" class="s-star" points="${pts(8, 20, 11)}"/>
  </svg>`;
  return wrap;
}

// Экран телефона: три сменяющихся «живых» слайда
export function phoneScreens() {
  const words = ["بِسْمِ", "ٱللَّهِ", "ٱلرَّحْمَٰنِ", "ٱلرَّحِيمِ"];
  const ayah = h("div.ps-ayah", { lang: "ar", dir: "rtl" }, words.map((w) => h("span", w)));
  const wave = h("div.ps-wave", Array.from({ length: 28 }, (_, i) => h("i", { style: `animation-delay:${((i * 137) % 900) / 1000}s` })));
  const mouth = createMouth({ labels: false });
  const mouthIds = ["halq-wasat", "lisan-aqsa", "lisan-lithawi", "shafatan", "lisan-wasat", "halq-aqsa"];
  const mouthLetters = { "halq-wasat": "ع ح", "lisan-aqsa": "ق", "lisan-lithawi": "ظ ذ ث", shafatan: "ب م و", "lisan-wasat": "ج ش ي", "halq-aqsa": "ء ه" };
  const mouthCaption = h("div.ps-letters", { lang: "ar", dir: "rtl" });

  const slides = [
    h("div.ps-slide",
      h("div.ps-top", h("span", "Урок 6"), h("b", "Горло: шесть букв")),
      girihStar("ps-star"),
      ayah,
      h("div.ps-bar", h("span")),
      h("div.ps-row", h("span.ps-chip.ok", "✓ Тест 100%"), h("span.ps-chip", "15 мин"))),
    h("div.ps-slide",
      h("div.ps-top", h("span", "Махраджи"), h("b", "Где рождается звук")),
      h("div.ps-mouth", mouth),
      mouthCaption),
    h("div.ps-slide",
      h("div.ps-top", h("span", "Домашнее задание"), h("b", "Сура «Аль-Фатиха»")),
      h("div.ps-rec", h("span.ps-dot"), "Запись 0:42"),
      wave,
      h("div.ps-msg", h("b", "Учитель"), h("span", "Ма ша Аллах, чисто! Гунна — ровно два харакята."), h("span.ps-grade", "5"))),
  ];
  const dots = h("div.ps-dots", slides.map(() => h("i")));
  const node = h("div.ps", slides, dots);

  let slide = 0;
  let word = 0;
  let mi = 0;
  const show = (i) => {
    slides.forEach((s, k) => s.classList.toggle("active", k === i));
    [...dots.children].forEach((d, k) => d.classList.toggle("active", k === i));
  };
  const tickMouth = () => {
    const id = mouthIds[mi++ % mouthIds.length];
    mouth.select(id);
    mouthCaption.textContent = mouthLetters[id];
    mouthCaption.classList.remove("pop");
    void mouthCaption.offsetWidth;
    mouthCaption.classList.add("pop");
  };
  show(0);
  tickMouth();
  const timers = [
    setInterval(() => show((slide = (slide + 1) % slides.length)), 4200),
    setInterval(() => [...ayah.children].forEach((s, k) => s.classList.toggle("on", k === word % words.length)) || word++, 650),
    setInterval(tickMouth, 1400),
  ];
  node.stop = () => timers.forEach(clearInterval);
  return node;
}
