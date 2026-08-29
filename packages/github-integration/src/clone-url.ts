/**
 * Rewrites an HTTPS clone URL to carry an installation access token, which is
 * how a GitHub App clones a private repository.
 *
 * Anything that is not an HTTPS URL is returned untouched — local `file://`
 * fixtures and SSH remotes have no place to put a token.
 */
export function withInstallationToken(cloneUrl: string, token: string): string {
  let url: URL;
  try {
    url = new URL(cloneUrl);
  } catch {
    return cloneUrl;
  }

  if (url.protocol !== "https:") return cloneUrl;

  url.username = "x-access-token";
  url.password = token;
  return url.toString();
}

const CREDENTIALS = /(https?:\/\/)[^/@\s]+:[^/@\s]+@/gi;

/**
 * Strips basic-auth credentials from text before it is logged.
 *
 * git echoes the remote URL in its error messages, so an unredacted failure
 * puts a live installation token in the logs.
 */
export function redactCredentials(text: string): string {
  return text.replace(CREDENTIALS, "$1***:***@");
}
