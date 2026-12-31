import type { Metadata } from "next";
import { HeroTool, Points, Section } from "@/components/Layout";
import { Board } from "@/components/native/Board";
import { recipeStyles } from "@/components/native/recipe-styles";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { isPreviewDeployment, siteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";
import styles from "./storyboard.module.css";

const title = "Animation Storyboard Template";
const path = "/animation-storyboard-template/";

export const metadata: Metadata = {
  title: `${title} — Free Printable PDF`,
  description: "Edit an animation storyboard template for one continuous 9:16 shot. Plan key poses, action and holds, then download a free printable PDF with time ranges.",
  alternates: { canonical: `https://verticalstoryboardtemplate.com${path}` },
  robots: isPreviewDeployment()
    ? { index: false, follow: false }
    : { index: true, follow: true },
};

const jump = [
  {
    time: "0.00–0.50 s",
    hold: "0 s",
    pose: "Takeoff: knees bent, arms back.",
    note: "Push straight up from the center mark. Swing both arms up.",
  },
  {
    time: "0.50–0.75 s",
    hold: "0.25 s",
    pose: "Midair: knees tucked, arms wide.",
    note: "Stay still at the peak, directly above the center mark.",
  },
  {
    time: "0.75–1.25 s",
    hold: "0 s",
    pose: "Landing: feet apart, knees soft.",
    note: "Drop onto the same mark. Bend both knees to absorb the impact.",
  },
] as const;

const timingChecks = [
  {
    title: "Measure each beat",
    text: "Subtract the start time from the end time in each panel. The jump takes 0.50 seconds to rise, holds for 0.25 seconds and takes 0.50 seconds to land. At 24 frames per second, that’s 12, 6 and 12 animation frames.",
  },
  {
    title: "Check the joins",
    text: "Read each end time against the next start time. The takeoff ends at 0.50 seconds, exactly where the midair pose begins. A later start leaves a gap; an earlier one overlaps the previous beat.",
  },
  {
    title: "Count the hold once",
    text: "The hold is part of its panel’s time range. Add the three durations to get 1.25 seconds, or 30 animation frames. Check that this matches the last end time minus the first start time.",
  },
];

export default function AnimationStoryboardPage() {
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
          <HeroTool id="animation-storyboard" title={title} className={styles.hero}>
            <p className={styles.hint}>Set the timing, key pose, action and hold for each beat of one 9:16 shot.</p>
            <Board ui={{ ...ui, board: title, shot: "Frame" }} notesFirst animationExample={jump} />
          </HeroTool>
          <Section id="check-timing" title="Check the timing of one continuous shot" className={styles.guide}>
            <p>
              Each storyboard panel represents a beat of the movement, not a new camera angle. In the jump example, keep the floor line and the center mark in the same place. Leave enough headroom for the highest pose without tilting the camera.
            </p>
            <Points ordered items={timingChecks} />
          </Section>
          <Section id="adjust-hold" title="Try a longer pause in midair">
            <p>
              Change the second panel’s hold to <strong>0.50 s</strong> and its range to <strong>0.50–1.00 s</strong>. Move the landing to <strong>1.00–1.50 s</strong> so it still lasts half a second. The jump now takes 1.50 seconds, with six extra animation frames at the peak.
            </p>
            <p>
              Choose A4 or Letter and preview the board. Check the time range, hold, pose and action under each drawing before downloading the PDF. Leave the image areas empty if you want to sketch the poses on paper.
            </p>
            <p>
              For a sequence of different camera angles, use the <a href="/">vertical storyboard maker</a>. To practice matching a movement across two cuts, open the <a href="/3-frame-vertical-storyboard-template/">three-frame vertical storyboard template</a>.
            </p>
          </Section>
        </main>
        <SiteFooter config={siteConfig} />
      </body>
    </html>
  );
}
