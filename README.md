# TripCraft AI — ai-travel-planner

AI travel planner (Europe focus) built as a portfolio project for a Software
Engineer → AI Engineer transition. **Docs & decisions live in
[`../tripcraft-ai-docs/HANDOFF.md`](../tripcraft-ai-docs/HANDOFF.md)** — read
that first. This README tracks only build/run instructions.

## Stack (locked — see handoff)

Next.js (App Router) · TypeScript · Tailwind · Vercel AI SDK · Zod ·
Prisma + SQLite (dev) · Langfuse · Vitest

## Getting started

```bash
npm install
npx prisma db push        # creates prisma/dev.db
npm run dev               # http://localhost:3000
```

## Environment variables

Copy `.env.example` to `.env` and fill in what you have. Everything except
`DATABASE_URL` is optional — the app degrades gracefully without LLM/observability keys.

| Variable | Used for |
|---|---|
| `DATABASE_URL` | SQLite file (dev), e.g. `file:./dev.db` |
| `LLM_PROVIDER_CHAIN` | Engine order, e.g. `gemini,groq,mock`. Default `gemini,groq,mock` |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | Primary engine (Gemini free tier). Get a key at aistudio.google.com |
| `GROQ_API_KEY` / `GROQ_MODEL` | Rate-limit fallback. Optional. Get a key at console.groq.com/keys |
| `LANGFUSE_PUBLIC_KEY` / `LANGFUSE_SECRET_KEY` / `LANGFUSE_HOST` | Tracing; unset = no-op tracer |

**Chain behaviour:** a rate-limit (429) or auth error switches to the next engine before the first
streamed day. A reply that fails to parse re-runs the **same** engine once, before or after the first
day — the retry restarts the day list, so the page redraws instead of keeping a half plan. After the
first day, the request never switches engines. If every engine is exhausted, the app serves the
deterministic `mock` engine and shows a **demo mode** banner, so no plan is ever silently faked. Trips
record which engine produced them.

**Saved plans:** a finished run stores its itinerary and shows a `/trip/[id]` share link. That page
renders the stored JSON verbatim — no regeneration, no model call.

**Live check (only the Gemini key is required):** set `GEMINI_API_KEY` in `.env`, run `npm run dev`,
then submit the form. The provenance line should name `gemini` and show a cost near $0.00.

## Layout

```
src/app/page.tsx               planner page (form → streamed itinerary)
src/app/trip/[id]/             saved-trip page (share link)
src/app/api/generate/          POST, NDJSON stream
src/app/api/trips/[id]/        GET one stored trip verbatim
src/components/trip-form/      request form + pure validation
src/components/planner/        page state, progress copy, failure copy
src/components/itinerary/      day tabs, cards, costs, verdict, provenance, demo banner
src/hooks/useGeneration.ts     NDJSON reader + generation state
src/lib/agent/planner.ts       prompt, schema validation, bounded repair loop
src/lib/engines/               PlanEngine contract, registry, failover, gemini, groq, mock
src/lib/budget/math.ts         deterministic cost recompute + budget verdict
src/lib/flights/ src/lib/hotels/  live fare and rate lookups (optional key)
src/lib/schemas/trip.ts        shared Zod schema (TripRequest / Itinerary / EvaluationReport)
src/lib/observability/         Langfuse client (no-op without keys)
prisma/schema.prisma           users, trips, price snapshots, eval runs
```

## Phases

- **Phase 0** — scaffold, schema, Prisma, Langfuse wiring ✅
- **Phase 1** — known-destination MVP: planner agent, failover chain, itinerary UI, saved trips ✅
  (validated against the quickstart scenarios V1–V6 on Dec 9, 2026)
- **Phase 2** — evaluator loop (generator–critic, revision cap)
- **Phase 3** — inspiration mode
- **Phase 4** — CI evals, deep links, demo polish
