// The form of the courses' waiting list: sends it and says what to do next.
const root = document.querySelector<HTMLElement>("[data-list]");
const form = root?.querySelector<HTMLFormElement>("[data-list-form]");

if (root && form) {
  const opened = performance.now();
  const done = root.querySelector<HTMLElement>("[data-list-done]")!;
  const heading = root.querySelector<HTMLElement>("[data-list-heading]")!;
  const text = root.querySelector<HTMLElement>("[data-list-text]")!;
  const button = form.querySelector<HTMLButtonElement>("[type=submit]")!;
  const email = form.elements.namedItem("email") as HTMLInputElement;
  // Where the visitor comes from: ?da=<guida>, written by the links in the guides and in the bot.
  const source = new URLSearchParams(location.search).get("da") ?? "";

  const say = (field: string, message: string) => {
    form.querySelector<HTMLElement>(`[data-error="${field}"]`)!.textContent = message;
    if (field === "email") email.setAttribute("aria-invalid", String(Boolean(message)));
  };
  email.addEventListener("input", () => say("email", ""));

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (button.getAttribute("aria-busy") === "true") return;
    say("form", "");
    say("email", "");
    if (!email.value.trim() || !email.checkValidity()) {
      say("email", email.value.trim() ? "Controlla l’indirizzo email: manca qualcosa." : "Scrivi la tua email.");
      email.focus();
      return;
    }
    button.setAttribute("aria-busy", "true");
    try {
      if (import.meta.env.DEV) {
        heading.textContent = "Prova completata";
        text.textContent = "Il modulo locale non aggiunge indirizzi alla lista e non invia email.";
        form.hidden = true;
        done.hidden = false;
        done.querySelector(".cs-fine")?.setAttribute("hidden", "");
        heading.focus();
        return;
      }
      // The chosen courses and their price travel with the answer, so the promise is written down.
      const data = Object.fromEntries(new FormData(form));
      const response = await fetch("/api/corsi/iscriviti", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...data, wish: [data.pick, data.wish].filter(Boolean).join(" · "), source, elapsed: performance.now() - opened }),
      });
      const answer = (await response.json().catch(() => ({}))) as { sent?: boolean; fields?: Record<string, string> };
      if (response.status === 422) {
        say("email", answer.fields?.email ?? "Controlla l’indirizzo email.");
        email.focus();
      } else if (response.status === 429) {
        say("form", "Hai provato troppe volte. Aspetta un’ora e riprova.");
      } else if (!response.ok) {
        say("form", "Qualcosa non ha funzionato e non ti ho iscritto. Riprova tra qualche minuto.");
      } else {
        const address = document.createElement("b");
        address.textContent = email.value.trim();
        if (answer.sent) {
          heading.textContent = "Apri la tua posta";
          text.replaceChildren("Ti ho mandato un’email a ", address, ". Tocca il bottone che trovi dentro e sei in lista.");
        } else {
          heading.textContent = "Richiesta salvata";
          text.replaceChildren("Oggi le iscrizioni sono tante: l’email per confermare arriva entro domani a ", address, ".");
        }
        form.hidden = true;
        done.hidden = false;
        heading.focus({ preventScroll: true });
        root.scrollIntoView({ block: "nearest" });
      }
    } catch {
      say("form", "Non riesco a collegarmi. Controlla internet e riprova.");
    } finally {
      button.removeAttribute("aria-busy");
    }
  });

  root.querySelector("[data-list-again]")!.addEventListener("click", () => {
    done.hidden = true;
    form.hidden = false;
    email.focus();
    email.select();
  });
}

export {};
