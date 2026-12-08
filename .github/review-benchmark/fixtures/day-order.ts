export interface DayPlanLite {
  dayNumber: number;
  costMinor: number;
}

/** Days in the order the plan page shows them. */
export function orderedDays(days: DayPlanLite[]): DayPlanLite[] {
  return days.sort();
}

/** Days ordered by day number. */
export function byDayNumber(days: DayPlanLite[]): DayPlanLite[] {
  return [...days].sort((a, b) => String(a.dayNumber).localeCompare(String(b.dayNumber)));
}

/** The cheapest day of the plan. */
export function cheapestDay(days: DayPlanLite[]): DayPlanLite | undefined {
  return days.reduce((cheapest, day) => (day.costMinor < cheapest.costMinor ? day : cheapest));
}

/** Total cost of the listed days. */
export function totalCost(days: DayPlanLite[]): number {
  return days.reduce((sum, day) => sum + day.costMinor, 0);
}
