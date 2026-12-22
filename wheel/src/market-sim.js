/**
 * Made-up market for tests and for trying the dashboard offline. Prices are a driftless
 * random walk plus rug pulls, so results here say nothing about real trading.
 */
export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NAMES = ["PLUM", "TOAD", "MOSS", "WISP", "BRINE", "GOOP", "FERN", "NACHO", "PIXL", "ZEST", "MURK", "TWIG", "BOOP", "SOCK", "YARN", "KELP"];

export class SimMarket {
  constructor(seed = 1) {
    this.r = seeded(seed);
    this.tokens = new Map();
    this.n = 0;
    this.t = null;
  }

  gauss() {
    return Math.sqrt(-2 * Math.log(1 - this.r())) * Math.cos(2 * Math.PI * this.r());
  }

  spawn(now) {
    const id = ++this.n;
    const shady = this.r() < 0.5;
    this.tokens.set(`sim-pool-${id}`, {
      address: `sim-token-${id}`, pool: `sim-pool-${id}`, symbol: NAMES[id % NAMES.length] + id, shady, washed: this.r() < 0.25,
      createdAt: now - this.r() * 40 * 60_000, priceUsd: 1e-5 * Math.exp(this.gauss()), liquidityUsd: 12_000 * Math.exp(this.gauss() * 0.8 + 0.8),
      heat: 0.3 + this.r(), history: [], devPct: shady ? this.r() * 12 : this.r() * 3, top: 1 + this.r() * (shady ? 14 : 5),
      mint: shady && this.r() < 0.4 ? "SimMintAuthority" : null,
    });
  }

  advance(now) {
    if (this.t === null) for (let i = 0; i < 60; i++) this.spawn(now);
    this.t ??= now - 10 * 60_000;
    while (this.t + 10_000 <= now) {
      this.t += 10_000;
      if (this.r() < 0.15) this.spawn(this.t);
      for (const [pool, k] of this.tokens) {
        const vol = 0.025 * k.heat;
        k.priceUsd *= Math.exp(this.gauss() * vol - (vol * vol) / 2);
        if (this.r() < (k.shady ? 0.0012 : 0.0002)) { k.priceUsd *= 0.03; k.liquidityUsd *= 0.03; }
        k.history.push(k.priceUsd);
        if (k.history.length > 361) k.history.shift();
        if (this.t - k.createdAt > 7 * 3_600_000) this.tokens.delete(pool);
      }
    }
  }

  async discover(now) {
    this.advance(now);
    return [...this.tokens.values()].map((k) => {
      const change = (n) => (k.priceUsd / (k.history.at(-n) ?? k.history[0]) - 1) * 100;
      const change5m = change(31);
      const n = Math.round(20 + k.heat * 120 * this.r());
      const buys = Math.round(n * Math.min(0.9, Math.max(0.1, 0.5 + change5m / 100 + this.gauss() * 0.05)));
      return {
        address: k.address, symbol: k.symbol, pool: k.pool, priceUsd: k.priceUsd, liquidityUsd: k.liquidityUsd, createdAt: k.createdAt,
        volume5m: k.liquidityUsd * k.heat * (k.washed ? 3 : 0.5), change5m, change1h: change(361), txns5m: { buys, sells: n - buys },
      };
    });
  }

  async quotes(pools, now) {
    this.advance(now);
    return new Map(pools.filter((p) => this.tokens.has(p)).map((p) => {
      const { priceUsd, liquidityUsd } = this.tokens.get(p);
      return [p, { priceUsd, liquidityUsd }];
    }));
  }

  async safety(address) {
    const k = [...this.tokens.values()].find((x) => x.address === address);
    return k && {
      rugged: false, mintAuthority: k.mint, freezeAuthority: null, transferFeePct: 0, dangers: [],
      holders: Array.from({ length: 10 }, (_, i) => k.top / (1 + i * 0.5)), devPct: k.devPct,
    };
  }

  async trades(pool) {
    const k = this.tokens.get(pool);
    const wallets = k.washed ? 12 : 140;
    return Array.from({ length: 200 }, () => ({
      wallet: `w${Math.floor(this.r() * wallets)}`, side: this.r() < 0.54 ? "buy" : "sell", usd: 60 * Math.exp(this.gauss()),
    }));
  }
}
