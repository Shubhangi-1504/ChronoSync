"use client";

import React, { useState, useMemo, useEffect } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  Position,
  type Node,
  type Edge,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { TimelineResponse, TimelineNode, TimelineSnapshot } from "@/types/timeline";
import { loadTimeline, saveTimeline } from "@/lib/timelineCache";
import mockTimeline from "@/mocks/timeline.json";
import ForkPanel from "@/components/ForkPanel";
import DiffInspector from "@/components/DiffInspector";

export interface TimelineDagProps {
  timeline?: TimelineResponse;
  initialTimeline?: TimelineResponse;
  initialData?: TimelineResponse;
  data?: TimelineResponse;
  branch_info?: TimelineResponse["branch_info"];
  nodes?: TimelineResponse["nodes"];
  edges?: TimelineResponse["edges"];
  snapshots_by_tick?: TimelineResponse["snapshots_by_tick"];
}

function getNodeStyle(
  node: TimelineNode,
  isSelected: boolean = false
): React.CSSProperties {
  const baseStyle: React.CSSProperties = {
    padding: "10px 14px",
    borderRadius: "8px",
    fontSize: "12px",
    fontWeight: 600,
    textAlign: "center",
    whiteSpace: "pre-line",
    width: 120,
    boxShadow: isSelected
      ? "0 0 0 2px #2563eb, 0 4px 6px rgba(0,0,0,0.15)"
      : "0 1px 3px rgba(0,0,0,0.1)",
  };

  const highlightBorder = isSelected ? "4px solid #2563eb" : undefined;

  if (!node.gate_passed) {
    return {
      ...baseStyle,
      background: "#ef4444",
      backgroundColor: "#ef4444",
      color: "#ffffff",
      border: highlightBorder ?? "2px solid #b91c1c",
    };
  }

  if (node.is_cached_cow) {
    return {
      ...baseStyle,
      background: "#9ca3af",
      backgroundColor: "#9ca3af",
      color: "#1f2937",
      border: highlightBorder ?? "2px solid #6b7280",
    };
  }

  return {
    ...baseStyle,
    background: "#ffffff",
    backgroundColor: "#ffffff",
    color: "#1f2937",
    border: highlightBorder ?? "2px solid #cbd5e1",
  };
}

