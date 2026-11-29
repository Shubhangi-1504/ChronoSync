import { Router, type Request, type Response } from "express";
import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../db.js";
import { computePatches, type Rfc6902Patch } from "./jsonPatch.js";

export const diffsRouter = Router();

function toInputJson(
  value: unknown
): Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput {
  if (value === undefined) return Prisma.DbNull;
  if (value === null) return Prisma.JsonNull;
  return value as Prisma.InputJsonValue;
}

function formatStoredPatch(p: {
  op: string;
  path: string;
  oldValue: Prisma.JsonValue | null;
  newValue: Prisma.JsonValue | null;
}): Rfc6902Patch {
  const op =
    p.op === "add" || p.op === "remove" || p.op === "replace"
      ? p.op
      : "replace";

  if (op === "add") {
    return { op, path: p.path, new_value: p.newValue };
  }
  if (op === "remove") {
    return { op, path: p.path, old_value: p.oldValue };
  }
  return {
    op,
    path: p.path,
    old_value: p.oldValue,
    new_value: p.newValue,
  };
}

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

  // Equal-hash fast path: return immediately without querying blobs or diffs.
  if (leftStateHash === rightStateHash) {
    res.status(200).json({
      vector_cosine_distance: 0.0,
      rfc6902_patches: [],
    });
    return;
  }

  // Return cached StateDiff if one already exists for this pair.
  try {
    const existing = await prisma.stateDiff.findUnique({
      where: {
        leftStateHash_rightStateHash: {
          leftStateHash,
          rightStateHash,
        },
      },
      include: {
        patches: {
          orderBy: { patchIdx: "asc" },
        },
      },
    });
    if (existing) {
      res.status(200).json({
        vector_cosine_distance: existing.vectorCosineDistance,
        rfc6902_patches: existing.patches.map(formatStoredPatch),
      });
      return;
    }
  } catch {
    // Ignore cache lookup failure and continue computing diff.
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

  const rfc6902_patches = computePatches(
    leftSnap.memoryBlobJson,
    rightSnap.memoryBlobJson
  );

  let vector_cosine_distance: number | null = null;
  try {
    const rows = await prisma.$queryRaw<Array<{ distance: number | null }>>`
      SELECT (a."embedding_vector" <=> b."embedding_vector")::float8 AS distance
      FROM "state_snapshots" a, "state_snapshots" b
      WHERE a."state_hash" = ${leftStateHash}
        AND b."state_hash" = ${rightStateHash}
        AND a."embedding_vector" IS NOT NULL
        AND b."embedding_vector" IS NOT NULL
    `;
    const rawDistance = rows[0]?.distance;
    if (typeof rawDistance === "number" && Number.isFinite(rawDistance)) {
      vector_cosine_distance = Math.min(1.0, Math.max(0.0, rawDistance));
    }
  } catch {
    vector_cosine_distance = null;
  }

  // Persist into StateDiff + DiffPatch only when cosine distance is available
  // (StateDiff.vectorCosineDistance is a non-null Float); ignore persistence errors.
  if (vector_cosine_distance !== null) {
    const distanceToPersist = vector_cosine_distance;
    try {
      await prisma.$transaction(async (tx) => {
        const already = await tx.stateDiff.findUnique({
          where: {
            leftStateHash_rightStateHash: {
              leftStateHash,
              rightStateHash,
            },
          },
          select: { diffId: true },
        });
        if (already) return;

        const created = await tx.stateDiff.create({
          data: {
            leftStateHash,
            rightStateHash,
            vectorCosineDistance: distanceToPersist,
          },
        });

        if (rfc6902_patches.length > 0) {
          await tx.diffPatch.createMany({
            data: rfc6902_patches.map((patch, idx) => ({
              diffId: created.diffId,
              patchIdx: idx,
              op: patch.op,
              path: patch.path,
              oldValue: toInputJson(patch.old_value),
              newValue: toInputJson(patch.new_value),
            })),
          });
        }
      });
    } catch {
      // Persistence failure must not fail the diff response.
    }
  }

  res.status(200).json({
    vector_cosine_distance,
    rfc6902_patches,
  });
});
