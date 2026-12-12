import Shell from "../shell";
import Link from "next/link";
import { CalendarDays, ArrowRight } from "lucide-react";
export default function Overview() {
  return (
    <Shell>
      <div className="eyebrow blue">
        {new Intl.DateTimeFormat("en-US", {
          dateStyle: "full",
          timeZone: "UTC",
        }).format(new Date())}
      </div>
      <h1>Welcome to your studio</h1>
      <div className="row">
        <p>
          Every post has one job: grow the audience, build the brand, or make
          sales.
        </p>
        <Link className="button" href="/team">
          Manage team <ArrowRight size={17} />
        </Link>
      </div>
      <hr />
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[
          "Scheduled this week",
          "Ideas in the bank",
          "Published this month",
          "Content mix",
        ].map((a, i) => (
          <section key={a} className="panel metric">
            <div className="eyebrow">{a}</div>
            {i < 3 ? (
              <>
                <strong>0</strong>
                <p>
                  {
                    [
                      "on the calendar",
                      "ready to re-create",
                      "live and counted",
                    ][i]
                  }
                </p>
              </>
            ) : (
              ["Grow", "Brand", "Sell"].map((b) => (
                <div key={b} className="mix">
                  {b}
                  <span />0
                </div>
              ))
            )}
          </section>
        ))}
      </div>
      <div className="rule">
        <span className="eyebrow">Publish</span>Next up{" "}
        <span className="eyebrow ml-auto">0 queued</span>
      </div>
      <section className="empty">
        <CalendarDays />
        <h2>Nothing scheduled yet</h2>
        <p>Once publishing opens, your upcoming posts will appear here.</p>
      </section>
    </Shell>
  );
}
