// The "Sessione" tab (spec §4 P0.1–5): program name and editable maxes, week and day selectors,
// and the day's session sheet. Called by main.js. The numbers come from resolve.js; this file only draws.
// Works for both formats: it only reads model.weeks[].days[].items[].
// "Modifica" switches to edit mode (ui/edit.js): the sheet then shows the model being edited, and tapping an
// exercise opens its editor.
import {
  session, maxesFor, sessionOrder, daySubtitle, daysOf, fmt, platesPerSide, DEFAULT_PLATES, WEEK_TYPE_INFO, week as weekOf,
} from "../resolve.js";
import { currentRevision } from "../programs.js";
import { esc } from "./dom.js";
import { editState, startEdit, editBarHtml, onEditBar, openItemSheet } from "./edit.js";

// IPF plate colors: A red, B blue, C yellow, D green, E grey, then the palette repeats.
const DAY_COLORS = ["var(--p25)", "var(--p20)", "var(--p15)", "var(--p10)", "var(--dE)"];
// Plate weight → [color, height in px] for the diagram.
const PLATE_LOOK = { 25: ["var(--p25)", 44], 20: ["var(--p20)", 40], 15: ["var(--p15)", 34], 10: ["var(--p10)", 28],
  5: ["var(--p5)", 22], 2.5: ["var(--p25k)", 18], 1.25: ["var(--p125)", 14], 0.5: ["var(--p125)", 10] };

export function dayColor(model, day) {
  return DAY_COLORS[model.days.indexOf(day) % DAY_COLORS.length];
}

