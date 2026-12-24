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
  },
  {
    id: "frame-2-note",
    label: "Frame 2",
    hint: "Where the pair lands. Note the match, eyeline, or result.",
    placeholder: "Frame 2 note",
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

  function setNote(index: 0 | 1, value: string) {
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

  return (
    <div className={styles.tool} data-sheet="2-frame-vertical-storyboard-template">
      <h2>Two-cell shot pair</h2>
      <fieldset className={styles.pair}>
        <legend>Two 9:16 frame notes</legend>
        {FRAMES.map((frame, index) => (
          <label className={styles.cell} key={frame.id} htmlFor={frame.id} data-frame={index + 1}>
            <span className={styles.frameLabel}>
              {frame.label} <span className={styles.ratio}>9:16</span>
            </span>
            <span className={styles.hint}>{frame.hint}</span>
            <span className={styles.frame} data-aspect="9:16" data-ratio="9:16" style={{ aspectRatio: "9 / 16" }}>
              <textarea
                id={frame.id}
                name={frame.id}
                value={notes[index] ?? ""}
                placeholder={frame.placeholder}
                aria-label={`${frame.label} 9:16 note`}
                autoComplete="off"
                onChange={(event) => setNote(index as 0 | 1, event.target.value)}
              />
            </span>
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
}
