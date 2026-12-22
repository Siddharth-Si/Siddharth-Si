import { buy, sell } from "./costs.js";

const DAY = 86_400_000;

/** A paper portfolio. Orders and exits decided now fill later, at a newer quote. */
export class Book {
  constructor(c, saved) {
    this.c = c;
    this.cash = c.startingCash;
    this.orders = [];
    this.positions = [];
    this.trades = [];
    this.equityCurve = [];
    this.lastExit = {};
    this.day = null;
    this.dayStart = c.startingCash;
    if (saved) Object.assign(this, saved);
  }

  toJSON() {
    const { c, ...rest } = this;
    return rest;
  }

  holds(address) {
    return [...this.positions, ...this.orders].some((p) => p.address === address);
  }

  openCount() {
    return this.positions.length + this.orders.length;
  }

  /** Cash plus what positions would fetch if sold now, after costs. */
  equity() {
    return this.cash + this.positions.reduce((a, p) => a + p.value, 0) + this.orders.reduce((a, o) => a + o.usd, 0);
  }

  order(token, usd, now, why) {
    this.cash -= usd;
    this.orders.push({ address: token.address, pool: token.pool, symbol: token.symbol, usd, seenPrice: token.priceUsd, t: now, why });
  }

  pools() {
    return [...this.positions, ...this.orders].map((p) => p.pool);
  }

  /** Apply fresh quotes (Map of pool to quote) requested at `now`. Returns log events. */
  step(quotes, now) {
    const c = this.c;
    const events = [];

    for (const p of [...this.positions]) {
      const q = quotes.get(p.pool);
      if (!q) {
        p.missingSince ??= now;
        if (now - p.missingSince >= c.writeOffMs) events.push(this.close(p, 0, now, "Pool vanished, written off"));
        continue;
      }
      p.missingSince = null;
      p.price = q.priceUsd;
      p.value = sell(p.tokens, q, c);
      p.peak = Math.max(p.peak, q.priceUsd);
      if (p.exit && now - p.exit.t >= c.fillDelayMs) {
        events.push(this.close(p, p.value, now, p.exit.reason));
        continue;
      }
      if (!p.exit) {
        const reason = this.exitReason(p, q, now);
        if (reason) p.exit = { reason, t: now };
      }
    }

    for (const o of [...this.orders]) {
      if (now - o.t < c.fillDelayMs) continue;
      const q = quotes.get(o.pool);
      const drift = q ? q.priceUsd / o.seenPrice - 1 : 0;
      this.orders.splice(this.orders.indexOf(o), 1);
      if (!q || !(q.liquidityUsd >= c.minLiquidityUsd) || Math.abs(drift) > c.maxEntryDrift) {
        this.cash += o.usd;
        const why = !q ? "Quote disappeared before the fill"
          : Math.abs(drift) > c.maxEntryDrift ? `Price moved ${(drift * 100).toFixed(1)}% before the fill`
          : "Liquidity fell before the fill";
        events.push({ type: "cancel", symbol: o.symbol, address: o.address, reason: why });
        continue;
      }
      const tokens = buy(o.usd, q, c);
      this.positions.push({
        address: o.address, pool: o.pool, symbol: o.symbol, why: o.why,
        openedAt: now, cost: o.usd, tokens, entryPrice: q.priceUsd, entryLiquidity: q.liquidityUsd,
        price: q.priceUsd, peak: q.priceUsd, value: sell(tokens, q, c), exit: null, missingSince: null,
      });
      events.push({ type: "enter", symbol: o.symbol, address: o.address, reason: `Bought $${o.usd.toFixed(2)}`, why: o.why });
    }

    this.mark(now);
    return events;
  }

  exitReason(p, q, now) {
    const c = this.c;
    const gain = q.priceUsd / p.entryPrice - 1;
    if (!(q.liquidityUsd >= p.entryLiquidity * c.liquidityCollapse)) return "Liquidity pulled";
    if (gain <= -c.stopLoss) return "Stop loss";
    if (p.peak / p.entryPrice - 1 >= c.trailArm && q.priceUsd <= p.peak * (1 - c.trailDrop)) return "Trailing exit";
    if (now - p.openedAt >= c.maxHoldMs) return "Time limit";
    return null;
  }

  close(p, proceeds, now, reason) {
    this.positions.splice(this.positions.indexOf(p), 1);
    this.cash += proceeds;
    this.lastExit[p.address] = now;
    const pnl = proceeds - p.cost;
    this.trades.push({ symbol: p.symbol, address: p.address, openedAt: p.openedAt, closedAt: now, cost: p.cost, proceeds, pnl, reason });
    return { type: "exit", symbol: p.symbol, address: p.address, reason, pnl };
  }

  mark(now) {
    const equity = this.equity();
    const day = Math.floor(now / DAY);
    if (day !== this.day) {
      this.day = day;
      this.dayStart = equity;
    }
    const last = this.equityCurve.at(-1);
    if (last && now - last[0] < 60_000) return;
    this.equityCurve.push([now, equity]);
    if (this.equityCurve.length > 3000) this.equityCurve = this.equityCurve.filter((_, i) => i % 2 === 0);
  }

  stats() {
    const wins = this.trades.filter((t) => t.pnl > 0);
    const won = wins.reduce((a, t) => a + t.pnl, 0);
    const lost = this.trades.reduce((a, t) => a + Math.min(0, t.pnl), 0);
    let peak = this.c.startingCash;
    let drawdown = 0;
    for (const [, e] of [...this.equityCurve, [0, this.equity()]]) {
      peak = Math.max(peak, e);
      drawdown = Math.max(drawdown, 1 - e / peak);
    }
    const best = this.trades.length ? Math.max(...this.trades.map((t) => t.pnl)) : 0;
    return {
      equity: this.equity(),
      pnl: this.equity() - this.c.startingCash,
      trades: this.trades.length,
      wins: wins.length,
      winRate: this.trades.length ? wins.length / this.trades.length : null,
      profitFactor: lost < 0 ? won / -lost : null,
      drawdown,
      closedPnlWithoutBest: won + lost - Math.max(0, best),
    };
  }
}
