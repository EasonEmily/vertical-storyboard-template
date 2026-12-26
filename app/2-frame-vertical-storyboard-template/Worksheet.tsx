"use client";

import { useState } from "react";
import { compose, type Shot } from "@/components/native/paper";
import type { UiStrings } from "@/lib/ui-strings";
import styles from "./worksheet.module.css";

const LABELS = {
  board: "2 frame vertical storyboard template",
  page: "Page",
  shot: "Frame",
  continues: "Continues on page",
  continued: "continued",
} as UiStrings;

const FRAMES = [
  {
    id: "frame-1-note",
    label: "Frame 1",
    hint: "Starting view. Note framing, action, and what must still be visible at the cut.",
    placeholder: "Frame 1 note",
    heading: "Frame 1: Stop as the hand meets the handle",
    example: "Medium shot: The right hand reaches in from the left. Cut as the fingertips touch the end of the level door handle.",
  },
  {
    id: "frame-2-note",
    label: "Frame 2",
    hint: "Where the pair lands. Note the match, eyeline, or result.",
    placeholder: "Frame 2 note",
    heading: "Frame 2: Start on contact and turn",
    example: "Close-up: Start with the same right fingertips touching the end of the level door handle. Turn the handle down.",
  },
] as const;

const PAPERS = [
  { id: "A4" as const, label: "Download A4 PDF", file: "2-frame-vertical-storyboard-template-a4.pdf" },
  { id: "Letter" as const, label: "Download US Letter PDF", file: "2-frame-vertical-storyboard-template-us-letter.pdf" },
];

export function Worksheet() {
  const [notes, setNotes] = useState<[string, string]>(["", ""]);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [exampleStatus, setExampleStatus] = useState("");

  function applyExample() {
    if (notes[0] && notes[1]) {
      setExampleStatus("Both notes already have text. Nothing changed.");
      return;
    }

    setNotes(([first, second]) => [
      first || FRAMES[0].example,
      second || FRAMES[1].example,
    ]);
    setExampleStatus(
      notes[0] ? "Filled Frame 2 only. Your Frame 1 note is unchanged."
        : notes[1] ? "Filled Frame 1 only. Your Frame 2 note is unchanged."
        : "Added the example to both notes. You can edit them above."
    );
  }

  function setNote(index: 0 | 1, value: string) {
    setExampleStatus("");
    setNotes((current) => {
      const next: [string, string] = [current[0], current[1]];
      next[index] = value;
      return next;
    });
  }

  async function download(paper: "A4" | "Letter", filename: string) {
    setError("");
    setStatus(paper === "A4" ? "Preparing A4 PDF..." : "Preparing US Letter PDF...");
    try {
      const shots: Shot[] = [
        { id: 1, note: notes[0] },
        { id: 2, note: notes[1] },
      ];
      const { blob } = await compose(shots, LABELS, (n) => {
        setStatus(`Drawing frame ${n} of 2...`);
      }, paper);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      setStatus(paper === "A4" ? "A4 PDF downloaded." : "US Letter PDF downloaded.");
    } catch {
      setStatus("");
      setError("The PDF could not be created in this browser. Try again.");
    }
  }

  const tool = (
    <div className={styles.tool} data-sheet="2-frame-vertical-storyboard-template">
      <h2>Two-cell shot pair</h2>
      <fieldset className={styles.pair}>
        <legend>Two 9:16 frame notes</legend>
        {FRAMES.map((frame, index) => (
          <label className={styles.cell} key={frame.id} htmlFor={frame.id} data-frame={index + 1}>
            <span className={styles.frameLabel}>
              {frame.label} <span className={styles.ratio}>9:16</span>
            </span>
            <span className={styles.frame} data-aspect="9:16" data-ratio="9:16" style={{ aspectRatio: "9 / 16" }}>
              <textarea
                id={frame.id}
                name={frame.id}
                value={notes[index] ?? ""}
                placeholder={frame.placeholder}
                aria-label={`${frame.label} 9:16 note`}
                aria-describedby={`${frame.id}-hint`}
                autoComplete="off"
                onChange={(event) => setNote(index as 0 | 1, event.target.value)}
              />
            </span>
            <span className={styles.hint} id={`${frame.id}-hint`}>{frame.hint}</span>
          </label>
        ))}
      </fieldset>
      <div className={styles.actions}>
        {PAPERS.map((paper) => (
          <button
            key={paper.id}
            type="button"
            className={styles.download}
            data-paper={paper.id}
            onClick={() => {
              void download(paper.id, paper.file);
            }}
          >
            {paper.label}
          </button>
        ))}
        <p className={styles.hint}>The file is created in your browser. No account and no payment.</p>
      </div>
      <p className={styles.status} role="status">{status}</p>
      {error ? <p className={styles.error} role="alert">{error}</p> : null}
      <noscript>
        <p className={styles.hint}>PDF download needs JavaScript. No account is required once it can run.</p>
      </noscript>
    </div>
  );

  return (
    <>
      {tool}
      <div className={styles.lesson}>
        <section aria-labelledby="match-cut-title">
          <h2 id="match-cut-title">Match a cut across two shots</h2>
          <p>
            Cut from a medium shot to a close-up just as the fingers touch the door handle.
            The view changes, but the hand position and handle angle stay the same at the cut.
            The reach and turn should look like one continuous movement.
          </p>
          <button
            type="button"
            className="ss-secondary"
            aria-describedby="door-example-help"
            onClick={applyExample}
          >
            Apply door example
          </button>
          <p className={styles.hint} id="door-example-help">
            Only empty notes are filled. Your existing text stays in place, and you can edit either note above.
          </p>
          <p className={styles.status} role="status">{exampleStatus}</p>
        </section>
        {FRAMES.map((frame) => (
          <section key={frame.id} aria-labelledby={`${frame.id}-title`}>
            <h2 id={`${frame.id}-title`}>{frame.heading}</h2>
            <p>{frame.example}</p>
            <a
              href={`#${frame.id}`}
              onClick={() => document.getElementById(frame.id)?.focus({ preventScroll: true })}
            >
              Edit {frame.label} 9:16 note
            </a>
          </section>
        ))}
        <section aria-labelledby="printed-pair-title">
          <h2 id="printed-pair-title">Check the cut on the printed pair</h2>
          <p>
            Download the A4 or US Letter PDF and print it. Sketch the last instant of Frame 1
            and the first instant of Frame 2. Circle where the fingertips touch in each sketch,
            then compare the two handle angles.
          </p>
          <div className={styles.comparison}>
            <p><strong>Continuity mistake:</strong> The handle is level in Frame 1 but already halfway down in Frame 2. The first half of the turn disappears.</p>
            <p><strong>Fix:</strong> Redraw the start of Frame 2 with the handle level and the fingertips on the same spot. Add a downward arrow in Frame 2 to show the turn that follows.</p>
          </div>
          <p>
            Optional: Use the <a href="/tiktok-video-storyboard-template/">tiktok video storyboard template</a> to
            check a screenshot of your finished video for overlays that hide the hand or handle at the cut.
          </p>
        </section>
      </div>
    </>
  );
}
