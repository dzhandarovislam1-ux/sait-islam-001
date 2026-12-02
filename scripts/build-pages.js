// Собирает демо-версию для GitHub Pages в папку dist-pages/.
// Сервера там нет: интерфейс работает в демо-режиме (public/js/demo.js),
// а курс и справочник записываются в demo-data.json.
// Запуск: npm run build:pages
const fs = require("node:fs");
const path = require("node:path");
const { DEFAULT_SETTINGS } = require("../src/db");
const reference = require("../content/reference.js");

const root = path.join(__dirname, "..");
const out = path.join(root, "dist-pages");

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(root, "public"), out, { recursive: true });

// Помечаем страницу как демо
const indexFile = path.join(out, "index.html");
const html = fs.readFileSync(indexFile, "utf8").replace('<html lang="ru">', '<html lang="ru" data-demo>');
if (!html.includes("data-demo")) throw new Error("Не удалось пометить index.html");
fs.writeFileSync(indexFile, html);

const modules = ["m1", "m2", "m3", "m4", "m5", "m6", "m7", "m8"].map((id) => require(`../content/${id}.js`));
const lessons = modules.flatMap((m) => m.lessons);
const meta = {
  school: DEFAULT_SETTINGS.schoolName,
  contacts: "",
  passScore: DEFAULT_SETTINGS.passScore,
  modules: modules.map((m) => ({ id: m.id, title: m.title, summary: m.summary, lessons: m.lessons.map((l) => ({ title: l.title, minutes: l.minutes })) })),
  totals: {
    lessons: lessons.length,
    quizzes: lessons.reduce((n, l) => n + l.quiz.length, 0),
    minutes: lessons.reduce((n, l) => n + l.minutes, 0),
  },
};
fs.writeFileSync(path.join(out, "demo-data.json"), JSON.stringify({ meta, reference, modules }));
fs.writeFileSync(path.join(out, ".nojekyll"), "");
fs.copyFileSync(indexFile, path.join(out, "404.html"));

console.log(`Готово: ${path.relative(root, out)}/ (${lessons.length} уроков)`);
