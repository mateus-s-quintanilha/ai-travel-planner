// TripCraft AI — live hotel rate lookup (SerpApi Google Hotels engine).
// Called only on explicit user action, never during planning, to keep the free quota.
// Returns null when the hotel is not listed for the dates, which usually means no rooms.

const SERPAPI_URL = "https://serpapi.com/search.json";
const TIMEOUT_MS = 8000;

export interface HotelRateQuery {
  name: string;
  city: string;
  checkIn: string;
  checkOut: string;
  adults: number;
  currency: string;
}

export interface HotelRate {
  pricePerNightMinor: number;
  currency: string;
  snapshotAt: string;
}

/** Only the parts of the SerpApi response we read. */
interface SerpHotelProperty {
  name?: unknown;
  rate_per_night?: { extracted_lowest?: unknown };
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Nightly rate for the first property whose name matches, or null if none matches. */
export function parseHotelRate(payload: unknown, hotelName: string, currency: string): HotelRate | null {
  const body = payload as { properties?: unknown } | null;
  const wanted = normalize(hotelName);
  if (!wanted || !Array.isArray(body?.properties)) return null;

  for (const property of body.properties as SerpHotelProperty[]) {
    if (typeof property.name !== "string") continue;
    const name = normalize(property.name);
    if (!name || !(name.includes(wanted) || wanted.includes(name))) continue;

    const nightly = property.rate_per_night?.extracted_lowest;
    if (typeof nightly !== "number" || !Number.isFinite(nightly) || nightly <= 0) continue;
    return {
      pricePerNightMinor: Math.round(nightly * 100),
      currency,
      snapshotAt: new Date().toISOString(),
    };
  }
  return null;
}

export async function fetchHotelRate(query: HotelRateQuery, apiKey: string): Promise<HotelRate | null> {
  const url = new URL(SERPAPI_URL);
  url.searchParams.set("engine", "google_hotels");
  url.searchParams.set("q", `${query.name}, ${query.city}`);
  url.searchParams.set("check_in_date", query.checkIn);
  url.searchParams.set("check_out_date", query.checkOut);
  url.searchParams.set("adults", String(query.adults));
  url.searchParams.set("currency", query.currency);
  url.searchParams.set("api_key", apiKey);

  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`SerpApi responded ${response.status}`);
  const payload: unknown = await response.json();
  const error = (payload as { error?: unknown } | null)?.error;
  if (typeof error === "string") throw new Error(error);
  return parseHotelRate(payload, query.name, query.currency);
}
