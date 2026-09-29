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
| `OPENAI_API_KEY` | Planner/evaluator LLM calls (Phase 1+) |
| `LANGFUSE_PUBLIC_KEY` / `LANGFUSE_SECRET_KEY` / `LANGFUSE_HOST` | Tracing; unset = no-op tracer |

## Layout

```
src/lib/schemas/trip.ts   shared Zod schema (TripRequest / Itinerary / EvaluationReport)
src/lib/observability/    Langfuse client (no-op without keys)
src/lib/db.ts             Prisma client singleton
prisma/schema.prisma      users, trips, price snapshots, eval runs
```

## Phases

- **Phase 0** — scaffold, schema, Prisma, Langfuse wiring ✅
- **Phase 1** — known-destination MVP (planner agent + itinerary UI)
- **Phase 2** — evaluator loop (generator–critic, revision cap)
- **Phase 3** — inspiration mode
- **Phase 4** — CI evals, deep links, demo polish
