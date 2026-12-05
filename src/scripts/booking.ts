// Drives the booking form: the steps, the calendar of free times and the request that books the call.
const root = document.querySelector<HTMLElement>("[data-book]");
const form = root?.querySelector<HTMLFormElement>("[data-book-form]");

if (root && form) {
  const order = ["topics", "company", "slot", "contact"] as const;
  type Step = (typeof order)[number];
  const steps: string[] = JSON.parse(form.dataset.steps!);
  const panels = new Map([...root.querySelectorAll<HTMLElement>("[data-panel]")].map((panel) => [panel.dataset.panel!, panel]));
  const label = root.querySelector<HTMLElement>("[data-book-label]")!;
  const bar = root.querySelector<HTMLElement>("[data-book-bar]")!;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const opened = Date.now();
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const STORE = "consulenza";

  const field = <T extends Element = HTMLInputElement>(name: string) => form.querySelector<T>(`[name="${name}"]`)!;
  const picked = (name: string) => [...form.querySelectorAll<HTMLInputElement>(`[name="${name}"]:checked`)].map((input) => input.value);
  const text = (name: string) => field<HTMLInputElement | HTMLTextAreaElement>(name).value.trim();

  // ---- Steps

  let current: Step | "done" = "topics";

  function fail(name: string, message: string) {
    const target = root!.querySelector<HTMLElement>(`[data-error="${name}"]`);
    if (target) target.textContent = message;
    form!.querySelector(`[name="${name}"]`)?.setAttribute("aria-invalid", message ? "true" : "false");
    return message === "";
  }

  function check(step: Step) {
    const results: boolean[] = [];
    if (step === "topics") results.push(fail("topics", picked("topics").length ? "" : "Scegli almeno una voce."));
    if (step === "company") {
      results.push(fail("company", text("company") ? "" : "Scrivi il nome dell’azienda o dell’attività."));
      results.push(fail("team", picked("team").length ? "" : "Scegli quante persone siete."));
    }
    if (step === "slot") results.push(fail("slot", text("slot") ? "" : "Scegli un giorno e un orario."));
    if (step === "contact") {
      const phone = text("phone");
      results.push(fail("name", text("name").length >= 2 ? "" : "Scrivi il tuo nome."));
      results.push(fail("email", /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(text("email")) ? "" : "Controlla l’indirizzo email."));
      results.push(fail("phone", phone || picked("channel")[0] === "video" ? "" : "Mi serve un numero a cui chiamarti."));
    }
    return results.every(Boolean);
  }

  function show(step: Step | "done", back = false) {
    const swap = () => {
      for (const [name, panel] of panels) panel.hidden = name !== step;
      current = step;
      const index = step === "done" ? steps.length : order.indexOf(step);
      bar.style.setProperty("--ratio", String(Math.min(1, (index + 1) / steps.length)));
      label.textContent = step === "done" ? "Prenotazione confermata" : `Passo ${index + 1} di ${steps.length} · ${steps[index]}`;
      root!.toggleAttribute("data-done", step === "done");
    };
    root!.dataset.direction = back ? "back" : "forward";
    if (document.startViewTransition && !reducedMotion.matches) document.startViewTransition(swap);
    else swap();

    if (step === "slot") loadSlots();
    if (step === "contact") describeChoice();
    const heading = panels.get(step)!.querySelector<HTMLElement>("legend, h3");
    heading?.focus({ preventScroll: true });
    // On a phone the next step can start above the screen: bring the form's top back.
    if (root!.getBoundingClientRect().top < 0) root!.scrollIntoView({ behavior: reducedMotion.matches ? "auto" : "smooth", block: "start" });
  }

  root.addEventListener("click", (event) => {
    const target = (event.target as Element).closest<HTMLElement>("[data-next], [data-back], [data-goto], [data-retry]");
    if (!target || current === "done") return;
    const index = order.indexOf(current);
    if (target.matches("[data-next]") && check(current)) show(order[index + 1]!);
    if (target.matches("[data-back]")) show(order[index - 1]!, true);
    if (target.dataset.goto) show(target.dataset.goto as Step, true);
    if (target.matches("[data-retry]")) loadSlots(true);
  });

  // ---- Calendar

  const cal = root.querySelector<HTMLElement>("[data-cal]")!;
  const daysGrid = cal.querySelector<HTMLElement>("[data-days]")!;
  const times = cal.querySelector<HTMLElement>("[data-times]")!;
  const monthLabel = cal.querySelector<HTMLElement>("[data-month-label]")!;
  const note = cal.querySelector<HTMLElement>("[data-cal-note]")!;
  const moves = [...cal.querySelectorAll<HTMLButtonElement>("[data-month]")];
  const dayKey = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" });
  const hour = new Intl.DateTimeFormat("it-IT", { hour: "2-digit", minute: "2-digit" });
  const longDay = new Intl.DateTimeFormat("it-IT", { weekday: "long", day: "numeric", month: "long" });
  const monthName = new Intl.DateTimeFormat("it-IT", { month: "long", year: "numeric", timeZone: "UTC" });

  let byDay = new Map<string, string[]>();
  let months: string[] = [];
  let month = "";
  let day = "";
  let duration = 30;
  let loading: Promise<void> | undefined;

  root.querySelector<HTMLElement>("[data-zone]")!.textContent =
    zone === "Europe/Rome" ? "Gli orari sono quelli italiani." : `Gli orari sono nel tuo fuso (${zone.replace(/_/g, " ")}).`;

  function explain(message: string, retry = false) {
    note.hidden = message === "";
    note.querySelector("span")!.textContent = message;
    note.querySelector<HTMLElement>("[data-retry]")!.hidden = !retry;
  }

  function loadSlots(again = false) {
    if (loading && !again) return loading;
    cal.setAttribute("aria-busy", "true");
    explain("");
    loading = fetch("/api/consulenza/slots")
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const data = (await response.json()) as { slots: string[]; durationMinutes: number; until: string };
        duration = data.durationMinutes;
        byDay = new Map();
        for (const slot of data.slots) {
          const key = dayKey.format(new Date(slot));
          byDay.set(key, [...(byDay.get(key) ?? []), slot]);
        }
        // Every month from this one to the last bookable day, free days or not, so the arrows always lead somewhere.
        months = monthsBetween(dayKey.format(new Date()).slice(0, 7), dayKey.format(new Date(Date.parse(data.until) - 1)).slice(0, 7));
        const kept = text("slot");
        // A time picked earlier can be gone by now.
        if (kept && !data.slots.includes(kept)) choose("");
        day = kept && data.slots.includes(kept) ? dayKey.format(new Date(kept)) : ([...byDay.keys()][0] ?? "");
        month = day.slice(0, 7) || dayKey.format(new Date()).slice(0, 7);
        if (byDay.size === 0) explain("Nelle prossime settimane non ho orari liberi. Scrivimi e troviamo un momento:");
        draw();
      })
      .catch(() => {
        loading = undefined;
        explain("Non riesco a leggere il calendario in questo momento. Puoi scrivermi a", true);
      })
      .finally(() => cal.setAttribute("aria-busy", "false"));
    return loading;
  }

  function monthsBetween(first: string, last: string) {
    const list: string[] = [];
    let [year, number] = first.split("-").map(Number) as [number, number];
    while (list.length < 24) {
      const key = `${year}-${String(number).padStart(2, "0")}`;
      list.push(key);
      if (key >= last) break;
      [year, number] = number === 12 ? [year + 1, 1] : [year, number + 1];
    }
    return list;
  }

  function draw() {
    const [year, monthNumber] = month.split("-").map(Number) as [number, number];
    monthLabel.textContent = monthName.format(Date.UTC(year, monthNumber - 1, 1)).replace(/^./, (letter) => letter.toUpperCase());
    const position = months.indexOf(month);
    moves[0]!.disabled = position <= 0;
    moves[1]!.disabled = position < 0 || position >= months.length - 1;

    // Monday first: the empty cells before day one.
    const lead = (new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay() + 6) % 7;
    const length = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
    const today = dayKey.format(new Date());
    const cells: HTMLElement[] = [];
    for (let index = 0; index < lead; index++) cells.push(Object.assign(document.createElement("span"), { className: "cs-day cs-day-empty" }));
    for (let number = 1; number <= length; number++) {
      const key = `${month}-${String(number).padStart(2, "0")}`;
      const free = byDay.has(key);
      const cell = document.createElement(free ? "button" : "span");
      cell.className = "cs-day";
      cell.textContent = String(number);
      if (key === today) cell.classList.add("cs-day-today");
      if (free) {
        const button = cell as HTMLButtonElement;
        button.type = "button";
        button.dataset.day = key;
        button.setAttribute("aria-pressed", String(key === day));
        button.setAttribute("aria-label", longDay.format(new Date(byDay.get(key)![0]!)));
      }
      cells.push(cell);
    }
    daysGrid.replaceChildren(...cells);
    drawTimes();
  }

  function drawTimes() {
    const slots = byDay.get(day) ?? [];
    const chosen = text("slot");
    const heading = document.createElement("p");
    heading.textContent = slots.length
      ? longDay.format(new Date(slots[0]!)).replace(/^./, (letter) => letter.toUpperCase())
      : byDay.size
        ? "In questo mese non ho orari liberi."
        : "";
    heading.classList.toggle("cs-times-none", slots.length === 0);
    const list = document.createElement("div");
    list.className = "cs-time-list";
    list.append(
      ...slots.map((slot) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "cs-time";
        button.dataset.slot = slot;
        button.textContent = hour.format(new Date(slot));
        button.setAttribute("aria-pressed", String(slot === chosen));
        return button;
      }),
    );
    times.replaceChildren(heading, list);
  }

  function choose(slot: string) {
    field("slot").value = slot;
    if (slot) fail("slot", "");
    save();
  }

  function describeChoice() {
    const slot = text("slot");
    if (!slot) return "";
    const start = new Date(slot);
    const end = new Date(start.getTime() + duration * 60_000);
    const words = `${longDay.format(start)}, ${hour.format(start)}–${hour.format(end)}`;
    root!.querySelector<HTMLElement>("[data-chosen]")!.textContent = words.replace(/^./, (letter) => letter.toUpperCase());
    return words;
  }

  cal.addEventListener("click", (event) => {
    const target = (event.target as Element).closest<HTMLElement>("[data-month], [data-day], [data-slot]");
    if (!target) return;
    if (target.dataset.month) {
      month = months[months.indexOf(month) + Number(target.dataset.month)] ?? month;
      // The new month opens on the day already chosen there, or on its first free day.
      const chosen = text("slot") ? dayKey.format(new Date(text("slot"))) : "";
      day = chosen.startsWith(month) ? chosen : ([...byDay.keys()].find((key) => key.startsWith(month)) ?? "");
      draw();
    } else if (target.dataset.day) {
      day = target.dataset.day;
      for (const button of daysGrid.querySelectorAll("[data-day]")) button.setAttribute("aria-pressed", String(button === target));
      drawTimes();
    } else if (target.dataset.slot) {
      choose(target.dataset.slot);
      for (const button of times.querySelectorAll("[data-slot]")) button.setAttribute("aria-pressed", String(button === target));
    }
  });

  // ---- Keeping what was typed

  const remembered = ["company", "note", "name", "email", "phone", "slot"];

  function save() {
    try {
      const values = Object.fromEntries(remembered.map((name) => [name, text(name)]));
      sessionStorage.setItem(STORE, JSON.stringify({ ...values, topics: picked("topics"), team: picked("team"), channel: picked("channel") }));
    } catch {
      // Private windows can refuse storage. The form works the same.
    }
  }

  function restore() {
    try {
      const values = JSON.parse(sessionStorage.getItem(STORE) ?? "null") as Record<string, string | string[]> | null;
      if (!values) return;
      for (const name of remembered) if (typeof values[name] === "string") field(name).value = values[name];
      for (const name of ["topics", "team", "channel"]) {
        const chosen = values[name];
        if (!Array.isArray(chosen) || chosen.length === 0) continue;
        for (const input of form!.querySelectorAll<HTMLInputElement>(`[name="${name}"]`)) input.checked = chosen.includes(input.value);
      }
    } catch {
      // A damaged entry is the same as none.
    }
  }

  function phoneRule() {
    root!.querySelector<HTMLElement>("[data-phone-optional]")!.hidden = picked("channel")[0] !== "video";
  }

  form.addEventListener("input", (event) => {
    const name = (event.target as HTMLInputElement).name;
    if (name) fail(name, "");
    if (name === "channel") phoneRule();
    save();
  });

  // ---- Booking

  const submit = form.querySelector<HTMLButtonElement>("[data-submit]")!;
  const stepOf: Record<string, Step> = { topics: "topics", company: "company", team: "company", slot: "slot", name: "contact", email: "contact", phone: "contact" };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (submit.disabled || !check("contact")) return;
    fail("form", "");
    submit.disabled = true;
    submit.setAttribute("aria-busy", "true");
    try {
      const response = await fetch("/api/consulenza/prenota", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          slot: text("slot"),
          name: text("name"),
          email: text("email"),
          phone: text("phone"),
          company: text("company"),
          note: text("note"),
          website: text("website"),
          team: picked("team")[0],
          topics: picked("topics"),
          channel: picked("channel")[0],
          elapsed: Date.now() - opened,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string; fields?: Record<string, string>; channel?: string; videoUrl?: string };
      if (response.ok) return confirm(data);

      if (data.error === "slot-taken") {
        choose("");
        await loadSlots(true);
        show("slot", true);
        fail("slot", "Quell’orario è appena stato preso. Scegline un altro.");
      } else if (data.error === "invalid" && data.fields) {
        const names = Object.keys(data.fields);
        const first = order.find((step) => names.some((name) => stepOf[name] === step)) ?? "contact";
        if (first !== "contact") show(first, true);
        for (const name of names) fail(name, data.fields[name]!);
      } else if (data.error === "too-many") {
        fail("form", "Troppe richieste in poco tempo. Riprova più tardi o scrivimi a info@fedeinfe.ai.");
      } else {
        fail("form", "Non sono riuscito a registrare la call. Riprova tra poco o scrivimi a info@fedeinfe.ai.");
      }
    } catch {
      fail("form", "Sembra che tu sia offline. Controlla la connessione e riprova.");
    } finally {
      submit.disabled = false;
      submit.removeAttribute("aria-busy");
    }
  });

  function confirm(data: { channel?: string; videoUrl?: string }) {
    const words = describeChoice();
    root!.querySelector<HTMLElement>("[data-done-when]")!.textContent = words.replace(/, (\d)/, " alle $1").replace(/–.*$/, "");
    const how = root!.querySelector<HTMLElement>("[data-done-how]")!;
    if (data.channel === "video") {
      how.textContent = "Ci vediamo in videochiamata su Google Meet: il link è nell’invito.";
    } else {
      how.textContent = `Ti chiamo io al ${text("phone")}.`;
    }
    root!.querySelector<HTMLElement>("[data-done-email]")!.textContent = text("email");
    try {
      sessionStorage.removeItem(STORE);
    } catch {
      // Nothing was stored.
    }
    show("done");
  }

  restore();
  phoneRule();
  // The calendar is read as soon as the form comes near, so the third step opens already filled.
  new IntersectionObserver(
    (entries, observer) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      loadSlots();
    },
    { rootMargin: "200px" },
  ).observe(root);
}
