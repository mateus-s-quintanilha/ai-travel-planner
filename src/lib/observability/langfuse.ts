import { Langfuse } from "langfuse";

/**
 * Langfuse client — Phase 0 wiring per HANDOFF.md.
 *
 * Without keys (local dev, CI, evals) this resolves to `null` and every call
 * site simply skips tracing. No-op by design: observability must never be a
 * runtime dependency for the app to work.
 */
let client: Langfuse | null | undefined;

function getClient(): Langfuse | null {
  if (client !== undefined) return client;

  const publicKey = process.env.LANGFUSE_PUBLIC_KEY;
  const secretKey = process.env.LANGFUSE_SECRET_KEY;

  if (!publicKey || !secretKey) {
    client = null;
    return null;
  }

  client = new Langfuse({
    publicKey,
    secretKey,
    baseUrl: process.env.LANGFUSE_HOST ?? "https://cloud.langfuse.com",
  });
  return client;
}

export interface PlanTrace {
  traceName: string;
  userId?: string;
  sessionId?: string;
  metadata?: Record<string, string | number | boolean>;
}

/**
 * Start a trace for an agent run (planner, evaluator, …).
 * Returns null when Langfuse is not configured — call sites do `?.()` on it.
 */
export function startTrace(trace: PlanTrace) {
  const lf = getClient();
  if (!lf) return null;
  return lf.trace({
    name: trace.traceName,
    userId: trace.userId,
    sessionId: trace.sessionId,
    metadata: trace.metadata,
  });
}

/** Flush pending events (call before serverless function termination). */
export async function flushTraces(): Promise<void> {
  if (!getClient()) return;
  await getClient()?.flushAsync();
}

export { getClient as getLangfuseClient };
