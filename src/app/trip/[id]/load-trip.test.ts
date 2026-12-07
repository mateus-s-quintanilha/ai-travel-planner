import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { StoredTripRow, TripReader } from "@/app/api/trips/[id]/route";
import type { Itinerary, TripRequest } from "@/lib/schemas/trip";
import { SavedTripView } from "./SavedTripView";
import { loadEarlierVersions, loadSavedTrip } from "./load-trip";

// ---------- Fixtures ----------

const request: TripRequest = {
  mode: "known",
  origin: { label: "Dublin, Ireland", airportCode: "DUB" },
  destination: { city: "Lisbon", country: "Portugal", airportCode: "LIS" },
  durationDays: { min: 2, max: 2 },
  budget: { totalMinor: 150_000, perPerson: false, strictness: "strict" },
  party: { type: "couple", adults: 2, children: [] },
  pace: "balanced",
  interests: ["food"],
  dietary: [],
};

const itinerary: Itinerary = {
  revision: 0,
  destination: {
    city: "Lisbon",
    country: "Portugal",
    geo: { lat: 38.7223, lng: -9.1393 },
  },
  title: "Two slow days in Lisbon",
  summary: "River light, tiled streets and one very good pastry.",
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
      type: "hotel",
      neighborhood: "Baixa",
      pricePerNightMinor: 19_600,
      fitsParty: "double room, sleeps 2",
    },
  ],
  days: [
    {
      dayNumber: 1,
      date: "2027-03-08",
      cluster: "Alfama",
      theme: "Old town and river views",
      activities: [
        {
          name: "Castelo de São Jorge",
          type: "sightseeing",
          geo: { lat: 38.7139, lng: -9.1335 },
          neighborhood: "Alfama",
          timeSlot: "morning",
          durationMin: 90,
          estCostMinor: 1_500,
          bookingRequired: false,
          kidFriendly: true,
          description: "The castle hill with the widest view over the river.",
        },
      ],
      meals: [
        {
          type: "lunch",
          suggestion: "Time Out Market",
          dishToTry: "bifana",
          priceBand: "€€",
          geo: { lat: 38.7071, lng: -9.1459 },
        },
      ],
      transitNotes: "Tram 28 up the hill, ~15 min",
      walkingKmEstimate: 3.4,
    },
    {
      dayNumber: 2,
      cluster: "Belém",
      theme: "Pastries and the river",
      activities: [],
      meals: [],
      walkingKmEstimate: 2.1,
    },
  ],
  costBreakdown: {
    flightsMinor: 29_000,
    lodgingMinor: 78_400,
    foodMinor: 21_000,
    activitiesMinor: 1_500,
    localTransportMinor: 2_000,
    totalMinor: 131_900,
    currency: "EUR",
  },
  budgetVerdict: { fits: true, explanation: "€181.00 to spare on a strict budget." },
  practicalNotes: [{ kind: "transport", note: "Buy a Viva Viagem card at the airport." }],
};

const row: StoredTripRow = {
  id: "trip-current",
  requestJson: JSON.stringify(request),
  itineraryJson: JSON.stringify(itinerary),
  engineUsed: "gemini",
  generationCostMilliCents: 4_821,
  supersedesId: null,
  createdAt: new Date("2026-12-06T12:00:00.000Z"),
};

function storeOf(...rows: StoredTripRow[]): TripReader {
  return {
    async findById(id) {
      return rows.find((entry) => entry.id === id) ?? null;
    },
  };
}

const markup = (element: Parameters<typeof renderToStaticMarkup>[0]) =>
  renderToStaticMarkup(element);

// ---------- Loading ----------

