// Board construction: which protocols rank, what each row claims, and
// the costed farm plan a reader can act on.

import {
  hasToken, categoryOf, ageYears, impliedValue, launchOdds,
} from './model.ts';
import type {
  Protocol, Snapshot, ValueModel, OddsModel,
} from './model.ts';

const EXCLUDED_CATS = new Set([
  'Bridge', 'Canonical Bridge', 'Liquid Staking',
  'Liquid Restaking', 'Restaked BTC', 'CEX',
]);
const EXCHANGE_PREFIXES = [
  'Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini',
];
const VERSION_TAIL = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

// Every watchlist condition observable in the snapshot's ten fields.
// The one hidden condition is DefiLlama's parentProtocol record.
export function observableEligible(p: Protocol, floorUsd: number): boolean {
  if (p.tvl_usd < floorUsd || hasToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATS.has(p.category)) return false;
  if (VERSION_TAIL.test(p.name) || WRAPPED_WORD.test(p.name)) return false;
  return !EXCHANGE_PREFIXES.some((e) => p.name.startsWith(e));
}

// The board: every pre-token protocol that is not a wrapped, staked or
// bridged product of a traded token — the watchlist floor is a floor,
// never the whole board. 758 = 416 traded + 198 board + 144 excluded.
export function boardPool(snap: Snapshot): Protocol[] {
  return snap.protocols.filter((p) => {
    if (hasToken(p)) return false;
    if (p.category !== null && EXCLUDED_CATS.has(p.category)) return false;
    if (VERSION_TAIL.test(p.name) || WRAPPED_WORD.test(p.name)) return false;
    return !EXCHANGE_PREFIXES.some((e) => p.name.startsWith(e));
  });
}

export interface Row {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_years: number;
  watchlist: boolean;
  hidden_parent: boolean;
  raw_value_usd: number;
  p25_usd: number;
  p75_usd: number;
  p10_usd: number;
  p90_usd: number;
  odds: number;
  ev_usd: number;
  gas_usd: number;
  hours: number;
  net_usd: number;
  net_per_hour: number;
  verdict: string;
}

const GAS_BY_CHAIN: Record<string, number> = {
  Ethereum: 42, Bitcoin: 18, Solana: 1, Base: 2, Arbitrum: 2, Optimism: 2,
  Polygon: 1, BSC: 1, Avalanche: 2, Tron: 3, Hyperliquid: 2, Sui: 1,
  Aptos: 1, Near: 1, Ton: 1, Cosmos: 1, Injective: 1, Sei: 1, Berachain: 2,
};
// Gas on the home (first-listed) chain, where the farm plan starts.
export const gasFor = (p: Protocol): number =>
  GAS_BY_CHAIN[p.chains[0] ?? ''] ?? 6;

const HOURS_BY_FAMILY: Record<string, number> = {
  curator: 3, allocator: 3, dex: 5, lending: 4, yield: 4, derivatives: 6,
  rwa: 5, cdp: 4, bridge: 3, staking: 2, other: 4,
};

export function familyOf(p: Protocol): string {
  const c = categoryOf(p);
  if (c === 'Risk Curators') return 'curator';
  if (c === 'Onchain Capital Allocator') return 'allocator';
  if (['Dexs', 'DEX Aggregator'].includes(c)) return 'dex';
  if (c === 'Lending') return 'lending';
  if (['Yield', 'Yield Aggregator', 'Leveraged Farming'].includes(c)) return 'yield';
  if (['Derivatives', 'Options', 'Prediction Market'].includes(c)) return 'derivatives';
  if (c === 'RWA') return 'rwa';
  if (c === 'CDP') return 'cdp';
  if (c.includes('Bridge')) return 'bridge';
  if (c.includes('Staking')) return 'staking';
  return 'other';
}

