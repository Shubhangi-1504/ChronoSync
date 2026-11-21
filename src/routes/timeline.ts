import { Router, type Request, type Response } from "express";
import { prisma } from "../db.js";

export const timelineRouter = Router();

timelineRouter.get("/branches/:id/timeline", async (req: Request, res: Response) => {
  const branchId = String(req.params.id);
  if (!branchId) {
    res.status(400).json({ error: "missing_branch_id" });
    return;
  }

  const branch = await prisma.branch.findUnique({
    where: { branchId },
  });

  if (!branch) {
    res.status(404).json({ error: "branch_not_found" });
    return;
  }

  const branchSteps = await prisma.branchStepMap.findMany({
    where: { branchId },
    orderBy: { lamportTick: "asc" },
    include: {
      node: {
        include: {
          snapshot: true,
          guardrail: true,
        },
      },
    },
  });

  const branch_info = {
    branch_id: branch.branchId,
    name: branch.name ?? "",
    parent_branch_id: branch.parentBranchId,
    fork_lamport_tick: branch.forkLamportTick,
    locked_prng_seed: branch.lockedPrngSeed.toString(),
  };

  const nodes = branchSteps.map((step) => ({
    node_id: step.node.nodeId,
    branch_id: step.branchId,
    lamport_tick: step.lamportTick,
    agent_id: step.node.agentId,
    state_hash: step.node.stateHash,
    token_cost: step.node.tokenCost.toNumber(),
    is_cached_cow: step.isCachedCow,
    gate_passed: step.node.guardrail ? step.node.guardrail.gatePassed : true,
  }));

  const edges = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    const current = nodes[i];
    const next = nodes[i + 1];
    if (current && next) {
      edges.push({
        id: `edge-${current.node_id}-${next.node_id}`,
        source: current.node_id,
        target: next.node_id,
      });
    }
  }

  const snapshots_by_tick: Record<string, { state_hash: string; llm_output: string }> = {};
  for (const step of branchSteps) {
    snapshots_by_tick[String(step.lamportTick)] = {
      state_hash: step.node.stateHash,
      llm_output: step.node.llmOutput,
    };
  }

  res.status(200).json({
    branch_info,
    nodes,
    edges,
    snapshots_by_tick,
  });
});
