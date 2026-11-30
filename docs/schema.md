# ChronoSync Schema (PostgreSQL 16 + pgvector)

| Table              | PK                               | Purpose                                                             |
| ------------------ | -------------------------------- | ------------------------------------------------------------------- |
| agents             | agent_id                         | Model + temperature config                                          |
| state_snapshots    | state_hash (SHA-256)             | Deduplicated state blob + 1536-d embedding                          |
| execution_nodes    | node_id                          | One LLM step; points at a snapshot                                  |
| branches           | branch_id                        | Branch tree (parent, fork tick, locked seed, edits)                 |
| branch_step_map    | (branch_id, lamport_tick)        | Pointer from branch+tick to node; is_cached_cow marks forked prefix |
| intercepted_io     | (node_id, io_seq_no)             | Recorded HTTP/fs reads for replay                                   |
| ast_vfs_guardrails | guardrail_id (unique node_id)    | Gate metrics per node                                               |
| state_diffs        | diff_id (unique left+right hash) | Cached cosine distance                                              |
| diff_patches       | (diff_id, patch_idx)             | RFC 6902 patches for a diff                                         |

## Key invariants

- state_hash = SHA-256 of canonical JSON (sorted keys, no whitespace).
- Fork copies pointers for ticks < K only; no snapshot/node rows created.
- Commit and fork run in one transaction; failures leave no rows.

## Endpoints
