// Trip request form — pure state, validation (FR-002) and request mapping.
// Kept free of React so the rules can be unit-tested in the node environment.

import type { TripRequest } from "@/lib/schemas/trip";

export type PartyType = TripRequest["party"]["type"];
export type Pace = TripRequest["pace"];

export interface TripFormValues {
  /** Departure city — required by the TripRequest contract (`origin.label`). */
  originLabel: string;
  /** Destination as "City, Country"; split into the request fields on submit. */
  destination: string;
  /** Kept as strings: inputs are strings and "7 " is not a number yet. */
  durationMin: string;
  durationMax: string;
  earliest: string;
  latest: string;
  /** Euros as typed by the user; converted to integer cents on submit. */
  budgetAmount: string;
  budgetPerPerson: boolean;
  budgetStrict: boolean;
  partyType: PartyType;
  adults: string;
  childrenAges: string[];
  pace: Pace;
  interests: string[];
  dietary: string[];
}

export type TripFormErrors = Partial<Record<keyof TripFormValues, string>>;

export const initialValues: TripFormValues = {
  originLabel: "",
  destination: "",
  durationMin: "5",
  durationMax: "7",
  earliest: "",
  latest: "",
  budgetAmount: "",
  budgetPerPerson: false,
  budgetStrict: true,
  partyType: "couple",
  adults: "2",
  childrenAges: [],
  pace: "balanced",
  interests: [],
  dietary: [],
};

export const PACE_OPTIONS: { value: Pace; label: string; hint: string }[] = [
  { value: "relaxed", label: "Relaxed", hint: "1–2 stops a day" },
  { value: "balanced", label: "Balanced", hint: "3–4 stops a day" },
  { value: "packed", label: "Packed", hint: "5–6 stops a day" },
];

export const PARTY_OPTIONS: { value: PartyType; label: string }[] = [
  { value: "solo", label: "Solo" },
  { value: "couple", label: "Couple" },
  { value: "family", label: "Family" },
  { value: "friends", label: "Friends" },
];

/** `YYYY-MM-DD` that also survives a real calendar check (rejects 2026-02-31). */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Euros string → integer minor units. Returns null for anything not positive. */
export function parseBudgetMinor(input: string): number | null {
  // Commas are treated as thousands separators ("1,500" → 1500).
  const cleaned = input.replace(/[\s,]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, fraction = ""] = cleaned.split(".");
  const minor = Number(whole) * 100 + Number(`${fraction}00`.slice(0, 2));
  return Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}

/**
 * Money mask for the Amount field: keeps digits and one decimal point, groups
 * thousands with commas ("1500" → "1,500") and caps the fraction at 2 digits.
 * Commas typed by the user are dropped and re-added, so `parseBudgetMinor` still reads it.
 */
export function amountChars(input: string): string {
  const cleaned = input.replace(/[^\d.]/g, "");
  const dot = cleaned.indexOf(".");
  const wholeDigits = (dot === -1 ? cleaned : cleaned.slice(0, dot)).replace(/^0+(?=\d)/, "");
  const whole = wholeDigits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  if (dot === -1) return whole;
  const fraction = cleaned.slice(dot + 1).replace(/\./g, "").slice(0, 2);
  return `${whole}.${fraction}`;
}

/**
 * Caret position in the formatted amount: keeps the same number of significant characters
 * (digits and the decimal point) before the caret, so editing mid-number doesn't jump it.
 */
export function amountCaret(formatted: string, rawCaret: number, rawInput: string): number {
  const significantBefore = rawInput.slice(0, rawCaret).replace(/[^\d.]/g, "").length;
  if (significantBefore === 0) return 0;
  let seen = 0;
  for (let index = 0; index < formatted.length; index += 1) {
    if (/[\d.]/.test(formatted[index])) seen += 1;
    if (seen === significantBefore) return index + 1;
  }
  return formatted.length;
}

/** Keeps only 0–9, so a number field can't receive letters or symbols. */
export function digitsOnly(input: string): string {
  return input.replace(/\D/g, "");
}

function parseWholeNumber(input: string): number | null {
  const trimmed = input.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  return Number(trimmed);
}

