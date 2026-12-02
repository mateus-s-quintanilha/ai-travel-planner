import { PlannerExperience } from "@/components/planner/PlannerExperience";

/**
 * Home — the trip request form plus the itinerary it generates (T016).
 * The interactive parts live in `PlannerExperience`; this page stays a server
 * component so metadata and fonts from the layout still apply.
 */
export default function Home() {
  return <PlannerExperience />;
}
