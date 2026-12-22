import { roundTripCost } from "./costs.js";

/**
 * Each agent is a pure function returning { ok, score, reason }.
 * `ok: false` is a veto. Missing safety data is always a veto, never a pass.
 */
const block = (reason) => ({ ok: false, score: 0, reason });
const pass = (score, reason) => ({ ok: true, score: Math.min(1, Math.max(0, score)), reason });

const usd = (n) => "$" + Math.round(n).toLocaleString("en-US");
const pct = (n) => (n * 100).toFixed(1) + "%";

export const AGENTS = [
  { id: "launch", name: "Launch Scanner", stage: "screen", job: "Finds new tokens with real activity" },
  { id: "liquidity", name: "Liquidity Scanner", stage: "screen", job: "Prices the cost of getting in and out" },
  { id: "momentum", name: "Momentum", stage: "screen", job: "Wants buyers ahead of sellers right now" },
  { id: "late", name: "Late-Entry Guard", stage: "screen", job: "Refuses to chase a finished move" },
  { id: "security", name: "Contract Security", stage: "safety", job: "Checks mint, freeze, transfer tax and rug flags" },
  { id: "holders", name: "Holder Concentration", stage: "safety", job: "Checks who could dump on you" },
  { id: "developer", name: "Developer Watch", stage: "safety", job: "Checks whether the creator holds or sells" },
  { id: "volume", name: "Volume Intelligence", stage: "flow", job: "Detects wash trading" },
  { id: "money", name: "Smart Money Tracker", stage: "flow", job: "Follows net flow of the largest trades" },
  { id: "regime", name: "Market Regime", stage: "desk", job: "Stands down when most new tokens are falling" },
  { id: "risk", name: "Risk Manager", stage: "desk", job: "Caps size, open trades and daily loss" },
  { id: "execution", name: "Execution Engine", stage: "desk", job: "Combines scores and makes the final call" },
];

