export class PreviewRuntimeService {
  constructor(private readonly baseDomain: string) {}

  generatePreviewUrl(repoName: string, prNumber: number): string {
    return `http://pr-${prNumber}.${repoName}.${this.baseDomain}`;
  }

  getTraefikLabels(
    previewId: string,
    repoName: string,
    prNumber: number,
    port: number,
  ): Record<string, string> {
    const host = this.generatePreviewUrl(repoName, prNumber).replace("http://", "");
    return {
      "traefik.enable": "true",
      "traefik.http.routers.preview-${previewId}.rule": `Host(\`${host}\`)`,
      "traefik.http.routers.preview-${previewId}.entrypoints": "web",
      "traefik.http.services.preview-${previewId}.loadbalancer.server.port": `${port}`,
      "preview-platform-managed": "true",
      "preview-platform.preview-id": previewId,
    };
  }
}
