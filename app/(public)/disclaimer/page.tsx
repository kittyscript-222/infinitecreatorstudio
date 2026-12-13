import Link from "next/link";
export const metadata = {
  title: "Feature availability | Infinite Creator Studio",
};
export default function Page() {
  return (
    <article>
      <div className="eyebrow blue">Feature availability</div>
      <h1>What you can use today</h1>
      <h2>Free video editing</h2>
      <p>
        <a href="/editor">Open Reel Studio</a> to assemble up to ten clips into
        a video of up to 60 seconds. You can trim, remove pauses, import
        subtitles and save an editable backup. Video formats, resolution and
        on-device AI depend on your browser and hardware.
      </p>
      <h2>Slides and scripts</h2>
      <p>
        Use <a href="/carousel">Carousel Studio</a> to write and style slides
        and download PNGs. The <a href="/prompter">teleprompter</a> lets you
        rehearse scripts and download captions based on your reading pace. Both
        tools work in your browser without an account.
      </p>
      <h2>Hosted workspace</h2>
      <p>
        <a href="/login">Invited accounts</a> can use the hosted tools. The{" "}
        <Link prefetch={false} href="/#tour">
          product tour
        </Link>{" "}
        uses sample data and previews planned features. Automated publishing,
        social replies, subscriptions and scheduled email delivery are
        unavailable for public use.
      </p>
      <h2>Results and examples</h2>
      <p>
        AI suggestions can be wrong. Check edits and captions before sharing.
        Example trend scores, performance numbers and sales scenarios are
        illustrative. They do not predict audience growth or earnings.
      </p>
    </article>
  );
}
