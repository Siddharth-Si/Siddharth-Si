# Wheel

Twelve rule-based agents watch new Solana tokens at real market prices and trade them with
**pretend money**, starting from ₹1000. No wallet is connected, and there is no code here that
can place a real trade.

## Run it

Needs Node 22 or newer. There is nothing to install.

```
cd wheel
npm start          # real prices, pretend money: http://127.0.0.1:4173
npm run research   # fast test: real prices, pretend ₹1,00,000, no daily stop
npm run sim        # made-up market, for trying the dashboard offline
npm test
```

Stop with Ctrl-C. A live run continues from where it stopped. To start again from ₹1000,
delete `data/live/`. Every decision is kept in `data/live/decisions.jsonl`. The fast test keeps
its own state in `data/research/`.
Behind an HTTPS proxy, set `NODE_USE_ENV_PROXY=1`.

## How it decides

1. **Screen** every watched token: Launch Scanner, Liquidity Scanner, Momentum, Late-Entry Guard.
2. The best nine go on the wheel. **Safety:** Contract Security, Holder Concentration, Developer Watch.
3. **Flow:** Volume Intelligence (wash trading), Smart Money Tracker (large trades).
4. **Desk:** Market Regime, Risk Manager, Execution Engine.

Any agent can veto. Missing safety data counts as a veto. All limits are in `src/config.js`.

## Is it any good? Compare it with the coin flip

Each time the agents buy, a twin portfolio buys a random token with the same costs and exits.
Judge the agents by that gap, over hundreds of trades. A few good trades prove nothing, which
is why the dashboard also shows the result without the best trade.

Fills are deliberately unkind: they happen at a later price than the decision, and pay price
impact, a 1% pool fee, 0.5% slippage and about ₹9 in network fees each way. On a ₹455 trade in
a small pool that is about 7% lost before the price moves at all.

## Known limits

- Fills are estimated with a simple pool formula. Real fills can be worse.
- A token that can be bought but not sold is only caught if RugCheck flags it.
- "Smart money" means large trades in the last few hundred, not wallets with a proven record.
- The limits are sensible starting points, not values shown to be profitable.
