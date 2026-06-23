const API_BASE = "/api";

async function fetchJson<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    throw new Error(`API error: ${res.status} ${res.statusText}`);
  }
  return res.json();
}

export const api = {
  repositories: {
    list: () => fetchJson<any[]>("/repositories"),
    get: (id: string) => fetchJson<any>(`/repositories/${id}`),
    getPullRequests: (id: string) => fetchJson<any[]>(`/repositories/${id}/pull-requests`),
  },
  deployments: {
    list: () => fetchJson<any[]>("/deployments"),
    get: (id: string) => fetchJson<any>(`/deployments/${id}`),
    getBuilds: (id: string) => fetchJson<any[]>(`/deployments/${id}/builds`),
    redeploy: (id: string) =>
      fetchJson<any>(`/deployments/${id}/actions/redeploy`, { method: "POST" }),
    destroy: (id: string) =>
      fetchJson<any>(`/deployments/${id}/actions/destroy`, { method: "POST" }),
  },
};
