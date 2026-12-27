/**
 * What a paper order may be. Shared by the engine and the routes that accept
 * orders, and kept free of the engine's imports so a route can validate
 * without loading it.
 */

/**
 * A ticker as paper orders accept it: an uppercase letter, then up to nine
 * letters, digits, dots or dashes (BRK.B). The symbol travels into a market
 * data request path, so nothing else is let through.
 */
export const PAPER_SYMBOL_PATTERN = /^[A-Z][A-Z0-9.-]{0,9}$/;

/**
 * The order types the engine can fill honestly. Every order fills at once
 * against the current quote; there is no book to rest on and nothing watches
 * prices afterwards, so a stop that has not triggered, or a limit the market
 * has not reached, cannot be simulated and is refused.
 */
export const PAPER_ORDER_TYPES = ["market", "limit"] as const;