export function renderSession(el, ctx) {
  const { lib } = ctx;
  const p = lib.active();
  if (!p) return renderEmpty(el, ctx);

  const edit = editState(ctx, p);
  const model = edit ? edit.history.current() : currentRevision(p).model;
  let pos = lib.position(p.id);
  // Redraw in place after an edit, keeping the scroll position.
  const redraw = () => { const y = window.scrollY; renderSession(el, ctx); window.scrollTo(0, y); };
  const order = sessionOrder(model);
  const maxes = () => maxesFor(model, lib.editedMaxes(p.id));
  const hasLifts = model.lifts.length > 0;

  el.innerHTML = `
    <div class="wrap">
      <header class="top">
        <div class="brand">
          <h1>${esc(p.name)}</h1>
          <p>${model.weeks.length} settimane · ${model.days.length} giorni${hasLifts ? " · carichi calcolati dai massimali" : " · carichi fissi"}</p>
        </div>
        ${hasLifts ? `
        <div class="maxes" role="group" aria-label="Massimali">
          ${model.lifts.map((l, i) => `
            <div class="max"><label for="mx${i}">${esc(l.name)}</label>
              <input id="mx${i}" data-lift="${esc(l.id)}" type="text" inputmode="decimal" autocomplete="off"></div>`).join("")}
          <div class="total">Totale <b data-total></b></div>
          <button class="btn link" data-reset>Ripristina dal file</button>
        </div>` : ""}
      </header>
      <section aria-label="Settimana"><div class="weeks" data-weeks></div></section>
      <section aria-label="Giorno"><div class="days" data-days></div></section>
      ${edit ? editBarHtml(edit) : ""}
      <article class="sheet${edit ? " editing" : ""}" data-sheet></article>
    </div>`;

  const $ = (s) => el.querySelector(s);

  // ---- maxes: saved as you type, every load recalculates. Hidden for files without Massimali.
  const drawMaxes = () => {
    if (!hasLifts) return;
    const m = maxes();
    const edited = lib.editedMaxes(p.id);
    el.querySelectorAll("[data-lift]").forEach((inp) => {
      if (document.activeElement !== inp) inp.value = fmt(m[inp.dataset.lift]);
      inp.classList.toggle("edited", inp.dataset.lift in edited);
    });
    $("[data-total]").textContent = fmt(Object.values(m).reduce((a, b) => a + b, 0));
    $("[data-reset]").disabled = !Object.keys(edited).length;
  };
  el.querySelectorAll("[data-lift]").forEach((inp) => {
    inp.addEventListener("input", async () => {
      const v = parseFloat(inp.value.replace(",", "."));
      if (!(v > 0)) return;
      await lib.setMax(p.id, inp.dataset.lift, v);
      drawMaxes();
      drawSheet();
    });
    inp.addEventListener("blur", drawMaxes); // show the saved value again if the field was left invalid
  });
  if (hasLifts) $("[data-reset]").onclick = async () => {
    await lib.resetMaxes(p.id);
    drawMaxes();
    drawSheet();
  };

  // ---- selectors: weeks grouped by block (a flat list without blocks), days of the selected week
  const weekButton = (w) => {
    const info = WEEK_TYPE_INFO[w.type] || WEEK_TYPE_INFO.normale;
    const tip = [`Settimana ${w.n}`, info.label && info.title, w.dates].filter(Boolean).join(" · ");
    return `<button class="wk${info.label ? ` t-${w.type}` : ""}" data-w="${w.n}" aria-pressed="${w.n === pos.week}" title="${esc(tip)}" aria-label="${esc(tip)}">
      ${w.n}${info.label ? `<small>${info.label}</small>` : ""}</button>`;
  };
  const drawNav = () => {
    const groups = model.blocks?.length
      ? model.blocks.map((b) => ({ name: b.name, weeks: model.weeks.filter((w) => w.n >= b.firstWeek && w.n <= b.lastWeek) }))
      : [{ name: "Settimane", weeks: model.weeks }];
    // Weeks outside every block (possible in the coach format) go in their own group at the end.
    const grouped = new Set(groups.flatMap((g) => g.weeks.map((w) => w.n)));
    const loose = model.weeks.filter((w) => !grouped.has(w.n));
    if (loose.length) groups.push({ name: "Altre settimane", weeks: loose });
    $("[data-weeks]").innerHTML = groups.map((g) => `
      <div class="blk"><div class="label">${esc(g.name)}</div>
        <div class="row">${g.weeks.map(weekButton).join("")}</div></div>`).join("");

    const here = daysOf(model, pos.week);
    $("[data-days]").innerHTML = model.days.map((d) => `
      <button class="day" style="--dc:${dayColor(model, d)}" data-d="${d}" aria-pressed="${d === pos.day}" ${here.includes(d) ? "" : "disabled"}>
        <b>${d}</b><span>${esc(daySubtitle(model, pos.week, d) || "—")}</span></button>`).join("");
  };
  $("[data-weeks]").addEventListener("click", (e) => {
    const t = e.target.closest("[data-w]");
    if (!t) return;
    const n = +t.dataset.w;
    const here = daysOf(model, n);
    go(n, here.includes(pos.day) ? pos.day : here[0]);
  });
  $("[data-days]").addEventListener("click", (e) => { const t = e.target.closest("[data-d]"); if (t && !t.disabled) go(pos.week, t.dataset.d); });

  // ---- the session sheet
  const drawSheet = () => {
    const s = session(model, pos.week, pos.day, maxes());
    if (!s) { $("[data-sheet]").innerHTML = `<div class="empty">Nessun esercizio in questo giorno.</div>`; return; }
    const prio = new Set(p.settings?.priorityGroups || []);
    const i = order.findIndex((o) => o.week === pos.week && o.day === pos.day);
    const sheet = $("[data-sheet]");
    sheet.style.setProperty("--dc", dayColor(model, pos.day));

    const tap = (x) => (edit ? ` data-idx="${x.index}" data-kind="${x.kind}" role="button" tabindex="0"` : "");
    const lifts = s.mains.map((m) => `
      <div class="lift"${tap(m)}>
        <div><div class="nm">${esc(m.name)}${m.liftType ? ` <span class="tag lt">${esc(m.liftType)}</span>` : ""}</div>${m.instructions ? `<div class="var">${esc(m.instructions)}</div>` : ""}</div>
        <div><div class="rx">${esc(m.text ?? "")}${m.load ? ` <span class="ld">${esc(m.load)}</span>` : ""}</div>
          ${m.note ? `<div class="inote">${esc(m.note)}</div>` : ""}</div>
        <div>${m.plates && m.kg ? platesHtml(m.kg) : ""}</div>
      </div>`).join("");

    const accRows = s.accessories.map((a) => `
      <tr${tap(a)}><td class="ex">${esc(a.name)}${a.instructions ? `<small>${esc(a.instructions)}</small>` : ""}${a.note ? `<small class="inote">${esc(a.note)}</small>` : ""}</td>
      <td class="sr">${esc(a.text ?? "")}</td><td class="it">${esc(a.load ?? "")}</td>
      <td>${a.group ? `<span class="tag${prio.has(a.group) ? " pri" : ""}">${esc(a.group)}</span>` : ""}</td></tr>`).join("");

    const type = s.typeInfo.label ? `<span class="pill t-${s.type}">${esc(s.typeInfo.title)}</span>` : "";
    sheet.innerHTML = `
      <div class="sheet-head">
        <div style="display:grid;gap:6px">
          <h2>Settimana ${s.week} · <i>Giorno ${s.day}</i></h2>
          <div class="meta">
            ${s.blockName ? `<span class="pill">${esc(s.blockName)}</span>` : ""}
            ${type}
            ${s.dates ? `<span class="pill">${esc(s.dates)}</span>` : ""}
            <span class="pill">${s.mains.length} fondamentali · ${s.accessories.length} accessori</span>
          </div>
        </div>
        <div class="nav">
          <button data-step="-1" ${i <= 0 ? "disabled" : ""}>← Prec.</button>
          <button data-step="1" ${i === order.length - 1 ? "disabled" : ""}>Succ. →</button>
          ${edit ? "" : `<button data-edit-start>Modifica</button>`}
        </div>
      </div>
      ${s.typeInfo.meaning ? `<div class="banner t-${s.type}">${esc(s.typeInfo.meaning)}</div>` : ""}
      ${s.banner ? `<div class="banner">${esc(s.banner)}</div>` : ""}
      ${s.mains.length
        ? `<div class="sec"><h3>Fondamentali</h3></div><div>${lifts}</div>`
        : `<div class="empty">Nessun fondamentale: sessione di soli accessori.</div>`}
      ${edit ? `<div class="addrow"><button class="btn" data-add="main">+ Fondamentale</button></div>` : ""}
      ${s.accessories.length ? `
        <div class="sec"><h3>Accessori</h3></div>
        <div class="tbl"><table><thead><tr><th>Esercizio</th><th>Serie x rep</th><th>Intensità</th><th>Gruppo</th></tr></thead>
        <tbody>${accRows}</tbody></table></div>` : ""}
      ${edit ? `<div class="addrow"><button class="btn" data-add="acc">+ Accessorio</button></div>` : ""}`;
  };
  $("[data-sheet]").addEventListener("click", (e) => {
    const b = e.target.closest("[data-step]");
    if (b) return step(+b.dataset.step);
    if (e.target.closest("[data-edit-start]")) { startEdit(ctx, p); return redraw(); }
    if (!edit) return;
    const add = e.target.closest("[data-add]");
    if (add) return openItemSheet(ctx, p, pos, null, add.dataset.add, redraw);
    const row = e.target.closest("[data-idx]");
    if (row) openItemSheet(ctx, p, pos, +row.dataset.idx, row.dataset.kind, redraw);
  });
  $("[data-sheet]").addEventListener("keydown", (e) => {
    const row = edit && (e.key === "Enter" || e.key === " ") && e.target.closest("[data-idx]");
    if (row) { e.preventDefault(); openItemSheet(ctx, p, pos, +row.dataset.idx, row.dataset.kind, redraw); }
  });
  el.querySelector(".editbar")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-eb]");
    if (b) onEditBar(b.dataset.eb, ctx, p, redraw);
  });

  // ---- moving around
  function go(n, day) {
    pos = { week: n, day };
    lib.setPosition(p.id, pos);
    drawNav();
    drawSheet();
  }
  function step(dir) {
    const i = order.findIndex((o) => o.week === pos.week && o.day === pos.day) + dir;
    if (i >= 0 && i < order.length) go(order[i].week, order[i].day);
  }
  // Swipe left/right on the sheet = next/previous. Only clearly horizontal swipes, so scrolling still works.
  let start = null;
  const sheetEl = $("[data-sheet]");
  sheetEl.addEventListener("touchstart", (e) => { const t = e.touches[0]; start = { x: t.clientX, y: t.clientY }; }, { passive: true });
  sheetEl.addEventListener("touchend", (e) => {
    if (!start) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    start = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) step(dx < 0 ? 1 : -1);
  });
  ctx.onKey = (e) => {
    if (["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName) || document.querySelector(".overlay")) return;
    // Edit mode, desktop: Cmd/Ctrl+Z undo, Shift+Cmd/Ctrl+Z or Ctrl+Y redo. Text fields keep their own undo (above).
    if (edit && (e.metaKey || e.ctrlKey) && ["z", "y"].includes(e.key.toLowerCase())) {
      e.preventDefault();
      const redo = e.key.toLowerCase() === "y" || e.shiftKey;
      if (redo ? edit.history.canRedo() : edit.history.canUndo()) onEditBar(redo ? "redo" : "undo", ctx, p, redraw);
      return;
    }
    if (e.key === "ArrowRight") step(1);
    if (e.key === "ArrowLeft") step(-1);
  };

  if (!weekOf(model, pos.week)) pos = order[0];
  // An edit can remove the last exercise of the shown day: move to a day that still exists that week.
  else if (!daysOf(model, pos.week).includes(pos.day) && daysOf(model, pos.week).length) pos = { ...pos, day: daysOf(model, pos.week)[0] };
  drawMaxes();
  drawNav();
  drawSheet();
}

function platesHtml(kg) {
  const r = platesPerSide(kg, DEFAULT_PLATES);
  if (!r) return "";
  const plates = r.plates.map((w) => {
    const [c, h] = PLATE_LOOK[w] || ["var(--p125)", 12];
    return `<div class="plate" style="height:${h}px;background:${c}" title="${fmt(w)} kg"></div>`;
  }).join("");
  const cap = r.plates.map(fmt).join("+") || "vuoto";
  return `<div class="plates" aria-label="Dischi per lato a ${fmt(kg)} kg"><div class="bar"></div>${plates}
    <span class="pl-cap">${fmt(kg)}: ${cap}${r.rest ? ` (manca ${fmt(r.rest)})` : ""}</span></div>`;
}

function renderEmpty(el, ctx) {
  el.innerHTML = `
    <div class="wrap">
      <div class="card empty-state">
        <h2>Nessun programma</h2>
        <p class="muted">Importa un file .xlsx nel formato PL (come example.xlsx) o nel formato coach. I carichi vengono calcolati dai massimali del file, che puoi modificare nell’app.</p>
        <button class="btn primary" data-import>Importa programma</button>
      </div>
    </div>`;
  el.querySelector("[data-import]").onclick = () => ctx.importProgram();
}
