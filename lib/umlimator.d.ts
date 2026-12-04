// Types for lib/umlimator.js (hand-written; the module is plain JavaScript). docs/module-api.md explains the API.

/** A map model: engine/references/schema.md § Map model, plus the umlimator fields in docs/maps/model.md. Never mutated. */
export interface MapModel {
  /** 1 (or none): a map, read as always. 2: it may hold typed elements and typed views (docs/diagrams/model.md). A newer
   *  version is an error: validate() says so and migrate() throws (0.17.0). */
  schemaVersion?: number;
  title?: string;
  root?: string;
  nodes: MapNode[];
  edges?: MapEdge[];
  views: MapView[];
  /** Icons by name. From 0.26.0 a cloud view (gcp, azure, aws) reads its vendor icons here too, keyed `<pack>/<id>` with a data
   *  URL in `src` and the full service name in `name`, and Google's `gcp/` and AWS's `aws/` entries with `legal`: icons the host fetched under
   *  the vendor's terms (umlimator.py builds the table from a fetched pack; the module never fetches one). */
  icons?: Record<string, { g?: string; src?: string; dark?: boolean; name?: string; legal?: string }>;
  /** Schema version 2 (0.26.0): the label of the pinned icon pack each cloud pack's ids were chosen from, by pack
   *  (`{ gcp: '2026-11-14' }`). The module does not read it; umlimator.py check compares it with the release's pin. */
  iconPacks?: Record<string, string>;
  authors?: Record<string, { name?: string; url?: string; avatar?: string }>;
  /** What must hold: rules() lists what breaks them, the map marks it, and umlimator.py check fails on it. */
  rules?: Rule[];
  /** Narrated walk-throughs of the map (#69): handle.play(id), the standalone page's Stories menu, umlimator.py record. */
  stories?: Story[];
  /** Saved ways to look at the map (#94): handle.lens(id), the standalone page's Lenses menu and #lens=<id>. */
  lenses?: Lens[];
  /** How the map moves when it is played: speed is the author's multiplier on a tour's dot, a story step's time and the flow
   *  along lines, from 0.25 to 4 (default 1). A reader's own choice (the speed button), a host's `speed` option and the
   *  page's `#speed=` outrank it; reduced motion still stops all motion. */
  motion?: { speed?: number };
  [key: string]: unknown;
}
/** A card's shape (0.15.0). A map draws each card in one style (0.21.0; the box/c4/uml choice and `shapes` are gone):
 *  by its kind (people, browser apps, phones, terminals, queues, packages, hosts, robots, data stores, files and hooks),
 *  a rounded box where no shape says more. Each shape keeps to its card's box: the layout is the same as a box's. */
export type Shape = 'box' | 'person' | 'browser' | 'mobile' | 'cylinder' | 'pipe' | 'document' | 'hexagon' | 'robot' | 'terminal' | 'window' | 'folder' | 'node';
/** A badge: its text, and optionally a palette name for its colour (green, amber, rose, accent, violet ... : --um-<tone>). */
export type Badge = string | { text: string; tone?: string };
export interface MapNode {
  id: string; label?: string; kind?: string; sublabel?: string; badge?: string; badges?: Badge[]; edited?: boolean; icon?: string; verbs?: string[];
  /** The view this card opens. It may name a view the host has not loaded yet: the card still looks stacked, and
   *  double-click, Enter on the selected card and a click on its ⤢ badge emit `open` with that id; the map goes in once
   *  the view is in the model (the host loads it, calls update(), then setView(), or calls update() in its open handler). */
  opensView?: string;
  /** The number on the ⤢ badge of a card whose view is not loaded yet (else ⤢ alone). A loaded view's cards are counted. */
  opensCount?: number;
  /** Who owns the card (a team, say): selectors pick by it, and a lens with color 'owner' rings the card in its owner's tone. */
  owner?: string;
  /** The card's own shape (0.15.0); without it, a map draws the card by its kind. */
  shape?: Shape;
  /** Where the card sits in a view with `arrange: 'flow'` (layout by business flow, docs/diagrams/notes/layout-flow.md):
   *  without it, the diagram type's default (on a map, for a card off the main flow: a person and a public card no line comes
   *  into first, an external card last, a database, file or board card under). A view's `nodeOverrides` may set it for that
   *  view. Map views read it, and typed views whose type gives zoneOf or flowRole; a pin beats it. validate() warns on any other value, and diff() reports a
   *  change of it. */
  zone?: FlowZone;
  /** In schema version 2 (0.17.0) a node may also be a typed Element: type, parent, props, members. */
  [key: string]: unknown;
}
/** A typed element in schema version 2's envelope (docs/diagrams/model.md §1): a node, a member, a typed edge, a
 *  fragment. Nodes, edges, members and fragments share one id space; an id never contains "->". A typed edge is an
 *  Element with `from` and `to`, which may name a member. A typed view is a MapView with `diagram` (uml.class), and may
 *  have `subject`, `direction` ('right' | 'down'), `notation`, `present`, `fragments` and `timeline`. umlimator/all draws `uml.class` (0.18.0), `uml.object` and `uml.package` (0.19.0), `uml.sequence` and `uml.communication` (0.20.0), `uml.use-case`, `uml.activity`, `uml.state-machine` and `uml.interaction-overview` (0.21.0), `uml.component`, `uml.deployment` and `uml.composite-structure` (0.22.0), `uml.profile` and `uml.timing` (0.23.0), `er`, `flowchart`, `dfd`, `uml.information-flow` and C4's six views `c4.landscape`, `c4.context`, `c4.container`, `c4.component`, `c4.dynamic` and `c4.deployment` (0.24.0), `sysml.requirement`, `sysml.block-definition`, `sysml.internal-block` and `sysml.parametric` (0.25.0), `mindmap`, `gcp`, `azure` and `aws` (0.26.0), `bpmn` (0.27.0); other types draw as plain cards.
 *  From 0.19.0 the class, object and package types draw a shown package that owns something the view shows as a box holding it (`parent`), and
 *  qualify names (`sales::Order`) from the nearest shown owner, the view's `subject`, or the top. */
export interface Element {
  id: string; type: string; label?: string; parent?: string; props?: Record<string, unknown>; members?: Element[];
  [key: string]: unknown;
}
/** The class diagram's vocabulary (a view with `diagram: 'uml.class'`, drawn by umlimator/all from 0.18.0;
 *  docs/diagrams/conformance/uml-class.md). These describe what `type` and `props` hold; validate() reports what breaks the type's
 *  rules, and a field written otherwise is kept as it is. */
export type UmlClassElementType = 'uml.Class' | 'uml.Interface' | 'uml.Enumeration' | 'uml.DataType' | 'uml.PrimitiveType' | 'uml.Package' | 'uml.Comment';
export type UmlClassMemberType = 'uml.Property' | 'uml.Operation' | 'uml.EnumerationLiteral';
/** From the client to the supplier: a generalization from the specific to the general, a realization to the interface,
 *  a comment link from the comment. */
export type UmlClassLineType = 'uml.Association' | 'uml.Generalization' | 'uml.InterfaceRealization' | 'uml.Dependency' | 'uml.CommentLink';
export type UmlVisibility = 'public' | 'private' | 'protected' | 'package';
/** A classifier's or a package's props. Stereotypes are drawn «in guillemets»; any UML element or line may have them.
 *  associationClass: on a uml.Class, the id of the uml.Association it is the association class of, drawn joined to
 *  the middle of the association's line by a dashed line. */
export interface UmlClassifierProps { isAbstract?: boolean; stereotypes?: string[]; associationClass?: string; [key: string]: unknown }
/** An attribute's props: its UML text `+ {static} /total: Money [1] = 0` as fields. Types and defaults are text. */
export interface UmlPropertyProps { visibility?: UmlVisibility; valueType?: string; multiplicity?: string; default?: string; isStatic?: boolean; isDerived?: boolean; stereotypes?: string[]; [key: string]: unknown }
/** An operation's props: `+ {static} place(at: Date, in qty: Int): Order` as fields. */
export interface UmlOperationProps {
  visibility?: UmlVisibility; parameters?: { name: string; valueType?: string; direction?: 'in' | 'out' | 'inout' | 'return' }[];
  returnType?: string; isStatic?: boolean; isAbstract?: boolean; stereotypes?: string[]; [key: string]: unknown;
}
/** One end of an association. A multiplicity is 1, *, n..m or n..*, kept as written; a composite end's is at most 1. */
export interface UmlAssociationEnd { role?: string; multiplicity?: string; aggregation?: 'none' | 'shared' | 'composite'; navigable?: boolean }
/** A line's props: an association's two ends, and stereotypes («use» on a dependency). */
export interface UmlLineProps { ends?: { from?: UmlAssociationEnd; to?: UmlAssociationEnd }; stereotypes?: string[]; [key: string]: unknown }
/** The object diagram's vocabulary (a view with `diagram: 'uml.object'`, umlimator/all from 0.19.0;
 *  docs/diagrams/conformance/uml-object.md). An instance with no `label` is anonymous (drawn `: Order`); a slot's `label` is the
 *  feature it gives a value. A classifier node an object view shows is drawn as in a class view. */
export type UmlObjectElementType = 'uml.InstanceSpecification' | 'uml.Package' | 'uml.Comment';
export type UmlObjectMemberType = 'uml.Slot';
export type UmlObjectLineType = 'uml.Link' | 'uml.CommentLink';
/** An instance's props: its classifier by name or qualified name, as text (docs/diagrams/risks.md M8). */
export interface UmlInstanceProps { classifier?: string; stereotypes?: string[]; [key: string]: unknown }
/** A slot's props: its value as text; with none, the slot is drawn by its feature alone. */
export interface UmlSlotProps { value?: string; [key: string]: unknown }
/** A link's props: the association it is an instance of, by name, and the roles at its ends. */
export interface UmlLinkProps { association?: string; ends?: { from?: { role?: string }; to?: { role?: string } }; stereotypes?: string[]; [key: string]: unknown }
/** The package diagram's vocabulary (a view with `diagram: 'uml.package'`, umlimator/all from 0.19.0;
 *  docs/diagrams/conformance/uml-package.md): packages and the class diagram's classifiers, drawn by their names. An import or
 *  a merge runs from the importing or merging package. */
