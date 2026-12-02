// TripCraft AI — GET /api/places?q=<text> — city autocomplete for the destination field.
// Proxies the Photon geocoder (OpenStreetMap data) on the server: Nominatim's policy
// forbids client-side autocomplete, and Photon's demo server is best used from one place.
// Returns `{ places: [{ city, country, label }] }`; only city-level results are kept.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PHOTON_URL = "https://photon.komoot.io/api/";
const USER_AGENT = "TripCraft-AI/0.1 (trip planner; autocomplete)";
const MIN_QUERY_LENGTH = 2;
const MAX_RESULTS = 6;
const CITY_TYPES = new Set(["city", "town", "village"]);

export interface PlaceSuggestion {
  city: string;
  country: string;
  label: string;
}

/** Photon GeoJSON feature — only the fields we read. */
interface PhotonFeature {
  properties?: {
    name?: unknown;
    country?: unknown;
    type?: unknown;
    osm_value?: unknown;
  };
}

export function parsePhotonFeatures(payload: unknown): PlaceSuggestion[] {
  const features = (payload as { features?: PhotonFeature[] } | null)?.features;
  if (!Array.isArray(features)) return [];

  const seen = new Set<string>();
  const places: PlaceSuggestion[] = [];
  for (const feature of features) {
    const props = feature.properties ?? {};
    const city = typeof props.name === "string" ? props.name.trim() : "";
    const country = typeof props.country === "string" ? props.country.trim() : "";
    const kind = typeof props.osm_value === "string" ? props.osm_value : "";
    if (!city || !country || !CITY_TYPES.has(kind)) continue;

    const label = `${city}, ${country}`;
    if (seen.has(label)) continue;
    seen.add(label);
    places.push({ city, country, label });
    if (places.length === MAX_RESULTS) break;
  }
  return places;
}

export async function GET(request: Request): Promise<Response> {
  const q = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (q.length < MIN_QUERY_LENGTH) {
    return Response.json({ places: [] }, { headers: { "cache-control": "no-store" } });
  }

  const url = new URL(PHOTON_URL);
  url.searchParams.set("q", q);
  url.searchParams.set("limit", "15");
  url.searchParams.set("lang", "en");

  try {
    const upstream = await fetch(url, {
      headers: { "user-agent": USER_AGENT, accept: "application/json" },
      signal: AbortSignal.timeout(5000),
    });
    if (!upstream.ok) {
      return Response.json(
        { error: "upstream_error", message: "Place search is unavailable", places: [] },
        { status: 502, headers: { "cache-control": "no-store" } },
      );
    }
    const places = parsePhotonFeatures(await upstream.json());
    return Response.json({ places }, { headers: { "cache-control": "public, max-age=3600" } });
  } catch {
    return Response.json(
      { error: "upstream_error", message: "Place search is unavailable", places: [] },
      { status: 502, headers: { "cache-control": "no-store" } },
    );
  }
}
