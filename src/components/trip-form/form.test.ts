import { describe, expect, it } from "vitest";
import {
  addTag,
  amountCaret,
  amountChars,
  createSubmitGuard,
  digitsOnly,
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
  destination: "Lisbon, Portugal",
  durationMin: "7",
  durationMax: "7",
  earliest: "2027-11-10",
  latest: "2027-11-20",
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
    const errors = validateTripForm({ ...valid, destination: "   " });
    expect(errors.destination).toMatch(/destination city/i);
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

  it("blocks dates in the past", () => {
    const today = "2026-12-05";
    expect(
      validateTripForm({ ...valid, earliest: "2026-12-01", latest: "2026-12-10" }, today).earliest,
    ).toMatch(/can't be in the past/i);
    expect(
      validateTripForm({ ...valid, earliest: "2026-12-05", latest: "2026-12-01" }, today).latest,
    ).toMatch(/can't be in the past/i);
    expect(
      validateTripForm({ ...valid, earliest: "2026-12-05", latest: "2026-12-10" }, today),
    ).toEqual({});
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
      dateRange: { earliest: "2027-11-10", latest: "2027-11-20" },
      budget: { totalMinor: 150000, perPerson: false, strictness: "strict" },
      party: { type: "family", adults: 2, children: [{ age: 4 }] },
      pace: "balanced",
      interests: ["food"],
      dietary: ["vegetarian"],
    });
  });

  it("splits \"City, Country\" into the request fields", () => {
    expect(toTripRequest({ ...valid, destination: "Porto, Portugal" }).destination).toEqual({
      city: "Porto",
      country: "Portugal",
    });
  });

  it("omits optional country and dates when empty", () => {
    const request = toTripRequest({
      ...valid,
      destination: "Lisbon",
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

describe("amountChars (money mask)", () => {
  it("groups thousands with commas", () => {
    expect(amountChars("1500")).toBe("1,500");
    expect(amountChars("1,500")).toBe("1,500");
    expect(amountChars("1234567")).toBe("1,234,567");
  });

  it("keeps one decimal point and at most two decimals", () => {
    expect(amountChars("1500.5")).toBe("1,500.5");
    expect(amountChars("1234.567")).toBe("1,234.56");
    expect(amountChars("1.2.3")).toBe("1.23");
    expect(amountChars("1.")).toBe("1.");
  });

  it("drops letters, symbols and leading zeros", () => {
    expect(amountChars("€12a-b")).toBe("12");
    expect(amountChars("lots")).toBe("");
    expect(amountChars("0012")).toBe("12");
    expect(amountChars("0")).toBe("0");
  });
});

describe("amountCaret", () => {
  it("keeps the caret after the same digit when a digit is typed mid-number", () => {
    // User had "1,500", typed "2" after the "1": raw "12500", caret at 2.
    const formatted = amountChars("12500");
    expect(formatted).toBe("12,500");
    expect(amountCaret(formatted, 2, "12500")).toBe(2);
  });

  it("skips over the grouping comma when the caret lands after it", () => {
    // Typed "3" after "1,5" to give "1,503" -> "1,503"; caret after the 3 is index 5.
    const formatted = amountChars("1,503");
    expect(amountCaret(formatted, 4, "1,503")).toBe(4);
  });

  it("puts the caret at the start when nothing significant precedes it", () => {
    expect(amountCaret("1,500", 0, "€1500")).toBe(0);
  });

  it("defaults to the end when the caret is past the last significant character", () => {
    expect(amountCaret("1,500", 5, "1500")).toBe(5);
  });
});

describe("digitsOnly", () => {
  it("drops anything that isn't a digit", () => {
    expect(digitsOnly("7")).toBe("7");
    expect(digitsOnly("7a-.€")).toBe("7");
    expect(digitsOnly("abc")).toBe("");
  });
});

describe("isIsoDate", () => {
  it("accepts real calendar dates only", () => {
    expect(isIsoDate("2027-11-10")).toBe(true);
    expect(isIsoDate("2026-02-31")).toBe(false);
    expect(isIsoDate("10/11/2026")).toBe(false);
  });
});
