# Manual checklist (run on an iPhone AND an Android phone)

Automated tests (`npm test`) cover the parser and the loads. This list covers what only a real phone can show.
Tick each box on both platforms. Items marked *(m3)*, *(m4)* need that milestone.

| # | Check | iPhone | Android |
|---|---|---|---|
| 0 | Milestone 1: the app opens on the phone | ☐ | ☐ |
| 1 | *(m4)* Import `PL28.xlsx` from Files / Drive: week 1 day A shows `4x5 + ist. 110kg` | ☐ | ☐ |
| 2 | *(m3)* Set squat to 200: week 1 Squat stress shows `4x5 + ist. 115kg` | ☐ | ☐ |
| 3 | *(m3)* Week 5 day A: Affondi `2×8-10`, banner about RIR +1 | ☐ | ☐ |
| 4 | *(m3)* Day E: no main lifts, 11 accessories, the "Fai E solo se…" reminder | ☐ | ☐ |
| 5 | *(m4)* Import `PL27.xlsx`: error screen with sheet-level errors, copyable | ☐ | ☐ |
| 6 | *(m4)* Edit maxes, force-quit, relaunch: maxes and last week/day restored | ☐ | ☐ |
| 7 | *(m4)* Two programs: switch between them, each keeps its maxes and position | ☐ | ☐ |
| 8 | *(m4)* "Aggiorna da xlsx" with an edited PL28 (one cell changed, one week removed): the summary says exactly that, maxes kept, position clamped | ☐ | ☐ |
| 9 | *(m4)* Same file again → "già importato" | ☐ | ☐ |
| 10 | *(m4)* Restore an old revision → it's current, history grows by one | ☐ | ☐ |
| 11 | *(m4)* Airplane mode: launch, import, switch weeks; fonts look right | ☐ | ☐ |
| 12 | *(m3)* Swipe left/right changes day; light and dark theme follow the system | ☐ | ☐ |
| 13 | *(v2)* "Scarica template…" both formats: the share sheet opens; the file opens in Excel/Numbers with yellow cells and the week-type dropdown | ☐ | ☐ |
| 14 | *(v2)* Export PL28 as xlsx, change one prescription and one max in Numbers, save as .xlsx, "Aggiorna da xlsx": the summary shows the change | ☐ | ☐ |
| 15 | *(v2)* Same in Excel for iPhone/Android: formulas still recalculate when a max changes in the sheet | ☐ | ☐ |
| 16 | *(v2)* "Verifica file…" on PL27.xlsx lists the errors; on PL28.xlsx says it's valid; nothing is imported | ☐ | ☐ |
| 17 | *(v3)* Sessione → Modifica → tap an accessory → 4 sets for the whole block → Salva: the transizione week shows 3 sets and RIR +1; Revisioni shows "modificato nell'app" | ☐ | ☐ |
| 18 | *(v3)* The exercise sheet on the phone: keyboard doesn't hide the field being typed in; "Inserisci carico" puts the load where the cursor is | ☐ | ☐ |
