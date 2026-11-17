import timelineData from "@/mocks/timeline.json";
import { TimelineResponse } from "@/types/timeline";
import { loadTimeline, saveTimeline } from "@/lib/timelineCache";

export async function getTimeline(branchId: string): Promise<TimelineResponse> {
  const fallback = timelineData as TimelineResponse;

  if (typeof window === "undefined") {
    return fallback;
  }

  try {
    const cached = await loadTimeline(branchId);
    if (cached) {
      return cached;
    }

    try {
      await saveTimeline(branchId, fallback);
    } catch (saveError) {
      console.warn("Failed to cache timeline:", saveError);
    }

    return fallback;
  } catch (error) {
    console.warn("Failed to load timeline from cache:", error);
    return fallback;
  }
}
