// TripCraft AI — the stored-trip page (task T019, US4).
//
// `/trip/{id}` reopens a plan that already exists: the server reads the stored
// row, the client view renders it with the same components as a live result.
// An unknown id is a real 404; a row that exists but has no stored itinerary
// yet says so instead of pretending the trip is gone.

import Link from "next/link";
import { notFound } from "next/navigation";
import { SavedTripView } from "./SavedTripView";
import { loadEarlierVersions, loadSavedTrip } from "./load-trip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function SavedTripPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const result = await loadSavedTrip(id);

  if (!result.ok && result.failure === "not_found") notFound();
  if (!result.ok) return <TripUnavailable notReady={result.failure === "not_ready"} />;

  const earlierVersions = await loadEarlierVersions(result.trip);

  return <SavedTripView trip={result.trip} earlierVersions={earlierVersions} />;
}

function TripUnavailable({ notReady }: { notReady: boolean }) {
  return (
    <main className="mx-auto flex w-full max-w-[680px] flex-1 flex-col justify-center px-6 py-24">
      <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-coral">
        Saved trip
      </p>
      <h1 className="mt-2 font-display text-[28px] font-extrabold tracking-[-0.03em] text-ink-deep">
        {notReady ? "This plan is not finished yet" : "Could not load this plan"}
      </h1>
      <p className="mt-3 text-[12px] leading-relaxed text-muted">
        {notReady
          ? "The trip exists but has no stored itinerary yet. Come back once generation has finished — the same link will show it."
          : "The trip could not be read just now. The link itself is fine; try reloading in a moment."}
      </p>
      <Link
        href="/"
        className="mt-6 inline-block w-fit rounded-[9px] bg-teal px-4 py-2.5 text-[11px] font-bold text-white transition hover:-translate-y-0.5"
      >
        Plan another trip
      </Link>
    </main>
  );
}
