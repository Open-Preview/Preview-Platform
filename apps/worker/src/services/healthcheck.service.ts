import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";

export interface HealthcheckOptions {
  intervalMs?: number;
  /**
   * Sent as the Host header so the probe is routed by Traefik exactly like a
   * real visitor's request would be, without depending on wildcard DNS for
   * *.preview.localhost resolving from wherever the worker happens to run.
   */
  hostHeader?: string;
  requestTimeoutMs?: number;
}

export class HealthcheckService {
  async waitForHealth(
    url: string,
    timeoutMs: number,
    options: HealthcheckOptions = {},
  ): Promise<boolean> {
    const { intervalMs = 2_000, hostHeader, requestTimeoutMs = 5_000 } = options;
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
      if (await this.probe(url, hostHeader, requestTimeoutMs)) {
        return true;
      }
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }

    return false;
  }

  /**
   * Uses node:http rather than fetch so the Host header can be overridden —
   * undici treats it as a forbidden header.
   */
  probe(url: string, hostHeader?: string, timeoutMs = 5_000): Promise<boolean> {
    return new Promise((resolve) => {
      let target: URL;
      try {
        target = new URL(url);
      } catch {
        resolve(false);
        return;
      }

      const send = target.protocol === "https:" ? httpsRequest : httpRequest;
      const req = send(
        target,
        {
          method: "GET",
          headers: hostHeader ? { host: hostHeader } : undefined,
          timeout: timeoutMs,
        },
        (res) => {
          const status = res.statusCode ?? 0;
          res.resume();
          resolve(status >= 200 && status < 400);
        },
      );

      req.on("timeout", () => req.destroy());
      req.on("error", () => resolve(false));
      req.end();
    });
  }
}
