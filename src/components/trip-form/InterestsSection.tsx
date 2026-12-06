import { FormCard } from "./FormCard";
import type { TripFormValues } from "./form";
import { TagInput } from "./TagInput";
import { labelClass } from "./ui";

interface SectionProps {
  values: TripFormValues;
  onChange: (patch: Partial<TripFormValues>) => void;
}

export function InterestsSection({ values, onChange }: SectionProps) {
  return (
    <FormCard step="06" title="Interests & food">
      <div className="grid gap-[11px] @md:grid-cols-2">
        <div>
          <label className={labelClass} htmlFor="trip-interests">
            What you love
          </label>
          <TagInput
            id="trip-interests"
            tags={values.interests}
            placeholder="Food, art nouveau, hiking…"
            onChange={(interests) => onChange({ interests })}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="trip-dietary">
            Dietary needs
          </label>
          <TagInput
            id="trip-dietary"
            tags={values.dietary}
            placeholder="Vegetarian, halal, allergies…"
            onChange={(dietary) => onChange({ dietary })}
          />
        </div>
      </div>
    </FormCard>
  );
}
