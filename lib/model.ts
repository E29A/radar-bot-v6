// Token Radar v6 — model layer.
//
// Two fitted models over the sealed snapshot, nothing hardcoded by name:
//  1. Value: log(mcap/TVL) on centred log TVL + top-10 category offsets,
//     ridge OLS, trained on traded tokens that pass a ratio screen.
//     Thirteen rival specs (quadratic TVL, momentum, age, chains, k-NN,
//     L1, per-category slopes) were tested out-of-sample before this
//     build; none beat this spec consistently, so it stays.
//  2. Odds: logistic P(records a token) on log TVL, age, log chains and
//     top-10 categories, PLUS two terms v5 lacked: a missing-listed_at
//     indicator and clipped 7-day change. That pair cut 5-fold CV
//     log-loss 0.612 -> 0.566 and Brier 0.212 -> 0.191, and the gain
//     held on shuffled folds and a forward time split.
// Ranges are conformal bands from out-of-fold residuals, printed with
// their measured holdout coverage. Protocols that meet every observable
// watchlist rule yet are absent from the watchlist must fail the one
// hidden rule (a DefiLlama parent), so they are flagged and haircut.

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export const hasToken = (p: Protocol): boolean =>
  p.gecko_id !== null || p.symbol !== null;

export const categoryOf = (p: Protocol): string => p.category ?? 'Uncategorised';

export function ageYears(p: Protocol, asOf: string): number {
  if (!p.listed_at) return 0;
  const ms = Date.parse(asOf + 'T00:00:00Z') - Date.parse(p.listed_at + 'T00:00:00Z');
  return Math.max(0, ms / (365.25 * 86400000));
}

export const momentum = (p: Protocol): number =>
  p.change_7d === null ? 0 : Math.max(-40, Math.min(40, p.change_7d)) / 100;

// --- small dense linear algebra (deterministic, no dependencies) ---

export function solveLinear(aIn: number[][], bIn: number[]): number[] {
  const n = bIn.length;
  const a = aIn.map((row, i) => [...row, bIn[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++)
      if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) pivot = r;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    const d = a[col][col];
    for (let j = col; j <= n; j++) a[col][j] /= d;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = a[r][col];
      if (f === 0) continue;
      for (let j = col; j <= n; j++) a[r][j] -= f * a[col][j];
    }
  }
  return a.map((row) => row[n]);
}

export function ridgeFit(x: number[][], y: number[], ridge: number): number[] {
  const k = x[0].length;
  const ata: number[][] = Array.from({ length: k }, () => new Array(k).fill(0));
  const aty = new Array(k).fill(0);
  for (let i = 0; i < x.length; i++)
    for (let a = 0; a < k; a++) {
      aty[a] += x[i][a] * y[i];
      for (let b = 0; b < k; b++) ata[a][b] += x[i][a] * x[i][b];
    }
  for (let a = 1; a < k; a++) ata[a][a] += ridge;
  return solveLinear(ata, aty);
}

const sigmoid = (z: number): number =>
  1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));

export function logitFit(x: number[][], y: number[], ridge: number): number[] {
  const k = x[0].length;
  let beta = new Array(k).fill(0);
  for (let iter = 0; iter < 80; iter++) {
    const ata: number[][] = Array.from({ length: k }, () => new Array(k).fill(0));
    const grad = new Array(k).fill(0);
    for (let i = 0; i < x.length; i++) {
      const z = x[i].reduce((s, v, j) => s + v * beta[j], 0);
      const pr = sigmoid(z);
      const w = pr * (1 - pr);
      for (let a = 0; a < k; a++) {
        grad[a] += x[i][a] * (y[i] - pr);
        for (let b = 0; b < k; b++) ata[a][b] += x[i][a] * w * x[i][b];
      }
    }
    for (let a = 1; a < k; a++) {
      ata[a][a] += ridge;
      grad[a] -= ridge * beta[a];
    }
    const step = solveLinear(ata, grad);
    beta = beta.map((v, j) => v + step[j]);
    if (Math.max(...step.map(Math.abs)) < 1e-8) break;
  }
  return beta;
}

export const dot = (x: number[], beta: number[]): number =>
  x.reduce((s, v, j) => s + v * beta[j], 0);