export type UmlPackageElementType = 'uml.Package' | 'uml.Class' | 'uml.Interface' | 'uml.Enumeration' | 'uml.DataType' | 'uml.PrimitiveType' | 'uml.Comment';
export type UmlPackageLineType = 'uml.PackageImport' | 'uml.PackageMerge' | 'uml.Dependency' | 'uml.CommentLink';
/** A package import's props: public (the default) is drawn «import», private «access». */
export interface UmlPackageImportProps { visibility?: 'public' | 'private'; stereotypes?: string[]; [key: string]: unknown }
/** What a typed view shows of one element, in its `present` by the element's id: compartments (or ER entity sections)
 *  not drawn, divider and all, and at most `rows` rows in each, then "+k more". `collapsed` names the compartments or
 *  sections by diagram type: class, package and object classifiers ('attributes', 'operations', 'literals'), instances
 *  ('slots'), states ('activities'), profiled elements ('members' and applied stereotype tag compartments `'«name»'`),
 *  ER entities ('keys', 'columns'), SysML requirements ('requirement'), and SysML blocks ('quantity', 'parts',
 *  'references', 'values', 'constraints', 'operations', 'ports', 'flow properties', 'parameters', 'other members'). */
export interface UmlPresent {
  collapsed?: ('attributes' | 'operations' | 'literals' | 'activities' | 'keys' | 'columns' | 'slots' | 'requirement'
    | 'quantity' | 'parts' | 'references' | 'values' | 'constraints' | 'ports' | 'flow properties' | 'parameters'
    | 'other members' | 'members' | `«${string}»`)[];
  rows?: number;
}
/** The sequence diagram's vocabulary (a view with `diagram: 'uml.sequence'`, umlimator/all from 0.20.0;
 *  docs/diagrams/conformance/uml-sequence.md). Lifelines are model nodes the view lists in `nodeIds`, left to right. Messages and
 *  interaction uses are inline in the view's `edges`, in time order; a fragment's content is one run there, operand by
 *  operand. Combined fragments are in the view's `fragments`, each with its operands as `members`; an occurrence's or a
 *  fragment's `parent` is the operand that holds it. Activations and message numbers are derived, never stored. */
export type UmlSequenceElementType = 'uml.Lifeline' | 'uml.InteractionUse' | 'uml.CombinedFragment';
export type UmlSequenceMemberType = 'uml.InteractionOperand';
export type UmlSequenceLineType = 'uml.Message';
/** A lifeline's props: what it represents, by name, as text (drawn `name : Type`); stereotype `actor` draws «actor». */
export interface UmlLifelineProps { represents?: string; stereotypes?: string[]; [key: string]: unknown }
/** A message's kind: a call (filled arrow, the default), async (open arrow), reply (dashed, open), create (dashed, open;
 *  the receiver's head is lowered to it) or delete (the receiver's stem ends in a cross). */
export type UmlMessageSort = 'call' | 'async' | 'reply' | 'create' | 'delete';
/** A message's props: its sort; a reply's `replyTo`, the id of the earlier call it answers. */
export interface UmlMessageProps { sort?: UmlMessageSort; replyTo?: string; stereotypes?: string[]; [key: string]: unknown }
/** An interaction use's props: the lifelines it covers (next to each other in `nodeIds`), and the view it refers to. */
export interface UmlInteractionUseProps { covers?: string[]; refersTo?: string; [key: string]: unknown }
/** A combined fragment's operator; any other is drawn by its name, with a warning. opt, loop and break have one operand,
 *  whose `label` is its guard. */
export type UmlInteractionOperator = 'alt' | 'opt' | 'loop' | 'par' | 'break';
export interface UmlCombinedFragmentProps { operator?: UmlInteractionOperator; [key: string]: unknown }
/** The communication diagram's vocabulary (a view with `diagram: 'uml.communication'`, umlimator/all from 0.20.0;
 *  docs/diagrams/conformance/uml-communication.md): lifelines; connectors and messages are model edges the view's `edges` lists,
 *  connectors first. Only the messages' order means anything; their numbers (1, 1.1, 1.1.2) are derived. A message's
 *  props are UmlMessageProps; a message needs a connector between its two lifelines. */
export type UmlCommunicationElementType = 'uml.Lifeline';
export type UmlCommunicationLineType = 'uml.Connector' | 'uml.Message';
/** The use case diagram's vocabulary (a view with `diagram: 'uml.use-case'`, umlimator/all from 0.21.0;
 *  docs/diagrams/conformance/uml-use-case.md). A use case's `parent` is a subject (drawn as a box holding it) or a package. An
 *  extend runs from the extending use case to the one it extends; an include from the including one. */
export type UmlUseCaseElementType = 'uml.Actor' | 'uml.UseCase' | 'uml.Subject' | 'uml.Comment';
export type UmlUseCaseMemberType = 'uml.ExtensionPoint';
export type UmlUseCaseLineType = 'uml.Association' | 'uml.Include' | 'uml.Extend' | 'uml.Generalization' | 'uml.CommentLink';
/** An extend's props: the ids of the extended use case's extension points (one at least), and its condition, as text. */
export interface UmlExtendProps { extensionPoints?: string[]; condition?: string; stereotypes?: string[]; [key: string]: unknown }
/** The activity diagram's vocabulary (a view with `diagram: 'uml.activity'`, umlimator/all from 0.21.0;
 *  docs/diagrams/conformance/uml-activity.md). A node's `parent` is its partition, drawn as a lane; a partition's is the
 *  partition it is nested in. A call behaviour action's `opensView` names an activity view. */
export type UmlActivityElementType = 'uml.InitialNode' | 'uml.ActivityFinalNode' | 'uml.FlowFinalNode' | 'uml.Action' | 'uml.CallBehaviorAction'
  | 'uml.SendSignalAction' | 'uml.AcceptEventAction' | 'uml.DecisionNode' | 'uml.MergeNode' | 'uml.ForkNode' | 'uml.JoinNode'
  | 'uml.ObjectNode' | 'uml.DataStoreNode' | 'uml.ActivityPartition' | 'uml.Comment';
export type UmlActivityLineType = 'uml.ControlFlow' | 'uml.ObjectFlow' | 'uml.CommentLink';
/** A flow's props (activity and interaction overview): its guard, as text, drawn `name [guard]`; its label is its name. */
export interface UmlFlowProps { guard?: string; stereotypes?: string[]; [key: string]: unknown }
/** The state machine diagram's vocabulary (a view with `diagram: 'uml.state-machine'`, umlimator/all from 0.21.0;
 *  docs/diagrams/conformance/uml-state-machine.md). A substate's or pseudostate's `parent` is a state, or a region (a member) of
 *  one; a state with shown substates is drawn as a box, each region that holds something shown as a box inside it. */
export type UmlStateMachineElementType = 'uml.State' | 'uml.Pseudostate' | 'uml.FinalState' | 'uml.Comment';
export type UmlStateMachineMemberType = 'uml.Region' | 'uml.InternalTransition';
export type UmlStateMachineLineType = 'uml.Transition' | 'uml.CommentLink';
export interface UmlStateProps { entry?: string; do?: string; exit?: string; stereotypes?: string[]; [key: string]: unknown }
export type UmlPseudostateKind = 'initial' | 'choice' | 'junction' | 'fork' | 'join' | 'shallowHistory' | 'deepHistory' | 'terminate';
export interface UmlPseudostateProps { kind?: UmlPseudostateKind; stereotypes?: string[]; [key: string]: unknown }
/** A transition's or an internal transition's props, each text, drawn `trigger [guard] / effect`. */
export interface UmlTransitionProps { trigger?: string; guard?: string; effect?: string; stereotypes?: string[]; [key: string]: unknown }
/** The interaction overview diagram's vocabulary (a view with `diagram: 'uml.interaction-overview'`, umlimator/all from
 *  0.21.0; docs/diagrams/conformance/uml-interaction-overview.md): the activity's control nodes and flows (UmlFlowProps), and
 *  interaction uses (drawn `ref`) and inline interactions (drawn `sd` with their content), whose `opensView` names a
 *  `uml.sequence` view of the same model. */
export type UmlInteractionOverviewElementType = 'uml.InitialNode' | 'uml.ActivityFinalNode' | 'uml.FlowFinalNode' | 'uml.DecisionNode'
  | 'uml.MergeNode' | 'uml.ForkNode' | 'uml.JoinNode' | 'uml.InteractionUse' | 'uml.Interaction' | 'uml.Comment';
export type UmlInteractionOverviewLineType = 'uml.ControlFlow' | 'uml.CommentLink';
/** The component diagram's vocabulary (a view with `diagram: 'uml.component'`, umlimator/all from 0.22.0;
 *  docs/diagrams/conformance/uml-component.md). A component's `parent` is a component (drawn nested, a box) or a package; its
 *  ports (a class's too) are members, drawn on its border. A provided interface is always an `uml.Interface` node, joined
 *  to its provider (a component, a class or a port) by a realization and to its requirers by usages; `present.<id>.as:
 *  'ball'` draws it as a ball, a usage to it ending in a socket. */
export type UmlComponentElementType = 'uml.Component' | 'uml.Interface' | 'uml.Artifact' | 'uml.Package' | 'uml.Comment';
export type UmlComponentMemberType = 'uml.Port';
export type UmlComponentLineType = 'uml.InterfaceRealization' | 'uml.ComponentRealization' | 'uml.Usage' | 'uml.Connector' | 'uml.Dependency'
  | 'uml.Manifestation' | 'uml.CommentLink';
/** A port's props: its type, drawn `name : Type` beside it. */
export interface UmlPortProps { valueType?: string; stereotypes?: string[]; [key: string]: unknown }
/** A connector's props: in a component view its kind (an assembly when left out); in a composite structure view, an end
 *  through a part (UML's partWithPort): `ends.from.part` or `ends.to.part` names the part, `from` or `to` the port of its type. */
export interface UmlConnectorProps { kind?: 'assembly' | 'delegation'; ends?: { from?: { part?: string }; to?: { part?: string } }; stereotypes?: string[]; [key: string]: unknown }
/** What a component or composite structure view shows of one element, beside UmlPresent: an interface as a ball; a port's
 *  side; on a part, each of its type's ports' sides. */
