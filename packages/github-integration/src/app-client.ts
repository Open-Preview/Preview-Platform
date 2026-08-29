import { App } from "octokit";
import type { GitHubRestClient } from "./types.js";

export interface GitHubAppCredentials {
  appId: string;
  privateKey: string;
}

/**
 * Mints and reuses installation-scoped GitHub clients.
 *
 * Octokit's App auth strategy caches an installation token and refreshes it
 * shortly before it expires, but only within one Octokit instance — so the
 * instances are cached per installation rather than the raw tokens. Nothing
 * here ever handles a token directly, which is also why none can be logged.
 */
export class GitHubAppClient {
  private readonly app: App;
  private readonly clients = new Map<number, Promise<GitHubRestClient>>();

  constructor(credentials: GitHubAppCredentials) {
    this.app = new App({
      appId: credentials.appId,
      privateKey: credentials.privateKey,
    });
  }

  getInstallationClient(installationId: number): Promise<GitHubRestClient> {
    const cached = this.clients.get(installationId);
    if (cached) return cached;

    // Cast at this one boundary: see the note on GitHubRestClient.
    const client = this.app
      .getInstallationOctokit(installationId)
      .then((octokit) => octokit as unknown as GitHubRestClient)
      .catch((error: unknown) => {
        // A failed handshake must not be cached, or every later call for this
        // installation replays the same rejection.
        this.clients.delete(installationId);
        throw error;
      });

    this.clients.set(installationId, client);
    return client;
  }

  /**
   * An installation access token, for the one case that needs the credential
   * itself rather than a client: cloning a private repository over HTTPS.
   * Treat the result as a secret — it must never reach a log line.
   */
  async getInstallationToken(installationId: number): Promise<string> {
    const auth = (await this.app.octokit.auth({
      type: "installation",
      installationId,
    })) as { token: string };

    return auth.token;
  }
}

/** Returns null when the app is not configured, so callers can degrade. */
export function createGitHubAppClient(
  credentials: Partial<GitHubAppCredentials>,
): GitHubAppClient | null {
  if (!credentials.appId || !credentials.privateKey) return null;

  return new GitHubAppClient({
    appId: credentials.appId,
    privateKey: credentials.privateKey,
  });
}
