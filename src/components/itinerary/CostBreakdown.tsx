import type { Itinerary } from "@/lib/schemas/trip";
import { formatMoney } from "@/lib/format/money";
import { costRows, sharePercent, type CostRow } from "./display";
import { EstimateLabel } from "./EstimateLabel";

type Breakdown = Itinerary["costBreakdown"];

interface CostBreakdownProps {
  breakdown: Breakdown;
  className?: string;
}

const BAR_COLORS: Record<CostRow["key"], string> = {
  flights: "bg-teal",
  lodging: "bg-[#78a9a1]",
  food: "bg-coral",
  activities: "bg-[#f4b39f]",
  localTransport: "bg-[#b9cfc9]",
  total: "bg-ink",
};

/**
 * Itemised cost card: every line the contract defines, then the total
 * (FR-015). Flight and lodging figures carry a visible estimate label
 * because Phase 1 has no live pricing (FR-008).
 */
export function CostBreakdown({ breakdown, className = "" }: CostBreakdownProps) {
  const rows = costRows(breakdown);
  const lines = rows.filter((row) => row.key !== "total");
  const total = rows[rows.length - 1];
  const money = (amountMinor: number) =>
    formatMoney(amountMinor, breakdown.currency);

  return (
    <section
      aria-label="Cost breakdown"
      className={`rounded-2xl border border-line bg-paper p-5 shadow-[0_6px_24px_#15403d0b] ${className}`}
    >
      <h2 className="mb-4 text-[10px] font-extrabold uppercase tracking-[0.08em] text-[#869692]">
        Cost breakdown
      </h2>

      <div
        aria-hidden="true"
        className="mb-4 flex h-2 w-full overflow-hidden rounded-full bg-[#eef2f0]"
      >
        {lines
          .filter((row) => row.amountMinor > 0)
          .map((row) => (
            <span
              key={row.key}
              className={BAR_COLORS[row.key]}
              style={{ width: `${sharePercent(row.amountMinor, breakdown.totalMinor)}%` }}
            />
          ))}
      </div>

      <dl className="grid gap-1.5">
        {lines.map((row) => (
          <div key={row.key} className="flex items-baseline justify-between gap-2">
            <dt className="flex items-center gap-1.5 text-[9px] font-semibold text-[#71817e]">
              <i
                aria-hidden="true"
                className={`h-[7px] w-[7px] rounded-[2px] ${BAR_COLORS[row.key]}`}
              />
              {row.label}
              {row.estimate ? <EstimateLabel /> : null}
            </dt>
            <dd className="text-[10px] font-bold text-ink-deep">
              {money(row.amountMinor)}
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-3 flex items-baseline justify-between gap-2 border-t border-[#e7ecea] pt-3">
        <span className="text-[10px] font-extrabold uppercase tracking-[0.06em] text-ink-deep">
          {total.label}
        </span>
        <strong className="text-[15px] font-extrabold text-ink-deep">
          {money(total.amountMinor)}
        </strong>
      </div>
    </section>
  );
}
