/** Live Solana market data from public, keyless APIs. Reads only; there is no way to trade. */
const DEX = "https://api.dexscreener.com";
const GECKO = "https://api.geckoterminal.com/api/v2/networks/solana";
const RUG = "https://api.rugcheck.xyz/v1/tokens";

const SOL = "So11111111111111111111111111111111111111112";
const QUOTES = new Set([
  SOL,
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
]);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const num = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);
const chunk = (xs, n) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

/** Serialises calls to one host, spaced by `gapMs`, retrying once on 429 or a network error. */
function client(gapMs) {
  let queue = Promise.resolve();
  const run = async (url) => {
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
        if (res.status === 404 || res.status === 400) return null;
        if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
        return await res.json();
      } catch (e) {
        if (attempt >= 1) throw new Error(e.cause?.code ? `${new URL(url).host}: ${e.cause.code}` : e.message);
        await sleep(5_000);
      }
    }
  };
  return (url) => {
    const result = queue.then(() => run(url));
    queue = result.catch(() => {}).then(() => sleep(gapMs));
    return result;
  };
}

export function parsePair(p) {
  return {
    address: p.baseToken.address, symbol: p.baseToken.symbol || "?", pool: p.pairAddress, dex: p.dexId,
    priceUsd: num(p.priceUsd), liquidityUsd: num(p.liquidity?.usd), createdAt: p.pairCreatedAt ?? null,
    volume5m: num(p.volume?.m5), change5m: num(p.priceChange?.m5), change1h: num(p.priceChange?.h1),
    txns5m: { buys: num(p.txns?.m5?.buys), sells: num(p.txns?.m5?.sells) },
  };
}

export function parseSafety(r) {
  // Without the on-chain account we cannot tell "revoked" from "unknown".
  if (!r?.token) return null;
  const known = r.knownAccounts ?? {};
  const isPool = (h) => [h.owner, h.address].some((a) => known[a]?.type === "AMM" || known[a]?.type === "LOCKER");
  const supply = num(r.token.supply);
  return {
    rugged: Boolean(r.rugged),
    mintAuthority: r.token.mintAuthority ?? r.mintAuthority ?? null,
    freezeAuthority: r.token.freezeAuthority ?? r.freezeAuthority ?? null,
    transferFeePct: num(r.transferFee?.pct),
    dangers: (r.risks ?? []).filter((x) => x.level === "danger").map((x) => x.name),
    holders: (r.topHolders ?? []).filter((h) => !isPool(h)).map((h) => num(h.pct)).sort((a, b) => b - a),
    devPct: r.creator && supply ? (num(r.creatorBalance) / supply) * 100 : null,
  };
}

export function parseTrades(r) {
  return (r?.data ?? []).map(({ attributes: a }) => ({
    wallet: a.tx_from_address, side: a.kind === "buy" ? "buy" : "sell", usd: num(a.volume_in_usd),
  }));
}

export class LiveMarket {
  constructor(c) {
    this.c = c;
    this.dex = client(250);
    this.gecko = client(6_000);
    this.rug = client(700);
    this.watched = new Map(); // address -> first seen
    this.cache = new Map();
    this.scans = 0;
  }

  now() {
    return Date.now();
  }

  async cached(key, ttl, load) {
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.t < ttl) return hit.value;
    const value = await load();
    this.cache.set(key, { t: Date.now(), value });
    if (this.cache.size > 1000) this.cache.delete(this.cache.keys().next().value);
    return value;
  }

  async discover() {
    const now = Date.now();
    const list = this.scans++ % 3 === 2 ? "trending_pools?duration=5m" : "new_pools?page=1";
    const [pools, profiles] = await Promise.allSettled([
      this.gecko(`${GECKO}/${list}`), this.dex(`${DEX}/token-profiles/latest/v1`),
    ]);
    const found = [];
    for (const p of pools.value?.data ?? [])
      for (const side of ["base_token", "quote_token"]) found.push(p.relationships?.[side]?.data?.id?.replace(/^solana_/, ""));
    for (const p of profiles.value ?? []) if (p.chainId === "solana") found.push(p.tokenAddress);
    if (pools.status === "rejected" && profiles.status === "rejected") throw pools.reason;
    for (const a of found) if (a && !QUOTES.has(a) && !this.watched.has(a)) this.watched.set(a, now);
    for (const [a, t] of this.watched) if (now - t > this.c.maxAgeMs) this.watched.delete(a);
    while (this.watched.size > this.c.maxWatched) this.watched.delete(this.watched.keys().next().value);

    const best = new Map();
    for (const group of chunk([...this.watched.keys()], 30)) {
      const pairs = (await this.dex(`${DEX}/tokens/v1/solana/${group.join(",")}`)) ?? [];
      for (const p of pairs) {
        if (!QUOTES.has(p.quoteToken?.address)) continue;
        const token = parsePair(p);
        if (!(token.priceUsd > 0)) continue;
        if (!best.has(token.address) || best.get(token.address).liquidityUsd < token.liquidityUsd) best.set(token.address, token);
      }
    }
    return [...best.values()];
  }

  async quotes(pools) {
    const out = new Map();
    for (const group of chunk(pools, 30)) {
      const r = await this.dex(`${DEX}/latest/dex/pairs/solana/${group.join(",")}`);
      for (const p of r?.pairs ?? []) {
        const { pool, priceUsd, liquidityUsd } = parsePair(p);
        if (priceUsd > 0) out.set(pool, { priceUsd, liquidityUsd });
      }
    }
    return out;
  }

  // A failed safety or trade lookup returns null, which the agents treat as a veto.
  safety(address) {
    return this.cached(`s:${address}`, 120_000, async () => parseSafety(await this.rug(`${RUG}/${address}/report`))).catch(() => null);
  }

  trades(pool) {
    return this.cached(`t:${pool}`, 60_000, async () => parseTrades(await this.gecko(`${GECKO}/pools/${pool}/trades`))).catch(() => null);
  }
}
