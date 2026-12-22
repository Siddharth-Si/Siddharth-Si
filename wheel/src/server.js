import { createServer } from "node:http";
import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { config, research } from "./config.js";
import { Engine } from "./engine.js";
import { LiveMarket } from "./market-live.js";
import { SimMarket, seeded } from "./market-sim.js";

const { values: args } = parseArgs({
  options: {
    sim: { type: "boolean", default: false },
    research: { type: "boolean", default: false },
    port: { type: "string", default: "4173" },
    host: { type: "string", default: "127.0.0.1" },
    minutes: { type: "string" },
    seed: { type: "string", default: "1" },
  },
});

const mode = args.sim ? "sim" : args.research ? "research" : "live";
if (args.research) Object.assign(config, research);
const dir = new URL(`../data/${mode}/`, import.meta.url);
mkdirSync(dir, { recursive: true });
const stateFile = new URL("state.json", dir);
const tmpFile = new URL("state.json.tmp", dir);
const logFile = new URL("decisions.jsonl", dir);

// Simulated runs start fresh each time; live runs pick up where they stopped.
const saved = !args.sim && existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, "utf8")) : undefined;
const engine = new Engine({
  config, saved,
  market: args.sim ? new SimMarket(Number(args.seed)) : new LiveMarket(config),
  random: args.sim ? seeded(Number(args.seed) + 1) : Math.random,
  onDecision: (d) => appendFileSync(logFile, JSON.stringify(d) + "\n"),
});

let clock = Date.now();
const now = () => (args.sim ? clock : Date.now());

function save() {
  writeFileSync(tmpFile, JSON.stringify(engine));
  renameSync(tmpFile, stateFile);
}

const errors = {};
async function guarded(name, step) {
  try {
    await step();
    delete errors[name];
  } catch (e) {
    errors[name] = e.message;
    console.error(new Date().toISOString(), name, e.message);
  }
  engine.lastError = Object.values(errors)[0] ?? null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function loop(name, everyMs, step) {
  for (;;) {
    const t = Date.now();
    await guarded(name, step);
    await sleep(Math.max(250, everyMs - (Date.now() - t)));
  }
}

const page = new URL("../public/index.html", import.meta.url);
createServer((req, res) => {
  if (req.url === "/api/state") {
    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify({ mode, now: now(), ...engine.view() }));
  } else if (req.url === "/") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(readFileSync(page));
  } else {
    res.writeHead(404).end();
  }
}).listen(Number(args.port), args.host, () => {
  console.log(`${{ sim: "Simulated market", research: "Live market, paper money, fast test", live: "Live market, paper money" }[mode]}: http://${args.host}:${args.port}`);
});

function finish() {
  save();
  const { agents, twin } = engine.view().books;
  const line = (n, s) => `${n}: $${s.equity.toFixed(2)} after ${s.trades} trades, ${s.wins} won`;
  console.log(`${mode} | scanned ${engine.seen.size}, blocked ${engine.blocked.size}\n${line("Agents", agents.stats)}\n${line("Coin-flip twin", twin.stats)}`);
  process.exit(0);
}
process.on("SIGINT", finish);
process.on("SIGTERM", finish);
if (args.minutes) setTimeout(finish, Number(args.minutes) * 60_000);

if (args.sim) {
  let i = 0;
  loop("sim", 250, async () => {
    clock += config.tickMs;
    await engine.tick(clock);
    if (i++ % 12 === 0) await engine.scan(clock);
  });
} else {
  loop("prices", config.tickMs, () => engine.tick(Date.now()));
  loop("scan", config.scanMs, async () => { await engine.scan(Date.now()); save(); });
}