const money = (v: number): string =>
  v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B`
  : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M`
  : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}k`
  : `$${Math.round(v)}`;

// Category-specific farm plans. Every step carries a cost or a time so
// criterion 3 is answered in the plan itself, not just the verdict.
export function farmSteps(
  p: Protocol, odds: number, gas: number, hours: number,
): string[] {
  const chain = p.chains[0] ?? 'its home chain';
  const fam = familyOf(p);
  const open = `Open ${p.name} on ${chain} and connect a fresh wallet kept only for this farm; budget about $${gas} of gas for the first session and 20 minutes to read its docs and points page.`;
  const size = `Size the position from the board, not from hype: TVL is ${money(p.tvl_usd)} and fitted launch odds are ${Math.round(odds * 100)}%, so cap the first deposit near 1% of your farm bankroll.`;
  const track = `Record every deposit, fee and date in a sheet; spend 10 minutes a week checking TVL and 7-day change, and stop adding if TVL falls 30% from entry.`;
  const exit = `Set an exit rule now: if no token or points programme is announced within 6 months, withdraw in one transaction (about $${gas} gas) and redeploy the capital.`;
  const middle: Record<string, string[]> = {
    curator: [
      `Pick the vault with the longest track record rather than the highest APY; compare its underlying markets for 30 minutes before depositing.`,
      `Deposit a stablecoin tranche first, then a second tranche two weeks later; two deposits a fortnight apart cost about $${gas * 2} gas and show sustained use.`,
      `If the curator runs a points or season programme, claim or register weekly — five minutes each week — so no epoch is missed.`,
      `Watch the vault's allocation changes monthly (15 minutes); a curator that rotates into illiquid collateral is a reason to halve the position.`,
    ],
    allocator: [
      `Choose the strategy sleeve whose assets you understand; spend 30 minutes reading what it allocates to and what fees it takes.`,
      `Enter in two tranches a fortnight apart (about $${gas * 2} gas total) so the account shows duration, not a one-day snapshot.`,
      `Rebalance or top up once a month in a single transaction; frequent small moves burn gas without adding signal.`,
      `Check whether allocations are reported on-chain; screenshot the dashboard monthly (5 minutes) as your own audit trail.`,
    ],
    dex: [
      `Provide liquidity to the deepest pool you can monitor, starting near $500; the deposit plus approval costs about $${gas * 2} gas on ${chain}.`,
      `Trade through the interface weekly with small swaps ($50-200, about $${gas} gas each) so volume and LP activity both register.`,
      `Claim and compound fees every two weeks (10 minutes); unclaimed fees earn nothing and prove nothing.`,
      `Watch impermanent loss against fees monthly; if IL passes fees by 2x for two straight months, cut the position in half.`,
    ],
    lending: [
      `Supply a blue-chip asset first and borrow a small amount against it; supply plus borrow costs about $${gas * 2} gas and uses both sides of the market.`,
      `Keep health factor above 1.8 and check it weekly for 5 minutes; a liquidation erases the farm and the capital.`,
      `Add a second collateral type after a month if rates stay sane; breadth of use is what points programmes usually reward.`,
      `Repay and re-borrow once a quarter (about $${gas * 2} gas) so the account shows a full credit cycle, not a static deposit.`,
    ],
    yield: [
      `Start with the vault whose underlying strategy you can explain in one sentence; 30 minutes of reading beats a blind deposit.`,
      `Deposit in two tranches two weeks apart (about $${gas * 2} gas) and leave both untouched for at least one full epoch.`,
      `Harvest or compound monthly in one transaction; daily compounding on ${chain} spends more on gas than it earns.`,
      `Compare realised yield with the headline APY after 60 days; a gap over half means the strategy is not what it claims.`,
    ],
    derivatives: [
      `Fund the account with margin you can afford to lose entirely; derivatives farms punish size, so start near $250.`,
      `Trade small and often rather than large and once: ten $100 trades over two weeks cost about $${gas * 10} in fees and gas.`,
      `Use limit orders and both sides of the book; market-making style activity is usually what volume programmes measure.`,
      `Review PnL and fees weekly for 15 minutes; if fees pass 5% of margin in a month with no points, stop.`,
    ],
    rwa: [
      `Complete any KYC or allowlist step first — allow 45 minutes and have ID ready; an unverified account earns nothing here.`,
      `Buy the smallest tranche that counts as a holder, then a second a month later; two entries cost about $${gas * 2} gas.`,
      `Hold through at least one distribution or reporting cycle and save every statement (5 minutes a month).`,
      `Check redemption terms before sizing up: a 90-day lock changes the maths completely, so read them in full once.`,
    ],
    cdp: [
      `Open a vault with over-collateralisation above 200% and mint a modest amount; opening costs about $${gas * 2} gas on ${chain}.`,
      `Use the minted stablecoin inside the ecosystem — one swap and one LP deposit a month, about $${gas * 2} gas.`,
      `Check collateral ratio weekly for 5 minutes and top up before it nears the liquidation line, never after.`,
      `Close and reopen once after a quarter if fees allow; a completed vault lifecycle is stronger signal than a dormant one.`,
    ],
    bridge: [
      `Bridge a round trip first with a small amount ($100-300); the pair of transfers costs about $${gas * 2} gas and tests both directions.`,
      `Repeat monthly with varied amounts and, if supported, a second destination chain; identical repeats look like sybil farming.`,
      `Keep bridge receipts and transaction hashes in your sheet — 2 minutes per transfer saves proving activity later.`,
      `Never bridge more than you can leave locked for a week; bridge delays are the risk, not the fee.`,
    ],
    staking: [
      `Stake the minimum that counts as an active staker, then add a second tranche a month later (about $${gas * 2} gas total).`,
      `Claim rewards monthly and restake them in the same session; compounding shows conviction and costs one transaction.`,
      `Read the unbonding period before sizing up — capital locked 21 days or more must be capital you do not need.`,
      `Vote or delegate if governance exists; five minutes a month of participation is cheap, visible signal.`,
    ],
    other: [
      `Use the core product the way a real user would for 30 minutes before depositing anything; note where points or seasons are mentioned.`,
      `Make a first deposit near 1% of your farm bankroll, then a second two weeks later (about $${gas * 2} gas for both).`,
      `Return weekly for one genuine action — a trade, deposit or claim — five minutes each, rather than one burst of activity.`,
      `Screenshot balances monthly and keep transaction hashes; proving early use later is worth more than extra size now.`,
    ],
  };
  return [open, size, ...(middle[fam] ?? middle.other), track, exit];
}