export interface UmlStructurePresent { as?: 'ball'; side?: 'left' | 'right' | 'top' | 'bottom'; ports?: Record<string, { side?: 'left' | 'right' | 'top' | 'bottom' }> }
/** The deployment diagram's vocabulary (a view with `diagram: 'uml.deployment'`, umlimator/all from 0.22.0;
 *  docs/diagrams/conformance/uml-deployment.md). A node, device or execution environment that holds something shown is a box drawn
 *  as a cube; an artifact or deployment specification whose `parent` is one is deployed on it, a `uml.Deployment` line
 *  from it to one is the other form. */
export type UmlDeploymentElementType = 'uml.Node' | 'uml.Device' | 'uml.ExecutionEnvironment' | 'uml.Artifact' | 'uml.DeploymentSpecification'
  | 'uml.Component' | 'uml.Comment';
export type UmlDeploymentLineType = 'uml.Deployment' | 'uml.Manifestation' | 'uml.CommunicationPath' | 'uml.Dependency' | 'uml.CommentLink';
/** The composite structure diagram's vocabulary (a view with `diagram: 'uml.composite-structure'`, umlimator/all from
 *  0.22.0; docs/diagrams/conformance/uml-composite-structure.md). The view's `subject` (a class, component or collaboration, listed
 *  in `nodeIds`) is drawn as a box holding its parts (`uml.Property` members) and collaboration uses (`parent` the
 *  subject); a part shows the ports of the class or component its `valueType` names by label, each drawn under the id
 *  `<part>-><port>`. An open collaboration (listed in `nodeIds`) is a dashed ellipse round its roles. A role binding runs
 *  from a part to a collaboration use, its `label` the role. */
export type UmlCompositeStructureElementType = 'uml.Class' | 'uml.Component' | 'uml.Collaboration' | 'uml.CollaborationUse' | 'uml.Comment';
export type UmlCompositeStructureMemberType = 'uml.Property' | 'uml.Port';
export type UmlCompositeStructureLineType = 'uml.Connector' | 'uml.RoleBinding' | 'uml.CommentLink';
/** A part's (or role's) props: the class or component it is, by label; its multiplicity; shared parts are drawn dashed. */
export interface UmlPartProps { valueType?: string; multiplicity?: string; aggregation?: 'composite' | 'shared'; stereotypes?: string[]; [key: string]: unknown }
/** A collaboration use's props: the collaboration it uses, by label. */
export interface UmlCollaborationUseProps { collaboration?: string; stereotypes?: string[]; [key: string]: unknown }
/** Any UML element's tagged values (0.23.0): by stereotype (as written in `stereotypes`, `Profile::name` when qualified, or
 *  a required stereotype's name), then by tag name, each value as text. Checked against the profiles applied to the
 *  element's packages (docs/diagrams/conformance/uml-profile.md); edited in the properties panel on every typed view. */
export type UmlTags = Record<string, Record<string, string>>;
/** The props any UML element may hold from 0.23.0: its stereotypes (a name, or `Profile::name`) and their tags. */
export interface UmlStereotypedProps { stereotypes?: string[]; tags?: UmlTags; [key: string]: unknown }
/** The profile diagram's vocabulary (a view with `diagram: 'uml.profile'`, umlimator/all from 0.23.0;
 *  docs/diagrams/conformance/uml-profile.md). A stereotype's and a metaclass reference's `parent` is a profile; an enumeration's
 *  (a tag's type) may be. A metaclass reference's `label` names a UML metaclass (Class, Property, Classifier, …). A
 *  stereotype's tag definitions are `uml.Property` members (`name : Type [multiplicity] = default`). Any element that
 *  applies a stereotype may be shown, with a compartment of tags for each stereotype it has. */
export type UmlProfileElementType = 'uml.Profile' | 'uml.Stereotype' | 'uml.MetaclassReference' | 'uml.Enumeration' | 'uml.Package' | 'uml.Comment';
export type UmlProfileMemberType = 'uml.Property' | 'uml.EnumerationLiteral';
/** An extension from a stereotype to a metaclass reference; a profile application from a package to a profile; a
 *  generalization between stereotypes. */
export type UmlProfileLineType = 'uml.Extension' | 'uml.ProfileApplication' | 'uml.Generalization' | 'uml.CommentLink';
/** A stereotype's props: abstract (applied through a specialization). */
export interface UmlStereotypeProps { isAbstract?: boolean; [key: string]: unknown }
/** An extension's props: required (the stereotype is applied to every element of the metaclass in its profile's scope). */
export interface UmlExtensionProps { isRequired?: boolean; [key: string]: unknown }
/** The timing diagram's vocabulary (a view with `diagram: 'uml.timing'`, umlimator/all from 0.23.0;
 *  docs/diagrams/conformance/uml-timing.md). Lifelines are model nodes the view lists in `nodeIds`, top to bottom; messages are inline
 *  in the view's `edges`; changes and constraints are in its `timeline`. `present.<lifeline>.as: 'values'` draws a value
 *  lifeline. The scale is derived, never stored. */
export type UmlTimingElementType = 'uml.Lifeline';
export type UmlTimingLineType = 'uml.Message';
/** A timing lifeline's props: what it represents, and its states, top to bottom (ignored by the sequence and
 *  communication types). */
export interface UmlTimingLifelineProps { represents?: string; states?: string[]; stereotypes?: string[]; [key: string]: unknown }
/** A timing message's props: a sort of call, async or reply, when it is sent and received, in the view's unit, and its
 *  stereotypes, drawn «name» before its label. */
export interface UmlTimingMessageProps { sort?: 'call' | 'async' | 'reply'; replyTo?: string; sentAt?: number; receivedAt?: number; stereotypes?: string[]; [key: string]: unknown }
/** A change of state on a lifeline at a time; an element of the model's id space, drawn by `at`. */
export interface UmlTimingChange { id: string; lifeline: string; at: number; state: string }
/** A duration constraint from one change to a later one, or a time constraint on one change. */
export interface UmlTimingConstraint { id: string; type: 'uml.DurationConstraint' | 'uml.TimeConstraint'; from: string; to?: string; label?: string }
/** A timing view's `timeline`: the ruler's unit (optional), its changes in any order, its constraints. */
export interface UmlTimeline { unit?: string; changes?: UmlTimingChange[]; constraints?: UmlTimingConstraint[] }
/** What a timing view shows of a lifeline, in its `present`: drawn as a value lifeline. */
export interface UmlTimingPresent { as?: 'values' }
/** The entity-relationship diagram's vocabulary (a view with `diagram: 'er'`, umlimator/all from 0.24.0;
 *  docs/diagrams/conformance/er.md). An entity's columns are `er.Column` members, each read and printed as one row,
 *  `name type [PK] [FK table.column] [UK] [NULL]`. A relationship runs from the referenced entity to the referring one. The
 *  view's `notation` is `crowsfoot` (the default) or `idef1x`, a repaint on one geometry. */
export type ErElementType = 'er.Entity' | 'uml.Comment';
export type ErMemberType = 'er.Column';
export type ErLineType = 'er.Relationship' | 'uml.CommentLink';
/** A column's props; `references` names a column id (a declared reference, dropped when that column is deleted). */
export interface ErColumnProps { dataType?: string; primaryKey?: boolean; foreignKey?: boolean; references?: string; nullable?: boolean; unique?: boolean; [key: string]: unknown }
/** A relationship's props: identifying (solid) or not (dashed), and each end's multiplicity (1, 0..1, 1..*, 0..*; other bounds, such as 2..5 or 3, drawn as the nearest of the four with their text). */
export interface ErRelationshipProps { identifying?: boolean; ends?: { from?: { multiplicity?: string }; to?: { multiplicity?: string } }; [key: string]: unknown }
/** The flowchart's vocabulary (a view with `diagram: 'flowchart'`, umlimator/all from 0.24.0; docs/diagrams/conformance/flowchart.md).
 *  A decision's exits are labelled flows; a connector with flows in and out is a junction. Laid out down by default. */
export type FlowchartElementType = 'flow.Terminator' | 'flow.Process' | 'flow.Decision' | 'flow.InputOutput' | 'flow.PredefinedProcess' | 'flow.Document'
  | 'flow.Database' | 'flow.ManualInput' | 'flow.Delay' | 'flow.Connector' | 'uml.Comment';
export type FlowchartLineType = 'flow.Flow' | 'uml.CommentLink';
/** The data flow diagram's vocabulary (a view with `diagram: 'dfd'`, umlimator/all from 0.24.0; docs/diagrams/conformance/dfd.md).
 *  A process's `opensView` names its level, a `dfd` view whose `parent` is the view the process is on; numbers are stored
 *  and checked under their parent's. The view's `notation` is `yourdon` (the default) or `gane-sarson`, a repaint. */
export type DfdElementType = 'dfd.Process' | 'dfd.DataStore' | 'dfd.ExternalEntity' | 'uml.Comment';
export type DfdLineType = 'dfd.DataFlow' | 'uml.CommentLink';
/** A process's or a store's props: its number (1, 1.2, D1). */
export interface DfdNumberProps { number?: string; [key: string]: unknown }
/** The information flow diagram's vocabulary (a view with `diagram: 'uml.information-flow'`, umlimator/all from 0.24.0;
 *  docs/diagrams/conformance/uml-information-flow.md). A flow is a dashed «flow» line labelled with what it conveys. */
export type UmlInformationFlowElementType = 'uml.Class' | 'uml.Interface' | 'uml.Component' | 'uml.Actor' | 'uml.InformationItem' | 'uml.Comment';
export type UmlInformationFlowLineType = 'uml.InformationFlow' | 'uml.CommentLink';
/** An information flow's props: the ids of the information items or classifiers it conveys (a declared reference: a
 *  deleted id is dropped). Its `label`, when given, is its name, drawn before what it conveys. */
export interface UmlInformationFlowProps { conveyed?: string[]; [key: string]: unknown }
/** C4's vocabulary (views with `diagram` one of `c4.landscape`, `c4.context`, `c4.container`, `c4.component`, `c4.dynamic`
 *  and `c4.deployment`, umlimator/all from 0.24.0; docs/diagrams/conformance/c4.md). Ownership is `parent`: a container's is a software
 *  system, a component's a container, a deployment node's a deployment node or none, an instance's a deployment node. A
 *  view's `subject` is drawn as a boundary when `nodeIds` lists it; a dynamic view's `edges` are relationship ids, each once,
 *  in time order, numbered when drawn. A relationship whose end a view does not show is drawn between the nearest shown
 *  owners (an implied line, never stored or edited). */
