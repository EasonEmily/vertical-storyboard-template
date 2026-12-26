import type { Metadata } from "next";
import { HeroTool, Points, Section } from "@/components/Layout";
import { Board } from "@/components/native/Board";
import { recipeStyles } from "@/components/native/recipe-styles";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { isPreviewDeployment, siteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";
import styles from "./storyboard.module.css";

const title = "TikTok Video Storyboard Template";
const path = "/tiktok-video-storyboard-template/";
const canonical = `https://verticalstoryboardtemplate.com${path}`;

export const metadata: Metadata = {
  title: `${title} — Free Printable PDF`,
  description: "Use this free TikTok video storyboard template to mark what the interface covers, plan new positions and share a before-and-after PDF with your editor.",
  alternates: { canonical },
  robots: isPreviewDeployment()
    ? { index: false, follow: false }
    : { index: true, follow: true },
};

const steps = [
  {
    title: "Capture what’s covered",
    text: "Open your draft in TikTok’s post preview with your post text in place. Pause at the overlap and take a screenshot with the interface visible. Add it to the matching shot and note the time and obstruction in “Before.”",
  },
  {
    title: "Choose a new position",
    text: "In “Move to,” describe the change using a visible reference. Lift the caption above the account name, shift the product label toward the center or move a pointing hand to the left of the Like button.",
  },
  {
    title: "Recheck the revised shot",
    text: "Make the edit, then reopen the revised video in TikTok’s post preview. Play the whole shot through the cut. In “After,” record what stays visible and the exact time of any remaining overlap.",
  },
  {
    title: "Send the comparison to your editor",
    text: "Keep the original screenshot beside each shot’s notes. Choose A4 or Letter and preview the board. Check the screenshot, obstruction, new position and recheck result for each shot, then download the PDF or print it for your editor.",
  },
];

export default function TikTokVideoStoryboardPage() {
  const ui = uiStringsFor(siteConfig.language);
  return (
    <html lang="en">
      <head>
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {(siteConfig.fontLinks ?? []).map((href) => <link key={href} rel="stylesheet" href={href} />)}
        <style data-shipsite-sheet="recipe">{recipeStyles}</style>
      </head>
      <body className={styles.page} data-composition="native-authored">
        <SiteHeader config={siteConfig} currentPath={path} />
        <main id="main">
          <HeroTool id="tiktok-storyboard" title={title} className={styles.hero}>
            <p className={styles.hint}>Add a post preview screenshot and note what’s hidden.</p>
            <Board ui={ui} mode="tiktok" />
          </HeroTool>
          <Section id="post-preview-review" title="How to check each shot in TikTok’s post preview" className={styles.guide}>
            <Points ordered items={steps} />
            <p>
              <strong>Can I rely on a fixed safe zone?</strong> A guide can help you frame a shot, but it cannot show exactly where your post text and TikTok’s controls will appear. Use the actual post preview to check the revised cut before signing off.
            </p>
            <p>
              To try the workflow, choose <strong>Load 2-shot example</strong> above. Replace the illustrated previews with your own screenshots and edit the notes for each shot.
            </p>
            <p>
              Planning a new shoot? Start with the <a href="/">vertical storyboard maker</a>, or use the <a href="/music-video-storyboard-template/">music video storyboard template</a> to time your shots to the beat.
            </p>
          </Section>
        </main>
        <SiteFooter config={siteConfig} />
      </body>
    </html>
  );
}
