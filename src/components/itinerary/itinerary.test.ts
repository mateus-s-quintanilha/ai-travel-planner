import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DayPlan, Itinerary } from "@/lib/schemas/trip";
import {
  formatEuro,
  formatGenerationCost,
  formatMoney,
} from "@/lib/format/money";
import { ActivityCard } from "./ActivityCard";
import { BudgetVerdict } from "./BudgetVerdict";
import { CostBreakdown } from "./CostBreakdown";
import { DayTabs } from "./DayTabs";
import { DemoBanner } from "./DemoBanner";
import { EstimateLabel } from "./EstimateLabel";
import { MealList } from "./MealList";
import { ProvenanceLine } from "./ProvenanceLine";
import {
  costRows,
  dayTabSummary,
  DEMO_BANNER_TEXT,
  formatDayDate,
  formatDuration,
  isDemoMode,
  engineLabel,
  flightSearchUrl,
  lodgingSearchUrl,
  sharePercent,
} from "./display";

// ---------- Fixtures ----------

const breakdown: Itinerary["costBreakdown"] = {
  flightsMinor: 90_000,
  lodgingMinor: 156_800,
  foodMinor: 42_300,
  activitiesMinor: 18_750,
  localTransportMinor: 4_200,
  totalMinor: 312_050,
  currency: "EUR",
};

const activity: DayPlan["activities"][number] = {
  name: "Gulbenkian Museum",
  type: "museum",
  geo: { lat: 38.7376, lng: -9.1546 },
  neighborhood: "Avenidas Novas",
  timeSlot: "morning",
  durationMin: 90,
  estCostMinor: 1_200,
  openingHours: "Tue–Sun 10:00–18:00, closed Mon",
  bookingRequired: true,
  kidFriendly: false,
  description: "Calouste Gulbenkian's private collection in a leafy garden.",
  tip: "Buy the combined garden ticket at the door.",
};

const day: DayPlan = {
  dayNumber: 2,
  date: "2026-06-03",
  cluster: "Belém",
  theme: "River views and pastries",
  activities: [activity],
  meals: [
    {
      type: "lunch",
      suggestion: "Casa Pastéis de Belém",
      dishToTry: "pastel de nata",
      priceBand: "€",
      geo: { lat: 38.6975, lng: -9.2032 },
    },
  ],
  transitNotes: "Tram 15E from Cais do Sodré, ~20 min",
  walkingKmEstimate: 4.2,
};

const secondDay: DayPlan = {
  ...day,
  dayNumber: 3,
  date: undefined,
  cluster: "Alfama",
  theme: undefined,
  activities: [],
  meals: [],
};

const markup = (element: Parameters<typeof renderToStaticMarkup>[0]) =>
  renderToStaticMarkup(element);

// ---------- Money formatting ----------

describe("flightSearchUrl", () => {
  it("builds a Kiwi deep link with the route and both dates", () => {
    const url = new URL(
      flightSearchUrl({
        originAirport: "DUB",
        destAirport: "LIS",
        departDate: "2027-03-08",
        returnDate: "2027-03-12",
      }),
    );
    expect(url.origin + url.pathname).toBe("https://www.kiwi.com/deep");
    expect(url.searchParams.get("from")).toBe("DUB");
    expect(url.searchParams.get("to")).toBe("LIS");
    expect(url.searchParams.get("departure")).toBe("2027-03-08");
    expect(url.searchParams.get("return")).toBe("2027-03-12");
  });
});

describe("lodgingSearchUrl", () => {
  it("searches Booking.com for the hotel in the city with the stay dates", () => {
    const url = new URL(
      lodgingSearchUrl({
        name: "Hotel Avenida Palace",
        city: "Lisbon",
        checkIn: "2027-03-08",
        checkOut: "2027-03-12",
      }),
    );
    expect(url.hostname).toBe("www.booking.com");
    expect(url.searchParams.get("ss")).toBe("Hotel Avenida Palace, Lisbon");
    expect(url.searchParams.get("checkin")).toBe("2027-03-08");
    expect(url.searchParams.get("checkout")).toBe("2027-03-12");
  });
});

describe("formatMoney", () => {
  it("renders integer cents as euros with two decimals", () => {
    expect(formatEuro(0)).toBe("€0.00");
    expect(formatEuro(5)).toBe("€0.05");
    expect(formatEuro(100)).toBe("€1.00");
    expect(formatEuro(99)).toBe("€0.99");
  });

  it("groups thousands exactly with no float drift", () => {
    expect(formatEuro(123_456)).toBe("€1,234.56");
    expect(formatEuro(312_050)).toBe("€3,120.50");
    expect(formatEuro(123_456_789)).toBe("€1,234,567.89");
    // 0.1 + 0.2 in floats is 0.30000000000000004; cents avoid it entirely.
    expect(formatEuro(10 + 20)).toBe("€0.30");
  });

  it("keeps the sign on negative amounts", () => {
    expect(formatEuro(-2_500)).toBe("-€25.00");
  });

  it("honours the currency carried by the breakdown", () => {
    // en-IE disambiguates the dollar from the euro sign.
    expect(formatMoney(123_456, "USD")).toBe("US$1,234.56");
    expect(formatMoney(123_456, "GBP")).toBe("£1,234.56");
  });
});

