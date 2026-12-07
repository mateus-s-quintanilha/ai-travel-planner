// TripCraft AI — loading a saved trip for the `/trip/[id]` page (task T019).
//
// The page shows a trip exactly as it was planned. Everything comes from the
// stored row through `handleGetTrip` — the same code path the API endpoint uses
// — so the page and the API can never disagree about what "not found" or "not
// ready" means. Nothing is re-generated, re-validated or re-priced (SC-006).

import { handleGetTrip, type TripReader } from "@/app/api/trips/[id]/route";
import type { Itinerary, TripRequest } from "@/lib/schemas/trip";

/** The stored trip as the page consumes it (the API's response body). */
export interface SavedTrip {
  id: string;
  request: TripRequest;
  itinerary: Itinerary;
  engineUsed: string | null;
  generationCostMilliCents: number | null;
  supersedesId: string | null;
  createdAt: string;
}

export type SavedTripFailure = "not_found" | "not_ready" | "unavailable";

export type LoadSavedTripResult =
  | { ok: true; trip: SavedTrip }
  | { ok: false; failure: SavedTripFailure; message: string };

export interface LoadTripDeps {
  /** Persistence seam so tests never touch the database. */
  store?: TripReader;
}

export async function loadSavedTrip(
  id: string,
  deps: LoadTripDeps = {},
): Promise<LoadSavedTripResult> {
  const response = await handleGetTrip(id, { store: deps.store });

  if (response.status === 200) {
    return { ok: true, trip: (await response.json()) as SavedTrip };
  }

  const body = (await response.json().catch(() => null)) as
    | { error?: string; message?: string }
    | null;

  const failure: SavedTripFailure =
    body?.error === "not_found"
      ? "not_found"
      : body?.error === "not_ready"
        ? "not_ready"
        : "unavailable";

  return { ok: false, failure, message: body?.message ?? "Could not load the trip" };
}

/** One earlier revision in the `supersedesId` chain (FR-021). */
export interface TripVersionSummary {
  id: string;
  engineUsed: string | null;
  createdAt: string;
}

/** How many earlier revisions the page links to before it stops walking the chain. */
export const MAX_LISTED_VERSIONS = 10;

/**
 * Every earlier revision of this trip, newest first. Regenerations are stored
 * as new rows pointing at the row they replaced, so the chain is walked
 * backwards from the current trip. A missing row or a cycle ends the walk
 * instead of throwing — the current trip still renders on its own.
 */
export async function loadEarlierVersions(
  trip: Pick<SavedTrip, "id" | "supersedesId">,
  deps: LoadTripDeps = {},
): Promise<TripVersionSummary[]> {
  const versions: TripVersionSummary[] = [];
  const seen = new Set([trip.id]);
  let next = trip.supersedesId;

  while (next && !seen.has(next) && versions.length < MAX_LISTED_VERSIONS) {
    seen.add(next);
    const previous = await loadSavedTrip(next, deps);
    if (!previous.ok) break;
    versions.push({
      id: previous.trip.id,
      engineUsed: previous.trip.engineUsed,
      createdAt: previous.trip.createdAt,
    });
    next = previous.trip.supersedesId;
  }

  return versions;
}
