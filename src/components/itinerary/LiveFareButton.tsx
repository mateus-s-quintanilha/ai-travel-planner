"use client";

import { useState } from "react";

import { formatMoney } from "@/lib/format/money";

interface LiveFareButtonProps {
  from: string;
  to: string;
  departDate: string;
  returnDate: string;
  adults: number;
  currency: string;
}

type State =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "done"; pricePerPersonMinor: number; airline: string }
  | { status: "none" }
  | { status: "error"; message: string };

/** Fetches one live fare when clicked. Nothing is requested until the user asks. */
export function LiveFareButton({ from, to, departDate, returnDate, adults, currency }: LiveFareButtonProps) {
  const [state, setState] = useState<State>({ status: "idle" });

  async function check() {
    setState({ status: "loading" });
    const params = new URLSearchParams({
      from,
      to,
      departure: departDate,
      return: returnDate,
      adults: String(adults),
      currency,
    });
    try {
      const response = await fetch(`/api/flight-fare?${params.toString()}`);
      const body = (await response.json()) as {
        fare?: { pricePerPersonMinor: number; airline: string } | null;
        message?: string;
      };
      if (!response.ok) {
        setState({ status: "error", message: body.message ?? "Live fare lookup failed" });
      } else if (!body.fare) {
        setState({ status: "none" });
      } else {
        setState({ status: "done", pricePerPersonMinor: body.fare.pricePerPersonMinor, airline: body.fare.airline });
      }
    } catch {
      setState({ status: "error", message: "Live fare lookup failed" });
    }
  }

  if (state.status === "done") {
    return (
      <p className="text-[9px] font-semibold text-ink-deep">
        Live: {formatMoney(state.pricePerPersonMinor, currency)} / person
        {state.airline ? ` · ${state.airline}` : ""}
      </p>
    );
  }
  if (state.status === "none") {
    return <p className="text-[9px] font-semibold text-[#71817e]">No live fare found</p>;
  }
  if (state.status === "error") {
    return <p className="text-[9px] font-semibold text-[#71817e]">{state.message}</p>;
  }
  return (
    <button
      type="button"
      onClick={check}
      disabled={state.status === "loading"}
      className="text-[9px] font-bold text-teal underline underline-offset-2 disabled:opacity-50"
    >
      {state.status === "loading" ? "Checking…" : "Check live fare"}
    </button>
  );
}
