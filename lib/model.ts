// Token Radar, model "radar-4": what would a pre-token protocol's token be worth
// if its record stayed as it is? The answer is built only from the sealed snapshot.
//
// The peer multiple is the heart of the model. For each category, take the live-token
// protocols (they already trade, so their market cap is a fact) and price the category
// two ways: the median market-cap/TVL ratio, and the aggregate ratio (all the
// category's live market cap over all its live TVL, both from winsorized ratios). The
// protocols, whose ratios are noisy; the aggregate overweights the giants. The model
// blends the two half and half, so a category is priced like a typical dollar of TVL
// in it, not like its smallest or its largest member. Three guards keep one odd peer
// from setting the price:
//
//   1. winsorize: every live ratio is capped at the snapshot's own 95th percentile
//      of live ratios (3.62x here), so a protocol with $7M of TVL and a $2.6B market
//      cap cannot drag its whole category to the ceiling;
//   2. shrink: the blended multiple is pulled toward the global median with a prior
//      of 5 protocols, so thin categories stay close to the typical live protocol;
//   3. confidence cap: the shrunk multiple may not exceed 2.5x * n / (n + 3), so a
//      multiple built on one or two peers cannot reach the model's ceiling.
//
//   peerMultiple(category) = min(shrunk blend, confidence cap, 2.5)
//   base                   = tvl_usd * peerMultiple
//   growthMult             = 1 + dampened(change_7d) / 100 * 0.5, where a week's move
//                            is dampened as g / (1 + |g| / 100): a 44x week is mostly
//                            noise and must not set the price, so extreme prints fade
//                            toward +100% instead of being clamped at an arbitrary line
//   maturityMult           = 0.55 + 0.45 * (1 - exp(-age_days / 540)): time with no
//                            token matters most in the first year, then saturates — a
//                            protocol that has run for years without a token is overdue
//                            and proven, a three-month-old record is not
//   sizeMult               = 0.90 + 0.10 * min(tvl_usd / 500M, 1): TVL just above the
//                            $50M floor is thinner and less sticky, so it carries a
//                            small discount that fades out by $500M
//   breadthMult            = 1 + 0.02 * min(chains - 1, 5)
//   implied                = max(1, round(base * growthMult * maturityMult * sizeMult * breadthMult))
//
// GLOBAL_MEDIAN (0.205) is the snapshot's own global median live market-cap/TVL as
// stated in the kit: the typical live protocol trades at about a fifth of its TVL.
// No protocol name is ever special-cased; the same function scores every row.
//
// The board ranks every rankable pre-token protocol: the 40-protocol watchlist is the
// floor, and every other pre-token protocol that is not an exchange, not a versioned
// pool and not a wrapped / staked / bridged product of a token that already trades
// joins it. Live-token protocols are set aside and shown with their market caps.

