export const jsonLd = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

export const course = {
  slug: "base",
  title: "Claude per intero",
  level: "Corso base",
  price: 79,
  text: "Dalla prima richiesta a un progetto con i tuoi documenti, la posta e il calendario.",
};

export const coming = [
  {
    slug: "programmazione",
    title: "Programmare con Claude",
    level: "Programmazione",
    price: 129,
    text: "Parti da un’idea e pubblica la tua prima applicazione con Claude Code.",
    project: "Una piccola app per gestire le iscrizioni a un evento, dal modulo ai posti disponibili.",
    steps: [
      "Descrivi il comportamento dell’app",
      "Costruisci la prima versione e salvala con Git",
      "Prova i casi limite e pubblica il sito",
    ],
  },
  {
    slug: "montaggio",
    title: "Montaggio video con l’AI",
    level: "Video editing",
    price: 119,
    text: "Parti da una registrazione lunga e monti un video breve, pronto per i social.",
    project: "Un video verticale con la tua voce, tagli a tempo e sottotitoli leggibili sul telefono.",
    steps: [
      "Scegli una storia nella trascrizione",
      "Monta il parlato e sincronizza i sottotitoli",
      "Aggiungi le grafiche ed esporta il video",
    ],
  },
];

export const courses = [course, ...coming];

// The bundle costs 2.25 times the mean course price. Round only once on the combined amount.
const totalCents = courses.reduce((sum, item) => sum + Math.round(item.price * 100), 0);
const discount = 25;
const bundleCents = Math.round((totalCents * (100 - discount)) / 100);
export const bundle = {
  discount,
  total: totalCents / 100,
  price: bundleCents / 100,
  saving: (totalCents - bundleCents) / 100,
};
export const euro = (value: number) =>
  value.toLocaleString("it-IT", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
  });

export const faqs = [
  {
    question: "Da dove parto se ho usato solo la chat?",
    answer:
      "Dal corso base. Apri la lezione su come chiedere bene e prova a riscrivere una richiesta che hai fatto ieri. Ti bastano il browser e un account Claude.",
  },
  {
    question: "Devo pagare anche Claude?",
    answer:
      "Puoi fare i primi 17 episodi con il piano gratuito, a parte la ricerca approfondita dell’ottavo. Per Cowork e alcune funzioni successive serve un piano a pagamento. L’abbonamento ad Anthropic è separato. Per la prova finale ti mostro anche la strada gratuita.",
  },
  {
    question: "Quanto tempo mi serve?",
    answer:
      "La maggior parte delle lezioni dura fra tre e cinque minuti. Per provare quello che hai visto, tieni altri cinque minuti. Alla fine scegli un lavoro tuo e lo porti fino alla consegna.",
  },
  {
    question: "Cosa comprende il prezzo?",
    answer: "Paghi una sola volta e hai accesso senza scadenza alle lezioni, ai file e agli aggiornamenti del corso che scegli.",
  },
  {
    question: "Quanto risparmio con il pacchetto completo?",
    answer: `Con il pacchetto pagherai ${euro(bundle.price)} per tutti e tre i corsi. Acquistandoli separatamente spenderesti ${euro(bundle.total)}. Risparmi ${euro(bundle.saving)}, il ${bundle.discount}% del totale. Puoi già iscriverti alla lista d’attesa per sapere quando sarà disponibile.`,
  },
  {
    question: "Posso passare dal telefono al computer?",
    answer:
      "Sì. Accedi con la stessa email per ritrovare il punto del video, le risposte e gli appunti. Alcuni esercizi, come mettere in ordine una cartella, si fanno sul computer.",
  },
  {
    question: "Chi tiene le lezioni?",
    answer:
      "Sono Federico Infelici. Scelgo gli esempi e preparo le lezioni. Nei video la mia immagine e la mia voce sono generate con l’AI. La School è indipendente da Anthropic.",
  },
];
