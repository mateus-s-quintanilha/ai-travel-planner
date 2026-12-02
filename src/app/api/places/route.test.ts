import { describe, expect, it } from "vitest";
import { parsePhotonFeatures } from "./route";

function feature(name: string, country: string, osmValue: string) {
  return { properties: { name, country, osm_value: osmValue } };
}

describe("parsePhotonFeatures", () => {
  it("keeps city-level results with their country", () => {
    const places = parsePhotonFeatures({
      features: [feature("Lisbon", "Portugal", "city"), feature("Lisbon Street", "Portugal", "street")],
    });
    expect(places).toEqual([{ city: "Lisbon", country: "Portugal", label: "Lisbon, Portugal" }]);
  });

  it("drops duplicate city and country pairs", () => {
    const places = parsePhotonFeatures({
      features: [feature("Paris", "France", "city"), feature("Paris", "France", "town")],
    });
    expect(places).toHaveLength(1);
  });

  it("returns an empty list for malformed payloads", () => {
    expect(parsePhotonFeatures(null)).toEqual([]);
    expect(parsePhotonFeatures({ features: "nope" })).toEqual([]);
  });

  it("skips features without a name or country", () => {
    const places = parsePhotonFeatures({
      features: [feature("", "Spain", "city"), { properties: { name: "Porto", osm_value: "city" } }],
    });
    expect(places).toEqual([]);
  });
});
