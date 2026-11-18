import { Link, Route, Routes } from "react-router-dom";
import { copy } from "./lib/copy";

/** Shell only for task 1; pages land in later queue tasks. */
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
          <Route path="/" element={<p className="text-[var(--muted)]">Projects list comes next.</p>} />
          <Route path="*" element={<p className="text-[var(--muted)]">Page not ported yet.</p>} />
        </Routes>
      </main>
    </div>
  );
}
