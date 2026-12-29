import type { Metadata } from "next";
import { recipeStyles } from "@/components/native/recipe-styles";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { isPreviewDeployment, siteConfig } from "@/lib/site-config";
import { DeckEditor } from "./DeckEditor";
import styles from "./guide.module.css";

const title = "PowerPoint Storyboard Template";
const path = "/powerpoint-storyboard-template/";
const canonical = `https://verticalstoryboardtemplate.com${path}`;
const description = "Edit a PowerPoint storyboard template for a vertical pickup: change each 9:16 picture, add a review note, reorder slides, and keep the shot number. Download a real PowerPoint file, then copy confirmed pictures into the home storyboard.";

export const metadata: Metadata = {
  title: `${title} — Annotate and reorder 9:16 shots`,
  description,
  alternates: { canonical },
  robots: isPreviewDeployment()
    ? { index: false, follow: false }
    : { index: true, follow: true },
};

export default function PowerpointStoryboardTemplatePage() {
  return (
    <html lang="en">
      <head>
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {(siteConfig.fontLinks ?? []).map((href) => <link key={href} rel="stylesheet" href={href} />)}
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;700&family=Figtree:wght@700;900&display=swap" />
        <style data-shipsite-sheet="recipe">{recipeStyles}</style>
      </head>
      <body className={styles.page} data-composition="native-authored">
        <SiteHeader config={siteConfig} currentPath={path} />
        <main id="main" className={styles.main} aria-labelledby="guide-title">
          <h1 id="guide-title" className={styles.title}>{title}</h1>
          <p className={styles.hint}>Edit the picture, reorder the page, and keep the shot number.</p>
          <DeckEditor />
        </main>
        <SiteFooter config={siteConfig} />
      </body>
    </html>
  );
}
