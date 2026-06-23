import { Injectable } from "@nestjs/common";
import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string(),
  PREVIEW_BASE_DOMAIN: z.string().default("preview.localhost"),
  PORT: z.coerce.number().default(3001),
  GITHUB_APP_ID: z.string().optional(),
  GITHUB_PRIVATE_KEY: z.string().optional(),
  GITHUB_WEBHOOK_SECRET: z.string().optional(),
});

@Injectable()
export class ConfigService {
  public readonly env: z.infer<typeof envSchema>;

  constructor() {
    this.env = envSchema.parse(process.env);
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

  get githubAppId(): string | undefined {
    return this.env.GITHUB_APP_ID;
  }

  get githubPrivateKey(): string | undefined {
    return this.env.GITHUB_PRIVATE_KEY;
  }

  get githubWebhookSecret(): string | undefined {
    return this.env.GITHUB_WEBHOOK_SECRET;
  }
}
