import { describe, expect, it } from "vitest";
import type { GenerationFailure } from "@/hooks/useGeneration";
import type { TripRequest } from "@/lib/schemas/trip";
import { chainLabel, describeFailure, pickActiveDay, planningStatus, sharePath } from "./progress";

// ---------- Fixtures ----------

const request: TripRequest = {
  mode: "known",
  origin: { label: "London, United Kingdom", airportCode: "LHR" },
  destination: { city: "Lisbon", country: "Portugal", airportCode: "LIS" },
  durationDays: { min: 5, max: 7 },
  dateRange: { earliest: "2026-11-10", latest: "2026-11-20" },
  budget: { totalMinor: 150_000, perPerson: false, strictness: "strict" },
  party: { type: "family", adults: 2, children: [{ age: 4 }] },
  pace: "balanced",
  interests: ["food", "azulejos"],
  dietary: ["vegetarian"],
};

const days = [{ dayNumber: 1 }, { dayNumber: 2 }, { dayNumber: 3 }];

// ---------- Progress panel ----------

describe("planningStatus", () => {
  it("says nothing unless a plan is streaming", () => {
    expect(planningStatus({ status: "idle", request: null, daysArrived: 0 })).toBeNull();
    expect(planningStatus({ status: "done", request, daysArrived: 7 })).toBeNull();
    expect(planningStatus({ status: "error", request, daysArrived: 2 })).toBeNull();
  });

  it("names the destination before the first day arrives", () => {
    const copy = planningStatus({ status: "streaming", request, daysArrived: 0 });
    expect(copy?.title).toBe("Crafting Lisbon…");
    expect(copy?.detail).toContain("first day");
  });

  it("counts arrived days against the requested maximum", () => {
    const copy = planningStatus({ status: "streaming", request, daysArrived: 3 });
    expect(copy?.title).toBe("Crafting Lisbon…");
    expect(copy?.detail).toContain("3 of 7 days ready");
  });

  it("falls back to a request-free title when the destination is unknown", () => {
    const copy = planningStatus({ status: "streaming", request: null, daysArrived: 1 });
    expect(copy?.title).toBe("Crafting your trip…");
    expect(copy?.detail).toBe("1 day ready — the plan keeps filling in.");
  });
});

// ---------- Failure copy ----------

describe("describeFailure", () => {
  const cases: GenerationFailure[] = [
    { code: "validation_failed", message: "Invalid request" },
    { code: "all_engines_failed", message: "All engines failed" },
    { code: "midstream_interrupted", message: "Stream ended" },
    { code: "network_error", message: "Failed to fetch" },
    { code: "http_error", message: "Generation request failed (HTTP 500)" },
    { code: "invalid_response", message: "Unexpected generation failure" },
  ];

  it("explains each code differently", () => {
    const titles = cases.map((failure) => describeFailure(failure).title);
    expect(new Set(titles).size).toBe(cases.length);
  });

  it("only treats a rejected request as non-retryable", () => {
    const retryable = Object.fromEntries(
      cases.map((failure) => [failure.code, describeFailure(failure).retryable]),
    );
    expect(retryable.validation_failed).toBe(false);
    for (const failure of cases.filter((entry) => entry.code !== "validation_failed")) {
      expect(retryable[failure.code]).toBe(true);
    }
  });

  it("keeps the server's own message when there is one", () => {
    expect(describeFailure({ code: "http_error", message: "Generation request failed (HTTP 502)" }).detail).toContain(
      "HTTP 502",
    );
    expect(
      describeFailure({ code: "invalid_response", message: "Unknown generation failure" }).detail,
    ).toContain("Unknown generation failure");
  });

  it("tells the reader their answers survive a failure", () => {
    for (const failure of cases) {
      expect(describeFailure(failure).detail.toLowerCase()).toMatch(/untouched|still in the form|stay on screen|safe/);
    }
  });
});

// ---------- Day selection ----------

describe("pickActiveDay", () => {
  it("shows the first arrived day when nothing was chosen", () => {
    expect(pickActiveDay(days, null)).toBe(1);
    expect(pickActiveDay(days, undefined)).toBe(1);
  });

  it("honours a chosen day that exists", () => {
    expect(pickActiveDay(days, 3)).toBe(3);
  });

  it("falls back to the first day for a day that has not arrived yet", () => {
    expect(pickActiveDay(days, 6)).toBe(1);
  });

  it("returns null while no day has arrived", () => {
    expect(pickActiveDay([], 2)).toBeNull();
  });
});

// ---------- Link + chain ----------

describe("sharePath", () => {
  it("points at the stored-trip page", () => {
    expect(sharePath("clx123")).toBe("/trip/clx123");
  });

  it("escapes ids so the link cannot break the path", () => {
    expect(sharePath("a/b c")).toBe("/trip/a%2Fb%20c");
  });
});

describe("chainLabel", () => {
  it("reads left to right with arrows", () => {
    expect(chainLabel(["gemini", "groq", "mock"], (engine) => engine.toUpperCase())).toBe(
      "GEMINI → GROQ → MOCK",
    );
  });

  it("is empty for an empty chain", () => {
    expect(chainLabel([], (engine) => engine)).toBe("");
  });
});
