export interface Rfc6902Patch {
  op: "add" | "remove" | "replace";
  path: string;
  old_value?: unknown;
  new_value?: unknown;
}

export interface CompareStatesResult {
  vector_cosine_distance: number;
  rfc6902_patches: Rfc6902Patch[];
}

function hashString(str: string): number {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash + str.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

// TODO: Replace with real POST /api/diffs/compare call
export async function compareStates(
  leftHash: string,
  rightHash: string
): Promise<{
  vector_cosine_distance: number;
  rfc6902_patches: Array<{
    op: "add" | "remove" | "replace";
    path: string;
    old_value?: unknown;
    new_value?: unknown;
  }>;
}> {
  // If leftHash === rightHash, return distance 0.0 and an empty patches array immediately (the PRD hash fast path).
  if (leftHash === rightHash) {
    return {
      vector_cosine_distance: 0.0,
      rfc6902_patches: [],
    };
  }

  // TODO: Call real POST /api/diffs/compare API endpoint
  // const res = await fetch("/api/diffs/compare", {
  //   method: "POST",
  //   headers: { "Content-Type": "application/json" },
  //   body: JSON.stringify({ left_hash: leftHash, right_hash: rightHash }),
  // });
  // if (!res.ok) {
  //   throw new Error(`Failed to compare states: ${res.statusText}`);
  // }
  // return res.json();

  // Deterministically derive distance between 0.0 and 1.0 from the two hashes
  const sortedKey = [leftHash, rightHash].sort().join(":");
  const hashVal = hashString(sortedKey);
  const distance = Math.round((((hashVal % 890) + 50) / 1000) * 100) / 100;

  // 2 to 3 sample patches
  const samplePatches: Array<{
    op: "add" | "remove" | "replace";
    path: string;
    old_value?: unknown;
    new_value?: unknown;
  }> = [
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
  const patches = samplePatches.slice(0, patchCount);

  return {
    vector_cosine_distance: distance,
    rfc6902_patches: patches,
  };
}
