import type { ReactNode } from "react";
import { cardClass, legendClass, legendNumberClass } from "./ui";

interface FormCardProps {
  step: string;
  title: string;
  children: ReactNode;
}

/** White card with a numbered legend, matching the prototype's `form-card`. */
export function FormCard({ step, title, children }: FormCardProps) {
  return (
    <fieldset className={cardClass}>
      <legend className={legendClass}>
        <span className={legendNumberClass}>{step}</span>
        {title}
      </legend>
      {children}
    </fieldset>
  );
}
