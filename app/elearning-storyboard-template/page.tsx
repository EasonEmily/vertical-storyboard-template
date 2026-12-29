import type { Metadata } from "next";
import { HeroTool, Section } from "@/components/Layout";
import { recipeStyles } from "@/components/native/recipe-styles";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { isPreviewDeployment, siteConfig } from "@/lib/site-config";
import { ShotNotes } from "./ShotNotes";
import styles from "./guide.module.css";

const title = "eLearning Storyboard Template";
const path = "/elearning-storyboard-template/";
const canonical = `https://verticalstoryboardtemplate.com${path}`;

export const metadata: Metadata = {
  title: `${title} — A Phone Timer Tutorial in 3 Shots`,
  description: "Edit this eLearning storyboard template for a 9:16 phone tutorial. Show the wrong tap, switch from Stopwatch to Timer and prove the countdown is running.",
  alternates: { canonical },
  robots: isPreviewDeployment()
    ? { index: false, follow: false }
    : { index: true, follow: true },
};

export default function ElearningStoryboardPage() {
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
          <HeroTool id="elearning-storyboard" title={title} className={styles.hero}>
            <p className={styles.hint}>Edit and copy three shots that show why a one-minute countdown needs Timer, not Stopwatch.</p>
            <ShotNotes />
            <div className={styles.transfer}>
              <p>
                <a href="/" target="_blank" rel="noopener">Open the home storyboard in a new tab</a> and set <strong>Frames to 3</strong>.
              </p>
              <p>
                Copy Shot 1 here and paste it into the first Notes field on the home board. Repeat for Shot 2 and Shot 3, one at a time, in order. Keep this tab open while you work. Nothing is imported or replaced automatically.
              </p>
            </div>
          </HeroTool>
          <Section id="show-the-correction" title="How do I make the mistake clear?" className={styles.guide}>
            <p>
              The first shot gives the learner a reason to choose: they need an alert in one minute. Let them read both tab names before you tap. In the second shot, pause on the zeroed Stopwatch display. There’s a Start button, but nowhere to enter one minute. Keep the switch to Timer in the same shot so the learner can follow the correction.
            </p>
            <p>
              <strong>What proves it worked?</strong> A still showing 01:00 could be a timer waiting to start. Keep recording through 00:59 and 00:58 without a cut. Play the clip back with the sound off: the shrinking time should tell the story on its own.
            </p>
            <p>
              To adapt this eLearning storyboard template to another phone lesson, replace the goal, the clue that reveals the wrong choice and the visible change that confirms success. If a close-up cuts off a control you need, use the <a href="/9-16-storyboard-template/">9:16 storyboard template</a> to check what fits in one vertical frame.
            </p>
          </Section>
        </main>
        <SiteFooter config={siteConfig} />
      </body>
    </html>
  );
}
