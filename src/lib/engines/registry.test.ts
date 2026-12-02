import { describe, expect, it } from "vitest";

import type { EngineId } from "@/lib/env";
import { buildEngineRegistry, DEFAULT_ENGINE_FACTORIES, type EngineFactory } from "@/lib/engines/registry";
import type { PlanEngine } from "@/lib/engines/types";

/** A minimal fake engine; the registry only needs id and model. */
function fakeFactory(id: EngineId): EngineFactory {
  return (resolved) =>
    ({ id, model: resolved.model, generate: async function* () {} }) as unknown as PlanEngine;
}

const fakes: Partial<Record<EngineId, EngineFactory>> = {
  gemini: fakeFactory("gemini"),
  groq: fakeFactory("groq"),
  mock: fakeFactory("mock"),
};

const ids = (engines: PlanEngine[]) => engines.map((engine) => engine.id);

describe("buildEngineRegistry", () => {
  it("builds the full chain in configured order with mock last", () => {
    const registry = buildEngineRegistry(
      { LLM_PROVIDER_CHAIN: "groq,gemini", GEMINI_API_KEY: "g", GROQ_API_KEY: "k" },
      fakes,
    );
    expect(ids(registry.engines)).toEqual(["groq", "gemini", "mock"]);
    expect(registry.warnings).toEqual([]);
  });

  it("builds a gemini-only chain when only the Gemini key is set", () => {
    const registry = buildEngineRegistry(
      { LLM_PROVIDER_CHAIN: "gemini,groq", GEMINI_API_KEY: "g" },
      fakes,
    );
    expect(ids(registry.engines)).toEqual(["gemini", "mock"]);
  });

  it("falls back to mock alone when no provider keys are set", () => {
    const registry = buildEngineRegistry({}, fakes);
    expect(ids(registry.engines)).toEqual(["mock"]);
  });

  it("uses the real default factories: keyed gemini is constructed, unkeyed gemini is skipped", () => {
    const keyed = buildEngineRegistry({ LLM_PROVIDER_CHAIN: "gemini,mock", GEMINI_API_KEY: "g" });
    expect(ids(keyed.engines)).toEqual(["gemini", "mock"]);
    expect(keyed.warnings).toEqual([]);

    const unkeyed = buildEngineRegistry({ LLM_PROVIDER_CHAIN: "gemini,mock" });
    expect(ids(unkeyed.engines)).toEqual(["mock"]);
    expect(DEFAULT_ENGINE_FACTORIES.mock).toBeDefined();
  });

  it("warns and skips a chain engine that has a key but no adapter yet", () => {
    const registry = buildEngineRegistry({ GEMINI_API_KEY: "g" }, { mock: fakes.mock });
    expect(ids(registry.engines)).toEqual(["mock"]);
    expect(registry.warnings).toEqual([
      'No adapter available for engine "gemini" — skipped',
    ]);
  });

  it("reports the configured engine ids for trace metadata", () => {
    const registry = buildEngineRegistry({ LLM_PROVIDER_CHAIN: "gemini", GEMINI_API_KEY: "g" }, fakes);
    expect(registry.requested).toEqual(["gemini"]);
  });
});
