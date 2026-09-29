import Link from "next/link";

/**
 * Phase 0 placeholder — replaced by the trip request form + itinerary view in
 * Phase 1. Verifies the design tokens from the Figma prototype render.
 */
export default function Home() {
  return (
    <main className="flex-1 flex items-center justify-center px-6">
      <div className="w-full max-w-xl rounded-2xl border border-line bg-paper p-10 shadow-card text-center">
        <span className="inline-block rounded-md bg-coral-soft px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-[0.08em] text-coral">
          AI
        </span>
        <h1 className="mt-4 text-4xl font-extrabold text-ink-deep">
          TripCraft <span className="text-coral">AI</span>
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          Scaffold complete. Zod schema, Prisma models and Langfuse tracing are
          wired. The trip request form and planner agent land in Phase 1.
        </p>
        <Link
          href="https://github.com/vercel/ai-sdk"
          className="mt-7 inline-flex h-12 items-center rounded-xl bg-teal px-5 text-[13px] font-bold text-white shadow-md transition hover:-translate-y-0.5"
        >
          Phase 0 · foundation ready
        </Link>
      </div>
    </main>
  );
}
