import Link from "next/link";
export default function MissingContent() {
  return (
    <main className="panel fields mx-auto max-w-lg mt-16">
      <div className="eyebrow">Infinite Creator Studio</div>
      <h1>This item isn’t available</h1>
      <p>
        Check the active workspace and Instagram account. The item may also have
        been archived or removed.
      </p>
      <div className="actions-inline">
        <Link className="button" href="/content">
          Browse my content
        </Link>
        <Link className="button secondary" href="/overview">
          Return to workspace
        </Link>
      </div>
    </main>
  );
}
