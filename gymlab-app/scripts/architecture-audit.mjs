#!/usr/bin/env node
/**
 * Architecture guardrail for GymLab (Fase 144.1).
 *
 * Deterministic import-graph audit over src/. It fails only on regressions
 * against scripts/architecture-baseline.json, so the current debt is visible
 * and cannot grow silently. Run with --update-baseline after a task reduces it.
 *
 * Usage:
 *   npm run audit:architecture
 *   npm run audit:architecture -- --update-baseline
 *   npm run audit:architecture -- --json
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'src');
const BASELINE = path.join(ROOT, 'scripts', 'architecture-baseline.json');
const EXCLUDED_DIRS = new Set(['node_modules', 'dist', 'coverage', '__tests__', '__mocks__', 'assets']);
const isCode = (f) => /\.(ts|tsx)$/.test(f) && !/\.d\.ts$/.test(f) && !/\.(test|spec)\./.test(f);

const walk = (dir, out = []) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (EXCLUDED_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (isCode(full)) out.push(full);
  }
  return out;
};

const rel = (f) => path.relative(SRC, f).replaceAll('\\', '/');
const layerOf = (r) => r.split('/')[0];
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const importsOf = (source) => {
  const code = stripComments(source);
  const edges = new Map();
  const add = (spec, kind) => {
    const prev = edges.get(spec);
    if (!prev || (prev === 'type' && kind === 'value')) edges.set(spec, kind);
  };
  const patterns = [
    { re: /(?:^|\n)\s*import\s+(type\s+)?(?:[^;]*?\s+from\s*)?['"]([^'"]+)['"]/g, spec: 2, type: 1 },
    { re: /(?:^|\n)\s*export\s+(type\s+)?(?:\*|\{[^}]*\})\s+from\s*['"]([^'"]+)['"]/g, spec: 2, type: 1 },
    { re: /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g, spec: 1, type: 0 },
    { re: /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g, spec: 1, type: 0 },
  ];
  for (const { re, spec, type } of patterns) {
    let m;
    while ((m = re.exec(code)) !== null) {
      if (m[spec]) add(m[spec], type && m[type] ? 'type' : 'value');
    }
  }
  return [...edges.entries()].map(([spec, kind]) => ({ spec, kind }));
};

const files = walk(SRC);
const fileSet = new Set(files.map((f) => path.resolve(f)));

const resolve = (spec, from) => {
  let base;
  if (spec.startsWith('@/')) base = path.join(SRC, spec.slice(2));
  else if (spec.startsWith('.')) base = path.resolve(path.dirname(from), spec);
  else return { external: spec };
  const candidates = [base];
  if (base.endsWith('.js')) candidates.push(base.slice(0, -3) + '.ts', base.slice(0, -3) + '.tsx');
  candidates.push(base + '.ts', base + '.tsx', path.join(base, 'index.ts'), path.join(base, 'index.tsx'));
  for (const c of candidates) {
    const abs = path.resolve(c);
    if (fileSet.has(abs)) return { internal: abs };
  }
  return { other: spec };
};

const packageRoot = (spec) => (spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0]);

const nodes = new Map();
for (const file of files) {
  const content = fs.readFileSync(file, 'utf8');
  const value = new Set();
  const typeOnly = new Set();
  const external = new Set();
  for (const { spec, kind } of importsOf(content)) {
    const r = resolve(spec, file);
    if (r.internal) (kind === 'type' ? typeOnly : value).add(path.resolve(r.internal));
    else if (r.external) external.add(packageRoot(r.external));
  }
  for (const t of value) typeOnly.delete(t);
  nodes.set(path.resolve(file), {
    file: path.resolve(file),
    rel: rel(file),
    layer: layerOf(rel(file)),
    value: [...value],
    typeOnly: [...typeOnly],
    internal: [...new Set([...value, ...typeOnly])],
    external: [...external],
  });
}

const fanIn = new Map([...nodes.keys()].map((k) => [k, new Set()]));
for (const node of nodes.values()) for (const t of node.internal) fanIn.get(t)?.add(node.file);

const edges = [...nodes.values()].reduce((s, n) => s + n.internal.length, 0);
const valueEdges = [...nodes.values()].reduce((s, n) => s + n.value.length, 0);
const typeEdges = edges - valueEdges;

// Cycles over value edges only.
const idx = new Map();
const low = new Map();
const onStack = new Set();
const stack = [];
const sccs = [];
let counter = 0;
const strongConnect = (v) => {
  idx.set(v, counter);
  low.set(v, counter);
  counter += 1;
  stack.push(v);
  onStack.add(v);
  for (const w of nodes.get(v)?.value ?? []) {
    if (!nodes.has(w)) continue;
    if (!idx.has(w)) {
      strongConnect(w);
      low.set(v, Math.min(low.get(v), low.get(w)));
    } else if (onStack.has(w)) {
      low.set(v, Math.min(low.get(v), idx.get(w)));
    }
  }
  if (low.get(v) === idx.get(v)) {
    const comp = [];
    let w;
    do {
      w = stack.pop();
      onStack.delete(w);
      comp.push(w);
    } while (w !== v);
    if (comp.length > 1) sccs.push(comp.map(rel));
  }
};
for (const v of nodes.keys()) if (!idx.has(v)) strongConnect(v);

const violations = { dataToStoreValue: [], domainToHooks: [], domainToData: [], domainToI18n: [] };
const layerEdges = {
  libToData: [],
  libToDomain: [],
  domainToLib: [],
  i18nToData: [],
  hooksToApp: [],
  uiToData: [],
};
const uiDb = [];
const uiRepo = [];
const uiRepoType = [];
const statsExternal = [];
const uiCapacitor = [];
const capacitorOutsidePlatform = [];
const repositoriesBarrel = [];
const repositoriesDexieOutsideData = [];
const recordLayerEdges = (sourceLayer, targetLayer, from, to) => {
  if (sourceLayer === 'lib' && targetLayer === 'data') layerEdges.libToData.push({ from, to });
  if (sourceLayer === 'lib' && targetLayer === 'domain') layerEdges.libToDomain.push({ from, to });
  if (sourceLayer === 'domain' && targetLayer === 'lib') layerEdges.domainToLib.push({ from, to });
  if (sourceLayer === 'i18n' && targetLayer === 'data') layerEdges.i18nToData.push({ from, to });
  if (sourceLayer === 'hooks' && targetLayer === 'app') layerEdges.hooksToApp.push({ from, to });
};
for (const node of nodes.values()) {
  const sourceLayer = node.layer;
  for (const pkg of node.external) {
    if (['components', 'pages'].includes(sourceLayer) && pkg.startsWith('@capacitor/')) {
      uiCapacitor.push({ from: node.rel, to: pkg });
    }
    if (
      pkg.startsWith('@capacitor/') &&
      !node.rel.startsWith('platform/') &&
      !node.rel.startsWith('data/')
    ) {
      capacitorOutsidePlatform.push({ from: node.rel, to: pkg });
    }
  }
  for (const target of node.value) {
    const tr = rel(target);
    const targetLayer = layerOf(tr);
    if (sourceLayer === 'data' && targetLayer === 'store') violations.dataToStoreValue.push({ from: node.rel, to: tr });
    if (sourceLayer === 'domain' && targetLayer === 'hooks') violations.domainToHooks.push({ from: node.rel, to: tr });
    if (sourceLayer === 'domain' && targetLayer === 'data') violations.domainToData.push({ from: node.rel, to: tr });
    if (sourceLayer === 'domain' && targetLayer === 'i18n') violations.domainToI18n.push({ from: node.rel, to: tr });
    recordLayerEdges(sourceLayer, targetLayer, node.rel, tr);
    if (['components', 'pages'].includes(sourceLayer) && targetLayer === 'data') {
      layerEdges.uiToData.push({ from: node.rel, to: tr });
    }
  }
  for (const target of node.typeOnly) {
    const tr = rel(target);
    const targetLayer = layerOf(tr);
    if (sourceLayer === 'domain' && targetLayer === 'hooks') violations.domainToHooks.push({ from: node.rel, to: tr });
    if (sourceLayer === 'domain' && targetLayer === 'data') violations.domainToData.push({ from: node.rel, to: tr });
    if (sourceLayer === 'domain' && targetLayer === 'i18n') violations.domainToI18n.push({ from: node.rel, to: tr });
    recordLayerEdges(sourceLayer, targetLayer, node.rel, tr);
  }
  for (const target of node.internal) {
    const tr = rel(target);
    if (['hooks', 'pages', 'components'].includes(sourceLayer) && /(^|\/)db\.ts$/.test(tr)) uiDb.push({ from: node.rel, to: tr });
    if (['pages', 'components'].includes(sourceLayer) && tr.startsWith('data/repositories/')) {
      if (node.value.includes(target)) uiRepo.push({ from: node.rel, to: tr });
      else uiRepoType.push({ from: node.rel, to: tr });
    }
    if (!node.rel.startsWith('components/stats/') && tr.startsWith('components/stats/')) statsExternal.push({ from: node.rel, to: tr });
    if (/^data\/repositories\/index\.tsx?$/.test(tr)) repositoriesBarrel.push({ from: node.rel, to: tr });
    if (tr.startsWith('data/repositories/dexie/') && !node.rel.startsWith('data/')) {
      repositoriesDexieOutsideData.push({ from: node.rel, to: tr });
    }
  }
}

// Reachability from the real entry points.
const roots = ['main.tsx', 'App.tsx', 'worker/index.ts']
  .map((r) => path.resolve(SRC, r))
  .filter((f) => fileSet.has(f));
const seen = new Set(roots);
const queue = [...roots];
while (queue.length) {
  const f = queue.pop();
  for (const t of nodes.get(f)?.internal ?? []) {
    if (nodes.has(t) && !seen.has(t)) {
      seen.add(t);
      queue.push(t);
    }
  }
}
// Fase 160 (decisión del owner, 2026-12-19): módulos preparados para las cuentas que
// todavía nada importa. Esperan F148/F149; se aceptan explícitamente y no cuentan como
// código muerto. Al cablearlos, salen de esta lista.
const PENDING_WIRING = new Set([
  'data/legacyWindowClock.ts',
  'data/sessionClock.ts',
  'domain/legacyWindow.ts',
  'domain/sessionValidity.ts',
]);
// F148.4 T2: `data/accountSession.ts` y `data/repositories/authRepo.ts` ya están
// cableados detrás del interruptor (AuthProvider lazy) y salen de esta lista.
// Fase 160 T3 (07c H5): repos que quedaron sin importadores al retirar el barrel
// global. Se conservan a decisión del owner y no se re-exportan en las fachadas.
const KEPT_UNUSED_REPOS = new Set([
  'data/repositories/dexie/accountCohortRepo.ts',
  'data/repositories/dexie/socialRepo.ts',
  'data/repositories/dexie/workoutTemplateRepo.ts',
]);
const unreachable = [...nodes.keys()].filter((f) => !seen.has(f)).map(rel).sort();
const pendingWiring = unreachable.filter((f) => PENDING_WIRING.has(f.replace(/\\/g, '/')));
const keptUnusedRepos = unreachable.filter((f) => KEPT_UNUSED_REPOS.has(f.replace(/\\/g, '/')));
const dead = unreachable.filter(
  (f) => !PENDING_WIRING.has(f.replace(/\\/g, '/')) && !KEPT_UNUSED_REPOS.has(f.replace(/\\/g, '/')),
);

const uniqSorted = (items) => [...new Set(items)].sort();
const layerFiles = (key) => uniqSorted(layerEdges[key].map((v) => v.from));
const sets = {
  dataToStoreValueFiles: uniqSorted(violations.dataToStoreValue.map((v) => v.from)),
  domainToHooksFiles: uniqSorted(violations.domainToHooks.map((v) => v.from)),
  domainToDataFiles: uniqSorted(violations.domainToData.map((v) => v.from)),
  domainToI18nFiles: uniqSorted(violations.domainToI18n.map((v) => v.from)),
  uiDbFiles: uniqSorted(uiDb.map((v) => v.from)),
  uiRepoBypassFiles: uniqSorted(uiRepo.map((v) => v.from)),
  uiRepoTypeBypassFiles: uniqSorted(uiRepoType.map((v) => v.from)),
  statsExternalImporterFiles: uniqSorted(statsExternal.map((v) => v.from)),
  libToDataFiles: layerFiles('libToData'),
  libToDomainFiles: layerFiles('libToDomain'),
  domainToLibFiles: layerFiles('domainToLib'),
  i18nToDataFiles: layerFiles('i18nToData'),
  hooksToAppFiles: layerFiles('hooksToApp'),
  uiToDataFiles: layerFiles('uiToData'),
  uiToCapacitorFiles: uniqSorted(uiCapacitor.map((v) => v.from)),
  capacitorOutsidePlatformFiles: uniqSorted(capacitorOutsidePlatform.map((v) => v.from)),
  repositoriesBarrelImporterFiles: uniqSorted(repositoriesBarrel.map((v) => v.from)),
  repositoriesDexieOutsideDataFiles: uniqSorted(repositoriesDexieOutsideData.map((v) => v.from)),
  deadFiles: dead,
  keptUnusedReposFiles: keptUnusedRepos,
};

const metrics = {
  files: nodes.size,
  lines: [...nodes.values()].reduce((s, n) => s + fs.readFileSync(n.file, 'utf8').split(/\r?\n/).length, 0),
  edges,
  valueEdges,
  typeEdges,
  cycles: sccs.length,
  domainExternalFiles: uniqSorted([...nodes.values()].filter((n) => n.layer === 'domain' && n.external.length > 0).map((n) => n.rel)),
  dataToStoreValue: violations.dataToStoreValue.length,
  domainToHooks: violations.domainToHooks.length,
  domainToData: violations.domainToData.length,
  domainToI18n: violations.domainToI18n.length,
  uiDb: sets.uiDbFiles.length,
  uiRepoBypass: sets.uiRepoBypassFiles.length,
  uiRepoTypeBypass: sets.uiRepoTypeBypassFiles.length,
  statsExternalImporters: sets.statsExternalImporterFiles.length,
  deadFiles: sets.deadFiles.length,
  keptUnusedRepos: sets.keptUnusedReposFiles.length,
  libToData: layerEdges.libToData.length,
  libToDomain: layerEdges.libToDomain.length,
  domainToLib: layerEdges.domainToLib.length,
  i18nToData: layerEdges.i18nToData.length,
  hooksToApp: layerEdges.hooksToApp.length,
  uiToData: layerEdges.uiToData.length,
  uiToCapacitor: uiCapacitor.length,
  capacitorOutsidePlatform: capacitorOutsidePlatform.length,
  repositoriesBarrelImporters: repositoriesBarrel.length,
  repositoriesDexieOutsideData: repositoriesDexieOutsideData.length,
  fanOutOver10: [...nodes.values()].filter((n) => n.internal.length > 10).length,
  filesOver200: [...nodes.values()].filter((n) => fs.readFileSync(n.file, 'utf8').split(/\r?\n/).length > 200).length,
};

const current = { version: 1, generatedAt: new Date().toISOString().slice(0, 10), metrics, sets };

const args = new Set(process.argv.slice(2));
if (args.has('--json')) {
  console.log(JSON.stringify(current, null, 2));
  process.exit(0);
}
if (args.has('--update-baseline')) {
  fs.mkdirSync(path.dirname(BASELINE), { recursive: true });
  fs.writeFileSync(BASELINE, JSON.stringify(current, null, 2) + '\n');
  console.log(`Baseline actualizado: ${path.relative(ROOT, BASELINE)}`);
  process.exit(0);
}
if (!fs.existsSync(BASELINE)) {
  console.error(`Falta ${path.relative(ROOT, BASELINE)}. Corré: npm run audit:architecture -- --update-baseline`);
  process.exit(2);
}

const baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
const regressions = [];
// Solo las métricas de acoplamiento bloquean. El tamaño del grafo (files/lines/edges)
// crece con features nuevas y no es una regresión por sí mismo.
const trackedMetrics = [
  'dataToStoreValue',
  'domainToHooks',
  'domainToData',
  'domainToI18n',
  'uiDb',
  'uiRepoBypass',
  'statsExternalImporters',
  'deadFiles',
  'libToData',
  'libToDomain',
  'domainToLib',
  'i18nToData',
  'hooksToApp',
  'uiToData',
  'uiToCapacitor',
  'capacitorOutsidePlatform',
  'repositoriesBarrelImporters',
  'repositoriesDexieOutsideData',
];
if (metrics.cycles > 0) regressions.push(`cycles=${metrics.cycles} (debe ser 0)`);
if (metrics.domainExternalFiles.length > 0) regressions.push(`domainExternal=${metrics.domainExternalFiles.length} (debe ser 0)`);
for (const key of trackedMetrics) {
  const base = baseline.metrics[key];
  if (typeof base === 'number' && metrics[key] > base) regressions.push(`${key}: ${metrics[key]} > baseline ${base}`);
}
for (const [key, baseFiles] of Object.entries(baseline.sets ?? {})) {
  const base = new Set(baseFiles);
  const added = (sets[key] ?? []).filter((f) => !base.has(f));
  if (added.length) regressions.push(`${key}: nuevos ${added.length} → ${added.slice(0, 6).join(', ')}${added.length > 6 ? '…' : ''}`);
}

console.log('Architecture audit (Fase 144.1)');
console.log(`  files=${metrics.files} lines=${metrics.lines} edges=${metrics.edges} (value=${metrics.valueEdges}, type=${metrics.typeEdges})`);
console.log(`  cycles=${metrics.cycles} domainExternal=${metrics.domainExternalFiles.length}`);
console.log(`  data->store(value)=${metrics.dataToStoreValue} domain->hooks=${metrics.domainToHooks} domain->data=${metrics.domainToData} domain->i18n=${metrics.domainToI18n}`);
console.log(`  ui->db=${metrics.uiDb} ui->repos=${metrics.uiRepoBypass} (type-only=${metrics.uiRepoTypeBypass}) statsExternal=${metrics.statsExternalImporters} dead=${metrics.deadFiles} pendingWiring=${pendingWiring.length} (esperan F148) keptUnusedRepos=${metrics.keptUnusedRepos}`);
console.log(`  lib->data=${metrics.libToData} lib->domain=${metrics.libToDomain} domain->lib=${metrics.domainToLib} i18n->data=${metrics.i18nToData} hooks->app=${metrics.hooksToApp}`);
console.log(`  ui->data(value)=${metrics.uiToData} (${sets.uiToDataFiles.length} files) ui->capacitor=${metrics.uiToCapacitor} (${sets.uiToCapacitorFiles.length} files)`);
console.log(`  capacitorOutsidePlatform=${metrics.capacitorOutsidePlatform} (${sets.capacitorOutsidePlatformFiles.length} files)`);
console.log(`  repositoriesBarrel=${metrics.repositoriesBarrelImporters} repositoriesDexieOutsideData=${metrics.repositoriesDexieOutsideData} (${sets.repositoriesDexieOutsideDataFiles.length} files)`);
console.log(`  fanOut>10=${metrics.fanOutOver10} files>200=${metrics.filesOver200}`);

if (regressions.length) {
  console.error('\nREGRESIÓN DE ACOPLAMIENTO:');
  for (const r of regressions) console.error(`  - ${r}`);
  process.exit(1);
}
console.log('\nOK: sin regresiones contra la línea base.');
