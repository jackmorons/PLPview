// In-app editor, step 1 (src/editor.js): scoped edits, the PL28 light-week rule, undo/redo, text ↔ template,
// and saving an edit as a revision (library.js).
import { describe, it, expect } from "vitest";
import {
  editItem, removeItem, moveItem, addItem, blankItem, scopeWeeks, itemAt, templateText, textTemplate, createHistory, editErrors,
} from "../src/editor.js";
import { exportFormats, exportProgram, sameProgram } from "../src/export.js";
import { writeWorkbook } from "../src/xlsx-write.js";
import { parseXlsx } from "../src/parser.js";
import { createLibrary } from "../src/library.js";
import { currentRevision } from "../src/programs.js";
import { session, maxesFor } from "../src/resolve.js";
import { pl28, model, fixture, memoryStore } from "./helpers.js";

const base = pl28();
const coach = model("PL28_coach.xlsx");
const items = (m, n, letter) => m.weeks.find((w) => w.n === n).days.find((d) => d.letter === letter)?.items || [];
const find = (m, n, letter, name) => items(m, n, letter).findIndex((i) => i.name === name);
const ref = (m, n, letter, name) => ({ week: n, day: letter, index: find(m, n, letter, name) });
// PL28, day B: "Leg curl seduto" 3x8-12 RIR 1 in block 2 (weeks 6–10); week 10 is transizione.
const LC = "Leg curl seduto";

describe("scope", () => {
  it("this week, the block, every week", () => {
    expect(scopeWeeks(base, 7, "week")).toEqual([7]);
    expect(scopeWeeks(base, 7, "block")).toEqual([6, 7, 8, 9, 10]);
    expect(scopeWeeks(base, 7, "all")).toHaveLength(20);
  });

  it("an edit in one week changes only that week", () => {
    const { model: m, count } = editItem(base, ref(base, 7, "B", LC), { instructions: "una gamba" }, "week");
    expect(count).toBe(1);
    expect(items(m, 7, "B")[find(m, 7, "B", LC)].instructions).toBe("una gamba");
    expect(items(m, 8, "B")[find(m, 8, "B", LC)].instructions).toBe(items(base, 8, "B")[find(base, 8, "B", LC)].instructions);
    expect(base).toEqual(pl28()); // the original is never changed
  });

  it("a rename for the whole block finds the exercise by its old name in every week", () => {
    const { model: m, count } = editItem(base, ref(base, 7, "B", LC), { name: "Leg curl sdraiato" }, "block");
    expect(count).toBe(5);
    for (const n of [6, 7, 8, 9, 10]) expect(find(m, n, "B", "Leg curl sdraiato")).toBeGreaterThanOrEqual(0);
    expect(find(m, 11, "B", LC)).toBeGreaterThanOrEqual(0);
  });
});

describe("the PL28 light-week rule", () => {
  it("4 sets for the block: 4x in normal weeks, 3x and RIR +1 in the transizione week", () => {
    const r = ref(base, 7, "B", LC);
    const { model: m } = editItem(base, r, { prescription: { parts: ["4x8-12"] }, load: { parts: ["RIR 1"] } }, "block");
    const lc = (n) => items(m, n, "B")[find(m, n, "B", LC)];
    expect([lc(7).prescription.parts[0], lc(7).load.parts[0]]).toEqual(["4x8-12", "RIR 1"]);
    expect([lc(10).prescription.parts[0], lc(10).load.parts[0]]).toEqual(["3x8-12", "RIR 2"]);
  });

  it("editing from the light week works backwards: normal weeks get one set more", () => {
    const { model: m } = editItem(base, ref(base, 10, "B", LC), { prescription: { parts: ["3x10"] } }, "block");
    expect(items(m, 7, "B")[find(m, 7, "B", LC)].prescription.parts[0]).toBe("4x10");
  });

  it("a block-wide accessory edit keeps a PL28 program exportable as PL28", async () => {
    const { model: m } = editItem(base, ref(base, 7, "B", LC), { prescription: { parts: ["4x8-12"] } }, "block");
    expect(exportFormats(m)[0].ok).toBe(true);
    const back = parseXlsx(await writeWorkbook(exportProgram(m, "pl28")));
    expect(sameProgram(back.model, m)).toBe(true);
  });

  it("a one-week accessory edit makes it coach-only, with the reason", () => {
    const { model: m } = editItem(base, ref(base, 7, "B", LC), { prescription: { parts: ["4x8-12"] } }, "week");
    expect(exportFormats(m)[0].ok).toBe(false);
  });

  it("the coach format copies changes as written", () => {
    const n = coach.weeks.find((w) => w.type === "transizione").n;
    const day = items(coach, n, "A").length ? "A" : "B";
    const name = items(coach, n, day).find((i) => i.kind === "acc").name;
    const { model: m } = editItem(coach, ref(coach, n - 1, day, name), { prescription: { parts: ["5x5"] } }, "block");
    expect(items(m, n, day)[find(m, n, day, name)].prescription.parts[0]).toBe("5x5");
  });
});

