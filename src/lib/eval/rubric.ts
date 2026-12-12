// TripCraft AI — deterministic part of the Phase 2 rubric.
// Three of the six rubric keys can be checked with arithmetic, so the evaluator does
// not ask a model about facts it can measure: geo clustering (distance between stops
// inside a day), pace fit (activities per day against the requested pace) and budget
// fit (recomputed total against the request). The remaining keys — variety, local
// experience, schedule feasibility — go to the LLM judge (task T023).
// Every issue carries an actionable `fix`, because that text is what the planner gets
// back on the next revision.

import { z } from "zod";

import { GeoPoint, RubricKey, type DayPlan, type Itinerary, type TripRequest } from "@/lib/schemas/trip";

export type RubricKeyValue = z.infer<typeof RubricKey>;
type GeoPointValue = z.infer<typeof GeoPoint>;

/** One rubric line: 0–10, with the number that produced it. */
export interface RubricScore {
  key: RubricKeyValue;
  score: number;
  rationale: string;
}

/** One problem with a fix the planner can act on. Matches `EvaluationReport.issues`. */
export interface RubricIssue {
  severity: "critical" | "major" | "minor";
  key: RubricKeyValue;
  dayNumber?: number;
  description: string;
  fix: string;
}

export interface DeterministicVerdict {
  scores: RubricScore[];
  issues: RubricIssue[];
}

/** Activities per day that each pace asks for (project plan: 6/day is the hard cap). */
export const PACE_ACTIVITY_RANGE: Record<TripRequest["pace"], readonly [number, number]> = {
  relaxed: [2, 3],
  balanced: [3, 4],
  packed: [5, 6],
};

/** Above this mean hop inside a day the plan zigzags (the day no longer has one cluster). */
export const ZIGZAG_WARN_KM = 3;

/** A hop that alone breaks the one-neighborhood rule. */
export const ZIGZAG_FAIL_KM = 5;

const SLOT_ORDER = { morning: 0, afternoon: 1, evening: 2 } as const;

