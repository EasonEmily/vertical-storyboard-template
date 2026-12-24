import type { Metadata } from "next";
import { isPreviewDeployment, siteConfig } from "@/lib/site-config";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { TwoFrameView } from "./TwoFrameView";

export const metadata: Metadata = {
  title: "2 frame vertical storyboard template",
  description:
    "A printable 2 frame vertical storyboard template with two 9:16 frames, note fields, and A4 or US Letter PDF download. No account required.",
  robots: isPreviewDeployment()
    ? { index: false, follow: false }
    : { index: true, follow: true },
};

export default function TwoFrameVerticalStoryboardTemplatePage() {
  return (
    <html lang="en">
      <head>
        <title>2 frame vertical storyboard template</title>
        <meta
          name="description"
          content="A printable 2 frame vertical storyboard template with two 9:16 frames, note fields, and A4 or US Letter PDF download. No account required."
        />
        <link rel="canonical" href="https://verticalstoryboardtemplate.com/2-frame-vertical-storyboard-template/" />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;700&family=Figtree:wght@700;900&display=swap"
        />
      </head>
      <body>
        <SiteHeader config={siteConfig} currentPath="/2-frame-vertical-storyboard-template/" />
        <TwoFrameView />
        <SiteFooter config={siteConfig} />
      </body>
    </html>
  );
}