describe("add, delete, move", () => {
  it("adds an accessory at the end and a main lift after the last main lift", () => {
    const acc = { ...blankItem("acc"), name: "Curl", prescription: { parts: ["3x10"] }, load: { parts: ["RIR 1"] } };
    const { model: m, count } = addItem(base, { week: 7, day: "B" }, acc, "block");
    expect(count).toBe(5);
    expect(items(m, 7, "B").at(-1).name).toBe("Curl");
    expect(items(m, 10, "B").at(-1).prescription.parts[0]).toBe("2x10"); // transizione
    const main = { ...blankItem("main"), name: "Squat pausa", prescription: { parts: ["3x3"] } };
    const m2 = addItem(base, { week: 1, day: "A" }, main, "week").model;
    const its = items(m2, 1, "A");
    expect(its.findIndex((i) => i.name === "Squat pausa")).toBe(its.filter((i) => i.kind === "main").length - 1);
  });

  it("adding to a day a week doesn't have creates that day", () => {
    const n = base.weeks.find((w) => !w.days.some((d) => d.letter === "E"))?.n;
    if (n == null) return; // every PL28 week has day E
    const { model: m } = addItem(base, { week: n, day: "E" }, { ...blankItem("acc"), name: "X", prescription: { parts: ["1x1"] } }, "week");
    expect(items(m, n, "E")).toHaveLength(1);
  });

  it("deletes in scope, and a day left empty disappears from that week", () => {
    const { model: m, count } = removeItem(base, ref(base, 7, "B", LC), "block");
    expect(count).toBe(5);
    expect(find(m, 7, "B", LC)).toBe(-1);
    let one = { weeks: [{ n: 1, type: "normale", block: null, dates: null, days: [{ letter: "A", items: [blankItem("acc")] }] }], days: ["A"], lifts: [], blocks: [], format: "coach" };
    one = removeItem(one, { week: 1, day: "A", index: 0 }, "week").model;
    expect(one.weeks[0].days).toEqual([]);
  });

  it("moves an item up in every week of the block", () => {
    const r = ref(base, 7, "B", LC);
    const { model: m } = moveItem(base, r, -1, "block");
    for (const n of [6, 7, 8]) expect(find(m, n, "B", LC)).toBe(find(base, n, "B", LC) - 1);
  });

  it("the 2nd exercise with a name matches the 2nd one in other weeks", () => {
    const m0 = addItem(base, { week: 1, day: "A" }, { ...blankItem("acc"), name: "Plank", prescription: { parts: ["3x30s"] } }, "block").model;
    const m1 = addItem(m0, { week: 1, day: "A" }, { ...blankItem("acc"), name: "Plank", prescription: { parts: ["2x45s"] } }, "block").model;
    const second = items(m1, 1, "A").map((i, k) => [i, k]).filter(([i]) => i.name === "Plank")[1][1];
    const { model: m } = editItem(m1, { week: 1, day: "A", index: second }, { note: { parts: ["laterale"] } }, "block");
    const planks = (n) => items(m, n, "A").filter((i) => i.name === "Plank").map((i) => i.note?.parts[0] ?? null);
    for (const n of [1, 2, 3]) expect(planks(n)).toEqual([null, "laterale"]);
  });
});

describe("text ↔ template", () => {
  it("loads are edited as {Squat .57} placeholders and come back the same", () => {
    const tpl = itemAt(base, { week: 1, day: "A", index: 0 }).prescription;
    expect(templateText(tpl, base.lifts)).toBe("4x5 + ist. {Squat 0.57}kg");
    expect(textTemplate("4x5 + ist. {Squat 0.57}kg", base.lifts).template).toEqual(tpl);
    expect(textTemplate("   ", base.lifts).template).toBeNull();
    expect(textTemplate("{Curl .5}kg", base.lifts).error).toMatch(/nessuna alzata "Curl"/);
  });
});

describe("undo / redo and checks", () => {
  it("undo and redo walk through the models", () => {
    const h = createHistory(base);
    expect(h.dirty()).toBe(false);
    const m1 = editItem(base, ref(base, 7, "B", LC), { name: "A" }, "week").model;
    h.apply(m1);
    const m2 = editItem(m1, { week: 7, day: "B", index: find(m1, 7, "B", "A") }, { name: "B" }, "week").model;
    h.apply(m2);
    expect(h.undo()).toBe(m1);
    expect(h.undo()).toBe(base);
    expect(h.dirty()).toBe(false);
    expect(h.redo()).toBe(m1);
    h.apply(m2);
    expect(h.canRedo()).toBe(false);
  });

  it("an exercise without a name is an error saying where it is", () => {
    const m = editItem(base, { week: 3, day: "A", index: 1 }, { name: "" }, "week").model;
    expect(editErrors(m)).toEqual([expect.objectContaining({ where: "Settimana 3 · Giorno A · esercizio 2", msg: "esercizio senza nome" })]);
  });
});

describe("saving an edit (library.js)", () => {
  it("becomes the current revision, without a file; maxes stay; history can go back", async () => {
    let n = 0;
    const lib = createLibrary(memoryStore(), { uuid: () => `id-${++n}`, now: () => `2026-10-26T10:00:0${n}Z` });
    await lib.load();
    const p = await lib.create(await lib.analyze({ name: "PL28.xlsx", bytes: new Uint8Array(fixture("PL28.xlsx")) }));
    await lib.setMax(p.id, "squat", 200);
    const edited = editItem(lib.model(p.id), ref(base, 1, "A", "Squat stress"), { instructions: "fermo 2''" }, "week").model;
    await lib.saveEdit(p.id, edited);
    const r = currentRevision(lib.get(p.id));
    expect([r.source, r.fileName, r.sha256]).toEqual(["editor", null, null]);
    expect(lib.get(p.id).revisions).toHaveLength(2);
    expect(session(lib.model(p.id), 1, "A", maxesFor(lib.model(p.id), lib.editedMaxes(p.id))).mains[0])
      .toMatchObject({ instructions: "fermo 2''", text: "4x5 + ist. 115kg" });
    await lib.restore(p.id, lib.get(p.id).revisions[0].revisionId);
    expect(lib.model(p.id)).toEqual(base);
  });
});
