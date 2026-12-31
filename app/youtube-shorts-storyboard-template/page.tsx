import type { Metadata } from "next";
import { Faq, HeroTool, Section } from "@/components/Layout";
import { Board } from "@/components/native/Board";
import { recipeStyles } from "@/components/native/recipe-styles";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { isPreviewDeployment, siteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";
import styles from "./storyboard.module.css";

const title = "YouTube Shorts Storyboard Template";
const path = "/youtube-shorts-storyboard-template/";
const canonical = `https://verticalstoryboardtemplate.com${path}`;
const description = "Use this YouTube Shorts storyboard template to plan a 15-second tutorial that works on mute. Edit three shots, captions and notes, then download your shooting script.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical },
  openGraph: { title, description, url: canonical, type: "website" },
  robots: isPreviewDeployment()
    ? { index: false, follow: false }
    : { index: true, follow: true },
};

const cableExample = [
  {
    time: "0–4 s",
    action: "Unplug the phone and let go. Show the charging cable sliding off the desk.",
    caption: "The cable keeps slipping.",
  },
  {
    time: "4–11 s",
    action: "Cut close. Stick a cable clip to the desk edge and press the cord into its slot just below the plug.",
    caption: "Stick on a clip. Snap in the cord.",
  },
  {
    time: "11–15 s",
    action: "Return to the first angle. Unplug the phone again and let go. Hold on the plug resting in the clip.",
    caption: "Now it stays within reach.",
  },
] as const;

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
        <main id="main" className={styles.page}>
          <HeroTool id="shorts-storyboard" title={title} className={styles.hero}>
            <p className={styles.hint}>Edit each shot’s timing, action and caption, then download your shooting script.</p>
            <Board ui={ui} notesFirst shortsExample={cableExample} />
          </HeroTool>

          <Section id="cable-example" title="Before and after: keep a charging cable within reach" className={styles.guide}>
            <p>
              Set your camera upright in 9:16 and frame the phone, the desk edge and the space below it. Mark the camera position and the phone’s resting spot with tape so you can repeat the opening shot.
            </p>
            <p>
              <strong>Before · 0–4 seconds.</strong> Unplug the phone and release the cable. Keep filming until the plug drops out of reach. A close-up of tangled cords alone would not show why you need the clip.
            </p>
            <p>
              <strong>The fix · 4–11 seconds.</strong> Move closer so the viewer can see where the clip sticks and how the cord fits into the slot. Lift your fingers away before the cut to reveal the connection.
            </p>
            <p>
              <strong>After · 11–15 seconds.</strong> Return to the marked camera position and repeat the same unplugging motion. This time the plug stays on the desk. Leave your hand out of frame for the last second so the viewer can see that the clip is holding it.
            </p>
          </Section>

          <Section id="silent-review" title="Check the tutorial with the sound off">
            <ol className={styles.steps}>
              <li><strong>Watch once at normal speed.</strong> Mute the video and hide the captions. Can you see what went wrong, what the hand did and what changed?</li>
              <li><strong>Replay the middle shot.</strong> Check that your fingers do not hide the slot when the cable goes in. If the step is unclear, move closer or give it another second.</li>
              <li><strong>Turn the captions back on.</strong> Preview the vertical video on a phone. Read each line before the cut and keep the text clear of the clip, the lower description area and the controls on the right.</li>
              <li><strong>Compare the first and last shots.</strong> The phone and desk edge should line up. Ask someone watching on mute to explain the fix without seeing your notes.</li>
            </ol>
          </Section>

          <Section id="shorts-questions" title="YouTube Shorts storyboard questions">
            <Faq items={[
              {
                question: "Do all three shots need to be five seconds long?",
                answer: "No. The example gives four seconds to the problem, seven to the hands-on step and four to the result. If the action needs more time, shorten the opening or ending and update both sides of each cut so the times stay continuous.",
              },
              {
                question: "What goes in the action field instead of the caption?",
                answer: "Write what the camera should show in the action field, including the movement and framing. Use the caption for the few words the viewer needs on screen. Keep reminders about props, camera marks and extra takes in Shooting notes.",
              },
              {
                question: "Can I use the template for a different tutorial?",
                answer: "Yes. Replace the cable example with your own problem, one visible action and a result you can demonstrate from the original angle. Use Reset for a blank board or load the 15-second example again below the editor.",
              },
              {
                question: "What does the shooting script download include?",
                answer: "The plain-text file includes the current time, on-screen action and caption for each of the three shots, followed by your shooting notes. Download a new copy after making changes. The editor creates the file in your browser without an account.",
              },
            ]} />
            <p>
              For a printable PDF with reference images, open the <a href="/">vertical storyboard maker</a>. To sketch matching camera positions across two cuts, use the <a href="/3-frame-vertical-storyboard-template/">3 frame vertical storyboard template</a>.
            </p>
          </Section>
        </main>
        <SiteFooter config={siteConfig} />
      </body>
    </html>
  );
}
