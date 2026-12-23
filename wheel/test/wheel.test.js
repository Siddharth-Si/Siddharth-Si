import test from "node:test";
import assert from "node:assert/strict";
import { config as c, research } from "../src/config.js";
import { buy, sell, roundTripCost } from "../src/costs.js";
import { AGENTS, checks, positionSize } from "../src/agents.js";
import { Book } from "../src/book.js";
import { Engine } from "../src/engine.js";
import { SimMarket, seeded } from "../src/market-sim.js";
import { parsePair, parseSafety } from "../src/market-live.js";

const quote = { priceUsd: 0.001, liquidityUsd: 50_000 };
const MIN = 60_000;
const token = {
  address: "A", pool: "P", symbol: "TOK", ...quote, createdAt: 0, volume5m: 9000, change5m: 8, change1h: 20,
  txns5m: { buys: 60, sells: 40 },
};
const safe = { rugged: false, mintAuthority: null, freezeAuthority: null, transferFeePct: 0, dangers: [], holders: [3, 2, 1], devPct: 1 };
const at = (price, liquidityUsd = 50_000) => new Map([["P", { priceUsd: price, liquidityUsd }]]);

function opened() {
  const b = new Book(c);
  b.order(token, 6.5, 0, []);
  b.step(at(0.001), 10_000);
  assert.equal(b.positions.length, 1);
  return b;
}

test("twelve agents, each with a check", () => {
  assert.equal(AGENTS.length, 12);
  for (const a of AGENTS) assert.equal(typeof checks[a.id], "function");
});

test("a round trip always loses money, and more in a thin pool", () => {
  assert.ok(sell(buy(100, quote, c), quote, c) < 100);
  assert.ok(roundTripCost(100, { ...quote, liquidityUsd: 2000 }, c) > roundTripCost(100, quote, c));
});

test("missing safety data is a veto", () => {
  for (const id of ["security", "holders", "developer"]) assert.equal(checks[id]({ safety: null }, c).ok, false);
  for (const id of ["volume", "money"]) assert.equal(checks[id]({ token, trades: null }, c).ok, false);
  assert.equal(parseSafety({ creator: "x" }), null);
});

test("mint authority, freeze authority and a selling creator are blocked", () => {
  assert.equal(checks.security({ safety: safe }, c).ok, true);
  assert.equal(checks.security({ safety: { ...safe, mintAuthority: "x" } }, c).ok, false);
  assert.equal(checks.security({ safety: { ...safe, freezeAuthority: "x" } }, c).ok, false);
  assert.match(checks.developer({ safety: safe, previousDevPct: 4 }, c).reason, /selling/);
});

test("wash trading is blocked and organic flow passes", () => {
  const flow = (wallets) => Array.from({ length: 100 }, (_, i) => ({ wallet: `w${i % wallets}`, side: i % 3 ? "buy" : "sell", usd: 50 }));
  assert.equal(checks.volume({ token, trades: flow(5) }, c).ok, false);
  assert.equal(checks.volume({ token, trades: flow(90) }, c).ok, true);
});

test("orders do not fill at the price that triggered them", () => {
  const b = new Book(c);
  b.order(token, 6.5, 0, []);
  b.step(at(0.001), 1000);
  assert.equal(b.positions.length, 0);
  b.step(at(0.00105), 10_000);
  assert.equal(b.positions[0].entryPrice, 0.00105);
});

test("an order is cancelled and refunded when price runs away", () => {
  const b = new Book(c);
  b.order(token, 6.5, 0, []);
  const [e] = b.step(at(0.0015), 10_000);
  assert.equal(e.type, "cancel");
  assert.equal(b.cash, c.startingCash);
});

test("a stop loss fills at the next price, not the stop price", () => {
  const b = opened();
  b.step(at(0.00079), 20_000);
  assert.equal(b.trades.length, 0);
  b.step(at(0.0004), 30_000);
  assert.equal(b.trades[0].reason, "Stop loss");
  assert.ok(b.trades[0].proceeds < 6.5 * 0.41);
});

test("trailing exit arms only after a gain", () => {
  const b = opened();
  b.step(at(0.0015), 20_000);
  b.step(at(0.00126), 30_000);
  b.step(at(0.00126), 40_000);
  assert.equal(b.trades[0].reason, "Trailing exit");
  assert.ok(b.trades[0].pnl > 0);
});

test("a vanished pool is written off to zero", () => {
  const b = opened();
  b.step(new Map(), 20_000);
  b.step(new Map(), 20_000 + c.writeOffMs);
  assert.equal(b.trades[0].proceeds, 0);
});

test("live pair parsing tolerates missing fields", () => {
  const t = parsePair({ baseToken: { address: "A", symbol: "X" }, pairAddress: "P", priceUsd: "0.1" });
  assert.equal(t.liquidityUsd, 0);
  assert.equal(checks.liquidity({ token: t, size: 5 }, c).ok, false);
});

test("a simulated day keeps the books balanced and survives a restart", async () => {
  // A larger account with no daily stop, so the day produces enough trades to check.
  const roomy = { ...c, startingCash: 1000, dailyLossLimit: 1 };
  const market = new SimMarket(1);
  let engine = new Engine({ market, config: roomy, random: seeded(2) });
  const start = Date.UTC(2026, 0, 1);
  for (let i = 0; i < 8640; i++) {
    const now = start + i * 10_000;
    await engine.tick(now);
    if (i % 3 === 0) await engine.scan(now);
    if (i === 4000) engine = new Engine({ market, config: roomy, random: seeded(9), saved: JSON.parse(JSON.stringify(engine)) });
    assert.ok(engine.agentsBook.openCount() <= c.maxOpen);
    assert.ok(engine.agentsBook.cash >= 0 && engine.twinBook.cash >= 0);
  }
  for (const b of [engine.agentsBook, engine.twinBook]) {
    assert.ok(b.trades.length > 20, `only ${b.trades.length} trades`);
    const open = [...b.positions.map((p) => p.cost), ...b.orders.map((o) => o.usd)].reduce((x, y) => x + y, 0);
    const pnl = b.trades.reduce((a, t) => a + t.pnl, 0);
    assert.ok(Math.abs(b.cash + open - roomy.startingCash - pnl) < 1e-6);
  }
  assert.ok(Math.abs(engine.agentsBook.trades.length - engine.twinBook.trades.length) <= c.maxOpen + engine.twinOwed);
});

test("the starting balance can take several losses and still trade", () => {
  const afterThreeStops = c.startingCash - 3 * 1.5;
  assert.ok(positionSize(afterThreeStops, token, c) >= c.minPositionUsd);
});

test("the fast test changes only balance, sizing and limits", () => {
  assert.deepEqual(Object.keys(research).sort(), ["dailyLossLimit", "maxOpen", "positionPct", "startingCash"]);
  const book = new Book({ ...c, ...research });
  const ctx = { token, book, equity: 1, size: 50, now: 0 };
  book.cash = 100;
  book.dayStart = 1000;
  assert.equal(checks.risk(ctx, { ...c, ...research }).ok, true);
});

test("tokens too new, too small or already doubled are blocked", () => {
  const now = 600 * MIN;
  assert.equal(checks.launch({ token: { ...token, createdAt: now - 60 * MIN }, now }, c).ok, true);
  assert.match(checks.launch({ token: { ...token, createdAt: now - 11 * MIN }, now }, c).reason, /Only 11 min old/);
  assert.equal(checks.liquidity({ token: { ...token, liquidityUsd: 16_000 }, size: 50 }, c).ok, false);
  assert.equal(checks.late({ token: { ...token, change1h: 140 } }, c).ok, false);
});
