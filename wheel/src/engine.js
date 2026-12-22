import { AGENTS, checks, positionSize } from "./agents.js";
import { Book } from "./book.js";

const STAGE = Object.groupBy(AGENTS, (a) => a.stage);
const avg = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

export class Engine {
  /**
   * @param market  { discover, quotes, safety, trades } — live or simulated
   * @param random  used only by the coin-flip twin
   */
  constructor({ market, config, random = Math.random, saved, onDecision = () => {} }) {
    this.market = market;
    this.c = config;
    this.random = random;
    this.onDecision = onDecision;
    this.agentsBook = new Book(config, saved?.agentsBook);
    this.twinBook = new Book(config, saved?.twinBook);
    this.twinOwed = saved?.twinOwed ?? 0;
    this.startedAt = saved?.startedAt ?? null;
    this.seen = new Set(saved?.seen);
    this.blocked = new Set(saved?.blocked);
    this.tally = saved?.tally ?? Object.fromEntries(AGENTS.map((a) => [a.id, { pass: 0, block: 0, last: null }]));
    this.decisions = saved?.decisions ?? [];
    this.spins = saved?.spins ?? 0;
    this.devPct = new Map(saved?.devPct);
    this.lastBlock = new Map();
    this.wheel = null;
    this.lastError = null;
  }

  toJSON() {
    return {
      agentsBook: this.agentsBook, twinBook: this.twinBook, twinOwed: this.twinOwed, startedAt: this.startedAt,
      seen: [...this.seen], blocked: [...this.blocked], tally: this.tally, decisions: this.decisions, spins: this.spins,
      devPct: [...this.devPct],
    };
  }

  log(now, entry) {
    const d = { t: now, ...entry };
    this.decisions.push(d);
    if (this.decisions.length > 300) this.decisions.shift();
    this.onDecision(d);
  }

  ask(id, ctx) {
    const v = checks[id](ctx, this.c);
    const t = this.tally[id];
    t[v.ok ? "pass" : "block"]++;
    t.last = `${ctx.token.symbol}: ${v.reason}`;
    ctx.verdicts.push({ agent: id, ...v });
    return v.ok;
  }

  askAll(agents, ctx) {
    return agents.every((a) => this.ask(a.id, ctx));
  }

  /** Price open positions and fill orders. */
  async tick(now) {
    this.startedAt ??= now;
    const pools = [...new Set([...this.agentsBook.pools(), ...this.twinBook.pools()])];
    const quotes = pools.length ? await this.market.quotes(pools, now) : new Map();
    for (const e of this.agentsBook.step(quotes, now)) this.log(now, { book: "agents", ...e });
    for (const e of this.twinBook.step(quotes, now)) this.log(now, { book: "twin", ...e });
  }

