"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="p-12">
      <h1>We couldn’t open this view</h1>
      <p>Check your connection and active workspace before retrying.</p>
      <button onClick={reset}>Try again</button>
    </main>
  );
}
