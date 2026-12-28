import type { Metadata } from "next";
import { recipeStyles } from "@/components/native/recipe-styles";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { isPreviewDeployment, siteConfig } from "@/lib/site-config";
import { FramingGuide } from "./FramingGuide";
import styles from "./guide.module.css";

const title = "9:16 storyboard template";
const path = "/9-16-storyboard-template/";
const canonical = `https://verticalstoryboardtemplate.com${path}`;

export const metadata: Metadata = {
  title: "9:16 storyboard template — Split a wide scene",
  description:
    "Use one wide kitchen still to test a fixed 9:16 crop. If the pour and the reach cannot share that window, edit and copy two shots into the home storyboard.",
  alternates: { canonical },
  robots: isPreviewDeployment()
    ? { index: false, follow: false }
    : { index: true, follow: true },
};

export default function NineSixteenStoryboardTemplatePage() {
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
          <header className={styles.hero}>
            <h1 id="guide-title">{title}</h1>
            <p className={styles.hint}>Slide the 9:16 window across the same still before you keep one shot.</p>
          </header>
          <FramingGuide />
        </main>
        <SiteFooter config={siteConfig} />
      </body>
    </html>
  );
}