  /** One spin of the wheel: discover, screen, inspect nine finalists, maybe trade one. */
  async scan(now) {
    const c = this.c;
    const tokens = await this.market.discover(now);
    for (const t of tokens) this.seen.add(t.address);

    const equity = this.agentsBook.equity();
    const tradable = tokens.filter((t) => t.liquidityUsd >= c.minLiquidityUsd);
    const breadth = tradable.length >= 5 ? tradable.filter((t) => t.change1h > 0).length / tradable.length : null;

    const finalists = [];
    for (const token of tokens) {
      const size = positionSize(equity, token, c);
      const ctx = { token, now, size: Math.max(size, c.minPositionUsd), verdicts: [] };
      if (this.askAll(STAGE.screen, ctx)) finalists.push(ctx);
      // Tokens that never cleared the launch check are noise, not rejections.
      else if (ctx.verdicts[0].ok) this.reject(ctx);
    }
    finalists.sort((a, b) => avg(b.verdicts.map((v) => v.score)) - avg(a.verdicts.map((v) => v.score)));

    const slots = finalists.slice(0, c.wheelSlots);
    let flowChecks = 0;
    const survivors = [];
    for (const ctx of slots) {
      const { token } = ctx;
      ctx.safety = await this.market.safety(token.address, now);
      ctx.previousDevPct = this.devPct.get(token.address);
      // Keep the highest reading so a creator who has sold stays blocked.
      if (ctx.safety?.devPct != null)
        this.devPct.set(token.address, Math.max(ctx.safety.devPct, ctx.previousDevPct ?? 0));
      if (!this.askAll(STAGE.safety, ctx)) { this.reject(ctx); continue; }
      if (flowChecks >= 2) { ctx.waiting = true; continue; }
      flowChecks++;
      ctx.trades = await this.market.trades(token.pool, now);
      if (!this.askAll(STAGE.flow, ctx)) { this.reject(ctx); continue; }
      survivors.push(ctx);
    }

    let picked = null;
    survivors.sort((a, b) => avg(b.verdicts.map((v) => v.score)) - avg(a.verdicts.map((v) => v.score)));
    for (const ctx of survivors) {
      Object.assign(ctx, {
        breadth, book: this.agentsBook, equity: this.agentsBook.equity(),
        scores: ctx.verdicts.map((v) => v.score),
      });
      ctx.size = positionSize(ctx.equity, ctx.token, c);
      if (picked) { ctx.waiting = true; continue; }
      if (!this.askAll(STAGE.desk, ctx)) { this.reject(ctx); continue; }
      picked = ctx;
      this.agentsBook.order(ctx.token, ctx.size, this.market.now?.() ?? now, ctx.verdicts);
      this.twinOwed++;
    }

    this.flipCoin(tradable, now);
    this.spins++;
    this.wheel = {
      spin: this.spins, t: now, picked: picked ? slots.indexOf(picked) : null,
      slots: slots.map((ctx) => {
        const last = ctx.verdicts.at(-1);
        return {
          symbol: ctx.token.symbol, address: ctx.token.address,
          status: ctx === picked ? "bought" : ctx.waiting ? "waiting" : "blocked",
          passed: ctx.verdicts.filter((v) => v.ok).length,
          agent: last.agent, reason: last.reason,
        };
      }),
    };
  }

  reject(ctx) {
    const { token, verdicts, now } = ctx;
    const v = verdicts.at(-1);
    this.blocked.add(token.address);
    if (this.lastBlock.get(token.address) === v.agent) return;
    this.lastBlock.set(token.address, v.agent);
    this.log(now, { type: "block", book: "agents", symbol: token.symbol, address: token.address, agent: v.agent, reason: v.reason });
  }

  /**
   * The twin buys one random tradable token for each trade the agents make, with
   * the same sizing, costs and exits. Any edge the agents have must show up as the gap.
   */
  flipCoin(tradable, now) {
    const book = this.twinBook;
    while (this.twinOwed > 0 && book.openCount() < this.c.maxOpen) {
      const pool = tradable.filter((t) => !book.holds(t.address) && now - (book.lastExit[t.address] ?? -Infinity) >= this.c.cooldownMs);
      if (!pool.length) return;
      const token = pool[Math.floor(this.random() * pool.length)];
      const size = positionSize(book.equity(), token, this.c);
      if (size < this.c.minPositionUsd || size > book.cash) return;
      book.order(token, size, this.market.now?.() ?? now, null);
      this.twinOwed--;
    }
  }

  view() {
    const book = (b) => ({
      stats: b.stats(), curve: b.equityCurve, trades: b.trades.slice(-50).reverse(),
      positions: b.positions.map(({ symbol, address, cost, value, openedAt, entryPrice, price, why }) =>
        ({ symbol, address, cost, value, openedAt, change: price / entryPrice - 1, why })),
    });
    return {
      startedAt: this.startedAt, startingCash: this.c.startingCash, inrPerUsd: this.c.inrPerUsd, scanned: this.seen.size, blocked: this.blocked.size,
      agents: AGENTS.map((a) => ({ ...a, ...this.tally[a.id] })),
      wheel: this.wheel, books: { agents: book(this.agentsBook), twin: book(this.twinBook) },
      decisions: this.decisions.slice(-120).reverse(), error: this.lastError,
    };
  }
}
