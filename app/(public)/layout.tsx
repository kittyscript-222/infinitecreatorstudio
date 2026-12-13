import Link from "next/link";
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
          <Link
            prefetch={false}
            href="/"
            aria-label="Infinite Creator Studio home"
          >
            <Brand />
          </Link>
          <nav aria-label="Main">
            <a href="/editor">Reel Studio</a>
            <Link prefetch={false} href="/#tour">
              The tour
            </Link>
            <a href="/login" className="button">
              Sign in
            </a>
          </nav>
        </div>
      </header>
      <main id="content" className="public-width">
        {children}
      </main>
      <footer>
        <div className="public-width row">
          <span>© 2026 Infinite Creator Studio</span>
          <nav aria-label="Information">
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