export type C4ViewType = 'c4.landscape' | 'c4.context' | 'c4.container' | 'c4.component' | 'c4.dynamic' | 'c4.deployment';
export type C4ElementType = 'c4.Person' | 'c4.SoftwareSystem' | 'c4.Container' | 'c4.Component' | 'c4.DeploymentNode' | 'c4.ContainerInstance' | 'uml.Comment';
export type C4LineType = 'c4.Relationship' | 'uml.CommentLink';
/** A C4 element's props; `shape` names one of the map's card shapes (a person is `person` and every other element `box`
 *  without it); an instance's `container` is a declared reference (deleting the container deletes its instances). */
export interface C4ElementProps { description?: string; technology?: string; external?: boolean;
  shape?: 'person' | 'robot' | 'browser' | 'window' | 'terminal' | 'mobile' | 'cylinder' | 'pipe' | 'folder' | 'document' | 'hexagon' | 'box'; container?: string; [key: string]: unknown }
/** A C4 relationship's props: its technology (its `label` is its description). */
export interface C4RelationshipProps { technology?: string; [key: string]: unknown }
/** SysML v1.7's vocabulary (views with `diagram` one of `sysml.requirement`, `sysml.block-definition`,
 *  `sysml.internal-block` and `sysml.parametric`, umlimator/all from 0.25.0; docs/diagrams/conformance/sysml-*.md). Every SysML view
 *  is drawn in a frame whose header names the view's `subject`: a package (requirement, block definition), a block
 *  (internal block, parametric) or a constraint block (parametric); with none, `[Model]` and the model's title. A
 *  requirement's owner (`parent`) is a requirement or a package; containment between requirements is drawn as a crosshair
 *  line, never stored. An internal block or parametric view draws its subject's members inside the subject's frame. */
export type SysmlViewType = 'sysml.requirement' | 'sysml.block-definition' | 'sysml.internal-block' | 'sysml.parametric';
export type SysmlElementType = 'sysml.Requirement' | 'sysml.TestCase' | 'sysml.Block' | 'sysml.InterfaceBlock' | 'sysml.ConstraintBlock' | 'sysml.ValueType'
  | 'uml.Package' | 'uml.Comment';
export type SysmlMemberType = 'sysml.PartProperty' | 'sysml.ReferenceProperty' | 'sysml.ValueProperty' | 'sysml.ConstraintProperty' | 'sysml.Port'
  | 'sysml.FlowProperty' | 'sysml.ConstraintParameter' | 'uml.Operation';
/** Each runs from the client to the supplier; on a block definition view the class diagram's lines. */
export type SysmlLineType = 'sysml.DeriveReqt' | 'sysml.Satisfy' | 'sysml.Verify' | 'sysml.Refine' | 'sysml.Trace' | 'sysml.Copy'
  | 'sysml.Connector' | 'sysml.BindingConnector' | 'uml.Association' | 'uml.Generalization' | 'uml.Dependency' | 'uml.CommentLink';
/** A requirement's props: its id and text (wrapped whole; a view's `present.<id>.rows` caps it), and SysML's non-normative
 *  risk and verify method. Mermaid's requirement kinds (functionalRequirement, …) are `stereotypes`. */
export interface SysmlRequirementProps { reqId?: string; text?: string; risk?: 'low' | 'medium' | 'high';
  verifyMethod?: 'analysis' | 'inspection' | 'test' | 'demonstration'; stereotypes?: string[]; [key: string]: unknown }
/** A constraint block's expression, as text; a value type's unit and quantity kind. */
export interface SysmlClassifierProps { constraint?: string; unit?: string; quantityKind?: string; [key: string]: unknown }
/** A port's kind (none: a plain port) and type; `~` before the type conjugates it. A flow property's direction. */
export interface SysmlPortProps { kind?: 'proxy' | 'full'; valueType?: string; [key: string]: unknown }
export interface SysmlFlowPropertyProps { direction?: 'in' | 'out' | 'inout'; valueType?: string; [key: string]: unknown }
/** A connector's item flow: the item's name is its label, a filled triangle points the way it flows. */
export interface SysmlItemFlow { item: string; direction: 'from-to' | 'to-from' }
/** A connector's or binding's props: an end through a part or constraint property (`ends.to.part`), and an item flow. */
export interface SysmlConnectorProps { ends?: { from?: { part?: string }; to?: { part?: string } }; itemFlow?: SysmlItemFlow; [key: string]: unknown }
/** The mindmap (a view with `diagram: 'mindmap'`, umlimator/all from 0.26.0; docs/diagrams/conformance/mindmap.md): topics only, the
 *  tree by `parent`, children in the view's `nodeIds` order; a first-level topic's half in `present.<id>.side`. No lines. */
export type MindmapElementType = 'mindmap.Topic';
/** Google Cloud, Azure and AWS architecture diagrams (views with `diagram: 'gcp'`, `'azure'` or `'aws'`, umlimator/all from
 *  0.26.0; docs/diagrams/conformance/gcp.md, azure.md, aws.md): groups own what they hold by `parent`; a service's icon is drawn from the host's
 *  `icons` table at `<pack>/<props.icon>`, else as a glyph with its full name. */
export type GcpElementType = 'gcp.Zone' | 'gcp.Product' | 'gcp.User';
export type GcpLineType = 'gcp.Path';
export type AzureElementType = 'azure.Group' | 'azure.Service';
export type AzureLineType = 'azure.Connector';
export type AwsElementType = 'aws.Group' | 'aws.Service' | 'aws.Resource';
export type AwsLineType = 'aws.Connection';
/** A cloud element's props: a group's kind (`zoneType` on gcp.Zone, `groupType` on azure.Group and aws.Group) and a service's icon id,
 *  the pinned pack's own (`Cloud-Run`, `Front-Door-and-CDN-Profiles`). */
export interface CloudElementProps {
  zoneType?: 'project' | 'region' | 'zone' | 'network' | 'subnetwork' | 'generic';
  groupType?: 'subscription' | 'resource-group' | 'region' | 'virtual-network' | 'subnet' | 'generic'
    | 'cloud' | 'account' | 'availability-zone' | 'vpc' | 'public-subnet' | 'private-subnet' | 'security-group';
  icon?: string; [key: string]: unknown }
/** BPMN's vocabulary (a view with `diagram: 'bpmn'`, umlimator/all from 0.27.0; docs/diagrams/conformance/bpmn.md): Table 2.1 of
 *  BPMN 2.0.2 and six extras. A pool (`bpmn.Participant`) owns its lanes as members (`bpmn.Lane`, a lane's `parent` another
 *  lane of its pool); a flow node's `parent` is its innermost lane, its pool, its sub-process or none. A sub-process is drawn
 *  expanded when the view lists something it holds, else collapsed, opening its `opensView`. A boundary event sits on the
 *  border of the activity `props.attachedTo` names. A sequence flow stays in one pool and one level; a message flow joins
 *  two pools; the kind is picked by the ends when a line is drawn. */
export type BpmnElementType = 'bpmn.Participant' | 'bpmn.Task' | 'bpmn.SubProcess' | 'bpmn.CallActivity' | 'bpmn.StartEvent' | 'bpmn.EndEvent'
  | 'bpmn.IntermediateCatchEvent' | 'bpmn.IntermediateThrowEvent' | 'bpmn.BoundaryEvent' | 'bpmn.ExclusiveGateway' | 'bpmn.ParallelGateway'
  | 'bpmn.DataObject' | 'bpmn.DataStoreReference' | 'bpmn.TextAnnotation' | 'bpmn.Group';
export type BpmnMemberType = 'bpmn.Lane';
export type BpmnLineType = 'bpmn.SequenceFlow' | 'bpmn.MessageFlow' | 'bpmn.Association' | 'bpmn.DataAssociation';
/** A BPMN element's props. `definition` by kind: a start event `none`, `message` or `timer`; an end event `none`, `message`
 *  or `terminate`; an intermediate catch event `message` or `timer`; an intermediate throw event `none` or `message`; a
 *  boundary event `message` or `timer`. `attachedTo` and `categoryValueRef` are declared references (deleting the activity
 *  deletes its boundary events; a deleted group is dropped). `default`: on an exclusive gateway or an activity,
 *  the id of its default flow, one of its sequence flows out with no condition, the one taken when no other condition holds;
 *  drawn with a slash near its source and followed by the main flow and storyFromFlow; a deleted flow is dropped. */
export interface BpmnElementProps { documentation?: string; processRef?: string; taskType?: 'none' | 'user' | 'service';
  definition?: 'none' | 'message' | 'timer' | 'terminate'; attachedTo?: string; cancelActivity?: boolean; calledElement?: string;
  dataStoreRef?: string; categoryValueRef?: string[]; default?: string; [key: string]: unknown }
/** A BPMN line's props: an association's direction (its open arrowheads). A flow's `label` is its name. */
export interface BpmnLineProps { documentation?: string; direction?: 'none' | 'one' | 'both'; [key: string]: unknown }
/** What a line means, drawn as its colour: calls (the default), feeds (hands work on), triggers (suggests, offers, fires),
 *  state (reads or writes a file, board or config: a thinner line, a muted label, no flow) and guard (a hook steps in).
 *  Colours are --um-w-<kind>. An edge's `style` (emphasis, dashed, security) wins over its kind's colour. */
