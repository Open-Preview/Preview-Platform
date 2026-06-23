import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "../lib/api-client.js";

export function DeploymentsPage() {
  const { data: deployments, isLoading } = useQuery({
    queryKey: ["deployments"],
    queryFn: api.deployments.list,
  });

  if (isLoading) return <div className="p-4">Loading...</div>;

  return (
    <div>
      <h2 className="text-2xl font-bold mb-4">Deployments</h2>
      <div className="space-y-3">
        {deployments?.map((dep: any) => (
          <Link
            key={dep.id}
            to={`/deployments/${dep.id}`}
            className="block p-4 bg-white rounded-lg shadow hover:shadow-md transition-shadow"
          >
            <div className="flex items-center justify-between">
              <div>
                <span className="font-medium">
                  {dep.pullRequest?.repository?.owner}/{dep.pullRequest?.repository?.name}
                  {" "}/ PR #{dep.pullRequest?.githubPullRequestNumber}
                </span>
                <p className="text-sm text-gray-500 mt-1">
                  {dep.commitSha?.slice(0, 7)} &middot;{" "}
                  {new Date(dep.createdAt).toLocaleString()}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={dep.status} />
                {dep.previewUrl && (
                  <span className="text-xs text-green-600">Live</span>
                )}
              </div>
            </div>
          </Link>
        ))}
        {deployments?.length === 0 && (
          <p className="text-gray-500">No deployments yet.</p>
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
