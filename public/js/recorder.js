// Запись голоса в браузере и прикрепление файлов к ответу.
import { h, upload, toast, fail, fileUrl } from "./core.js";

const MAX_SECONDS = 10 * 60;
const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

function pickMime() {
  if (!window.MediaRecorder) return null;
  for (const type of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"]) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return "";
}

// Проигрыватель файла, загруженного на сервер
export function filePlayer(fileId, mime) {
  if (!fileId) return null;
  const src = fileUrl(fileId);
  if (mime?.startsWith("image/")) return h("a", { href: src, target: "_blank", rel: "noopener" }, h("img.attach-img", { src, alt: "Прикреплённое фото", loading: "lazy" }));
  return h("audio", { controls: true, preload: "metadata", src });
}

// Виджет записи. getFile() загружает запись на сервер и возвращает id файла (или null).
export function createRecorder({ allowImage = false, label = "Записать чтение" } = {}) {
  let blob = null;
  let fileId = null;
  let recorder = null;
  let stream = null;
  let timer = null;
  let audioCtx = null;

  const body = h("div.stack-sm");
  const node = h("div.rec", body);

  const stopTracks = () => {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    audioCtx?.close().catch(() => {});
    audioCtx = null;
    clearInterval(timer);
  };

  function idle() {
    const fileInput = h("input", {
      type: "file", hidden: true, accept: allowImage ? "audio/*,image/jpeg,image/png,image/webp" : "audio/*",
      onchange: () => {
        const f = fileInput.files[0];
        if (!f) return;
        if (f.size > 20 * 1024 * 1024) return toast("Файл больше 20 МБ", "error");
        blob = f;
        fileId = null;
        preview();
      },
    });
    body.replaceChildren(
      h("div.row",
        pickMime() !== null && h("button.btn.primary", { type: "button", onclick: start }, "● ", label),
        h("button.btn", { type: "button", onclick: () => fileInput.click() }, allowImage ? "Прикрепить аудио или фото" : "Загрузить аудиофайл"),
        fileInput),
      h("small.muted", pickMime() === null ? "Ваш браузер не умеет записывать звук — загрузите готовый аудиофайл." : "Запись идёт с микрофона этого устройства, до 10 минут. Перед отправкой её можно прослушать и перезаписать."),
    );
  }

  async function start() {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      return toast("Нет доступа к микрофону. Разрешите его в настройках браузера.", "error");
    }
    const mime = pickMime();
    const chunks = [];
    recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = () => {
      stopTracks();
      blob = new Blob(chunks, { type: (recorder.mimeType || mime || "audio/webm").split(";")[0] });
      fileId = null;
      if (blob.size) preview();
      else idle();
    };

    // Индикатор громкости, чтобы было видно, что микрофон работает
    const level = h("span");
    try {
      audioCtx = new AudioContext();
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      audioCtx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!audioCtx) return;
        analyser.getByteTimeDomainData(data);
        let peak = 0;
        for (const v of data) peak = Math.max(peak, Math.abs(v - 128));
        level.style.width = `${Math.min(100, peak * 1.6)}%`;
        requestAnimationFrame(tick);
      };
      tick();
    } catch {}

    const startedAt = Date.now();
    const time = h("span", "0:00");
    timer = setInterval(() => {
      const sec = (Date.now() - startedAt) / 1000;
      time.textContent = clock(sec);
      if (sec >= MAX_SECONDS) recorder.stop();
    }, 250);
    body.replaceChildren(
      h("div.rec-live", { role: "status" }, h("span.rec-dot"), "Идёт запись", time, h("div.rec-level", level)),
      h("div.row", h("button.btn.primary", { type: "button", onclick: () => recorder.state !== "inactive" && recorder.stop() }, "■ Остановить")),
    );
    recorder.start(1000);
  }

  function preview() {
    const url = URL.createObjectURL(blob);
    const isImage = blob.type.startsWith("image/");
    body.replaceChildren(
      isImage ? h("img.attach-img", { src: url, alt: "Выбранное фото" }) : h("audio", { controls: true, src: url }),
      h("div.row",
        h("span.badge.ok", isImage ? "Фото выбрано" : "Запись готова"),
        h("span.muted.small", `${(blob.size / 1024 / 1024).toFixed(1)} МБ`),
        h("span.spacer"),
        h("button.btn.sm", { type: "button", onclick: () => { URL.revokeObjectURL(url); blob = null; fileId = null; idle(); } }, "Удалить и записать заново")),
    );
  }

  node.hasFile = () => !!blob;
  node.getFile = async () => {
    if (recorder?.state === "recording") throw new Error("Сначала остановите запись");
    if (!blob) return null;
    if (!fileId) fileId = (await upload(blob)).id;
    return fileId;
  };
  node.reset = () => {
    stopTracks();
    blob = null;
    fileId = null;
    idle();
  };
  node.destroy = () => {
    if (recorder?.state === "recording") recorder.stop();
    stopTracks();
  };
  idle();
  return node;
}

export { fail };
