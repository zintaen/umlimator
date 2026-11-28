---
title: "Composite structure diagram"
description: "The parts inside a class, their ports and connectors: one example that shows all it draws, live, how to write it, and what is drawn and left out."
aside: false
pageClass: gallery-page
---

<!-- Written by tools/gallery.mjs from the models, tools/gallery.json, tools/types.json, tools/types.md and docs/diagrams/conformance/: edit those, not this file. -->

# Composite structure diagram

<p class="ex-lead">The parts inside a class, their ports and connectors. Inside a bookshop's OrderService: the parts it is built from, the ports it talks through, the connectors that join them, and the publish-subscribe collaboration its parts play roles in, in one composite structure diagram. The page below opens on it, <a href="/umlimator/examples/types/uml-composite-structure.html#view=inside" target="_self">Inside the bookshop's OrderService</a>, live: pan, zoom, select and go into the cards that stack.</p>

<div class="ex-frame"><iframe src="/umlimator/examples/types/uml-composite-structure.html" title="Composite structure diagram, live" loading="lazy"></iframe></div>
<div class="ex-links"><a href="/umlimator/examples/types/uml-composite-structure.html" target="_self">Open full screen<span class="visually-hidden"> (Composite structure)</span></a><a href="/umlimator/examples/types/uml-composite-structure.pdf" target="_self">PDF<span class="visually-hidden"> (Composite structure)</span></a><a href="/umlimator/examples/types/uml-composite-structure.json" target="_self">Model<span class="visually-hidden"> (Composite structure)</span></a></div>

## What it shows {#shows}

<p>In the order you find them in the picture:</p>

