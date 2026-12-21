// The words of the courses page.

export const courses = [
  {
    level: "Base",
    title: "Dalla chat ai fatti",
    text: "Per chi parte da zero, o ha usato solo la chat. Impari le parole che servono, a chiedere bene e a far lavorare Claude in una tua cartella.",
    result: "Bollette e ricevute in ordine, con la tabella delle spese",
  },
  {
    level: "Intermedio",
    title: "Costruisci i tuoi strumenti",
    text: "Come si struttura un progetto, come si crea una skill e come si collegano posta e calendario, senza scrivere codice.",
    result: "Un tuo gestionale per preventivi e scadenze",
  },
  {
    level: "Avanzato",
    title: "Lavora anche senza di te",
    text: "Agenti, automazioni e controlli, per chi costruisce già i suoi strumenti e vuole farli girare da soli.",
    result: "Un report che trovi pronto ogni lunedì",
  },
] as const;

export const method = [
  { icon: "clock", title: "Lezioni corte", text: "Una cosa alla volta, con ogni clic mostrato in grande. Ti fermi e riprendi quando vuoi." },
  { icon: "text", title: "Passaggi scritti", text: "Sotto ogni video trovi i passi da seguire e le richieste da copiare." },
  { icon: "computer", title: "Mac e Windows", text: "Dove i passaggi cambiano, li vedi per il tuo computer." },
] as const;

export const faqs = [
  { question: "Devo saper programmare?", answer: "No. Scrivi a Claude in italiano, come a un collega. Le parole tecniche te le spiego quando servono." },
  {
    question: "Serve un abbonamento a Claude?",
    answer:
      "Per far lavorare Claude sui tuoi file sì: serve almeno il piano Pro, che a dicembre 2026 costa 20 dollari al mese più tasse, o 17 al mese se paghi l’anno intero. Lo paghi ad Anthropic e non è compreso nel corso.",
  },
  { question: "Quanto costerà il corso?", answer: "Non l’ho ancora fissato. Lo scrivo prima a chi è in lista, e iscriverti alla lista non ti impegna a comprare." },
  { question: "Quando esce?", answer: "Lo sto preparando e non ho ancora una data. Ti scrivo appena il corso base è pronto." },
  { question: "È un corso ufficiale di Anthropic?", answer: "No. È un corso indipendente, fatto da me. Claude è un marchio di Anthropic, che non ha legami con questo corso." },
  { question: "Come mi cancello dalla lista?", answer: "In ogni email sui corsi c’è il link per cancellarti. Oppure scrivi a info@fedeinfe.ai." },
];
