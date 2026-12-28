/**
 * A portfolio does not hold enough positions for the requested analysis.
 *
 * NOT a server fault. A user with one holding asking for a correlation matrix
 * is in a perfectly normal state, and the route used to answer 500 "Failed to
 * calculate correlation matrix" — which says the product is broken when it is
 * the account that is empty. The route matched on error message SUBSTRINGS
 * ("not found", "no holdings", "insufficient data"); this message contained
 * none of them, so it fell through to the 500.
 *
 * Typed so the route can `instanceof` it instead of sniffing prose that any
 * reword would silently break.
 */
export class InsufficientHoldingsError extends Error {
  constructor(
    readonly portfolioId: string,
    readonly required: number,
    readonly actual: number,
    analysis: string,
  ) {
    super(
      `Portfolio ${portfolioId} needs at least ${required} holdings for ${analysis} (has ${actual})`,
    );
    this.name = "InsufficientHoldingsError";
  }
}

/**
 * The holdings are fine but there are no usable prices for them. Also not a
 * server fault: a newly listed fund, a ticker the provider does not carry, or
 * a holding with no value yet. Thrown rather than answered with zeros.
 */
export class InsufficientPriceDataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InsufficientPriceDataError";
  }
}