describe("formatGenerationCost", () => {
  it("shows sub-cent generation costs with three decimals", () => {
    expect(formatGenerationCost(4_821)).toBe("$0.048");
    expect(formatGenerationCost(0)).toBe("$0.000");
    expect(formatGenerationCost(2_500)).toBe("$0.025");
    expect(formatGenerationCost(100_000)).toBe("$1.000");
  });
});

// ---------- Honesty rules ----------

describe("isDemoMode", () => {
  it("is true when the live frame says demoMode", () => {
    expect(isDemoMode({ demoMode: true, engineUsed: "gemini" })).toBe(true);
  });

  it("is true for a stored trip whose engine was the mock", () => {
    expect(isDemoMode({ engineUsed: "mock" })).toBe(true);
  });

  it("is false for real engines and for missing provenance", () => {
    expect(isDemoMode({ demoMode: false, engineUsed: "gemini" })).toBe(false);
    expect(isDemoMode({ engineUsed: "groq" })).toBe(false);
    expect(isDemoMode({})).toBe(false);
  });
});

describe("DemoBanner", () => {
  it("renders nothing for an itinerary from a real engine", () => {
    expect(markup(createElement(DemoBanner, { engineUsed: "gemini" }))).toBe("");
    expect(markup(createElement(DemoBanner, { demoMode: false, engineUsed: "groq" }))).toBe("");
    expect(markup(createElement(DemoBanner, {}))).toBe("");
  });

  it("shows the contract wording when demoMode is set", () => {
    const html = markup(createElement(DemoBanner, { demoMode: true, engineUsed: "mock" }));
    expect(html).toContain(DEMO_BANNER_TEXT);
    expect(html).toContain('role="status"');
    expect(DEMO_BANNER_TEXT).toBe(
      "Demo itinerary — generated offline (all AI engines rate-limited)",
    );
  });

  it("shows the same banner for a stored mock trip", () => {
    expect(markup(createElement(DemoBanner, { engineUsed: "mock" }))).toContain(
      DEMO_BANNER_TEXT,
    );
  });
});

describe("ProvenanceLine", () => {
  it("names the engine and the estimated generation cost", () => {
    const html = markup(
      createElement(ProvenanceLine, { engine: "gemini", costMilliCents: 4_821 }),
    );
    expect(html).toContain("Generated by Gemini");
    expect(html).toContain("~$0.048");
  });

  it("labels the mock engine honestly", () => {
    const html = markup(createElement(ProvenanceLine, { engine: "mock" }));
    expect(html).toContain("Demo engine (offline)");
    expect(html).not.toContain("$");
  });

  it("renders even when no cost is known", () => {
    const html = markup(createElement(ProvenanceLine, { engine: "groq", costMilliCents: null }));
    expect(html).toContain("Generated by Groq");
  });

  it("falls back to the raw engine id for unknown values", () => {
    expect(engineLabel("some-future-engine")).toBe("some-future-engine");
  });
});

describe("EstimateLabel", () => {
  it("renders the word estimate visibly, not only in a tooltip", () => {
    const html = markup(createElement(EstimateLabel));
    expect(html).toContain(">estimate<");
  });
});

// ---------- Cost breakdown ----------

describe("costRows", () => {
  it("lists every contract line in order, then the total", () => {
    expect(costRows(breakdown).map((row) => row.key)).toEqual([
      "flights",
      "lodging",
      "food",
      "activities",
      "localTransport",
      "total",
    ]);
  });

  it("marks only flights and lodging as estimates", () => {
    expect(costRows(breakdown).filter((row) => row.estimate).map((row) => row.key)).toEqual([
      "flights",
      "lodging",
    ]);
  });

  it("keeps zero lines visible", () => {
    const rows = costRows({ ...breakdown, localTransportMinor: 0 });
    expect(rows.find((row) => row.key === "localTransport")?.amountMinor).toBe(0);
  });
});

describe("CostBreakdown", () => {
  it("renders formatted amounts for every line and the total", () => {
    const html = markup(createElement(CostBreakdown, { breakdown }));
    expect(html).toContain("€900.00");
    expect(html).toContain("€1,568.00");
    expect(html).toContain("€423.00");
    expect(html).toContain("€187.50");
    expect(html).toContain("€42.00");
    expect(html).toContain("€3,120.50");
  });

  it("puts the estimate label on flights and lodging only", () => {
    const html = markup(createElement(CostBreakdown, { breakdown }));
    expect(html).toContain(">Flights<");
    expect(html).toContain(">Lodging<");
    expect(html.match(/>estimate</g)).toHaveLength(2);
  });

  it("survives a zero total without dividing by zero", () => {
    const html = markup(
      createElement(CostBreakdown, {
        breakdown: {
          ...breakdown,
          flightsMinor: 0,
          lodgingMinor: 0,
          foodMinor: 0,
          activitiesMinor: 0,
          localTransportMinor: 0,
          totalMinor: 0,
        },
      }),
    );
    expect(html).toContain("€0.00");
    expect(html).not.toContain("NaN");
  });
});

