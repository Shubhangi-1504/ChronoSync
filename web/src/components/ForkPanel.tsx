"use client";

import React, { useState, useEffect, useMemo } from "react";
import Editor from "@monaco-editor/react";
import { TimelineNode, TimelineSnapshot } from "@/types/timeline";
import { forkBranch, ForkBranchRequest, ForkBranchResponse } from "@/lib/forkBranch";
import mockTimeline from "@/mocks/timeline.json";

export interface ForkPanelProps {
  node?: TimelineNode | null;
  snapshot?: TimelineSnapshot | null;
  snapshots_by_tick?: Record<string | number, TimelineSnapshot>;
  selectedTick?: number;
  locked_prng_seed?: number | string;
  onForked?: (newBranchId: string) => void;
}

export default function ForkPanel({
  node,
  snapshot,
  snapshots_by_tick,
  selectedTick,
  locked_prng_seed,
  onForked,
}: ForkPanelProps) {
  const tick = node?.lamport_tick ?? selectedTick ?? 0;
  const agentId = node?.agent_id ?? "";

  const initialPrompt = useMemo(() => {
    if (snapshot?.llm_output !== undefined) {
      return typeof snapshot.llm_output === "string"
        ? snapshot.llm_output
        : JSON.stringify(snapshot.llm_output, null, 2);
    }

    if (snapshots_by_tick) {
      const snap = snapshots_by_tick[tick] ?? snapshots_by_tick[String(tick)];
      if (snap?.llm_output !== undefined) {
        return typeof snap.llm_output === "string"
          ? snap.llm_output
          : JSON.stringify(snap.llm_output, null, 2);
      }
    }

    const mockSnapshots = mockTimeline.snapshots_by_tick as Record<string, TimelineSnapshot>;
    if (mockSnapshots) {
      const snap = mockSnapshots[String(tick)] ?? mockSnapshots[tick];
      if (snap?.llm_output !== undefined) {
        return typeof snap.llm_output === "string"
          ? snap.llm_output
          : JSON.stringify(snap.llm_output, null, 2);
      }
    }

    if ((node as any)?.llm_output !== undefined) {
      const output = (node as any).llm_output;
      return typeof output === "string"
        ? output
        : JSON.stringify(output, null, 2);
    }

    return "";
  }, [node, snapshot, snapshots_by_tick, tick]);

  const [editedPrompt, setEditedPrompt] = useState<string>(initialPrompt);
  const [branchName, setBranchName] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [forkResponse, setForkResponse] = useState<ForkBranchResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setEditedPrompt(initialPrompt);
    setForkResponse(null);
    setError(null);
  }, [initialPrompt]);

  const handleFork = async () => {
    setIsLoading(true);
    setError(null);

    const body: ForkBranchRequest = {
      parent_branch_id: node?.branch_id ?? "main",
      new_branch_name: branchName,
      fork_lamport_tick: tick,
      edited_prompt: editedPrompt,
      locked_prng_seed: locked_prng_seed ?? 1337,
    };

    try {
      const res = await forkBranch(body);
      if (!res || typeof res.new_branch_id !== "string") {
        throw new Error("Received an unexpected fork response.");
      }
      setForkResponse(res);
      onForked?.(res.new_branch_id);
    } catch (err) {
      setForkResponse(null);
      setError(err instanceof Error ? err.message : "Failed to fork branch");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      data-testid="fork-panel"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 12,
        borderTop: "1px solid #e2e8f0",
        paddingTop: 16,
      }}
    >
      <h3
        style={{
          fontSize: "16px",
          fontWeight: 700,
          margin: 0,
          color: "#0f172a",
        }}
      >
        Fork Panel
      </h3>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 6,
          fontSize: "14px",
          color: "#1f2937",
        }}
      >
        <div>
          <strong style={{ color: "#475569" }}>tick:</strong>{" "}
          <span data-testid="fork_node_tick">{tick}</span>
        </div>

        <div>
          <strong style={{ color: "#475569" }}>agent_id:</strong>{" "}
          <span data-testid="fork_node_agent_id">{agentId}</span>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <strong style={{ fontSize: "13px", color: "#475569" }}>
          llm_output (JSON):
        </strong>
        <div
          style={{
            border: "1px solid #cbd5e1",
            borderRadius: "6px",
            overflow: "hidden",
          }}
        >
          <Editor
            height="180px"
            language="json"
            value={editedPrompt}
            onChange={(value) => setEditedPrompt(value ?? "")}
            options={{
              minimap: { enabled: false },
              lineNumbers: "on",
              scrollBeyondLastLine: false,
              wordWrap: "on",
              automaticLayout: true,
              fontSize: 12,
            }}
          />
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <label
          htmlFor="fork-branch-name"
          style={{ fontSize: "13px", fontWeight: 600, color: "#475569" }}
        >
          Branch Name
        </label>
        <input
          id="fork-branch-name"
          type="text"
          placeholder="Enter branch name"
          aria-label="Branch name"
          data-testid="branch-name-input"
          value={branchName}
          onChange={(e) => setBranchName(e.target.value)}
          style={{
            padding: "8px 10px",
            borderRadius: "6px",
            border: "1px solid #cbd5e1",
            fontSize: "13px",
            boxSizing: "border-box",
            width: "100%",
          }}
        />
      </div>

      <button
        type="button"
        onClick={handleFork}
        disabled={isLoading}
        aria-label="Fork from this step"
        data-testid="fork-button"
        style={{
          padding: "8px 14px",
          backgroundColor: "#2563eb",
          color: "#ffffff",
          border: "none",
          borderRadius: "6px",
          fontSize: "13px",
          fontWeight: 600,
          cursor: isLoading ? "not-allowed" : "pointer",
          opacity: isLoading ? 0.7 : 1,
        }}
      >
        Fork from this step
      </button>

      {forkResponse && (
        <div
          data-testid="fork-response"
          style={{
            fontSize: "13px",
            color: "#059669",
            fontWeight: 500,
            display: "flex",
            flexDirection: "column",
            gap: 4,
          }}
        >
          <div>
            Forked: {forkResponse.cached_steps_copied ?? 0} steps cached, cost $
            {Number(forkResponse.replay_token_cost ?? 0).toFixed(2)}
          </div>
          <div
            data-testid="fork-source-badge"
            style={{
              fontSize: "12px",
              color: forkResponse.source === "api" ? "#166534" : "#92400e",
              fontWeight: 600,
            }}
          >
            Source: {forkResponse.source === "api" ? "Live API" : "Mock fallback"}
            {forkResponse.source === "mock" && forkResponse.fallback_reason
              ? ` (${forkResponse.fallback_reason})`
              : ""}
          </div>
        </div>
      )}

      {error && (
        <div
          data-testid="fork-error"
          style={{
            fontSize: "13px",
            color: "#dc2626",
            fontWeight: 500,
          }}
        >
          {error}
        </div>
      )}
    </div>
  );
}
