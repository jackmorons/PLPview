// Edit mode of the Sessione tab (v3 step 1): the bar with undo / redo / Annulla / Salva, and the sheet that edits,
// adds, moves or deletes one exercise, applied to this week, the whole block or every week.
// Called by ui/session.js. The changes themselves are made by editor.js; saving goes through library.js.
import { currentRevision } from "../programs.js";
import { render, maxesFor } from "../resolve.js";
import {
  createHistory, editItem, addItem, removeItem, moveItem, blankItem, itemAt, templateText, textTemplate, scopeWeeks, editErrors,
} from "../editor.js";
import { dialog, notice, esc } from "./dom.js";

const LIFT_TYPES = ["stressante", "rigenerante", "tecnica", "stimolo", "volume"];
const SCOPE_LABEL = { week: (n) => `Solo settimana ${n}`, block: (n, ws) => `Tutto il blocco (sett. ${ws[0]}–${ws.at(-1)})`, all: () => "Tutte le settimane" };

/** The edit state for program p, or null. An edit started on an older revision is dropped (the program changed). */
export function editState(ctx, p) {
  const e = ctx.edit;
  if (!e || e.programId !== p.id) return null;
  if (e.baseRevisionId !== currentRevision(p).revisionId) { ctx.edit = null; return null; }
  return e;
}

export function startEdit(ctx, p) {
  ctx.edit = { programId: p.id, baseRevisionId: currentRevision(p).revisionId, history: createHistory(currentRevision(p).model), last: "" };
}

/** The bar shown above the session while editing. `redraw()` re-renders the tab. */
export function editBarHtml(e) {
  const errors = editErrors(e.history.current());
  return `
    <div class="editbar" role="toolbar" aria-label="Modifica programma">
      <div class="eb-info"><b>Modifica</b>${e.last ? ` · ${esc(e.last)}` : ""}
        ${errors.length ? `<button class="btn link err" data-eb="errors">${errors.length} ${errors.length === 1 ? "errore" : "errori"}</button>` : ""}</div>
      <div class="eb-btns">
        <button class="btn" data-eb="undo" ${e.history.canUndo() ? "" : "disabled"} aria-label="Annulla l'ultima modifica" title="Annulla (Cmd/Ctrl+Z)">↶</button>
        <button class="btn" data-eb="redo" ${e.history.canRedo() ? "" : "disabled"} aria-label="Ripeti" title="Ripeti (Maiusc+Cmd/Ctrl+Z)">↷</button>
        <button class="btn" data-eb="cancel">Esci</button>
        <button class="btn primary" data-eb="save" ${e.history.dirty() && !errors.length ? "" : "disabled"}>Salva</button>
      </div>
    </div>`;
}

export async function onEditBar(action, ctx, p, redraw) {
  const e = ctx.edit;
  if (action === "undo") { e.history.undo(); e.last = ""; }
  if (action === "redo") { e.history.redo(); e.last = ""; }
  if (action === "errors") {
    await notice("Da correggere prima di salvare", `<pre class="errlist">${esc(editErrors(e.history.current()).map((x) => `${x.where}: ${x.msg}`).join("\n"))}</pre>`);
  }
  if (action === "save") {
    await ctx.lib.saveEdit(p.id, e.history.current());
    ctx.edit = null;
  }
  if (action === "cancel") {
    if (e.history.dirty()) {
      const sure = await dialog({
        title: "Uscire senza salvare?",
        body: "<p>Le modifiche non salvate vanno perse.</p>",
        actions: [{ label: "Esci senza salvare", value: true, kind: "danger" }, { label: "Continua a modificare", value: false }],
      });
      if (!sure) return;
    }
    ctx.edit = null;
  }
  redraw();
}

/**
 * The exercise sheet. `index` null = a new exercise of `kind`. Applies the change to the edit history and calls
 * redraw(). `pos` is {week, day}.
 */