describe("loadSavedTrip", () => {
  it("returns the stored request and itinerary verbatim (SC-006)", async () => {
    const result = await loadSavedTrip("trip-current", { store: storeOf(row) });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.trip.itinerary).toEqual(itinerary);
    expect(result.trip.request).toEqual(request);
    expect(result.trip.engineUsed).toBe("gemini");
    expect(result.trip.generationCostMilliCents).toBe(4_821);
    expect(result.trip.createdAt).toBe("2026-12-06T12:00:00.000Z");
  });

  it("reports an unknown id as not_found", async () => {
    const result = await loadSavedTrip("missing", { store: storeOf(row) });
    expect(result).toEqual({
      ok: false,
      failure: "not_found",
      message: 'No trip with id "missing"',
    });
  });

  it("reports a row without a stored itinerary as not_ready", async () => {
    const result = await loadSavedTrip("trip-empty", {
      store: storeOf({ ...row, id: "trip-empty", itineraryJson: null }),
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failure).toBe("not_ready");
  });

  it("reports a failing store as unavailable instead of throwing", async () => {
    const result = await loadSavedTrip("trip-current", {
      store: {
        async findById() {
          throw new Error("database is down");
        },
      },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failure).toBe("unavailable");
  });
});

describe("loadEarlierVersions", () => {
  const newest: StoredTripRow = {
    ...row,
    id: "v3",
    supersedesId: "v2",
    createdAt: new Date("2026-12-06T12:00:00.000Z"),
  };
  const middle: StoredTripRow = {
    ...row,
    id: "v2",
    supersedesId: "v1",
    engineUsed: "groq",
    createdAt: new Date("2026-12-05T12:00:00.000Z"),
  };
  const oldest: StoredTripRow = {
    ...row,
    id: "v1",
    supersedesId: null,
    engineUsed: "mock",
    createdAt: new Date("2026-12-04T12:00:00.000Z"),
  };

  it("walks the supersedes chain newest first", async () => {
    const trip = { id: "v3", supersedesId: "v2" };
    const versions = await loadEarlierVersions(trip, {
      store: storeOf(newest, middle, oldest),
    });
    expect(versions.map((version) => version.id)).toEqual(["v2", "v1"]);
    expect(versions[0].engineUsed).toBe("groq");
    expect(versions[1].createdAt).toBe("2026-12-04T12:00:00.000Z");
  });

  it("returns nothing for a first generation", async () => {
    expect(
      await loadEarlierVersions({ id: "v1", supersedesId: null }, { store: storeOf(oldest) }),
    ).toEqual([]);
  });

  it("keeps the versions it resolved and stops at a missing row", async () => {
    // v3x → v2x → (a row that no longer exists): v2x is still listed.
    const brokenLink: StoredTripRow = { ...middle, id: "v2x", supersedesId: "gone" };
    const versions = await loadEarlierVersions(
      { id: "v3x", supersedesId: "v2x" },
      { store: storeOf(brokenLink) },
    );
    expect(versions).toEqual([
      { id: "v2x", engineUsed: "groq", createdAt: "2026-12-05T12:00:00.000Z" },
    ]);
  });

  it("never revisits an id, so a cycle ends the walk", async () => {
    const cycle = { id: "v2", supersedesId: "v2" };
    expect(await loadEarlierVersions(cycle, { store: storeOf(middle) })).toEqual([]);
  });
});

// ---------- Rendering ----------

describe("SavedTripView", () => {
  const trip = { ...row, id: "trip-current", request, itinerary, createdAt: row.createdAt.toISOString() };

  it("renders the stored itinerary, not a regenerated one", () => {
    const html = markup(createElement(SavedTripView, { trip, earlierVersions: [] }));
    expect(html).toContain("Two slow days in Lisbon");
    expect(html).toContain("Lisbon, Portugal");
    expect(html).toContain("Castelo de São Jorge");
    expect(html).toContain("Old town and river views");
    expect(html).toContain("Time Out Market");
    expect(html).toContain("Tram 28 up the hill");
    expect(html).toContain("Hotel Avenida Palace");
    expect(html).toContain("DUB → LIS");
    expect(html).toContain("€1,319.00");
    expect(html).toContain("fits your budget");
    expect(html).toContain("Viva Viagem");
    // Two days means two tabs, with the first selected.
    expect(html.match(/role="tab"/g)).toHaveLength(2);
    expect(html.match(/aria-selected="true"/g)).toHaveLength(1);
  });

  it("names the engine, cost and saved time (FR-017)", () => {
    const html = markup(createElement(SavedTripView, { trip, earlierVersions: [] }));
    expect(html).toContain("Generated by Gemini");
    expect(html).toContain("~$0.048");
    expect(html).toContain("6 Dec");
  });

  it("shows the demo banner for a stored mock trip (FR-012)", () => {
    const html = markup(
      createElement(SavedTripView, {
        trip: { ...trip, engineUsed: "mock" },
        earlierVersions: [],
      }),
    );
    expect(html).toContain("Demo itinerary — generated offline");
  });

  it("lists earlier versions as links to their own saved pages (FR-021)", () => {
    const html = markup(
      createElement(SavedTripView, {
        trip,
        earlierVersions: [
          { id: "v2", engineUsed: "groq", createdAt: "2026-12-05T12:00:00.000Z" },
        ],
      }),
    );
    expect(html).toContain('href="/trip/v2"');
    expect(html).toContain("Earlier versions");
    expect(html).toContain("Groq");
  });

  it("omits the version list for a first generation", () => {
    const html = markup(createElement(SavedTripView, { trip, earlierVersions: [] }));
    expect(html).not.toContain("Earlier versions");
  });
});
