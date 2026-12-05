import { elName, isGone } from '../core/model.js';
import { registerDiagramType } from '../core/registry.js';
import { CLASS_DEF, RULES, classAdd, classNameField, classOwner, classOwners, classProblems, classRename, commentConnect, describeAs, drawnLines, typeGeo } from './class.js';
import { OWNER_RULES, OWN_BOXES, PROFILE_OWNED, ownerProblems, ownersOn, viewLines } from './owners.js';

/* ---------- the package diagram, uml.package (work package 2.2, notes/stage-2.md §10.2, §10.3) ----------
   Packages and the classifiers of the class diagram, drawn by the class view's code with their names only: a package holding
   what it owns that the view shows is a box (src/uml/owners.js); package imports («import», or «access» when private),
   merges («merge») and dependencies, dashed with an open arrow; comments. A view with no `edges` list draws these line
   types only. Ships in lib/umlimator-all.js only. */

// a profile application too, drawn where a view shows a package and a profile (notes/stage-6.md §14); its palette is the profile view's
const PACKAGE_LINES = ['uml.PackageImport', 'uml.PackageMerge', 'uml.Dependency', 'uml.CommentLink', 'uml.ProfileApplication'];
const PACKAGE_LOOK = { members: false, own: PACKAGE_LINES, word: 'package diagram', kinds: true };
const PACKAGE_RULES = {
  'import-ends': 'a package import or a package merge runs from a package to another package',
  'package-names': 'packages in one owner have different names',
};

// the package type's own rules (the class type's and the owners' run too): each problem { level, rule, path, message, ids }
function packageProblems(model, view) {
  const out = [], nodes = (Array.isArray(model.nodes) ? model.nodes : []).filter(n => n && typeof n === 'object' && typeof n.id === 'string');
  const at = new Map(nodes.map(n => [n.id, n])), q = id => JSON.stringify(elName(at.get(id) || { id }));
  const say = (rule, path, ids, msg) => out.push({ level: 'error', rule, path, ids, message: `${rule}: ${msg}` });
  viewLines(model, view).forEach(([e, path]) => { if (!e || typeof e !== 'object' || isGone(e) || (e.type !== 'uml.PackageImport' && e.type !== 'uml.PackageMerge')) return;
    const pk = id => OWN_BOXES.includes((at.get(id) || {}).type); // a profile is a package
    if (!pk(e.from) || !pk(e.to) || e.from === e.to) say('import-ends', path, [e.id, e.from, e.to].filter(x => x != null), `${e.id} runs from ${q(e.from)} to ${q(e.to)}: from a package to another package`); });
  const seen = new Map(); // a profile is a package too; two profiles alone are the profile type's stereotype-names
  (Array.isArray(model.nodes) ? model.nodes : []).forEach((n, i) => { if (!nodes.includes(n) || !OWN_BOXES.includes(n.type)) return; const k = (n.parent ?? '') + '\u0000' + elName(n), was = seen.get(k);
    if (was && (n.type === 'uml.Package' || at.get(was).type === 'uml.Package')) say('package-names', `nodes[${i}]`, [was, n.id], `${q(n.id)} is named twice in ${n.parent != null ? q(n.parent) : 'the model'} (${was}, ${n.id})`); else seen.set(k, n.id); });
  return out;
}

// connect: a package import or merge import-ends calls an error is refused, in its words, as the profile view's (audit 38)
function packageConnect(model, view, from, to, at, line) {
  const t = line && typeof line === 'object' ? line.type : null; if (t !== 'uml.PackageImport' && t !== 'uml.PackageMerge') return commentConnect(model, view, from, to, line); // audit 44
  const ty = new Map((Array.isArray(model && model.nodes) ? model.nodes : []).filter(n => n && typeof n === 'object' && typeof n.id === 'string').map(n => [n.id, n.type]));
  const pk = id => OWN_BOXES.includes(ty.get(id)); // a profile is a package
  return pk(from) && pk(to) && from !== to ? null : { error: `A package ${t === 'uml.PackageImport' ? 'import' : 'merge'} runs from a package to another package` };
}

const PACKAGE_TYPE = registerDiagramType('uml.package', {
  untyped: 'Class', untypedAs: 'uml.Class', // an element of no type (or ""): a class, as drawn, named, edited and judged (audit 30)
  title: 'package diagram',
  elements: [['Package', 'Package'], ['Class', 'Class'], ['Interface', 'Interface'], ['Enumeration', 'Enumeration'], ['DataType', 'Data type'], ['PrimitiveType', 'Primitive type'], ['Comment', 'Comment']]
    .map(([t, label]) => ({ type: 'uml.' + t, label })),
  lines: [['PackageImport', 'Import'], ['PackageMerge', 'Merge'], ['Dependency', 'Dependency'], ['CommentLink', 'Comment link']].map(([t, label]) => ({ type: 'uml.' + t, label })),
  props: { ...CLASS_DEF.props, 'uml.PackageImport': [{ key: 'visibility', label: 'Visibility', kind: 'enum', options: ['public', 'private'] }], 'uml.PackageMerge': [] },
  rankFlip: e => e.type === 'uml.Generalization' || e.type === 'uml.InterfaceRealization',
  layout: typeGeo(PACKAGE_LOOK),
  boxes: (model, view) => ownersOn(model, view).boxes,
  owners: classOwners,
  ownerRequired: PROFILE_OWNED,
  member: { holds: () => false }, // a classifier is drawn by its name here; its members are edited in a class view
  rows: () => [], // so the PDF lists no members
  validate: (model, view) => [...classProblems(model, view), ...packageProblems(model, view), ...ownerProblems(model, view, drawnLines(model, view, PACKAGE_LINES).lines)],
  rules: { ...RULES, ...OWNER_RULES, ...PACKAGE_RULES },
  describe: describeAs(PACKAGE_LOOK),
  edits: { add: classAdd, connect: packageConnect, rename: classRename, field: classNameField, owner: classOwner },
});

export { PACKAGE_TYPE, PACKAGE_RULES, packageProblems };
