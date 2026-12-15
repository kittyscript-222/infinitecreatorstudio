import preview from "@/app/studio-preview.png";
import type { Metadata } from "next";

export const brand = "Infinite Creator Studio";
export const siteTitle = brand + " | AI Content Management for Creators";
export const summary =
  "Manage social media content with AI. Find trends, write in your brand voice, edit reels, create carousels, plan posts and track performance in one workspace.";
const origin = "https://www.infinitecreatorstudio.io";

export function publicPage(
  path: string,
  title: string,
  description: string,
): Metadata {
  const url = new URL(path, origin).href;
  const images = [
    {
      url: new URL(preview.src, origin).href,
      width: 1200,
      height: 630,
      alt: "Infinite Creator Studio — Research, create, plan and measure your content.",
    },
  ];
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      siteName: brand,
      url,
      title,
      description,
      images,
    },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

export function workspacePage(section: string): Metadata {
  return {
    title: section + " | " + brand,
    robots: { index: false, follow: false },
  };
}
