import React from "react";
import { useQuery } from "@tanstack/react-query";
import { useParams, Link } from "react-router-dom";
import { api } from "../lib/api-client.js";

export function RepositoryDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { data: repo, isLoading } = useQuery({
    queryKey: ["repository", id],
    queryFn: () => api.repositories.get(id!),
    enabled: !!id,
  });
  const { data: prs } = useQuery({
    queryKey: ["repository-pull-requests", id],
    queryFn: () => api.repositories.getPullRequests(id!),
    enabled: !!id,
  });

  if (isLoading) return <div className="p-4">Loading...</div>;
  if (!repo) return <div className="p-4">Repository not found.</div>;

  return (
    <div>
      <Link to="/" className="text-blue-600 hover:underline text-sm">
        &larr; Back to repositories
      </Link>
      <h2 className="text-2xl font-bold mt-2 mb-4">
        {repo.owner}/{repo.name}
      </h2>

      <h3 className="text-lg font-semibold mb-3">Pull Requests</h3>
      <div className="space-y-3">
        {prs?.map((pr: any) => {
          const latestDeployment = pr.deployments?.[0];
          return (
            <div key={pr.id} className="p-4 bg-white rounded-lg shadow">
              <div className="flex items-center justify-between">
                <span className="font-medium">PR #{pr.githubPullRequestNumber}</span>
                <span className={`text-sm px-2 py-1 rounded ${pr.state === "open" ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-600"}`}>
                  {pr.state}
                </span>
              </div>
              <p className="text-sm text-gray-500 mt-1">{pr.headBranch} &rarr; {pr.baseBranch}</p>
              {latestDeployment && (
                <div className="mt-2 flex items-center gap-2">
                  <StatusBadge status={latestDeployment.status} />
                  {latestDeployment.previewUrl && (
                    <a
                      href={latestDeployment.previewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 hover:underline text-sm"
                    >
                      Preview
                    </a>
                  )}
                  <Link
                    to={`/deployments/${latestDeployment.id}`}
                    className="text-gray-500 hover:underline text-sm"
                  >
                    Details
                  </Link>
                </div>
              )}
            </div>
          );
        })}
        {prs?.length === 0 && (
          <p className="text-gray-500">No pull requests yet.</p>
        )}
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, string> = {
    queued: "bg-yellow-100 text-yellow-700",
    cloning: "bg-blue-100 text-blue-700",
    building: "bg-blue-100 text-blue-700",
    starting: "bg-blue-100 text-blue-700",
    health_checking: "bg-blue-100 text-blue-700",
    ready: "bg-green-100 text-green-700",
    failed: "bg-red-100 text-red-700",
    cancelled: "bg-gray-100 text-gray-600",
    destroying: "bg-orange-100 text-orange-700",
    destroyed: "bg-gray-100 text-gray-600",
  };
  return (
    <span className={`text-xs px-2 py-1 rounded ${colors[status] ?? "bg-gray-100"}`}>
      {status.replace("_", " ")}
    </span>
  );
}
