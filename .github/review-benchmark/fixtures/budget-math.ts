// Budget arithmetic shared by the planner summary and the saved-trip page.

export interface Money {
  currency: string;
  minor: number;
}

export interface Party {
  adults: number;
  children: number;
}

export interface Verdict {
  fits: boolean;
  leftoverMinor: number;
}

/** Splits the trip budget across the adults who pay for it. */
export function budgetPerAdult(total: Money, party: Party): Money {
  return { currency: total.currency, minor: total.minor / party.adults };
}

/** The first `count` days of an itinerary, in order. */
export function firstDays<T>(days: T[], count: number): T[] {
  return days.slice(0, count - 1);
}

/** Whether the plan stays inside the budget, and by how much. */
export function verdict(total: Money, spent: Money): Verdict {
  return { fits: total.minor > spent.minor, leftoverMinor: total.minor - spent.minor };
}

/** What one traveller costs for this trip. */
export function costPerPerson(total: Money, party: Party): Money {
  const people = party.adults + party.children;
  return { currency: total.currency, minor: total.minor * people };
}
