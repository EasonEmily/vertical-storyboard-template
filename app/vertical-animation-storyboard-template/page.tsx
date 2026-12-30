import type { Metadata } from "next";
import { Faq, HeroTool, Section } from "@/components/Layout";
import { recipeStyles } from "@/components/native/recipe-styles";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { isPreviewDeployment, siteConfig } from "@/lib/site-config";
import { TimingBoard } from "./TimingBoard";
import styles from "./storyboard.module.css";

const title = "Vertical Animation Storyboard Template";
const path = "/vertical-animation-storyboard-template/";
const canonical = `https://verticalstoryboardtemplate.com${path}`;

export const metadata: Metadata = {
  title: `${title} — Six Frames & Printable PDF`,
  description: "Plan one animated move in six vertical 9:16 frames. Edit each action and pause in seconds, compare the timing and download a printable A4 or US Letter storyboard.",
  alternates: { canonical },
  robots: isPreviewDeployment()
    ? { index: false, follow: false }
    : { index: true, follow: true },
};

export default function AnimationStoryboardPage() {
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
            <p className={styles.hint}>Break one move into six actions and set each pause in seconds.</p>
            <TimingBoard />
          </HeroTool>
          <Section id="jump-example" title="Editable example: one ball jump" className={styles.example}>
            <p>
              The ball squashes, springs up and lands in the same spot. Try changing the pause at the top of the jump from 0.1 to 0.3 seconds, then shorten the landing by 0.2 seconds. The total stays the same, but the ball hangs in the air longer.
            </p>
            <TimingBoard example />
          </Section>
          <Section id="check-the-rhythm" title="Check the rhythm of one move">
            <p>
              Read the six actions in order and tap once for each new pose. Wait for the pause you wrote before moving on. The bars under the time fields compare each pause with the longest one on that board.
            </p>
            <p>
              In a 9:16 frame, leave room above the starting pose for the highest point of the move. Sketch the floor at the same height in every frame so you can tell whether the ball lands where it started.
            </p>
            <p>
              For a simpler start, middle and end, use the <a href="/3-frame-vertical-storyboard-template/">three-frame vertical storyboard template</a>. To add reference pictures, open the <a href="/">vertical storyboard maker</a>.
            </p>
          </Section>
          <Section id="animation-questions" title="Timing and printing questions">
            <Faq items={[
              {
                question: "What does a pause of 0 seconds mean?",
                answer: "Move straight through that pose without holding it. A pause of 0.25 seconds holds the pose for a quarter of a second, or six frames at 24 frames per second.",
              },
              {
                question: "Is the total pause time the length of my animation?",
                answer: "No. It adds the six holds only. Allow extra time for the movement between poses when you build the animation.",
              },
              {
                question: "Can I change the example without losing my own storyboard?",
                answer: "Yes. The two boards are independent. Edit the actions and pauses below the jump sketches, then choose Download example PDF to save that version. The sketches show the original jump and do not change with your notes.",
              },
              {
                question: "How do I print my storyboard?",
                answer: "Choose A4 or US Letter on the board you want, then download its PDF. Open the file and print in landscape orientation. Each numbered 9:16 drawing space has its action and pause beside it. Long notes can continue onto another page.",
              },
            ]} />
          </Section>
        </main>
        <SiteFooter config={siteConfig} />
      </body>
    </html>
  );
}
