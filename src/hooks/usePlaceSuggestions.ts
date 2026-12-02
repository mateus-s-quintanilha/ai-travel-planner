"use client";

// Debounced city suggestions from GET /api/places. Stale responses are dropped
// so the list always matches the latest query.

import { useEffect, useState } from "react";
import type { PlaceSuggestion } from "@/app/api/places/route";

const DEBOUNCE_MS = 300;
const MIN_QUERY_LENGTH = 2;

export function usePlaceSuggestions(query: string, enabled: boolean): {
  places: PlaceSuggestion[];
  loading: boolean;
} {
  const [places, setPlaces] = useState<PlaceSuggestion[]>([]);
  const [loading, setLoading] = useState(false);

  const term = query.trim();
  const active = enabled && term.length >= MIN_QUERY_LENGTH;

  useEffect(() => {
    if (!active) return;

    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      fetch(`/api/places?q=${encodeURIComponent(term)}`, { signal: controller.signal })
        .then((response) => (response.ok ? response.json() : { places: [] }))
        .then((body: { places?: PlaceSuggestion[] }) => {
          if (!controller.signal.aborted) setPlaces(Array.isArray(body.places) ? body.places : []);
        })
        .catch(() => {
          if (!controller.signal.aborted) setPlaces([]);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term, active]);

  // Inactive queries report no results without touching state in the effect.
  return active ? { places, loading } : { places: [], loading: false };
}
