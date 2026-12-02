import { describe, expect, it } from "vitest";

import { resolveEngineChain } from "@/lib/env";

/**
 * T002 tests: chain parsing, defaults, missing-key filtering.
 * Pure parsing — no process.env access, no network, no Prisma.
 */

const withKeys = {
  LLM_PROVIDER_CHAIN: "gemini,groq,mock",
  GEMINI_API_KEY: "g-key",
  GROQ_API_KEY: "q-key",
};

describe("resolveEngineChain", () => {
  it("resolves the full default chain when all keys are present", () => {
    const { chain, requested, warnings } = resolveEngineChain(withKeys);

    expect(requested).toEqual(["gemini", "groq", "mock"]);
    expect(chain.map((e) => e.id)).toEqual(["gemini", "groq", "mock"]);
    expect(chain[0]).toEqual({
      id: "gemini",
      model: "gemini-3.5-flash-lite",
      hasApiKey: true,
    });
    expect(warnings).toEqual([]);
  });

  it("drops keyless engines (mock always survives)", () => {
    const { chain } = resolveEngineChain({
      LLM_PROVIDER_CHAIN: "gemini,groq,mock",
    });

    expect(chain.map((e) => e.id)).toEqual(["mock"]);
    expect(chain[0].hasApiKey).toBe(true);
  });

  it("skips engines without keys mid-chain (gemini missing key)", () => {
    const { chain } = resolveEngineChain({
      LLM_PROVIDER_CHAIN: "gemini,groq,mock",
      GROQ_API_KEY: "q-key",
    });

    expect(chain.map((e) => e.id)).toEqual(["groq", "mock"]);
  });

  it("applies model overrides and defaults", () => {
    const { chain } = resolveEngineChain({
      ...withKeys,
      GEMINI_MODEL: "gemini-2.5-pro",
    });

    expect(chain[0].model).toBe("gemini-2.5-pro");
    expect(chain[1].model).toBe("openai/gpt-oss-120b"); // R4 default
  });

  it("honors a custom chain order (groq first)", () => {
    const { chain, requested } = resolveEngineChain({
      ...withKeys,
      LLM_PROVIDER_CHAIN: "groq,gemini,mock",
    });

    expect(requested).toEqual(["groq", "gemini", "mock"]);
    expect(chain.map((e) => e.id)).toEqual(["groq", "gemini", "mock"]);
  });

  it("drops unknown engines with a warning", () => {
    const { chain, warnings } = resolveEngineChain({
      ...withKeys,
      LLM_PROVIDER_CHAIN: "gpt4,mock",
    });

    expect(chain.map((e) => e.id)).toEqual(["mock"]);
    expect(warnings.join(" ")).toMatch(/Unknown engine "gpt4"/);
  });

  it("falls back to the default chain on garbage input", () => {
    const { chain, warnings } = resolveEngineChain({
      ...withKeys,
      LLM_PROVIDER_CHAIN: " , ,",
    });

    expect(chain.map((e) => e.id)).toEqual(["gemini", "groq", "mock"]);
    expect(warnings.length).toBeGreaterThan(0);
  });

  it("falls back to defaults with no LLM_PROVIDER_CHAIN at all", () => {
    const result = resolveEngineChain({
      GEMINI_API_KEY: "g-key",
      GROQ_API_KEY: "q-key",
    });
    expect(result.chain.map((e) => e.id)).toEqual(["gemini", "groq", "mock"]);
  });

  it("dedupes repeated engines and forces mock last", () => {
    const { chain, requested } = resolveEngineChain({
      ...withKeys,
      LLM_PROVIDER_CHAIN: "mock,gemini,mock,gemini",
    });

    expect(requested).toEqual(["mock", "gemini"]);
    expect(chain.map((e) => e.id)).toEqual(["gemini", "mock"]);
  });

  it("treats whitespace-only keys as missing", () => {
    const { chain } = resolveEngineChain({
      LLM_PROVIDER_CHAIN: "gemini,mock",
      GEMINI_API_KEY: "   ",
    });

    expect(chain.map((e) => e.id)).toEqual(["mock"]);
  });
});
