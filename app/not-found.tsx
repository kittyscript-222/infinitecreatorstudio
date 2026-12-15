import Link from "next/link";
export default function MissingPage() {
  return (
    <main className="panel fields mx-auto max-w-lg mt-16">
      <div className="eyebrow">404 · Page unavailable</div>
      <h1>We couldn’t find that page</h1>
      <p>
        Check the link and make sure you’re using the right account. The page
        may have moved or access may have changed.
      </p>
      <Link href="/" className="button">
        Return home
      </Link>
    </main>
  );
}
