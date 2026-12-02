// TripCraft AI — engine chain configuration (Phase 1, task T002)
// Parses LLM_PROVIDER_CHAIN + per-engine settings into a typed, ready-to-use
// chain. Pure function over an env record so tests never touch process.env
// (research R2; locked decisions #12 free-tier-first, #13 in-app failover).

export const ENGINE_IDS = ["gemini", "groq", "mock"] as const;
export type EngineId = (typeof ENGINE_IDS)[number];

const DEFAULT_CHAIN = "gemini,groq,mock";

/** Planner-step model IDs. Groq default reflects the Aug 2026 free-tier
 * decommission of llama-3.3-70b-versatile (research R4); Gemini default reflects
 * the retirement of gemini-2.5-flash for new API keys (404 NOT_FOUND, Dec 2026). */
const DEFAULT_MODELS: Record<EngineId, string> = {
  gemini: "gemini-3.5-flash-lite",
  groq: "openai/gpt-oss-120b",
  mock: "deterministic-mock",
};

const MODEL_VARS: Record<Exclude<EngineId, "mock">, string> = {
  gemini: "GEMINI_MODEL",
  groq: "GROQ_MODEL",
};

const API_KEY_VARS: Record<Exclude<EngineId, "mock">, string> = {
  gemini: "GEMINI_API_KEY",
  groq: "GROQ_API_KEY",
};

export interface ResolvedEngine {
  id: EngineId;
  model: string;
  hasApiKey: boolean;
}

export interface ResolvedEngineChain {
  /** Ordered engines ready to use: unknown ids dropped, keyless dropped,
   * mock guaranteed last (the final fallback per locked decision #13). */
  chain: ResolvedEngine[];
  /** Engine ids as configured (deduped, unknown dropped) — for trace metadata. */
  requested: EngineId[];
  /** Non-fatal configuration problems worth logging. */
  warnings: string[];
}

export function resolveEngineChain(
  env: Record<string, string | undefined> = process.env,
): ResolvedEngineChain {
  const warnings: string[] = [];

  const raw = env.LLM_PROVIDER_CHAIN?.trim() || DEFAULT_CHAIN;
  const requested: EngineId[] = [];
  for (const part of raw.split(",")) {
    const id = part.trim().toLowerCase();
    if (id.length === 0) continue;
    if (!(ENGINE_IDS as readonly string[]).includes(id)) {
      warnings.push(`Unknown engine "${id}" in LLM_PROVIDER_CHAIN — dropped`);
      continue;
    }
    if (!requested.includes(id as EngineId)) requested.push(id as EngineId);
  }
  if (requested.length === 0) {
    warnings.push(
      `LLM_PROVIDER_CHAIN resolved to no known engines — using default "${DEFAULT_CHAIN}"`,
    );
    requested.push(...(DEFAULT_CHAIN.split(",") as EngineId[]));
  }

  // Mock is the guaranteed last resort (locked decision #13): dedupe + force last.
  const ordered: EngineId[] = [
    ...requested.filter((id) => id !== "mock"),
    "mock",
  ];

  const chain = ordered
    .map((id): ResolvedEngine => {
      if (id === "mock") {
        return { id, model: DEFAULT_MODELS.mock, hasApiKey: true };
      }
      const hasApiKey = Boolean(env[API_KEY_VARS[id]]?.trim());
      const model = env[MODEL_VARS[id]]?.trim() || DEFAULT_MODELS[id];
      return { id, model, hasApiKey };
    })
    .filter((engine) => engine.hasApiKey);

  return { chain, requested, warnings };
}
