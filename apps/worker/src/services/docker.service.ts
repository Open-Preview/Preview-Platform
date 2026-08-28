import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";

export interface ContainerLabels {
  [key: string]: string;
}

export interface StartContainerOptions {
  imageTag: string;
  containerName?: string;
  env?: Record<string, string>;
  labels?: ContainerLabels;
  network?: string;
}

export interface BuildImageOptions {
  context: string;
  dockerfile: string;
  tag: string;
}

/**
 * Every docker invocation goes through execFileSync with an argv array and no
 * shell. Traefik rule values contain backticks and parentheses, both of which a
 * shell would interpret, and repository/branch names reach these arguments
 * unsanitised.
 */
export class DockerService {
  private run(args: string[], timeout: number): string {
    return execFileSync("docker", args, {
      stdio: "pipe",
      timeout,
      shell: false,
      encoding: "utf-8",
    }).trim();
  }

  buildImage(options: BuildImageOptions): void {
    const { context, dockerfile, tag } = options;
    this.run(["build", "-f", dockerfile, "-t", tag, context], 600_000);
  }

  /** Exposed separately so the argv can be asserted in tests. */
  buildRunArgs(options: StartContainerOptions): string[] {
    const { imageTag, containerName, env, labels, network } = options;
    const name = containerName ?? `preview-${randomUUID().slice(0, 8)}`;

    const args = ["run", "--detach", "--name", name];

    if (network) {
      args.push("--network", network);
    }

    for (const [key, value] of Object.entries(env ?? {})) {
      args.push("--env", `${key}=${value}`);
    }

    for (const [key, value] of Object.entries(labels ?? {})) {
      args.push("--label", `${key}=${value}`);
    }

    args.push(imageTag);
    return args;
  }

  startContainer(options: StartContainerOptions): string {
    return this.run(this.buildRunArgs(options), 60_000);
  }

  stopContainer(containerId: string): void {
    this.run(["stop", containerId], 30_000);
  }

  removeContainer(containerId: string): void {
    try {
      this.run(["rm", "--force", containerId], 30_000);
    } catch {
      // Already gone.
    }
  }

  removeImage(imageTag: string): void {
    try {
      this.run(["rmi", imageTag], 60_000);
    } catch {
      // Image may already have been removed or is in use.
    }
  }

  containerExists(containerId: string): boolean {
    try {
      return this.run(["ps", "--quiet", "--filter", `id=${containerId}`], 10_000).length > 0;
    } catch {
      return false;
    }
  }

  listManagedContainers(): Array<{ id: string; name: string; labels: Record<string, string> }> {
    const output = this.run(
      [
        "ps",
        "--filter",
        "label=preview-platform-managed=true",
        "--format",
        "{{.ID}}\t{{.Names}}",
      ],
      10_000,
    );

    if (!output) return [];

    return output.split("\n").map((line) => {
      const [id, name] = line.split("\t");
      return { id, name, labels: {} };
    });
  }

  getContainerLogs(containerId: string, tail = 100): string {
    try {
      return this.run(["logs", "--tail", String(tail), containerId], 10_000);
    } catch {
      return "";
    }
  }
}
