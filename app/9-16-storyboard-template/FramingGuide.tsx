"use client";

import { useMemo, useState } from "react";
import styles from "./guide.module.css";

const SOURCE = {
  src: "/images/9-16-storyboard-template/kitchen-counter-wide.svg",
  width: 1600,
  height: 900,
  alt: "Wide kitchen counter: a barista pours at the left while a customer reaches for a pastry at the right.",
} as const;

const ACTIONS = {
  pour: { label: "Left pour", x: 150, width: 250 },
  reach: { label: "Right reach", x: 1160, width: 250 },
} as const;

const CROP_HEIGHT = SOURCE.height;
const CROP_WIDTH = Math.round((CROP_HEIGHT * 9) / 16);
const CROP_MAX = SOURCE.width - CROP_WIDTH;
const CENTER_X = Math.round((SOURCE.width - CROP_WIDTH) / 2);

const SHOTS = [
  {
    id: "shot-1-note",
    label: "Shot 1",
    note: "9:16 fixed camera, left window. Counter height. Keep the cup, the stream, and the pitcher inside the 9:16 edges. The pastry hand is outside this shot.",
  },
  {
    id: "shot-2-note",
    label: "Shot 2",
    note: "9:16 same camera height, right window. Keep the hand, the pastry, and the napkin inside the 9:16 edges. Do not pan back to the pour.",
  },
] as const;

function holds(cropX: number, action: { x: number; width: number }) {
  return action.x >= cropX && action.x + action.width <= cropX + CROP_WIDTH;
}

export function FramingGuide() {
  const [cropX, setCropX] = useState(CENTER_X);
  const [notes, setNotes] = useState<[string, string]>([SHOTS[0].note, SHOTS[1].note]);
  const [copyStatus, setCopyStatus] = useState("");

  const pourInside = holds(cropX, ACTIONS.pour);
  const reachInside = holds(cropX, ACTIONS.reach);
  const bothInside = pourInside && reachInside;
  const windowStyle = useMemo(() => ({
    left: `${(cropX / SOURCE.width) * 100}%`,
    width: `${(CROP_WIDTH / SOURCE.width) * 100}%`,
  }), [cropX]);
  const cropStyle = useMemo(() => ({
    width: `${(SOURCE.width / CROP_WIDTH) * 100}%`,
    height: "auto",
    maxWidth: "none",
    transform: `translateX(-${(cropX / SOURCE.width) * 100}%)`,
  }), [cropX]);

  async function copyNotes() {
    const text = notes.map((note, index) => `${SHOTS[index].label} note\n${note}`).join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus("Copied both shot notes. On the home board, set Frames to 2 and paste each note into its shot.");
    } catch {
      setCopyStatus("Clipboard copy was blocked. Select the notes below and copy them yourself.");
    }
  }

  return (
    <article className={styles.example}>
      <section className={styles.block} aria-labelledby="same-still">
        <h2 id="same-still">Test both actions on one still</h2>
        <label className={styles.slider} htmlFor="crop-x">
          Move the fixed 9:16 window
          <input
            id="crop-x"
            name="crop-x"
            type="range"
            min={0}
            max={CROP_MAX}
            value={cropX}
            aria-valuemin={0}
            aria-valuemax={CROP_MAX}
            aria-valuenow={cropX}
            aria-describedby="crop-reading"
            onChange={(event) => setCropX(Number(event.target.value))}
          />
        </label>
        <p id="crop-reading" className={styles.reading} role="status">
          Window x {cropX}–{cropX + CROP_WIDTH}. Left pour {pourInside ? "inside" : "cut off"}. Right reach {reachInside ? "inside" : "cut off"}.
        </p>
        <figure className={styles.figure}>
          <div className={styles.stage}>
            <img src={SOURCE.src} width={SOURCE.width} height={SOURCE.height} alt={SOURCE.alt} />
            <div className={styles.window} style={windowStyle} aria-hidden="true" />
            <span className={styles.mark} style={{ left: "9.375%", width: "15.625%" }}>Pour</span>
            <span className={styles.mark} style={{ left: "72.5%", width: "15.625%" }}>Reach</span>
          </div>
          <figcaption>Same source. The outlined window is the 9:16 crop you are testing.</figcaption>
        </figure>
      </section>

      <section className={styles.block} aria-labelledby="crop-preview">
        <h2 id="crop-preview">9:16 preview from that same crop</h2>
        <div className={styles.preview} data-ratio="9:16">
          <img src={SOURCE.src} alt="" style={cropStyle} />
        </div>
        <p>
          {bothInside
            ? "This window holds both marked actions, so the fixed camera can stay on one shot."
            : "This window drops at least one marked action. With the camera fixed and the set staying 1600 pixels wide, no 506-pixel window can cover x 150 and x 1410 at once."}
        </p>
      </section>

      <section className={styles.block} aria-labelledby="two-shot-notes">
        <h2 id="two-shot-notes">Two editable notes for the home board</h2>
        <p>
          The home tool stores one note per shot, plus an optional image. These two notes match that note field. Edit them here, then copy them. This page does not save or import them for you.
        </p>
        <div className={styles.notes}>
          {SHOTS.map((shot, index) => (
            <label className={styles.noteField} key={shot.id} htmlFor={shot.id}>
              <span>{shot.label} note</span>
              <textarea
                id={shot.id}
                name={shot.id}
                rows={6}
                value={notes[index]}
                aria-label={`${shot.label} note`}
                onChange={(event) => {
                  const value = event.target.value;
                  setCopyStatus("");
                  setNotes((current) => {
                    const next: [string, string] = [current[0], current[1]];
                    next[index] = value;
                    return next;
                  });
                }}
              />
            </label>
          ))}
        </div>
        <div className={styles.actions}>
          <button type="button" className={styles.copy} onClick={() => { void copyNotes(); }}>
            Copy both shot notes
          </button>
          <a className={styles.toolLink} href="/#board">Open the home storyboard tool</a>
        </div>
        <p className={styles.status} role="status">{copyStatus}</p>
        <p>
          On the home page, choose 2 in Frames, paste Shot 1 into the first Notes field and Shot 2 into the second, then add your own stills if you have them. The board stays in your browser.
        </p>
        <p>
          Filming a phone tutorial? Use the <a href="/elearning-storyboard-template/" target="_blank" rel="noopener">eLearning storyboard template</a> to plan three shots that show a mistaken tap on Stopwatch, the switch to Timer and the countdown that proves it worked. The guide opens in a new tab so you can keep editing these notes.
        </p>
      </section>

      <section className={styles.block} aria-labelledby="when-to-split">
        <h2 id="when-to-split">Keep one shot or split into two</h2>
        <ul className={styles.rules}>
          <li>Keep one shot when both action ranges sit fully inside the same 9:16 window, or when you can move the subject or camera before rolling so they do.</li>
          <li>Split into two shots when the camera position, lens, and set edges are fixed and either action crosses a 9:16 edge.</li>
        </ul>
        <p>
          The original still is 1600 by 900. The pour spans x 150–400. The reach spans x 1160–1410. A 9:16 crop of the same height is 506 pixels wide, so one fixed window can cover only 506 of the 1600 horizontal pixels.
        </p>
        <p>
          Here the gap from the end of the pour to the start of the reach is 760 pixels, wider than the 506-pixel window. Sliding the window only chooses which action survives. It cannot save both.
        </p>
      </section>
    </article>
  );
}
