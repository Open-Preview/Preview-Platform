export class PreviewRuntimeService {
  constructor(private readonly baseDomain: string) {}

  /**
   * Hostname labels may only contain [a-z0-9-], so repository names have to be
   * normalised before they can be used in a Host() rule.
   */
  private slug(value: string): string {
    const slug = value
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40);
    return slug.length > 0 ? slug : "app";
  }

  previewHost(repoName: string, prNumber: number): string {
    return `pr-${prNumber}.${this.slug(repoName)}.${this.baseDomain}`;
  }

  generatePreviewUrl(repoName: string, prNumber: number): string {
    return `http://${this.previewHost(repoName, prNumber)}`;
  }

  /**
   * Container names are unique per commit so a superseded preview never blocks
   * the next one from starting.
   */
  containerName(repoName: string, prNumber: number, commitSha: string): string {
    return `preview-${this.slug(repoName)}-pr-${prNumber}-${commitSha.slice(0, 7)}`;
  }

  getTraefikLabels(
    previewId: string,
    repoName: string,
    prNumber: number,
    port: number,
    network?: string,
  ): Record<string, string> {
    const router = `preview-${this.slug(previewId)}`;
    const host = this.previewHost(repoName, prNumber);

    const labels: Record<string, string> = {
      "traefik.enable": "true",
      [`traefik.http.routers.${router}.rule`]: `Host(\`${host}\`)`,
      [`traefik.http.routers.${router}.entrypoints`]: "web",
      [`traefik.http.services.${router}.loadbalancer.server.port`]: `${port}`,
      "preview-platform-managed": "true",
      "preview-platform.preview-id": previewId,
    };

    // Without this Traefik picks an arbitrary network when a container is
    // attached to more than one, and routes to an unreachable address.
    if (network) {
      labels["traefik.docker.network"] = network;
    }

    return labels;
  }
}
