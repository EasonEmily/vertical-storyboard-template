import type { Metadata } from "next";
import { Faq, HeroTool, Section } from "@/components/Layout";
import { Board } from "@/components/native/Board";
import { recipeStyles } from "@/components/native/recipe-styles";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { isPreviewDeployment, siteConfig } from "@/lib/site-config";
import styles from "./storyboard.module.css";
import { uiStringsFor } from "@/lib/ui-strings";

const title = "Film Storyboard Template for Two-Person Dialogue";
const path = "/two-person-dialogue-storyboard/";
const canonical = `https://verticalstoryboardtemplate.com${path}`;

export const metadata: Metadata = {
  title: `${title} — Free PDF`,
  description: "Plan a vertical dialogue scene with this free film storyboard template. Mark character positions, match eyelines across reverse shots and download a printable PDF.",
  alternates: { canonical },
  robots: isPreviewDeployment()
    ? { index: false, follow: false }
    : { index: true, follow: true },
};

const questions = [
  {
    question: "How do I plan a shot and reverse shot?",
    answer: "Start with two frames from the same conversation. In Shot 1, place the first speaker on one side of the frame and leave room in front of their face. In Shot 2, turn the camera toward the listener and note the word or pause that cues the cut. Keep both camera positions on the same side of the imaginary line between the actors.",
  },
  {
    question: "Which way should each person look?",
    answer: "Use the viewer’s left and right, not the actor’s. If Mina sits on the left and looks screen right at Leo, frame Leo on the right looking screen left at Mina. If both look screen right, they can appear to be watching someone else. Check height too: if Mina looks up at a standing Leo, he should look down toward her.",
  },
  {
    question: "How can I check the cut before filming?",
    answer: "Read the dialogue cues aloud while switching between the two frames. At the cut, check where the speaker was looking and whether the listener returns that look. For a reaction before the reply, choose three frames and give the silent beat its own shot. A rehearsal photo in each 9:16 frame can help you compare the space in front of each face.",
  },
  {
    question: "How do I print my edited scene?",
    answer: "Choose A4 or Letter and preview the board. Check the shot numbers, positions, eyelines and dialogue cues, then download the PDF. The sheet is landscape so the frames stay vertical. Longer notes continue on additional pages under the same shot number.",
  },
];

export default function TwoPersonDialogueStoryboardPage() {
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
          <HeroTool id="dialogue-storyboard" title={title} className={styles.hero}>
            <p className={styles.hint}>Enter each speaker’s position, eyeline and dialogue cue for every shot.</p>
            <Board ui={ui} mode="dialogue" notesFirst />
          </HeroTool>
          <Section id="dialogue-continuity" title="Check the cut between speakers" className={styles.guide}>
            <Faq items={questions} />
            <p>
              For a scene with different kinds of shots, use the <a href="/">vertical storyboard maker</a>. To follow a gesture across two cuts, try the <a href="/3-frame-vertical-storyboard-template/">three-frame vertical storyboard template</a>.
            </p>
          </Section>
        </main>
        <SiteFooter config={siteConfig} />
      </body>
    </html>
  );
}
