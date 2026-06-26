import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { api, type Project, type Session } from "../lib/api.js";

export function ProjectsPage() {
  const [, navigate] = useLocation();
  const [showArchived, setShowArchived] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [newSessionName, setNewSessionName] = useState<Record<string, string>>({});
  const qc = useQueryClient();

  const { data: projects = [] } = useQuery<Project[]>({
    queryKey: ["projects", showArchived],
    queryFn: () => api.get(`/projects?archived=${showArchived}`),
  });

  const createProject = useMutation({
    mutationFn: (name: string) => api.post<Project>("/projects", { name }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["projects"] }); setNewProjectName(""); },
  });

  const archiveProject = useMutation({
    mutationFn: (id: string) => api.patch(`/projects/${id}/archive`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["projects"] }),
  });

  const deleteProject = useMutation({
    mutationFn: (id: string) => api.del(`/projects/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["projects"] }),
  });

  const createSession = useMutation({
    mutationFn: ({ projectId, name }: { projectId: string; name: string }) =>
      api.post<Session>(`/projects/${projectId}/sessions`, { name }),
    onSuccess: (session) => navigate(`/projects/${session.projectId}/sessions/${session.id}`),
  });

  return (
    <div className="max-w-4xl mx-auto p-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-white mb-2">Intel-driven AI Threat Modelling</h1>
        <p className="text-gray-400">Automated threat modelling powered by MITRE ATT&CK × RAPIDS taxonomy</p>
      </div>

      {/* New project */}
      <div className="bg-gray-900 rounded-lg p-4 mb-6 flex gap-3">
        <input
          className="flex-1 bg-gray-800 text-white rounded px-3 py-2 text-sm border border-gray-700 focus:outline-none focus:border-blue-500"
          placeholder="New project name..."
          value={newProjectName}
          onChange={(e) => setNewProjectName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && newProjectName && createProject.mutate(newProjectName)}
        />
        <button
          className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded text-sm font-medium"
          onClick={() => newProjectName && createProject.mutate(newProjectName)}
        >
          New Project
        </button>
      </div>

      {/* Toggle archived */}
      <div className="flex gap-3 mb-4">
        <button
          className={`px-3 py-1 rounded text-sm ${!showArchived ? "bg-blue-600 text-white" : "bg-gray-800 text-gray-400"}`}
          onClick={() => setShowArchived(false)}
        >Active</button>
        <button
          className={`px-3 py-1 rounded text-sm ${showArchived ? "bg-blue-600 text-white" : "bg-gray-800 text-gray-400"}`}
          onClick={() => setShowArchived(true)}
        >Archived</button>
      </div>

      {/* Project list */}
      <div className="space-y-4">
        {projects.map((project) => (
          <ProjectCard
            key={project.id}
            project={project}
            sessionName={newSessionName[project.id] ?? ""}
            onSessionNameChange={(v) => setNewSessionName((p) => ({ ...p, [project.id]: v }))}
            onCreateSession={(name) => createSession.mutate({ projectId: project.id, name })}
            onArchive={() => archiveProject.mutate(project.id)}
            onDelete={() => deleteProject.mutate(project.id)}
          />
        ))}
        {projects.length === 0 && (
          <p className="text-gray-500 text-center py-12">No projects yet. Create one above.</p>
        )}
      </div>
    </div>
  );
}

function ProjectCard({ project, sessionName, onSessionNameChange, onCreateSession, onArchive, onDelete }: {
  project: Project;
  sessionName: string;
  onSessionNameChange: (v: string) => void;
  onCreateSession: (name: string) => void;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const { data: sessions = [] } = useQuery<Session[]>({
    queryKey: ["sessions", project.id],
    queryFn: () => api.get(`/projects/${project.id}/sessions`),
  });
  const [, navigate] = useLocation();

  return (
    <div className="bg-gray-900 rounded-lg p-5 border border-gray-800">
      <div className="flex items-start justify-between mb-3">
        <div>
          <h2 className="text-lg font-semibold text-white">{project.name}</h2>
          {project.description && <p className="text-gray-400 text-sm mt-1">{project.description}</p>}
        </div>
        <div className="flex gap-2">
          <button onClick={onArchive} className="text-gray-500 hover:text-yellow-400 text-xs px-2 py-1 rounded border border-gray-700">Archive</button>
          <button onClick={onDelete} className="text-gray-500 hover:text-red-400 text-xs px-2 py-1 rounded border border-gray-700">Delete</button>
        </div>
      </div>

      {/* Sessions */}
      <div className="space-y-2 mb-3">
        {sessions.map((s) => (
          <button
            key={s.id}
            onClick={() => navigate(`/projects/${project.id}/sessions/${s.id}`)}
            className="w-full text-left bg-gray-800 hover:bg-gray-700 rounded px-3 py-2 text-sm flex justify-between items-center"
          >
            <span className="text-gray-200">{s.name}</span>
            <StatusBadge status={s.status} />
          </button>
        ))}
      </div>

      {/* New session */}
      <div className="flex gap-2">
        <input
          className="flex-1 bg-gray-800 text-white rounded px-3 py-1.5 text-sm border border-gray-700 focus:outline-none focus:border-blue-500"
          placeholder="New session name..."
          value={sessionName}
          onChange={(e) => onSessionNameChange(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && sessionName && onCreateSession(sessionName)}
        />
        <button
          className="bg-gray-700 hover:bg-gray-600 text-white px-3 py-1.5 rounded text-sm"
          onClick={() => sessionName && onCreateSession(sessionName)}
        >+ Session</button>
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const colours: Record<string, string> = {
    pending: "bg-gray-700 text-gray-300",
    running: "bg-blue-900 text-blue-300",
    complete: "bg-green-900 text-green-300",
    error: "bg-red-900 text-red-300",
  };
  return <span className={`text-xs px-2 py-0.5 rounded-full ${colours[status] ?? colours.pending}`}>{status}</span>;
}
