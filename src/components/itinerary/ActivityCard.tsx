import { formatEuro } from "@/lib/format/money";
import type { Itinerary } from "@/lib/schemas/trip";
import { formatDuration, mapsSearchUrl } from "./display";

type Activity = Itinerary["days"][number]["activities"][number];

interface ActivityCardProps {
  activity: Activity;
  /** 1-based position in the day, as shown in the prototype's number bubble. */
  index: number;
  /** Trip city, appended to the Maps search so the place is found in the right town. */
  city?: string;
  className?: string;
}

const chipClass =
  "rounded-[5px] bg-[#f2f5f4] px-1.5 py-1 text-[8px] font-bold text-[#6c7e7a]";

/** One activity, matching the prototype's `activity-card` (FR-014). */
export function ActivityCard({ activity, index, city, className = "" }: ActivityCardProps) {
  return (
    <article
      className={`relative grid grid-cols-1 gap-4 rounded-[13px] border border-line bg-paper p-4 shadow-[0_5px_18px_#15403d0b] sm:grid-cols-[1fr] ${className}`}
    >
      <span
        aria-hidden="true"
        className="absolute left-3 top-3 grid h-6 w-6 place-items-center rounded-full border-2 border-paper bg-teal text-[8px] font-extrabold text-white shadow-[0_3px_8px_#0a343338]"
      >
        {index}
      </span>

      <div className="pl-8">
        <div className="flex items-start justify-between gap-3">
          <div>
            <small className="flex items-center gap-1 text-[8px] font-extrabold uppercase tracking-[0.06em] text-coral">
              {activity.type} · {activity.timeSlot}
            </small>
            <h3 className="mt-1 mb-2 text-[13px] font-bold text-ink-deep">
              {activity.name}
            </h3>
            <a
              href={mapsSearchUrl(activity.name, city)}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[9px] font-bold text-teal underline underline-offset-2"
            >
              View on Google Maps
            </a>
          </div>
          <span className="shrink-0 text-[9px] font-bold text-[#869692]">
            {formatDuration(activity.durationMin)}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <span className={chipClass}>{activity.neighborhood}</span>
          {activity.estCostMinor > 0 ? (
            <span className={chipClass} title="Estimated activity cost">
              ~{formatEuro(activity.estCostMinor)}
            </span>
          ) : (
            <span className={`${chipClass} bg-[#e3f2e9] text-[#35795b]`}>free</span>
          )}
          {activity.bookingRequired ? (
            <span className={`${chipClass} bg-[#fce9e3] text-[#a45a42]`}>
              booking required
            </span>
          ) : null}
          {activity.kidFriendly ? (
            <span className={`${chipClass} bg-[#e3f2e9] text-[#35795b]`}>
              kid friendly
            </span>
          ) : null}
          {activity.openingHours ? (
            <span className={chipClass}>{activity.openingHours}</span>
          ) : null}
        </div>

        <p className="mt-2.5 text-[10px] leading-relaxed text-[#647571]">
          {activity.description}
        </p>

        {activity.tip ? (
          <p className="mt-2 rounded-[7px] bg-[#fdf6e3] px-2 py-1.5 text-[9px] leading-relaxed text-[#8a6f33]">
            <strong className="font-extrabold uppercase tracking-[0.05em]">
              Tip{" "}
            </strong>
            {activity.tip}
          </p>
        ) : null}
      </div>
    </article>
  );
}
