/**
 * Hidden marker that identifies our comment on a PR. There is exactly one
 * preview comment per pull request and it is edited in place; the marker is
 * how it is found again, so it must never change.
 */
export const PREVIEW_COMMENT_MARKER = "<!-- preview-platform -->";

export type PreviewCommentState =
  | "queued"
  | "building"
  | "ready"
  | "failed"
  | "destroyed";

export interface PreviewCommentInput {
  state: PreviewCommentState;
  commitSha: string;
  previewUrl?: string | null;
  expiresAt?: Date | null;
  /** Deployment detail page, where the build logs live. */
  dashboardUrl?: string | null;
  /** Short failure reason, shown only for `failed`. */
  detail?: string | null;
}

const HEADLINES: Record<PreviewCommentState, string> = {
  queued: "⏳ **Preview queued**",
  building: "🔨 **Building preview**",
  ready: "✅ **Preview ready**",
  failed: "❌ **Preview failed**",
  destroyed: "🧹 **Preview destroyed**",
};

function formatExpiry(expiresAt: Date): string {
  return `${expiresAt.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

export function renderPreviewComment(input: PreviewCommentInput): string {
  const rows: string[] = [`| **Commit** | \`${input.commitSha.slice(0, 7)}\` |`];

  if (input.state === "ready" && input.previewUrl) {
    rows.unshift(`| **Preview** | ${input.previewUrl} |`);
    if (input.expiresAt) {
      rows.push(`| **Expires** | ${formatExpiry(input.expiresAt)} |`);
    }
  }

  if (input.state === "failed" && input.detail) {
    // One line, truncated, pipes escaped: an error message is arbitrary text
    // and must not be able to break the table out of shape.
    const detail = input.detail.split("\n")[0].slice(0, 200).replace(/\|/g, "\\|");
    rows.push(`| **Error** | ${detail} |`);
  }

  const lines = [
    PREVIEW_COMMENT_MARKER,
    "### Preview environment",
    "",
    HEADLINES[input.state],
    "",
    "| | |",
    "|---|---|",
    ...rows,
    "",
  ];

  if (input.dashboardUrl) {
    const label = input.state === "failed" ? "View build logs" : "View deployment";
    lines.push(`[${label}](${input.dashboardUrl})`);
    lines.push("");
  }

  lines.push("<sub>Updated by preview-platform</sub>");

  return lines.join("\n");
}
