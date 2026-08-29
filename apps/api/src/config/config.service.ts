import { Injectable } from "@nestjs/common";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string(),
  PREVIEW_BASE_DOMAIN: z.string().default("preview.localhost"),
  PORT: z.coerce.number().default(3001),
  /** Where the dashboard is served, for links in PR comments. */
  DASHBOARD_URL: z.string().default("http://localhost:5173"),
  GITHUB_APP_ID: z.string().optional(),
  GITHUB_PRIVATE_KEY: z.string().optional(),
  GITHUB_WEBHOOK_SECRET: z.string().optional(),
});

@Injectable()
export class ConfigService {
  public readonly env: z.infer<typeof envSchema>;

  constructor() {
    this.env = envSchema.parse(process.env);

    if (this.env.NODE_ENV === "production" && !this.env.GITHUB_WEBHOOK_SECRET) {
      // The webhook guard falls back to accepting unsigned requests without a
      // secret. That is a development convenience and must never ship.
      throw new Error(
        "GITHUB_WEBHOOK_SECRET is required when NODE_ENV=production: " +
          "without it the webhook endpoint accepts unsigned requests.",
      );
    }
  }

  get databaseUrl(): string {
    return this.env.DATABASE_URL;
  }

  get redisUrl(): string {
    return this.env.REDIS_URL;
  }

  get previewBaseDomain(): string {
    return this.env.PREVIEW_BASE_DOMAIN;
  }

  get port(): number {
    return this.env.PORT;
  }

  get dashboardUrl(): string {
    return this.env.DASHBOARD_URL.replace(/\/+$/, "");
  }

  get githubAppId(): string | undefined {
    return this.env.GITHUB_APP_ID;
  }

  /**
   * PEM keys carry newlines, which most env-var transports do not. Accept both
   * a literal PEM and one with the newlines escaped as `\n`.
   */
  get githubPrivateKey(): string | undefined {
    return this.env.GITHUB_PRIVATE_KEY?.replace(/\\n/g, "\n");
  }

  get githubWebhookSecret(): string | undefined {
    return this.env.GITHUB_WEBHOOK_SECRET;
  }

  /** True when the GitHub App is configured well enough to make API calls. */
  get githubAppConfigured(): boolean {
    return Boolean(this.githubAppId && this.githubPrivateKey);
  }
}
