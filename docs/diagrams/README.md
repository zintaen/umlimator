# Diagram types: start here

Umlimator draws architecture maps today. This folder holds the plan to make it generate and edit 28 diagram types
(the 14 of UML 2.5.1, SysML v1.7's four, ER, flowchart, data flow, C4, BPMN, mindmap, and AWS, GCP and Azure
architecture) by release 1.0.0, and the record of where that work stands.

**If you are picking the work up, read in this order:** this page; [`plan.md`](plan.md) §4 or §5 for the stage in
progress; [`model.md`](model.md); [`risks.md`](risks.md) §1. The reasons behind all of it are in
[`proposal.md`](proposal.md).

## Where the work stands

Update this table in every pull request that belongs to the plan.

| Stage | Release | Scope | Status | Pull requests |
|---|---|---|---|---|
| Planning | | Proposal, model, plan, risks, 28 target examples, UI draft | Merged 12 Nov 2026 (60a159c) | #151 |
| Before the plan | 0.16.0 | Fixes already on `main` (#146 to #148, #150) | Released 11 Nov 2026 (cf516c8, npm latest); map-repo pinned to it | #146, #147, #148, #150, #152, #153 |
| Before the split | 0.16.1 | `validate()` warns of a line from a card to itself (`risks.md` F1) | Released 11 Nov 2026 (8f0240f, GitHub and npm latest); map-repo pinned to it | #155, #156 |
| 1a Foundation | 0.17.0 | Work packages 1.1 to 1.8 | Released 11 Nov 2026 (555bfdc, GitHub and npm latest); map-repo pinned to it | #154, #157, #158, #160, #161, #162, #163, #164, #165, #166, #167 |
| 1b Class | 0.18.0 | Work packages 1.9 to 1.12 | Released 12 Nov 2026 (1ffaaea, GitHub and npm latest); map-repo pinned to it | #168, #169, #171, #172, #173, #175, #176, #178 |
| 2 | 0.19.0 | Object, package | Design note approved ([`notes/stage-2.md`](notes/stage-2.md)). 2.1 (6981b9a), 2.2 (5d8ddbe), 2.3 (9cce0e4), 2.4 (313c2b1), 2.5 (faf418f) and 2.6 (adc49b0) merged, with the Owner field's pin fix (1dc86f5). Released 12 Nov 2026 (af4a141, GitHub and npm latest); map-repo's pin does not move for it | #174, #183, #184, #185, #188, #190, #195, #196, #197 |
| 3 | 0.20.0 | Sequence, communication | Design note approved ([`notes/stage-3.md`](notes/stage-3.md)). 3.0 (b17b678), 3.1 (7117a2e), 3.2 (9ddd4a7), 3.3 (b062d55, its gestures 3ab554d), 3.4 (a253447), 3.5 (d2ed722), 3.6 (417b4f1) and 3.7 (f98e317) merged, with the notes' changes elsewhere (b8e2315) and the router's speed flags (110a494). 3.8 (5e569b4) merged. Released 12 Nov 2026 (5fa66e9, GitHub and npm latest); map-repo pinned to it | #174, #177, #179, #180, #181, #182, #186, #187, #189, #191, #193, #194, #198, #199, #200 |
| 4 | 0.21.0 | Use case, activity, state machine, interaction overview | Design note approved ([`notes/stage-4.md`](notes/stage-4.md)), every recommendation of §20 taken. 4.0 (857c5a0), 4.1 (6254765), 4.2 (436b9d9), 4.3 (01fc120), 4.4 (50b3294), 4.5 (798025c), 4.6 (c3d73cb), 4.7 (042721e), 4.8 (d1e7840) and 4.9 (79dcefa) merged, with maps' one card-shape style (c7fd8c4). 4.10 (c62d356), the Bookshop atlas (5a2a917) and the timed-test sweep (dac35fd) merged. Released 13 Nov 2026 (5f20041, GitHub and npm latest); map-repo pinned to it | #201, #202, #204, #205, #206, #207, #208, #209, #210, #211, #212, #213, #217, #222, #226, #228, (this PR) |
| 5 | 0.22.0 | Component, deployment, composite structure | Design note approved ([`notes/stage-5.md`](notes/stage-5.md)), every recommendation of §18 taken. 5.0 to 5.8, the follow-ups, the ELK trial (own engine only, L9 closed) and C10 merged. Released 13 Nov 2026 (b828e9d, GitHub and npm latest) | #215, #216, #218, #219, #220, #223, #224, #225, #227, #232, #233, #236, #246 |
| 6 | 0.23.0 | Profile, timing | Design note approved ([`notes/stage-6.md`](notes/stage-6.md)), every recommendation of §16 taken. Released 14 Nov 2026 (05b913d, GitHub and npm latest): **the 14 UML types are complete** | #230, #231, #237 to #241, #244, #245, #251 |
| Milestone 2 | 0.24.0 | ER, flowchart, data flow, information flow, C4 | Design note approved ([`notes/milestone-2.md`](notes/milestone-2.md)). Released 14 Nov 2026 (3e74d96, GitHub and npm latest) | #234, #247, #253 to #264, #268, #273 |
| Milestone 3 | 0.25.0 | SysML v1.7's four diagrams | Design note approved ([`notes/milestone-3.md`](notes/milestone-3.md)). Released 14 Nov 2026 (GitHub and npm latest) | #242, #265, #269, #274 to #276, #279, #283, #285, #288 |
| Milestone 4 | 0.26.0, 0.27.0 | AWS, GCP, Azure, mindmap; BPMN | Design notes approved (4a: [`notes/milestone-4a.md`](notes/milestone-4a.md); 4b: [`notes/milestone-4b.md`](notes/milestone-4b.md)). 4a.0 to 4a.8 merged, AWS on (AWS accepted the maintainer's request by email, 14 Nov 2026), the three packs pinned (#289): 0.26.0 released (#290). 4b.0 to 4b.5 merged: 0.27.0 released (#291). **All 28 types are on `main`**. Audit round 1's fixes: 0.28.0 released (#297). Audit round 2's fixes: 0.29.0 released (#304). Audit round 3's fixes: 0.30.0 released (#310). Audit round 4's fixes: 0.31.0 released (#316). Audit round 5's fixes: 0.32.0 released (#322). Audit round 6's fixes: 0.33.0 released (#328). Audit round 7's fixes: 0.34.0 released (#334). Audit round 8's fixes: 0.35.0 released (#340). Audit round 9's fixes: 0.36.0 released (#346). Audit round 10's fixes: 0.37.0 released (#352). Audit round 11's fixes: 0.38.0 released (#358). Audit round 12's fixes: 0.39.0 released (#364). Audit rounds 13 and 14's fixes and the documentation site: 0.40.0 released (#379). Audit round 15's fixes: 0.41.0 released (#385). Audit round 16's fixes: 0.42.0 released (#391). Audit rounds 17 to 45's fixes: 0.43.0 released (#517). Audit rounds 46 to 50's fixes: 0.44.0 released (#546). Audit rounds 51 to 63's fixes: 0.45.0 released (#549). Audit rounds 64 to 75's fixes: 0.46.0 released (#586, #587). Audit rounds 76 to 79's fixes: 0.46.1 released (#590). Audit rounds 80 to 90's fixes (#592, #593): 0.47.0 released (this PR) | #243, #235, #248, #265 to #267, #270 to #272, #277, #278, #280 to #282, #284, #286, #287, #289, #290, #291, #297, #304, #310, #316, #322, #328, #334, #340, #346, #352, #358, #364, #379, #385, #391, #517, #546, #549, #586, #587, #589, #590, #592, #593 |
| After the 28 types | 0.28.0 and later | What the maintainer asks for next | Not started | |
| Stabilization | 1.0.0 | Frozen API and schema, conformance notes; when the maintainer says it is ready | Not started | |

## What is decided

All on 11 Nov 2026, by the maintainer. The options that were weighed are in `proposal.md` §9.

| # | Decision |
|---|---|
| D1 | Diagrams lay themselves out; a user pins what matters. No manual canvas |
| D2 | 28 types. Wireframes were removed from the list |
| D3 | Support is claimed by level (render, edit, interchange), with a conformance note per type |
| D4 | The first milestone is the 14 UML types, at the editable level, in six stages |
| D5 | SysML v1.7 notation for its four diagrams; nothing of SysML v2 |
| D6 | The model keeps `nodes`, `edges` and `views`, and types them |
| D7 | The library ships `apply()` and a reference store; a host may still use its own |
| D8 | The core has no dependencies; optional adapters may have peers |
| D9 | New readers are written in JavaScript, in the package |
| D10 | Cloud icons are fetched and pinned, never bundled |
| D11 | The single module file is split into sources; built files are committed |
| D12 | Mermaid is the first text notation |
| | Agents build this: the plan has no time estimates |
| | 1.0.0 comes after all 28 types, when the maintainer says it is ready; after 0.27.0 the work goes on in 0.28.0 and later (13 Nov 2026) |
| | Examples: one small example per type is the reference (gallery, fixtures, conformance); one linked Bookshop atlas is built from them (13 Nov 2026) |
| | Maps draw in one card-shape style, the union of the c4 and uml notations; the `shapes` toggle and API are removed (13 Nov 2026, in 0.21.0) |
| | The GitHub Pages site, and only it, shows the real Google Cloud, Azure and AWS icons: its build fetches the pinned packs with their terms accepted. Everything else stays icon-free (16 Nov 2026; `notes/milestone-4a.md` §16, decision 6 revised) |

## What is in this folder

| File | What it is |
|---|---|
| [`proposal.md`](proposal.md) | The analysis: what the repository does today, the 28-type matrix, the architecture, build against reuse, the decisions |
| [`plan.md`](plan.md) | The plan to 1.0.0: definition of done, releases, stage 1's work packages, later stages, documents to update |
| [`model.md`](model.md) | The typed model: its rules and each diagram type's vocabulary |
| [`risks.md`](risks.md) | Findings that changed the plan, risks, edge cases, and what to do about each |
| [`ui-draft.html`](ui-draft.html) | A drawing of the editor: views, palette, canvas, properties, problems |
| [`examples/`](examples/) | One target model per diagram type, `01-class.json` to `28-azure.json`, and `check.mjs`, which checks them against `model.md`; a type's file moves to [`../../examples/`](../../examples/) when it draws (`check.mjs` lists where: `01-class.json` is `examples/sales-classes.json`) |
| [`conformance/`](conformance/) | The conformance note of each of the 28 types: which parts of its notation are drawn, which are left out, and why. `tools/gallery.mjs` puts each, as written, at the end of its type's page on the site (`docs/types/<type>.md`) |
| [`notes/`](notes/) | Design notes, one per stage, written when the stage starts: [`stage-1.md`](notes/stage-1.md), [`stage-2.md`](notes/stage-2.md), [`stage-3.md`](notes/stage-3.md); the sequence spike's findings, [`spike-sequence.md`](notes/spike-sequence.md); the design for layout by business flow (a main flow on one row, dependency lines that do not pull, semantic zones, stable layout across edits, a quality score and its tuning constants), [`layout-flow.md`](notes/layout-flow.md) |

## Picking up a work package

1. Find the stage in progress in the table above, and its work packages in `plan.md`.
2. Take the first package whose needs are merged and that no open pull request owns. Its row says which files it
   owns and when it is done.
3. Branch from `main`. Keep to the package's files.
4. Before asking for a merge, go through the definition of done (`plan.md` §2) and update the table above.
5. The maintainer approves each merge and each release by pull request number.

## Checks

```bash
node --test                                   # layout and the model, in Node
python3 tests/embed.py                        # the canvas, in headless Chrome
python3 bench/bench.py --check-determinism --expect bench/expected.json   # existing pictures are unchanged
node docs/diagrams/examples/check.mjs         # the target examples match model.md
```

## Five things that are easy to get wrong

1. **A view without `diagram` is a map and must draw exactly as it does now.** Host applications embed maps today;
   the geometry hashes are the proof (`risks.md` §2).
2. **The module is split before anything else, and alone.** Until then every change lands in one file of over 5,000 lines
   (`risks.md` X1).
3. **The command line renders through an upstream script that this repository may not modify.** Typed models must
   pass through it (`risks.md` F3, F4).
4. **Today's router drops a line from a card to itself and merges two lines between the same cards.** UML needs
   both drawn (`risks.md` F1, F2).
5. **The examples in this folder are targets, not tests.** Nothing draws them yet. A stage moves its examples to
   `examples/` when they draw.

## Open questions for the maintainer

| Question | Assumed until answered |
|---|---|
| Are copy, paste and duplicate wanted before 1.0.0 (`risks.md` E7)? | No |
| May a tool download the AWS and Google icon packs for its users? | Answered for all three vendors. Google and Azure: by their terms (13 Nov 2026). AWS: AWS accepted the maintainer's request by email (14 Nov 2026): downloaded only at the user's request from the pinned official address checked by SHA-256, AWS's terms shown and a yes first, never bundled, cached on the user's machine, icons unmodified with the service name beside each, a not-affiliated line and AWS's trademark line (`notes/milestone-4a.md` §2.3, 4a.8) |

## Log

- **11 Nov 2026.** Planning written against `main` at 449ca99, then re-checked at 14e5844 after #146 to #148
  merged: no fact the plan rests on changed. All twelve decisions taken. Wireframes removed. A review of edge cases
  added findings F1 to F11 to `risks.md` and four work items to stage 1. 1.0.0 set after all 28 types. The 28
  examples were reviewed against `model.md`, which gained what they showed was missing.
- **12 Nov 2026.** `main` moved to 189eee9 (#150, a routing fix towards 0.16.0). The facts the plan rests on were
  checked again there and hold; line numbers in `proposal.md` remain those of 449ca99.
- **11 Nov 2026 (later).** The plan merged (#151, 60a159c). 0.16.0 released (#152, cf516c8): GitHub Release and npm
  latest. map-repo's pin moved to v0.16.0, plugin 0.1.7 (#153). Main's run for #151 failed once on a page timeout in
  `tests/motion.html` and passed on a re-run: a flake. Next: the stage 1 design note (`plan.md` §4.1).
- **11 Nov 2026 (later still).** The stage 1 design note proposed (`notes/stage-1.md`), against 7c7f34d. It picks a
  concatenating build script with no dependency, maps today's file onto 21 sources, and settles rows, compartments and
  direction. Found while mapping the file: `autoLayout` and `hubLayout` are called from nowhere (1.4 deletes them), and
  `mapContext` sets two bindings the core reads (1.3 moves them).
- **11 Nov 2026 (approved).** The maintainer approved the stage 1 note as written (#154, merged as 5c4979d), and chose to
  warn of a line from a card to itself in a 0.16.1 before the split. 1.1 was rehearsed on a scratch branch: the built file
  holds the same 129 top-level statements and 886 comments as the old one, `node --test` passes and the geometry hashes
  match.
- **11 Nov 2026 (0.16.1).** 0.16.1 released (#155, 8f0240f): GitHub Release and npm latest. map-repo's pin moved to
  v0.16.1, plugin 0.1.8. Next: 1.1, the module split, alone.
- **11 Nov 2026 (1.1).** The split opened as #157: 21 sources under `src/`, `tools/build.mjs`, and two CI checks (a
  fresh `lib/`, true imports). The built file holds 0.16.1's 129 top-level statements and 886 comments, reordered;
  every suite passes, the geometry hashes match, and the 26 stills of the examples are byte-identical.
- **11 Nov 2026 (1.1 merged, 1.2).** The split merged (#157, 657e7e9). Its CI hit the `tests/motion.html` timeout on
  three of six runs, each passing on a re-run. 1.2 adds `src/core/model.js`: `migrate()` (public), the version check that
  `validate()` now reports (F6), and the typed core's checks (ids, types, ownership, edge ends, typed views), which the
  28 target examples pass and `examples/check.mjs` now reuses. `validate()` runs the typed checks from 1.3, with the
  registry, as the note says. Unknown types are warned of from 1.3 too: until a type is registered, none is known.
- **11 Nov 2026 (1.2 merged, 1.3).** 1.2 merged (#158, aeb8390) after a review whose findings were fixed in it. The
  motion test's timeouts were reproduced under load and fixed by a larger virtual-time budget for the motion pass
  (#159, merged). 1.3 adds `src/core/registry.js` (internal), registers the map as the default type, draws a typed view of a
  diagram not drawn yet as plain cards with a warning, joins the typed checks into `validate()` (the 28 examples: no
  error, one warning per view), makes drawing refuse a newer `schemaVersion`, and moves `measureText` and the held
  warnings into the core (`src/core/text.js`, `src/core/warn.js`), so the core no longer imports the map. The maintainer chose
  whole built files for families (`notes/stage-1.md` §2.5): the registry stays internal until the spike.
- **11 Nov 2026 (1.3 merged, 1.6).** 1.3 merged (#160, 2567a99) after a review whose two medium and three low findings
  were fixed in it. 1.6 adds `apply()` and `references()` (`src/core/apply.js`): `set`, `add`, `hide`, `delete` with
  its cascade (M4), `reparent`, all or nothing; undo is `history()`'s snapshot (P3). Deleting any element of any example
  or target example leaves a model that validates. The `edit` event that carries these commands is 1.7's, with the
  gestures that emit it.
- **11 Nov 2026 (1.8).** 1.8 makes the CLI read typed models: `upstream_view()` lists members as cards (F3), the page
  bakes no layout into a typed view (F4), and the build writes `lib/umlimator-all.js`, which the CLI inlines (F5).
  `render`, `check`, `stills` and `pdf` succeed on the class and component examples (`tests/cli.py`).
  For 1.9: `umlimator/element` imports `umlimator.js`; once a family ships, the element needs a build that uses
  `umlimator-all.js`, or a host that loads both gets two copies (from the review of #162).
- **11 Nov 2026 (1.4).** 1.4 adds `src/layout/typed.js` (`layoutTyped`, internal) and options on the layered layout that
  no map sets, so the geometry hashes are unchanged: rows as tall as their tallest node, self-loops (F1), room for the
  labels of lines between one pair (F2; the merge F2 found is the map's `prepEdges`, which typed views do not take),
  `direction: "down"` as a transform, and a geometry key with a memo (F7). `autoLayout` and `hubLayout` deleted. Left
  for later: end labels (L4, L5) and their reserved boxes, layout hints (L6), which come with the class type's ends
  (1.9); routing only the lines that changed, which needs the router lifted out of `layoutPass`.
- **11 Nov 2026 (1.5).** 1.5 adds UML's notation to `src/draw/`, opt in: every shape reports `size()` and `ports()`; the
  classifier shape; a table of line ends and dashed lines (`e.end`); end labels in boxes by each end (`endLabels()`,
  for 1.4 to treat as obstacles). A map never reads the new fields. `tests/notation.html` draws hand-built geometry in
  both themes and three fonts; the 26 stills of the examples are byte-identical and the geometry hashes match.
- **11 Nov 2026 (1.7).** 1.7 adds `src/canvas/edit.js`: on a typed view with `editable`, every gesture emits one
  `edit` event carrying a transaction (rename, pin, hide, delete, connect with the relationship picker, palette, member
  rows, properties, outline), each with a key (`L` connects by keyboard; Alt + arrows move a pin). The panels read three
  provisional fields of a type's definition (`elements`, `lines`, `props`). Maps keep `change`; `tests/edit.html` is
  unchanged, and `tests/typed-edit.html` checks each gesture's commands, by pointer and keyboard, through `apply()`.
  Member rows are edited in the properties panel until the class type draws them (1.9).
- **11 Nov 2026 (1a complete).** 1.4 (#163), 1.5 (#164) and 1.7 (#165) merged, each built by a lane agent in its own
  worktree and reviewed by another agent before the maintainer's approval; every review's findings were fixed and
  tested in the same pull request. 0.17.0's release pull request follows. Noted for 1.9: laying out a 40-node typed
  view takes about 175 ms, over P1's 100 ms from an edit to paint; the core is 13.5% larger gzipped than 0.16.1 (C5's
  budget is 15%), so what comes next lands in family files, not the core; a map model line carrying `fixed` or `under`
  still reaches the layout (older than this plan, in `prepEdges`).
- **11 Nov 2026 (0.17.0).** 0.17.0 released (#166, 555bfdc): GitHub Release and npm latest. map-repo's pin moved to
  v0.17.0, plugin 0.1.9. Stage 1b started: 1.9 (the class type), 1.10 (the Mermaid class reader) and 1.12 (the
  sequence spike) are built in parallel lanes, each reviewed from two lenses before the maintainer's approval.
- **12 Nov 2026 (1.12).** The sequence spike ran on a scratch branch (`sequence-spike`, never merged) and wrote its
  findings in `notes/spike-sequence.md`: the registry fields a type that does not use the layered layout needs
  (`layout`, `draw`, `items`, `refs`, `validate`, `edits`), three recommendations for `model.md` §3 that wait for the
  maintainer (one ordered list for a sequence's occurrences instead of `props.after`; inline messages; activations
  derived by intervals), and the commands a sequence needs (`add … in: 'view'`, a delete that re-homes what it held).
- **12 Nov 2026 (1.9).** 1.9 adds `src/uml/class.js`, in `lib/umlimator-all.js` only: the `uml.class` definition (palette,
  lines, a properties form per type, with association ends as fields inside `props.ends`), the member micro-syntax
  (`parseMember`, `printMember`; `print(parse(x))` stable, an unreadable line refused with a warning, E3, E4), ten
  validators with a passing and a failing fixture each, a `describe()` writer, accessible names and a legend. A registered
  type with a `layout` hook is laid out by `layoutTyped` from the map's ranking (generalizations turned so the general class
  comes first), with the memo kept across `update()`; comments draw as notes. The core grew by the wiring only: 14.3%
  gzipped over 0.16.1 now (C5: 15%). Measured: a 40-class view lays out in 65 to 90 ms in Node, an edit that moves nothing
  in about 1 ms, and paints in 5 ms in the browser (P1). End labels keep clear of the other lines when drawn; reserving
  their room in the layout (L4, L5) is still to come. Packages draw as named boxes until stage 2 nests their contents.
- **12 Nov 2026 (1.9, review).** The review's findings fixed, each with a test: a version-1 model's `diagram` field is
  ignored by the layout and `describe()` again; aggregation and navigability set inside `props.ends` from the panel;
  prototype-named ids, types and view ids (M3) in the class type and in `untangle`, `rowsFor` and `flowPos`; Unicode member
  names and `String[]`; members only where the type has compartments; generalization-kinds on any non-classifier end; the
  invalid mark cleared; `tests/class.html` reads the layout memo's run count across `update()`. The core: 14.3% gzipped (188631 B)
  over 0.16.1. Definition of done, the items 1.9 does not finish: 6 is now tested on the class example (a 30-step
  session undone, redone and reopened from saved JSON); 8 checks names and text contrast (classifiers, the note, end
  labels, the legend), but **typed lines are drawn in `--um-arrow`, 2.96:1 on the light stage, under 3:1**: raising it
  changes the maps' palette or the line colour `tests/notation.test.mjs` pins, so it is the lead's call; 9 is enforced by
  `tests/class.html`'s 40-class check, with the stress fixture 1.11's; 1 (the schema and `.d.ts`) and 7 (the fidelity
  table, in the conformance note) are documents of `plan.md` §7, which 1.11 owns. Left: a model-held member label with
  a space, or a type with `=`, prints a line the micro-syntax does not read back.
- **12 Nov 2026 (1.10).** 1.10 adds `src/readers/mermaid-class.js`, in `lib/umlimator-all.js` only (`tools/build.mjs`'s
  `ALL`), against Mermaid 12.3.0: a hand-written linear reader with a 1 MiB limit and a report of what it skips or
  approximates (R1, R2), ids from the source's names (R3), and a writer whose `%% id:` comments keep the ids Mermaid has
  no place for. `read(write(model))` equals the model for both views of `01-class.json` and 500 generated models;
  `tests/import/classes.mmd`, modelled on Mermaid's class page, pins the report (R4). `umlimator.py import` routes a
  classDiagram to it through Node and names the formats that need only Python (R7). It reads and writes `model.md`'s
  vocabulary and depends on no code of 1.9.
- **12 Nov 2026 (1.10 review).** The two-lens review's 15 findings on 1.10 are fixed, each with a regression test: a
  realization's target is an interface (with 1.9 merged, the fixture passes `validate()`), `n` multiplicities, linear ids
  for repeated names, prototype-safe lookup tables, the writer's line breaks and silent drops, multi-line directives, a
  CLI copy with no `src/`. Checked on a trial merge with `class-type` (1.9).
- **12 Nov 2026 (1.11).** 1.11 closes the class type's definition of done. 10: `01-class.json` moved to
  `examples/sales-classes.json`, in the gallery (stills and PDF on the site) and CI (rendered, checked, valid against the
  schema: F8); `check.mjs` keeps a list of what moved and checks it there, and the tests that counted 28 files use it.
  `tests/class-minimal.json` and `tests/class-stress.json` (G1, a view of 50 elements and 57 lines) lay out with no
  overlap, no line through an element and no end label on one, in Node and in Chrome under three fonts and both themes.
  9: `tests/class-fixtures.test.mjs` fails when the stress fixture's full layout takes 1 s or more, or an edit that moves
  nothing 100 ms to lay out and draw as SVG markup (best of three: about 200 ms and 5 ms here). 8: a typed view's lines
  and ends are drawn in `--um-muted` (5.95:1 light, 7.05:1 dark; `--um-arrow` was 2.96:1), maps unchanged, checked in
  `tests/class.html`. 1: the class vocabulary in `lib/umlimator.d.ts` and `lib/umlimator.schema.json`, which describes
  and rejects nothing (nested descriptions sit in `anyOf: [{ type, … }, true]`, so ajv's strict mode stays quiet). 7, 11:
  `docs/diagrams/conformance/uml-class.md`, with the fidelity table measured on the example; `examples/class-editor.html`, a host
  that applies `edit` events with `apply()` and keeps `history()`, tested in a frame (`tests/class-editor.html`). The
  core: +31 B gzipped, 14.3% over 0.16.1 (188662 B). Found: the PDF's tables of a class diagram are the map's (every
  kind "Script", unlabelled lines "calls"; `risks.md` R8); lines cross where the layered layout finds no better
  order: 29 crossings in the stress fixture's `all` view (4 of them the lines between Order and Customer, 25 elsewhere)
  and 2 in `edge-cases` (those four lines among themselves), pinned in the test and recorded under `risks.md` L4; a
  browser timing under headless virtual time reads 0 ms, so P1 is enforced in Node and the browser checks claim no time.
- **12 Nov 2026 (1.11 review).** The review's findings on 1.11 are fixed, each with a test. A faded line in a typed view
  (drift's idle lines) is stroked in its ends' `--um-muted`; maps unchanged. The stress fixture's `all` view grew to 50
  elements and 57 lines (eight plain classes in two chains of associations), so P1's 50-node full layout is measured;
  its crossings are stated per view. The Node budget times layout and SVG markup, not layout alone; `tests/class.html`'s
  two timing checks no longer claim a paint time they cannot measure, and its fixture loop checks for a line through an
  element in the browser's fonts. A view with no elements (a class view or a map's) threw in `rowsFor`; it lays out as an
  empty stage, 72 by 72 (the core: +42 B gzipped). Left to the lead: the status table, and sign-off on the typed line
  colour in `src/draw/svg.js`.
- **12 Nov 2026 (the spike's findings applied).** The maintainer accepted `notes/spike-sequence.md` §2.1 to §2.3, and
  §5's items 1 to 3 are applied. The registry documents its provisional fields (`layout.run` and `key`, `pins`, `draw`'s
  two layers, `items`, `refs`, `validate(model, view)`, `lines` with `props`, `edits.connect`) and dispatches to a type's
  `run` inside the host's measure; `uml.class` keeps its layered hook. `model.md`: a sequence's occurrences are one
  ordered list in `edges` (`props.after` gone), messages inline, activations derived by intervals; `11-sequence.json` and
  `check.mjs` follow. `apply()`: `add … in: 'view'`, a delete that re-homes what stays to the nearest owner left, and
  declared references that cascade or drop; P4 to P11 are tests (`tests/spike-sequence.test.mjs`). The core grew by
  1,137 bytes gzipped (190,526 B with Node's zlib at its default level, the measure of C5's 165,727 B for 0.16.0):
  14.96% over 0.16.0, about 60 bytes of C5's 15% left. With `gzip -9` it was 189,730 B against 164,954 B, 15.02%.
- **12 Nov 2026 (1.12b, the spike findings' review).** The review's 11 findings are fixed, each with a test in
  `tests/spike-sequence.test.mjs`: `delete` of a node with 4,000 lines takes 9 ms again, not 92 (main: 6 ms): a
  parent's children are found once, not by a scan of the model for each line; `references()` and `delete` look in a view's own `nodes`; a
  type's `validate(model)` that takes no view runs once a type; only a type's `under` and `over` reach the SVG; an
  empty view lays out (`rowsFor` with no column) for maps, class views and `layout.run`; `11-sequence.json`'s f3 covers
  `payments` too, and `check.mjs` checks that `covers` is contiguous and reads the hand list for a type that declares no
  `refs`; `model.md` §3 says the stage 3 note adopts the point (it does not exist yet); `editing.md` says where
  `in: 'view'` puts a node outside the palette. The registry's field list now points to `notes/spike-sequence.md` §1,
  which pays for the fixes: the core is 52 bytes smaller (190,474 B, Node's zlib): 14.93% over 0.16.0, 112 bytes left;
  with `gzip -9`, 189,678 B, 14.99%, 19 bytes left; with `gzip` at its default, 190,014 B, 15.00%, 2 bytes left. The
  next change to the core has no budget: it pays for itself or goes to a family file.
- **12 Nov 2026 (the core's diet).** The maintainer chose to move typed-only code out of the core before 0.18.0 (C5 was
  at 15.03% with `gzip -9`). `src/typed/` (in `lib/umlimator-all.js` only) now holds `layoutTyped` and its geometry key,
  `layoutPass`'s typed rows, loops and fanned lines, the classifier, the line-end table and the end labels; the core keeps
  the `TYPED` slot (`src/core/registry.js`) they fill. Each moved piece is reached only through a registered type's
  layout (`layoutGraph(…, false)`, `dg.typed`, a non-map geometry), which `lib/umlimator.js` never has.
  `tests/core-diet.test.mjs` holds `layout()`, `describe()`, `validate()` and an `apply()` edit of the 28 targets and
  `examples/sales-classes.json` with `lib/umlimator.js`, and of the class example with `lib/umlimator-all.js`, to main's
  (9c1cf4f); `tests/core-diet.html` holds `render()`'s markup of 11 views (three examples from `lib/umlimator.js`, the
  class example from `lib/umlimator-all.js`); the bench's geometry hashes match and `tests/class.html` passes.
  `lib/umlimator.js`: 182,603 B with `gzip -9`, 10.70% over 0.16.0 and 10.65% over 0.16.1 (189,745 B before);
  1,154 bytes above 10%. What more could leave the core changes what it does: see risks.md C5.
- **12 Nov 2026 (notes 2 and 3).** The design notes for stages 2 and 3 were drafted in parallel, each critiqued by an
  independent agent and revised; the maintainer approved them (#174), with stage 2's exception (S9): class views draw
  packages as nesting from 0.19.0. Both assume the core's diet (C5) lands first, and stage 3's notes on order with stage
  2.
- **12 Nov 2026 (1b complete).** 1.9 to 1.12 and the core's diet merged; 0.18.0's release pull request follows, then
  map-repo's pin. `lib/umlimator.js` is smaller than 0.17.0's (182,603 B with `gzip -9`, 187,356 B before). Next: the
  work packages of stages 2 and 3, by their notes (#174).
- **12 Nov 2026 (0.18.0).** 0.18.0 released (#176, 1ffaaea): GitHub Release and npm latest. map-repo's pin moved to
  v0.18.0, plugin 0.1.10. Stage 2's lanes (2.1, 2.4, 2.5) start, as its note asks, after the release; stage 3's 3.1, 3.2
  and 3.6 are built on 3.0, each reviewed from two lenses before the maintainer's approval.
- **12 Nov 2026 (stage 2 complete).** 2.1 to 2.6 merged, and the Owner field's pin fix (#196). 0.19.0's release pull
  request follows. It also carries stage 3's types, which are on `main` (3.0 to 3.7), provisional until 0.20.0; 3.8 is
  being built. `lib/umlimator.js` is 186,800 B with `gzip -9`, 13.24% over 0.16.0.
- **12 Nov 2026 (0.19.0).** 0.19.0 released (#197, af4a141): GitHub Release and npm latest. It also carries stage 3's
  types, provisional until 0.20.0. map-repo's pin stays at v0.18.0, as stage 2's note says. Next: 3.8 (#198), then
  0.20.0's release and map-repo's pin.
- **12 Nov 2026 (stage 3 complete).** 3.8 merged (#198, 5e569b4): stage 3's fixtures, examples, schema, types and
  documents. 0.20.0's release pull request follows, then map-repo's pin. The stage 4 design note is being drafted.
- **12 Nov 2026 (0.20.0).** 0.20.0 released (#199, 5fa66e9): GitHub Release and npm latest. map-repo's pin moved to
  v0.20.0, plugin 0.1.11; the skill still writes maps only (C10, S15). Next: the stage 4 design note for approval.
- **13 Nov 2026 (stage 4 begins).** The stage 4 design note approved (#201, e7d1830), every recommendation of §20 taken.
  4.0 lists the stage's eight sources in `ALL`; then 4.1, 4.2, 4.3, 4.8 and 4.9 run in parallel (§19.3).
- **13 Nov 2026 (after 0.27.0).** The maintainer decided that 0.27.0 is not followed by 1.0.0 as a matter of course: the
  work goes on in 0.28.0, 0.29.0 and later, and 1.0.0 is released when the maintainer says it is ready (`plan.md` §1,
  §3, §6).
- **13 Nov 2026 (one shape style).** The maintainer decided that maps draw in one card-shape style: the union of the c4
  and uml notations (browser, phone, terminal, pipe, folder, node, person, robot, cylinder, document, hexagon), with a
  rounded box where no shape says more. The box/c4/uml choice goes: the model's and views' `shapes`, `map.shapes`,
  `#shapes=` and the page's toggle are removed, two stated exceptions to "draws exactly as now" (every map's picture
  changes; its geometry does not, since a shape is drawn inside its card's box) and to "additive only". A card's own
  `shape` stays. A model that still has `shapes` loads, as any unknown field does. Typed diagrams keep their own
  notation (UML's shapes); later non-UML types reuse this shape set where their standard allows. It is its own work
  package after 4.1 (both edit `src/canvas/render.js`), in 0.21.0.
- **13 Nov 2026 (examples).** The maintainer decided how the types' examples show: both. One small example per type stays the gallery card, the CI fixture and the conformance reference, mostly the Bookshop, with a type taking its own domain where the Bookshop is a stretch (SysML's e-bike; on 20 Nov 2026 the maintainer made it the Bookshop's own delivery cargo e-bike, which carries book orders to local customers, so every type's example is now the Bookshop's). One flagship, the Bookshop atlas, is a single model whose views are the Bookshop examples linked by drill-down (`opensView`): from C4 to components, deployment, classes and an order's state machine; from the use cases to the activity and the sequence. It is assembled from the per-type files, which share ids, with a check that it matches them. It grows with each release, with a full pass at 0.23.0 (the 14 UML types) and after milestone 2 (`plan.md` §7).
- **13 Nov 2026 (stage 4 complete).** 4.0 to 4.10, maps' one card-shape style (#210), the Bookshop atlas (#222) and
  CI's serial timing step (#221, #226) merged; 0.21.0's release pull request follows. It also carries stage 5's 5.0 to
  5.6, which are on `main`, provisional until 0.22.0. `lib/umlimator.js` is 185,149 B with `gzip -9`, 12.24% over 0.16.0.
- **13 Nov 2026 (0.21.0).** 0.21.0 released (#228, 5f20041): GitHub Release and npm latest. map-repo's pin moved to
  v0.21.0, plugin 0.1.12, so the skill's maps draw in the one card-shape style; it still writes maps only.
- **13 Nov 2026 (core budget split).** The maintainer split the core's remaining budget (4,451 B under the 15% cap
  after #227): stage 6 400 B, milestone 2 1,400 B, milestone 3 500 B, milestone 4a 700 B, milestone 4b 700 B, a
  reserve of about 750 B (C10 took 183 B of it). A stage that needs more asks the maintainer.
- **14 Nov 2026 (stage 5 complete; every note approved).** 5.0 to 5.8, decision 22 and the two-line title, the ELK
  trial's outcome (#233: the own engine only, L9 closed) and C10 (#236) merged; 0.22.0's release pull request follows,
  carrying stage 6's 6.0 to 6.5 provisionally. The design notes of milestones 2, 3, 4a and 4b are approved (#234, #242,
  #243, #235); the icon terms are answered and AWS waits on the maintainer's email to AWS.
- **14 Nov 2026 (0.22.0; stage 6 complete).** 0.22.0 released (#246, b828e9d): GitHub Release and npm latest. CI now
  runs once per pull request in four parallel jobs under one `check` (#249, about 4.5 minutes, was about 15) with a
  pinned icon cache (#250). Stage 6's 6.6 and 6.7 (#244) and the delete follow-up (#245) merged; M2.0 (#247) and 4b.0
  (#248) list milestones 2 and 4b's files. 0.23.0's release pull request follows: the 14 UML types are complete. The
  maintainer's standing goal (14 Nov 2026): work and merge pull requests on until all 28 types are finished and tested,
  then review and fix until no bugs are left.
- **14 Nov 2026 (0.23.0; milestone 2 complete).** 0.23.0 released (#251, 05b913d): GitHub Release and npm latest; the 14
  UML types are complete. Milestone 2's M2.0 to M2.14 merged (ER, flowchart, data flow, information flow, C4 with its
  dynamic and deployment views, and the Mermaid ER, Mermaid flowchart, Structurizr JSON and DBML readers); 0.24.0's
  release pull request follows. Milestones 3, 4a and 4b are under way (M3.0, 4a.0, 4b.0, 4b.1 and 4b.4 merged).
  Crossing pins became ceilings: Linux CI measures text narrower than a Mac (#268).
- **14 Nov 2026 (0.24.0; milestone 3 complete).** 0.24.0 released (#273, 3e74d96): GitHub Release and npm latest.
  Milestone 3's M3.0 to M3.7 merged (SysML's requirement, block definition, internal block and parametric diagrams,
  the Mermaid requirement reader and writer, the e-bike atlas); 0.25.0's release pull request follows. Milestone 4a's
  types and milestone 4b's are on `main`; their documents (4a.7, 4b.5) and AWS (4a.8: AWS accepted the maintainer's
  request by email, 14 Nov 2026) are being finished. Local checks became light: GitHub CI runs the full suite.
- **14 Nov 2026 (AWS's answer).** AWS accepted the maintainer's request by email (14 Nov 2026) to let the tool download
  the AWS Architecture Icons at a user's request, as the request described it: never bundled; downloaded only when the
  user asks, from the pinned official address checked by SHA-256; AWS's terms shown and a yes first; cached on the
  user's machine; icons unmodified with the service name beside each; a not-affiliated line and AWS's trademark line.
  The icon-pack question is answered for all three vendors. Work package 4a.8 turns AWS on: `CLOUD_AWS`, the pinned
  `aws` row, `examples/bookshop-aws.json`.
- **14 Nov 2026 (0.25.0; all 28 types on `main`).** 0.25.0 released (#288): SysML. Milestone 4a (the mindmap; Google
  Cloud, Azure and AWS, AWS accepted by email; icon packs pinned and fetched after the vendor's terms) and milestone 4b
  (BPMN) merged: every one of the 28 types is on `main`. 0.26.0 and 0.27.0 follow, then the maintainer's review and fix
  loop (the standing goal of 14 Nov 2026).
- **14 Nov 2026 (0.26.0, 0.27.0).** 0.26.0 released (#290): the mindmap, Google Cloud, Azure and AWS; it carried BPMN
  provisional. 0.27.0 (this PR) releases BPMN. The first audit of `main` (eight areas, each finding checked by a second
  reviewer) confirmed 61 defects; their fixes ship in 0.28.0.
- **14 Nov 2026 (0.27.0, 0.28.0).** 0.27.0 released (#291): BPMN. Audit round 1's fixes merged (#292 to #296): 60 of
  its 61 findings, each with a test that fails without it; the 61st, the 0.27.0 section's size line, was fixed in #291.
  0.28.0 (this PR) releases them. Audit round 2 is running.
- **14 Nov 2026 (map-repo on 0.28.0).** map-repo's pin moved to v0.28.0 (f89dfb0), plugin 0.1.13, and its SKILL.md
  names `umlimator.py pack fetch gcp|azure|aws` again, the command the pinned CLI now has.
- **14 Nov 2026 (0.28.0, 0.29.0).** 0.28.0 released (#297): audit round 1's fixes. map-repo pinned to v0.28.0 (#298).
  Audit round 2 confirmed 53 findings; all 53 fixes merged (#299 to #303), each with a test that fails without it.
  0.29.0 (this PR) releases them. Audit round 3 is running.
- **14 Nov 2026 (0.29.0, 0.30.0).** 0.29.0 released (#304): audit round 2's fixes. Audit round 3 confirmed 53 findings,
  46 distinct; their fixes merged (#305 to #309), each with a test that fails without it, and the last, a dead link in
  `docs/module-api.md`, is fixed in the release. 0.30.0 (this PR) releases them. Audit round 4 is running.
- **15 Nov 2026 (0.30.0, 0.31.0).** 0.30.0 released (#310): audit round 3's fixes. Audit round 4 confirmed 37 findings;
  all 37 fixes merged (#311 to #315), each with a test that fails without it. 0.31.0 (this PR) releases them. Audit
  round 5 is running. The core is at its size cap: `lib/umlimator.js` is 24 B under 15% over 0.16.0.
- **15 Nov 2026 (0.31.0, 0.32.0).** 0.31.0 released (#316): audit round 4's fixes. The maintainer dropped the core size
  cap until 1.0.0: sizes are reported each release and a budget is set at 1.0.0. Audit round 5 confirmed 33 findings;
  all 33 fixes merged (#317 to #321), each with a test that fails without it, including the C4 router fix (a C4 card's
  text tag put the router's grid out of order; bookshop-c4 14 crossings to 8). 0.32.0 (this PR) releases them. Audit
  round 6 is running.
- **15 Nov 2026 (0.32.0, 0.33.0).** 0.32.0 released (#322): audit round 5's fixes. Audit round 6 confirmed 30 findings;
  all 30 fixes merged (#323 to #327), each with a test that fails without it, including the label fix (a labelled line
  whose label found no spot was drawn without it and `check()` said nothing; 48 lost labels across the examples and
  stress fixtures to 0, and pictures change only where a label had been dropped). 0.33.0 (this PR) releases them.
- **15 Nov 2026 (0.33.0, 0.34.0).** 0.33.0 released (#328): audit round 6's fixes. Audit round 7 confirmed 24 findings;
  all 24 fixes merged (#329 to #333), each with a test that fails without it or a docs change the pins test, including
  a security fix (the details panel wrote a model's `javascript:` source, example or author URL into a link; only
  http(s), `mailto:`, `file:` and relative URLs are written now) and a layout search that stops on work, not on the
  clock, so `render` bakes the same layout on every machine. No picture changes. 0.34.0 (this PR) releases them.
- **15 Nov 2026 (0.34.0, 0.35.0).** 0.34.0 released (#334): audit round 7's fixes. Audit round 8 confirmed 24 findings;
  all 24 fixes merged (#335 to #339), each with a test that fails without it, including page data that a label holding
  `<!--` then `<script` broke (every `<` in a page's data block is now written `<`) and ids named `toString`,
  `constructor`, `valueOf` or `__proto__`, which crashed `layout()` or dropped cards in the core (every id-keyed map is
  now prototype-free). No picture changes. 0.35.0 (this PR) releases them.
- **15 Nov 2026 (0.35.0, 0.36.0).** 0.35.0 released (#340): audit round 8's fixes. Audit round 9 confirmed 33 findings;
  all 33 fixes merged (#341 to #345), each with a test that fails without it. 14 of them were one sweep of ids named
  `constructor`, `toString`, `valueOf` or `__proto__` outside the core's maps: every id-keyed table, `geo.byId` and the
  highlight and lens layers included, is now prototype-free where it is built, and one test renames a card, line, box
  and view to each name across every example. No picture changes. 0.36.0 (this PR) releases them.
- **15 Nov 2026 (0.36.0, 0.37.0).** 0.36.0 released (#346): audit round 9's fixes. Audit round 10 confirmed 24 findings;
  23 are fixed in code (#347 to #351), each with a test that fails without it, among them a delete that detached a
  view's sub-views, a story step's Ref that `references()`, delete and `validate()` did not read, and the round-9
  double-click fix, which opened a card twice inside `<umlimator-map>`. The 24th is a slip in the 0.35.0 release note,
  corrected in the 0.37.0 section of docs/module-api.md. No picture changes. 0.37.0 (this PR) releases them.
- **15 Nov 2026 (0.37.0, 0.38.0).** 0.37.0 released (#352): audit round 10's fixes. Audit round 11 confirmed 23
  findings, all fixed (#353 to #357), each with a test that fails without it but one comment fix, among them `diff()`
  saying nothing of an id-less line a view hides, a map line from a box to a card inside it that `describe()`, `rules()`
  and the PDF reported though it is never drawn, story steps left naming a deleted id-less line, and a keyboard focus
  ring below 3:1. No picture changes. 0.38.0 (this PR) releases them.
- **16 Nov 2026 (0.38.0, 0.39.0).** 0.38.0 released (#358): audit round 11's fixes. Audit round 12 confirmed 28
  findings, all fixed (#359 to #363), each with a test, among them a delete that cleared or shifted a story step's name of
  an id-less line that was still there, `diff()` bringing back a removed state without its region, a self create message
  that `validate()` accepted, a C4 deployment instance named two ways after T, and `--out` naming the input, which
  replaced it. No picture changes. 0.39.0 (this PR) releases them.
- **16 Nov 2026 (decision 6 revised).** The maintainer changed decision 6 of `notes/milestone-4a.md`: the Pages site's
  build fetches the `gcp`, `azure` and `aws` packs with their terms accepted, so the site's cloud examples show the real
  icons, the legal lines and the not-affiliated line. AWS agreed to its icons on this project's own Pages site on
  16 Nov 2026 (the maintainer's report). The repository, the npm package, releases, committed pages and stills and every
  other CI artifact stay icon-free. §16 of the note and `risks.md` M26 record it.
- **16 Nov 2026 (0.39.0, 0.40.0).** 0.39.0 released (#364): audit round 12's fixes. Audit round 13 confirmed 22
  findings (#365 to #369) and audit round 14 confirmed 24 (#374 to #377), all fixed, each with a test, among them story
  line names shifted across views' own lists, `diff()` losing a deleted part or port, inline view lines skipped by every
  ER, flowchart, DFD and information flow rule, `--out` replacing an input named in other case or by a hard link, F2 on a
  UML line storing its keyword in the label, a renamed C4 container leaving its instances' labels stale, and a
  request/reply pair crossing itself in typed layout, whose fix removes crossings from the data flow and BPMN examples.
  The documentation site went up (#370 to #373: VitePress at the Pages root, guide, API reference, the 28 types,
  vendor cloud icons on the site only) and Google Cloud products with no icon of their own draw their category's (#378).
  0.40.0 (this PR) releases them.
- **16 Nov 2026 (0.40.0, 0.41.0).** 0.40.0 released (#379): audit rounds 13 and 14's fixes and the documentation site.
  Audit round 15, the first to cover the site, confirmed 40 findings (#380 to #384), all fixed, each with a test, among
  them 0.40.0's request/reply port swap running on maps with `repair: false` and leaving some C4 views with more
  crossings (maps draw as in 0.39.0 again; typed views of up to 30 cards judge it on the finished picture), `diff()`
  silent on pins, view fields, box tones and rules, the PDF cover counting lines unlike its tables, F2 storing drawn
  keywords and numbers in communication, use case and SysML labels, ER `NOT NULL` read as nullable, the Mermaid class
  reader swallowing a file after `class Cage }`, and dead same-page links on the site's changelog. 0.41.0 (this PR)
  releases them.
- **16 Nov 2026 (0.41.0, 0.42.0).** 0.41.0 released (#385): audit round 15's fixes. Audit round 16 confirmed 29
  findings (#386 to #390), all fixed, each with a test but one docs-only fix, among them `rules()` and lenses judging a
  typed view's hand-written containers (listed as a gap since 0.37.0), `diff()` leaving a newly added view out of
  `views`, a class member's stereotypes never drawn, an anonymous composite part named by its id, a second create in
  another `alt` operand ending on the stem, C4 implied lines missing from the PDF, ER `FK NOT NULL` refused, the Python
  flowchart importer writing models render refused, MCP tools ending in an internal error on malformed stories, and
  inline code on the site under WCAG AA contrast. 0.42.0 (this PR) releases them.
- **19 Nov 2026 (0.42.0, 0.43.0).** 0.42.0 released (#391): audit round 16's fixes. Audit rounds 17 to 45 confirmed 837 findings (11 high), all but one fixed in #392 to #516 (each code fix with a test that fails without it, the release-note findings by the 0.43.0 section; one of audit 38 finding 3's four state machines, a line through a card laid out down, is still open), among them the diff page and its stills drawing no change marks on typed views, view-own nodes dropped or deleted by several types, intake logos and avatars from outside the model reaching rendered pages, `diff()` silent on stories, lenses, the title and card reorders, a box in a pinned map growing over a card it does not hold, the ER router drawing through a table, the Mermaid class reader misreading C++ scoped types, and a SysML requirement edit running at its 1 s budget. 0.43.0 (this PR) releases them.
- **20 Nov 2026 (0.43.0, 0.44.0).** 0.43.0 released (#517) and the map-repo skill pinned to it (#518). Audit rounds 46 to 50 confirmed 103 findings (1 high), 98 fixed in #519 to #521, #535, #538, #540 and #543 (each code fix with a test that fails without it), one more gone with the bike share (#544); audit 49 findings 13 to 16, a docs lane left out when #540 combined that round, are still open. Among the fixes: the diff page marking edited, moved and re-owned members, communication rows and inline interactions, ghosts of a re-owned element's old C4 implied or containment line, readers turning characters XML cannot hold into U+FFFD, and editing refusing lines `validate()` would call errors. Besides them: map line weights shown on hover and focus (#536), one full example per diagram type and the Bookshop atlas on the docs site's Examples page (#523, #534, #537, #542), the bike share model grown into every type (#522, #524 to #528, #532) and then retired into a test fixture (#544), community files (#539), absolute README links (#541) and the CI gate (#545). 0.44.0 (this PR) releases them.
- **20 Nov 2026 (one connected Docs).** The maintainer found the site's Guide, API and Examples fragmented, and decided to rebuild it as one Docs with one sidebar, with no redirects from the old paths. The sidebar reads Start, Diagrams, Maps and atlases, Use it, Reference; the top nav is Docs, Atlas and the version menu. Each of the 28 types has one page (`docs/types/<type>.md`, written by `tools/gallery.mjs`) holding its live example and checklist, how to write it in the model (`tools/types.md`, out of `docs/api/typed-diagrams.md`, which keeps what all types share) and its conformance note, which moved to `conformance/` in this folder as the source of that page's last part. The map has no type page: the Bookshop atlas's overview is its showcase.
- **21 Nov 2026 (0.44.0, 0.45.0).** 0.44.0 released (#546) and the map-repo skill pinned to it (#547). Audit rounds 51 to 62 confirmed 201 findings (4 high), all fixed but one case of audit 61 finding 6 (a BPMN label after Alt + Up on a boundary event), rounds 51 to 61 merged to main in #548 with the one-sidebar Docs, the Bookshop atlas's overview as the map's showcase and the SysML cargo e-bike, round 62 in this PR. Audit round 63 found 5 low and no high or medium, the release rule. Among the fixes: the diff page drawing back what a change takes out of a view and numbering only live steps, `diff()` models that pass `validate()`, typed views settling their pins so nothing is drawn over anything else, the C4 importer hang on hostile input (high), and a DBML one-to-one ref's foreign key on the end @dbml/core puts it. 0.45.0 (this PR) releases them.
- **28 Nov 2026 (0.45.0, 0.46.0).** 0.45.0 released (#549) and the map-repo skill pinned to it (#550). Audit rounds 64 to 75 confirmed 135 findings (4 high), all fixed, with audit 63's 5 low; rounds 63 to 70 merged to main in #583, rounds 71 to 75 in #585 with two security passes, bh1 and cf1 (18 findings, 1 high: a model's card `w`, `h` or `tag` written into the page's SVG as it was, a stored XSS in 0.45.0 and earlier). Audit round 76 found 4 low and no high or medium, the release rule; the security fix ships at once. Among the changes: layout by business flow (`arrange: "flow"`, its design note's steps 2 to 14), stories from the main flow and from a pull request's diff, association classes, BPMN default flows, MCP editing tools, motion speed, the layout quality score, diff pages stable by default, and data: images only by default in `render()`, `mountPage()` and `<umlimator-map>`. 0.46.0 (this PR) releases them.
- **28 Nov 2026 (0.46.0, 0.46.1).** 0.46.0 released (#586, its notes cut under GitHub's 125,000-character limit in #587) and the map-repo skill pinned to it (#588). Audit rounds 76 to 79 confirmed 49 findings (3 high), all fixed, merged to main in #589 with the removal of the repository's self-evolving loop tooling and of the weekly release limit. Audit round 80 found 8 low and no high or medium, the release rule. Among the fixes: owner moves that would leave a model failing `validate()` refused on deployment, component, C4, class, package, profile, state machine and requirement views; SysML frames laid out for their header; a second layout try for small typed views that cross, kept only when it crosses less; and an MCP key file the user names never overwritten. 0.46.1 (this PR) releases them.
- **4 Dec 2026 (0.46.1, 0.47.0).** 0.46.1 released (#590) and the map-repo skill pinned to it (#591). Audit rounds 80 to 90 merged to main in #592 (rounds 80 to 85) and #593 (rounds 86 to 90), closing 0.46.1's known gaps and hardening security, MCP and CLI validation, container-box and editor UX, typed-diagram routing, owners and layout, and Mermaid, BPMN, SysML and ER round trips. 0.47.0 (this PR) releases them.