export interface SnapshotProtocol {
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
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them and the sandbox varies them. */
export interface ModelConstants {
  global_median: number;
  shrink_prior: number;
  multiple_cap: number;
  winsor_percentile: number;
  confidence_prior: number;
  peer_blend: number;
  growth_weight: number;
  growth_dampen: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_scale: number;
  unknown_age_days: number;
  size_min: number;
  size_floor_tvl: number;
  breadth_weight: number;
  breadth_max_extra: number;
}

export const MODEL: ModelConstants = {
  global_median: 0.205,
  shrink_prior: 5,
  multiple_cap: 2.5,
  winsor_percentile: 95,
  confidence_prior: 3,
  peer_blend: 0.5,
  growth_weight: 0.5,
  growth_dampen: 100,
  maturity_floor: 0.55,
  maturity_range: 0.45,
  maturity_scale: 540,
  unknown_age_days: 365,
  size_min: 0.9,
  size_floor_tvl: 500_000_000,
  breadth_weight: 0.02,
  breadth_max_extra: 5,
};

export const MODEL_VERSION = 'radar-4';

/** How many live-token protocols the dashboard's Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

export interface BoardRow {
  rank: number;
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
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    peer_multiple: number;
    peer_live_count: number;
    base_value_usd: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    size_multiplier: number;
    breadth_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  peer_multiple: number;
  peer_live_count: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  size_multiplier: number;
  breadth_multiplier: number;
  watchlist: boolean;
  farm_steps: string[];
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** One category's peer-multiple inputs, as the dashboard's model view shows them. */
export interface PeerRow {
  category: string;
  live_count: number;
  median_ratio: number;
  aggregate_ratio: number;
  shrunk_multiple: number;
  confidence_cap: number;
  multiple: number;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  set_aside_size: number;
  winsor_cap: number;
  peers: PeerRow[];
  rows: RadarRow[];
  live: LiveRow[];
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Whole days from `listedAt` to `asOf`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The median of a sorted list of numbers (the average of the two middle values for even counts). */
function medianOf(sorted: number[]): number {
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * The winsorize cap: the given percentile of all live-token market-cap/TVL ratios
 * in the snapshot. Ratios above it are cut down to it before any category median
 * is taken, so one protocol with a tiny TVL and a huge market cap cannot set its
 * category's price. Computed from the snapshot itself, never a fixed number.
 */
export function winsorCap(snapshot: Snapshot, percentile: number = MODEL.winsor_percentile): number {
  const ratios = snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.tvl_usd > 0)
    .map((p) => (p.mcap_usd as number) / p.tvl_usd)
    .sort((a, b) => a - b);
  if (ratios.length === 0) return Number.POSITIVE_INFINITY;
  return ratios[Math.min(ratios.length - 1, Math.floor((percentile / 100) * (ratios.length - 1)))]!;
}

/**
 * Per-category peer statistics from the live-token protocols: each category's median
 * market-cap/TVL ratio (after winsorizing every ratio at the snapshot's 95th
 * percentile), its aggregate ratio (all the category's live market cap over all its
 * live TVL), and how many live protocols support it. The global median is the
 * model's stated constant, not recomputed per run, so the shrink target is stable.
 */
export function peerStats(snapshot: Snapshot): { stats: Map<string, { median: number; aggregate: number; count: number }>; winsorCap: number } {
  const cap = winsorCap(snapshot);
  const byCategory = new Map<string, number[]>();
  const sums = new Map<string, { mcap: number; tvl: number }>();
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.tvl_usd <= 0) continue;
    const key = p.category ?? 'Other';
    const list = byCategory.get(key) ?? [];
    const ratio = Math.min(p.mcap_usd / p.tvl_usd, cap);
    list.push(ratio);
    byCategory.set(key, list);
    const s = sums.get(key) ?? { mcap: 0, tvl: 0 };
    // The aggregate is built from winsorized ratios, so one protocol with $7M of
    // TVL and a $2.6B market cap cannot drag its whole category's aggregate up.
    s.mcap += ratio * p.tvl_usd;
    s.tvl += p.tvl_usd;
    sums.set(key, s);
  }
  const stats = new Map<string, { median: number; aggregate: number; count: number }>();
  for (const [key, ratios] of byCategory) {
    ratios.sort((a, b) => a - b);
    const s = sums.get(key)!;
    stats.set(key, { median: medianOf(ratios), aggregate: s.tvl > 0 ? s.mcap / s.tvl : 0, count: ratios.length });
  }
  return { stats, winsorCap: cap };
}

/** A category's peer multiple: the median and the aggregate ratio blended half and half, shrunk toward the global median, then capped twice — once by the model's ceiling and once by a confidence cap that grows with the number of live peers, so a multiple built on one or two peers cannot reach the ceiling. */
export function peerMultiple(category: string | null, stats: Map<string, { median: number; aggregate: number; count: number }>, model: ModelConstants = MODEL): { multiple: number; liveCount: number } {
  const entry = stats.get(category ?? 'Other');
  if (entry === undefined || entry.count === 0) return { multiple: model.global_median, liveCount: 0 };
  const blended = model.peer_blend * entry.median + (1 - model.peer_blend) * entry.aggregate;
  const shrunk = (entry.count * blended + model.shrink_prior * model.global_median) / (entry.count + model.shrink_prior);
  const confidenceCap = (model.multiple_cap * entry.count) / (entry.count + model.confidence_prior);
  return { multiple: Math.min(shrunk, confidenceCap, model.multiple_cap), liveCount: entry.count };
}