export type WireKind = 'calls' | 'feeds' | 'triggers' | 'state' | 'guard';
/** from / to: a card's id, or a container's id in the view (the line ends on its box's border). */
export interface MapEdge {
  id?: string; from: string; to: string; label?: string; edited?: boolean;
  /** The line's kind (default calls). A line that stands for several edges (A→B and B→A, parallel edges) takes the first
   *  kind they name, in model order. Nothing is guessed from the label unless the view has `kindsFromLabels`. */
  kind?: WireKind;
  /** How much the line stands for: 1 (the default), 2 or 3. Every line is drawn at one width at rest; a line of weight 2 or 3
   *  shows its width and a larger arrowhead on hover, selection and keyboard focus (its card selected, or the line focused),
   *  and its title and accessible name say its `what` (as plain words, its first sentence), else "weight 2 of 3". The host
   *  picks the bucket (say under 10, under 100, 100 or more relations); anything else is 1. A line that stands for several
   *  edges takes the largest. */
  weight?: 1 | 2 | 3;
  /** The details panel's text. Markdown: `code`, **bold**, [links](https://…), blank-line paragraphs, - bullets. A weighted
   *  line's tooltip and accessible name say it as plain words, its first sentence only. */
  what?: string;
  /** When the line is used, in its tooltip. */
  when?: string;
  /** Its place in the order things happen, drawn in a circle on the line before its label, as a numbered view draws its
   *  steps, in any view: 2, 2.1 for a step within step 2, or text of up to 3 characters such as "2a" (a pill for 2 or 3
   *  characters). The line's name and title say it as written ("Step 2a: …"); in order, 2 < 2a < 2b < 3. A numbered view
   *  (`render: 'sequence'`) numbers its lines in run order instead. A line that stands for several edges shows the first
   *  one's step (a view's `keepPairs` draws each edge as its own line). A step on a model edge shows in every view that
   *  draws the edge; a view's own edge numbers it in that view only. */
  step?: number | string;
  /** A second, smaller line under the label (a technology, say), placed with it and counted in the room left for labels.
   *  Shown only with a label. A line that stands for several edges shows each of their sublabels, joined by " / ". */
  sublabel?: string;
  /** A style that wins over the kind's colour: emphasis (green), added (green, flowing), dashed or async (violet),
   *  security (rose, dashed), removed (rose, dashed, faded) or faded (its kind's colour, faint, with no flow). */
  style?: 'emphasis' | 'added' | 'dashed' | 'async' | 'security' | 'removed' | 'faded';
  /** A change mark, written in lower case and only as text: added (or new) draws the line green and flowing, removed
   *  rose and dashed, with no `style` needed, a wire `kind` or not (a `style` set wins); changed (or modified) gets the
   *  edited dot. diff() sets the matching `style` too, and marks a changed line `edited`. validate() warns on any other
   *  value, which draws unmarked, and on one in another letter case, which the renderer draws as its lower-case word. */
  change?: 'added' | 'new' | 'removed' | 'changed' | 'modified';
  /** What drift() found: undrawn (traffic ran on it, nobody drew it) or idle (drawn, carried nothing). */
  drift?: 'undrawn' | 'idle';
  /** Budgets (#95), which critical() sums along a path: how long the call takes, in ms, and what it costs, in any unit.
   *  Not drawn. */
  latency?: number;
  cost?: number;
  /** The side of its card the line leaves from and the side it enters (a fix for a crossing or a detour); validate()
   *  warns about any other value, which is ignored. */
  fromSide?: 'top' | 'bottom' | 'left' | 'right';
  toSide?: 'top' | 'bottom' | 'left' | 'right';
  /** The line's part in a view with `arrange: 'flow'` (layout by business flow): without it, from the line's kind. A typed
   *  line takes it too. Map views read it, and typed views whose type gives zoneOf or flowRole: a 'dep' line (or a state or guard line with no flow) ranks nothing, and is
   *  routed after the flow lines; 'main' lines are the main flow, which holds one straight row, across a view's boxes too (with
   *  none marked, the stepped lines chained in step order, else the longest path of flow lines). validate() warns on any
   *  other value, and in an arranged view on main-flow lines that are not one path (a card with two main lines out or in, a
   *  main line that closes a loop) and on steps that break into chains; diff() reports a change of it. */
  flow?: FlowRole;
  [key: string]: unknown;
}
/** A line's part in a flow (docs/diagrams/notes/layout-flow.md section 3): on the main flow, a flow line off it, or a
 *  dependency line that ranks nothing. */
export type FlowRole = 'main' | 'branch' | 'dep';
/** Where a card sits in an arranged view: a column before the flow, in it, a column after it, or a band of rows under it. */
export type FlowZone = 'first' | 'flow' | 'last' | 'under';
export interface MapView {
  id: string; parent?: string | null; title?: string; nodeIds: string[];
  /** Model line ids or lines of its own; in a sequence view (0.20.0) its messages and interaction uses (Elements), in time order. */
  edges?: (string | MapEdge | Element)[]; layout?: Record<string, [number, number]>; repair?: boolean;
  /** Cards 80 px tall that show their sub-line and then their chips (`verbs`) on a third line. Default: 64 px, and a card's
   *  chips take its sub-line's place. A script card (no kind) shows no sub-line either way. */
  subAndChips?: boolean;
  /** Guess a line's kind from the words of its label ("reads" is state, "triggers" is triggers ...) when its edges name
   *  none. Off in render() and layout(), which draw no legend; the standalone page (mountPage) always guesses. */
  kindsFromLabels?: boolean;
  /** 'flow': lay the view out by business flow (docs/diagrams/notes/layout-flow.md), a map or a typed view. Without it the view
   *  lays out as always. On a map view with a flow line, dependency lines rank nothing and a card whose lines are all
   *  dependencies sits under the flow, and the main flow holds one straight row with each branch on one side of it,
   *  across the view's boxes too (more than 10 main cards wrap onto a second row that runs back under the first: the
   *  snake, whose geometry gives each main card its run and each line its dir), and cards take their zones; a typed view does the same where its type gives flowRole or zoneOf, snaking and across boxes too. validate() warns on any other value, on a sequence, timing or mindmap
   *  view, which does not rank its elements, and on a type that gives neither flowRole nor zoneOf, where it changes nothing; diff() reports a change of it. */
  arrange?: 'flow';
  /** false: no default zones in an arranged view; a card's own `zone` still holds. Default true. */
  zones?: boolean;
  /** Boxes: badges are tabs on the box's border; tone, a palette name as a badge's (--um-<tone>), tints the region behind the
   *  box (as deep as --um-tint makes the cards), with its border dashed and its title in the tone. */
  containers?: { id: string; label?: string; nodeIds?: string[]; parent?: string; badges?: Badge[]; tone?: string; change?: 'added' | 'new' | 'modified' | 'changed' | 'removed' | 'planned' }[];
  /** The space between columns and between rows, in px (default 66 and 44; a process view, render 'process' or mainSteps,
   *  with no boxes: 38 between columns): more room when a line passes close to a card. */
  gap?: number; rgap?: number;
  /** Written by diff() (0.44.0). On a typed view, `marks` (by shape or edge id) marks what the type draws that is no
   *  element or line of its own (a port a retyped part gained or lost, a new containment or implied line, `none` for a
   *  shape drawn from what it reads that stayed as it was), lines to cards added to or taken out of the view, and a
   *  removed view's shapes; `gone` holds derived lines from the model before drawn back removed between surviving shapes
   *  (a C4 implied line, a requirement's containment, or a removed association-class tie with `type: 'tie.AssociationClass'`
   *  and `tie` naming the association edge id). On a map or typed view that lists `edges`, `listed` holds model edge ids
   *  the view still lists that were drawn back removed because a card they connect was taken out of the view. */
  diffMarks?: { marks?: Record<string, 'added' | 'removed' | 'changed' | 'none'>; gone?: { id: string; type?: 'tie.AssociationClass'; from: string; to: string; label?: string; tie?: string }[]; listed?: string[] };
  [key: string]: unknown;
}

/** What a click or selection is about, named by ids from the model. An edge without an id is "<from>-><to>#<n>". */
export type Ref =
  | { type: 'node'; id: string; view: string }
  | { type: 'edge'; ids: string[]; view: string }          // one drawn line can stand for several model edges
  | { type: 'container'; id: string; view: string }
  | { type: 'chip'; node: string; index: number; value: string; view: string }
  | { type: 'badge'; node: string; index: number; value: string; view: string }
  | { type: 'badge'; container: string; index: number; value: string; view: string };   // a container's badge

export interface Events {
  click: { target: Ref; event: MouseEvent | KeyboardEvent; preventDefault(): void };   // preventDefault(): the selection stays as it was (no select); Enter on a focused tab or chip is a click (KeyboardEvent)
  select: { target: Ref | null; targets: Ref[] };          // a chip or badge selects its card (a container's badge: its box); targets: every selected thing, the latest last
  open: { target: Ref; view: string; preventDefault(): void };   // view: the one the card opens, which may not be in the model yet
  viewchange: { view: string; from: string };
  change: Change;                                           // only with `editable`
  /** A gesture on a typed view (a schema version 2 view whose `diagram` is set and is not 'map'), with `editable`
   *  (0.17.0): a transaction for the host to apply with apply(model, commands) and hand back with update(). Nothing is
   *  drawn before. Map views emit `change`, never this. */
  edit: { view: string; commands: Command[] };
  /** E or Alt + click on a stacked card, or the ⤡ tab of the box it unfolded into (#71): before the card unfolds in place
   *  (expanded: true) or folds back (false). view: the card's inner view, which may not be in the model yet; the card
   *  unfolds once it is: the update() that brings it unfolds the card (here or later), or expand(). preventDefault(): no change. */
  expand: { target: Extract<Ref, { type: 'node' }>; view: string; expanded: boolean; preventDefault(): void };
  /** A story changed: it shows a step (0-based), it was paused or resumed (playing), or it ended (step null, on destroy()
   *  too). playing (0.14.0): it goes on by itself. chapter: the chapter told (its id), and at, the story's step it is offered at; none on the main story. */
  story: { story: string; step: number | null; steps: number; playing: boolean; chapter?: string; at?: number };
  /** The map's state changed (0.14.0): at most once a frame, with the keys that changed since the last state event. The
   *  camera is the exception: a pan, zoom, glide or drag is one event, once it comes to rest, and until then the event's
   *  camera is where it last rested (handle.state reads it live). The last event, on destroy(), has destroyed: true. */
  state: { state: MapState; changed: (keyof MapState)[] };
  /** The lens on the map changed: lens(), or an update() whose model lacks the lens shown (lens: null). */
  lens: { lens: string | null };
}

/** The map's state, for hosts and agents (0.14.0): handle.state, the state event, the standalone page's
 *  window.umlimatorMap.state and <umlimator-map>'s el.map.state. Fresh on every read, frozen, and plain JSON. */
