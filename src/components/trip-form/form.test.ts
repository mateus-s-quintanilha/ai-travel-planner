import { describe, expect, it } from "vitest";
import {
  addTag,
  createSubmitGuard,
  hasErrors,
  initialValues,
  isIsoDate,
  parseBudgetMinor,
  removeTag,
  toTripRequest,
  validateTripForm,
  type TripFormValues,
} from "./form";

const valid: TripFormValues = {
  ...initialValues,
  originLabel: "Berlin, Germany",
  city: "Lisbon",
  country: "Portugal",
  durationMin: "7",
  durationMax: "7",
  earliest: "2026-11-10",
  latest: "2026-11-20",
  budgetAmount: "1500",
  budgetPerPerson: false,
  budgetStrict: true,
  partyType: "family",
  adults: "2",
  childrenAges: ["4"],
  pace: "balanced",
  interests: ["food"],
  dietary: ["vegetarian"],
};

describe("validateTripForm", () => {
  it("accepts a well-formed request", () => {
    expect(validateTripForm(valid)).toEqual({});
    expect(hasErrors(validateTripForm(valid))).toBe(false);
  });

  it("blocks a missing destination", () => {
    const errors = validateTripForm({ ...valid, city: "   " });
    expect(errors.city).toMatch(/destination city/i);
  });

  it("blocks a missing departure city", () => {
    const errors = validateTripForm({ ...valid, originLabel: "" });
    expect(errors.originLabel).toMatch(/departure city/i);
  });

  it("blocks min duration greater than max", () => {
    const errors = validateTripForm({ ...valid, durationMin: "9", durationMax: "7" });
    expect(errors.durationMin).toMatch(/cannot exceed/i);
  });

  it("blocks durations outside 1–30 days", () => {
    expect(validateTripForm({ ...valid, durationMin: "0" }).durationMin).toBeDefined();
    expect(validateTripForm({ ...valid, durationMax: "31" }).durationMax).toBeDefined();
    expect(validateTripForm({ ...valid, durationMax: "seven" }).durationMax).toBeDefined();
  });

  it("blocks non-positive or unparseable budgets", () => {
    expect(validateTripForm({ ...valid, budgetAmount: "0" }).budgetAmount).toBeDefined();
    expect(validateTripForm({ ...valid, budgetAmount: "-40" }).budgetAmount).toBeDefined();
    expect(validateTripForm({ ...valid, budgetAmount: "" }).budgetAmount).toBeDefined();
    expect(validateTripForm({ ...valid, budgetAmount: "lots" }).budgetAmount).toBeDefined();
  });

  it("blocks bad dates", () => {
    expect(
      validateTripForm({ ...valid, earliest: "2026-02-31" }).earliest,
    ).toMatch(/valid date/i);
    expect(
      validateTripForm({ ...valid, earliest: "2026-12-01", latest: "2026-11-01" }).earliest,
    ).toMatch(/before the end date/i);
  });

  it("requires both dates or neither", () => {
    expect(validateTripForm({ ...valid, latest: "" }).latest).toMatch(/both dates/i);
    expect(validateTripForm({ ...valid, earliest: "", latest: "" })).toEqual({});
  });

  it("blocks fewer than one adult", () => {
    expect(validateTripForm({ ...valid, adults: "0" }).adults).toMatch(/one adult/i);
    expect(validateTripForm({ ...valid, adults: "" }).adults).toMatch(/one adult/i);
  });

  it("blocks child ages outside 0–17", () => {
    expect(validateTripForm({ ...valid, childrenAges: ["18"] }).childrenAges).toBeDefined();
    expect(validateTripForm({ ...valid, childrenAges: [""] }).childrenAges).toBeDefined();
    expect(validateTripForm({ ...valid, childrenAges: ["0", "17"] }).childrenAges).toBeUndefined();
  });
});

describe("parseBudgetMinor", () => {
  it("converts euros to integer cents", () => {
    expect(parseBudgetMinor("1500")).toBe(150000);
    expect(parseBudgetMinor("1,500")).toBe(150000);
    expect(parseBudgetMinor("99.99")).toBe(9999);
    expect(parseBudgetMinor("0.5")).toBe(50);
  });

  it("rejects zero, negatives and malformed input", () => {
    expect(parseBudgetMinor("0")).toBeNull();
    expect(parseBudgetMinor("-1")).toBeNull();
    expect(parseBudgetMinor("12.345")).toBeNull();
    expect(parseBudgetMinor("€120")).toBeNull();
  });
});

describe("toTripRequest", () => {
  it("maps values onto the shared TripRequest contract", () => {
    expect(toTripRequest(valid)).toEqual({
      mode: "known",
      origin: { label: "Berlin, Germany" },
      destination: { city: "Lisbon", country: "Portugal" },
      durationDays: { min: 7, max: 7 },
      dateRange: { earliest: "2026-11-10", latest: "2026-11-20" },
      budget: { totalMinor: 150000, perPerson: false, strictness: "strict" },
      party: { type: "family", adults: 2, children: [{ age: 4 }] },
      pace: "balanced",
      interests: ["food"],
      dietary: ["vegetarian"],
    });
  });

  it("omits optional country and dates when empty", () => {
    const request = toTripRequest({
      ...valid,
      country: " ",
      earliest: "",
      latest: "",
      budgetStrict: false,
      budgetPerPerson: true,
    });

    expect(request.destination).toEqual({ city: "Lisbon" });
    expect(request.dateRange).toBeUndefined();
    expect(request.budget).toEqual({ totalMinor: 150000, perPerson: true, strictness: "flexible" });
    expect(request.party.children).toEqual([{ age: 4 }]);
  });
});

describe("createSubmitGuard", () => {
  it("rejects a second submit while the first is in flight", () => {
    const guard = createSubmitGuard();
    expect(guard.begin()).toBe(true);
    expect(guard.begin()).toBe(false);
    expect(guard.active).toBe(true);

    guard.end();
    expect(guard.begin()).toBe(true);
  });

  it("allows a retry after a failed submission", () => {
    const guard = createSubmitGuard();
    guard.begin();
    guard.end();
    expect(guard.begin()).toBe(true);
  });
});

describe("tag helpers", () => {
  it("trims, ignores blanks and drops case-insensitive duplicates", () => {
    expect(addTag([], "  food ")).toEqual(["food"]);
    expect(addTag(["food"], "   ")).toEqual(["food"]);
    expect(addTag(["food"], "Food")).toEqual(["food"]);
  });

  it("removes a tag", () => {
    expect(removeTag(["food", "art"], "art")).toEqual(["food"]);
  });
});

describe("isIsoDate", () => {
  it("accepts real calendar dates only", () => {
    expect(isIsoDate("2026-11-10")).toBe(true);
    expect(isIsoDate("2026-02-31")).toBe(false);
    expect(isIsoDate("10/11/2026")).toBe(false);
  });
});
