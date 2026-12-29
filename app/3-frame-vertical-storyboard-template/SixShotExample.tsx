"use client";

import { useState } from "react";
import styles from "./worksheet.module.css";

const shots = [
  {
    size: "Wide",
    note: "Jo centered. Left hand pins hem. Right hand rises from side to touch red tab at hem.",
  },
  {
    size: "Close-up",
    note: "From first contact, right fingers pinch red tab. Slider stays at hem. Left hand pins hem.",
  },
  {
    size: "Medium",
    note: "Right fingers hold tab at hem. Pull slider up to yellow mark. Left hand pins hem.",
  },
  {
    size: "Close-up",
    note: "Right hand pulls slider up from yellow to blue. Teeth mesh below it. Left hand pins hem.",
  },
  {
    size: "Close-up",
    note: "Right hand pulls from blue to collar stop and holds red tab there. Left hand pins hem.",
  },
  {
    size: "Wide",
    note: "Jo centered. Left hand pins hem. Right hand holds tab at collar, releases and drops. Zip stays shut.",
  },
];

const checkpoints = [
  "The fingertips touch the tab at the hem before they close around it.",
  "The right hand already has its grip, but the slider has not left the hem.",
  "The slider reaches yellow once. The next view continues upward from yellow.",
  "The slider crosses blue without reversing. The teeth below it are closed.",
  "The slider is at the collar and the right fingers still hold the tab when the wide shot begins.",
];

export function SixShotExample() {
  const [notes, setNotes] = useState(() => shots.map((shot) => shot.note));
  const [cut, setCut] = useState(4);

  function editNote(index: number, value: string) {
    setNotes((current) => current.map((note, i) => (i === index ? value : note)));
  }

  return (
    <div className={styles.example} role="group" aria-label="Editable six-shot jacket example">
      <div className={styles.noteGrid}>
        {shots.map((shot, index) => (
          <label key={index}>
            <span>Shot {index + 1} · {shot.size}</span>
            <textarea
              rows={4}
              value={notes[index]}
              onChange={(event) => editNote(index, event.target.value)}
            />
          </label>
        ))}
      </div>
      <div className={styles.comparison}>
        <label>
          Compare notes at cut
          <select value={cut} onChange={(event) => setCut(Number(event.target.value))}>
            {checkpoints.map((_, index) => (
              <option key={index} value={index}>{index + 1} → {index + 2}</option>
            ))}
          </select>
        </label>
        <div className={styles.pair} data-clarity-mask="true">
          {[cut, cut + 1].map((index) => (
            <p key={index}>
              <strong>Shot {index + 1} · {shots[index].size}</strong>
              <span>{notes[index] || "No note yet."}</span>
            </p>
          ))}
        </div>
        <p><strong>Match in the original move:</strong> {checkpoints[cut]}</p>
      </div>
    </div>
  );
}