/** Every category's peer-multiple inputs, strongest multiple first, for the dashboard's model view. */
export function peerTable(stats: Map<string, { median: number; aggregate: number; count: number }>, model: ModelConstants = MODEL): PeerRow[] {
  const rows: PeerRow[] = [];
  for (const [category, entry] of stats) {
    const blended = model.peer_blend * entry.median + (1 - model.peer_blend) * entry.aggregate;
    const shrunk = (entry.count * blended + model.shrink_prior * model.global_median) / (entry.count + model.shrink_prior);
    const confidenceCap = (model.multiple_cap * entry.count) / (entry.count + model.confidence_prior);
    rows.push({
      category,
      live_count: entry.count,
      median_ratio: entry.median,
      aggregate_ratio: entry.aggregate,
      shrunk_multiple: shrunk,
      confidence_cap: confidenceCap,
      multiple: Math.min(shrunk, confidenceCap, model.multiple_cap),
    });
  }
  rows.sort((a, b) => b.multiple - a.multiple || (a.category < b.category ? -1 : a.category > b.category ? 1 : 0));
  return rows;
}

/** The multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  stats: Map<string, { median: number; aggregate: number; count: number }>,
  model: ModelConstants = MODEL,
): { implied: number; peerMultiple: number; peerLiveCount: number; base: number; growthPct: number; growthMult: number; maturityMult: number; sizeMult: number; breadthMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const { multiple, liveCount } = peerMultiple(protocol.category, stats, model);
  const base = protocol.tvl_usd * multiple;
  const rawGrowth = finite(protocol.change_7d, 0);
  // A week's move is dampened, not clamped: g / (1 + |g| / 100) fades an extreme
  // print toward +100% instead of letting a 44x week set the price. growthPct is
  // the dampened move the multiplier actually uses.
  const growthPct = rawGrowth / (1 + Math.abs(rawGrowth) / model.growth_dampen);
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  // Time with no token saturates: the first year matters most, then the curve flattens.
  const maturityMult = model.maturity_floor + model.maturity_range * (1 - Math.exp(-Math.max(ageForModel, 0) / model.maturity_scale));
  // Thin TVL just above the floor carries a small discount that fades out by $500M.
  const sizeMult = model.size_min + (1 - model.size_min) * Math.min(protocol.tvl_usd / model.size_floor_tvl, 1);
  const extraChains = Math.max(0, Math.min(protocol.chains.length - 1, model.breadth_max_extra));
  const breadthMult = 1 + model.breadth_weight * extraChains;
  const implied = Math.max(1, Math.round(base * growthMult * maturityMult * sizeMult * breadthMult));
  return { implied, peerMultiple: multiple, peerLiveCount: liveCount, base, growthPct, growthMult, maturityMult, sizeMult, breadthMult, age };
}

/** A name ending in a release marker is a versioned pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
/** Categories that are a wrapped, staked or bridged product of a token that already trades. */
const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);
/** A whole word that marks a wrapped or staked product. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
/** Exchange names: a protocol beginning with one is the exchange's own product. */
const EXCHANGE_NAMES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** Whether a protocol records no token at all (no market cap, no CoinGecko id, no symbol). */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/**
 * Whether a protocol is one the board may rank: pre-token, not an exchange, not a
 * versioned pool, and not a wrapped / staked / bridged product of a token that
 * already trades. This is the house watchlist's exclusion logic, applied to every
 * pre-token protocol, not only the 40 on the watchlist.
 */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category === 'CEX') return false;
  if (VERSIONED.test(p.name)) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_NAMES.some((e) => p.name.startsWith(e))) return false;
  return true;
}

