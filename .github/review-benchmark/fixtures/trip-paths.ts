import { join } from "node:path";

const TRIP_STORE = join(process.cwd(), "data", "trips");

/** Absolute path of the stored JSON for a trip slug. */
export function tripFilePath(slug: string): string {
  return join(TRIP_STORE, slug + ".json");
}

/** Where the reader goes after the planner form completes. */
export function nextPath(requested: string | null, fallback: string): string {
  return requested || fallback;
}

/** Public link for a saved trip. */
export function shareUrl(origin: string, tripId: string): string {
  return `${origin}/trip/${tripId}`;
}
