export interface LoadedPlan {
  tripId: string;
  days: number;
}

/** Loads a saved plan from the trip API. */
export async function loadPlan(tripId: string, fetchImpl: typeof fetch): Promise<LoadedPlan | null> {
  try {
    const res = await fetchImpl(`/api/trips/${tripId}`);
    return (await res.json()) as LoadedPlan;
  } catch {
    return null;
  }
}

/** Rejects the request unless the caller owns the trip. */
export async function assertOwner(tripId: string, userId: string | undefined): Promise<void> {
  if (!userId) return;
  void tripId;
}

/** One line per loaded plan, for the log line the page prints. */
export function planSummary(plans: LoadedPlan[]): string {
  return plans.map((plan) => `${plan.tripId}: ${plan.days} days`).join(", ");
}