/** The protocols the board ranks, strongest first, with ranks 1..n — plus the peer table and winsorize cap the dashboard shows. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; peers: PeerRow[]; winsorCap: number } {
  const { stats, winsorCap: cap } = peerStats(snapshot);
  const peers = peerTable(stats, model);
  const chosen = snapshot.protocols.filter(isRankable);
  const scored = chosen.map((p) => {
    const v = impliedValue(p, snapshot.as_of, stats, model);
    return { p, v };
  });
  scored.sort((a, b) => b.v.implied - a.v.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return {
    board: scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.v.age,
    implied_value_usd: s.v.implied,
    model: {
      peer_multiple: s.v.peerMultiple,
      peer_live_count: s.v.peerLiveCount,
      base_value_usd: Math.round(s.v.base),
      growth_pct: s.v.growthPct,
      growth_multiplier: s.v.growthMult,
      maturity_multiplier: s.v.maturityMult,
      size_multiplier: s.v.sizeMult,
      breadth_multiplier: s.v.breadthMult,
      age_days: s.v.age,
    },
    farm_steps: farmSteps(s.p, s.v.age).map(stepText),
    })),
    peers,
    winsorCap: cap,
  };
}

/** One farm step as a single string: its action, then its cost and time. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, tiered by the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's one action, in words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and leave the position open so it earns interest.`;
  if (c.includes('dex') || c.includes('leveraged farm')) return `Add $${capital} of liquidity to ${name}'s deepest pool on ${chain} and keep the position open.`;
  if (c.includes('yield aggregator') || c.includes('yield') || c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and hold the vault shares.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt token.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position.`;
  if (c.includes('prediction')) return `Fund $${capital} on ${name} and place one position in an open market.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it.`;
  if (c.includes('rwa')) return `Mint $${capital} of ${name}'s yield-bearing asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active.`;
  if (c.includes('payment')) return `Route $${capital} of payments through ${name} on ${chain} and keep the account active.`;
  if (c.includes('chain')) return `Bridge $${capital} of USDC to ${chain} and use it inside ${name}'s own apps.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/**
 * A protocol's farm plan: seven steps, eight when it runs on more than one chain
 * (the extra step repeats the core deposit on its second chain), each an action
 * with a cost and a time. The plan is derived from the protocol's own record
 * (category, chains, TVL, age), never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  const gas = capital >= 150 ? 8 : 4;
  const steps: FarmStep[] = [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline where nobody else can read it.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and about $${gas} of gas`,
      time: '15 minutes to set up',
    },
  ];
  if (p.chains.length > 1) {
    const second = p.chains[1]!;
    steps.push({
      text: `Repeat the same deposit on ${second}, the protocol's second chain, so the wallet is active on both chains and not only on ${chain}.`,
      cost: `$${capital} of capital and about $${gas} of gas`,
      time: '15 minutes to set up',
    });
  }
  steps.push(
    {
      text: `Do one qualifying action each week, such as a deposit, a borrow, a swap or a vote, so the wallet stays active.`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Watch for a launch signal: check the protocol's own site and docs once a week for a points season or a token announcement, and make the final deposit before any snapshot window it names.`,
      cost: 'nothing but the check',
      time: '10 minutes a week',
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes there.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it cleanly.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  );
  return steps;
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

function radarRow(row: BoardRow, watchlist: Set<string>): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    peer_multiple: row.model.peer_multiple,
    peer_live_count: row.model.peer_live_count,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    size_multiplier: row.model.size_multiplier,
    breadth_multiplier: row.model.breadth_multiplier,
    watchlist: watchlist.has(row.slug),
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const { board, peers, winsorCap } = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const watchlist = new Set(snapshot.watchlist);
  const early = board.filter((r) => !watchlist.has(r.slug)).length;
  const setAside = snapshot.protocols.filter((p) => isPreToken(p) && !isRankable(p)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    set_aside_size: setAside,
    winsor_cap: winsorCap,
    peers,
    rows: board.map((r) => radarRow(r, watchlist)),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `the board holds ${board.length} rows, outside the gate's 100 to 4000`;
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 1e14) {
      return `${r.slug} has implied value ${r.implied_value_usd}`;
    }
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `${r.slug} has a farm step of ${t.length} characters`;
    }
    if (typeof r.name !== 'string' || r.name.trim() === '') return `${r.slug} has no name`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
