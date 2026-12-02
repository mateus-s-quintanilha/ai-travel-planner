import { FormCard } from "./FormCard";
import { PACE_OPTIONS, type TripFormValues } from "./form";
import { labelClass } from "./ui";

interface SectionProps {
  values: TripFormValues;
  onChange: (patch: Partial<TripFormValues>) => void;
}

/** Slider with three labelled stops, as in the prototype's `pace-field`. */
export function PaceSection({ values, onChange }: SectionProps) {
  const index = Math.max(
    0,
    PACE_OPTIONS.findIndex((option) => option.value === values.pace),
  );

  return (
    <FormCard step="05" title="Travel pace">
      <span className={labelClass}>
        {PACE_OPTIONS[index].label}{" "}
        <small className="ml-1 text-[9px] font-bold text-[#869692]">
          {PACE_OPTIONS[index].hint}
        </small>
      </span>
      <input
        id="trip-pace"
        type="range"
        min={0}
        max={PACE_OPTIONS.length - 1}
        step={1}
        value={index}
        onChange={(event) =>
          onChange({ pace: PACE_OPTIONS[Number(event.target.value)].value })
        }
        className="h-1 w-full cursor-pointer accent-teal"
        aria-label="Travel pace"
      />
      <div className="pointer-events-none mt-1.5 flex justify-between text-[9px] text-[#869692]">
        {PACE_OPTIONS.map((option) => (
          <span key={option.value}>{option.label}</span>
        ))}
      </div>
    </FormCard>
  );
}