export interface MapState {
  view: string | null;            // shown now (null: the model has no views)
  navigating: string | null;      // the view a move under way is going to
  selection: Ref[];               // as `selected`
  expanded: string[];             // as `expanded`
  lens: string | null;
  overlays: string[];             // the layers on the map, in stack order ('lens', 'highlight', 'replay', 'story', 'tour', a host's)
  story: { id: string; step: number; steps: number; playing: boolean; chapter?: string; at?: number } | null;   // playing: the player's own (it goes on by itself); in a chapter: its id, and the story's step it is offered at
  tour: boolean;                  // a tour's dot is on the map, riding or held (by paused, or by its story's pause); a path lit at rest: false
  replay: { playing: boolean } | null;   // a replay under way: playing, or paused by its own pause()
  /** The standalone page's ❚❚ is on (0.15.0): it holds every clock (a tour's or a replay's dot, a story's step, the flow)
   *  and leaves each one's own state as it is, so story.playing or replay.playing true under it means "would play, held". */
  paused: boolean;
  camera: { x: number; y: number; zoom: number };   // the centre in map units, and the zoom (1: actual size); a state event's: at rest
  flow: boolean;
  motion: 'full' | 'reduced' | 'instant';
  speed: number;                  // the motion speed, as `handle.speed`
  gesture: 'idle' | 'dragging' | 'connecting' | 'naming';   // an edit in progress (editable maps)
  destroyed: boolean;
}

/** Where the user dropped or placed something: a point in the view and, on a column view, its column and row. */
export interface Hint { x: number; y: number; col?: number; row?: number }
/** An edit the user asked for. Nothing changes until the host applies it and calls update(). The places it hints (a card
 *  moved, reordered or added) are used only if that update's model shows the edit: the card in its new box, a new card
 *  with its name, or, for a place alone, the card's `layout` entry written or the model unchanged. Any other update drops
 *  them. An update back to the model before an applied move, or after it (undo, redo), puts the cards back as they were. */
export type Change = { id: string; view: string; hint?: Hint } & (
  | { op: 'add'; kind: 'node'; label: string; container?: string }
  | { op: 'add'; kind: 'edge'; from: string; to: string; label?: string }
  | { op: 'rename'; target: Ref; label: string }
  | { op: 'move'; target: Extract<Ref, { type: 'node' }>; to: string | null }
  | { op: 'delete'; target: Ref }
  | { op: 'reorder'; target: Ref; index: number });

export interface RenderOptions {
  view?: string;                 // default: model.root, else the view with no parent
  select?: Ref | null;
  controls?: boolean;            // up / zoom / fit / 1:1 / flow buttons (default true)
  /** 'zoom' (the default): the wheel zooms the map, and a trackpad pans it. 'ctrl': only Ctrl or ⌘ with the wheel (and a
   *  trackpad's pinch) zooms, and the wheel otherwise scrolls the page, as a map in a document should. */
  wheel?: 'zoom' | 'ctrl';
  /** The images a model names (an author's avatar, an icon's src, an intake logo, an example's thumb and full) that the map
   *  draws, and so the browser fetches. 'data' (the default): data: images only, so a model fetches nothing. 'local': also a
   *  path on the page's own site (no scheme, no host). 'remote': also any http(s) address, which a model from someone else
   *  can use to make each viewer's browser call an address it names. One left out is not drawn, and said once (console). */
  images?: 'data' | 'local' | 'remote';
  minimap?: boolean;             // default false
  flow?: boolean;                // animated flow along lines (default: on unless prefers-reduced-motion)
  /** The motion speed, from 0.25 to 4: tours, story steps and the flow along lines, together. Default: the model's
   *  `motion.speed`, else 1. Reduced motion still stops all motion; a story step's time scales under it too. */
  speed?: number;
  /** Text widths: default the host's font (--um-sans, measured on a canvas); false: a font-independent estimate. */
  measure?: false | ((text: string, px: number) => number);
  /** Edit gestures that emit `change` events: all of them, or only those set true. Off by default. */
  editable?: boolean | { add?: boolean; rename?: boolean; move?: boolean; delete?: boolean; reorder?: boolean };
  /** Cards keep their places across update() (in this handle only, never in the model). Default true. */
  stableLayout?: boolean;
  /** The model before an edit: the first picture keeps each card the edit left alone (on the view in both models, in the
   *  same box, none of its flow lines added, removed or turned round) at the cell it had there, and places the others round
   *  them. A real pin wins. A view whose stable layout has more hard issues than a fresh one, or scores worse by more than
   *  one label, is drawn fresh. Never written to the model; ignored with `stableLayout: false`. */
  stableFrom?: MapModel;
  /** update() eases into the next model: moved cards glide, new ones fade in, removed ones fade out (#67). Default true;
   *  never under prefers-reduced-motion. false draws the next model at once. */
  ease?: boolean;
  /** The standalone page's pieces (#99), each on its own or any mix, all off by default. They are drawn inside the map's
   *  element, around the canvas, with the page's look, keys and --um-* colours; update() and destroy() keep them in step.
   *  nav: the views list (Miller columns) left of the map, opened and shut by its ☰ button or O; picking a view shows it
   *  (viewchange). It comes after the map in the tab order, so focus given to the map's element still lands on the map. */
  nav?: boolean;
  /** The kinds of cards and lines the view draws, in a box over the map, bottom left, that folds away. */
  legend?: boolean;
  /** A line over the map's foot: what the pointer does, and for a while what just happened (a polite live region). */
  hints?: boolean;
  /** The selected card's details under the map: its kind, actions and tabs (when, what, how, an example, what it comes
   *  from and leads to), [ and ] between tabs. Open and Unfold here emit open and expand as the canvas does; → ← ⇄ light
   *  what the card leads to, what leads to it, and every path between two selected cards (> < P); ⏱ ¤ the slowest and the
   *  costliest path where the view's lines have latency or cost, and ⊘ what loses its way if the card goes down (#95). */
  details?: boolean;
  on?: { [K in keyof Events]?: (e: Events[K]) => void };
}

export interface ExportOptions { view?: string; scale?: number; fontCSS?: string }

export interface Handle {
  /** Draws the next model, redrawing only what changed and keeping the view, camera and selection. With motion it eases
   *  in (#67): moved cards glide from where they were, new cards and rerouted lines fade in, and what left fades out
   *  where it was; none of it with the option `ease: false` or under prefers-reduced-motion, and an export at any point
   *  draws where things end up. */
  update(model: MapModel): void;
  /** Shows a view, zooming in or out as a drill-down does. A request during a move takes the move to its own view (the
   *  latest wins). Resolves true once the view shows; false for a view the model lacks (with a console warning), when a
   *  later request supersedes it, or on destroy(). */
  setView(id: string): Promise<boolean>;
  select(ref: Ref | null): void;
  fit(): void;
  /** A view (default: the one shown; another is drawn off screen) as a stand-alone SVG file: colours resolved from the
   *  host's CSS, drawn at rest (no selection, hover, flow or edit handles), `scale` × its natural size (default 1).
   *  `fontCSS`: the host's own @font-face rules (data: URLs) to carry into the file. No network, no headless browser.
   *  '' for an unknown or empty view, or a destroyed handle. */
  toSVG(options?: ExportOptions): string;
  /** The same picture as a PNG Blob, drawn on a canvas in the browser (default scale 2). null when there is nothing to draw. */
  toPNG(options?: ExportOptions): Promise<Blob | null>;
  /** Puts keyboard focus on the card or line `ref` names (a chip or badge: its card), by default the selected one, else on
   *  the map. The map's element delegates focus too: `host.focus()`, as a dialog does when it gives focus back, lands on
   *  the selected card or line. */
  focus(ref?: Ref | null): void;
  on<K extends keyof Events>(type: K, fn: (e: Events[K]) => void): () => void;
  /** Unfolds a stacked card of the view shown into a box in place (#71): its inner view's own cards inside, this view's
   *  lines to it moved onto them, the rest of the picture in its order. In this handle only, never in the model; kept per
   *  view across update(). A numbered (sequence) inner view keeps its run order: numbers, loops back, lanes (#82). False
   *  when it can't: no loaded inner view, nothing of its own inside, a card on a numbered view, an editable map. No
   *  expand event: that is for gestures. */
  expand(id: string): boolean;
  /** Folds an unfolded card back (and anything unfolded inside it). False when it was not unfolded. */
  collapse(id: string): boolean;
  readonly expanded: string[];       // the cards unfolded on the view shown, in the order they were
  readonly view: string | null;
  readonly selection: Ref | null;   // the latest selected
  readonly selected: Ref[];          // every selected thing (Shift / Cmd / Ctrl + click adds cards), the latest last
  /** The map's state as one snapshot (0.14.0): fresh, frozen and JSON-serializable on every read. */
  readonly state: MapState;
  /** The view a move is going to, while one is under way (setView(), a drill-down, up); else null. */
  readonly navigating: string | null;
  /** True once destroy() has run: calls then do nothing, and every promise has settled. */
  readonly destroyed: boolean;
  /** The animated flow along lines (the ≋ button and F), to read or set. */
  flow: boolean;
  /** How this map moves: 'instant' (drawn without animation, as the page's #check, #still and #shot are), 'reduced' (the
   *  reader's setting), else 'full'. */
  readonly motion: 'full' | 'reduced' | 'instant';
  /** The motion speed (the speed button on the controls steps it through 0.5, 1, 1.5 and 2), to read or set: a tour's dot
   *  rides that much faster (from where it is), a story step armed from now on lasts its duration divided by it, and the
   *  flow along lines runs that much faster. A value outside 0.25 to 4 is ignored; null goes back to the model's
   *  `motion.speed`, else 1. Set by a host, it is not saved as the page reader's choice. */
  speed: number;
  /** The player of the story shown, whoever started it (play(), the standalone page's Stories menu or a link), else null. */
  readonly story: StoryPlayer | null;
  /** Sets (or, with null, removes) a named layer of marks, drawn over the picture without touching the model. Layers stack
   *  in the order first set: each property comes from the latest layer that sets it, and a card or line is as lit as its
   *  lowest level. They survive update() and setView(); ids the view doesn't show are ignored. toSVG() and toPNG() draw them. */
  overlay(name: string, layer: Overlay | null): void;
  /** The 'highlight' layer: these cards and lines lit, the rest dimmed (in place of the selection's dimming), or null to clear.
   *  A Ref's level (0 to 1), else its distance (as reach() gives it), fades it. A chip's or badge's Ref lights its card.
   *  layer (0.14.0): draw them as a layer of that name instead, so two owners never clear each other's (the MCP page's
   *  assistant uses 'mcp'); null clears that layer only. */
  highlight(refs: Lit[] | null, options?: { layer?: string }): void;
  /** Puts one of the model's lenses on the map (#94), or none with null: the 'lens' layer lights what it picks and dims the
   *  rest, on every view shown, and the view is not laid out again. With color 'owner', each lit card is ringed in its
   *  owner's tone, and a legend over the controls names them. It stays across update() and setView(); a model without the
   *  lens takes it off. False when the model has no lens `id`. */
  lens(id: string | null): boolean;
  /** The tour dot rides the line between each pair of cards or boxes in turn (either way), through each stop to its next line;
   *  a card or box it reaches flashes, and a pair with no line between them is skipped. Resolves true at the end, false when cut
   *  short (a new tour or replay, tour(null), Esc on the map, a new picture of the view, destroy()). With reduced motion no dot
   *  rides: it resolves at once, and the path is lit at rest (its cards or boxes ringed and numbered in turn, its lines glowing:
   *  the 'tour' layer) and said, until the next tour or replay, tour(null), Esc or a new picture. speed: map units a second (default 240). */
  tour(path: string[] | null, options?: { speed?: number }): Promise<boolean>;
  /** Plays a trace: each call from one card to another (a span and its parent's) runs along their line at the trace's relative
   *  time; the line glows while the call lasts and keeps its duration as a label (the 'replay' layer, until stop() or the next
   *  replay). A span's service names its card: through `match`, else as a card's id, else as its label (any case).
   *  duration: the whole trace's playing time in ms (default 6000). With reduced motion the labels appear at once. */
  replay(spans: Span[], options?: { match?: Record<string, string>; duration?: number }): Replay;
  /** Tells one of the model's stories (#69): each step in turn sets the view, camera, selection, highlight and caption
   *  (drawn in a bar on the map and said to screen readers), then plays its tour. auto (default true): the next step
   *  follows once a step's duration is up and its tour has ended. step: where to start (0-based). The bar and the keys
   *  (← → PageUp PageDown, Esc) step through and stop it. The reader taking the map (a press, a key, a view or a selection
   *  the story didn't make) pauses it, and a pause holds the step's tour too, until resume(). A step folds back the cards
   *  unfolded on its view first, and its highlight is its own 'story' layer, which dims alone while the step shows.
   *  null when the model has no story `id` with steps, and the story shown, if any, plays on; play(null) stops it. A Story
   *  object (storyFromFlow()'s) plays as given: it is not added to the model, and the page's link does not name it. */
  play(id: string | Story | null, options?: { step?: number; auto?: boolean }): StoryPlayer | null;
  destroy(): void;
}

