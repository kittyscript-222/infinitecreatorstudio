import RuntimeErrors from "./runtime-errors";
import { brand, siteTitle, summary } from "@/lib/site-metadata";
import "@fontsource-variable/inter/index.css";
import "./studio-fonts.css";
import "./index-0NaOvL1X.css";
import "./style.css";
export const dynamic = "force-dynamic";
export const metadata = {
  applicationName: brand,
  title: siteTitle,
  description: summary,
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <RuntimeErrors />
      </body>
    </html>
  );
}