<ol class="ex-shows">
<li>The subject, OrderService, as a box with its name in the top left</li>
<li>Ports on the subject's border, each pinned to a side with <code>present</code> <code>side</code>: api on the left, payments on the right</li>
<li>Parts as rectangles <code>name : Type [multiplicity]</code>: checkout : CheckoutFlow [1], pricing : PriceCalculator [1], orders : OrderRepository [1]</li>
<li>Parts of other multiplicities: mailers : Mailer [1..*] and listeners : OrderListener [0..*]</li>
<li>A shared part, drawn dashed (listeners)</li>
<li>Parts showing their types' ports: checkout's requests, quotes and charges, pricing's quotes</li>
<li>A connector from the subject's port in to a port on a part (api to checkout's requests)</li>
<li>A connector between ports of two parts (checkout's quotes to pricing's quotes)</li>
<li>A connector from a part's port out to the subject's port (checkout's charges to payments)</li>
<li>Connectors between parts with no ports (checkout to orders, orders to mailers, checkout to listeners)</li>
<li>A collaboration use, a dashed ellipse <code>orderEvents : PublishSubscribe</code></li>
<li>Role bindings, dashed with no ends, each labelled with its role (publisher, subscriber)</li>
<li>An open collaboration, a dashed ellipse with its name over a dashed line, holding its roles and the connector between them (PublishSubscribe)</li>
<li>A note linked to a port by a dashed line (on payments)</li>
</ol>

## In another setting {#alternatives}

<p>The same example, where a setting cannot share the picture above:</p>

<div class="ex-variants">
<article class="ex-variant" id="view-inside-down">
<h3><a href="/umlimator/examples/types/uml-composite-structure.html#view=inside-down" target="_self">The same structure, laid out down</a></h3>
<p>Laid out down (<code>direction</code> <code>down</code>) instead of right, the payments port on the bottom side: the same parts, ports, connectors and collaboration.</p>
</article>
<article class="ex-variant" id="view-events">
<h3><a href="/umlimator/examples/types/uml-composite-structure.html#view=events" target="_self">PublishSubscribe as the subject</a></h3>
<p>PublishSubscribe as the view's <code>subject</code> instead of OrderService: a collaboration as the subject, its roles drawn as its parts. A view has one subject, so the two cannot share a picture.</p>
</article>
</div>

## How to write it {#model}

The view's `diagram`, the types its elements, members and lines may have, and its props types, which describe `props` (every field in them is optional). The element envelope, typed views and the props all UML types share are on [Typed diagrams](../api/typed-diagrams.md).

`diagram: 'uml.composite-structure'`. The view's `subject` is drawn as a box holding its parts and collaboration uses.

| Type | Values |
|---|---|
| `UmlCompositeStructureElementType` | `uml.Class`, `uml.Component`, `uml.Collaboration`, `uml.CollaborationUse`, `uml.Comment` |
| `UmlCompositeStructureMemberType` | `uml.Property` (a part or role), `uml.Port` |
| `UmlCompositeStructureLineType` | `uml.Connector`, `uml.RoleBinding`, `uml.CommentLink` |
| `UmlPartProps` | `valueType`, `multiplicity`, `aggregation` (`composite`, `shared`: drawn dashed), `stereotypes` |
| `UmlCollaborationUseProps` | `collaboration`, `stereotypes` |

## What is drawn and left out {#conformance}

<!-- the conformance note, as written: docs/diagrams/conformance/uml-composite-structure.md -->

Release 0.22.0 (stage 5, `docs/diagrams/notes/stage-5.md`). Support is claimed by level (decision D3): **render** and
**edit** on the subset below. No interchange: Mermaid has no composite structure notation, and there is no XMI and no UML
diagram interchange (`docs/diagrams/proposal.md` §8.1).

A view of a version-2 model (`"schemaVersion": 2`) whose `diagram` is `"uml.composite-structure"` is a composite
structure diagram. It is drawn by `lib/umlimator-all.js` (`umlimator/all`), which the CLI's page inlines;
`lib/umlimator.js` draws it as plain cards with a warning. The vocabulary is `docs/diagrams/model.md` §2, row 4; the
example is [`examples/order-service-structure.json`](../../examples/order-service-structure.json).

### The subset, and UML 2.5.1's clauses

| UML 2.5.1 | In the model | Drawn as |
|---|---|---|
| 11.2 StructuredClassifier (the subject) | the view's `subject`: a `uml.Class`, `uml.Component` or `uml.Collaboration`, listed in `nodeIds` | a box with its name in the header room, holding its parts and collaboration uses; with neither, a node |
| 11.2 Property (a part) | a `uml.Property` member of the subject; `props.valueType` (the class or component of that label, or of that id when it has none, M8), `multiplicity`, `aggregation` | a rectangle `name : Type [multiplicity]`; dashed when `shared` |
| 11.3 Port, on the subject and on a part | the subject's `uml.Port` members; a part shows every port of its type and every port its connectors reach through it | a 12 px square on the border, as the component diagram's; a port on a part is drawn under the id `<part>-><port>`, its side `present.<part>.ports.<port>.side` |
| 11.2 Connector | `uml.Connector`; an end is a part, a port of the subject, or a port reached through a part (`props.ends.<end>.part`, UML's `partWithPort`) | a plain solid line; from the subject's port inward, it enters the box at the port |
| 11.7 Collaboration | `uml.Collaboration`, its `uml.Property` members its roles | open (listed in `nodeIds` with roles): a dashed ellipse round its roles and the connectors between them, its name over a dashed line inside the top |
| 11.7 CollaborationUse | `uml.CollaborationUse`, `parent` the subject, `props.collaboration` (by label) | a dashed ellipse `name : Collaboration` |
| 11.7 role binding | `uml.RoleBinding`, from a part to a collaboration use, its `label` the role | dashed, no end, its role as the line's label |
| 7.8 Comment | `uml.Comment`, `uml.CommentLink` (to a node or a port) | a note, a dashed line |

Rules (`notes/stage-5.md` §10.2): `subject-shown` (a warning for a view with no subject), `connector-part` (an end's part is a part of the subject, or a role of an
open collaboration shown, and the end a port of its type), `connector-scope` (a connector's ends lie in one structure; an end on the subject itself breaks it, and so does one the view draws between boxes or collaboration uses, which connect refuses),
`binding-ends` (a warning for a view with no subject) (errors); `part-type` (a part's type names exactly one class or component),
`part-multiplicity` (a part's multiplicity is one, as `1`, `*`, `0..1`, `1..*`), `binding-role`,
`collaboration-named`, `connector-drawn` (a connector between two ports of the subject, or of one part, or of a subject drawn with no box, is
not drawn), `present-values` (a port's present side other than left, right, top or bottom, as written: ignored), `own-boxes` (the view draws its own boxes: its hand-written containers are ignored), `comment-link` (a comment link the view draws with no comment at either end, which connect refuses) (warnings); and the
shared `port-owner` and `manifest-ends`. Deleting a part deletes the connectors through it (the type's `refs` cascade).
`subject-shown` is a warning for a view with no subject at all, as deleting its subject (Shift + Delete) leaves it: the
view draws its other cards (collaborations, comments) and no structure until a subject is set; a subject set to
something else, or not listed in `nodeIds`, stays an error. Shift + Delete takes the subject's parts, and so their role
bindings; `binding-ends` is a warning in a view with no subject too. Delete on the subject is refused (`apply()` does
not hide a view's subject): the status line says to change the view's subject or use Shift + Delete, and the rest of a
selection made with it (its parts, ports, lines) is still handled (audit 18). So no single delete or hide leaves a
`subject-shown` or `binding-ends` error (`tests/delete-cascade.test.mjs`); deleting the view with its subject was not taken, as the view and what else it
shows are the author's. An open collaboration's role shows its type's ports as a part does; a connector through them
keeps the role in `props.ends.<end>.part` and is checked as one through a part (audit 11). `connect()` refuses a
connector between two ports of one part, of one role or of the subject, which `connector-drawn` says is not drawn. In a
view with no `edges` list, `connector-part` also warns of a connector whose end is a port of a part's type with no part
named, as it does in a view that lists it.

**Departures from UML 2.5.1:** a role binding's role is drawn as its line's label, not as an end label at the part's
end (the end labels are placed after the port names and do not see them); a binding to a port is left out (below).

### Left out

`notes/stage-5.md` §17: connector multiplicities and end names; a part's own inner structure (shown in its type's
view); a role binding to a port of the subject (`binding-ends` takes a part only); a
part's multiplicity in its corner (it is in its name); «represents» and occurrences; role bindings with several role
names; the properties of a port selected on a part (they are its class's, edited where the class's own port is drawn).
A class or component shown in the view but not its subject is drawn without its ports. `L` then a name cannot reach a
part or a port (the canvas names a member by its owner's label): `L` then an arrow, or the pointer, does. And for all
three stage 5 types: XMI, copy and paste, per-type `diff()` writers and a reader.

Hiding (definition of done, item 4): a part, a role or a port is a member and cannot be hidden. Delete deletes it from the
model, said on the hint line first; Delete on a port shown on a part deletes the connectors through that part to it.

Layout limits, measured on `examples/order-service-structure.json` and `tests/composite-stress.json`:

- The type ranks the subject's parts and collaboration uses itself (longest path over connectors and role bindings),
  then each open collaboration's roles, block after block to the right, with `gap: 64`, `rgap: 56` and `labelGaps`, port
  repair off. A pin is kept to its own block's columns.
- The example lays out clean right and down in Node, where `check()` lays it out with its estimated text widths: no crossing, `check()` finds nothing (decision 22: a port on its owner is not an overlap). In the page, which measures text in the browser's font, both views are clean on macOS Chrome too. The down view `inside-down` drew one crossing there till audit 78's second layout try for small typed views (audit 78): checkout's narrower part put its connector to `orders` left of its `charges` port, and the connector from `charges` out to `payments`, which went round `orders` on the left, crossed it. Text widths still differ between machines (cross-platform layout, docs/module-api.md). Its own two `part-type` warnings stay: `orders : OrderRepository` and `listeners : OrderListener` are typed by classes the model does not hold.
- `tests/stage5-fixtures.test.mjs` pins the stress file. Its `edge-cases` view: no crossing laid out right and one laid out down, between the connector to the shared part and a role binding (one each way till audit 78). Its generated `all` view (30 parts, 50 connectors, 20 ports on parts): no crossing either way (2 down till audit 79, which nests the lines that go round a part; 12 right and 3 down till audit 78's second layout try, 19 right before audit 77).
- Found in 5.8 and fixed in `src/uml/structure.js`: a port with no line was drawn over the end of a connector that names
  no port on the same side; it now keeps off it.

### Writers: what each shows of a composite structure diagram

Measured on `examples/order-service-structure.json` (0.22.0): `umlimator.py stills` (SVG and PNG) and `umlimator.py
pdf`. The PNG was looked at, the SVG read, the PDF's text read back (`tests/cli.py` reads its tables).

| What is drawn | SVG: `handle.toSVG()`, `umlimator.py stills` | PNG: `handle.toPNG()`, `umlimator.py stills` | PDF: `umlimator.py pdf` |
|---|---|---|---|
| The subject's box and ports, parts with their types' ports, the shared part dashed, the collaboration's dashed ellipse, the collaboration use | Yes | Yes | Yes, in vectors |
| Connectors, role bindings with their roles | Yes | Yes | Yes |
| Port names | Yes | Yes | Yes |
| The legend (connector, role binding) | No: the legend is a piece of the page | No | Yes, under the picture |
| Text | Text, in the page's font family; not embedded unless `fontCSS` is given | Pixels | Selectable text |
| Accessible names | Each part's, role's, port's and collaboration use's `aria-label` kept ("Port quotes of checkout"); the lines' `<title>` removed | None | None |
| Theme | The page's | The page's | `--theme`, light by default |
| Tables | None | None | "Elements": the subject with its ports, its parts (`name : Type [multiplicity]`, composite or shared); a collaboration use's collaboration and bindings (`publisher ← checkout`); an open collaboration's roles. "Lines" (since 0.30.0, `risks.md` R10) lists each connector and role binding, between the cards or parts its ends are drawn on, each once (audit 17). A part in a row of "Lines" is named as drawn (`checkout : CheckoutFlow [1]`, since audit 32; before that by its id, `order-service.checkout`) |

### Accessibility

Every piece has a name: "Class OrderService, 2 ports, holding 4 parts, 1 collaboration use", "Part checkout :
CheckoutFlow [1], in OrderService, 3 ports", "Port quotes of checkout", "Collaboration use orderEvents :
PublishSubscribe, binding publisher to checkout, subscriber to listeners", "Role binding from checkout to orderEvents, as
publisher". Tab reads the subject's ports, each part and its ports, the collaboration uses, each open
collaboration's roles, then the lines; the subject and an open collaboration are boxes, not Tab stops: the keyboard
reaches them through the outline of elements. Text reads at 4.5:1 and lines and outlines at 3:1 in both themes
(`tests/composite.html`, `tests/stage5.html`). Every gesture has a key (`docs/editing.md`).

### Performance (P1)

`tests/stage5-fixtures.test.mjs` on `tests/composite-stress.json`'s `all` view (30 parts, 50 connectors, 20 ports on
parts), CPU time, best of seven after a warm-up, on an Apple laptop at a load average of 3 to 8 (13 Nov 2026): a full
layout and its SVG 15 ms; a part's type changed, laid out and drawn, 9 ms; a stereotype set 10 ms; a colour (an edit
that moves nothing) 1 ms, against the 100 ms target. CI holds 1 s and prints the figures.

### Tests

`tests/composite.test.mjs` and `tests/composite.html` (the type, its rules with a passing and a failing case each, the
example under three fonts, both themes and both directions, every gesture by pointer and key, ports on parts through
`<part>-><port>`, a part's deletion taking its connectors); `tests/composite-minimal.json` and
`tests/composite-stress.json` with `tests/stage5-fixtures.test.mjs` and `tests/stage5.html` (`notes/stage-5.md` §13: two
parts of one type each with its own connector, a shared part, an untyped part, a connector through the wrong part, an
open collaboration, two collaboration uses, the subject's port with lines inside and out; P1); `tests/notation.html`
(connectors and role bindings end in nothing, role bindings dashed); `tests/cli.py`; `tests/mcp.py`.
