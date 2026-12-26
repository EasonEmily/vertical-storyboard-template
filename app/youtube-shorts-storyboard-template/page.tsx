import type { Metadata } from "next";
import { Faq, HeroTool, Points, Section } from "@/components/Layout";
import { Board } from "@/components/native/Board";
import { recipeStyles } from "@/components/native/recipe-styles";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { isPreviewDeployment, siteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";
import styles from "./shorts.module.css";

const title = "YouTube Shorts Storyboard Template";
const path = "/youtube-shorts-storyboard-template/";
const canonical = `https://verticalstoryboardtemplate.com${path}`;

export const metadata: Metadata = {
  title,
  description: "Use this YouTube Shorts storyboard template to plan a 15-second tutorial that works on mute. Edit three shots, captions and notes, then download your shooting script.",
  alternates: { canonical },
  robots: isPreviewDeployment()
    ? { index: false, follow: false }
    : { index: true, follow: true },
};

const cableExample = {
  title: "YouTube Shorts shooting script · 9:16",
  exampleLabel: "Load 15-second example",
  shots: [
    {
      label: "Problem",
      time: "0–4s",
      action: "Unplug the phone. Let the loose charging cable slip off the desk.",
      caption: "Charger on the floor again?",
    },
    {
      label: "Action",
      time: "4–11s",
      action: "Stick a cable clip to the desk edge. Press the cable into its slot.",
      caption: "Snap the cable into a clip.",
    },
    {
      label: "Result",
      time: "11–15s",
      action: "From the same angle, unplug again. Hold on the plug resting in the clip.",
      caption: "The plug stays within reach.",
    },
  ],
  notes: "Lock the camera in 9:16. Mark the phone’s position with tape and keep the desk edge in view.",
} as const;

const muteChecks = [
  {
    title: "Watch once without sound",
    text: "Play the whole Short at normal speed on a phone. Can you spot the falling cable before the first cut? If not, move closer to the edge of the desk.",
  },
  {
    title: "Check the fix",
    text: "Pause as the cable enters the slot. Make sure your fingers, the caption and the Shorts controls leave the clip visible.",
  },
  {
    title: "Compare the two unplugging shots",
    text: "Show the muted video to someone who hasn’t seen the plan. Ask where the plug ends up and why. If they miss the difference, hold the last frame longer.",
  },
];

export default function YouTubeShortsStoryboardPage() {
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
      <body data-composition="native-authored">
        <SiteHeader config={siteConfig} currentPath={path} />
        <main id="main">
          <HeroTool id="shorts-storyboard" title={title} className={styles.hero}>
            <p className={styles.hint}>Edit the timing, action and caption for each shot of this 15-second tutorial.</p>
            <Board ui={ui} script={cableExample} />
          </HeroTool>
          <Section id="before-and-after" title="Before and after: a charging cable that stays put" className={styles.guide}>
            <p>
              <strong>Before:</strong> Film the phone at the edge of the desk from above. Unplug it and let the cable fall out of frame. Leave the camera in place while you attach the clip and tuck the cable into it.
            </p>
            <p>
              <strong>After:</strong> Put the phone back on its mark and repeat the same movement. This time the plug stops at the clip. Keep your hand out of frame for the last second so viewers can see what changed.
            </p>
          </Section>
          <Section id="mute-check" title="How to check your Short on mute">
            <Points ordered items={muteChecks} />
          </Section>
          <Section id="shorts-questions" title="Questions about planning a Short">
            <Faq items={[
              {
                question: "Do the three shots need equal time?",
                answer: "No. The example uses four seconds to show the problem, seven for the fix and four for the result. If the action takes longer, change both sides of the cut so the next shot starts when the previous one ends.",
              },
              {
                question: "What should I put in the captions?",
                answer: "Write one short line per shot. Name the problem, give the instruction, then point out the result. Keep each line readable without pausing and away from the detail you’re demonstrating.",
              },
              {
                question: "What does the download include?",
                answer: "The text file contains the current time range, visual action and caption for each shot, followed by your shooting notes. Download it again after making changes. You can open it on your phone while filming.",
              },
            ]} />
            <p>
              Start a blank board in the <a href="/">vertical storyboard maker</a>, or practice matching both cuts with the <a href="/3-frame-vertical-storyboard-template/">3-frame vertical storyboard template</a>.
            </p>
          </Section>
        </main>
        <SiteFooter config={siteConfig} />
      </body>
    </html>
  );
}