export function buildBoard(snap: Snapshot, vm: ValueModel, om: OddsModel): Row[] {
  const watch = new Set(snap.watchlist);
  const pool = boardPool(snap);
  const rows: Row[] = pool.map((p) => {
    const raw = impliedValue(p, vm);
    // Meets every observable rule at the floor yet is not watchlisted:
    // it must fail the hidden parent rule. Flag it, haircut x0.5, and
    // show both values — the flag is derived, the size is stated.
    const hiddenParent =
      observableEligible(p, snap.floor_usd) && !watch.has(p.slug);
    const value = hiddenParent ? raw * 0.5 : raw;
    const odds = launchOdds(p, om, snap.as_of);
    const gas = gasFor(p);
    const hours = HOURS_BY_FAMILY[familyOf(p)] ?? 4;
    const p25 = value * Math.exp(vm.band2575[0]);
    // Costed verdict: P25 value weighted by odds, net of gas and time
    // at $25/hour. Assumptions printed on the dashboard.
    const net = p25 * odds - (gas + hours * 25);
    return {
      slug: p.slug,
      name: p.name,
      rank: 0,
      implied_value_usd: Math.max(1, Math.round(value)),
      farm_steps: farmSteps(p, odds, gas, hours),
      category: categoryOf(p),
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      age_years: Math.round(ageYears(p, snap.as_of) * 10) / 10,
      watchlist: watch.has(p.slug),
      hidden_parent: hiddenParent,
      raw_value_usd: Math.round(raw),
      p25_usd: Math.round(p25),
      p75_usd: Math.round(value * Math.exp(vm.band2575[1])),
      p10_usd: Math.round(value * Math.exp(vm.band1090[0])),
      p90_usd: Math.round(value * Math.exp(vm.band1090[1])),
      odds: Math.round(odds * 1000) / 1000,
      ev_usd: Math.round(value * odds),
      gas_usd: gas,
      hours,
      net_usd: Math.round(net),
      net_per_hour: Math.round(net / hours),
      verdict: net > 50000 ? 'Farm first' : net > 5000 ? 'Farm'
        : net > 0 ? 'Small test' : 'Skip',
    };
  });
  rows.sort((a, b) =>
    b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : 1));
  rows.forEach((r, i) => { r.rank = i + 1; });
  return rows;
}
