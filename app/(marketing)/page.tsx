import { publicPage, siteTitle, summary } from "@/lib/site-metadata";
import Image from "next/image";
import { StudioDemo } from "./studio-demo";
import { Tour } from "./tour";
import { Waitlist } from "./waitlist";
import "./landing.css";
import { cookies } from "next/headers";
import { codeSchema } from "@/lib/commerce/partners";
export const metadata = publicPage("/", siteTitle, summary);
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ aff?: string }>;
}) {
  const ref = codeSchema.safeParse((await searchParams).aff),
    remembered = (await cookies()).has("partner");
  return (
    <>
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
      <div className="landing min-h-screen bg-background text-foreground">
        <header className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur">
          <div className="mx-auto flex h-16 w-full max-w-[1120px] items-center gap-6 px-5 sm:px-8">
            <nav className="flex items-center gap-6">
              <a
                href="#tour"
                className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground transition-colors hover:text-foreground"
              >
                The tour
              </a>
              <a
                href="#features"
                className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground transition-colors hover:text-foreground"
              >
                Features
              </a>
              <a
                href="#method"
                className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground transition-colors hover:text-foreground"
              >
                The method
              </a>
            </nav>
            <div className="ml-auto flex items-center gap-1.5">
              <a
                className="inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 bg-primary text-primary-foreground shadow hover:bg-primary/90 h-8 text-xs rounded-full px-4"
                href="/login"
              >
                Open studio
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="lucide lucide-arrow-right h-3.5 w-3.5"
                >
                  <path d="M5 12h14"></path>
                  <path d="m12 5 7 7-7 7"></path>
                </svg>
              </a>
            </div>
          </div>
        </header>
        <main>
          <section className="relative overflow-hidden">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-52 right-[-12%] h-[560px] w-[560px] rounded-full bg-primary/[0.07] blur-3xl"
            ></div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-28 right-[-210px] hidden h-[620px] w-[620px] md:block lg:right-[-140px]"
            >
              <div className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_50%_50%,hsl(var(--primary)/0.10),transparent_68%)]"></div>
              <svg
                viewBox="0 0 620 620"
                fill="none"
                className="relative h-full w-full"
              >
                <line
                  x1="310"
                  y1="34"
                  x2="310"
                  y2="586"
                  stroke="hsl(var(--primary))"
                  strokeOpacity="0.08"
                ></line>
                <line
                  x1="34"
                  y1="310"
                  x2="586"
                  y2="310"
                  stroke="hsl(var(--primary))"
                  strokeOpacity="0.08"
                ></line>
                <circle
                  cx="310"
                  cy="310"
                  r="96"
                  stroke="hsl(var(--primary))"
                  strokeOpacity="0.14"
                ></circle>
                <circle
                  cx="310"
                  cy="310"
                  r="152"
                  stroke="hsl(var(--primary))"
                  strokeOpacity="0.14"
                ></circle>
                <circle
                  cx="310"
                  cy="310"
                  r="208"
                  stroke="hsl(var(--primary))"
                  strokeOpacity="0.14"
                ></circle>
                <circle
                  cx="310"
                  cy="310"
                  r="264"
                  stroke="hsl(var(--primary))"
                  strokeOpacity="0.14"
                ></circle>
                <circle
                  cx="310"
                  cy="310"
                  r="300"
                  stroke="hsl(var(--primary))"
                  strokeOpacity="0.14"
                ></circle>
                <g stroke="hsl(var(--primary))" strokeOpacity="0.2">
                  <line x1="598.00" y1="310.00" x2="610.00" y2="310.00"></line>
                  <line x1="602.39" y1="340.73" x2="608.36" y2="341.36"></line>
                  <line x1="597.58" y1="371.13" x2="603.44" y2="372.37"></line>
                  <line x1="589.61" y1="400.85" x2="595.32" y2="402.71"></line>
                  <line x1="578.58" y1="429.58" x2="584.06" y2="432.02"></line>
                  <line x1="559.42" y1="454.00" x2="569.81" y2="460.00"></line>
                  <line x1="547.85" y1="482.81" x2="552.71" y2="486.34"></line>
                  <line x1="528.48" y1="506.72" x2="532.94" y2="510.74"></line>
                  <line x1="506.72" y1="528.48" x2="510.74" y2="532.94"></line>
                  <line x1="482.81" y1="547.85" x2="486.34" y2="552.71"></line>
                  <line x1="454.00" y1="559.42" x2="460.00" y2="569.81"></line>
                  <line x1="429.58" y1="578.58" x2="432.02" y2="584.06"></line>
                  <line x1="400.85" y1="589.61" x2="402.71" y2="595.32"></line>
                  <line x1="371.13" y1="597.58" x2="372.37" y2="603.44"></line>
                  <line x1="340.73" y1="602.39" x2="341.36" y2="608.36"></line>
                  <line x1="310.00" y1="598.00" x2="310.00" y2="610.00"></line>
                  <line x1="279.27" y1="602.39" x2="278.64" y2="608.36"></line>
                  <line x1="248.87" y1="597.58" x2="247.63" y2="603.44"></line>
                  <line x1="219.15" y1="589.61" x2="217.29" y2="595.32"></line>
                  <line x1="190.42" y1="578.58" x2="187.98" y2="584.06"></line>
                  <line x1="166.00" y1="559.42" x2="160.00" y2="569.81"></line>
                  <line x1="137.19" y1="547.85" x2="133.66" y2="552.71"></line>
                  <line x1="113.28" y1="528.48" x2="109.26" y2="532.94"></line>
                  <line x1="91.52" y1="506.72" x2="87.06" y2="510.74"></line>
                  <line x1="72.15" y1="482.81" x2="67.29" y2="486.34"></line>
                  <line x1="60.58" y1="454.00" x2="50.19" y2="460.00"></line>
                  <line x1="41.42" y1="429.58" x2="35.94" y2="432.02"></line>
                  <line x1="30.39" y1="400.85" x2="24.68" y2="402.71"></line>
                  <line x1="22.42" y1="371.13" x2="16.56" y2="372.37"></line>
                  <line x1="17.61" y1="340.73" x2="11.64" y2="341.36"></line>
                  <line x1="22.00" y1="310.00" x2="10.00" y2="310.00"></line>
                  <line x1="17.61" y1="279.27" x2="11.64" y2="278.64"></line>
                  <line x1="22.42" y1="248.87" x2="16.56" y2="247.63"></line>
                  <line x1="30.39" y1="219.15" x2="24.68" y2="217.29"></line>
                  <line x1="41.42" y1="190.42" x2="35.94" y2="187.98"></line>
                  <line x1="60.58" y1="166.00" x2="50.19" y2="160.00"></line>
                  <line x1="72.15" y1="137.19" x2="67.29" y2="133.66"></line>
                  <line x1="91.52" y1="113.28" x2="87.06" y2="109.26"></line>
                  <line x1="113.28" y1="91.52" x2="109.26" y2="87.06"></line>
                  <line x1="137.19" y1="72.15" x2="133.66" y2="67.29"></line>
                  <line x1="166.00" y1="60.58" x2="160.00" y2="50.19"></line>
                  <line x1="190.42" y1="41.42" x2="187.98" y2="35.94"></line>
                  <line x1="219.15" y1="30.39" x2="217.29" y2="24.68"></line>
                  <line x1="248.87" y1="22.42" x2="247.63" y2="16.56"></line>
                  <line x1="279.27" y1="17.61" x2="278.64" y2="11.64"></line>
                  <line x1="310.00" y1="22.00" x2="310.00" y2="10.00"></line>
                  <line x1="340.73" y1="17.61" x2="341.36" y2="11.64"></line>
                  <line x1="371.13" y1="22.42" x2="372.37" y2="16.56"></line>
                  <line x1="400.85" y1="30.39" x2="402.71" y2="24.68"></line>
                  <line x1="429.58" y1="41.42" x2="432.02" y2="35.94"></line>
                  <line x1="454.00" y1="60.58" x2="460.00" y2="50.19"></line>
                  <line x1="482.81" y1="72.15" x2="486.34" y2="67.29"></line>
                  <line x1="506.72" y1="91.52" x2="510.74" y2="87.06"></line>
                  <line x1="528.48" y1="113.28" x2="532.94" y2="109.26"></line>
                  <line x1="547.85" y1="137.19" x2="552.71" y2="133.66"></line>
                  <line x1="559.42" y1="166.00" x2="569.81" y2="160.00"></line>
                  <line x1="578.58" y1="190.42" x2="584.06" y2="187.98"></line>
                  <line x1="589.61" y1="219.15" x2="595.32" y2="217.29"></line>
                  <line x1="597.58" y1="248.87" x2="603.44" y2="247.63"></line>
                  <line x1="602.39" y1="279.27" x2="608.36" y2="278.64"></line>
                </g>
                <g
                  className="geo-spin-slow"
                  style={{
                    transformBox: "view-box",
                    transformOrigin: "310px 310px",
                  }}
                >
                  <polygon
                    points="310.00,66.00 554.00,310.00 310.00,554.00 66.00,310.00"
                    stroke="hsl(var(--primary))"
                    strokeOpacity="0.22"
                  ></polygon>
                </g>
                <g
                  className="geo-spin-rev"
                  style={{
                    transformBox: "view-box",
                    transformOrigin: "310px 310px",
                  }}
                >
                  <polygon
                    points="482.53,137.47 482.53,482.53 137.47,482.53 137.47,137.47"
                    stroke="hsl(var(--primary))"
                    strokeOpacity="0.14"
                  ></polygon>
                </g>
                <polygon
                  points="378.12,145.55 474.45,241.88 474.45,378.12 378.12,474.45 241.88,474.45 145.55,378.12 145.55,241.88 241.88,145.55"
                  stroke="hsl(var(--primary))"
                  strokeOpacity="0.26"
                ></polygon>
                <g
                  className="geo-spin-mid"
                  style={{
                    transformBox: "view-box",
                    transformOrigin: "310px 310px",
                  }}
                >
                  <path
                    d="M 310 102 A 208 208 0 0 1 518 310"
                    stroke="hsl(var(--primary))"
                    strokeOpacity="0.4"
                    strokeLinecap="round"
                  ></path>
                </g>
                <circle
                  cx="310"
                  cy="310"
                  r="46"
                  stroke="hsl(var(--primary))"
                  strokeOpacity="0.3"
                ></circle>
                <circle
                  cx="310"
                  cy="310"
                  r="5"
                  fill="hsl(var(--primary))"
                  className="geo-breathe"
                  style={{
                    transformBox: "view-box",
                    transformOrigin: "310px 310px",
                  }}
                ></circle>
              </svg>
            </div>
            <div className="relative mx-auto w-full max-w-[1120px] px-5 pb-14 pt-12 sm:px-8 sm:pb-16 sm:pt-20">
              <p className="fx fx-1 flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
                <span className="h-px w-8 bg-primary/60"></span>Infinite Creator
                Studio
              </p>
              <h1 className="fx fx-1 mt-6 max-w-[18ch] text-balance font-display text-[clamp(2.6rem,6.6vw,4.6rem)] font-medium leading-[0.97] tracking-[-0.035em]">
                Your content, from first idea to published post.
              </h1>
              <p className="fx fx-2 mt-6 max-w-[56ch] text-[15px] leading-relaxed text-muted-foreground sm:text-base">
                Find trends your audience cares about. Turn them into reels and
                carousels in your voice, plan your week and see which posts earn
                saves, shares and replies.
              </p>
              <p className="fx fx-2 mt-3 max-w-[56ch] text-[15px] leading-relaxed text-muted-foreground sm:text-base">
                Try the creation tools free. The full workspace is invite-only.
              </p>
              <div className="fx fx-2 mt-9 flex flex-wrap items-center gap-2.5">
                <a
                  className="inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 bg-primary text-primary-foreground shadow hover:bg-primary/90 h-11 rounded-full px-6 text-[13.5px]"
                  href="#tour"
                >
                  Take the tour
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="lucide lucide-arrow-right h-4 w-4"
                  >
                    <path d="M5 12h14"></path>
                    <path d="m12 5 7 7-7 7"></path>
                  </svg>
                </a>
                <a
                  href="#waitlist"
                  className="inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 border border-input bg-transparent shadow-sm hover:bg-accent hover:text-accent-foreground h-11 rounded-full px-6 text-[13.5px]"
                >
                  Join the waitlist
                </a>
              </div>
              <p className="fx fx-3 mt-4 font-mono text-[9.5px] uppercase tracking-[0.14em] text-muted-foreground">
                <a href="/editor" className="text-primary">
                  Edit a video
                </a>
                {" · "}
                <a href="/carousel" className="text-primary">
                  Make a carousel
                </a>
                {" · "}
                <a href="/prompter" className="text-primary">
                  Rehearse a script
                </a>
                {" · "}
                <a href="/login" className="text-primary">
                  Sign in →
                </a>
              </p>
              <div className="fx fx-3 mt-8">
                <Waitlist />
              </div>
              <p className="mt-8 mb-3 text-sm text-muted-foreground">
                <strong>Workspace preview</strong> · The tour uses sample data
                and includes upcoming tools.{" "}
                <a className="text-primary" href="/disclaimer">
                  See what’s available today →
                </a>
              </p>
              <StudioDemo />
            </div>
            <div className="border-y border-border bg-secondary/50">
              <div className="mx-auto flex w-full max-w-[1120px] flex-wrap items-center gap-x-5 gap-y-1.5 px-5 py-4 sm:px-8">
                <span className="flex items-center gap-5">
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-muted-foreground">
                    Trend radar
                  </span>
                </span>
                <span className="flex items-center gap-5">
                  <i
                    aria-hidden="true"
                    className="h-1 w-1 rounded-full bg-foreground/20"
                  ></i>
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-muted-foreground">
                    Idea bank
                  </span>
                </span>
                <span className="flex items-center gap-5">
                  <i
                    aria-hidden="true"
                    className="h-1 w-1 rounded-full bg-foreground/20"
                  ></i>
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-muted-foreground">
                    Carousels
                  </span>
                </span>
                <span className="flex items-center gap-5">
                  <i
                    aria-hidden="true"
                    className="h-1 w-1 rounded-full bg-foreground/20"
                  ></i>
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-muted-foreground">
                    Image library
                  </span>
                </span>
                <span className="flex items-center gap-5">
                  <i
                    aria-hidden="true"
                    className="h-1 w-1 rounded-full bg-foreground/20"
                  ></i>
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-muted-foreground">
                    Reel studio
                  </span>
                </span>
                <span className="flex items-center gap-5">
                  <i
                    aria-hidden="true"
                    className="h-1 w-1 rounded-full bg-foreground/20"
                  ></i>
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-muted-foreground">
                    Planner
                  </span>
                </span>
                <span className="flex items-center gap-5">
                  <i
                    aria-hidden="true"
                    className="h-1 w-1 rounded-full bg-foreground/20"
                  ></i>
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-muted-foreground">
                    Performance
                  </span>
                </span>
                <span className="flex items-center gap-5">
                  <i
                    aria-hidden="true"
                    className="h-1 w-1 rounded-full bg-foreground/20"
                  ></i>
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-muted-foreground">
                    DM sales agent
                  </span>
                </span>
                <span className="flex items-center gap-5">
                  <i
                    aria-hidden="true"
                    className="h-1 w-1 rounded-full bg-foreground/20"
                  ></i>
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-muted-foreground">
                    Lead follow-up
                  </span>
                </span>
                <span className="flex items-center gap-5">
                  <i
                    aria-hidden="true"
                    className="h-1 w-1 rounded-full bg-foreground/20"
                  ></i>
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-muted-foreground">
                    Comment replier
                  </span>
                </span>
                <span className="flex items-center gap-5">
                  <i
                    aria-hidden="true"
                    className="h-1 w-1 rounded-full bg-foreground/20"
                  ></i>
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-muted-foreground">
                    Pipeline
                  </span>
                </span>
                <span className="flex items-center gap-5">
                  <i
                    aria-hidden="true"
                    className="h-1 w-1 rounded-full bg-foreground/20"
                  ></i>
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-muted-foreground">
                    Audience
                  </span>
                </span>
                <span className="flex items-center gap-5">
                  <i
                    aria-hidden="true"
                    className="h-1 w-1 rounded-full bg-foreground/20"
                  ></i>
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-muted-foreground">
                    Automations
                  </span>
                </span>
                <span className="flex items-center gap-5">
                  <i
                    aria-hidden="true"
                    className="h-1 w-1 rounded-full bg-foreground/20"
                  ></i>
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-muted-foreground">
                    Brand voice
                  </span>
                </span>
                <span className="flex items-center gap-5">
                  <i
                    aria-hidden="true"
                    className="h-1 w-1 rounded-full bg-foreground/20"
                  ></i>
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-muted-foreground">
                    Credits
                  </span>
                </span>
              </div>
            </div>
          </section>
          <Tour />
          <section
            id="features"
            className="scroll-mt-20 border-b border-border"
          >
            <div className="mx-auto w-full max-w-[1120px] px-5 py-16 sm:px-8 sm:py-24">
              <div className="max-w-[62ch]">
                <p className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
                  <span className="h-px w-8 bg-primary/60"></span>Everything
                  inside
                </p>
                <h2 className="mt-4 text-balance font-display text-[clamp(1.9rem,3.6vw,2.9rem)] font-medium leading-[1.04] tracking-[-0.03em]">
                  Eleven tools, one workflow.
                </h2>
                <p className="mt-3 max-w-[58ch] text-[14.5px] leading-relaxed text-muted-foreground">
                  You are one person with clients, a calendar and a feed. Each
                  tool hands its work to the next, so nothing waits for a free
                  afternoon.
                </p>
              </div>
              <div className="mt-9 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <article className="group rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/40">
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary text-primary ring-1 ring-inset ring-border transition-colors group-hover:bg-primary/10 group-hover:ring-primary/25">
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="lucide lucide-radar h-4 w-4"
                      >
                        <path d="M19.07 4.93A10 10 0 0 0 6.99 3.34"></path>
                        <path d="M4 6h.01"></path>
                        <path d="M2.29 9.62A10 10 0 1 0 21.31 8.35"></path>
                        <path d="M16.24 7.76A6 6 0 1 0 8.23 16.67"></path>
                        <path d="M12 18h.01"></path>
                        <path d="M17.99 11.66A6 6 0 0 1 15.77 16.67"></path>
                        <circle cx="12" cy="12" r="2"></circle>
                        <path d="m13.41 10.59 5.66-5.66"></path>
                      </svg>
                    </span>
                    <span className="font-mono text-[8px] uppercase tracking-[0.18em] text-muted-foreground">
                      Research
                    </span>
                  </div>
                  <h3 className="mt-4 text-[14.5px] font-medium tracking-[-0.01em]">
                    Trend radar
                  </h3>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                    Formats and arguments travelling in your niche, scored 1 to
                    100 with the evidence beside each one.
                  </p>
                </article>
                <article className="group rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/40">
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary text-primary ring-1 ring-inset ring-border transition-colors group-hover:bg-primary/10 group-hover:ring-primary/25">
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="lucide lucide-lightbulb h-4 w-4"
                      >
                        <path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"></path>
                        <path d="M9 18h6"></path>
                        <path d="M10 22h4"></path>
                      </svg>
                    </span>
                    <span className="font-mono text-[8px] uppercase tracking-[0.18em] text-muted-foreground">
                      Research
                    </span>
                  </div>
                  <h3 className="mt-4 text-[14.5px] font-medium tracking-[-0.01em]">
                    Idea bank
                  </h3>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                    Hooks, angles and outlines written in your voice, ready to
                    film. Nothing generic survives the filter.
                  </p>
                </article>
                <article className="group rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/40">
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary text-primary ring-1 ring-inset ring-border transition-colors group-hover:bg-primary/10 group-hover:ring-primary/25">
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="lucide lucide-layout-grid h-4 w-4"
                      >
                        <rect width="7" height="7" x="3" y="3" rx="1"></rect>
                        <rect width="7" height="7" x="14" y="3" rx="1"></rect>
                        <rect width="7" height="7" x="14" y="14" rx="1"></rect>
                        <rect width="7" height="7" x="3" y="14" rx="1"></rect>
                      </svg>
                    </span>
                    <span className="font-mono text-[8px] uppercase tracking-[0.18em] text-muted-foreground">
                      Create
                    </span>
                  </div>
                  <h3 className="mt-4 text-[14.5px] font-medium tracking-[-0.01em]">
                    Carousel studio
                  </h3>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                    Editorial decks built in your design system and exported as
                    images, slide by slide.
                  </p>
                </article>
                <article className="group rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/40">
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary text-primary ring-1 ring-inset ring-border transition-colors group-hover:bg-primary/10 group-hover:ring-primary/25">
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="lucide lucide-clapperboard h-4 w-4"
                      >
                        <path d="M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3Z"></path>
                        <path d="m6.2 5.3 3.1 3.9"></path>
                        <path d="m12.4 3.4 3.1 4"></path>
                        <path d="M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"></path>
                      </svg>
                    </span>
                    <span className="font-mono text-[8px] uppercase tracking-[0.18em] text-muted-foreground">
                      Create
                    </span>
                  </div>
                  <h3 className="mt-4 text-[14.5px] font-medium tracking-[-0.01em]">
                    Reel studio
                  </h3>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                    Your own footage, pauses cut and a punch-in when the line
                    lands, set in a look you picked.
                  </p>
                </article>
                <article className="group rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/40">
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary text-primary ring-1 ring-inset ring-border transition-colors group-hover:bg-primary/10 group-hover:ring-primary/25">
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="lucide lucide-calendar-days h-4 w-4"
                      >
                        <path d="M8 2v4"></path>
                        <path d="M16 2v4"></path>
                        <rect width="18" height="18" x="3" y="4" rx="2"></rect>
                        <path d="M3 10h18"></path>
                        <path d="M8 14h.01"></path>
                        <path d="M12 14h.01"></path>
                        <path d="M16 14h.01"></path>
                        <path d="M8 18h.01"></path>
                        <path d="M12 18h.01"></path>
                        <path d="M16 18h.01"></path>
                      </svg>
                    </span>
                    <span className="font-mono text-[8px] uppercase tracking-[0.18em] text-muted-foreground">
                      Publish
                    </span>
                  </div>
                  <h3 className="mt-4 text-[14.5px] font-medium tracking-[-0.01em]">
                    Planner
                  </h3>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                    Drag drafts onto a calendar until the week is full and the
                    mix is honest.
                  </p>
                </article>
                <article className="group rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/40">
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary text-primary ring-1 ring-inset ring-border transition-colors group-hover:bg-primary/10 group-hover:ring-primary/25">
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="lucide lucide-chart-column h-4 w-4"
                      >
                        <path d="M3 3v16a2 2 0 0 0 2 2h16"></path>
                        <path d="M18 17V9"></path>
                        <path d="M13 17V5"></path>
                        <path d="M8 17v-3"></path>
                      </svg>
                    </span>
                    <span className="font-mono text-[8px] uppercase tracking-[0.18em] text-muted-foreground">
                      Publish
                    </span>
                  </div>
                  <h3 className="mt-4 text-[14.5px] font-medium tracking-[-0.01em]">
                    Performance
                  </h3>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                    Reach, saves and shares per post, plus the pattern behind
                    the ones that broke out.
                  </p>
                </article>
                <article className="group rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/40">
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary text-primary ring-1 ring-inset ring-border transition-colors group-hover:bg-primary/10 group-hover:ring-primary/25">
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="lucide lucide-message-square h-4 w-4"
                      >
                        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                      </svg>
                    </span>
                    <span className="font-mono text-[8px] uppercase tracking-[0.18em] text-muted-foreground">
                      Convert
                    </span>
                  </div>
                  <h3 className="mt-4 text-[14.5px] font-medium tracking-[-0.01em]">
                    DM sales agent
                  </h3>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                    Qualifies, handles the objection you keep hearing, and sends
                    the booking link.
                  </p>
                </article>
                <article className="group rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/40">
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary text-primary ring-1 ring-inset ring-border transition-colors group-hover:bg-primary/10 group-hover:ring-primary/25">
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="lucide lucide-alarm-clock h-4 w-4"
                      >
                        <circle cx="12" cy="13" r="8"></circle>
                        <path d="M12 9v4l2 2"></path>
                        <path d="M5 3 2 6"></path>
                        <path d="m22 6-3-3"></path>
                        <path d="M6.38 18.7 4 21"></path>
                        <path d="M17.64 18.67 20 21"></path>
                      </svg>
                    </span>
                    <span className="font-mono text-[8px] uppercase tracking-[0.18em] text-muted-foreground">
                      Convert
                    </span>
                  </div>
                  <h3 className="mt-4 text-[14.5px] font-medium tracking-[-0.01em]">
                    Lead follow-up
                  </h3>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                    When a conversation goes quiet, one message picks it back
                    up. Never twice, and never to someone who replied.
                  </p>
                </article>
                <article className="group rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/40">
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary text-primary ring-1 ring-inset ring-border transition-colors group-hover:bg-primary/10 group-hover:ring-primary/25">
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="lucide lucide-message-circle h-4 w-4"
                      >
                        <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"></path>
                      </svg>
                    </span>
                    <span className="font-mono text-[8px] uppercase tracking-[0.18em] text-muted-foreground">
                      Convert
                    </span>
                  </div>
                  <h3 className="mt-4 text-[14.5px] font-medium tracking-[-0.01em]">
                    Comment replier
                  </h3>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                    Answers comments on your recent posts in your voice, and
                    leaves spam and order questions alone.
                  </p>
                </article>
                <article className="group rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/40">
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary text-primary ring-1 ring-inset ring-border transition-colors group-hover:bg-primary/10 group-hover:ring-primary/25">
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="lucide lucide-users h-4 w-4"
                      >
                        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path>
                        <circle cx="9" cy="7" r="4"></circle>
                        <path d="M22 21v-2a4 4 0 0 0-3-3.87"></path>
                        <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                      </svg>
                    </span>
                    <span className="font-mono text-[8px] uppercase tracking-[0.18em] text-muted-foreground">
                      Convert
                    </span>
                  </div>
                  <h3 className="mt-4 text-[14.5px] font-medium tracking-[-0.01em]">
                    Pipeline
                  </h3>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                    Every lead by stage, with the ones who went quiet pulled to
                    the top.
                  </p>
                </article>
                <article className="group rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/40">
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary text-primary ring-1 ring-inset ring-border transition-colors group-hover:bg-primary/10 group-hover:ring-primary/25">
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="lucide lucide-settings h-4 w-4"
                      >
                        <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"></path>
                        <circle cx="12" cy="12" r="3"></circle>
                      </svg>
                    </span>
                    <span className="font-mono text-[8px] uppercase tracking-[0.18em] text-muted-foreground">
                      Setup
                    </span>
                  </div>
                  <h3 className="mt-4 text-[14.5px] font-medium tracking-[-0.01em]">
                    Brand voice
                  </h3>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                    Teach it once with three posts you already wrote. Everything
                    after sounds like you.
                  </p>
                </article>
              </div>
            </div>
          </section>
          <section
            id="auto-edit"
            className="scroll-mt-20 border-b border-border"
          >
            <div className="mx-auto w-full max-w-[1120px] px-5 py-16 sm:px-8 sm:py-24">
              <div className="max-w-[62ch]">
                <p className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
                  <span className="h-px w-8 bg-primary/60"></span>Automatic
                  editing
                </p>
                <h2 className="mt-4 text-balance font-display text-[clamp(1.9rem,3.6vw,2.9rem)] font-medium leading-[1.04] tracking-[-0.03em]">
                  A whole content team at your fingertips.
                </h2>
                <p className="mt-3 max-w-[58ch] text-[14.5px] leading-relaxed text-muted-foreground">
                  Reels and carousels get assembled for you: pauses cut,
                  punch-ins placed, type set, slides written. You watch the
                  result and post it.
                </p>
              </div>
              <div className="mt-9 grid gap-4 lg:grid-cols-2">
                <article className="rounded-xl border border-border bg-card p-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-mono text-[8.5px] uppercase tracking-[0.18em] text-muted-foreground">
                      Reels
                    </p>
                    <span className="chip chip-accent">Auto edit</span>
                  </div>
                  <h3 className="mt-3 font-editorial text-[19px] leading-[1.15] tracking-[-0.02em]">
                    Your footage, already cut.
                  </h3>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                    Upload the take. It finds the sentences, trims the dead air,
                    writes the beats and captions, then exports a 9:16 file in
                    the look you picked.
                  </p>
                  <div className="mt-4 grid grid-cols-3 gap-2">
                    <figure className="relative aspect-[9/16] overflow-hidden rounded-lg ring-1 ring-inset ring-border">
                      <span className="absolute inset-0">
                        <span className="inline-block relative h-full w-full">
                          <span className="block relative w-full h-full overflow-hidden">
                            <Image
                              alt=""
                              fill
                              unoptimized
                              className="object-cover"
                              src="https://media.base44.com/images/public/6b188a29f9e96eb318ac84c9/959d2439b190ef00f8f2eef06a11f647_generated_image.png/v1/fill/w_462,h_822,al_c,q_90,usm_0.66_1.00_0.01,enc_auto,quality_auto/959d2439b190ef00f8f2eef06a11f647_generated_image.png"
                            />
                          </span>
                        </span>
                      </span>
                      <span className="absolute inset-0 bg-gradient-to-b from-rail/45 via-rail/5 to-rail/90"></span>
                      <span className="absolute inset-x-0 top-2 flex justify-between px-2 font-mono text-[6px] uppercase tracking-[0.12em] text-white/70">
                        <span>0:03</span>
                        <span>9:16</span>
                      </span>
                      <figcaption className="absolute inset-x-0 bottom-0 px-2.5 pb-2.5">
                        <span className="mb-1.5 block h-px w-5 bg-white/40"></span>
                        <p className="font-mono text-[6px] uppercase tracking-[0.2em] text-white/65">
                          Hook
                        </p>
                        <p className="mt-1 text-balance font-editorial text-[12.5px] leading-[1.12] tracking-[-0.015em] text-white ">
                          You&apos;ve filmed this video fourteen times.
                        </p>
                      </figcaption>
                    </figure>
                    <figure className="relative aspect-[9/16] overflow-hidden rounded-lg ring-1 ring-inset ring-rail-border">
                      <span className="absolute inset-0">
                        <span className="inline-block relative h-full w-full">
                          <span className="block relative w-full h-full overflow-hidden">
                            <Image
                              alt=""
                              fill
                              unoptimized
                              className="object-cover"
                              src="https://media.base44.com/images/public/6b188a29f9e96eb318ac84c9/3d7e75d99d3dd9748a10653ca6f46808_generated_image.png/v1/fill/w_462,h_822,al_c,q_90,usm_0.66_1.00_0.01,enc_auto,quality_auto/3d7e75d99d3dd9748a10653ca6f46808_generated_image.png"
                            />
                          </span>
                        </span>
                      </span>
                      <span className="absolute inset-0 bg-gradient-to-b from-rail/45 via-rail/5 to-rail/90"></span>
                      <span className="absolute inset-x-0 top-2 flex justify-between px-2 font-mono text-[6px] uppercase tracking-[0.12em] text-white/70">
                        <span>0:21</span>
                        <span>9:16</span>
                      </span>
                      <span className="pointer-events-none absolute inset-[13%] rounded-sm border border-dashed border-white/30"></span>
                      <figcaption className="absolute inset-x-2 top-1/2 -translate-y-1/2 text-center">
                        <p className="font-mono text-[6px] uppercase tracking-[0.24em] text-white/65">
                          Punch-in
                        </p>
                        <span className="mx-auto mt-1.5 block h-px w-6 bg-white/40"></span>
                        <p className="mt-1.5 text-balance text-[9.5px] font-semibold uppercase leading-[1.35] tracking-[0.1em] text-white">
                          Take nine. Shoulders at your ears.
                        </p>
                      </figcaption>
                    </figure>
                    <figure className="relative aspect-[9/16] overflow-hidden rounded-lg ring-1 ring-inset ring-border">
                      <span className="absolute inset-0">
                        <span className="inline-block relative h-full w-full">
                          <span className="block relative w-full h-full overflow-hidden">
                            <Image
                              alt=""
                              fill
                              unoptimized
                              className="object-cover"
                              src="https://media.base44.com/images/public/6b188a29f9e96eb318ac84c9/0aff1deda8d010b8b1cc674d50e235c3_generated_image.png/v1/fill/w_462,h_822,al_c,q_90,usm_0.66_1.00_0.01,enc_auto,quality_auto/0aff1deda8d010b8b1cc674d50e235c3_generated_image.png"
                            />
                          </span>
                        </span>
                      </span>
                      <span className="absolute inset-0 bg-gradient-to-b from-rail/45 via-rail/5 to-rail/90"></span>
                      <span className="absolute inset-x-0 top-2 flex justify-between px-2 font-mono text-[6px] uppercase tracking-[0.12em] text-white/70">
                        <span>0:48</span>
                        <span>9:16</span>
                      </span>
                      <figcaption className="absolute inset-x-0 bottom-0 px-2.5 pb-2.5">
                        <span className="mb-1.5 block h-px w-5 bg-white/40"></span>
                        <p className="font-mono text-[6px] uppercase tracking-[0.2em] text-white/65">
                          Close
                        </p>
                        <p className="mt-1 text-balance font-editorial text-[12.5px] leading-[1.12] tracking-[-0.015em] text-white italic">
                          One breath out. Take fifteen went live.
                        </p>
                      </figcaption>
                    </figure>
                  </div>
                  <div className="mt-4 grid grid-cols-4 gap-1.5">
                    <div className="rounded-md border border-border bg-background p-2">
                      <span className="block h-[3px] w-full rounded-full bg-primary"></span>
                      <p className="mt-2 text-[10.5px] font-medium leading-none">
                        Hook
                      </p>
                      <p className="mt-1 font-mono text-[7px] tracking-[0.04em] text-muted-foreground">
                        0:00–0:03
                      </p>
                      <p className="mt-1.5 text-[8.5px] leading-none text-muted-foreground">
                        no cut
                      </p>
                    </div>
                    <div className="rounded-md border border-border bg-background p-2">
                      <span className="block h-[3px] w-full rounded-full bg-primary/70"></span>
                      <p className="mt-2 text-[10.5px] font-medium leading-none">
                        Setup
                      </p>
                      <p className="mt-1 font-mono text-[7px] tracking-[0.04em] text-muted-foreground">
                        0:03–0:12
                      </p>
                      <p className="mt-1.5 text-[8.5px] leading-none text-muted-foreground">
                        no cut
                      </p>
                    </div>
                    <div className="rounded-md border border-border bg-background p-2">
                      <span className="block h-[3px] w-full rounded-full bg-primary/45"></span>
                      <p className="mt-2 text-[10.5px] font-medium leading-none">
                        Mechanism
                      </p>
                      <p className="mt-1 font-mono text-[7px] tracking-[0.04em] text-muted-foreground">
                        0:12–0:34
                      </p>
                      <p className="mt-1.5 text-[8.5px] leading-none text-muted-foreground">
                        1 punch-in
                      </p>
                    </div>
                    <div className="rounded-md border border-border bg-background p-2">
                      <span className="block h-[3px] w-full rounded-full bg-primary/25"></span>
                      <p className="mt-2 text-[10.5px] font-medium leading-none">
                        Close
                      </p>
                      <p className="mt-1 font-mono text-[7px] tracking-[0.04em] text-muted-foreground">
                        0:34–0:58
                      </p>
                      <p className="mt-1.5 text-[8.5px] leading-none text-muted-foreground">
                        2 punch-ins
                      </p>
                    </div>
                  </div>
                  <p className="mt-2 text-[11.5px] leading-relaxed text-muted-foreground">
                    Your take is cut into these four beats. The frame only
                    tightens where a line carries weight, so the punch-ins land
                    in different places on every video.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <span className="chip">Pauses cut</span>
                    <span className="chip">Captions on</span>
                    <span className="chip">Your style</span>
                  </div>
                </article>
                <article className="rounded-xl border border-border bg-card p-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-mono text-[8.5px] uppercase tracking-[0.18em] text-muted-foreground">
                      Carousels
                    </p>
                    <span className="chip chip-accent">Auto set</span>
                  </div>
                  <h3 className="mt-3 font-editorial text-[19px] leading-[1.15] tracking-[-0.02em]">
                    One idea, eight slides, no filler.
                  </h3>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                    Give it the idea and the story behind it. It writes every
                    slide in your voice, sets the type in your own fonts and
                    colors, scores the deck before you post, and exports the
                    images ready to upload.
                  </p>
                  <div className="mt-4 grid grid-cols-3 gap-2">
                    <div className="relative aspect-[4/5] overflow-hidden rounded-md border border-border">
                      <span className="absolute inset-0">
                        <span className="inline-block relative h-full w-full">
                          <span className="block relative w-full h-full overflow-hidden">
                            <Image
                              alt=""
                              fill
                              unoptimized
                              className="object-cover"
                              src="https://media.base44.com/images/public/6b188a29f9e96eb318ac84c9/ed1c796c91d61e34952a46797f56b158_generated_image.png/v1/fill/w_457,h_572,al_c,q_90,usm_0.66_1.00_0.01,enc_auto,quality_auto/ed1c796c91d61e34952a46797f56b158_generated_image.png"
                            />
                          </span>
                        </span>
                      </span>
                      <span className="absolute inset-0 bg-gradient-to-b from-rail/45 via-rail/10 to-rail/90"></span>
                      <div className="absolute inset-0 flex flex-col p-2.5">
                        <p className="font-mono text-[6.5px] tracking-[0.18em] text-white/55">
                          01/08
                        </p>
                        <div className="mt-auto">
                          <p className="font-mono text-[6.5px] uppercase tracking-[0.2em] text-white/70">
                            The problem
                          </p>
                          <p className="mt-1.5 text-balance font-editorial text-[12.5px] leading-[1.1] tracking-[-0.02em] text-white">
                            Fourteen takes. Not one of them posted.
                          </p>
                        </div>
                      </div>
                    </div>
                    <div className="relative aspect-[4/5] overflow-hidden rounded-md border border-primary/40">
                      <span className="absolute inset-0">
                        <span className="inline-block relative h-full w-full">
                          <span className="block relative w-full h-full overflow-hidden">
                            <Image
                              alt=""
                              fill
                              unoptimized
                              className="object-cover"
                              src="https://media.base44.com/images/public/6b188a29f9e96eb318ac84c9/f520058ac387d265e2f9be0111c291d2_generated_image.png/v1/fill/w_457,h_572,al_c,q_90,usm_0.66_1.00_0.01,enc_auto,quality_auto/f520058ac387d265e2f9be0111c291d2_generated_image.png"
                            />
                          </span>
                        </span>
                      </span>
                      <span className="absolute inset-0 bg-gradient-to-b from-rail/45 via-rail/10 to-rail/90"></span>
                      <div className="absolute inset-0 flex flex-col p-2.5">
                        <p className="font-mono text-[6.5px] tracking-[0.18em] text-white/55">
                          02/08
                        </p>
                        <div className="mt-auto">
                          <p className="font-mono text-[6.5px] uppercase tracking-[0.2em] text-white/70">
                            The mechanism
                          </p>
                          <p className="mt-1.5 text-balance font-editorial text-[12.5px] leading-[1.1] tracking-[-0.02em] text-white">
                            By take nine, your shoulders are at your ears.
                          </p>
                        </div>
                      </div>
                    </div>
                    <div className="relative aspect-[4/5] overflow-hidden rounded-md border border-border">
                      <span className="absolute inset-0">
                        <span className="inline-block relative h-full w-full">
                          <span className="block relative w-full h-full overflow-hidden">
                            <Image
                              alt=""
                              fill
                              unoptimized
                              className="object-cover"
                              src="https://media.base44.com/images/public/6b188a29f9e96eb318ac84c9/829f4f21d2041e3f7851a3d704955d79_generated_image.png/v1/fill/w_457,h_572,al_c,q_90,usm_0.66_1.00_0.01,enc_auto,quality_auto/829f4f21d2041e3f7851a3d704955d79_generated_image.png"
                            />
                          </span>
                        </span>
                      </span>
                      <span className="absolute inset-0 bg-gradient-to-b from-rail/45 via-rail/10 to-rail/90"></span>
                      <div className="absolute inset-0 flex flex-col p-2.5">
                        <p className="font-mono text-[6.5px] tracking-[0.18em] text-white/55">
                          03/08
                        </p>
                        <div className="mt-auto">
                          <p className="font-mono text-[6.5px] uppercase tracking-[0.2em] text-white/70">
                            The shift
                          </p>
                          <p className="mt-1.5 text-balance font-editorial text-[12.5px] leading-[1.1] tracking-[-0.02em] text-white">
                            One breath out. The fifteenth went up.
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <span className="chip">Your palette</span>
                    <span className="chip">Your fonts</span>
                    <span className="chip chip-amber">Score 8.6</span>
                  </div>
                </article>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-border bg-card p-4">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-secondary text-primary ring-1 ring-inset ring-border">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="lucide lucide-scissors h-4 w-4"
                    >
                      <circle cx="6" cy="6" r="3"></circle>
                      <path d="M8.12 8.12 12 12"></path>
                      <path d="M20 4 8.12 15.88"></path>
                      <circle cx="6" cy="18" r="3"></circle>
                      <path d="M14.8 14.8 20 20"></path>
                    </svg>
                  </span>
                  <h3 className="mt-3 text-[13.5px] font-medium tracking-[-0.01em]">
                    Pauses cut on upload
                  </h3>
                  <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground">
                    The silence between sentences is gone before you watch it
                    back. No timeline, no keyframes.
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card p-4">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-secondary text-primary ring-1 ring-inset ring-border">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="lucide lucide-zoom-in h-4 w-4"
                    >
                      <circle cx="11" cy="11" r="8"></circle>
                      <line x1="21" x2="16.65" y1="21" y2="16.65"></line>
                      <line x1="11" x2="11" y1="8" y2="14"></line>
                      <line x1="8" x2="14" y1="11" y2="11"></line>
                    </svg>
                  </span>
                  <h3 className="mt-3 text-[13.5px] font-medium tracking-[-0.01em]">
                    A punch-in when the line lands
                  </h3>
                  <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground">
                    The frame tightens at the moments that matter to keep the
                    visuals dynamic.
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card p-4">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-secondary text-primary ring-1 ring-inset ring-border">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="lucide lucide-type h-4 w-4"
                    >
                      <polyline points="4 7 4 4 20 4 20 7"></polyline>
                      <line x1="9" x2="15" y1="20" y2="20"></line>
                      <line x1="12" x2="12" y1="4" y2="20"></line>
                    </svg>
                  </span>
                  <h3 className="mt-3 text-[13.5px] font-medium tracking-[-0.01em]">
                    Type set in your system
                  </h3>
                  <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground">
                    Captions and slides use the fonts, colors, case and margins
                    you trained it on.
                  </p>
                </div>
              </div>
              <p className="mt-5 flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="lucide lucide-sparkles h-3 w-3 text-primary"
                >
                  <path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"></path>
                  <path d="M20 3v4"></path>
                  <path d="M22 5h-4"></path>
                  <path d="M4 17v2"></path>
                  <path d="M5 18H3"></path>
                </svg>
                Every edit follows the style you picked, not a template
              </p>
            </div>
          </section>
          <section id="setup" className="scroll-mt-20 border-b border-border">
            <div className="mx-auto w-full max-w-[1120px] px-5 py-16 sm:px-8 sm:py-24">
              <div className="grid gap-10 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:items-start lg:gap-14">
                <div>
                  <div className="max-w-[62ch]">
                    <p className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
                      <span className="h-px w-8 bg-primary/60"></span>The setup
                    </p>
                    <h2 className="mt-4 text-balance font-display text-[clamp(1.9rem,3.6vw,2.9rem)] font-medium leading-[1.04] tracking-[-0.03em]">
                      One interview. Every draft written to one person.
                    </h2>
                    <p className="mt-3 max-w-[58ch] text-[14.5px] leading-relaxed text-muted-foreground">
                      It asks what you sell, the exact person you sell it to,
                      the moments behind your work, and how you talk. Those
                      answers become the brief behind every hook, caption and DM
                      reply.
                    </p>
                  </div>
                  <div className="mt-9 space-y-5">
                    <div className="border-t border-foreground/75 pt-3.5">
                      <div className="flex items-baseline gap-3">
                        <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-primary">
                          01
                        </span>
                        <h3 className="text-[14.5px] font-medium tracking-[-0.01em]">
                          The business
                        </h3>
                      </div>
                      <p className="mt-1.5 max-w-[44ch] pl-[26px] text-[13px] leading-relaxed text-muted-foreground">
                        What you sell, the promise it makes, the price, and the
                        objection you hear most.
                      </p>
                    </div>
                    <div className="border-t border-foreground/75 pt-3.5">
                      <div className="flex items-baseline gap-3">
                        <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-primary">
                          02
                        </span>
                        <h3 className="text-[14.5px] font-medium tracking-[-0.01em]">
                          The person
                        </h3>
                      </div>
                      <p className="mt-1.5 max-w-[44ch] pl-[26px] text-[13px] leading-relaxed text-muted-foreground">
                        Nine questions about one real person: their days, their
                        words, what they already tried, and who this is not for.
                      </p>
                    </div>
                    <div className="border-t border-foreground/75 pt-3.5">
                      <div className="flex items-baseline gap-3">
                        <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-primary">
                          03
                        </span>
                        <h3 className="text-[14.5px] font-medium tracking-[-0.01em]">
                          Your life
                        </h3>
                      </div>
                      <p className="mt-1.5 max-w-[44ch] pl-[26px] text-[13px] leading-relaxed text-muted-foreground">
                        The scene behind your work, moments you can tell on
                        camera, and the details of your world.
                      </p>
                    </div>
                    <div className="border-t border-foreground/75 pt-3.5">
                      <div className="flex items-baseline gap-3">
                        <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-primary">
                          04
                        </span>
                        <h3 className="text-[14.5px] font-medium tracking-[-0.01em]">
                          The voice
                        </h3>
                      </div>
                      <p className="mt-1.5 max-w-[44ch] pl-[26px] text-[13px] leading-relaxed text-muted-foreground">
                        Paste three posts you already wrote, or speak your
                        answers and it types them.
                      </p>
                    </div>
                  </div>
                  <p className="mt-7 max-w-[48ch] text-[12.5px] leading-relaxed text-muted-foreground">
                    It never writes to a demographic. Hooks, captions and DM
                    replies all start from the words your person actually uses,
                    so the post sounds like it was written for them and nobody
                    else.
                  </p>
                </div>
                <figure className="overflow-hidden rounded-xl border border-border bg-card">
                  <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
                    <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-muted-foreground">
                      Setup · the person
                    </p>
                    <span className="chip">3 of 4</span>
                  </div>
                  <div className="space-y-5 px-5 py-5">
                    <div>
                      <p className="text-[13.5px] font-medium tracking-[-0.01em]">
                        The problem, in their words
                      </p>
                      <p className="mt-1 text-[11.5px] leading-snug text-muted-foreground">
                        What they say out loud when nobody is selling to them.
                      </p>
                      <p className="mt-2.5 rounded-lg border border-border bg-secondary/60 px-3.5 py-3 text-[12.5px] leading-relaxed text-foreground">
                        “I lie down and my brain starts replaying every
                        conversation.”
                      </p>
                    </div>
                    <div>
                      <p className="text-[13.5px] font-medium tracking-[-0.01em]">
                        Scenes you can tell on camera
                      </p>
                      <p className="mt-1 text-[11.5px] leading-snug text-muted-foreground">
                        One real moment, not a lesson.
                      </p>
                      <p className="mt-2.5 rounded-lg border border-dashed border-border bg-background px-3.5 py-3 text-[12.5px] leading-relaxed text-muted-foreground">
                        The 3am scroll I did for a year, phone light on the
                        ceiling.
                      </p>
                    </div>
                    <div>
                      <p className="text-[13.5px] font-medium tracking-[-0.01em]">
                        Words they actually use
                      </p>
                      <p className="mt-1 text-[11.5px] leading-snug text-muted-foreground">
                        Their vocabulary, so a hook sounds like something they
                        would say.
                      </p>
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        <span className="rounded-full border border-border bg-secondary px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
                          wired
                        </span>
                        <span className="rounded-full border border-border bg-secondary px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
                          on edge
                        </span>
                        <span className="rounded-full border border-border bg-secondary px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
                          can&apos;t switch off
                        </span>
                        <span className="rounded-full border border-border bg-secondary px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
                          spiralling
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="border-t border-border bg-secondary/50 px-5 py-4">
                    <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-muted-foreground">
                      What it writes with that
                    </p>
                    <p className="mt-2.5 text-[14px] leading-snug tracking-[-0.01em]">
                      It is 1am and your brain is replaying a meeting from
                      Tuesday. You call it winding down. Your body calls it a
                      threat.
                    </p>
                    <p className="mt-2.5 font-mono text-[9px] uppercase tracking-[0.14em] text-primary">
                      Hook · written for that one person
                    </p>
                  </div>
                </figure>
              </div>
            </div>
          </section>
          <section id="savings" className="scroll-mt-20 border-b border-border">
            <div className="mx-auto w-full max-w-[1120px] px-5 py-16 sm:px-8 sm:py-24">
              <div className="grid gap-10 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:gap-14">
                <div>
                  <div className="max-w-[62ch]">
                    <p className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
                      <span className="h-px w-8 bg-primary/60"></span>The math
                    </p>
                    <h2 className="mt-4 text-balance font-display text-[clamp(1.9rem,3.6vw,2.9rem)] font-medium leading-[1.04] tracking-[-0.03em]">
                      What could one workspace replace?
                    </h2>
                    <p className="mt-3 max-w-[58ch] text-[14.5px] leading-relaxed text-muted-foreground">
                      This example compares a hypothetical $99 workspace plan
                      with eight sample subscriptions. The public editor is
                      free. Paid plans and automated publishing are unavailable
                      today.
                    </p>
                  </div>
                  <div className="mt-8 flex items-end gap-4">
                    <p className="font-display text-[clamp(2.6rem,6vw,3.6rem)] font-medium leading-none tracking-[-0.04em] text-primary">
                      $237
                    </p>
                    <div className="pb-1">
                      <p className="text-[13px] font-medium">
                        monthly difference
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                        $2844 a year
                      </p>
                    </div>
                  </div>
                  <p className="mt-5 max-w-[46ch] text-[12.5px] leading-relaxed text-muted-foreground">
                    Your costs depend on the plans you use and which tools you
                    keep.
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card">
                  <div className="flex items-baseline justify-between gap-3 border-b border-border px-5 py-3.5">
                    <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-muted-foreground">
                      Example monthly costs
                    </p>
                    <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                      Illustrative prices · USD
                    </p>
                  </div>
                  <ul>
                    <li className="flex items-baseline justify-between gap-4 border-b border-border/60 px-5 py-2.5 last:border-0">
                      <span className="min-w-0">
                        <span className="block text-[13px] font-medium tracking-[-0.01em]">
                          ManyChat Pro
                        </span>
                        <span className="block text-[11.5px] leading-snug text-muted-foreground">
                          DM automation and comment replies
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[12px] text-muted-foreground line-through">
                        $99
                      </span>
                    </li>
                    <li className="flex items-baseline justify-between gap-4 border-b border-border/60 px-5 py-2.5 last:border-0">
                      <span className="min-w-0">
                        <span className="block text-[13px] font-medium tracking-[-0.01em]">
                          Later Growth
                        </span>
                        <span className="block text-[11.5px] leading-snug text-muted-foreground">
                          Scheduling and the feed grid
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[12px] text-muted-foreground line-through">
                        $50
                      </span>
                    </li>
                    <li className="flex items-baseline justify-between gap-4 border-b border-border/60 px-5 py-2.5 last:border-0">
                      <span className="min-w-0">
                        <span className="block text-[13px] font-medium tracking-[-0.01em]">
                          Metricool Advanced
                        </span>
                        <span className="block text-[11.5px] leading-snug text-muted-foreground">
                          Performance analytics
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[12px] text-muted-foreground line-through">
                        $67
                      </span>
                    </li>
                    <li className="flex items-baseline justify-between gap-4 border-b border-border/60 px-5 py-2.5 last:border-0">
                      <span className="min-w-0">
                        <span className="block text-[13px] font-medium tracking-[-0.01em]">
                          Linktree Pro
                        </span>
                        <span className="block text-[11.5px] leading-snug text-muted-foreground">
                          One link in bio, with click counts
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[12px] text-muted-foreground line-through">
                        $17
                      </span>
                    </li>
                    <li className="flex items-baseline justify-between gap-4 border-b border-border/60 px-5 py-2.5 last:border-0">
                      <span className="min-w-0">
                        <span className="block text-[13px] font-medium tracking-[-0.01em]">
                          Exploding Topics
                        </span>
                        <span className="block text-[11.5px] leading-snug text-muted-foreground">
                          What is travelling in your niche
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[12px] text-muted-foreground line-through">
                        $39
                      </span>
                    </li>
                    <li className="flex items-baseline justify-between gap-4 border-b border-border/60 px-5 py-2.5 last:border-0">
                      <span className="min-w-0">
                        <span className="block text-[13px] font-medium tracking-[-0.01em]">
                          CapCut Pro
                        </span>
                        <span className="block text-[11.5px] leading-snug text-muted-foreground">
                          Captions, trims and hook frames
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[12px] text-muted-foreground line-through">
                        $20
                      </span>
                    </li>
                    <li className="flex items-baseline justify-between gap-4 border-b border-border/60 px-5 py-2.5 last:border-0">
                      <span className="min-w-0">
                        <span className="block text-[13px] font-medium tracking-[-0.01em]">
                          ChatGPT Plus
                        </span>
                        <span className="block text-[11.5px] leading-snug text-muted-foreground">
                          Hooks, captions and scripts
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[12px] text-muted-foreground line-through">
                        $20
                      </span>
                    </li>
                    <li className="flex items-baseline justify-between gap-4 border-b border-border/60 px-5 py-2.5 last:border-0">
                      <span className="min-w-0">
                        <span className="block text-[13px] font-medium tracking-[-0.01em]">
                          Notion Business
                        </span>
                        <span className="block text-[11.5px] leading-snug text-muted-foreground">
                          Calendar and idea bank
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[12px] text-muted-foreground line-through">
                        $24
                      </span>
                    </li>
                  </ul>
                  <div className="border-t border-border bg-secondary/50 px-5 py-4">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-[12.5px] text-muted-foreground">
                        Their stack together
                      </span>
                      <span className="font-mono text-[12.5px] text-muted-foreground line-through">
                        $336
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-baseline justify-between gap-3">
                      <span className="text-[13px] font-medium">
                        Infinite Creator Studio
                      </span>
                      <span className="font-mono text-[13px] font-medium text-foreground">
                        $99
                      </span>
                    </div>
                  </div>
                </div>
              </div>
              <p className="mt-6 max-w-[70ch] text-[11px] leading-relaxed text-muted-foreground">
                Each price is that tool&apos;s professional plan, billed month
                to month, at the vendor&apos;s published rate. Annual billing
                runs lower, so this is the top of what a working creator pays.
                Example only. Prices and savings are illustrative.
              </p>
            </div>
          </section>
          <section
            id="agency"
            className="scroll-mt-20 border-b border-border px-6 py-16"
          >
            <div className="mx-auto grid max-w-6xl gap-8 md:grid-cols-2">
              <div>
                <p className="font-mono text-xs uppercase tracking-widest text-primary">
                  Elite Agency · planned pricing
                </p>
                <h2 className="mt-4 font-display text-4xl font-medium tracking-tight">
                  Run your client roster from one desk.
                </h2>
                <p className="mt-4 leading-relaxed text-muted-foreground">
                  See which clients need drafts, which posts need approval and
                  where next week’s calendar has gaps. Open the right profile to
                  create, review or schedule, then export its approved 30-day
                  calendar.
                </p>
              </div>
              <div className="rounded-xl border border-border bg-white p-6">
                <p className="text-3xl font-medium">
                  $599 <span className="text-base">per month</span>
                </p>
                <p className="mt-2">
                  Or $5,990 per year. Save $1,198 annually.
                </p>
                <p className="my-4 text-sm leading-relaxed text-muted-foreground">
                  Per shared workspace in USD. Includes 3,000 AI credits per
                  paid month or 36,000 per paid year. Separate workspaces
                  require separate plans. Checkout is not open yet.
                </p>
                <a
                  className="inline-flex min-h-11 items-center text-primary"
                  href="#waitlist"
                >
                  Join the waitlist →
                </a>
              </div>
            </div>
          </section>
          <section
            id="method"
            className="scroll-mt-20 border-b border-border bg-secondary/40"
          >
            <div className="mx-auto w-full max-w-[1120px] px-5 py-16 sm:px-8 sm:py-24">
              <div className="max-w-[62ch]">
                <p className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
                  <span className="h-px w-8 bg-primary/60"></span>The method
                </p>
                <h2 className="mt-4 text-balance font-display text-[clamp(1.9rem,3.6vw,2.9rem)] font-medium leading-[1.04] tracking-[-0.03em]">
                  Every post does one of three jobs.
                </h2>
                <p className="mt-3 max-w-[58ch] text-[14.5px] leading-relaxed text-muted-foreground">
                  Grow the audience, build the brand, or make the sale. A post
                  that tries to do all three does none of them. The studio asks
                  which job it is before it writes a line.
                </p>
              </div>
              <div className="mt-10 grid gap-8 border-t border-border pt-8 sm:grid-cols-3 sm:gap-10">
                <div>
                  <div className="flex items-center gap-2">
                    <i className="h-2 w-2 rounded-full bg-chart-1"></i>
                    <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-muted-foreground">
                      01 · Grow
                    </span>
                  </div>
                  <p className="mt-3 text-[clamp(1.05rem,1.8vw,1.3rem)] font-medium leading-snug tracking-[-0.02em]">
                    Reach strangers.
                  </p>
                  <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                    Using sales psychology and social media best-practices, we
                    generate content that is built to scale.
                  </p>
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <i className="h-2 w-2 rounded-full bg-chart-2"></i>
                    <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-muted-foreground">
                      02 · Brand
                    </span>
                  </div>
                  <p className="mt-3 text-[clamp(1.05rem,1.8vw,1.3rem)] font-medium leading-snug tracking-[-0.02em]">
                    Build your brand.
                  </p>
                  <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                    Positions, beliefs, how you actually think about the work.
                    Content designed to build trust.
                  </p>
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <i className="h-2 w-2 rounded-full bg-sage"></i>
                    <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-muted-foreground">
                      03 · Sell
                    </span>
                  </div>
                  <p className="mt-3 text-[clamp(1.05rem,1.8vw,1.3rem)] font-medium leading-snug tracking-[-0.02em]">
                    Drive the offer or make sales.
                  </p>
                  <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                    Name the pain, show the promise, give one clear next step.
                    The job is a conversation that ends in a booking.
                  </p>
                </div>
              </div>
              <div className="mt-10 rounded-xl border border-border bg-card p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-muted-foreground">
                    A healthy month
                  </p>
                  <p className="text-[12px] text-muted-foreground">
                    The studio keeps the mix honest. Two months with nothing
                    selling and it says so.
                  </p>
                </div>
                <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-secondary">
                  <span className="block h-full w-[41%] bg-chart-1"></span>
                  <span className="block h-full w-[29%] bg-chart-2"></span>
                  <span className="block h-full w-[30%] bg-sage"></span>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1">
                  <span className="flex items-center gap-1.5">
                    <i className="h-1.5 w-1.5 rounded-full bg-chart-1"></i>
                    <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                      Grow 41%
                    </span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <i className="h-1.5 w-1.5 rounded-full bg-chart-2"></i>
                    <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                      Brand 29%
                    </span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <i className="h-1.5 w-1.5 rounded-full bg-sage"></i>
                    <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                      Sell 30%
                    </span>
                  </span>
                </div>
              </div>
            </div>
          </section>
          <section className="border-b border-border">
            <div className="mx-auto w-full max-w-[1120px] px-5 py-16 sm:px-8 sm:py-24">
              <div className="max-w-[62ch]">
                <p className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
                  <span className="h-px w-8 bg-primary/60"></span>Setup
                </p>
                <h2 className="mt-4 text-balance font-display text-[clamp(1.9rem,3.6vw,2.9rem)] font-medium leading-[1.04] tracking-[-0.03em]">
                  Three posts and you are in.
                </h2>
                <p className="mt-3 max-w-[58ch] text-[14.5px] leading-relaxed text-muted-foreground">
                  No onboarding call, no prompt library, no blank page. Hand it
                  three posts and it works the hours you spend with clients.
                </p>
              </div>
              <div className="mt-9 grid gap-8 sm:grid-cols-3 sm:gap-10">
                <div className="border-t border-foreground/75 pt-4">
                  <p className="font-mono text-[9px] uppercase tracking-[0.2em] text-primary">
                    01
                  </p>
                  <h3 className="mt-2 text-[15px] font-medium tracking-[-0.01em]">
                    Teach it your voice
                  </h3>
                  <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                    Paste three posts you already wrote. It learns the rhythm,
                    the words you use, and the ones you would never say.
                  </p>
                </div>
                <div className="border-t border-foreground/75 pt-4">
                  <p className="font-mono text-[9px] uppercase tracking-[0.2em] text-primary">
                    02
                  </p>
                  <h3 className="mt-2 text-[15px] font-medium tracking-[-0.01em]">
                    It researches and drafts
                  </h3>
                  <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                    Research trends in your niche and save promising ideas with
                    their hooks and outlines.
                  </p>
                </div>
                <div className="border-t border-foreground/75 pt-4">
                  <p className="font-mono text-[9px] uppercase tracking-[0.2em] text-primary">
                    03
                  </p>
                  <h3 className="mt-2 text-[15px] font-medium tracking-[-0.01em]">
                    Review and plan your posts
                  </h3>
                  <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                    Plan your week and approve drafts. Scheduled publishing and
                    automatic replies are still in development.
                  </p>
                </div>
              </div>
            </div>
          </section>
        </main>
        <footer className="bg-rail text-rail-foreground">
          <div className="relative overflow-hidden">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(120%_100%_at_20%_0%,hsl(var(--primary)/0.3),transparent_70%)]"
            ></div>
            <div className="relative mx-auto w-full max-w-[1120px] px-5 pb-14 pt-16 sm:px-8 sm:pb-16 sm:pt-20">
              <div className="flex flex-col items-start gap-8 lg:flex-row lg:items-end lg:justify-between">
                <div>
                  <h2 className="max-w-[22ch] text-balance font-display text-[clamp(2rem,4.6vw,3.4rem)] font-medium leading-[1] tracking-[-0.035em] text-white">
                    Post like a team of five. Sell like you mean it.
                  </h2>
                  <p className="mt-4 max-w-[46ch] text-[14px] leading-relaxed text-rail-muted">
                    Start editing today or join the waitlist for the hosted
                    creator workspace.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <a
                    className="inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 bg-primary text-primary-foreground shadow hover:bg-primary/90 h-11 rounded-full px-6 text-[13.5px]"
                    href="#waitlist"
                  >
                    Join the waitlist
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="lucide lucide-arrow-right h-4 w-4"
                    >
                      <path d="M5 12h14"></path>
                      <path d="m12 5 7 7-7 7"></path>
                    </svg>
                  </a>
                  <a
                    className="inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 h-11 rounded-full px-5 text-[13.5px] text-rail-foreground hover:bg-white/10 hover:text-white"
                    href="/login"
                  >
                    Sign in
                  </a>
                </div>
              </div>
            </div>
          </div>
          <div className="border-t border-rail-border">
            <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-3 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-8">
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-rail-muted">
                © 2026 Infinite Creator Studio
              </p>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                <a
                  className="font-mono text-[9px] uppercase tracking-[0.16em] text-rail-muted transition-colors hover:text-white"
                  href="/login"
                >
                  Sign in
                </a>
                <a
                  className="font-mono text-[9px] uppercase tracking-[0.16em] text-rail-muted transition-colors hover:text-white"
                  href="#waitlist"
                >
                  Join the waitlist
                </a>
                <a
                  className="font-mono text-[9px] uppercase tracking-[0.16em] text-rail-muted transition-colors hover:text-white"
                  href="/editor"
                >
                  Free editor
                </a>
                <a
                  className="font-mono text-[9px] uppercase tracking-[0.16em] text-rail-muted transition-colors hover:text-white"
                  href="/terms"
                >
                  Terms
                </a>
                <a
                  className="font-mono text-[9px] uppercase tracking-[0.16em] text-rail-muted transition-colors hover:text-white"
                  href="/privacy"
                >
                  Privacy
                </a>
                <a
                  className="font-mono text-[9px] uppercase tracking-[0.16em] text-rail-muted transition-colors hover:text-white"
                  href="/disclaimer"
                >
                  Disclaimer
                </a>
                <a
                  className="font-mono text-[9px] uppercase tracking-[0.16em] text-rail-muted transition-colors hover:text-white"
                  href="/data-deletion"
                >
                  Delete your data
                </a>
              </div>
            </div>
          </div>
        </footer>
      </div>
    </>
  );
}
