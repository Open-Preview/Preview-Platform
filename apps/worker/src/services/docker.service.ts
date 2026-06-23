import { execSync } from "node:child_process";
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

export class DockerService {
  buildImage(options: BuildImageOptions): void {
    const { context, dockerfile, tag } = options;
    execSync(
      `docker build -f ${dockerfile} -t ${tag} ${context}`,
      { stdio: "pipe", timeout: 300_000 },
    );
  }

  startContainer(options: StartContainerOptions): string {
    const { imageTag, containerName, env, labels, network } = options;
    const name = containerName ?? `preview-${randomUUID().slice(0, 8)}`;

    const args: string[] = ["docker run", "--rm", "-d"];

    if (network) {
      args.push(`--network ${network}`);
    }

    // Pass environment variables
    if (env) {
      for (const [key, value] of Object.entries(env)) {
        args.push(`-e ${key}=${value}`);
      }
    }

    // Set Traefik and custom labels
    if (labels) {
      for (const [key, value] of Object.entries(labels)) {
        args.push(`--label ${key}=${value}`);
      }
    }

    args.push(`--name ${name}`);
    args.push(imageTag);

    const command = args.join(" ");
    const output = execSync(command, { stdio: "pipe", timeout: 60_000 }).toString().trim();
    return output; // container ID
  }

  stopContainer(containerId: string): void {
    execSync(`docker stop ${containerId}`, { stdio: "pipe", timeout: 30_000 });
  }

  removeImage(imageTag: string): void {
    try {
      execSync(`docker rmi ${imageTag}`, { stdio: "pipe", timeout: 60_000 });
    } catch {
      // Image may already have been removed or is in use
    }
  }

  containerExists(containerId: string): boolean {
    try {
      const output = execSync(`docker ps -q --filter id=${containerId}`, {
        stdio: "pipe",
        timeout: 10_000,
      }).toString().trim();
      return output.length > 0;
    } catch {
      return false;
    }
  }

  listManagedContainers(): Array<{ id: string; name: string; labels: Record<string, string> }> {
    const output = execSync(
      `docker ps --filter label=preview-platform-managed=true --format '{{.ID}}\t{{.Names}}'`,
      { stdio: "pipe", timeout: 10_000 },
    ).toString().trim();

    if (!output) return [];

    return output.split("\n").map((line) => {
      const [id, name] = line.split("\t");
      return { id, name, labels: {} };
    });
  }

  getContainerLogs(containerId: string, tail = 100): string {
    try {
      return execSync(
        `docker logs --tail ${tail} ${containerId}`,
        { stdio: "pipe", timeout: 10_000 },
      ).toString();
    } catch {
      return "";
    }
  }
}