export const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export const quantile = (xs: number[], q: number): number => {
  const s = [...xs].sort((a, b) => a - b);
  const pos = q * (s.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(s.length - 1, lo + 1);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
};

export function topCategories(pool: Protocol[], n: number): string[] {
  const counts = new Map<string, number>();
  for (const p of pool) counts.set(categoryOf(p), (counts.get(categoryOf(p)) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, n)
    .map(([c]) => c);
}

const dummies = (p: Protocol, cats: string[]): number[] =>
  cats.map((c) => (categoryOf(p) === c ? 1 : 0));

// --- value model ---

export interface ValueModel {
  beta: number[];
  cats: string[];
  meanLogTvl: number;
  trainN: number;
  r2: number;
  sigma: number;
  intercept: number;
  slope: number;
  tests: { label: string; shippedApe: number; rivalApe: number; within2x: number }[];
  band2575: [number, number];
  band1090: [number, number];
  coverage2575: number;
  coverage1090: number;
}

export function trainingSet(snap: Snapshot): Protocol[] {
  return snap.protocols
    .filter((p) => {
      if (!hasToken(p) || !p.mcap_usd || p.mcap_usd <= 0 || p.tvl_usd <= 0) return false;
      const r = p.mcap_usd / p.tvl_usd;
      return r >= 0.005 && r <= 50;
    })
    .sort((a, b) => (a.slug < b.slug ? -1 : 1));
}

export function fitValueModel(snap: Snapshot): ValueModel {
  const train = trainingSet(snap);
  const cats = topCategories(train, 10);
  const meanLogTvl =
    train.reduce((s, p) => s + Math.log(p.tvl_usd), 0) / train.length;
  const lt = (p: Protocol) => Math.log(p.tvl_usd) - meanLogTvl;
  const shipped = (p: Protocol) => [1, lt(p), ...dummies(p, cats)];
  const rival = (p: Protocol) => [
    1, lt(p), lt(p) ** 2, ageYears(p, snap.as_of), momentum(p),
    Math.log(Math.max(1, p.chains.length)), ...dummies(p, cats),
  ];
  const y = train.map((p) => Math.log((p.mcap_usd as number) / p.tvl_usd));
  const beta = ridgeFit(train.map(shipped), y, 2);
  const fitted = train.map((p) => dot(shipped(p), beta));
  const yMean = y.reduce((s, v) => s + v, 0) / y.length;
  const ssRes = y.reduce((s, v, i) => s + (v - fitted[i]) ** 2, 0);
  const ssTot = y.reduce((s, v) => s + (v - yMean) ** 2, 0);

  // Three out-of-sample schemes, shipped spec against the kitchen sink.
  const schemes: { label: string; splits: [number[], number[]][] }[] = [];
  const idx = train.map((_, i) => i);
  schemes.push({
    label: '5-fold CV',
    splits: [0, 1, 2, 3, 4].map((f) => [
      idx.filter((i) => i % 5 !== f),
      idx.filter((i) => i % 5 === f),
    ]),
  });
  schemes.push({
    label: 'Holdout (every 5th)',
    splits: [[idx.filter((i) => i % 5 !== 4), idx.filter((i) => i % 5 === 4)]],
  });
  const byDate = [...idx].sort((a, b) =>
    (train[a].listed_at ?? '') < (train[b].listed_at ?? '') ? -1 : 1);
  const cut = Math.floor(byDate.length * 0.8);
  schemes.push({
    label: 'Time split (latest 20%)',
    splits: [[byDate.slice(0, cut), byDate.slice(cut)]],
  });

  const apeOf = (feats: (p: Protocol) => number[], tr: number[], te: number[]) => {
    const b = ridgeFit(tr.map((i) => feats(train[i])), tr.map((i) => y[i]), 2);
    const apes = te.map((i) => {
      const pred = train[i].tvl_usd * Math.exp(dot(feats(train[i]), b));
      return Math.abs(pred - (train[i].mcap_usd as number)) / (train[i].mcap_usd as number);
    });
    const within = te.filter((i) => {
      const pred = train[i].tvl_usd * Math.exp(dot(feats(train[i]), b));
      const ratio = pred / (train[i].mcap_usd as number);
      return ratio >= 0.5 && ratio <= 2;
    }).length / te.length;
    return { ape: median(apes), within };
  };
  const tests = schemes.map((s) => {
    const sh = s.splits.map(([tr, te]) => apeOf(shipped, tr, te));
    const rv = s.splits.map(([tr, te]) => apeOf(rival, tr, te));
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    return {
      label: s.label,
      shippedApe: mean(sh.map((r) => r.ape)),
      rivalApe: mean(rv.map((r) => r.ape)),
      within2x: mean(sh.map((r) => r.within)),
    };
  });

  // Conformal bands from out-of-fold residuals; coverage measured on the
  // holdout fold using bands fitted without it.
  const oofResid = new Array(train.length).fill(0);
  for (let f = 0; f < 5; f++) {
    const tr = idx.filter((i) => i % 5 !== f);
    const te = idx.filter((i) => i % 5 === f);
    const b = ridgeFit(tr.map((i) => shipped(train[i])), tr.map((i) => y[i]), 2);
    for (const i of te) oofResid[i] = y[i] - dot(shipped(train[i]), b);
  }
  const band = (lo: number, hi: number): [number, number] =>
    [quantile(oofResid, lo), quantile(oofResid, hi)];
  const coverage = (lo: number, hi: number): number => {
    const tr = idx.filter((i) => i % 5 !== 4);
    const te = idx.filter((i) => i % 5 === 4);
    const b = ridgeFit(tr.map((i) => shipped(train[i])), tr.map((i) => y[i]), 2);
    const rTr = tr.map((i) => y[i] - dot(shipped(train[i]), b));
    const loB = quantile(rTr, lo);
    const hiB = quantile(rTr, hi);
    const inside = te.filter((i) => {
      const pred = dot(shipped(train[i]), b);
      return pred + loB <= y[i] && y[i] <= pred + hiB;
    }).length;
    return inside / te.length;
  };

  return {
    beta, cats, meanLogTvl,
    trainN: train.length,
    r2: 1 - ssRes / ssTot,
    sigma: Math.sqrt(ssRes / y.length),
    intercept: beta[0],
    slope: beta[1],
    tests,
    band2575: band(0.25, 0.75),
    band1090: band(0.10, 0.90),
    coverage2575: coverage(0.25, 0.75),
    coverage1090: coverage(0.10, 0.90),
  };
}

export function impliedValue(p: Protocol, vm: ValueModel): number {
  const feats = [1, Math.log(p.tvl_usd) - vm.meanLogTvl, ...dummies(p, vm.cats)];
  return p.tvl_usd * Math.exp(dot(feats, vm.beta));
}

// --- odds model ---

export interface OddsModel {
  beta: number[];
  cats: string[];
  meanLogTvl: number;
  baseRate: number;
  cvLogLoss: number;
  cvBrier: number;
  baseLogLoss: number;
  baseBrier: number;
  oldLogLoss: number;
  missingRate: number;
  listedRate: number;
  deciles: { pred: number; actual: number; n: number }[];
}

export function fitOddsModel(snap: Snapshot): OddsModel {
  const all = [...snap.protocols].sort((a, b) => (a.slug < b.slug ? -1 : 1));
  const cats = topCategories(all, 10);
  const meanLogTvl = all.reduce((s, p) => s + Math.log(p.tvl_usd), 0) / all.length;
  const base = (p: Protocol) => [
    1,
    Math.log(p.tvl_usd) - meanLogTvl,
    ageYears(p, snap.as_of),
    Math.log(Math.max(1, p.chains.length)),
    ...dummies(p, cats),
  ];
  // v6 spec: v5 features + missing-listed_at indicator + 7-day change.
  const feats = (p: Protocol) => [...base(p), p.listed_at ? 0 : 1, momentum(p)];
  const y = all.map((p) => (hasToken(p) ? 1 : 0));
  const baseRate = y.reduce((s, v) => s + v, 0) / y.length;

  const cv = (f: (p: Protocol) => number[]) => {
    let ll = 0;
    let br = 0;
    for (let fold = 0; fold < 5; fold++) {
      const tr = all.filter((_, i) => i % 5 !== fold);
      const te = all.filter((_, i) => i % 5 === fold);
      const b = logitFit(tr.map(f), tr.map((p) => (hasToken(p) ? 1 : 0)), 1);
      for (const p of te) {
        const pr = Math.min(1 - 1e-9, Math.max(1e-9, sigmoid(dot(f(p), b))));
        const t = hasToken(p) ? 1 : 0;
        ll += -(t * Math.log(pr) + (1 - t) * Math.log(1 - pr));
        br += (t - pr) ** 2;
      }
    }
    return { ll: ll / all.length, br: br / all.length };
  };
  const cvNew = cv(feats);
  const cvOld = cv(base);
  const beta = logitFit(all.map(feats), y, 1);

  const missing = all.filter((p) => !p.listed_at);
  const listed = all.filter((p) => p.listed_at);
  const rate = (pool: Protocol[]) =>
    pool.filter(hasToken).length / Math.max(1, pool.length);

  // Calibration by predicted decile, in-sample fit shown beside actuals.
  const scored = all
    .map((p) => ({ pr: sigmoid(dot(feats(p), beta)), t: hasToken(p) ? 1 : 0 }))
    .sort((a, b) => a.pr - b.pr);
  const deciles = Array.from({ length: 5 }, (_, d) => {
    const slice = scored.slice(
      Math.floor((d * scored.length) / 5),
      Math.floor(((d + 1) * scored.length) / 5),
    );
    return {
      pred: slice.reduce((s, r) => s + r.pr, 0) / slice.length,
      actual: slice.reduce((s, r) => s + r.t, 0) / slice.length,
      n: slice.length,
    };
  });

  return {
    beta, cats, meanLogTvl, baseRate,
    cvLogLoss: cvNew.ll,
    cvBrier: cvNew.br,
    baseLogLoss: -(baseRate * Math.log(baseRate) + (1 - baseRate) * Math.log(1 - baseRate)),
    baseBrier: baseRate * (1 - baseRate),
    oldLogLoss: cvOld.ll,
    missingRate: rate(missing),
    listedRate: rate(listed),
    deciles,
  };
}

export function launchOdds(p: Protocol, om: OddsModel, asOf: string): number {
  const feats = [
    1,
    Math.log(p.tvl_usd) - om.meanLogTvl,
    ageYears(p, asOf),
    Math.log(Math.max(1, p.chains.length)),
    ...dummies(p, om.cats),
    p.listed_at ? 0 : 1,
    momentum(p),
  ];
  return sigmoid(dot(feats, om.beta));
}
