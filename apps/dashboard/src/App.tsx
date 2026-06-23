import React from "react";
import { Routes, Route, Link } from "react-router-dom";
import { RepositoriesPage } from "./pages/RepositoriesPage.js";
import { RepositoryDetailPage } from "./pages/RepositoryDetailPage.js";
import { DeploymentsPage } from "./pages/DeploymentsPage.js";
import { DeploymentDetailPage } from "./pages/DeploymentDetailPage.js";

function App() {
  return (
    <div className="flex h-screen">
      <aside className="w-64 bg-gray-900 text-white p-4">
        <h1 className="text-lg font-bold mb-6">Preview Platform</h1>
        <nav className="space-y-2">
          <Link to="/" className="block px-3 py-2 rounded hover:bg-gray-700">
            Repositories
          </Link>
          <Link to="/deployments" className="block px-3 py-2 rounded hover:bg-gray-700">
            Deployments
          </Link>
        </nav>
      </aside>
      <main className="flex-1 overflow-auto p-6">
        <Routes>
          <Route path="/" element={<RepositoriesPage />} />
          <Route path="/repositories/:id" element={<RepositoryDetailPage />} />
          <Route path="/deployments" element={<DeploymentsPage />} />
          <Route path="/deployments/:id" element={<DeploymentDetailPage />} />
        </Routes>
      </main>
    </div>
  );
}

export default App;
