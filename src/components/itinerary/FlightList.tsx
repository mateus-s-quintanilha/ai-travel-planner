import { formatMoney } from "@/lib/format/money";
import type { Itinerary } from "@/lib/schemas/trip";
import { flightSearchUrl, formatDayDate } from "./display";
import { EstimateLabel } from "./EstimateLabel";
import { LiveFareButton } from "./LiveFareButton";

type Flight = Itinerary["flights"][number];

interface FlightListProps {
  flights: Flight[];
  currency: string;
  adults: number;
  className?: string;
}

/**
 * Flight options with the dates the planner chose (or the traveller set). Prices
 * are per person and always labelled as estimates (FR-008).
 */
export function FlightList({ flights, currency, adults, className = "" }: FlightListProps) {
  if (flights.length === 0) return null;

  return (
    <section
      aria-label="Flights"
      className={`rounded-2xl border border-line bg-paper p-5 shadow-[0_6px_24px_#15403d0b] ${className}`}
    >
      <h2 className="mb-3 text-[10px] font-extrabold uppercase tracking-[0.08em] text-[#869692]">
        Flights <EstimateLabel />
      </h2>
      <ul className="grid gap-2.5">
        {flights.map((flight, index) => (
          <li
            key={`${flight.airline}-${index}`}
            className="flex flex-wrap items-baseline justify-between gap-2 rounded-[10px] bg-[#f6f9f8] px-3 py-2.5"
          >
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-ink-deep">
                {flight.originAirport} → {flight.destAirport}
                <span className="ml-1.5 font-semibold text-[#71817e]">{flight.airline}</span>
              </p>
              <p className="mt-0.5 text-[9px] font-semibold text-[#71817e]">
                Depart {formatDayDate(flight.departDate)} · Return {formatDayDate(flight.returnDate)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[10px] font-bold text-ink-deep">
                {formatMoney(flight.pricePerPersonMinor, currency)}
                <span className="font-semibold text-[#71817e]"> / person</span>
              </p>
              <LiveFareButton
                from={flight.originAirport}
                to={flight.destAirport}
                departDate={flight.departDate}
                returnDate={flight.returnDate}
                adults={adults}
                currency={currency}
              />
              <a
                href={flightSearchUrl(flight)}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[9px] font-bold text-teal underline underline-offset-2"
              >
                Book
              </a>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