export const checks = {
  launch({ token, now }, c) {
    if (!token.createdAt) return block("Launch time unknown");
    const age = now - token.createdAt;
    const mins = Math.round(age / 60_000);
    if (age < c.minAgeMs) return block(`Only ${mins} min old`);
    if (age > c.maxAgeMs) return block(`${mins} min old, past the launch window`);
    const n = token.txns5m.buys + token.txns5m.sells;
    if (n < c.minTxns5m) return block(`Only ${n} trades in 5 min`);
    return pass(n / 200, `${mins} min old, ${n} trades in 5 min`);
  },

  liquidity({ token, size }, c) {
    if (!(token.liquidityUsd > 0)) return block("No measurable pool liquidity");
    if (token.liquidityUsd < c.minLiquidityUsd)
      return block(`${usd(token.liquidityUsd)} in the pool, needs ${usd(c.minLiquidityUsd)}`);
    const cost = roundTripCost(size, token, c);
    if (cost > c.maxRoundTripCost) return block(`Buying and selling back would cost ${pct(cost)}`);
    return pass(token.liquidityUsd / 100_000, `${usd(token.liquidityUsd)} in the pool, ${pct(cost)} round-trip cost`);
  },

  momentum({ token }) {
    const { buys, sells } = token.txns5m;
    const share = buys / Math.max(1, buys + sells);
    if (share < 0.5) return block(`Sellers lead: ${pct(1 - share)} of 5-min trades`);
    if (token.change5m <= 0) return block(`Price is ${token.change5m.toFixed(1)}% over 5 min`);
    return pass((share - 0.5) * 2 + token.change5m / 60, `${pct(share)} buys, +${token.change5m.toFixed(1)}% in 5 min`);
  },

  late({ token }, c) {
    if (token.change5m > c.maxChange5m) return block(`Already +${token.change5m.toFixed(0)}% in 5 min`);
    if (token.change1h > c.maxChange1h) return block(`Already +${token.change1h.toFixed(0)}% in 1 hour`);
    return pass(1 - Math.max(0, token.change1h) / c.maxChange1h, `${token.change1h.toFixed(0)}% over 1 hour`);
  },

  security({ safety }) {
    if (!safety) return block("No contract report available");
    if (safety.rugged) return block("Flagged as already rugged");
    if (safety.mintAuthority) return block("Mint authority active: supply can be inflated");
    if (safety.freezeAuthority) return block("Freeze authority active: your tokens can be locked");
    if (safety.transferFeePct > 0) return block(`${safety.transferFeePct}% transfer tax`);
    if (safety.dangers.length) return block(`Danger flag: ${safety.dangers[0]}`);
    return pass(1, "Mint and freeze revoked, no danger flags");
  },

  holders({ safety }, c) {
    if (!safety?.holders?.length) return block("No holder data available");
    const top = safety.holders.slice(0, 10);
    const sum = top.reduce((a, b) => a + b, 0);
    if (top[0] > c.maxSingleHolderPct) return block(`One wallet holds ${top[0].toFixed(1)}%`);
    if (sum > c.maxTopTenPct) return block(`Top 10 wallets hold ${sum.toFixed(1)}%`);
    return pass(1 - sum / c.maxTopTenPct, `Top 10 wallets hold ${sum.toFixed(1)}%`);
  },

  developer({ safety, previousDevPct }, c) {
    if (!safety || safety.devPct == null) return block("Creator wallet unknown");
    if (previousDevPct != null && safety.devPct < previousDevPct * 0.95)
      return block(`Creator is selling: ${previousDevPct.toFixed(2)}% to ${safety.devPct.toFixed(2)}%`);
    if (safety.devPct > c.maxDevPct) return block(`Creator still holds ${safety.devPct.toFixed(1)}%`);
    return pass(1 - safety.devPct / c.maxDevPct, `Creator holds ${safety.devPct.toFixed(1)}%`);
  },

  volume({ token, trades }, c) {
    const turnover = token.volume5m / token.liquidityUsd;
    if (turnover > c.maxVolumeToLiquidity5m) return block(`5-min volume is ${turnover.toFixed(1)}x the pool`);
    if (!trades || trades.length < 20) return block("Too few trades to rule out wash trading");
    const wallets = new Map();
    let total = 0;
    for (const t of trades) {
      const w = wallets.get(t.wallet) ?? { buy: 0, sell: 0 };
      w[t.side] += t.usd;
      total += t.usd;
      wallets.set(t.wallet, w);
    }
    if (!(total > 0)) return block("Trade sizes unavailable");
    let churn = 0;
    let largest = 0;
    for (const w of wallets.values()) {
      churn += 2 * Math.min(w.buy, w.sell);
      largest = Math.max(largest, w.buy + w.sell);
    }
    const perTrade = wallets.size / trades.length;
    if (perTrade < c.minWalletsPerTrade) return block(`${trades.length} trades from only ${wallets.size} wallets`);
    if (largest / total > c.maxTopWalletShare) return block(`One wallet is ${pct(largest / total)} of volume`);
    if (churn / total > c.maxRoundTripWalletShare) return block(`${pct(churn / total)} of volume is wallets trading in circles`);
    return pass(perTrade * (1 - churn / total) * 1.5, `${wallets.size} wallets across ${trades.length} trades`);
  },

  money({ trades }, c) {
    if (!trades?.length) return block("No trade data available");
    const big = trades.filter((t) => t.usd >= c.bigTradeUsd);
    if (big.length < 3) return pass(0.4, "Too few large trades to read");
    const total = big.reduce((a, t) => a + t.usd, 0);
    const net = big.reduce((a, t) => a + (t.side === "buy" ? t.usd : -t.usd), 0) / total;
    if (net < -0.2) return block(`Large trades are net selling (${pct(net)})`);
    return pass(0.5 + net / 2, `Large trades net ${pct(net)} across ${big.length}`);
  },

  regime({ breadth }, c) {
    if (breadth == null) return block("Too few tokens to read the market");
    if (breadth < c.minBreadth) return block(`Only ${pct(breadth)} of new tokens are up`);
    return pass(breadth, `${pct(breadth)} of new tokens are up`);
  },

  risk({ token, book, equity, size, now }, c) {
    if (book.holds(token.address)) return block("Already holding it");
    if (book.openCount() >= c.maxOpen) return block(`${c.maxOpen} trades already open`);
    if (equity < book.dayStart * (1 - c.dailyLossLimit)) return block(`Daily loss limit of ${pct(c.dailyLossLimit)} reached`);
    const last = book.lastExit[token.address];
    if (last && now - last < c.cooldownMs) return block("Traded recently, cooling down");
    if (size < c.minPositionUsd) return block(`Allowed size is under ${usd(c.minPositionUsd)}`);
    if (size > book.cash) return block("Not enough cash");
    return pass(1, `$${size.toFixed(2)} position, ${pct(size / equity)} of equity`);
  },

  execution({ scores }, c) {
    const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
    if (avg < c.minScore) return block(`Combined score ${avg.toFixed(2)} is under ${c.minScore}`);
    return pass(avg, `Combined score ${avg.toFixed(2)}`);
  },
};

/**
 * A fixed share of equity, never more than a sliver of the pool. Small accounts are
 * lifted to the minimum worth trading, but never past `maxPositionPct` of equity.
 */
export function positionSize(equity, token, c) {
  const wanted = Math.min(Math.max(equity * c.positionPct, c.minPositionUsd), equity * c.maxPositionPct);
  return Math.min(wanted, (token.liquidityUsd || 0) * c.maxPoolShare);
}
