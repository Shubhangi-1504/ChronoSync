import timelineData from "@/mocks/timeline.json";
import { TimelineResponse } from "@/types/timeline";
import { loadTimeline, saveTimeline } from "@/lib/timelineCache";

export type TimelineSource = "live" | "cache" | "mock";

const sourceByTimeline = new WeakMap<TimelineResponse, TimelineSource>();

export function getTimelineSource(
  timeline: TimelineResponse
): TimelineSource | undefined {
  return sourceByTimeline.get(timeline);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidTimelineResponse(value: unknown): value is TimelineResponse {
  if (!isPlainObject(value)) return false;
  return (
    isPlainObject(value.branch_info) &&
    Array.isArray(value.nodes) &&
    Array.isArray(value.edges) &&
    isPlainObject(value.snapshots_by_tick)
  );
}

export async function getTimeline(branchId: string): Promise<TimelineResponse> {
  const fallback = timelineData as TimelineResponse;

  if (typeof window === "undefined") {
    sourceByTimeline.set(fallback, "mock");
    return fallback;
  }

  try {
    const res = await fetch(
      `/api/branches/${encodeURIComponent(branchId)}/timeline`
    );
    if (res.ok) {
      const json: unknown = await res.json();
      if (isValidTimelineResponse(json)) {
        try {
          await saveTimeline(branchId, json);
        } catch (saveError) {
          console.warn("Failed to cache live timeline:", saveError);
        }
        sourceByTimeline.set(json, "live");
        return json;
      }
    }
  } catch (fetchError) {
    console.warn("Failed to fetch live timeline, falling back:", fetchError);
  }

  try {
    const cached = await loadTimeline(branchId);
    if (cached && isValidTimelineResponse(cached)) {
      sourceByTimeline.set(cached, "cache");
      return cached;
    }
  } catch (cacheError) {
    console.warn("Failed to load timeline from cache:", cacheError);
  }

  sourceByTimeline.set(fallback, "mock");
  return fallback;
}
