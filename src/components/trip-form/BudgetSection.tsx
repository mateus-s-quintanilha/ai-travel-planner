import { FormCard } from "./FormCard";
import { amountCaret, amountChars, type TripFormErrors, type TripFormValues } from "./form";
import {
  chipActiveClass,
  chipClass,
  chipRowClass,
  errorClass,
  hintClass,
  inputClass,
  inputShellClass,
  inputShellErrorClass,
  labelClass,
} from "./ui";

interface SectionProps {
  values: TripFormValues;
  errors: TripFormErrors;
  onChange: (patch: Partial<TripFormValues>) => void;
}

export function BudgetSection({ values, errors, onChange }: SectionProps) {
  const scope: { value: boolean; label: string }[] = [
    { value: false, label: "Total" },
    { value: true, label: "Per person" },
  ];
  const strictness: { value: boolean; label: string }[] = [
    { value: true, label: "Strict" },
    { value: false, label: "Flexible" },
  ];

  return (
    <FormCard step="03" title="Budget">
      <div className="grid gap-[13px] @md:grid-cols-[.85fr_1.2fr_1.2fr]">
        <label className="block">
          <span className={labelClass}>Amount</span>
          <div
            className={`${inputShellClass} ${errors.budgetAmount ? inputShellErrorClass : ""}`}
          >
            <span className="text-xs font-bold text-teal">€</span>
            <input
              id="trip-budget"
              className={inputClass}
              value={values.budgetAmount}
              onChange={(event) => {
                const input = event.target;
                const formatted = amountChars(input.value);
                const caret = amountCaret(formatted, input.selectionStart ?? input.value.length, input.value);
                onChange({ budgetAmount: formatted });
                // Restore the caret after React re-renders the reformatted value.
                requestAnimationFrame(() => input.setSelectionRange(caret, caret));
              }}
              placeholder="1,500"
              inputMode="decimal"
              aria-invalid={Boolean(errors.budgetAmount)}
              aria-describedby={errors.budgetAmount ? "trip-budget-error" : undefined}
            />
          </div>
        </label>

        <div>
          <span className={labelClass}>Budget covers</span>
          <div className={chipRowClass} role="group" aria-label="Budget covers">
            {scope.map((option) => (
              <button
                key={option.label}
                type="button"
                className={`${chipClass} ${values.budgetPerPerson === option.value ? chipActiveClass : ""}`}
                aria-pressed={values.budgetPerPerson === option.value}
                onClick={() => onChange({ budgetPerPerson: option.value })}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className={labelClass}>When it doesn&apos;t fit</span>
          <div className={chipRowClass} role="group" aria-label="Budget strictness">
            {strictness.map((option) => (
              <button
                key={option.label}
                type="button"
                className={`${chipClass} ${values.budgetStrict === option.value ? chipActiveClass : ""}`}
                aria-pressed={values.budgetStrict === option.value}
                onClick={() => onChange({ budgetStrict: option.value })}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {errors.budgetAmount ? (
        <p id="trip-budget-error" className={errorClass} role="alert">
          {errors.budgetAmount}
        </p>
      ) : null}

      <p className={hintClass}>
        Strict keeps every recommendation inside the budget; flexible may suggest
        one upgrade with the overage spelled out.
      </p>
    </FormCard>
  );
}