export default function TimelineDag(props: TimelineDagProps) {
  const [selectedTick, setSelectedTick] = useState<number>(0);

  const initialTimeline =
    props.initialTimeline ??
    props.initialData ??
    props.timeline ??
    props.data ??
    (props.nodes
      ? (props as unknown as TimelineResponse)
      : (mockTimeline as TimelineResponse));

  const [timeline, setTimeline] = useState<TimelineResponse>(initialTimeline);

  useEffect(() => {
    let isMounted = true;

    async function initTimeline() {
      try {
        const cached = await loadTimeline("main");
        if (!isMounted) return;

        if (cached) {
          setTimeline(cached);
        } else {
          const data =
            props.initialTimeline ??
            props.initialData ??
            props.timeline ??
            props.data ??
            (mockTimeline as TimelineResponse);
          setTimeline(data);
          await saveTimeline("main", data);
        }
      } catch (err) {
        console.warn("Failed to load or save timeline in cache:", err);
      }
    }

    initTimeline();

    return () => {
      isMounted = false;
    };
  }, []);

  const timelineNodes = useMemo(
    () => timeline?.nodes ?? props.nodes ?? [],
    [timeline, props.nodes]
  );
  const timelineEdges = useMemo(
    () => timeline?.edges ?? props.edges ?? [],
    [timeline, props.edges]
  );
  const snapshotsByTick =
    timeline?.snapshots_by_tick ?? props.snapshots_by_tick ?? {};

  const maxTick = useMemo(() => {
    const mainNodes = timelineNodes.filter((node) => node.branch_id === "main");
    if (mainNodes.length === 0) return 0;
    return Math.max(...mainNodes.map((n) => n.lamport_tick));
  }, [timelineNodes]);

  const nodes: Node[] = useMemo(() => {
    const TICK_SPACING = 180;
    const START_X = 60;
    const MAIN_Y = 100;
    const FORK_Y = 260;

    return timelineNodes.map((node) => {
      const isMain = node.branch_id === "main";
      const isSelected = isMain && node.lamport_tick === selectedTick;
      const x = START_X + node.lamport_tick * TICK_SPACING;
      const y = isMain ? MAIN_Y : FORK_Y;

      return {
        id: node.node_id,
        position: { x, y },
        data: {
          label: `T${node.lamport_tick}\n${node.agent_id}`,
          ...node,
        },
        sourcePosition: Position.Right,
        targetPosition: Position.Left,
        style: getNodeStyle(node, isSelected),
        className: isSelected ? "selected-node highlighted-node" : undefined,
      };
    });
  }, [timelineNodes, selectedTick]);

  const edges: Edge[] = useMemo(() => {
    return timelineEdges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
    }));
  }, [timelineEdges]);

  const tickMap = useMemo(() => {
    const map = new Map<
      number,
      { node?: TimelineNode; snapshot?: TimelineSnapshot }
    >();

    for (const node of timelineNodes) {
      const existing = map.get(node.lamport_tick);
      if (!existing?.node || node.branch_id === "main") {
        map.set(node.lamport_tick, {
          ...existing,
          node,
        });
      }
    }

    if (snapshotsByTick) {
      for (const [key, snap] of Object.entries(snapshotsByTick)) {
        const tick = Number(key);
        if (!Number.isNaN(tick)) {
          const existing = map.get(tick);
          map.set(tick, {
            ...existing,
            snapshot: snap,
          });
        }
      }
    }

    return map;
  }, [timelineNodes, snapshotsByTick]);

  const selectedTickData = tickMap.get(selectedTick);
  const selectedNode = selectedTickData?.node;
  const snapshot = selectedTickData?.snapshot;

  const onNodeClick = (_: React.MouseEvent, node: Node) => {
    const tick = (node.data as unknown as TimelineNode)?.lamport_tick;
    if (typeof tick === "number") {
      setSelectedTick(tick);
    }
  };

  return (
    <div
      style={{
        display: "flex",
        width: "100%",
        height: "100vh",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          flex: 1,
          minWidth: 0,
          height: "100%",
        }}
      >
        <div
          style={{
            flex: 1,
            width: "100%",
            minHeight: 0,
            position: "relative",
          }}
        >
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodeClick={onNodeClick}
            fitView
          >
            <Background />
            <Controls />
          </ReactFlow>
        </div>

        <div
          style={{
            padding: "16px 24px",
            borderTop: "1px solid #e2e8f0",
            backgroundColor: "#ffffff",
            display: "flex",
            alignItems: "center",
            gap: "16px",
          }}
        >
          <input
            type="range"
            min={0}
            max={maxTick}
            step={1}
            value={selectedTick}
            onChange={(e) => setSelectedTick(Number(e.target.value))}
            aria-label="Timeline scrubber"
            style={{ flex: 1, cursor: "pointer" }}
          />
          <span
            style={{
              fontWeight: 600,
              fontSize: "14px",
              color: "#1f2937",
              minWidth: "48px",
            }}
          >
            Tick: <span>{selectedTick}</span>
          </span>
        </div>
      </div>

      <aside
        data-testid="side-panel"
        style={{
          width: 320,
          height: "100%",
          backgroundColor: "#f8fafc",
          borderLeft: "1px solid #e2e8f0",
          padding: 20,
          boxSizing: "border-box",
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <h2
          style={{
            fontSize: "16px",
            fontWeight: 700,
            margin: 0,
            color: "#0f172a",
          }}
        >
          Tick Details
        </h2>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 12,
            fontSize: "14px",
            color: "#1f2937",
          }}
        >
          <div>
            <strong style={{ color: "#475569" }}>lamport_tick:</strong>{" "}
            <span data-testid="lamport_tick">
              {selectedNode?.lamport_tick ?? selectedTick}
            </span>
          </div>

          <div>
            <strong style={{ color: "#475569" }}>agent_id:</strong>{" "}
            <span data-testid="agent_id">{selectedNode?.agent_id ?? ""}</span>
          </div>

          <div>
            <strong style={{ color: "#475569" }}>state_hash:</strong>{" "}
            <span
              data-testid="state_hash"
              style={{ fontFamily: "monospace" }}
            >
              {selectedNode?.state_hash ?? snapshot?.state_hash ?? ""}
            </span>
          </div>

          <div>
            <strong style={{ color: "#475569" }}>token_cost:</strong>{" "}
            <span data-testid="token_cost">
              {selectedNode?.token_cost !== undefined
                ? selectedNode.token_cost
                : ""}
            </span>
          </div>

          <div>
            <strong style={{ color: "#475569" }}>gate_passed:</strong>{" "}
            <span data-testid="gate_passed">
              {selectedNode !== undefined
                ? String(selectedNode.gate_passed)
                : ""}
            </span>
          </div>

          <div>
            <strong style={{ color: "#475569" }}>llm_output:</strong>
            <div
              data-testid="llm_output"
              style={{
                marginTop: 6,
                padding: "10px",
                backgroundColor: "#ffffff",
                border: "1px solid #cbd5e1",
                borderRadius: "6px",
                whiteSpace: "pre-wrap",
                fontSize: "13px",
                lineHeight: "1.4",
                color: "#0f172a",
              }}
            >
              {snapshot?.llm_output ?? ""}
            </div>
          </div>
        </div>

        <ForkPanel
          node={selectedNode}
          snapshot={snapshot}
          snapshots_by_tick={snapshotsByTick}
          selectedTick={selectedTick}
        />

        <DiffInspector
          timeline={timeline}
          nodes={timelineNodes}
          snapshots_by_tick={snapshotsByTick}
          selectedTick={selectedTick}
        />
      </aside>
    </div>
  );
}
