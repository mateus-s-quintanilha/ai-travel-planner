// TripCraft AI — the one place money is turned into text.
// Money crosses the whole app as integer minor units (cents); the client formats
// it and never re-parses model-written strings (contracts/api.md, FR-015).

export const DEFAULT_CURRENCY = "EUR";

/**
 * Format integer minor units as a localised currency string, e.g. 123456 → "€1,234.56".
 * Always two decimals so columns and comparisons line up.
 */
export function formatMoney(
  amountMinor: number,
  currency: string = DEFAULT_CURRENCY,
): string {
  return new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency,
  }).format(amountMinor / 100);
}

/** Convenience for the euro amounts that dominate the itinerary. */
export function formatEuro(amountMinor: number): string {
  return formatMoney(amountMinor, DEFAULT_CURRENCY);
}

/**
 * Provenance cost from the `done` frame: thousandths of a cent of USD
 * (`costMilliCents` = 4821 → "$0.048"). Three decimals: a generation can cost
 * well under a cent, so two would round everything to zero.
 */
export function formatGenerationCost(costMilliCents: number): string {
  const dollars = costMilliCents / 100_000;
  return `$${dollars.toFixed(3)}`;
}
