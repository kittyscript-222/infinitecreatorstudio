import { requireWorkspace } from "./auth";
import { studio } from "./db/studio";
export async function context(expected?: string) {
  const { workspace, user } = await requireWorkspace();
  if (expected && workspace.id !== expected)
    throw Error("Workspace changed. Reload to continue.");
  return {
    ...studio(user.id, workspace.id),
    id: workspace.id,
    userId: user.id,
    role: workspace.role,
  };
}