describe("sharePercent", () => {
  it("rounds to whole percentages", () => {
    expect(sharePercent(25_000, 100_000)).toBe(25);
    expect(sharePercent(1, 3)).toBe(33);
    expect(sharePercent(0, 100)).toBe(0);
  });

  it("returns zero rather than NaN when the total is not positive", () => {
    expect(sharePercent(10, 0)).toBe(0);
    expect(sharePercent(10, -5)).toBe(0);
  });
});

// ---------- Budget verdict ----------

describe("BudgetVerdict", () => {
  it("states a fitting budget with the total and the explanation", () => {
    const html = markup(
      createElement(BudgetVerdict, {
        verdict: { fits: true, explanation: "€200 to spare." },
        totalMinor: 300_000,
      }),
    );
    expect(html).toContain("fits your budget");
    expect(html).toContain("€3,000.00");
    expect(html).toContain("€200 to spare.");
  });

  it("states an over-budget verdict plainly", () => {
    const html = markup(
      createElement(BudgetVerdict, {
        verdict: { fits: false, explanation: "€120 over — swap hotel for apartment." },
      }),
    );
    expect(html).toContain("Over budget");
    expect(html).not.toContain("✓");
    expect(html).toContain("swap hotel for apartment");
  });
});

// ---------- Day tabs and days ----------

describe("formatDuration", () => {
  it("formats minutes, whole hours and mixed durations", () => {
    expect(formatDuration(45)).toBe("45 min");
    expect(formatDuration(60)).toBe("1h");
    expect(formatDuration(90)).toBe("1h 30m");
    expect(formatDuration(125)).toBe("2h 5m");
  });
});

describe("formatDayDate", () => {
  it("formats an ISO date independently of the host timezone", () => {
    expect(formatDayDate("2026-06-03")).toBe("Wed 3 Jun");
  });

  it("returns null when the planner did not set a date", () => {
    expect(formatDayDate(undefined)).toBeNull();
  });
});

describe("dayTabSummary", () => {
  it("prefers the theme and the date", () => {
    expect(dayTabSummary(day)).toEqual({
      dayNumber: 2,
      kicker: "Day 2",
      title: "River views and pastries",
      meta: "Wed 3 Jun",
    });
  });

  it("falls back to the neighbourhood and walking distance", () => {
    expect(dayTabSummary(secondDay)).toEqual({
      dayNumber: 3,
      kicker: "Day 3",
      title: "Alfama",
      meta: "4.2 km on foot",
    });
  });
});

describe("DayTabs", () => {
  it("renders one tab per day with its label", () => {
    const html = markup(createElement(DayTabs, { days: [day, secondDay] }));
    expect(html.match(/role="tab"/g)).toHaveLength(2);
    expect(html).toContain("Day 2");
    expect(html).toContain("River views and pastries");
    expect(html).toContain("Day 3");
    expect(html).toContain("4.2 km on foot");
  });

  it("marks the selected day and ignores an unknown selection", () => {
    const selected = markup(
      createElement(DayTabs, { days: [day, secondDay], activeDayNumber: 2 }),
    );
    expect(selected.match(/aria-selected="true"/g)).toHaveLength(1);

    const unknown = markup(
      createElement(DayTabs, { days: [day, secondDay], activeDayNumber: 9 }),
    );
    // Falls back to the first day rather than rendering nothing selected.
    expect(unknown.match(/aria-selected="true"/g)).toHaveLength(1);
  });

  it("renders nothing before the first day arrives", () => {
    expect(markup(createElement(DayTabs, { days: [] }))).toBe("");
  });
});

describe("ActivityCard", () => {
  it("renders name, slot, duration, cost, tip and badges", () => {
    const html = markup(createElement(ActivityCard, { activity, index: 1 }));
    expect(html).toContain("Gulbenkian Museum");
    expect(html).toContain("museum · morning");
    expect(html).toContain("1h 30m");
    expect(html).toContain("~€12.00");
    expect(html).toContain("Avenidas Novas");
    expect(html).toContain("booking required");
    expect(html).toContain("Buy the combined garden ticket at the door.");
  });

  it("says free instead of showing a zero price", () => {
    const html = markup(
      createElement(ActivityCard, { activity: { ...activity, estCostMinor: 0 }, index: 2 }),
    );
    expect(html).toContain(">free<");
    expect(html).not.toContain("€0.00");
  });
});

describe("MealList", () => {
  it("renders each meal with its dish and price band", () => {
    const html = markup(createElement(MealList, { meals: day.meals }));
    expect(html).toContain("lunch");
    expect(html).toContain("Casa Pastéis de Belém");
    expect(html).toContain("pastel de nata");
    expect(html).toContain("€");
  });

  it("renders nothing for a day without meals", () => {
    expect(markup(createElement(MealList, { meals: [] }))).toBe("");
  });
});
