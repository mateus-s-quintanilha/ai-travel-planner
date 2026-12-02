import { formatEuro } from "@/lib/format/money";
import type { Itinerary } from "@/lib/schemas/trip";

type Verdict = Itinerary["budgetVerdict"];

interface BudgetVerdictProps {
  verdict: Verdict;
  /** Breakdown total, shown as the headline figure when known. */
  totalMinor?: number;
  className?: string;
}

/**
 * The budget answer, stated plainly and prominently rather than buried in the
 * cost card (FR-015). Colour follows the verdict, but the wording carries the
 * meaning for anyone who cannot see it.
 */
export function BudgetVerdict({ verdict, totalMinor, className = "" }: BudgetVerdictProps) {
  return (
    <div
      className={`flex items-center gap-3 rounded-[13px] border border-line bg-paper p-3.5 shadow-[0_12px_30px_#0828261a] ${className}`}
    >
      <span
        aria-hidden="true"
        className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-[15px] font-bold text-white ${
          verdict.fits ? "bg-[#3c9c72]" : "bg-coral"
        }`}
      >
        {verdict.fits ? "✓" : "!"}
      </span>
      <div className="min-w-0">
        <small className="block text-[7px] font-extrabold uppercase tracking-[0.08em] text-[#7e908c]">
          Budget verdict
        </small>
        <strong
          className={`my-0.5 block text-[12px] font-extrabold ${
            verdict.fits ? "text-[#277553]" : "text-[#a44a33]"
          }`}
        >
          {typeof totalMinor === "number"
            ? `${formatEuro(totalMinor)} · ${verdict.fits ? "fits your budget" : "over budget"}`
            : verdict.fits
              ? "Fits your budget"
              : "Over budget"}
        </strong>
        <p className="text-[9px] leading-relaxed text-[#788986]">
          {verdict.explanation}
        </p>
      </div>
    </div>
  );
}
