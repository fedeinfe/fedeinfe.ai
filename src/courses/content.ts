export const jsonLd = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

/** The base course costs less for the first people who buy it. The server counts the orders and moves the price. */
export const launch = { seats: 100, price: 79, then: 119 };
export const basePrice = (sold: number) => (sold < launch.seats ? launch.price : launch.then);

/** What the sales page promises. Each one is binding once sales open: change the terms in privacy.astro together. */
export const refundDays = 30;

/** Read from socials.fedeinfe.ai on 26 December 2026 and rounded down. Update them together, with the date. */
export const audience = { followers: "30.000", views: "2,2 milioni", saves: "73.000" };

export const course = {
  slug: "base",
  title: "Claude per intero",
  level: "Corso base",
  price: launch.price,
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
const discount = 25;
const cents = (value: number) => Math.round(value * 100);
export function bundleOf(items: { price: number }[]) {
  const total = items.reduce((sum, item) => sum + cents(item.price), 0);
  const price = Math.round((total * (100 - discount)) / 100);
  return { discount, total: total / 100, price: price / 100, saving: (total - price) / 100 };
}
export const bundle = bundleOf(courses);

/**
 * The bill for the chosen courses. `more` is what it takes to go from this choice to all three:
 * below zero when the bundle costs less than what is already chosen.
 */
export function quote(picked: string[], items: { slug: string; title: string; price: number }[]) {
  const chosen = items.filter((item) => picked.includes(item.slug));
  const list = chosen.reduce((sum, item) => sum + cents(item.price), 0);
  const all = chosen.length === items.length;
  const offer = bundleOf(items);
  return {
    chosen,
    missing: items.filter((item) => !picked.includes(item.slug)),
    all,
    list: list / 100,
    saving: all ? offer.saving : 0,
    total: all ? offer.price : list / 100,
    more: (cents(offer.price) - list) / 100,
  };
}

export const euro = (value: number) =>
  value.toLocaleString("it-IT", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
  });

/** The questions, with the base course at the price it has today. */
export const faqs = (price: number) => [
  {
    question: "Non sono pratico di computer. Ce la faccio?",
    answer:
      "Sì, se sai usare la posta e aprire un file. Nei video ogni clic è ingrandito, puoi rallentarli e hai i passaggi scritti sotto. Su Instagram quasi due terzi di chi mi segue hanno più di 45 anni.",
  },
  {
    question: "Su YouTube è gratis. Perché dovrei pagare?",
    answer:
      "Le singole funzioni le trovi gratis, anche nelle mie guide. Nel corso segui un lavoro solo dall’inizio alla fine, con i file già pronti, un esercizio per ogni lezione e il controllo dei numeri che Claude ti dà.",
  },
  {
    question: "Devo pagare anche Claude?",
    answer:
      "Puoi fare i primi 17 episodi con il piano gratuito, a parte la ricerca approfondita dell’ottavo. Per Cowork e alcune funzioni successive serve un piano a pagamento. L’abbonamento ad Anthropic è separato. Per la prova finale ti mostro anche la strada gratuita.",
  },
  {
    question: "Quanto tempo mi serve?",
    answer:
      "Le lezioni durano fra tre e cinque minuti. Per provare quello che hai visto, tieni altri cinque minuti. Alla fine scegli un lavoro tuo e lo porti fino alla consegna.",
  },
  {
    question: "E se non mi serve?",
    answer: `Hai ${refundDays} giorni dall’acquisto. Scrivi a info@fedeinfe.ai dall’email che usi per il corso e ti restituisco tutto. Puoi chiederlo anche se hai già visto le lezioni.`,
  },
  {
    question: "Il prezzo resta questo?",
    answer:
      price === launch.price
        ? `Claude per intero costa ${euro(launch.price)} per i primi ${launch.seats} iscritti, poi passa a ${euro(launch.then)}. Se sei in lista prima dell’apertura, il prezzo che vedi oggi resta il tuo.`
        : `Sì. Il prezzo di lancio era per i primi ${launch.seats} iscritti e ora Claude per intero costa ${euro(price)}. Lo conserva solo chi era in lista prima dell’apertura.`,
  },
  {
    question: "Prendo il base adesso o aspetto il pacchetto?",
    answer:
      "Puoi partire dal base. Quando escono anche gli altri due corsi, per completare il pacchetto paghi solo la differenza. In tutto spendi come chi li prende insieme.",
  },
  {
    question: "Quando apre la School?",
    answer:
      "Il primo a uscire è Claude per intero. Sto finendo i video e la data te la scrivo quando sono tutti pronti. Intanto puoi seguire due lezioni gratis.",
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
