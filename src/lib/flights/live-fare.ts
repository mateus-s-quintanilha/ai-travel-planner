// TripCraft AI — live flight fare lookup (SerpApi Google Flights engine).
// Called only on explicit user action, never during planning, to keep the free quota.
// Prices are for all passengers in the search, so we divide by adults for per-person.

const SERPAPI_URL = "https://serpapi.com/search.json";
const TIMEOUT_MS = 8000;

export interface LiveFareQuery {
  originAirport: string;
  destAirport: string;
  departDate: string;
  returnDate: string;
  adults: number;
  currency: string;
}

export interface LiveFare {
  pricePerPersonMinor: number;
  currency: string;
  airline: string;
  snapshotAt: string;
}

/** Only the parts of the SerpApi response we read. */
interface SerpFlightOption {
  price?: unknown;
  flights?: { airline?: unknown }[];
}

/** Lowest per-person fare across best_flights and other_flights, or null if none. */
export function parseLiveFare(payload: unknown, adults: number, currency: string): LiveFare | null {
  const body = payload as { best_flights?: unknown; other_flights?: unknown } | null;
  const options = [
    ...(Array.isArray(body?.best_flights) ? body.best_flights : []),
    ...(Array.isArray(body?.other_flights) ? body.other_flights : []),
  ] as SerpFlightOption[];

  let best: LiveFare | null = null;
  for (const option of options) {
    if (typeof option.price !== "number" || !Number.isFinite(option.price) || option.price <= 0) {
      continue;
    }
    const perPersonMinor = Math.round((option.price / Math.max(1, adults)) * 100);
    if (best && perPersonMinor >= best.pricePerPersonMinor) continue;
    const airline = typeof option.flights?.[0]?.airline === "string" ? option.flights[0].airline : "";
    best = {
      pricePerPersonMinor: perPersonMinor,
      currency,
      airline,
      snapshotAt: new Date().toISOString(),
    };
  }
  return best;
}

export async function fetchLiveFare(query: LiveFareQuery, apiKey: string): Promise<LiveFare | null> {
  const url = new URL(SERPAPI_URL);
  url.searchParams.set("engine", "google_flights");
  url.searchParams.set("departure_id", query.originAirport);
  url.searchParams.set("arrival_id", query.destAirport);
  url.searchParams.set("outbound_date", query.departDate);
  url.searchParams.set("return_date", query.returnDate);
  url.searchParams.set("type", "1");
  url.searchParams.set("adults", String(query.adults));
  url.searchParams.set("currency", query.currency);
  url.searchParams.set("api_key", apiKey);

  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`SerpApi responded ${response.status}`);
  const payload: unknown = await response.json();
  const error = (payload as { error?: unknown } | null)?.error;
  if (typeof error === "string") throw new Error(error);
  return parseLiveFare(payload, query.adults, query.currency);
}
