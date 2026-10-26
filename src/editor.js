// In-app editing of a program's sessions (v3 step 1): change, add, delete and move exercises, applied to one week,
// the whole block or every week. Every operation returns a new model; the original is never changed, which is what
// makes undo/redo (createHistory) a list of models.
// Called by ui/edit.js and ui/session.js. Pure: no DOM, no Capacitor.
//
// An item is addressed by {week, day, index}: week number, day letter, position in that day's items.
// The same exercise in other weeks is found by kind + name + how many items of that kind and name come before it
// in the day (the 2nd "Panca" matches the 2nd "Panca"), so a rename or a reorder in one week doesn't confuse it.
import { LIGHT_TYPES, rirPlusOne, rirMinusOne, validateProgram } from "./model.js";
import { parseTextTokens } from "./parse-common.js";

export const SCOPES = ["week", "block", "all"];

/** The week numbers a change reaches: this week, its block's weeks, or every week. */
export function scopeWeeks(m, n, scope) {
  if (scope === "all") return m.weeks.map((w) => w.n);
  if (scope === "block") {
    const b = m.weeks.find((w) => w.n === n)?.block;
    if (b != null) return m.weeks.filter((w) => w.block === b).map((w) => w.n);
  }
  return [n];
}

export function itemAt(m, { week, day, index }) {
  return dayOf(m, week, day)?.items[index] || null;
}

/** Changes `changes` ({name, instructions, liftType, prescription, load, group, note, kind}) on the item and its matches. */
export function editItem(m, ref, changes, scope) {
  const src = itemAt(m, ref);
  if (!src) throw new Error("Esercizio non trovato");
  const occ = occurrence(dayOf(m, ref.week, ref.day).items, ref.index);
  return eachMatch(m, ref, scope, src, occ, (items, i, n) => {
    const ch = n === ref.week || items[i].kind !== "acc" ? changes : shiftLight(changes, isLight(m, ref.week), isLight(m, n));
    if (ch.prescription && setsOf(ch.prescription) === 0) items.splice(i, 1); // a light week at 0 sets: not done
    else items[i] = { ...items[i], ...ch };
  });
}

/** Deletes the item and its matches. */
export function removeItem(m, ref, scope) {
  const src = itemAt(m, ref);
  if (!src) throw new Error("Esercizio non trovato");
  const occ = occurrence(dayOf(m, ref.week, ref.day).items, ref.index);
  return eachMatch(m, ref, scope, src, occ, (items, i) => items.splice(i, 1));
}

/** Moves the item one place up (dir = -1) or down (+1) in its day, and its matches in theirs. */
export function moveItem(m, ref, dir, scope) {
  const src = itemAt(m, ref);
  if (!src) throw new Error("Esercizio non trovato");
  const occ = occurrence(dayOf(m, ref.week, ref.day).items, ref.index);
  return eachMatch(m, ref, scope, src, occ, (items, i) => {
    const j = i + dir;
    if (j < 0 || j >= items.length) return false;
    [items[i], items[j]] = [items[j], items[i]];
  });
}

/**
 * Adds `item` to day `day` of week `week` and, by scope, of the other weeks: a main lift after the day's last main
 * lift, an accessory at the end. A week without that day gets the day. In the PL28 format an accessory added to a
 * light week gets one set less and RIR +1, like the ones read from the file.
 */
export function addItem(m, { week, day }, item, scope) {
  const out = structuredClone(m);
  let count = 0;
  for (const n of scopeWeeks(m, week, scope)) {
    const w = out.weeks.find((x) => x.n === n);
    let d = w.days.find((x) => x.letter === day);
    if (!d) {
      d = { letter: day, items: [] };
      w.days.push(d);
      w.days.sort((a, b) => out.days.indexOf(a.letter) - out.days.indexOf(b.letter));
    }
    let it = { ...item };
    if (n !== week && it.kind === "acc") it = { ...it, ...shiftLight({ prescription: it.prescription, load: it.load }, isLight(m, week), isLight(m, n)) };
    if (it.kind === "acc" && setsOf(it.prescription) === 0) continue;
    const at = it.kind === "main" ? d.items.filter((x) => x.kind === "main").length : d.items.length;
    d.items.splice(at, 0, it);
    count++;
  }
  return { model: dropEmptyDays(out), count };
}

/** The empty exercise the "add" form starts from. */
export function blankItem(kind) {
  return { kind, name: "", instructions: null, liftType: null, prescription: null, load: null, group: kind === "main" ? "Fondamentale" : null, note: null };
}

// ---------------------------------------------------------------- text ↔ template

