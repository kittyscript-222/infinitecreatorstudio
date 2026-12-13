import QuickCut from "../../(studio)/quick-cut";
import { HardDrive, Captions, MonitorPlay } from "lucide-react";
export const metadata = {
  title: "Free online video editor | Reel Studio",
  description:
    "Trim video, remove pauses, edit captions and export short videos in your browser. No account or file upload required.",
  alternates: { canonical: "https://www.infinitecreatorstudio.io/editor" },
};
export default function Editor() {
  return (
    <>
      <div className="public-intro">
        <div className="eyebrow blue">Free video editor</div>
        <h1>Reel Studio</h1>
        <p>
          Turn your clips into a short video. Edit and export right here in your
          browser, without signing in.
        </p>
      </div>
      <div className="public-workbench">
        <QuickCut
          userId="guest"
          workspace="local"
          cloudScenes={false}
          transcription={false}
          guest
        />
        <section className="public-guide" aria-label="Editor guide">
          <div className="eyebrow">Editing guide</div>
          <h3>
            <HardDrive /> Keep your files local
          </h3>
          <p>
            Choose up to ten clips. The editor makes a first cut of up to 60
            seconds. Drag shots to reorder them or choose file order.
          </p>
          <h3>
            <Captions /> Clean up speech
          </h3>
          <p>
            Trim pauses, paste a transcript or import subtitles. Automatic
            captions need a compatible browser with an installed audio model.
          </p>
          <h3>
            <MonitorPlay /> Check the export
          </h3>
          <p>
            Preview the cut before rendering. For HD or 4K, use a current
            desktop browser with enough memory. Try WebM if MP4 is unavailable.
          </p>
          <a href="/privacy" className="blue">
            How your files stay private →
          </a>
        </section>
      </div>
      <noscript>Enable JavaScript to edit video in your browser.</noscript>
    </>
  );
}
