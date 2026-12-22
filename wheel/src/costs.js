/**
 * Fill model: a constant-product pool holding half its liquidity on each side.
 * Every fill pays price impact, the pool fee, extra slippage and a network fee.
 */
export function buy(usd, { priceUsd, liquidityUsd }, c) {
  const quoteSide = liquidityUsd / 2;
  const tokenSide = quoteSide / priceUsd;
  const net = Math.max(0, usd - c.networkFeeUsd) * (1 - c.poolFee);
  return ((tokenSide * net) / (quoteSide + net)) * (1 - c.extraSlippage);
}

export function sell(tokens, { priceUsd, liquidityUsd }, c) {
  if (!(liquidityUsd > 0) || !(priceUsd > 0)) return 0;
  const quoteSide = liquidityUsd / 2;
  const tokenSide = quoteSide / priceUsd;
  const gross = (quoteSide * tokens) / (tokenSide + tokens);
  return Math.max(0, gross * (1 - c.poolFee) * (1 - c.extraSlippage) - c.networkFeeUsd);
}

/** Fraction lost by buying and immediately selling at an unchanged price. */
export function roundTripCost(usd, quote, c) {
  return 1 - sell(buy(usd, quote, c), quote, c) / usd;
}
