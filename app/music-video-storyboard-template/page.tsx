import type { Metadata } from "next";
import { Faq, HeroTool, Points, Section } from "@/components/Layout";
import { Board } from "@/components/native/Board";
import { recipeStyles } from "@/components/native/recipe-styles";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { isPreviewDeployment, siteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";
import styles from "./storyboard.module.css";

const title = "Music Video Storyboard Template";
const path = "/music-video-storyboard-template/";
const canonical = `https://verticalstoryboardtemplate.com${path}`;

export const metadata: Metadata = {
  title: `${title} — Free Printable PDF`,
  description: "Edit a music video storyboard template with beat times, performance cues and cuts in 9:16 frames. Download a free A4 or US Letter PDF for your shoot.",
  alternates: { canonical },
  robots: isPreviewDeployment()
    ? { index: false, follow: false }
    : { index: true, follow: true },
};

const musicNotes = [
  "Verse · Beat 1\nIn 00:14 · Kick\n9:16 wide shot\nWalk to the mic.\nCut 00:16",
  "Chorus · Beat 1\nIn 00:16 · Crash\n9:16 close-up\nSing the hook.\nCut 00:17.5",
  "Chorus · Beat 4\nIn 00:17.5 · Snare\n9:16 wide shot\nStep back.\nCut 00:20",
];

const steps = [
  {
    title: "Mark the downbeat",
    text: "Loop the last line of the verse and the start of the chorus. Count four beats at a time and write the track time beside the first beat of each shot. In this example, the chorus starts at 00:16.",
  },
  {
    title: "Match the action to the cut",
    text: "Give each 9:16 frame one visible action. Start wide for the walk to the mic, then cut close for the first lyric. At 120 BPM, beat four lands 1.5 seconds after beat one, so the step back starts at 00:17.5.",
  },
  {
    title: "Put the shots in filming order",
    text: "Film both wide shots before moving the camera in for the close-up. Use Move to group the two wide shots together. Keep the track times in the notes so the editor can put the performance back in sync.",
  },
];

export default function MusicVideoStoryboardPage() {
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
          <HeroTool id="music-storyboard" title={title} className={styles.hero}>
            <p className={styles.hint}>Edit the beat cues, actions and cuts in each shot.</p>
            <Board ui={ui} initialNotes={musicNotes} />
          </HeroTool>
          <Section id="shooting-order" title="From song sections to shooting order" className={styles.guide}>
            <Points ordered items={steps} />
            <p>
              Start from scratch in the <a href="/">vertical storyboard maker</a>, or use the <a href="/3-frame-vertical-storyboard-template/">three-frame vertical storyboard template</a> to check where a movement lands across two cuts.
            </p>
          </Section>
          <Section id="music-video-questions" title="Timing and printing questions">
            <Faq items={[
              {
                question: "Should I cut on every beat?",
                answer: "No. Hold a shot through a lyric or a gesture when the audience needs time to see it. Choose a drum hit, a new phrase or a change in movement for the next cut, then match the next shot’s In time to that cut.",
              },
              {
                question: "How do I print my revised shooting plan?",
                answer: "Choose A4 or Letter, then preview the board. Check the shot numbers, In times and cuts before choosing Print. You can also download the PDF. The sheet is landscape so the individual 9:16 frames stay upright.",
              },
            ]} />
          </Section>
        </main>
        <SiteFooter config={siteConfig} />
      </body>
    </html>
  );
}
