import { react } from "./home/mascotte";
import { burst } from "./pixels";
const el = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const root = el("[data-lesson]");
const lesson = Number(root.dataset.lesson);
const signedIn = root.dataset.auth === "yes";
const answer = el<HTMLTextAreaElement>("#answer");
const notes = el<HTMLTextAreaElement>("#notes");
const exercise = el<HTMLInputElement>("#exercise");
const status = el("[data-state]");
const video = el<HTMLVideoElement>("video");
/** Seconds of film played and not yet saved. Jumps do not count. */
let played = 0;
const mark = el<HTMLButtonElement>("#mark");
const finish = el("[data-finish]");
const cheer = el(".finish [data-mascotte]");
const total = Number(root.dataset.total);
/** Lessons a visitor can open. */
const free = root.dataset.free!.split(",").filter(Boolean).map(Number);
const counts = root.dataset.counts === "yes";
const prefix = "school:base:";
const key = prefix + lesson;
let done = root.dataset.done === "yes";
let seconds = Number(root.dataset.time);
type Update = { seconds?: number; notes?: string; answer?: string; completed?: boolean; exercise?: boolean; quiz?: number; vote?: number; played?: number; at?: number };
const read = (k: string): Update => {
  try {
    return JSON.parse(localStorage.getItem(k) || "{}") || {};
  } catch {
    return {};
  }
};
if (!signedIn) {
  const guest = read(key);
  notes.value = guest.notes || "";
  answer.value = guest.answer || "";
  seconds = guest.seconds || 0;
  exercise.checked = !!guest.exercise;
  done = !!guest.completed;
}
let pending: Update = {};
let timer: number | undefined;
let active = false;
function edit(patch: Update, immediate = false) {
  Object.assign(pending, patch);
  status.textContent = "Salvataggio…";
  clearTimeout(timer);
  if (immediate) void save();
  else timer = window.setTimeout(() => void save(), 480);
}
async function save(leaving = false) {
  if ((active && !leaving) || !Object.keys(pending).length) return;
  const patch = pending;
  pending = {};
  // The seconds played go with whatever is being saved.
  if (signedIn && played >= 1) {
    patch.played = Math.floor(played);
    patch.at = Math.floor(video!.currentTime);
    played -= patch.played;
  }
  active = true;
  try {
    if (signedIn) {
      const response = await fetch("/api/school/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lesson, ...patch }),
        keepalive: true,
      });
      if (!response.ok) throw Error();
    } else localStorage.setItem(key, JSON.stringify({ ...read(key), ...patch }));
    status.textContent = signedIn ? "Salvato nell’aula" : "Salvato su questo dispositivo";
    active = false;
    if (Object.keys(pending).length) void save();
  } catch {
    played += patch.played ?? 0;
    delete patch.played;
    delete patch.at;
    pending = { ...patch, ...pending };
    active = false;
    status.textContent = "Modifiche non salvate. ";
    const retry = document.createElement("button");
    retry.textContent = "Riprova";
    retry.onclick = () => void save();
    status.append(retry);
  }
}
function updateMeter() {
  const count = el("#count");
  if (!signedIn) count.textContent = String(free.filter((n) => (n === lesson ? done : read(prefix + n).completed)).length);
  const bar = el(".school-meter");
  bar.setAttribute("aria-valuenow", count.textContent!);
  el(".school-meter i").style.setProperty(
    "--ratio",
    String(Number(count.textContent) / Number(bar.getAttribute("aria-valuemax"))),
  );
  const left = total - Number(count.textContent);
  root.classList.toggle("done", done);
  mark.setAttribute("aria-pressed", String(done));
  el("#mark span").textContent = done ? "Da rivedere" : "Segna come fatta";
  finish.textContent = !done ? "Lezione finita?" : !signedIn ? "Fatta!" : left > 1 ? `Fatta! Ne mancano ${left}.` : left ? "Fatta! Ne manca una." : "Le hai fatte tutte!";
  el('[aria-current="page"]').classList.toggle("complete", done);
}
updateMeter();
mark.onclick = () => {
  done = !done;
  if (signedIn && counts) el("#count").textContent = String(Number(el("#count").textContent) + (done ? 1 : -1));
  const vote = document.getElementById("vote");
  if (vote) vote.hidden = !done;
  updateMeter();
  if (done) {
    react(cheer, "love", 2600);
    burst(mark);
  }
  edit({ completed: done }, true);
};
const tagged = el("#tagged");
const tell = () => (tagged.hidden = !/@\s?fede\s?infe/i.test(notes.value));
tell();
notes.oninput = () => {
  tell();
  edit({ notes: notes.value });
};
for (const button of document.querySelectorAll<HTMLButtonElement>("[data-vote]"))
  button.onclick = () => {
    for (const other of document.querySelectorAll("[data-vote]")) other.setAttribute("aria-pressed", String(other === button));
    edit({ vote: Number(button.dataset.vote) }, true);
  };
