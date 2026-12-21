// The one email of the waiting list: the link that confirms the address.
import { contactEmail } from "../consulting/config.ts";
import { button, color, escape, firstName, page, SITE, type Message } from "../consulting/mail.ts";

export function confirmEmail(name: string, token: string): Omit<Message, "to"> {
  const link = `${SITE}/corsi/conferma/?t=${token}`;
  // Anyone can type any address in the form: only a real first name gets in, never a link or an advert.
  const first = firstName(name);
  const hello = /^[\p{L}'’-]{1,30}$/u.test(first) ? `Ciao ${first}` : "Ciao";
  const html = page({
    title: "Conferma la tua email",
    preheader: "Tocca il bottone e sei in lista per i corsi su Claude.",
    badge: "Manca un tocco",
    heading: "Conferma la tua email",
    intro: `${escape(hello)}, hai chiesto di entrare nella lista d’attesa dei corsi su Claude. Tocca il bottone qui sotto e sei dentro.`,
    actions: button(link, "Sì, mettimi in lista"),
    cards: "",
    closing: `Ti scrivo quando apre il primo corso. Se vuoi dirmi cosa ti piacerebbe imparare, rispondi a questa email: la leggo io.<br><br>A presto,<br><b style="color:${color.ink};">Federico</b>`,
    footer: `Non hai chiesto tu di iscriverti? Ignora questa email: senza conferma non ti scrivo più e il tuo indirizzo viene cancellato.<br>Se il bottone non funziona, copia questo indirizzo nel browser: <span style="word-break:break-all;">${link}</span><br>Federico Infelici · P.IVA 02427350513 · <a href="${SITE}/corsi/#privacy" style="color:${color.faint};">Come tratto i tuoi dati</a>`,
  });
  const text = [
    `${hello},`,
    "",
    "hai chiesto di entrare nella lista d’attesa dei corsi su Claude. Apri questo indirizzo e sei dentro:",
    link,
    "",
    "Ti scrivo quando apre il primo corso. Se vuoi dirmi cosa ti piacerebbe imparare, rispondi a questa email: la leggo io.",
    "",
    "A presto,",
    "Federico",
    "",
    "Non hai chiesto tu di iscriverti? Ignora questa email: senza conferma non ti scrivo più e il tuo indirizzo viene cancellato.",
  ].join("\n");
  return { replyTo: contactEmail, subject: "Conferma la tua email per i corsi su Claude", html, text };
}