export async function openItemSheet(ctx, p, pos, index, kind, redraw) {
  const e = ctx.edit;
  const m = e.history.current();
  const isNew = index == null;
  const it = isNew ? blankItem(kind) : itemAt(m, { ...pos, index });
  const lifts = m.lifts;
  const maxes = maxesFor(m, ctx.lib.editedMaxes(p.id));
  const blockWeeks = scopeWeeks(m, pos.week, "block");
  const scopes = ["week", ...(blockWeeks.length > 1 ? ["block"] : []), "all"];
  const groups = [...new Set(m.weeks.flatMap((w) => w.days.flatMap((d) => d.items.map((i) => i.group))))].filter((g) => g && g !== "Fondamentale");
  const types = [...new Set([...LIFT_TYPES, ...m.weeks.flatMap((w) => w.days.flatMap((d) => d.items.map((i) => i.liftType)))])].filter(Boolean);
  const text = {
    prescription: templateText(it.prescription, lifts), load: templateText(it.load, lifts), note: templateText(it.note, lifts),
  };

  const field = (id, label, value, extra = "") => `
    <label class="fld"><span>${label}</span><input type="text" data-f="${id}" value="${esc(value ?? "")}" autocomplete="off" ${extra}></label>`;
  const body = `
    <div class="form">
      <label class="fld"><span>Tipo</span><select data-f="kind">
        <option value="main" ${it.kind === "main" ? "selected" : ""}>Fondamentale</option>
        <option value="acc" ${it.kind === "acc" ? "selected" : ""}>Accessorio</option></select></label>
      ${field("name", "Esercizio", it.name)}
      ${field("instructions", "Istruzioni / variante", it.instructions)}
      ${field("prescription", "Serie x rep", text.prescription)}<div class="pv" data-pv="prescription"></div>
      ${field("load", "kg / RPE", text.load)}<div class="pv" data-pv="load"></div>
      ${field("group", "Gruppo", it.group, 'list="dl-groups"')}
      ${field("liftType", "Tipo alzata", it.liftType, 'list="dl-types"')}
      ${field("note", "Nota", text.note)}<div class="pv" data-pv="note"></div>
      <datalist id="dl-groups">${groups.map((g) => `<option value="${esc(g)}">`).join("")}</datalist>
      <datalist id="dl-types">${types.map((t) => `<option value="${esc(t)}">`).join("")}</datalist>
      ${lifts.length ? `
      <div class="insload"><span>Inserisci carico</span>
        <select data-ins="lift">${lifts.map((l) => `<option value="${esc(l.name)}">${esc(l.name)}</option>`).join("")}</select>
        <input type="text" inputmode="decimal" data-ins="pct" placeholder="%" aria-label="Percentuale">
        <button type="button" class="btn" data-ins="go">Inserisci</button></div>
      <p class="muted hint">Il carico va nel campo selezionato (Serie x rep, kg / RPE o Nota) come {Squat 0.57}: si ricalcola dai massimali.</p>` : ""}
      <fieldset class="scope"><legend>Applica a</legend>
        ${scopes.map((s, i) => `<label class="check"><input type="radio" name="scope" value="${s}" ${i === 0 ? "checked" : ""}> ${esc(SCOPE_LABEL[s](pos.week, blockWeeks))}</label>`).join("")}
      </fieldset>
    </div>`;

  const actions = isNew
    ? [{ label: "Aggiungi", value: "apply", kind: "primary" }, { label: "Annulla", value: null }]
    : [{ label: "Applica", value: "apply", kind: "primary" }, { label: "Sposta su", value: "up" }, { label: "Sposta giù", value: "down" },
      { label: "Elimina", value: "delete", kind: "danger" }, { label: "Annulla", value: null }];

  const r = await dialog({
    title: isNew ? (kind === "main" ? "Nuovo fondamentale" : "Nuovo accessorio") : `Settimana ${pos.week} · Giorno ${pos.day}`,
    body,
    actions,
    onOpen(box) {
      let target = box.querySelector('[data-f="prescription"]');
      const apply = box.querySelector('.actions [data-i="0"]');
      const check = () => {
        let ok = !!box.querySelector('[data-f="name"]').value.trim();
        for (const f of ["prescription", "load", "note"]) {
          const out = box.querySelector(`[data-pv="${f}"]`);
          const t = textTemplate(box.querySelector(`[data-f="${f}"]`).value, lifts);
          out.classList.toggle("bad", !!t.error);
          out.textContent = t.error ? t.error : t.template && t.template.parts.some((x) => typeof x !== "string") ? `→ ${render(t.template, maxes)}` : "";
          if (t.error) ok = false;
        }
        apply.disabled = !ok;
      };
      box.addEventListener("input", check);
      box.addEventListener("focusin", (ev) => { if (["prescription", "load", "note"].includes(ev.target.dataset?.f)) target = ev.target; });
      box.querySelector('[data-ins="go"]')?.addEventListener("click", () => {
        const pct = parseFloat(box.querySelector('[data-ins="pct"]').value.replace(",", "."));
        if (!(pct > 0)) return;
        const token = `{${box.querySelector('[data-ins="lift"]').value} ${+(pct / 100).toFixed(4)}}`;
        const at = target.selectionStart ?? target.value.length;
        target.value = target.value.slice(0, at) + token + target.value.slice(target.selectionEnd ?? at);
        target.focus();
        check();
      });
      check();
    },
    collect(box) {
      const val = (f) => box.querySelector(`[data-f="${f}"]`).value;
      const changes = {};
      const nextKind = val("kind");
      if (nextKind !== it.kind) changes.kind = nextKind;
      for (const f of ["name", "instructions", "group", "liftType"]) {
        const v = val(f).trim() || null;
        if (v !== (it[f] ?? null)) changes[f] = v;
      }
      if (nextKind === "main" && !val("group").trim()) changes.group = "Fondamentale";
      // Only re-read the fields that changed, so a load written with a step other than 2.5 kg isn't touched.
      for (const f of ["prescription", "load", "note"]) if (val(f).trim() !== text[f].trim()) changes[f] = textTemplate(val(f), lifts).template;
      return { changes, scope: box.querySelector('input[name="scope"]:checked').value };
    },
  });
  if (!r?.value) return;

  const { changes, scope } = r.data;
  let res;
  if (isNew) res = addItem(m, pos, { ...it, ...changes, name: changes.name ?? it.name }, scope);
  else if (r.value === "apply") { if (!Object.keys(changes).length) return; res = editItem(m, { ...pos, index }, changes, scope); }
  else if (r.value === "delete") res = removeItem(m, { ...pos, index }, scope);
  else res = moveItem(m, { ...pos, index }, r.value === "up" ? -1 : 1, scope);

  if (!res.count) return; // nothing matched (e.g. already the first item)
  e.history.apply(res.model);
  e.last = `${{ apply: isNew ? "aggiunto" : "modificato", delete: "eliminato", up: "spostato", down: "spostato" }[r.value]} in ${res.count} ${res.count === 1 ? "settimana" : "settimane"}`;
  redraw();
}