/** A walk-through: its steps, in order. audience: who it is told to (the standalone page's Stories menu groups by it).
 *  chapters: stories of their own, each offered in the caption bar while the story shows its step `at`. */
export interface Story { id: string; title?: string; audience?: string; steps: StoryStep[]; chapters?: StoryChapter[] }
/** A chapter of a story: offered at the story's step `at` (0-based); its end, or ‹ on its first step, returns there. */
export interface StoryChapter { id: string; title?: string; audience?: string; at: number; steps: StoryStep[] }
/** What one step shows. select: a card or box id, a line id, or a Ref. highlight: card or box ids, line ids or Lits; the lines between
 *  two cards or boxes it names light too. tour: card or box ids, the dot's path. camera: 'fit' (the default), a point and zoom, or a card or box
 *  to frame. duration: the step's time in ms when playing (default 4000; its tour runs to its end first). */
export interface StoryStep {
  view: string; caption?: string; select?: string | Ref; highlight?: (string | Lit)[]; tour?: string[];
  camera?: 'fit' | { x: number; y: number; zoom?: number } | { card: string; zoom?: number }; duration?: number;
}
/** A story storyFromFlow() tells from a view's main flow: a Story, and each branch off the main flow as a chapter, a Story of
 *  its own offered at the main story's step `at` (0-based), where the branch leaves the main flow. */
export interface FlowStory extends Story { chapters: StoryChapter[] }
/** A story being told. step: the one shown (0-based). next() past the last step ends it (done: true); stop() closes it
 *  (done: false). state (0.14.0): entering a step (its view, camera, selection and highlight on their way), playing or paused
 *  on it, then ended or stopped. go(k): step k shown, as the caption bar's scrubber does. chapters: the story's chapters;
 *  enter(id) tells one from its first step (false when the story has no such chapter), and while it is told, chapter is its
 *  id and step and steps are the chapter's; back(), or next() past its last step, or prev() on its first, returns to the
 *  main story at the chapter's step `at`. */
export interface StoryPlayer {
  readonly story: string; readonly step: number; readonly steps: number; readonly playing: boolean; readonly done: Promise<boolean>;
  readonly state: 'entering' | 'playing' | 'paused' | 'ended' | 'stopped';
  readonly chapter: string | null; readonly chapters: { id: string; title: string | null; at: number }[];
  next(): void; prev(): void; pause(): void; resume(): void; stop(): void; go(step: number): void; enter(chapter: string): boolean; back(): boolean;
}

/** A mark on a card. tone: a palette name (--um-<tone>), drawn as a ring; badge: a tab after the card's own; level: 0 to 1. */
export interface CardMark { tone?: string; badge?: Badge; pulse?: boolean; level?: number }
/** A mark on a line. speed: its flow's speed, as a factor (0 stops it); tone: a glow under it; label: a pill under its own,
 *  or along the line where it covers nothing (with no room, in the line's tooltip and name instead); dash: drawn dashed;
 *  level: 0 to 1. A drawn line that stands for several edges takes the strongest of their marks. */
export interface LineMark { tone?: string; speed?: number; pulse?: boolean; label?: string; level?: number; dash?: boolean }
/** A layer of marks: cards by node id, lines by edge id ("<from>-><to>#<n>" for an edge without one, as Refs name it).
 *  dim: what the layer doesn't name fades. */
export interface Overlay { nodes?: Record<string, CardMark>; edges?: Record<string, LineMark>; dim?: boolean }
/** A Ref for highlight(), with how lit it is: level (0 to 1), else distance (each step out a little fainter). */
export type Lit = Ref & { level?: number; distance?: number };
/** A span of a trace: start and end in milliseconds; service names the card it ran in; parent is its caller's span id. */
export interface Span { id: string; parent?: string | null; service: string; start: number; end: number; name?: string }
/** A replay in progress. hops: the calls it plays; skipped: spans whose service has no card on the view, or whose call has
 *  no line there. done: true when it played to the end, false when stopped or cut short. */
export interface Replay { readonly hops: number; readonly skipped: number; readonly done: Promise<boolean>; pause(): void; resume(): void; stop(): void }

export interface Geometry {
  nodes: { id: string; x: number; y: number; w: number; h: number; [key: string]: unknown }[];
  edges: { from: string; to: string; ids: string[]; pts: [number, number][]; weight?: 1 | 2 | 3; wk?: WireKind;
    lbl?: { x: number; y: number; w: number; h: number; text: string; sub?: string } | null; [key: string]: unknown }[];
  bounds: { x: number; y: number; w: number; h: number };
  [key: string]: unknown;
}

export function render(container: HTMLElement, model: MapModel, options?: RenderOptions): Handle;
/** Undo for a host: it pushes each model it applies, and hands undo() / redo() results to handle.update(). */
export interface History { readonly model: MapModel; readonly canUndo: boolean; readonly canRedo: boolean; push(m: MapModel): MapModel; undo(): MapModel; redo(): MapModel }
export function history(model: MapModel, limit?: number): History;
/** expand: cards of the view unfolded in place (#71), as handle.expand() draws them; the geometry's `unfolded` lists those
 *  that did (one inside another after it), and its `families` the boxes they became (`unfolds`: the inner view). A
 *  numbered inner view's numbers are its lines' and cards' `step`, and its lanes are boxes with `lane: true` (#82). */
/** stableFrom: the model before an edit, as render()'s option: the cards the edit left alone keep their cells. */
export function layout(model: MapModel, viewId: string, options?: { repair?: boolean; measure?: (text: string, px: number) => number; expand?: string[]; stableFrom?: MapModel }): Geometry & { unfolded?: string[] };
/** A model's own problem. path says where: "views[2].nodeIds[4]". Errors draw as holes or not at all (missing,
 *  repeated or dangling ids, a box inside itself); warnings draw other than they say (an unknown kind, weight or side,
 *  a view a card opens that the host has not loaded yet, a line from a card or box to itself, which is not drawn). The JSON Schema is umlimator/schema.json. */
export interface Problem { level: 'error' | 'warning'; path: string; message: string }
export function validate(model: MapModel): Problem[];
/** The model at the schema version this release reads (0.17.0). Versions 1 and 2 come back unchanged; lines with no id
 *  keep their positional names. Throws on a newer version (a whole number above 2). */
export function migrate<M extends MapModel>(model: M): M;
/** A command on the model (0.17.0). `path` is a dotted path, or a list of keys when a key holds a dot; `value`
 *  undefined removes the field. `id`, `members`, `parent`, `from` and `to` change by their own commands, not by set. */
export type Command =
  | { op: 'set'; id: string; path: string | string[]; value: unknown }
  | { op: 'set'; view: string; path: string | string[]; value: unknown }
  | { op: 'add'; element: { id: string; [key: string]: unknown }; owner?: string; index?: number; view?: string; in?: 'model' }
  /** 0.18.0: into the view's own list for its kind: a line or an item in `edges`, a node in `nodes`, else `fragments` */
  | { op: 'add'; element: { id: string; [key: string]: unknown }; view: string; index?: number; in: 'view'; owner?: never }
  | { op: 'move'; id: string; index: number; owner?: string; view?: never }
  | { op: 'move'; id: string; view: string; index: number; owner?: never }
  | { op: 'hide'; id: string; view: string }
  | { op: 'delete'; id: string }
  | { op: 'reparent'; id: string; parent: string | null }
  /** 0.24.0: a view added to `views` (at `index`, else last); refused when its id is taken. No command deletes a view. */
  | { op: 'addView'; view: MapView; index?: number };
