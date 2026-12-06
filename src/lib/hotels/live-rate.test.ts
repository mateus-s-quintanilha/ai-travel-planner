import { describe, expect, it } from "vitest";

import { parseHotelRate } from "./live-rate";

const payload = {
  properties: [
    { name: "Hotel Lisboa Central", rate_per_night: { extracted_lowest: 96.5 } },
    { name: "Pensão Alfama", rate_per_night: { extracted_lowest: 0 } },
  ],
};

describe("parseHotelRate", () => {
  it("returns the nightly rate in minor units for a matching hotel", () => {
    const rate = parseHotelRate(payload, "Hotel Lisboa Central", "EUR");
    expect(rate?.pricePerNightMinor).toBe(9650);
    expect(rate?.currency).toBe("EUR");
  });

  it("matches a hotel name with different punctuation or case", () => {
    expect(parseHotelRate(payload, "hotel lisboa-central", "EUR")?.pricePerNightMinor).toBe(9650);
  });

  it("returns null when the hotel is not listed for the dates", () => {
    expect(parseHotelRate(payload, "Sold Out Inn", "EUR")).toBeNull();
  });

  it("ignores a listing with no usable price", () => {
    expect(parseHotelRate(payload, "Pensão Alfama", "EUR")).toBeNull();
  });
});
