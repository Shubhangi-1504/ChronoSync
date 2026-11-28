import { Router, type Request, type Response } from "express";
import { prisma } from "../db.js";

export interface Rfc6902Patch {
  op: "add" | "remove" | "replace";
  path: string;
  old_value?: unknown;
  new_value?: unknown;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function escapeJsonPointer(segment: string | number): string {
  return String(segment).replace(/~/g, "~0").replace(/\//g, "~1");
}

function computeRfc6902Patches(
  left: unknown,
  right: unknown,
  path: string = ""
): Rfc6902Patch[] {
  if (Object.is(left, right)) {
    return [];
  }

  if (Array.isArray(left) && Array.isArray(right)) {
    const patches: Rfc6902Patch[] = [];
    const minLen = Math.min(left.length, right.length);
    for (let i = 0; i < minLen; i++) {
      patches.push(...computeRfc6902Patches(left[i], right[i], `${path}/${i}`));
    }
    for (let i = minLen; i < right.length; i++) {
      patches.push({
        op: "add",
        path: `${path}/${i}`,
        new_value: right[i],
      });
    }
    for (let i = left.length - 1; i >= minLen; i--) {
      patches.push({
        op: "remove",
        path: `${path}/${i}`,
        old_value: left[i],
      });
    }
    return patches;
  }

  if (isPlainObject(left) && isPlainObject(right)) {
    const patches: Rfc6902Patch[] = [];
    for (const key of Object.keys(left)) {
      const nextPath = `${path}/${escapeJsonPointer(key)}`;
      if (!(key in right)) {
        patches.push({
          op: "remove",
          path: nextPath,
          old_value: left[key],
        });
      } else {
        patches.push(...computeRfc6902Patches(left[key], right[key], nextPath));
      }
    }
    for (const key of Object.keys(right)) {
      if (!(key in left)) {
        patches.push({
          op: "add",
          path: `${path}/${escapeJsonPointer(key)}`,
          new_value: right[key],
        });
      }
    }
    return patches;
  }

  return [
    {
      op: "replace",
      path: path || "/",
      old_value: left,
      new_value: right,
    },
  ];
}

export const diffsRouter = Router();

diffsRouter.post("/diffs/compare", async (req: Request, res: Response) => {
  const body = req.body as Record<string, unknown> | undefined;
  const leftStateHash = body?.left_state_hash;
  const rightStateHash = body?.right_state_hash;

  if (
    typeof leftStateHash !== "string" ||
    leftStateHash.length === 0 ||
    typeof rightStateHash !== "string" ||
    rightStateHash.length === 0
  ) {
    res.status(400).json({ error: "invalid_body" });
    return;
  }

  if (leftStateHash === rightStateHash) {
    res.status(200).json({
      vector_cosine_distance: 0.0,
      rfc6902_patches: [],
    });
    return;
  }

  const [leftSnap, rightSnap] = await Promise.all([
    prisma.stateSnapshot.findUnique({
      where: { stateHash: leftStateHash },
      select: { stateHash: true, memoryBlobJson: true },
    }),
    prisma.stateSnapshot.findUnique({
      where: { stateHash: rightStateHash },
      select: { stateHash: true, memoryBlobJson: true },
    }),
  ]);

  if (!leftSnap || !rightSnap) {
    res.status(404).json({ error: "snapshot_not_found" });
    return;
  }

  const rfc6902_patches = computeRfc6902Patches(
    leftSnap.memoryBlobJson,
    rightSnap.memoryBlobJson
  );

  // StateSnapshot.embeddingVector is Unsupported("vector(1536)")? in Prisma,
  // so attempt pgvector cosine distance via $queryRaw and fall back to null if unavailable.
  let vector_cosine_distance: number | null = null;
  try {
    const rows = await prisma.$queryRaw<Array<{ distance: number | null }>>`
      SELECT (l."embedding_vector" <=> r."embedding_vector")::float8 AS distance
      FROM "state_snapshots" l, "state_snapshots" r
      WHERE l."state_hash" = ${leftStateHash}
        AND r."state_hash" = ${rightStateHash}
        AND l."embedding_vector" IS NOT NULL
        AND r."embedding_vector" IS NOT NULL
    `;
    const dist = rows[0]?.distance;
    if (typeof dist === "number" && Number.isFinite(dist)) {
      vector_cosine_distance = dist;
    }
  } catch {
    vector_cosine_distance = null;
  }

  res.status(200).json({
    vector_cosine_distance,
    rfc6902_patches,
  });
});
