// Generates examples/example.xlsx: a small but realistic program in the PL28 format (docs/FORMAT.md), to send to
// people as a starting point. 5 weeks in 2 blocks (accumulo, then intensificazione ending with a test week),
// 3 days, squat / panca / stacco with lift types and a variant change per block, accessories, week dates.
// Run with `npm run example`. Not part of the app; tests/example.test.js checks the output imports cleanly.
//
// Written by the app's own exporter (src/export.js), so it has the same layout as the templates and exports:
// lift columns grouped by lift, `tipo alzata` row, real MROUND formulas with their kg already cached.
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expandV1 } from "../src/model.js";
import { parseTextTokens } from "../src/parse-common.js";
import { exportProgram } from "../src/export.js";
import { writeWorkbook } from "../src/xlsx-write.js";

const lifts = [{ id: "squat", name: "Squat", defaultMax: 180 }, { id: "panca", name: "Panca", defaultMax: 120 }, { id: "stacco", name: "Stacco", defaultMax: 210 }];

/** "4x6 {Squat .70}kg" → template; null stays null (not trained that week). */
const t = (s) => {
  if (s == null) return null;
  const r = parseTextTokens(s, lifts);
  if (r.error) throw new Error(`${s}: ${r.error}`);
  return r.template;
};

// Columns grouped by lift; within each day they are in training order (A: squat, panca · B: panca, stacco · C: all three).
const slots = [
  { name: "Squat", day: "A", type: "stressante" },
  { name: "Squat tecnica", day: "C", type: "tecnica" },
  { name: "Panca", day: "A", type: "stressante" },
  { name: "Panca volume", day: "B", type: "volume" },
  { name: "Panca var.", day: "C", type: "rigenerante" },
  { name: "Stacco", day: "B", type: "stressante" },
  { name: "Stacco var.", day: "C", type: "rigenerante" },
];

const blocks = [
  { name: "Blocco 1 – Accumulo", variants: ["no var.", "fermo 2''", "no var.", "presa stretta", "larsen", "no var.", "RDL"] },
  { name: "Blocco 2 – Intensificazione + test", variants: ["no var.", "discesa 3''", "no var.", "spoto", "fermo 1''", "no var.", "deficit 3cm"] },
];

// [week type, dates, block, one prescription per slot]
const weeks = [
  ["normale", "3-9/11", 0, ["4x6 {Squat .70}kg", "3x5 {Squat .60}kg", "5x5 {Panca .70}kg", "{Panca .65}kg 30-35RT", "4x6 @7", "4@7 + 90% 3x4", "3x8 {Stacco .50}kg"]],
  ["normale", "10-16/11", 0, ["4x5 {Squat .74}kg", "3x5 {Squat .62}kg", "5x4 {Panca .74}kg", "{Panca .68}kg 30-35RT", "4x5 @7", "4x4 {Stacco .75}kg", "3x8 {Stacco .525}kg"]],
  ["normale", "17-23/11", 0, ["4x4 {Squat .78}kg + ist.", "3x4 {Squat .65}kg", "5x3 {Panca .78}kg", "{Panca .70}kg 25-30RT", "4x5 @7/8", "3x3 {Stacco .80}kg", "3x6 {Stacco .55}kg"]],
  ["intensificazione", "24-30/11", 1, ["1@8 + 90% 3x3", "3x3 {Squat .68}kg", "1x1 {Panca .88}kg + 4x3 {Panca .83}kg", "{Panca .72}kg 20-25RT", "4x4 @7", "{Stacco .85}kg 15-20RT", "3x4 {Stacco .65}kg"]],
  ["test", "1-7/12", 1, ["TEST", "2x3 {Squat .60}kg", "TEST", null, "3x3 @6", "TEST", null]],
];

// [day, name, instructions, group, reps, intensity, sets in block 1, sets in block 2]
const accessories = [
  ["A", "Affondi", "manubri", "Femorali/glutei", "8-10", "RIR 2", 3, 3],
  ["A", "Rematore bilanciere", "", "Dorsali", "8-10", "RIR 1-2", 4, 3],
  ["B", "Leg curl", "seduto", "Femorali/glutei", "10-12", "RIR 1", 3, 3],
  ["B", "Lat machine", "presa larga", "Dorsali", "10-12", "RIR 1-2", 3, 3],
  ["C", "Curl manubri", "", "Bicipiti", "10-12", "RIR 1", 3, 2],
  ["C", "Pallof press", "", "Core laterale/rotazionale", "10/lato", "RIR 2", 3, 3],
];

const model = {
  ...expandV1({
    lifts,
    blocks,
    weeks: weeks.map(([type, dates, block], i) => ({ number: i + 1, type, dates, block })),
    days: ["A", "B", "C"],
    slots,
    prescriptions: weeks.map(([, , , cells]) => cells.map(t)),
    accessories: accessories.map(([day, name, instructions, group, reps, intensity, ...sets]) => ({
      day, name, instructions, group, reps: t(reps), intensity: t(intensity), sets, volumeOnly: false,
    })),
    notes: [
      "Esempio – 5 settimane, 3 giorni, squat / panca / stacco",
      "",
      "COME È FATTO",
      "• Massimali: nome in colonna A, massimale in colonna B (righe 3-5). Cambiali e tutti i kg si ricalcolano, arrotondati a 2,5 kg.",
      "• overall, riga 1: week | giorno (date) | tipo | una colonna per alzata \"Nome (giorno)\", raggruppate per alzata.",
      "• overall, riga 2: \"tipo alzata\" (stressante, tecnica, volume, rigenerante…), mostrato accanto al nome.",
      "• Una riga con A vuota apre un blocco: nome in B, varianti sotto le alzate. Le righe con il numero in A sono le settimane.",
      "• Carichi: formula =\"4x5 \"&MROUND(Massimali!$B$3*0.75,2.5)&\"kg\", oppure testo con segnaposto {Squat .75}kg. Cella vuota = alzata non fatta quella settimana.",
      "• accessori: una colonna \"Serie B…\" per blocco. Nella settimana di test l'app toglie 1 serie e aggiunge 1 al RIR.",
      "",
      "STRUTTURA",
      "• Blocco 1 (sett. 1-3): accumulo, volume in calo e intensità in salita.",
      "• Blocco 2 (sett. 4-5): intensificazione con top set a RPE e back-off; settimana 5 TEST di squat, panca e stacco.",
    ],
  }),
};

const out = fileURLToPath(new URL("../examples/example.xlsx", import.meta.url));
mkdirSync(fileURLToPath(new URL("../examples/", import.meta.url)), { recursive: true });
writeFileSync(out, await writeWorkbook(exportProgram(model, "pl28")));
console.log("Scritto", out);
