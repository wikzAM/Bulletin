import { Link, Route, Routes } from "react-router-dom";
import { copy } from "./lib/copy";
import { DemoPage } from "./pages/DemoPage";
import { LessonsPage } from "./pages/LessonsPage";
import { NewProjectPage } from "./pages/NewProjectPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { ProjectPage } from "./pages/ProjectPage";
import { ProjectsPage } from "./pages/ProjectsPage";
import { QuestionsPage } from "./pages/QuestionsPage";
import { ReportPage } from "./pages/ReportPage";
import { SettingsPage } from "./pages/SettingsPage";
import { SpendPage } from "./pages/SpendPage";

export function App() {
  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--fg)]">
      <header className="flex items-baseline gap-4 border-b border-[var(--border)] bg-[var(--card)] px-8 py-4">
        <Link to="/" className="text-lg font-bold text-inherit no-underline">
          Bulletin
        </Link>
        <nav className="ml-auto flex gap-4 text-sm" aria-label={copy.nav.label}>
          <Link to="/">{copy.nav.projects}</Link>
          <Link to="/questions">{copy.nav.questions}</Link>
          <Link to="/spend">{copy.nav.spend}</Link>
          <Link to="/settings">{copy.nav.settings}</Link>
          <Link to="/new">{copy.nav.newProject}</Link>
          <Link to="/demo">{copy.nav.demo}</Link>
        </nav>
      </header>
      <main className="px-8 py-6">
        <Routes>
          <Route path="/" element={<ProjectsPage />} />
          <Route path="/missions/:id" element={<ProjectPage />} />
          <Route path="/missions/:id/lessons" element={<LessonsPage />} />
          <Route path="/missions/:id/report" element={<ReportPage />} />
          <Route path="/questions" element={<QuestionsPage />} />
          <Route path="/spend" element={<SpendPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/new" element={<NewProjectPage />} />
          <Route path="/demo" element={<DemoPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
    </div>
  );
}