import StudioHelp from "../studio-help";
import { Brand } from "../brand";
import "./public.css";

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="public-studio">
      <a className="skip" href="#content">
        Skip to content
      </a>
      <header>
        <div className="public-width row">
          {/* Native navigation runs the editors’ beforeunload protection. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" aria-label="Infinite Creator Studio home">
            <Brand />
          </a>
          <nav aria-label="Main">
            <a href="/editor">Reel Studio</a>
            <a href="/carousel">Carousel Studio</a>
            <a href="/prompter">Teleprompter</a>
          </nav>
          <a href="/login" className="button">
            Sign in
          </a>
        </div>
      </header>
      <main id="content" className="public-width">
        {children}
      </main>
      <StudioHelp />
      <footer>
        <div className="public-width row">
          <span>© 2026 Infinite Creator Studio</span>
          <nav aria-label="Information">
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- keep native unsaved edit warnings */}
            <a href="/#tour">The tour</a>
            <a href="/terms">Terms</a>
            <a href="/privacy">Privacy</a>
            <a href="/data-deletion">Delete your data</a>
            <a href="/disclaimer">Availability</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
