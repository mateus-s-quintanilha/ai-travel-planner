"use client";

import { useState } from "react";

import { formatMoney } from "@/lib/format/money";

interface LiveRateButtonProps {
  name: string;
  city: string;
  checkIn: string;
  checkOut: string;
  adults: number;
  currency: string;
  fallbackHref: string;
}

type State =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "done"; pricePerNightMinor: number }
  | { status: "none" }
  | { status: "error" };

/** Checks one hotel's live rate when clicked. Nothing is requested until the user asks. */
export function LiveRateButton({ name, city, checkIn, checkOut, adults, currency, fallbackHref }: LiveRateButtonProps) {
  const [state, setState] = useState<State>({ status: "idle" });

  async function check() {
    setState({ status: "loading" });
    const params = new URLSearchParams({
      name,
      city,
      checkIn,
      checkOut,
      adults: String(adults),
      currency,
    });
    try {
      const response = await fetch(`/api/hotel-rate?${params.toString()}`);
      const body = (await response.json()) as { rate?: { pricePerNightMinor: number } | null };
      if (!response.ok) {
        setState({ status: "error" });
      } else if (!body.rate) {
        setState({ status: "none" });
      } else {
        setState({ status: "done", pricePerNightMinor: body.rate.pricePerNightMinor });
      }
    } catch {
      setState({ status: "error" });
    }
  }

  const fallback = (
    <a
      href={fallbackHref}
      target="_blank"
      rel="noopener noreferrer"
      className="text-[9px] font-bold text-teal underline underline-offset-2"
    >
      Check on Booking.com
    </a>
  );

  if (state.status === "done") {
    return (
      <p className="text-[9px] font-semibold text-ink-deep">
        Live: {formatMoney(state.pricePerNightMinor, currency)} / night
      </p>
    );
  }
  if (state.status === "none") {
    return (
      <p className="text-[9px] font-semibold text-[#71817e]">
        No rooms listed for these dates · {fallback}
      </p>
    );
  }
  if (state.status === "error") {
    return (
      <p className="text-[9px] font-semibold text-[#71817e]">
        Live check unavailable · {fallback}
      </p>
    );
  }
  return (
    <button
      type="button"
      onClick={check}
      disabled={state.status === "loading"}
      className="text-[9px] font-bold text-teal underline underline-offset-2 disabled:opacity-50"
    >
      {state.status === "loading" ? "Checking…" : "Check live rate"}
    </button>
  );
}
