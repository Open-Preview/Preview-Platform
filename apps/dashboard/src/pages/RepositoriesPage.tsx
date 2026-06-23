import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "../lib/api-client.js";

export function RepositoriesPage() {
  const { data: repos, isLoading } = useQuery({
    queryKey: ["repositories"],
    queryFn: api.repositories.list,
  });

  if (isLoading) return <div className="p-4">Loading...</div>;

  return (
    <div>
      <h2 className="text-2xl font-bold mb-4">Repositories</h2>
      <div className="grid gap-4">
        {repos?.map((repo: any) => (
          <Link
            key={repo.id}
            to={`/repositories/${repo.id}`}
            className="block p-4 bg-white rounded-lg shadow hover:shadow-md transition-shadow"
          >
            <h3 className="font-semibold text-lg">
              {repo.owner}/{repo.name}
            </h3>
            <p className="text-sm text-gray-500 mt-1">
              Default branch: {repo.defaultBranch}
            </p>
          </Link>
        ))}
        {repos?.length === 0 && (
          <p className="text-gray-500">No repositories configured yet.</p>
        )}
      </div>
    </div>
  );
}
