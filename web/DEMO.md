# ChronoSync Debugger — 3–4 Minute Demo Script

## Setup (0:00 – 0:30)

1. Start the backend API on port `8000` (if Postgres + pgvector is running) and start the web debugger from `web/`:
   ```bash
   cd web && npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).
2. Point out the **source badge** in the top toolbar:
   - **Live API** (green): loaded from `GET /api/branches/main/timeline` (proxied to `http://localhost:8000`) and paired with the green **Live** SSE dot when `/api/branches/main/events` is connected.
   - **Cached** (blue): loaded from the browser's IndexedDB cache when the API is unreachable.
   - **Mock data** (slate): bundled fallback (`src/mocks/timeline.json`) on cold offline start so the DAG renders immediately without flashing blank.

## 1. Timeline Scrubbing & Latency Timing (0:30 – 1:00)

3. Drag the **Timeline scrubber** slider across ticks `0` through `11`.
4. Show the blue node highlight moving along the main branch while the right-hand **Tick Details** panel (`lamport_tick`, `agent_id`, `state_hash`, `token_cost`, `gate_passed`, `llm_output`) updates synchronously.
5. Highlight the **`Scrub: X.X ms`** badge in the toolbar (measured via `performance.now()`, targeting `< 16 ms`).

## 2. Guardrail Failure Banner at T8 (1:00 – 1:40)

6. Scrub to (or click) **`T8`** (rendered in red because `gate_passed === false`).
7. Point out the red alert banner above the DAG:
   `Execution paused at T8: guardrail failed` followed by the node's `llm_output`.
8. Click **Resume** to dismiss the banner for `T8` only; note that the `T8` node stays red and other ticks remain unaffected.

## 3. Forking from a Step (1:40 – 2:20)

9. Select a step (e.g. `T5` or `T6`), edit the JSON in the **Fork Panel** Monaco editor, enter a branch name, and click **Fork from this step**.
10. Show the response summary (`steps cached, cost $...`) and the **Source** line (`Live API` when backed by `POST /api/branches/fork`, or `Mock fallback` with reason when offline).

## 4. Click-to-Compare Diff Inspector & Drift Gauge (2:20 – 3:05)

11. Click one DAG node to set **LEFT** (shows the `LEFT` badge on the node and in the toolbar), then click a second DAG node to set **RIGHT** (clicking a third node starts over; the Left/Right dropdowns remain available as a fallback).
12. Walk through the **Diff Inspector**:
    - Side-by-side Monaco `DiffEditor` output.
    - Ordered RFC 6902 patch list (`add`, `remove`, `replace`).
    - **`Diff: X.X ms`** timing badge (targeting `< 50 ms`) and **`Live API`** / **`Mock data`** source badge.
    - **Semantic Drift** gauge (`0.00`–`1.00`, or `Distance unavailable` when the backend has no embeddings stored).

## 5. Offline Export & Import (3:05 – 3:45)

13. Click **Export** in the toolbar to download `<branch_name>.chronosync.json`.
14. Stop the backend API (or switch to offline), click **Import**, and select the exported `.chronosync.json` file (optionally demonstrate an invalid file first to show the inline validation error).
15. Show that the imported timeline loads immediately, updates the badge to **Cached** (stored in IndexedDB), and persists across a full page reload.

## Known Limitations

- **Live API & SSE stream require a running backend and PostgreSQL database**: `GET /api/branches/:id/timeline`, `GET /api/branches/:id/events`, `POST /api/branches/fork`, and `POST /api/diffs/compare` all return live database results only when Express (`localhost:8000`) and PostgreSQL with `pgvector` are reachable; otherwise the UI falls back to IndexedDB or deterministic mock data.
- **Cosine distance requires stored pgvector embeddings**: If `state_snapshots.embedding_vector` is `NULL` for either compared snapshot (or `pgvector` is unavailable), `POST /api/diffs/compare` returns `vector_cosine_distance: null` and the Diff Inspector displays `Distance unavailable` instead of a numeric gauge value.
- **StateDiff / DiffPatch persistence depends on distance and DB availability**: Rows are only written to `state_diffs` and `diff_patches` when `vector_cosine_distance` is non-null (`state_diffs.vector_cosine_distance` is non-nullable) and the database transaction succeeds.
- **Fork execution replay**: `POST /api/branches/fork` performs copy-on-write step mapping in PostgreSQL; re-running an agent from the forked step requires the Python interceptor runtime alongside the database.