/** Great-circle distance in km. Coordinates come from the model, so it is only a proxy. */
export function distanceKm(a: GeoPointValue, b: GeoPointValue): number {
  const earthRadiusKm = 6371;
  const toRad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * earthRadiusKm * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Total distance walked between the day's stops, in visit order (time slot, then input order). */
export function dayWalkKm(day: DayPlan): number {
  const stops = day.activities
    .map((activity, index) => ({ activity, index }))
    .sort((a, b) => SLOT_ORDER[a.activity.timeSlot] - SLOT_ORDER[b.activity.timeSlot] || a.index - b.index)
    .map((entry) => entry.activity.geo);

  let total = 0;
  for (let i = 1; i < stops.length; i++) total += distanceKm(stops[i - 1], stops[i]);
  return Math.round(total * 10) / 10;
}

/** Mean hop between stops inside a day; 0 for a day with fewer than two stops. */
export function meanHopKm(day: DayPlan): number {
  const hops = Math.max(0, day.activities.length - 1);
  if (hops === 0) return 0;
  return Math.round((dayWalkKm(day) / hops) * 10) / 10;
}

/** 10 km-free, falling to 0 at 12 km of mean hop. */
function clusteringScore(meanHop: number): number {
  if (meanHop <= 1.5) return 10;
  const score = 10 - ((meanHop - 1.5) / (12 - 1.5)) * 10;
  return Math.round(Math.max(0, score) * 10) / 10;
}

/** Whole-party budget in minor units (perPerson multiplies by travellers). */
export function partyBudgetMinor(request: TripRequest): number {
  if (!request.budget.perPerson) return request.budget.totalMinor;
  const travellers = Math.max(1, request.party.adults + request.party.children.length);
  return request.budget.totalMinor * travellers;
}

/** 10 when the total lands in the target band, less the further it misses. */
export function budgetScore(totalMinor: number, budgetMinor: number, strictness: TripRequest["budget"]["strictness"]): number {
  if (budgetMinor <= 0) return 0;
  const ratio = totalMinor / budgetMinor;
  const garden = strictness === "strict" ? [0.85, 1] : [0.85, 1.1];
  const [low, high] = garden;

  if (ratio >= low && ratio <= high) return 10;
  if (ratio < low) {
    // Under-spending is a small miss: the plan stays honest, it just leaves money unused.
    const score = 10 - ((low - ratio) / low) * 30;
    return Math.round(Math.max(0, score) * 10) / 10;
  }
  // Over the ceiling is the expensive mistake, so it costs more per percent.
  const score = 10 - ((ratio - high) / high) * 70;
  return Math.round(Math.max(0, score) * 10) / 10;
}

/** Runs the three measurable checks and turns every miss into an actionable issue. */
export function evaluateDeterministic(itinerary: Itinerary, request: TripRequest): DeterministicVerdict {
  const scores: RubricScore[] = [];
  const issues: RubricIssue[] = [];

  // --- Geo clustering: one neighborhood per day, no zigzag ---
  const hops = itinerary.days.map((day) => ({ day, meanHop: meanHopKm(day) }));
  const worstHop = Math.max(0, ...hops.map((entry) => entry.meanHop));
  const meanOfHops = hops.length === 0 ? 0 : hops.reduce((sum, entry) => sum + entry.meanHop, 0) / hops.length;
  scores.push({
    key: "geoClustering",
    score: clusteringScore(meanOfHops),
    rationale: `Mean hop between stops is ${round(meanOfHops)} km per day (worst day ${worstHop} km).`,
  });
  for (const { day, meanHop } of hops) {
    if (meanHop < ZIGZAG_WARN_KM) continue;
    const far = farApartStops(day);
    issues.push({
      severity: meanHop >= ZIGZAG_FAIL_KM ? "major" : "minor",
      key: "geoClustering",
      dayNumber: day.dayNumber,
      description: `Day ${day.dayNumber} jumps ${meanHop} km between stops, so it is not one neighborhood.`,
      fix: `Keep day ${day.dayNumber} inside ${day.cluster}: replace ${far} with places within walking distance of the rest of the day.`,
    });
  }

  // --- Pace fit: activities per day against the requested pace ---
  const [minActivities, maxActivities] = PACE_ACTIVITY_RANGE[request.pace] ?? PACE_ACTIVITY_RANGE.balanced;
  const counts = itinerary.days.map((day) => day.activities.length);
  const totalActivities = counts.reduce((sum, count) => sum + count, 0);
  const avgActivities = counts.length === 0 ? 0 : totalActivities / counts.length;
  const distanceFromBand =
    avgActivities < minActivities ? minActivities - avgActivities : Math.max(0, avgActivities - maxActivities);
  scores.push({
    key: "paceFit",
    score: Math.round(Math.max(0, 10 - distanceFromBand * 3) * 10) / 10,
    rationale: `${round(avgActivities)} activities per day against a ${request.pace} target of ${minActivities}–${maxActivities}.`,
  });
  for (const day of itinerary.days) {
    const count = day.activities.length;
    if (count >= minActivities && count <= maxActivities) continue;
    const direction = count < minActivities ? "add" : "remove";
    issues.push({
      severity: Math.abs(count - (count < minActivities ? minActivities : maxActivities)) > 2 ? "major" : "minor",
      key: "paceFit",
      dayNumber: day.dayNumber,
      description: `Day ${day.dayNumber} has ${count} activities; a ${request.pace} day takes ${minActivities}–${maxActivities}.`,
      fix: `${direction === "add" ? "Add" : "Remove"} ${Math.abs(count - (count < minActivities ? minActivities : maxActivities))} activities on day ${day.dayNumber} to match the ${request.pace} pace, keeping the day inside ${day.cluster}.`,
    });
  }

  // --- Budget fit: the recomputed total against the request ---
  const budgetMinor = partyBudgetMinor(request);
  const totalMinor = itinerary.costBreakdown.totalMinor;
  const score = budgetScore(totalMinor, budgetMinor, request.budget.strictness);
  scores.push({
    key: "budgetFit",
    score,
    rationale: `Total ${formatEur(totalMinor)} against a ${request.budget.strictness} budget of ${formatEur(budgetMinor)}.`,
  });
  if (score < 10) {
    const ratio = totalMinor / budgetMinor;
    const over = ratio > 1;
    issues.push({
      severity: score < 5 ? "critical" : "major",
      key: "budgetFit",
      description: `Total ${formatEur(totalMinor)} is ${over ? "above" : "well under"} the ${formatEur(budgetMinor)} budget (${Math.round(ratio * 100)}%).`,
      fix: over
        ? `Lower the total to ${formatEur(budgetMinor)} or less: cheaper lodging, flights, meals and paid activities, same request.`
        : `Use more of the ${formatEur(budgetMinor)} budget (about 85–100%): upgrade lodging or add one paid activity per day, same request.`,
    });
  }

  return { scores, issues };
}

/** Names the two stops that make the day's longest hop, for the fix text. */
function farApartStops(day: DayPlan): string {
  const stops = [...day.activities].sort(
    (a, b) => SLOT_ORDER[a.timeSlot] - SLOT_ORDER[b.timeSlot],
  );
  let worst = { km: 0, from: stops[0]?.name, to: stops[1]?.name };
  for (let i = 1; i < stops.length; i++) {
    const km = distanceKm(stops[i - 1].geo, stops[i].geo);
    if (km > worst.km) worst = { km, from: stops[i - 1].name, to: stops[i].name };
  }
  return worst.from && worst.to ? `"${worst.from}" → "${worst.to}"` : "the far stop";
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

function formatEur(minor: number): string {
  const euros = Math.round(minor / 100);
  return `€${euros.toLocaleString("en-GB")}`;
}
