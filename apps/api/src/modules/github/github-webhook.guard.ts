import { Injectable, CanActivate, ExecutionContext } from "@nestjs/common";
import { Request } from "express";
import * as crypto from "node:crypto";
import { ConfigService } from "../../config/config.service.js";

@Injectable()
export class GithubWebhookGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const secret = this.config.githubWebhookSecret;
    if (!secret) return true; // Allow if not configured (development mode)

    const request = context.switchToHttp().getRequest<Request>();
    const signature = request.headers["x-hub-signature-256"] as string;
    if (!signature) return false;

    const payload = JSON.stringify(request.body);
    const expected = `sha256=${crypto
      .createHmac("sha256", secret)
      .update(payload)
      .digest("hex")}`;

    try {
      return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
    } catch {
      return false;
    }
  }
}
