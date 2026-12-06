import { describe, expect, it } from "vitest";

import { parseLiveFare } from "./live-fare";

describe("parseLiveFare", () => {
  it("returns the cheapest per-person fare across best and other flights", () => {
    const payload = {
      best_flights: [{ price: 360, flights: [{ airline: "Ryanair" }] }],
      other_flights: [{ price: 300, flights: [{ airline: "TAP" }] }],
    };
    expect(parseLiveFare(payload, 2, "EUR")).toEqual({
      pricePerPersonMinor: 15000,
      currency: "EUR",
      airline: "TAP",
      snapshotAt: expect.any(String),
    });
  });

  it("returns null when there are no priced options", () => {
    expect(parseLiveFare({ best_flights: [], other_flights: [] }, 1, "EUR")).toBeNull();
    expect(parseLiveFare({}, 1, "EUR")).toBeNull();
  });

  it("ignores options without a usable price", () => {
    const payload = { best_flights: [{ flights: [] }, { price: 0 }, { price: 81 }] };
    expect(parseLiveFare(payload, 1, "EUR")?.pricePerPersonMinor).toBe(8100);
  });
});
