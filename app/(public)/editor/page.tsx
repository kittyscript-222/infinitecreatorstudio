import { publicPage } from "@/lib/site-metadata";
import QuickCut from "../../(studio)/quick-cut";
import { HardDrive, Captions, MonitorPlay } from "lucide-react";
export const metadata = publicPage(
  "/editor",
  "Free Reel Studio Video Editor | Infinite Creator Studio",
  "Trim video, remove pauses, edit captions and export short videos in your browser. No account or file upload required.",
);
export default function Editor() {
  return (
    <>
      <div style={{ minWidth: 0 }}>
        <QuickCut
          userId="guest"
          workspace="local"
          cloudScenes={false}
          transcription={false}
          guest
        />
        <details style={{ marginBottom: 28 }}>
          <summary>Editing guide</summary>
          <section className="public-guide" aria-label="Editor guide">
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
              desktop browser with enough memory. Try WebM if MP4 is
              unavailable.
            </p>
            <a href="/privacy" className="blue">
              How your files stay private →
            </a>
          </section>
        </details>
      </div>
      <noscript>Enable JavaScript to edit video in your browser.</noscript>
    </>
  );
}
