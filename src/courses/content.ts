export const jsonLd = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

/** The base course costs less for the first people who buy it. The server counts the orders and moves the price. The dashboard can change these three numbers: the server writes them here. */
export const launch = { seats: 100, price: 79, then: 119 };
export const basePrice = (sold: number) => (sold < launch.seats ? launch.price : launch.then);

/** Read from socials.fedeinfe.ai on 26 December 2026 and rounded down. Update them together, with the date. */
export const audience = { followers: "30.000", views: "2,2 milioni", saves: "73.000" };

/** What Anthropic asks in Italy for the plan the exercises need: 21,96 € on the receipts of December 2026. */
export const claudePro = "22 € al mese, IVA compresa";

export const course = {
  slug: "base",
  title: "Claude per intero",
  level: "Corso base",
  price: launch.price,
  text: "Claude lavora sui file del tuo computer. Tu gli scrivi che cosa ti serve e trovi il lavoro fatto.",
  /** Different files in the lessons, counted on 1 January 2027. Once they are online the page counts them itself. */
  files: 36,
};

export const coming = [
  {
    slug: "programmazione",
    title: "Programmare con Claude",
    level: "Programmazione",
    price: 129,
    text: "Crei la tua prima app e la metti online.",
    steps: ["La descrivi a parole tue", "La costruisci con Claude Code", "La provi e la pubblichi"],
  },
  {
    slug: "montaggio",
    title: "Montaggio video con l’AI",
    level: "Video editing",
    price: 119,
    text: "Da una registrazione lunga tiri fuori un video per i social.",
    steps: ["Scegli i pezzi migliori", "Sincronizzi voce e sottotitoli", "Aggiungi le grafiche"],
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

export const euro = (value: number) =>
  value.toLocaleString("it-IT", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
  });

/** The questions as they are today: the price of the base course, the free lesson online or not, sales open or not. */
export const faqs = ({ price, trial, open }: { price: number; trial: boolean; open: boolean }) => {
  const all = bundleOf([{ price }, ...coming]);
  return [
  {
    question: "Non sono pratico di computer. Ce la faccio?",
    answer:
      "Sì, se sai aprire un file e mandare una mail. A Claude scrivi in italiano, come a un collega. Nei video vedi dove clicco e sotto trovi i passaggi scritti, con le richieste da copiare.",
  },
  {
    question: "Devo pagare anche Claude?",
    answer: `Sì. Per gli esercizi serve il piano Pro di Claude: costa ${claudePro}, e lo paghi ad Anthropic, a parte dal corso. Il piano gratuito non basta, perché non ha la scheda Code, quella che lavora sulle tue cartelle.`,
  },
  {
    question: "Mi serve un computer o basta il telefono?",
    answer:
      "I video li guardi anche dal telefono. Per gli esercizi serve un computer, Mac o Windows, con l’app Claude. Accedi con la stessa email su tutti e due e riparti dal punto in cui eri.",
  },
  {
    question: "Su YouTube è gratis. Perché dovrei pagare?",
    answer:
      "Le singole funzioni le trovi gratis, anche nelle mie guide. Qui le impari in ordine, ogni volta su un lavoro vero e con i file per rifarlo. Alla fine Claude ti confronta tre preventivi per rifare un bagno e scrive le domande per i fornitori. Se ti fermi, mi scrivi.",
  },
  {
    question: "Quanto tempo mi serve?",
    answer: "Le lezioni sono brevi e la durata di ognuna è scritta nel programma. Guardi il video, poi provi con i file pronti. Ne fai una alla volta, quando vuoi.",
  },
  {
    question: "E se mi blocco?",
    answer:
      "Sotto ogni video c’è la sezione Note. Scrivi la tua domanda con @fedeinfe: la leggo e ti rispondo lì e per email. Gli appunti senza @fedeinfe restano solo tuoi.",
  },
  {
    question: "E se l’app di Claude cambia?",
    answer: "Succede spesso. Quando un menu cambia parecchio, aggiorno la lezione o ci metto un avviso. Gli aggiornamenti sono compresi nel prezzo.",
  },
  {
    question: "Posso avere un rimborso?",
    answer: `No. Il corso si apre subito e per intero, quindi dopo l’acquisto non sono previsti rimborsi. ${trial ? "La lezione 2 è gratis" : "Il giorno dell’apertura trovi la lezione 2 gratis"}: provala e compra solo se ti convince. Se il corso non funziona o è diverso da come lo descrivo qui, scrivimi a info@fedeinfe.ai: in quel caso valgono le tutele di legge.`,
  },
  {
    question: "Il prezzo resta questo?",
    answer:
      price === launch.price
        ? `Claude per intero costa ${euro(launch.price)} per i primi ${launch.seats} iscritti, poi passa a ${euro(launch.then)}. Paghi una volta sola, senza abbonamento.`
        : `Sì. Claude per intero costa ${euro(price)}. Paghi una volta sola, senza abbonamento.`,
  },
  {
    question: "Prendo il primo adesso o aspetto gli altri?",
    answer: `Puoi partire adesso senza perdere lo sconto. Se prendi Claude per intero a ${euro(price)}, quando escono gli altri due li aggiungi con ${euro(all.price - price)}. In tutto spendi ${euro(all.price)}, come chi li prende insieme.`,
  },
  ...(open
    ? []
    : [
        {
          question: "Quando apre la School?",
          answer: `Sto finendo i video di Claude per intero, il primo corso. Se mi lasci l’email, ti avviso il giorno dell’apertura.${trial ? " Intanto puoi seguire la lezione 2, gratis." : ""}`,
        },
      ]),
  {
    question: "Chi tiene le lezioni?",
    answer:
      "Io, Federico Infelici. Le lezioni le preparo io e alle domande rispondo io. Nei video vedi e senti una mia replica creata con l’AI. Il corso è indipendente da Anthropic, l’azienda che ha creato Claude.",
  },
];
};
