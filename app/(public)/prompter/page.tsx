import Script from "./script";

export const metadata = {
  title: "Free online teleprompter | Infinite Creator Studio",
  description:
    "Rehearse a script with adjustable timing and mirrored text, then download timed captions in your browser.",
  alternates: { canonical: "https://www.infinitecreatorstudio.io/prompter" },
};

export default function Page() {
  return (
    <>
      <div className="public-intro">
        <div className="eyebrow blue">Free recording tool</div>
        <h1>Teleprompter</h1>
        <p>
          Paste your script or open a text file. Rehearse before you record.
          Your words stay in this tab.
        </p>
      </div>
      <div className="public-workbench">
        <Script />
        <section className="public-guide">
          <div className="eyebrow">Reading guide</div>
          <h3>Keep your place</h3>
          <p>
            Each new line begins a cue. Use Time my reading to tap through the
            lines at your own pace. The reader shows your current line and what
            comes next. Choose Mirror if you read through a reflection.
          </p>
          <h3>From script to video</h3>
          <p>
            Record with your camera while you read. For a reel, aim for 60
            seconds or less. Import the SRT or WebVTT file under Speech captions
            in{" "}
            <a href="/editor" className="blue">
              Reel Studio
            </a>
            .
          </p>
        </section>
      </div>
      <noscript>Enable JavaScript to rehearse your script.</noscript>
    </>
  );
}