/** A template as editable text: loads become {Squat .57} placeholders (the same syntax as in the xlsx). */
export function templateText(tpl, lifts) {
  if (!tpl) return "";
  return tpl.parts.map((p) => (typeof p === "string" ? p : `{${lifts.find((l) => l.id === p.lift)?.name ?? p.lift} ${p.pct}}`)).join("");
}

/** Text with {Squat .57} placeholders → {template} (null when empty) or {error}. Loads round to 2.5 kg. */
export function textTemplate(s, lifts) {
  const t = String(s ?? "").trim();
  if (!t) return { template: null };
  return parseTextTokens(t, lifts);
}

// ---------------------------------------------------------------- undo / redo

/** Undo/redo over whole models. `dirty()` is true when the current model isn't the one editing started from. */
export function createHistory(model, limit = 100) {
  const past = [];
  const future = [];
  let current = model;
  return {
    current: () => current,
    apply(next) {
      past.push(current);
      if (past.length > limit) past.shift();
      current = next;
      future.length = 0;
    },
    undo() { if (past.length) { future.push(current); current = past.pop(); } return current; },
    redo() { if (future.length) { past.push(current); current = future.pop(); } return current; },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    dirty: () => current !== model,
  };
}

// ---------------------------------------------------------------- checks

/** validateProgram's errors, each with where it is in words: "Settimana 3 · Giorno A · esercizio 2". */
export function editErrors(m) {
  return validateProgram(m).map((e) => {
    const [, wi, di, ii] = /^weeks\.(\d+)(?:\.days\.(\d+)(?:\.items\.(\d+))?)?/.exec(e.path) || [];
    const w = wi != null ? m.weeks[+wi] : null;
    const where = [w && `Settimana ${w.n}`, di != null && w && `Giorno ${w.days[+di]?.letter}`, ii != null && `esercizio ${+ii + 1}`]
      .filter(Boolean).join(" · ");
    return { ...e, where: where || "Programma" };
  });
}

// ---------------------------------------------------------------- helpers

function dayOf(m, week, day) {
  return m.weeks.find((w) => w.n === week)?.days.find((d) => d.letter === day) || null;
}

/** How many items with the same kind and name come before index i, counting itself (1 = the first). */
function occurrence(items, i) {
  const it = items[i];
  return items.slice(0, i + 1).filter((x) => x.kind === it.kind && x.name === it.name).length;
}

function findOccurrence(items, kind, name, occ) {
  let k = 0;
  return items.findIndex((x) => x.kind === kind && x.name === name && ++k === occ);
}

/** Runs fn(items, index, weekNumber) on the matching item of every week in scope. Returns {model, count}. */
function eachMatch(m, ref, scope, src, occ, fn) {
  const out = structuredClone(m);
  let count = 0;
  for (const n of scopeWeeks(m, ref.week, scope)) {
    const d = dayOf(out, n, ref.day);
    if (!d) continue;
    const i = n === ref.week ? ref.index : findOccurrence(d.items, src.kind, src.name, occ);
    if (i < 0) continue;
    if (fn(d.items, i, n) !== false) count++;
  }
  return { model: dropEmptyDays(out), count };
}

/** A day left with no exercises isn't trained that week: remove it. */
function dropEmptyDays(m) {
  for (const w of m.weeks) w.days = w.days.filter((d) => d.items.length);
  return m;
}

/** Light weeks change sets and RIR only in the PL28 format (FORMAT.md); coach programs are written out. */
function isLight(m, n) {
  return m.format === "pl28" && LIGHT_TYPES.includes(m.weeks.find((w) => w.n === n)?.type);
}

/** The sets in "3x8-10" (3), or null if the prescription doesn't start with "<n>x". */
function setsOf(tpl) {
  const m = typeof tpl?.parts[0] === "string" && /^(\d+)x/.exec(tpl.parts[0]);
  return m ? +m[1] : null;
}

/** An accessory change copied from a normal week to a light one gets −1 set / RIR +1, and the reverse. */
function shiftLight(changes, fromLight, toLight) {
  if (fromLight === toLight) return changes;
  const out = { ...changes };
  const delta = toLight ? -1 : 1;
  if (changes.prescription && setsOf(changes.prescription) != null) {
    const [first, ...rest] = changes.prescription.parts;
    out.prescription = { parts: [first.replace(/^\d+/, (s) => String(Math.max(0, +s + delta))), ...rest] };
  }
  if (changes.load?.parts.every((p) => typeof p === "string")) {
    const t = changes.load.parts.join("");
    out.load = { parts: [toLight ? rirPlusOne(t) : rirMinusOne(t)] };
  }
  return out;
}
