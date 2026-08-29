import { describe, expect, it } from "vitest";
import { redactCredentials, withInstallationToken } from "./clone-url.js";
import { renderPreviewComment } from "./comment-body.js";

const TOKEN = "ghs_16CharactersOfSecret";

describe("withInstallationToken", () => {
  it("embeds the token as the x-access-token user", () => {
    const url = withInstallationToken("https://github.com/acme/web.git", TOKEN);

    expect(url).toBe(`https://x-access-token:${TOKEN}@github.com/acme/web.git`);
  });

  it("leaves non-HTTPS remotes untouched", () => {
    expect(withInstallationToken("file:///tmp/fixture", TOKEN)).toBe("file:///tmp/fixture");
    expect(withInstallationToken("git@github.com:acme/web.git", TOKEN)).toBe(
      "git@github.com:acme/web.git",
    );
  });
});

describe("redactCredentials", () => {
  it("removes a token from a git error message", () => {
    const authed = withInstallationToken("https://github.com/acme/web.git", TOKEN);
    const message = `fatal: could not read from remote repository '${authed}'`;

    const redacted = redactCredentials(message);

    expect(redacted).not.toContain(TOKEN);
    expect(redacted).toContain("https://***:***@github.com/acme/web.git");
  });

  it("keeps URLs that carry no credentials", () => {
    const message = "cloning https://github.com/acme/web.git";

    expect(redactCredentials(message)).toBe(message);
  });
});

describe("renderPreviewComment", () => {
  it("shows the preview URL and expiry once ready", () => {
    const body = renderPreviewComment({
      state: "ready",
      commitSha: "0123456789abcdef",
      previewUrl: "http://pr-7.web.preview.localhost",
      expiresAt: new Date("2026-09-01T12:00:00Z"),
    });

    expect(body).toContain("http://pr-7.web.preview.localhost");
    expect(body).toContain("2026-09-01 12:00 UTC");
    expect(body).toContain("`0123456`");
  });

  it("cannot be knocked out of shape by an error message", () => {
    const body = renderPreviewComment({
      state: "failed",
      commitSha: "0123456789abcdef",
      detail: "build failed | table | breaker\nsecond line",
    });

    expect(body).toContain("build failed \\| table \\| breaker");
    expect(body).not.toContain("second line");
  });
});
