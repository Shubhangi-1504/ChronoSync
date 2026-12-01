import { TimelineResponse } from "@/types/timeline";

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function getExportFilename(
  timeline: TimelineResponse | null | undefined
): string {
  const rawName =
    timeline?.branch_info?.name ||
    timeline?.branch_info?.branch_id ||
    "timeline";
  const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, "_") || "timeline";
  return `${safeName}.chronosync.json`;
}

/**
 * Triggers a browser download of `<branch_name>.chronosync.json` containing the timeline.
 */
export function exportTimeline(timeline: TimelineResponse): void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return;
  }

  const filename = getExportFilename(timeline);

  const json = JSON.stringify(timeline, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);

  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

/**
 * Reads and validates an imported timeline fixture file.
 * Throws a descriptive error if the file is not valid JSON or is missing required fields.
 */
export async function importTimelineFile(
  file: File
): Promise<TimelineResponse> {
  const text = await file.text();

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("Invalid JSON file: unable to parse timeline fixture.");
  }

  if (!isPlainObject(parsed)) {
    throw new Error(
      "Invalid timeline fixture: expected a JSON object with branch_info, nodes, edges, and snapshots_by_tick."
    );
  }

  const invalidFields: string[] = [];
  if (!isPlainObject(parsed.branch_info)) {
    invalidFields.push("branch_info");
  }
  if (!Array.isArray(parsed.nodes)) {
    invalidFields.push("nodes");
  }
  if (!Array.isArray(parsed.edges)) {
    invalidFields.push("edges");
  }
  if (!isPlainObject(parsed.snapshots_by_tick)) {
    invalidFields.push("snapshots_by_tick");
  }

  if (invalidFields.length > 0) {
    throw new Error(
      `Invalid timeline fixture: missing or invalid ${invalidFields.join(", ")}.`
    );
  }

  return parsed as unknown as TimelineResponse;
}
