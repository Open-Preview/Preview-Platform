export class HealthcheckService {
  async waitForHealth(
    url: string,
    timeoutMs: number,
    intervalMs = 2_000,
  ): Promise<boolean> {
    const startTime = Date.now();
    const deadline = startTime + timeoutMs;

    while (Date.now() < deadline) {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
        if (response.ok) {
          return true;
        }
      } catch {
        // Not ready yet, keep waiting
      }

      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }

    return false;
  }
}
