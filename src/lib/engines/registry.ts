// TripCraft AI — engine registry (Phase 1, task T007).
// Turns the resolved env chain (T002) into ready-to-use PlanEngine instances in
// failover order. Adapters are built only for engines whose key is present, and
// the mock is always last (locked decision #13). The factory table is injectable so
// tests can use fakes; the real table only lists engines that have an adapter.

import { resolveEngineChain, type EngineId, type ResolvedEngine } from "@/lib/env";
import { createGeminiEngine } from "@/lib/engines/gemini";
import { createGroqEngine } from "@/lib/engines/groq";
import { MockProvider } from "@/lib/engines/mock";
import type { PlanEngine } from "@/lib/engines/types";

export type EngineFactory = (
  resolved: ResolvedEngine,
  env: Record<string, string | undefined>,
) => PlanEngine;

/** Engines that can be constructed right now. Each keyed engine reads its key from env. */
export const DEFAULT_ENGINE_FACTORIES: Partial<Record<EngineId, EngineFactory>> = {
  mock: () => new MockProvider(),
  gemini: (resolved, env) => createGeminiEngine(resolved, env.GEMINI_API_KEY ?? ""),
  groq: (resolved, env) => createGroqEngine(resolved, env.GROQ_API_KEY ?? ""),
};

export interface EngineRegistry {
  /** Failover order: configured engines first, mock always last. */
  engines: PlanEngine[];
  /** Engine ids as configured, for trace metadata. */
  requested: EngineId[];
  warnings: string[];
}

export function buildEngineRegistry(
  env: Record<string, string | undefined> = process.env,
  factories: Partial<Record<EngineId, EngineFactory>> = DEFAULT_ENGINE_FACTORIES,
): EngineRegistry {
  const { chain, requested, warnings } = resolveEngineChain(env);
  const engines: PlanEngine[] = [];

  for (const resolved of chain) {
    const factory = factories[resolved.id];
    if (!factory) {
      warnings.push(`No adapter available for engine "${resolved.id}" — skipped`);
      continue;
    }
    engines.push(factory(resolved, env));
  }

  return { engines, requested, warnings };
}
