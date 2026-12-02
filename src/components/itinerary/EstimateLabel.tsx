import { ESTIMATE_LABEL, ESTIMATE_TOOLTIP } from "./display";

interface EstimateLabelProps {
  /** Append extra tone (e.g. "ml-1") to the badge. */
  className?: string;
  /** Overrides the shared wording, e.g. "price estimate". */
  text?: string;
}

/**
 * Visible marker that a figure is a Phase 1 estimate rather than a live price
 * (FR-008). It sits inline with the number, never in a tooltip alone.
 */
export function EstimateLabel({ className = "", text = ESTIMATE_LABEL }: EstimateLabelProps) {
  return (
    <span
      title={ESTIMATE_TOOLTIP}
      className={`inline-flex items-center rounded-[4px] border border-[#e8d9b8] bg-[#fdf6e3] px-[5px] py-[2px] text-[8px] font-extrabold uppercase tracking-[0.06em] text-[#a07a2c] ${className}`}
    >
      {text}
    </span>
  );
}
