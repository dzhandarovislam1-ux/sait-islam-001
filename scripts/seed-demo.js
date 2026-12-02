// Наполняет базу демонстрационными данными, чтобы посмотреть школу «в работе».
// Запуск: npm run seed   (только для пустой базы; пароль у всех демо-аккаунтов: demo12345)
const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");
const { openDb } = require("../src/db");
const auth = require("../src/auth");
const courseLib = require("../src/course");

const dataDir = process.env.DATA_DIR || path.join(__dirname, "..", "data");
const db = openDb(dataDir);
if (db.get("SELECT 1 FROM users WHERE role = 'student'")) {
  console.log("В базе уже есть ученики — демо-данные не добавлены.");
  process.exit(0);
}

const DAY = 864e5;
const now = Date.now();
const PASSWORD = "demo12345";
const user = (name, email, role, groupId = null, seenDaysAgo = 0) => {
  const { hash, salt } = auth.hashPassword(PASSWORD);
  return db.insert(
    "INSERT INTO users(email, name, role, pass_hash, pass_salt, group_id, created_at, last_seen) VALUES(?,?,?,?,?,?,?,?)",
    email, name, role, hash, salt, groupId, now - 40 * DAY, now - seenDaysAgo * DAY,
  );
};

const teacher = user("Ибрагим Хасанов", "teacher@demo.local", "teacher");
const g1 = db.insert("INSERT INTO groups(name, code, teacher_id, created_at) VALUES(?,?,?,?)", "Начинающие, вечер", "DEMO01", teacher, now - 35 * DAY);
const g2 = db.insert("INSERT INTO groups(name, code, teacher_id, created_at) VALUES(?,?,?,?)", "Сёстры, утро", "DEMO02", teacher, now - 30 * DAY);

// Короткий беззвучный WAV — чтобы в демо был настоящий аудиофайл
function silentWav(seconds = 2) {
  const rate = 8000;
  const samples = rate * seconds;
  const buf = Buffer.alloc(44 + samples, 128);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + samples, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate, 28);
  buf.writeUInt16LE(1, 32);
  buf.writeUInt16LE(8, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(samples, 40);
  return buf;
}
const audioFor = (ownerId) => {
  const id = crypto.randomBytes(16).toString("hex");
  const data = silentWav();
  fs.writeFileSync(path.join(db.uploadsDir, `${id}.wav`), data);
  db.run("INSERT INTO files(id, owner_id, mime, size, created_at) VALUES(?,?,?,?,?)", id, ownerId, "audio/wav", data.length, now);
  return id;
};

const course = courseLib.build(db);
const students = [
  ["Али Магомедов", "ali@demo.local", g1, 14, 0],
  ["Умар Исаев", "umar@demo.local", g1, 9, 1],
  ["Юсуф Алиев", "yusuf@demo.local", g1, 5, 2],
  ["Хамза Ахмедов", "hamza@demo.local", g1, 2, 12],
  ["Амина Гаджиева", "amina@demo.local", g2, 30, 0],
  ["Марьям Юсупова", "maryam@demo.local", g2, 11, 0],
  ["Хадиджа Омарова", "khadija@demo.local", g2, 6, 3],
  ["Ибрагим Салихов", "ibrahim@demo.local", null, 1, 20],
];
const REMARKS = [
  "Буква ح звучит как ه — сожмите середину горла.",
  "Гунна короче двух харакятов. Считайте пальцами.",
  "ص произнесена мягко — поднимите корень языка.",
];

db.tx(() => {
  students.forEach(([name, email, groupId, done, seen], si) => {
    const id = user(name, email, "student", groupId, seen);
    course.flat.slice(0, done).forEach((lesson, i) => {
      const at = now - (done - i) * 1.3 * DAY - si * 3600_000;
      const best = 70 + ((si * 7 + i * 11) % 31);
      db.run("INSERT INTO progress(user_id, lesson_id, completed, quiz_best, quiz_tries, opened_at, completed_at) VALUES(?,?,1,?,?,?,?)", id, lesson.id, best, 1 + ((si + i) % 3), at - 3600_000, at);
      if (!lesson.homework || (si + i) % 5 === 4) return;
      const fresh = i >= done - 2;
      const status = fresh ? "submitted" : (si + i) % 7 === 3 ? "revision" : "accepted";
      const grade = status === "accepted" ? 5 - ((si + i) % 3 === 0 ? 1 : 0) - ((si + i) % 11 === 0 ? 1 : 0) : null;
      const sub = db.insert(
        "INSERT INTO submissions(user_id, task_key, attempt, body, file_id, status, grade, reviewer_id, created_at, reviewed_at) VALUES(?,?,1,?,?,?,?,?,?,?)",
        id, `L:${lesson.id}`, i % 2 ? "" : "Записал(а) после нескольких повторений.", audioFor(id), status, grade, status === "submitted" ? null : teacher, at + 3600_000, status === "submitted" ? null : at + DAY / 2,
      );
      if (status === "revision") db.run("INSERT INTO comments(submission_id, user_id, body, created_at) VALUES(?,?,?,?)", sub, teacher, REMARKS[(si + i) % 3], at + DAY / 2);
      if (status === "accepted" && grade === 5) db.run("INSERT INTO comments(submission_id, user_id, body, created_at) VALUES(?,?,?,?)", sub, teacher, "Ма ша Аллах, чисто. Продолжайте в том же темпе.", at + DAY / 2);
      if (status === "submitted") db.notify(teacher, `${name} сдал(а) работу: ${lesson.title}`, `#/teacher/review/${sub}`);
    });
  });
  db.run("INSERT INTO announcements(teacher_id, group_id, title, body, created_at) VALUES(?,?,?,?,?)", teacher, null, "Добро пожаловать в школу", "Проходите по одному уроку в день и обязательно записывайте домашние задания — без них таджвид не закрепляется.", now - 2 * DAY);
  db.run("INSERT INTO events(teacher_id, group_id, title, starts_at, link, note) VALUES(?,?,?,?,?,?)", teacher, g1, "Живой урок: буквы горла", now + 2 * DAY, "https://example.com/room", "Повторите урок про шесть букв горла");
  db.run("INSERT INTO assignments(title, body, need_audio, group_id, due_at, created_by, created_at) VALUES(?,?,?,?,?,?,?)", "Сура «Аль-Аср»", "Запишите суру целиком в медленном темпе:\n\nوَٱلْعَصْرِ\nإِنَّ ٱلْإِنسَٰنَ لَفِى خُسْرٍ", 1, null, now + 5 * DAY, teacher, now - DAY);
});

console.log(`Готово. Демо-аккаунты (пароль у всех: ${PASSWORD}):
  Учитель:  teacher@demo.local
  Ученик:   ali@demo.local
  Коды групп: DEMO01, DEMO02`);
db.close();
