import { Controller, Post, Body, Headers, HttpCode, UseGuards } from "@nestjs/common";
import { GithubService } from "./github.service.js";
import { GithubWebhookGuard } from "./github-webhook.guard.js";

@Controller("api/github")
@UseGuards(GithubWebhookGuard)
export class GithubController {
  constructor(private readonly githubService: GithubService) {}

  @Post("webhook")
  @HttpCode(200)
  async handleWebhook(
    @Body() body: any,
    @Headers("x-github-event") event: string,
  ) {
    switch (event) {
      case "pull_request":
        return this.githubService.handlePullRequestEvent(body);
      case "ping":
        return { message: "pong" };
      default:
        return { message: `Unhandled event: ${event}` };
    }
  }
}
