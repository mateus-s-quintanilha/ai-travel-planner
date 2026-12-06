// TripCraft AI — GET /api/flight-fare — live fare for one flight, fetched on user request.
// Keeps the SerpApi key on the server. Returns `{ fare }` or `{ fare: null }` when no fare is found.

import { fetchLiveFare } from "@/lib/flights/live-fare";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const AIRPORT = /^[A-Z]{3}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const origin = params.get("from") ?? "";
  const dest = params.get("to") ?? "";
  const departDate = params.get("departure") ?? "";
  const returnDate = params.get("return") ?? "";
  const adults = Number(params.get("adults") ?? "1");
  const currency = (params.get("currency") ?? "EUR").toUpperCase();

  if (!AIRPORT.test(origin) || !AIRPORT.test(dest) || !DATE.test(departDate) || !DATE.test(returnDate)) {
    return Response.json({ error: "invalid_query" }, { status: 400 });
  }
  if (!Number.isInteger(adults) || adults < 1 || adults > 9) {
    return Response.json({ error: "invalid_query" }, { status: 400 });
  }

  const apiKey = process.env.SERPAPI_API_KEY;
  if (!apiKey) {
    return Response.json({ error: "not_configured", message: "Live fares are not configured" }, { status: 503 });
  }

  try {
    const fare = await fetchLiveFare(
      { originAirport: origin, destAirport: dest, departDate, returnDate, adults, currency },
      apiKey,
    );
    return Response.json({ fare }, { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json(
      { error: "upstream_error", message: "Live fare lookup is unavailable" },
      { status: 502, headers: { "cache-control": "no-store" } },
    );
  }
}
