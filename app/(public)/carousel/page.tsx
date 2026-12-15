import { publicPage } from "@/lib/site-metadata";
import Designer from "./designer";
export const metadata = publicPage(
  "/carousel",
  "Free carousel maker | Infinite Creator Studio",
  "Turn an idea into a carousel. Edit text and colors, add a photo and download your slides as PNG files, all in your browser.",
);
export default function Page() {
  return (
    <>
      <div className="public-intro">
        <div className="eyebrow blue">Free carousel maker</div>
        <h1>Carousel Studio</h1>
        <p>
          Make a set of 2 to 10 slides. Edit the example or start fresh. Your
          writing and photos stay on this device.
        </p>
      </div>
      <Designer />
      <noscript>Enable JavaScript to edit slides in your browser.</noscript>
    </>
  );
}
