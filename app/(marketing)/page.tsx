import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  ChartNoAxesCombined,
  Layers,
  Radar as Scan,
} from "lucide-react";
import { Radar } from "../brand";
import { cookies } from "next/headers";
import { codeSchema } from "@/lib/commerce/partners";
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ aff?: string }>;
}) {
  const ref = codeSchema.safeParse((await searchParams).aff),
    remembered = (await cookies()).has("partner");
  return (
    <>
      <header className="marketing">
        <nav>
          <a href="#tour">The tour</a>
          <a href="#features">Features</a>
          <a href="#method">The method</a>
        </nav>
        <Link className="button" href="/overview">
          Open studio <ArrowRight size={19} />
        </Link>
      </header>
      <main className="home">
        <Radar />
        <div className="hero">
          {(ref.success || remembered) && (
            <form
              method="post"
              action="/api/public-routes/ref"
              className="inset mb-6"
            >
              {ref.success && (
                <>
                  <p>
                    Allow a 30-day referral cookie to credit {ref.data} for your
                    visit and eligible purchases. They may earn a commission.
                  </p>
                  <button name="aff" value={ref.data}>
                    Allow referral
                  </button>
                </>
              )}
              <button className="secondary" name="aff" value="">
                {remembered ? "Clear referral cookie" : "Decline"}
              </button>
            </form>
          )}
          <div className="eyebrow">
            <span /> Research · Create · Publish · Convert
          </div>
          <h1>
            From a trend on Instagram
            <br /> to a closed sale.
          </h1>
          <p>
            Infinite Creator Studio brings research, writing, scheduling and
            sales into one place. Train the studio on your voice and create for
            the people you want to reach.
          </p>
          <div className="actions">
            <Link className="button" href="/login">
              Join the studio <ArrowRight size={21} />
            </Link>
            <a className="button secondary" href="#tour">
              Take the tour
            </a>
          </div>
          <div className="eyebrow sub">
            The all-in-one workspace for content creators
          </div>
          <section id="tour" className="panel">
            <div className="eyebrow blue">Early access</div>
            <h2>Start with your own studio.</h2>
            <p>
              Train your voice, design carousels and plan posts with your team.
              Automatic publishing is in development.
            </p>
            <Link href="/login" className="blue inline-flex gap-2 items-center">
              Get started <ArrowRight size={18} />
            </Link>
          </section>
        </div>
        <section id="features">
          <div className="eyebrow blue">The roadmap</div>
          <h2>One idea, from research to results.</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[Scan, Layers, CalendarDays, ChartNoAxesCombined].map(
              (Icon, i) => (
                <article className="panel" key={i}>
                  <Icon className="blue" />
                  <h3>{["Research", "Create", "Publish", "Convert"][i]}</h3>
                  <p>
                    {
                      [
                        "Find timely topics your audience cares about.",
                        "Turn one hook into a carousel or a reel in your voice.",
                        "Plan posts around the times your audience is active.",
                        "Connect conversations to an offer and track results.",
                      ][i]
                    }
                  </p>
                </article>
              ),
            )}
          </div>
        </section>
        <section id="method">
          <div className="eyebrow blue">The method</div>
          <h2>Every post has one job.</h2>
          <p>
            Grow your audience, build your brand or sell an offer. Choose a
            reader and a goal before you write, then use the results to decide
            what to create next.
          </p>
          <Link className="button" href="/login">
            Open studio <ArrowRight size={18} />
          </Link>
        </section>
      </main>
    </>
  );
}
