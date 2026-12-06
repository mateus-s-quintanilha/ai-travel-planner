// Shared field styling, lifted from the approved prototype's form CSS
// (tripcraft-ai-docs/Figma Make App_files/index-BIlM7jGP.css).

export const labelClass =
  "mb-2 block text-[10px] font-extrabold tracking-[0.025em] text-[#536764]";

export const optionalClass = "ml-1 text-[9px] font-bold text-[#91a09d]";

export const inputShellClass =
  "flex h-[45px] items-center gap-2 rounded-[10px] border border-[#d9e1df] bg-[#fcfdfc] px-3 transition focus-within:border-teal focus-within:ring-[3px] focus-within:ring-teal/10";

export const inputShellErrorClass = "border-coral bg-coral-soft/20";

export const inputClass =
  "min-w-0 flex-1 bg-transparent text-xs font-semibold text-ink-deep outline-none placeholder:font-normal placeholder:text-[#91a09d]";

export const chipClass =
  "flex min-h-[33px] cursor-pointer items-center rounded-full border border-[#d8e1de] bg-paper px-3 text-[9px] font-bold text-[#536764] transition hover:border-teal hover:text-teal";

export const chipActiveClass = "border-teal bg-teal-soft text-teal";

export const chipRowClass = "flex flex-wrap gap-[7px]";

export const errorClass = "mt-1.5 text-[10px] font-bold text-coral";

export const hintClass = "mt-1.5 text-[9px] leading-relaxed text-muted";

export const cardClass =
  "@container min-w-0 rounded-2xl border border-line bg-paper p-6 shadow-[0_6px_24px_#15403d0b]";

export const legendClass =
  "mb-5 flex w-full items-center gap-2.5 font-display text-base font-bold text-ink-deep";

export const legendNumberClass =
  "grid h-7 w-7 place-items-center rounded-[9px] bg-teal-soft text-[9px] font-extrabold text-teal";

export const fieldGridClass = "grid gap-[11px] @md:grid-cols-[1.3fr_1fr_1fr]";
