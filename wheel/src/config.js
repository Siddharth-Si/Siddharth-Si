const MIN = 60_000;

export const config = {
  // ₹1000. The rate is fixed so currency moves do not look like trading results.
  startingCash: 1000 / 91,
  inrPerUsd: 91,

  // How often positions are priced, and how often new tokens are scanned.
  tickMs: 10_000,
  scanMs: 30_000,

  // Discovery
  minAgeMs: 5 * MIN,
  maxAgeMs: 6 * 60 * MIN,
  minTxns5m: 20,
  maxWatched: 240,
  wheelSlots: 9,

  // Agent limits
  minLiquidityUsd: 15_000,
  maxRoundTripCost: 0.08,
  maxVolumeToLiquidity5m: 5,
  minWalletsPerTrade: 0.25,
  maxRoundTripWalletShare: 0.6,
  maxTopWalletShare: 0.35,
  maxChange1h: 300,
  maxChange5m: 60,
  maxTopTenPct: 30,
  maxSingleHolderPct: 10,
  maxDevPct: 5,
  bigTradeUsd: 250,
  minBreadth: 0.25,
  minScore: 0.55,

  // Risk
  positionPct: 0.1,
  maxPositionPct: 0.9,
  maxPoolShare: 0.01,
  minPositionUsd: 5,
  maxOpen: 2,
  dailyLossLimit: 0.15,
  cooldownMs: 60 * MIN,

  // Exits
  stopLoss: 0.2,
  trailArm: 0.2,
  trailDrop: 0.15,
  maxHoldMs: 30 * MIN,
  liquidityCollapse: 0.4,
  writeOffMs: 5 * MIN,

  // Cost model, charged on every fill
  poolFee: 0.01,
  extraSlippage: 0.005,
  networkFeeUsd: 0.1,
  fillDelayMs: 5_000,
  maxEntryDrift: 0.1,
};

/**
 * Fast test: the same agents, prices and costs, with a larger pretend balance and no daily
 * stop, so enough trades to judge the strategy arrive in days. The fixed network fee is a
 * smaller share of these larger trades, so results flatter a ₹1000 account a little.
 */
export const research = {
  startingCash: 100_000 / 91,
  positionPct: 0.05,
  maxOpen: 10,
  dailyLossLimit: 1,
};
