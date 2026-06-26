import { Route, Switch } from "wouter";
import { ProjectsPage } from "./pages/Projects.js";
import { SessionPage } from "./pages/Session.js";

export function App() {
  return (
    <div className="min-h-screen bg-gray-950 text-gray-100">
      <Switch>
        <Route path="/" component={ProjectsPage} />
        <Route path="/projects/:projectId/sessions/:sessionId" component={SessionPage} />
        <Route>
          <div className="flex items-center justify-center h-screen">
            <p className="text-gray-400">404 — Page not found</p>
          </div>
        </Route>
      </Switch>
    </div>
  );
}
