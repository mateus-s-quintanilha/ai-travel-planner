// TripCraft AI — GET /api/trips/[id] (Phase 1, task T012).
// Returns a stored trip exactly as it was planned: the itinerary is read verbatim
// from the row and never re-validated, re-priced or regenerated, so the same trip
// renders identically across sessions (SC-006, contracts/api.md).
// `404` for an unknown id or a trip that has no stored itinerary yet.

import { db } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The columns the endpoint exposes — enough for the provenance line and saved page. */
export interface StoredTripRow {
  id: string;
  requestJson: string;
  itineraryJson: string | null;
  engineUsed: string | null;
  generationCostMilliCents: number | null;
  supersedesId: string | null;
  createdAt: Date;
}

/** Persistence seam so contract tests never touch the database. */
export interface TripReader {
  findById(id: string): Promise<StoredTripRow | null>;
}

export interface GetTripDeps {
  store?: TripReader;
}

const prismaReader: TripReader = {
  findById: (id) =>
    db.trip.findUnique({
      where: { id },
      select: {
        id: true,
        requestJson: true,
        itineraryJson: true,
        engineUsed: true,
        generationCostMilliCents: true,
        supersedesId: true,
        createdAt: true,
      },
    }),
};

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  return handleGetTrip(id);
}

export async function handleGetTrip(id: string, deps: GetTripDeps = {}): Promise<Response> {
  const reader = deps.store ?? prismaReader;

  let row: StoredTripRow | null;
  try {
    row = await reader.findById(id);
  } catch {
    return errorResponse(500, "internal_error", "Could not load the trip");
  }

  if (!row) return errorResponse(404, "not_found", `No trip with id "${id}"`);
  // Row exists but generation has not landed a stored itinerary yet.
  if (!row.itineraryJson) {
    return errorResponse(404, "not_ready", `Trip "${id}" has no stored itinerary yet`);
  }

  try {
    return Response.json(
      {
        id: row.id,
        request: JSON.parse(row.requestJson),
        itinerary: JSON.parse(row.itineraryJson),
        engineUsed: row.engineUsed,
        generationCostMilliCents: row.generationCostMilliCents,
        supersedesId: row.supersedesId,
        createdAt: row.createdAt.toISOString(),
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch {
    // Stored payloads are written from validated objects; unparseable means the row is corrupt.
    return errorResponse(500, "internal_error", "Stored trip is unreadable");
  }
}

function errorResponse(status: number, error: string, message: string): Response {
  return Response.json({ error, message }, { status, headers: { "cache-control": "no-store" } });
}
