// TripCraft AI — GET /api/hotel-rate — live nightly rate for one hotel, fetched on user request.
// Keeps the SerpApi key on the server. Returns `{ rate }` or `{ rate: null }` when the hotel is not listed.

import { fetchHotelRate } from "@/lib/hotels/live-rate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const NAME_MAX = 120;

export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const name = (params.get("name") ?? "").trim();
  const city = (params.get("city") ?? "").trim();
  const checkIn = params.get("checkIn") ?? "";
  const checkOut = params.get("checkOut") ?? "";
  const adults = Number(params.get("adults") ?? "1");
  const currency = (params.get("currency") ?? "EUR").toUpperCase();

  if (!name || name.length > NAME_MAX || !city || city.length > NAME_MAX) {
    return Response.json({ error: "invalid_query" }, { status: 400 });
  }
  if (!DATE.test(checkIn) || !DATE.test(checkOut) || checkOut <= checkIn) {
    return Response.json({ error: "invalid_query" }, { status: 400 });
  }
  if (!Number.isInteger(adults) || adults < 1 || adults > 9) {
    return Response.json({ error: "invalid_query" }, { status: 400 });
  }

  const apiKey = process.env.SERPAPI_API_KEY;
  if (!apiKey) {
    return Response.json({ error: "not_configured", message: "Live rates are not configured" }, { status: 503 });
  }

  try {
    const rate = await fetchHotelRate({ name, city, checkIn, checkOut, adults, currency }, apiKey);
    return Response.json({ rate }, { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json(
      { error: "upstream_error", message: "Live check unavailable" },
      { status: 502, headers: { "cache-control": "no-store" } },
    );
  }
}