/** The model after a transaction: one command, or a list run in order, on a copy (0.17.0). A command that cannot run
 *  throws, and none of the transaction is applied. `delete` takes with it the element's members, what it owns, the lines
 *  to them and every place that names them (references()); one already gone in the same transaction is passed over.
 *  `hide` takes it out of one view with all the view says of it. Undo is the model before: keep it with history().
 *  From 0.18.0 `delete` gives what the element held and that stays its nearest owner left, and a diagram type's declared
 *  references cascade (a reply with its call) or drop (an id out of a list). */
export function apply<M extends MapModel>(model: M, commands: Command | Command[]): M;
/** Where a model names an element, other than the element itself (0.17.0): the keys from the model down to the place
 *  (['views', 0, 'nodeIds', 2]) and what it is: 'end', 'parent', 'part', 'view', 'pin', 'present', 'override',
 *  'subject', 'story', 'lens', 'rule' or (0.18.0) 'prop', a property a diagram type declares; later releases may add kinds. */
export interface Reference { path: (string | number)[]; kind: string }
export function references(model: MapModel, id: string): Reference[];
/** One issue of the layout check: its message, as the page's check words it, and the cards, lines and boxes it is about
 *  (exactly those, even where two cards share a label). */
export interface CheckIssue { message: string; targets: Ref[] }
/** The layout check's geometry for one view, on layout()'s geometry: no browser needed. The page's check (CLI) adds what
 *  it measures in the DOM (text overflowing its card, titles, edge labels on cards or each other). In Node, text widths
 *  are an estimate unless `measure` is given, so the layout, and what is found, can differ from a browser's. */
export function check(model: MapModel, viewId: string, options?: { repair?: boolean; measure?: (text: string, px: number) => number; expand?: string[]; stableFrom?: MapModel; throughBoxes?: boolean }): CheckIssue[];
/** Picks cards by id, kind (as the map draws it: "db" picks databases), box (at any depth) or owner, each a value or a
 *  list; every key given must hold, and `not` turns a selector round. A line's end on a box is that box: in it, of no kind
 *  and no owner. */
export interface Selector { id?: string | string[]; kind?: string | string[]; container?: string | string[]; owner?: string | string[]; not?: Selector }
/** A lens's pick: a Selector, and `line`, line kinds. Without `line` it lights the cards it picks and the lines between two
 *  of them; with `line`, the lines of those kinds between two cards the rest of it picks, and their ends. */
export interface LensSelector extends Selector { line?: WireKind | WireKind[] }
/** A saved way to look at the map (#94): what `pick` picks lit, the rest dimmed (a pick left out lights everything);
 *  color 'owner' rings each lit card in its owner's tone, with a legend. */
export interface Lens { id: string; title?: string; pick?: LensSelector; color?: 'owner' }
/** What the model says must hold (`model.rules`): no line from the cards `from` picks to the cards `to` picks (a side left
 *  out picks every card), or, with noCycles, no boxes that reach each other through their lines (a line counts between
 *  the two boxes that hold its ends right under the box they share). A rule that names a box (a container, or a box's
 *  id, in from, to or a not) holds only in the views that draw one of the boxes it names; any other, in every view.
 *  `views` narrows that further. */
export interface Rule { id: string; title?: string; views?: string[]; from?: Selector; to?: Selector; noCycles?: boolean }
/** A rule broken in a view: its message (as umlimator.py check prints it), and the lines, and for a cycle the boxes, it is
 *  about. The map draws those lines rose, with a mark that names the rule. */
export interface RuleBreak { rule: string; view: string; message: string; targets: Ref[] }
/** Every rule the model breaks, view by view. No browser needed. */
export function rules(model: MapModel): RuleBreak[];
/** Every card and line on a path from one card to another along the view's lines, as Refs ([] when none joins them). */
export function paths(model: MapModel, viewId: string, from: string, to: string): Ref[];
/** What a card's lines lead to, or (backward) what leads to it, as Refs with their distance in lines; the card first, at 0. */
export function reach(model: MapModel, viewId: string, from: string, options?: { backward?: boolean; depth?: number }): (Ref & { distance: number })[];
/** A view in plain sentences: cards and kinds, boxes, what each card's lines do, cards with no line. Deterministic. */
export function describe(model: MapModel, viewId: string): string;
/** A story told from a view's main flow (layout-flow note, section 10): one step per main card, each selecting it, lighting
 *  it and the main line into it, riding that line (a tour of the two cards, which the view draws a line between) and saying
 *  what the line does ("2. Charges: Cart charges Payments; reads Orders"), a dependency line's card named in the caption of
 *  the step it joins. Branches are chapters, offered at the step they leave from (chapters: false leaves them out). A
 *  sequence view tells its messages in order, a BPMN view its main path from the start event whose path is longest (a collaboration's main process), a communication view its numbered
 *  messages in time order ("1.1. place(order): storefront calls api."). audience: kept on the story and its chapters; for
 *  "business" the captions leave out the stores a step reads or writes. The model is not changed and the story is not
 *  added to it: play it with play(story), or add it to `stories`. Throws when the view has no main flow. */
export function storyFromFlow(model: MapModel, viewId: string, options?: { id?: string; title?: string; chapters?: boolean; audience?: string }): FlowStory;
/** A story of what changed on a view from `before` to `after` (a pull request's base and head, say): a step per card and
 *  line diff() marks added, changed or removed that the view draws, along its main flow (a removed line keeps its place),
 *  else in the view's order, each captioned "Added", "Changed" (with the fields, and a rename's old name) or "Removed".
 *  on 'after' (the default): the story plays on the model after, so a removed card or line is selected by no step and the
 *  cards it was joined to are lit; on 'diff': on diff(before, after).model, which draws the removed ones, and selects them.
 *  Throws when the view shows no change. Pure: nothing is saved. */
export function storyFromDiff(before: MapModel, after: MapModel, viewId: string, options?: { id?: string; title?: string; audience?: string; on?: 'after' | 'diff' }): Story;
/** The spans of an OpenTelemetry trace in OTLP JSON (resourceSpans), as replay() takes them. */
export function otlpSpans(otlp: unknown): Span[];
/** The path along a view's lines with the highest total of `by` (#95): latency (ms, the default) or cost, summed over its
 *  lines (a line without one counts 0), from `from` to `to` (either left out: any card), never coming back to a card. Its
 *  cards in order, then its lines, as Refs for highlight(); no refs and 0 when no line leads there. No browser needed.
 *  Where the lines loop and the ways between cards are too many to try in about a second, `approximate` marks the best
 *  path found. */
export function critical(model: MapModel, viewId: string, options?: { from?: string; to?: string; by?: 'latency' | 'cost' }): { refs: Ref[]; total: number; approximate?: true };
/** What taking cards out of a view would cost (#95), with the model left as it is. unreachable: what loses its way to them
 *  (backward, as reach() finds it: for calls, what depends on them), each with its distance from the nearest, the cards
 *  themselves at 0. No rule breaks: rules only forbid lines and cycles, which taking cards out never adds. No browser needed. */
export function whatIf(model: MapModel, viewId: string, options: { remove: string[] }): { unreachable: (Ref & { distance: number })[] };
/** A trace kept as a numbered view (#96): `model` with a sequence view (render: "sequence") whose steps are the trace's calls
 *  between cards (a span and its parent's), in time order, each line labelled with its span's name and its duration under
 *  it. A span's service is a card as replay() matches it (match, else id, else label in any case); the caption names the
 *  services with no card. The view (id `view`, default "trace") replaces one with that id, else comes last, under the
 *  view that shows the most of its cards. The model passed in is not changed. */
export function sequenceFromTrace(model: MapModel, spans: Span[], options?: { view?: string; match?: Record<string, string>; title?: string }): MapModel;
/** What changed from one model to the next (#66), as one model to draw: `after`, with each card marked added, changed or
 *  removed (`change`: a NEW or CHANGED tab; REMOVED is faded, dashed and struck through) and each line likewise (`style`
 *  added or removed; a changed one `edited`); what left comes back in its views, boxes and places, and a card put into
 *  or taken out of a view is marked in that view only (`nodeOverrides`). Cards and lines match by id (a line without one
 *  by its ends, as a Ref names it). `summary`: what changed in words, in model order ("adds Payments queue between
 *  Trip service and Payment provider"); `views`: those that show a change. The marks are the model's own fields, so a
 *  page or still the CLI makes shows them. Neither input is changed. */
/** `stableFrom` is the model before, for render(), layout() or check() to draw `model` with, so the cards the change left
 *  alone keep their cells. It is there by default; with `{ stable: false }` the result has none, and each view is drawn fresh. */
export interface DiffResult { model: MapModel; summary: string[]; views: string[]; stableFrom?: MapModel }
export function diff(before: MapModel | null, after: MapModel | null, options?: { stable?: boolean }): DiffResult;
/** A call between two services as traffic showed it: { from, to, count }, or a Jaeger or Tempo dependency. */
export type Observed = { from: string; to: string; count?: number } | { parent: string; child: string; callCount?: number };
/** The map against the traffic seen (#68). A line that ran but is not drawn comes in (`drift: 'undrawn'`: rose, dashed,
 *  labelled "not drawn" with its calls); a drawn line between two cards traffic reached, that carried none, fades
 *  (`drift: 'idle'`, style `faded`); other lines are left as they are. A service is the card `match` names, else the one
 *  with its id, else with its label (case aside). `counts`: lines that carried traffic, came in, are idle, or could not
 *  be judged (an end traffic never reached), and the services with no card; `views`: those that show drift. The counts
 *  are of model edges, not drawn lines: a line that stands for several edges (A→B and B→A) fades only when every one of
 *  them is idle, so a map can show fewer faded lines than `idle` counts. */
export interface DriftResult { model: MapModel; counts: { carried: number; undrawn: number; idle: number; unknown: number; unmatched: string[] }; views: string[] }
export function drift(model: MapModel, observed: Observed[] | { data: Observed[] }, options?: { match?: Record<string, string> }): DriftResult;
/** The whole standalone viewer (top bar, views list, details panel, search, export) that umlimator.py writes. */
export function mountPage(container: HTMLElement, model: MapModel, options?: { params?: URLSearchParams; instant?: boolean; stableFrom?: MapModel; images?: 'data' | 'local' | 'remote'; docs?: string }): Handle;
