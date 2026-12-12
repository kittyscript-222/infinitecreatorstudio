import Link from "next/link";
export const pageSize = 25;
export function pageNumber(raw?: string) {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 10000 ? n : 1;
}
export default function Pager({
  path,
  page,
  more,
  params = {},
}: {
  path: string;
  page: number;
  more: boolean;
  params?: Record<string, string>;
}) {
  if (page === 1 && !more) return null;
  const url = (n: number) =>
    path + "?" + new URLSearchParams({ ...params, page: String(n) });
  return (
    <nav className="row" aria-label="Pages">
      {page > 1 && (
        <Link className="blue" href={url(page - 1)}>
          ← Previous
        </Link>
      )}
      <span className="hint">Page {page}</span>
      {more && page < 10000 && (
        <Link className="blue" href={url(page + 1)}>
          Next →
        </Link>
      )}
    </nav>
  );
}
