export interface ControlDay {
  dayNumber: number;
  costMinor: number;
}

export interface ControlParty {
  adults: number;
  children: number;
}

/** Cost per adult, guarded against a party with no adults. */
export function perAdultCost(totalMinor: number, party: ControlParty): number {
  if (party.adults <= 0) return 0;
  return Math.round(totalMinor / party.adults);
}

/** The first `count` days, in the order given. */
export function firstDays(days: ControlDay[], count: number): ControlDay[] {
  return days.slice(0, count);
}

/** Days ordered by day number, ascending. */
export function sortedByDay(days: ControlDay[]): ControlDay[] {
  return [...days].sort((a, b) => a.dayNumber - b.dayNumber);
}

/** True when the total is at or under the budget. */
export function withinBudget(totalMinor: number, budgetMinor: number): boolean {
  return totalMinor <= budgetMinor;
}

/** Sum of the day costs, in minor units. */
export function sumCosts(days: ControlDay[]): number {
  return days.reduce((sum, day) => sum + day.costMinor, 0);
}