answer.oninput = () => edit({ answer: answer.value });
exercise.onchange = () => edit({ exercise: exercise.checked }, true);
el("#export").onclick = () => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([el("h1").textContent + "\n\nNote\n" + notes.value + "\n\nEsercizio\n" + answer.value], {
      type: "text/plain;charset=utf-8",
    }),
  );
  link.download = "lezione-" + lesson + ".txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};
if (!signedIn)
  el("#clear").onclick = () => {
    if (confirm("Cancellare appunti, esercizi e progressi delle lezioni gratuite da questo browser?")) {
      pending = {};
      clearTimeout(timer);
      for (const n of free) localStorage.removeItem(prefix + n);
      if (video) {
        video.onpause = null;
        video.pause();
        video.onseeked = null;
      }
      cleared = true;
      location.reload();
    }
  };
let cleared = false;
let watched = false;
function keepTime() {
  if (!video || !watched || cleared) return;
  const now = video.ended || video.duration - video.currentTime < 1 ? 0 : Math.floor(video.currentTime);
  if (now !== seconds) {
    seconds = now;
    edit({ seconds }, true);
  }
}
if (video) {
  const speed = el<HTMLSelectElement>("#speed");
  try {
    const saved = localStorage.getItem("school:speed");
    if (saved && Array.from(speed.options).some((o) => o.value === saved)) speed.value = saved;
  } catch {}
  const init = () => {
    if (seconds > 0 && seconds < video.duration - 1) video.currentTime = seconds;
    video.playbackRate = Number(speed.value);
  };
  if (video.readyState >= 1) init();
  else video.addEventListener("loadedmetadata", init, { once: true });
  // The lights go down while the film plays.
  const lights = (down: boolean) => document.body.classList.toggle("dim", down);
  video.addEventListener("playing", () => lights(true));
  for (const stop of ["pause", "ended", "emptied"]) video.addEventListener(stop, () => lights(false));
  video.onplay = () => {
    watched = true;
    edit({ seconds: Math.floor(video.currentTime) }, true);
  };
  let before = 0;
  video.ontimeupdate = () => {
    const step = video.currentTime - before;
    before = video.currentTime;
    if (!video.paused && step > 0 && step < 2.5) played += step;
    if (watched && Math.abs(video.currentTime - seconds) >= 10) keepTime();
  };
  video.onpause = video.onended = keepTime;
  video.onseeked = () => {
    watched = true;
    keepTime();
  };
  video.onratechange = () => {
    speed.value = String(video.playbackRate);
  };
  speed.onchange = () => {
    video.playbackRate = Number(speed.value);
    try {
      localStorage.setItem("school:speed", speed.value);
    } catch {}
  };
  el("#replay").onclick = () => (video.currentTime = Math.max(0, video.currentTime - 10));
  el("#restart").onclick = () => {
    video.currentTime = 0;
    void video.play();
  };
}
const flush = () => {
  if (signedIn && played >= 1) pending.seconds ??= seconds;
  keepTime();
  void save(true);
};
addEventListener("pagehide", flush);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) flush();
});
document.addEventListener("click", (event) => {
  if ((event.target as Element).closest("a[href]:not([href^='#'])")) flush();
});
const tabs = Array.from(document.querySelectorAll<HTMLAnchorElement>(".tabs a"));
function show(scroll: boolean) {
  const selected = tabs.find((a) => a.hash === location.hash) || tabs[0];
  for (const a of tabs) {
    if (a === selected) a.setAttribute("aria-current", "true");
    else a.removeAttribute("aria-current");
    document.getElementById(a.hash.slice(1))!.hidden = a !== selected;
  }
  if (scroll) el(".tabs").scrollIntoView({ block: "start" });
}
show(!!location.hash);
document.addEventListener("click", (event) => {
  const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
  if (!link || !tabs.some((t) => t.hash === link.hash)) return;
  event.preventDefault();
  history.pushState(null, "", link.hash);
  show(!link.closest(".tabs"));
});
addEventListener("popstate", () => show(true));
for (const button of document.querySelectorAll<HTMLButtonElement>("[data-choice]")) {
  button.onclick = () => {
    const right = button.dataset.choice === "yes";
    // The server keeps only the first answer: it says whether the lesson was clear.
    if (signedIn) edit({ quiz: right ? 1 : -1 }, true);
    el("#feedback").textContent = right ? "Esatto!" : "Riprova. Trovi la risposta nella guida.";
    react(el(".quiz [data-mascotte]"), right ? "love" : "oops", 1900);
    if (right && button.getAttribute("aria-pressed") !== "true") burst(button, 26);
    el("#why").hidden = !right;
    for (const choice of document.querySelectorAll("[data-choice]"))
      choice.setAttribute("aria-pressed", String(choice === button));
  };
}
for (const button of document.querySelectorAll<HTMLButtonElement>(".copy")) {
  button.onclick = async () => {
    const source = button.parentElement!.querySelector("code")!;
    try {
      await navigator.clipboard.writeText(source.textContent || "");
      button.textContent = "Copiato";
    } catch {
      const range = document.createRange();
      range.selectNodeContents(source);
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(range);
      button.textContent = "Testo selezionato";
    }
    setTimeout(() => (button.textContent = "Copia"), 1800);
  };
}
export {};
