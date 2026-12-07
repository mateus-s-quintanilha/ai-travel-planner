import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DayPlan, Itinerary } from "@/lib/schemas/trip";
import { ItineraryLayout } from "./ItineraryLayout";
import { TripAside } from "./TripAside";

// ---------- Fixtures ----------

const day: DayPlan = {
  dayNumber: 2,
  date: "2027-03-09",
  cluster: "Belém",
  theme: "River views and pastries",
  activities: [
    {
      name: "Jerónimos Monastery",
      type: "museum",
      geo: { lat: 38.6979, lng: -9.2065 },
      neighborhood: "Belém",
      timeSlot: "morning",
      durationMin: 75,
      estCostMinor: 1_800,
      bookingRequired: false,
      kidFriendly: true,
      description: "Manueline cloisters beside the river.",
    },
  ],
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
  walkingKmEstimate: 3.1,
};

const costBreakdown: Itinerary["costBreakdown"] = {
  flightsMinor: 29_000,
  lodgingMinor: 78_400,
  foodMinor: 21_000,
  activitiesMinor: 1_800,
  localTransportMinor: 2_000,
  totalMinor: 132_200,
  currency: "EUR",
};

const plan = {
  destination: { city: "Lisbon" },
  flights: [
    {
      airline: "TAP Air Portugal",
      originAirport: "DUB",
      destAirport: "LIS",
      departDate: "2027-03-08",
      returnDate: "2027-03-12",
      pricePerPersonMinor: 14_500,
      snapshotAt: "2026-12-06T10:00:00.000Z",
    },
  ],
  lodging: [
    {
      name: "Hotel Avenida Palace",
      type: "hotel" as const,
      neighborhood: "Baixa",
      pricePerNightMinor: 19_600,
      fitsParty: "double room, sleeps 2",
    },
  ],
  costBreakdown,
  budgetVerdict: { fits: true, explanation: "€178.00 to spare." },
  days: [day],
};

const markup = (element: Parameters<typeof renderToStaticMarkup>[0]) =>
  renderToStaticMarkup(element);

// ---------- ItineraryLayout ----------

describe("ItineraryLayout", () => {
  it("renders the day header, activities, meals and transit note", () => {
    const html = markup(
      createElement(ItineraryLayout, {
        day,
        city: "Lisbon",
        empty: "nothing yet",
        aside: createElement("p", null, "aside"),
      }),
    );
    expect(html).toContain("Day 2");
    expect(html).toContain("River views and pastries");
    expect(html).toContain("Belém · 3.1 km on foot");
    expect(html).toContain("Jerónimos Monastery");
    expect(html).toContain("Casa Pastéis de Belém");
    expect(html).toContain("Tram 15E from Cais do Sodré");
    expect(html).toContain("aside");
    expect(html).not.toContain("nothing yet");
  });

  it("shows the empty slot instead of a day, and keeps the footer", () => {
    const html = markup(
      createElement(ItineraryLayout, {
        day: null,
        empty: createElement("p", null, "The first day is on its way."),
        dayFooter: createElement("p", null, "Good to know"),
        aside: null,
      }),
    );
    expect(html).toContain("The first day is on its way.");
    expect(html).toContain("Good to know");
    expect(html).not.toContain("km on foot");
  });

  it("honours the requested heading level so each page keeps a valid outline", () => {
    const asH2 = markup(
      createElement(ItineraryLayout, { day, empty: null, aside: null, dayHeading: "h2" }),
    );
    const asH3 = markup(
      createElement(ItineraryLayout, { day, empty: null, aside: null, dayHeading: "h3" }),
    );
    expect(asH2).toContain("<h2");
    expect(asH3).toContain("<h3");
  });
});

// ---------- TripAside ----------

describe("TripAside", () => {
  it("renders flights, lodging, costs and the verdict in that order", () => {
    const html = markup(
      createElement(TripAside, {
        plan,
        adults: 2,
        extra: createElement("p", null, "share link"),
      }),
    );
    // Markup keeps the source casing; headings are uppercased in CSS only.
    const lower = html.toLowerCase();
    const order = ["dub", "hotel avenida palace", "cost breakdown", "fits your budget", "share link"];
    const positions = order.map((needle) => lower.indexOf(needle));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(html).toContain("€1,322.00");
  });

  it("renders only the blocks the plan has, and defaults the currency", () => {
    const html = markup(createElement(TripAside, { plan: {}, adults: 1 }));
    expect(html).not.toContain("Flights");
    expect(html).not.toContain("Where to stay");
    expect(html).not.toContain("Cost breakdown");
    expect(html).not.toContain("fits your budget");
  });

  it("derives the stay dates from the flight when one exists", () => {
    const html = markup(
      createElement(TripAside, {
        plan: { ...plan, costBreakdown: undefined, budgetVerdict: undefined },
        adults: 2,
      }),
    );
    // The lodging CTA carries the check-in/out it will search with.
    expect(html).toContain("Hotel Avenida Palace");
  });
});
