import { Injectable } from "@nestjs/common";

export type DeploymentStatus =
  | "queued"
  | "cloning"
  | "building"
  | "starting"
  | "health_checking"
  | "ready"
  | "failed"
  | "cancelled"
  | "destroying"
  | "destroyed";

const validTransitions: Record<DeploymentStatus, DeploymentStatus[]> = {
  queued: ["cloning", "failed", "cancelled"],
  cloning: ["building", "failed", "cancelled"],
  building: ["starting", "failed", "cancelled"],
  starting: ["health_checking", "failed", "cancelled"],
  health_checking: ["ready", "failed", "cancelled"],
  ready: ["destroying", "failed"],
  failed: ["queued"], // allow retry
  cancelled: [],
  destroying: ["destroyed", "failed"],
  destroyed: [],
};

@Injectable()
export class DeploymentStateMachine {
  canTransition(from: DeploymentStatus, to: DeploymentStatus): boolean {
    const allowed = validTransitions[from];
    if (!allowed) return false;
    return allowed.includes(to);
  }

  assertCanTransition(from: DeploymentStatus, to: DeploymentStatus): void {
    if (!this.canTransition(from, to)) {
      throw new Error(
        `Invalid deployment state transition: ${from} -> ${to}`,
      );
    }
  }
}