/** Today's date as `YYYY-MM-DD` in local time, used as the earliest selectable day. */
export function todayIso(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

export function validateTripForm(values: TripFormValues, today: string = todayIso()): TripFormErrors {
  const errors: TripFormErrors = {};

  if (!values.originLabel.trim()) errors.originLabel = "Enter your departure city.";
  if (!values.destination.trim()) errors.destination = "Enter a destination city.";

  const min = parseWholeNumber(values.durationMin);
  const max = parseWholeNumber(values.durationMax);
  if (min === null || min < 1 || min > 30) {
    errors.durationMin = "Minimum must be 1–30 days.";
  }
  if (max === null || max < 1 || max > 30) {
    errors.durationMax = "Maximum must be 1–30 days.";
  }
  if (min !== null && max !== null && min >= 1 && max <= 30 && min > max) {
    errors.durationMin = "Minimum cannot exceed the maximum.";
  }

  const earliest = values.earliest.trim();
  const latest = values.latest.trim();
  if (earliest && latest) {
    if (!isIsoDate(earliest)) errors.earliest = "Enter a valid date.";
    else if (!isIsoDate(latest)) errors.latest = "Enter a valid date.";
    else if (earliest > latest) errors.earliest = "The start date must be before the end date.";
  } else if (earliest || latest) {
    const field = earliest ? "latest" : "earliest";
    errors[field] = "Enter both dates or neither.";
  }
  if (!errors.earliest && isIsoDate(earliest) && earliest < today) {
    errors.earliest = "The start date can't be in the past.";
  }
  if (!errors.latest && isIsoDate(latest) && latest < today) {
    errors.latest = "The end date can't be in the past.";
  }

  const budgetMinor = parseBudgetMinor(values.budgetAmount);
  if (budgetMinor === null) errors.budgetAmount = "Enter a budget above €0.";

  const adults = parseWholeNumber(values.adults);
  if (adults === null || adults < 1) errors.adults = "At least one adult is required.";
  if (adults !== null && adults > 12) errors.adults = "For more than 12 adults, contact us.";

  const badChildAge = values.childrenAges.some((age) => {
    const parsed = parseWholeNumber(age);
    return parsed === null || parsed < 0 || parsed > 17;
  });
  if (badChildAge) errors.childrenAges = "Child ages must be between 0 and 17.";

  return errors;
}

export function hasErrors(errors: TripFormErrors): boolean {
  return Object.keys(errors).length > 0;
}

/** Maps validated values to the shared `TripRequest` contract. */
export function toTripRequest(values: TripFormValues): TripRequest {
  const totalMinor = parseBudgetMinor(values.budgetAmount);
  if (totalMinor === null) throw new Error("toTripRequest called with an invalid budget");

  // "Lisbon, Portugal" → city + country. Country is optional; the engine can infer it.
  const [cityPart, ...countryParts] = values.destination.split(",");
  const city = cityPart.trim();
  const country = countryParts.join(",").trim();
  const earliest = values.earliest.trim();
  const latest = values.latest.trim();

  return {
    mode: "known",
    origin: { label: values.originLabel.trim() },
    destination: {
      city,
      ...(country ? { country } : {}),
    },
    durationDays: {
      min: Number(values.durationMin),
      max: Number(values.durationMax),
    },
    ...(earliest && latest ? { dateRange: { earliest, latest } } : {}),
    budget: {
      totalMinor,
      perPerson: values.budgetPerPerson,
      strictness: values.budgetStrict ? "strict" : "flexible",
    },
    party: {
      type: values.partyType,
      adults: Number(values.adults),
      children: values.childrenAges.map((age) => ({ age: Number(age) })),
    },
    pace: values.pace,
    interests: values.interests,
    dietary: values.dietary,
  };
}

/**
 * Double-submit gate. The submit button is disabled while in flight, but state
 * updates are async — this rejects a second click that lands in the same tick.
 */
export function createSubmitGuard() {
  let inFlight = false;
  return {
    begin(): boolean {
      if (inFlight) return false;
      inFlight = true;
      return true;
    },
    end(): void {
      inFlight = false;
    },
    get active(): boolean {
      return inFlight;
    },
  };
}

/** Tag input helper: trims, ignores blanks, drops case-insensitive duplicates. */
export function addTag(tags: string[], raw: string): string[] {
  const value = raw.trim();
  if (!value) return tags;
  if (tags.some((tag) => tag.toLowerCase() === value.toLowerCase())) return tags;
  return [...tags, value];
}

export function removeTag(tags: string[], value: string): string[] {
  return tags.filter((tag) => tag !== value);
}
