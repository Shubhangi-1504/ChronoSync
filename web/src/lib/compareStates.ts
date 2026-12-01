import { fetchWithTimeout } from "@/lib/fetchWithTimeout";

export interface Rfc6902Patch {
  op: "add" | "remove" | "replace";
  path: string;
  old_value?: unknown;
  new_value?: unknown;
}

export type CompareSource = "api" | "mock";

export interface CompareStatesResult {
  vector_cosine_distance: number | null;
  rfc6902_patches: Rfc6902Patch[];
  source: CompareSource;
}

function hashString(str: string): number {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash + str.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidPatch(value: unknown): value is Rfc6902Patch {
  if (!isPlainObject(value)) return false;
  return (
    (value.op === "add" || value.op === "remove" || value.op === "replace") &&
    typeof value.path === "string"
  );
}

function isValidCompareApiResponse(
  value: unknown
): value is { vector_cosine_distance: number | null; rfc6902_patches: Rfc6902Patch[] } {
  if (!isPlainObject(value)) return false;
  const distValid =
    value.vector_cosine_distance === null ||
    (typeof value.vector_cosine_distance === "number" &&
      Number.isFinite(value.vector_cosine_distance));
  return (
    distValid &&
    Array.isArray(value.rfc6902_patches) &&
    value.rfc6902_patches.every(isValidPatch)
  );
}

function computeMockCompare(
  leftHash: string,
  rightHash: string
): CompareStatesResult {
  const sortedKey = [leftHash, rightHash].sort().join(":");
  const hashVal = hashString(sortedKey);
  const distance = Math.round((((hashVal % 890) + 50) / 1000) * 100) / 100;

  const samplePatches: Rfc6902Patch[] = [
    {
      op: "replace",
      path: "/model_output/response",
      old_value: `Snapshot [${leftHash.slice(0, 6)}] response`,
      new_value: `Snapshot [${rightHash.slice(0, 6)}] response`,
    },
    {
      op: "add",
      path: "/metadata/temperature",
      new_value: 0.7,
    },
    {
      op: "remove",
      path: "/experimental/deprecated_flag",
      old_value: true,
    },
  ];

  const patchCount = hashVal % 2 === 0 ? 2 : 3;
  return {
    vector_cosine_distance: distance,
    rfc6902_patches: samplePatches.slice(0, patchCount),
    source: "mock",
  };
}

export async function compareStates(
  leftHash: string,
  rightHash: string
): Promise<CompareStatesResult> {
  // Equal-hash fast path before any network call.
  if (leftHash === rightHash) {
    return {
      vector_cosine_distance: 0.0,
      rfc6902_patches: [],
      source: "mock",
    };
  }

  if (typeof window !== "undefined") {
    try {
      const res = await fetchWithTimeout("/api/diffs/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          left_state_hash: leftHash,
          right_state_hash: rightHash,
        }),
      });
      if (res.ok) {
        const json: unknown = await res.json();
        if (isValidCompareApiResponse(json)) {
          return {
            vector_cosine_distance: json.vector_cosine_distance,
            rfc6902_patches: json.rfc6902_patches,
            source: "api",
          };
        }
      }
    } catch {
      // Fall back to mock comparison on network/parse error.
    }
  }

  return computeMockCompare(leftHash, rightHash);
}
