import { track } from "@/lib/trace";
import { respond } from "@/lib/commerce/mail";
import { notFound, redirect } from "next/navigation";
export const metadata = { robots: { index: false, follow: false } };
export default async function Confirm({
  params,
  searchParams,
}: {
  params: Promise<{ action: string }>;
  searchParams: Promise<{
    id?: string;
    target?: string;
    code?: string;
    result?: string;
  }>;
}) {
  const { action } = await params,
    { id = "", target = "", code = "", result } = await searchParams;
  if (!["download", "confirm", "unsubscribe"].includes(action)) notFound();
  const title =
    action === "download"
      ? "Download your PDF"
      : action === "confirm"
        ? "Confirm subscription"
        : "Unsubscribe";
  async function submit() {
    "use server";
    return track("action.join.action.submit", async () => {
      const ok = await respond(action, id, target, code);
      redirect("/join/" + action + "?result=" + (ok ? "done" : "expired"));
    });
  }
  return (
    <main className="shop-public">
      <h1>{title}</h1>
      {action === "download" ? (
        <>
          <p>This link works once. Save the file when prompted.</p>
          <a
            className="button"
            download
            href={"/api/store/download?token=" + encodeURIComponent(code)}
          >
            Download now
          </a>
        </>
      ) : result ? (
        <p>
          {result === "done"
            ? action === "confirm"
              ? "Subscription confirmed."
              : "You’re unsubscribed."
            : "This link is invalid, expired or already used."}
        </p>
      ) : (
        <form action={submit}>
          <button>{title}</button>
        </form>
      )}
    </main>
  );
}
