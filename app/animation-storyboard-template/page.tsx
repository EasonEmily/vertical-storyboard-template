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
const canonical = `https://verticalstoryboardtemplate.com${path}`;

export const metadata: Metadata = {
  title: `${title} — Free Printable PDF`,
  description: "Plan key poses, actions and holds in one 9:16 shot with this animation storyboard template. Edit each time range and download a free printable PDF.",
  alternates: { canonical },
  robots: isPreviewDeployment()
    ? { index: false, follow: false }
    : { index: true, follow: true },
};

const fields = [
  { name: "time", label: "Time range", placeholder: "0.00–0.40 s" },
  { name: "hold", label: "Hold duration", placeholder: "0.00 s" },
  { name: "pose", label: "Key pose", placeholder: "Describe the pose", rows: 2 },
  { name: "notes", label: "Action", placeholder: "What moves, and how?", rows: 2 },
];

const jump = [
  {
    time: "0.00–0.40 s",
    hold: "0.00 s",
    pose: "Low crouch, arms back.",
    notes: "Take off from the center mark. Swing both arms up and push off with both feet.",
  },
  {
    time: "0.40–0.60 s",
    hold: "0.20 s",
    pose: "Knees tucked, arms wide.",
    notes: "Hold still in midair at the top of the jump, directly above the mark.",
  },
  {
    time: "0.60–1.00 s",
    hold: "0.00 s",
    pose: "Feet together, knees bent.",
    notes: "Drop straight down. Land on the same mark and bend the knees to absorb the impact.",
  },
];

function JumpExample() {
  return (
    <div className={styles.exampleIntro}>
      <svg className={styles.strip} viewBox="0 0 292 162" aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
        {[1, 101, 201].map((x) => (
          <g key={x} transform={`translate(${x} 1)`}>
            <rect width="90" height="160" rx="4" fill="#fff" stroke="#092f2b" strokeWidth="2" />
            <path d="M8 142H82M45 138V146" stroke="#48756b" strokeWidth="2" />
            <path d="M45 10V134" stroke="#b4d8cc" strokeWidth="1.5" strokeDasharray="3 5" />
          </g>
        ))}
        <g stroke="#092f2b" strokeWidth="5">
          <circle cx="52" cy="92" r="8" fill="#95ebca" />
          <path d="M49 101L39 120L55 126L46 141H55M39 120L30 127L39 141H45M47 105L32 111L19 104M47 105L35 97L23 94" />
          <circle cx="146" cy="31" r="8" fill="#95ebca" />
          <path d="M146 40V64L161 54L159 74H166M146 64L131 54L133 74H126M146 45L128 42L114 34M146 45L164 42L178 34" />
          <circle cx="246" cy="83" r="8" fill="#95ebca" />
          <path d="M246 92V116L260 125L250 141H258M246 116L232 125L242 141H246M246 97L229 106L216 103M246 97L263 106L276 103" />
        </g>
        <g stroke="#005548" strokeWidth="3">
          <path d="M71 95V52M64 60L71 52L78 60M141 92V106M151 92V106M271 39V77M264 69L271 77L278 69" />
        </g>
      </svg>
      <div>
        <h2>One jump, three poses</h2>
        <p>Take off, hold in midair, then land on the same floor mark. Keep the camera fixed and the character centered in all three 9:16 frames.</p>
      </div>
    </div>
  );
}

const timingChecks = [
  {
    title: "Measure each beat",
    text: "Subtract the start time from the end time in each panel. In the jump example, takeoff lasts 0.40 s, the midair hold lasts 0.20 s and landing lasts 0.40 s.",
  },
  {
    title: "Match the boundaries",
    text: "Each panel should start where the previous one ends. The jumper reaches the top at 0.40 s and starts falling at 0.60 s. Give the pause its own time range rather than leaving a gap.",
  },
  {
    title: "Count the hold once",
    text: "The hold is already inside the middle panel. Add 0.40 + 0.20 + 0.40 for a total of 1.00 s. At 25 frames per second, that is 25 animation frames, including five held frames.",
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
            <p className={styles.hint}>Set the timing, poses and holds for one fixed 9:16 shot.</p>
            <Board
              ui={{ ...ui, board: title, shot: "Frame" }}
              noteTemplate={{
                fields,
                example: {
                  frames: jump,
                  preview: <JumpExample />,
                  label: "Load jump example",
                  confirm: "Switch to three frames and replace the text in frames 1–3 with the jump example? Your images and any later frames will be kept. You can undo this change.",
                },
              }}
            />
          </HeroTool>
          <Section id="check-animation-timing" title="How to check your animation timing" className={styles.guide}>
            <Points ordered items={timingChecks} />
            <p>
              <strong>Try a longer pause.</strong> At 25 fps, two extra frames add 0.08 s. Change the middle range to 0.40–0.68 s and its hold to 0.28 s. Move the landing to 0.68–1.08 s to keep its speed unchanged.
            </p>
            <p>
              Preview the board and read each time range beside its pose and action. Choose A4 or Letter, then download the PDF to print your revised timing notes alongside the upright drawing spaces.
            </p>
            <p>
              Planning several camera angles? Start with the <a href="/">vertical storyboard maker</a>. To match a movement across cuts, use the <a href="/3-frame-vertical-storyboard-template/">three-frame vertical storyboard template</a>.
            </p>
          </Section>
        </main>
        <SiteFooter config={siteConfig} />
      </body>
    </html>
  );
}
