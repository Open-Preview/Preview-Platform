import React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams, Link } from "react-router-dom";
import { api } from "../lib/api-client.js";

export function DeploymentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();

  const { data: deployment, isLoading } = useQuery({
    queryKey: ["deployment", id],
    queryFn: () => api.deployments.get(id!),
    enabled: !!id,
  });

  const { data: builds } = useQuery({
    queryKey: ["deployment-builds", id],
    queryFn: () => api.deployments.getBuilds(id!),
    enabled: !!id,
  });

  const redeployMutation = useMutation({
    mutationFn: () => api.deployments.redeploy(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["deployment", id] });
    },
  });

  const destroyMutation = useMutation({
    mutationFn: () => api.deployments.destroy(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["deployment", id] });
    },
  });

  if (isLoading) return <div className="p-4">Loading...</div>;
  if (!deployment) return <div className="p-4">Deployment not found.</div>;

  const pr = deployment.pullRequest;
  const repo = pr?.repository;

  return (
    <div>
      <Link to="/deployments" className="text-blue-600 hover:underline text-sm">
        &larr; Back to deployments
      </Link>

      <h2 className="text-2xl font-bold mt-2 mb-4">
        Deployment {deployment.id.slice(0, 8)}
      </h2>

      <div className="grid gap-4">
        {/* Status Card */}
        <div className="p-4 bg-white rounded-lg shadow">
          <h3 className="font-semibold mb-2">Status</h3>
          <StatusBadge status={deployment.status} />
          {deployment.previewUrl && (
            <div className="mt-3">
              <a
                href={deployment.previewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-600 hover:underline font-medium"
              >
                Open Preview &rarr;
              </a>
            </div>
          )}
        </div>

        {/* Details Card */}
        <div className="p-4 bg-white rounded-lg shadow">
          <h3 className="font-semibold mb-2">Details</h3>
          <dl className="space-y-2 text-sm">
            <div className="flex"><dt className="w-32 text-gray-500">Repository:</dt><dd>{repo?.owner}/{repo?.name}</dd></div>
            <div className="flex"><dt className="w-32 text-gray-500">PR #:</dt><dd>{pr?.githubPullRequestNumber}</dd></div>
            <div className="flex"><dt className="w-32 text-gray-500">Commit:</dt><dd className="font-mono">{deployment.commitSha?.slice(0, 7)}</dd></div>
            <div className="flex"><dt className="w-32 text-gray-500">Created:</dt><dd>{new Date(deployment.createdAt).toLocaleString()}</dd></div>
            {deployment.startedAt && <div className="flex"><dt className="w-32 text-gray-500">Started:</dt><dd>{new Date(deployment.startedAt).toLocaleString()}</dd></div>}
            {deployment.completedAt && <div className="flex"><dt className="w-32 text-gray-500">Completed:</dt><dd>{new Date(deployment.completedAt).toLocaleString()}</dd></div>}
            {deployment.expiresAt && <div className="flex"><dt className="w-32 text-gray-500">Expires:</dt><dd>{new Date(deployment.expiresAt).toLocaleString()}</dd></div>}
          </dl>
        </div>

        {/* Actions Card */}
        <div className="p-4 bg-white rounded-lg shadow">
          <h3 className="font-semibold mb-2">Actions</h3>
          <div className="flex gap-2">
            <button
              onClick={() => redeployMutation.mutate()}
              disabled={redeployMutation.isPending}
              className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50 text-sm"
            >
              {redeployMutation.isPending ? "Redeploying..." : "Redeploy"}
            </button>
            <button
              onClick={() => {
                if (confirm("Are you sure you want to destroy this preview?")) {
                  destroyMutation.mutate();
                }
              }}
              disabled={destroyMutation.isPending}
              className="px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700 disabled:opacity-50 text-sm"
            >
              {destroyMutation.isPending ? "Destroying..." : "Destroy"}
            </button>
          </div>
        </div>

        {/* Builds Card */}
        {builds && builds.length > 0 && (
          <div className="p-4 bg-white rounded-lg shadow">
            <h3 className="font-semibold mb-2">Builds</h3>
            <div className="space-y-2">
              {builds.map((build: any) => (
                <div key={build.id} className="text-sm flex items-center gap-2">
                  <StatusBadge status={build.status} />
                  <span className="text-gray-500">
                    {build.startedAt ? new Date(build.startedAt).toLocaleString() : "Pending"}
                  </span>
                </div>
              ))}
            </div>
          </div>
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
