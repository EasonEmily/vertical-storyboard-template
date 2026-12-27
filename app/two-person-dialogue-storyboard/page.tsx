import type { Metadata } from "next";
import { Faq, HeroTool, Points, Section } from "@/components/Layout";
import { Board, type DialogueCue } from "@/components/native/Board";
import { recipeStyles } from "@/components/native/recipe-styles";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { isPreviewDeployment, siteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";
import styles from "./storyboard.module.css";

const title = "Film Storyboard Template for Two-Person Dialogue";
const path = "/two-person-dialogue-storyboard/";
const canonical = `https://verticalstoryboardtemplate.com${path}`;

export const metadata: Metadata = {
  title: `${title} — Free Printable PDF`,
  description: "Use this film storyboard template to place both people, aim their gaze for the reverse, add each line, and download a free printable PDF before the shoot.",
  alternates: { canonical },
  robots: isPreviewDeployment()
    ? { index: false, follow: false }
    : { index: true, follow: true },
};

const reverseExample: readonly DialogueCue[] = [
  {
    position: "Alex sits on screen left at the cafe table.",
    gaze: "Looks toward screen right, the same direction as the reverse.",
    line: "Alex: Did you lock the gate?",
  },
  {
    position: "Blair sits on screen right, across from Alex.",
    gaze: "Looks toward screen right, the same direction as the reverse.",
    line: "Blair: I thought you had the key.",
  },
];

const exampleHint = "Editable example: both people look toward screen right. Change the gazes so one person looks toward screen right and the other looks toward screen left.";

const steps = [
  {
    title: "Place each person",
    text: "Write where they stand in this same scene. Screen left and screen right mean camera left and camera right.",
  },
  {
    title: "Aim the gaze",
    text: "The loaded reverse is wrong: both people look toward screen right. For them to look at each other, one looks toward screen right and the other looks toward screen left.",
  },
  {
    title: "Add the line",
    text: "Put the spoken line on that shot so the crew knows who talks in which frame.",
  },
  {
    title: "Download the current fields",
    text: "Choose A4 or Letter, then download. The printable uses the position, gaze, and dialogue in the fields now, not the original example.",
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
      <body className={styles.page} data-composition="native-authored" data-dialogue-page="">
        <SiteHeader config={siteConfig} currentPath={path} />
        <main id="main">
          <HeroTool id="dialogue-storyboard" title={title} className={styles.hero}>
            <p className={styles.hint}>Edit position, gaze, and dialogue for each shot.</p>
            <Board ui={ui} mode="dialogue" dialogueExample={reverseExample} exampleHint={exampleHint} />
          </HeroTool>
          <Section id="reverse-eyeline" title="Make the reverse shots meet" className={styles.guide}>
            <p>
              This film storyboard template opens on an editable reverse of one cafe scene. {reverseExample[0].position} {reverseExample[1].position} Both gaze fields start as "{reverseExample[0].gaze}" They look the same way, not at each other. Change the gazes so one person looks toward screen right and the other looks toward screen left. Positions and dialogue stay unless you edit them. The download reads the fields as they are now.
            </p>
            <Points ordered items={steps} />
            <p>
              A reverse connects when shot 2 is the person shot 1 is looking at, in the same scene, and the eyelines answer each other. If the camera crosses the line between them, both screen directions flip and the cut will not match. Say left and right from the camera.
            </p>
            <p>
              For a blank board, start on the <a href="/">home page</a>. To line up three empty 9:16 frames, open the <a href="/3-frame-vertical-storyboard-template/">three-frame vertical storyboard template</a>.
            </p>
          </Section>
          <Section id="dialogue-answers" title="Eyelines, continuity, and the printable">
            <Faq items={[
              {
                question: "Do these reverse shots connect?",
                answer: "Not yet. Shot 2 should show the person shot 1 is looking at. In the example both people look toward screen right, so the eyelines do not meet. The reverse connects when the second look answers the first.",
              },
              {
                question: "Which way should they look?",
                answer: "One person looks toward screen right and the other looks toward screen left. That is how they look at each other from the camera. If both look toward the same side, change one gaze and leave the other edits in place.",
              },
              {
                question: "How do I get the corrected sheet?",
                answer: "Edit character position, gaze direction, and dialogue on each shot. Choose A4 or Letter, then use the download button. The PDF is built from the current fields, not from the original example. Read both shots before you roll.",
              },
            ]} />
          </Section>
        </main>
        <SiteFooter config={siteConfig} />
      </body>
    </html>
  );
}
