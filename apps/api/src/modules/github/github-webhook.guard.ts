import {
  Injectable,
  CanActivate,
  ExecutionContext,
  Logger,
  RawBodyRequest,
} from "@nestjs/common";
import { Request } from "express";
import { ConfigService } from "../../config/config.service.js";
import { verifySignature } from "./webhook-signature.js";

@Injectable()
export class GithubWebhookGuard implements CanActivate {
  private readonly logger = new Logger(GithubWebhookGuard.name);

  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const secret = this.config.githubWebhookSecret;
    const request = context.switchToHttp().getRequest<RawBodyRequest<Request>>();

    if (!secret) {
      // Development bypass. main.ts warns loudly at boot, and ConfigService
      // refuses to start without the secret when NODE_ENV=production.
      this.logger.warn("Accepting unsigned webhook: GITHUB_WEBHOOK_SECRET is not set");
      return true;
    }

    const rawBody = request.rawBody;
    if (!rawBody) {
      // Only happens if the app was created without `rawBody: true`; the
      // signature cannot be checked, so nothing is trusted.
      this.logger.error("Rejecting webhook: raw body unavailable");
      return false;
    }

    const signature = request.headers["x-hub-signature-256"];
    const valid = verifySignature(
      secret,
      rawBody,
      typeof signature === "string" ? signature : undefined,
    );

    if (!valid) {
      this.logger.warn("Rejecting webhook: invalid X-Hub-Signature-256");
    }

    return valid;
  }
}
