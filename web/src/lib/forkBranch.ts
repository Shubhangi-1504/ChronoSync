export interface ForkBranchRequest {
  parent_branch_id: string;
  new_branch_name: string;
  fork_lamport_tick: number;
  edited_prompt: string;
}

export type ForkRequestBody = ForkBranchRequest;

export interface ForkBranchResponse {
  new_branch_id: string;
  cached_steps_copied: number;
  replay_token_cost: number;
}

export type ForkResponseBody = ForkBranchResponse;

// TODO: Replace with real POST /api/branches/fork call
export async function forkBranch(
  body: ForkBranchRequest
): Promise<ForkBranchResponse> {
  // TODO: Call real POST /api/branches/fork API endpoint
  // const res = await fetch("/api/branches/fork", {
  //   method: "POST",
  //   headers: { "Content-Type": "application/json" },
  //   body: JSON.stringify(body),
  // });
  // if (!res.ok) {
  //   throw new Error(`Failed to fork branch: ${res.statusText}`);
  // }
  // return res.json();

  // Short delay to simulate API response
  await new Promise((resolve) => setTimeout(resolve, 300));

  return {
    new_branch_id: body.new_branch_name || `branch-${Date.now()}`,
    cached_steps_copied: body.fork_lamport_tick,
    replay_token_cost: 0.0,
  };
}
