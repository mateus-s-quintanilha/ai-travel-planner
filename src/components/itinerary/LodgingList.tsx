import { formatEuro } from "@/lib/format/money";
import type { Itinerary } from "@/lib/schemas/trip";
import { lodgingSearchUrl } from "./display";
import { EstimateLabel } from "./EstimateLabel";
import { LiveRateButton } from "./LiveRateButton";

type Lodging = Itinerary["lodging"][number];

interface LodgingListProps {
  lodging: Lodging[];
  city?: string;
  checkIn?: string;
  checkOut?: string;
  adults: number;
  currency: string;
  className?: string;
}

/**
 * Lodging options the planner suggested. Nightly prices are estimates (FR-008),
 * so each one carries the estimate label next to the figure.
 */
export function LodgingList({ lodging, city, checkIn, checkOut, adults, currency, className = "" }: LodgingListProps) {
  if (lodging.length === 0) return null;

  return (
    <section
      aria-label="Lodging"
      className={`rounded-2xl border border-line bg-paper p-5 shadow-[0_6px_24px_#15403d0b] ${className}`}
    >
      <h2 className="mb-3 text-[10px] font-extrabold uppercase tracking-[0.08em] text-[#869692]">
        Where to stay
      </h2>
      <ul className="grid gap-2.5">
        {lodging.map((option, index) => (
          <li
            key={`${option.name}-${index}`}
            className="rounded-[10px] bg-[#f6f9f8] px-3 py-2.5"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-[11px] font-bold text-ink-deep">
                {option.name}
                <span className="ml-1.5 font-semibold text-[#71817e]">
                  {option.type} · {option.neighborhood}
                </span>
              </p>
              <p className="text-[10px] font-bold text-ink-deep">
                {formatEuro(option.pricePerNightMinor)}
                <span className="font-semibold text-[#71817e]"> / night </span>
                <EstimateLabel />
              </p>
            </div>
            <div className="mt-0.5 flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-[9px] font-semibold text-[#71817e]">{option.fitsParty}</p>
              <div className="flex flex-wrap items-baseline gap-2">
                {city && checkIn && checkOut ? (
                  <LiveRateButton
                    name={option.name}
                    city={city}
                    checkIn={checkIn}
                    checkOut={checkOut}
                    adults={adults}
                    currency={currency}
                    fallbackHref={lodgingSearchUrl({ name: option.name, city, checkIn, checkOut })}
                  />
                ) : null}
                <a
                  href={lodgingSearchUrl({ name: option.name, city, checkIn, checkOut })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[9px] font-bold text-teal underline underline-offset-2"
                >
                  View / book
                </a>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
