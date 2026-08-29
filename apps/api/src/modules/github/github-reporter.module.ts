import { Logger, Module } from "@nestjs/common";
import { createGitHubAppClient, PreviewReporter } from "@preview-platform/github-integration";
import { AppConfigModule } from "../../config/config.module.js";
import { ConfigService } from "../../config/config.service.js";

/**
 * Provides the one object anything in the API uses to talk to GitHub about a
 * deployment. Its own module because the deployment actions need it too, not
 * only the webhook handler.
 *
 * Without a configured app the reporter is a no-op, so the platform still runs
 * end to end against the smoke script with no GitHub credentials at all.
 */
@Module({
  imports: [AppConfigModule],
  providers: [
    {
      provide: PreviewReporter,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const logger = new Logger("PreviewReporter");

        if (!config.githubAppConfigured) {
          logger.warn(
            "GITHUB_APP_ID / GITHUB_PRIVATE_KEY are not set: pull request comments " +
              "and commit statuses are disabled",
          );
        }

        return new PreviewReporter(
          createGitHubAppClient({
            appId: config.githubAppId,
            privateKey: config.githubPrivateKey,
          }),
          logger,
        );
      },
    },
  ],
  exports: [PreviewReporter],
})
export class GithubReporterModule {}
