export const jsonLd = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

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
    answer:
      "Il pagamento è unico per il corso che scegli. Hai accesso senza scadenza alle lezioni di quel corso e ai suoi aggiornamenti. Gli altri corsi si acquistano a parte.",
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
export const coming = [
  {
    slug: "intermedio",
    title: "Claude intermedio",
    level: "Intermedio",
    price: 99,
    text: "Trasforma le mail e i preventivi della settimana in un lavoro che puoi ripetere.",
    project: "Un riepilogo del lunedì con i preventivi in scadenza e le mail da rivedere.",
    steps: [
      "Dai al progetto una fonte di dati aggiornata",
      "Scrivi una skill per i preventivi",
      "Pianifica il riepilogo e verifica le cifre",
    ],
  },
  {
    slug: "programmazione",
    title: "Programmare con Claude Code",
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
