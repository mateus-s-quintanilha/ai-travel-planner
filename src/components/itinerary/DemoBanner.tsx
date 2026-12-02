import { DEMO_BANNER_TEXT, isDemoMode } from "./display";

interface DemoBannerProps {
  /** From the live `done` frame. */
  demoMode?: boolean;
  /** From a stored trip; `"mock"` means the same thing. */
  engineUsed?: string | null;
  /** Keep the banner pinned while the reader scrolls the itinerary. */
  sticky?: boolean;
  className?: string;
}

/**
 * Persistent, visible notice that this plan came from the offline engine
 * (FR-012). Renders nothing when a real engine served the itinerary.
 */
export function DemoBanner({
  demoMode,
  engineUsed,
  sticky = true,
  className = "",
}: DemoBannerProps) {
  if (!isDemoMode({ demoMode, engineUsed })) return null;

  return (
    <div
      role="status"
      className={`${sticky ? "sticky top-0 z-10" : ""} flex items-center gap-2.5 border-b border-[#f0c9b3] bg-coral-soft px-4 py-2.5 text-[10px] font-bold leading-snug text-[#8a3b28] ${className}`}
    >
      <span aria-hidden="true" className="text-[12px]">
        ⚠
      </span>
      <p>{DEMO_BANNER_TEXT}</p>
    </div>
  );
}
