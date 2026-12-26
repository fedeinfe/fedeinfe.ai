// The words of the home. Facts, addresses and dates repeat src/links.ts: change them together.
import type { ImageMetadata } from "astro";
import { appIcon } from "../icons";

export interface App {
  name: string;
  what: string;
  /** Where it runs. */
  on: string;
  icon: ImageMetadata;
  links: [label: string, href: string][];
}
const mac = (slug: string, name: string, what: string): App => ({
  name,
  what,
  on: "Mac",
  icon: appIcon(slug),
  links: [["Provala dal browser", `https://getquits.app/apps/${slug}/`]],
});
const phone = (slug: string, name: string, what: string, ios: string, android: string): App => ({
  name,
  what,
  on: ios ? "iPhone e Android" : "Android",
  icon: appIcon(slug),
  links: [["App Store", ios] as [string, string], ["Google Play", android] as [string, string]].filter(([, href]) => href),
});
const play = "https://play.google.com/store/apps/details?id=com.fedeinfe.";

export const apps: App[] = [
  mac("revs", "Revs", "Ti dice come sta il tuo Mac."),
  phone("rottenpdf", "RottenPDF", "Legge i PDF ad alta voce, come al karaoke.", "https://apps.apple.com/app/rottenpdf/id6796244459", play + "rottenpdf"),
  mac("eighty", "Eighty", "Ferma la ricarica prima del 100%."),
  mac("tone", "Tone", "Un volume diverso per ogni app."),
  mac("orario", "Orario", "Entri in riunione direttamente dal calendario."),
  mac("dusk", "Dusk", "Oscura tutte le finestre tranne quella che usi."),
  {
    name: "Rapp",
    what: "L’app per fare freestyle. È arrivata 18ª sull’App Store.",
    on: "iPhone",
    icon: appIcon("rapp"),
    links: [["Instagram", "https://www.instagram.com/rappmobile/"]],
  },
  mac("squish", "Squish", "Riduce il peso di foto e video appena arrivano."),
  mac("pausa", "Pausa", "Ogni 20 minuti ti ricorda di guardare lontano."),
  mac("onda", "Onda", "Incolli il link e salvi il video sul Mac."),
  mac("freshen", "Freshen", "Trova le app da aggiornare."),
  phone("scratchy", "Scratchy", "Tocchi dove ti prude e chi ti gratta lo vede.", "https://apps.apple.com/it/app/scratchy-the-perfect-spot/id6477536545", play + "scratchy"),
  mac("scrap", "Scrap", "Ritrovi tutto quello che hai copiato."),
  mac("vigil", "Vigil", "Tiene sveglio il Mac."),
  phone("revenue-glance", "Revenue Glance", "I guadagni di AdMob in un widget.", "https://apps.apple.com/app/revenue-glance/id6838062608", play + "admob"),
  mac("twofold", "Twofold", "Trova ed elimina le foto doppie."),
  mac("quickmd", "QuickMD", "Apri una nota con due tasti."),
  mac("stow", "Stow", "Nasconde le icone in alto finché non ti servono."),
  phone("etuner", "eTuner", "Ti dice come spostare ogni selletta della chitarra.", "", play + "etuner"),
  mac("unwind", "Unwind", "Elimina i file che gli agenti AI lasciano sul Mac."),
];

export const jobs = [
  { company: "Rendi", role: "Product Engineer", period: "dal 2026", icon: appIcon("rendi"), text: "Seguo lo sviluppo dei prodotti dal primo schizzo alla pubblicazione." },
  { company: "Carrefour Italia", role: "Lead Mobile Developer", period: "2023–26", icon: appIcon("carrefour"), text: "Ho guidato il team dell’app, dalla carta fedeltà alla spesa online e ai servizi in negozio." },
  { company: "Freelance", role: "Senior Software Engineer", period: "dal 2022", text: "Sviluppo app in React Native, API in Node.js e siti web. Ho creato anche un bot Telegram che usa l’AI." },
  { company: "Hetalab", role: "Full Stack Developer e UI/UX Designer", period: "2022–23", icon: appIcon("hetalab"), text: "Ho sviluppato software per aziende, tra cui una piattaforma che Guess usa per progettare negozi in 3D." },
  { company: "Rapp", role: "Co-fondatore e Mobile Developer", period: "2020–25", icon: appIcon("rapp"), text: "Abbiamo creato da zero un’app per il freestyle, arrivata a oltre 30.000 download." },
  { company: "Livemote", role: "Mobile App Developer", period: "2019–21", icon: appIcon("livemote"), text: "Assistenza a distanza, con chat e videochiamate in realtà aumentata." },
  { company: "Esimple", role: "Mobile Application Developer", period: "2018–19", icon: appIcon("esimple"), text: "App in realtà aumentata con Unity 3D." },
];
