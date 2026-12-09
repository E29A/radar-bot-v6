// Token Radar v6 — entrypoint.
//
// Reads the sealed snapshot, fits both models in-process, writes the
// ranked board, the dashboard data, copies dashboard/ + screenshots/,
// and seals the dossier with the kit's buildDossier. Deterministic:
// same snapshot in, byte-identical output out.

import { readFileSync, writeFileSync, mkdirSync, cpSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-board.ts';
import { fitValueModel, fitOddsModel, hasToken } from './lib/model.ts';
import type { Snapshot } from './lib/model.ts';
import { buildBoard, boardPool } from './lib/board.ts';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const inputFlag = args.indexOf('--input');
const inputPath = inputFlag >= 0 ? args[inputFlag + 1] : '/input/snapshot.json';
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const snap = JSON.parse(readFileSync(inputPath, 'utf8')) as Snapshot;
const vm = fitValueModel(snap);
const om = fitOddsModel(snap);
const rows = buildBoard(snap, vm, om);

const traded = snap.protocols.filter(hasToken).length;
const boardN = boardPool(snap).length;
const excluded = snap.protocols.length - traded - boardN;

mkdirSync(outDir, { recursive: true });
writeFileSync(
  join(outDir, 'board.json'),
  JSON.stringify({ as_of: snap.as_of, source: snap.source, rows }, null, 1),
);

const evidence = {
  asOf: snap.as_of,
  source: snap.source,
  accounting: {
    total: snap.protocols.length,
    traded,
    board: boardN,
    excluded,
    watchlist: snap.watchlist.length,
  },
  value: {
    trainN: vm.trainN,
    r2: vm.r2,
    sigma: vm.sigma,
    intercept: vm.intercept,
    slope: vm.slope,
    cats: vm.cats,
    tests: vm.tests,
    band2575: vm.band2575,
    band1090: vm.band1090,
    coverage2575: vm.coverage2575,
    coverage1090: vm.coverage1090,
  },
  odds: {
    baseRate: om.baseRate,
    cvLogLoss: om.cvLogLoss,
    cvBrier: om.cvBrier,
    baseLogLoss: om.baseLogLoss,
    baseBrier: om.baseBrier,
    oldLogLoss: om.oldLogLoss,
    missingRate: om.missingRate,
    listedRate: om.listedRate,
    deciles: om.deciles,
  },
  hiddenParentCount: rows.filter((r) => r.hidden_parent).length,
};

writeFileSync(
  join(outDir, 'data.js'),
  'window.RADAR = ' + JSON.stringify({ rows, evidence }) + ';\n',
);
cpSync(join(here, 'dashboard'), join(outDir, 'dashboard'), { recursive: true });
cpSync(join(here, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
writeFileSync(
  join(outDir, 'dossier.json'),
  buildDossier(outDir, { text_max_bytes: 65536 }),
);

console.log(
  `board ${rows.length} rows, watchlist ${rows.filter((r) => r.watchlist).length}` +
  `/${snap.watchlist.length}, value R2 ${vm.r2.toFixed(4)} n=${vm.trainN},` +
  ` odds CV log-loss ${om.cvLogLoss.toFixed(3)} (v5 spec ${om.oldLogLoss.toFixed(3)}),` +
  ` hidden-parent flags ${evidence.hiddenParentCount}`,
);
console.log('top5: ' + rows.slice(0, 5)
  .map((r) => `${r.name} $${(r.implied_value_usd / 1e6).toFixed(1)}M odds ${Math.round(r.odds * 100)}%`)
  .join(' | '));
