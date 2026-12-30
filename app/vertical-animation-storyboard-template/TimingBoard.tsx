"use client";

import { useState, type FormEvent } from "react";
import { compose, type Shot } from "@/components/native/paper";
import { uiStringsFor } from "@/lib/ui-strings";
import styles from "./storyboard.module.css";

type Frame = { action: string; pause: string };
type Paper = "A4" | "Letter";

const labels = {
  ...uiStringsFor("en"),
  board: "Vertical Animation Storyboard",
  shot: "Frame",
};

const prompts = [
  "Starting pose",
  "What changes first?",
  "Describe the motion",
  "Turning point",
  "How does it slow down?",
  "Final pose",
];

const jump = [
  { action: "The ball rests on the floor.", pause: "0.25", y: 125, rx: 15, ry: 15 },
  { action: "It squashes down before the jump.", pause: "0.15", y: 131, rx: 22, ry: 9 },
  { action: "It stretches upward as it leaves the floor.", pause: "0", y: 86, rx: 11, ry: 20 },
  { action: "It hangs at the top of the jump.", pause: "0.1", y: 27, rx: 15, ry: 15 },
  { action: "It stretches again as it falls.", pause: "0", y: 83, rx: 11, ry: 20 },
  { action: "It flattens against the floor on landing.", pause: "0.35", y: 131, rx: 22, ry: 9 },
];

function JumpSketch({ index }: { index: number }) {
  const { y, rx, ry } = jump[index];
  return (
    <svg className={styles.sketch} viewBox="0 0 90 160" aria-hidden="true" focusable="false">
      <rect x="1" y="1" width="88" height="158" rx="4" fill="#f6faf8" stroke="#7b9d91" strokeWidth="1.5" />
      <path d="M12 141H78" stroke="#466b61" strokeWidth="2" strokeLinecap="round" />
      <ellipse cx="45" cy="139" rx={y < 100 ? 10 : 20} ry="3" fill="#bddbd1" />
      {index === 2 && <path d="M39 112v14m12-14v9" stroke="#005548" strokeWidth="2" strokeLinecap="round" />}
      {index === 4 && <path d="M39 56V42m12 14V47" stroke="#005548" strokeWidth="2" strokeLinecap="round" />}
      <ellipse cx="45" cy={y} rx={rx} ry={ry} fill="#ffbb78" stroke="#092f2b" strokeWidth="2.5" />
      <ellipse cx={45 - rx * 0.32} cy={y - ry * 0.35} rx={rx * 0.26} ry={ry * 0.17} fill="#fff1d8" />
    </svg>
  );
}

export function TimingBoard({ example = false }: { example?: boolean }) {
  const [frames, setFrames] = useState<Frame[]>(() => example
    ? jump.map(({ action, pause }) => ({ action, pause }))
    : prompts.map(() => ({ action: "", pause: "0.25" })));
  const [paper, setPaper] = useState<Paper>("A4");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const prefix = example ? "jump" : "animation";
  const times = frames.map(({ pause }) => Number(pause));
  const valid = frames.every(({ pause }, i) => pause !== "" && Number.isFinite(times[i]) && times[i] >= 0 && times[i] <= 3600);
  const longest = valid ? Math.max(...times) : 0;
  const total = times.reduce((sum, time) => sum + time, 0);

  function edit(index: number, field: keyof Frame, value: string) {
    setFrames((current) => current.map((frame, i) => i === index ? { ...frame, [field]: value } : frame));
    setStatus("");
    setError("");
  }

  async function download(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !valid) return;
    setBusy(true);
    setError("");
    setStatus("Preparing your PDF…");
    try {
      // Use the site's paginated paper renderer; notes are plain text, never HTML.
      const shots: Shot[] = frames.map(({ action, pause }, index) => ({
        id: index + 1,
        note: `Pause: ${pause} s\nAction: ${action}`,
      }));
      const { blob } = await compose(shots, labels, (n) => {
        setStatus(`Preparing frame ${n} of 6…`);
      }, paper);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `vertical-animation-storyboard${example ? "-example" : ""}-${paper === "A4" ? "a4" : "us-letter"}.pdf`;
      document.body.appendChild(link);
      try {
        link.click();
      } finally {
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      }
      setStatus("Your PDF is ready to print.");
    } catch {
      setStatus("");
      setError("The PDF could not be created. Your edits are still here. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={styles.board} aria-label={example ? "Editable six-frame jump example" : "Six-frame animation editor"} onSubmit={download}>
      <div className={styles.grid}>
        {frames.map((frame, index) => {
          const id = `${prefix}-frame-${index + 1}`;
          const name = `${example ? "Example frame" : "Frame"} ${index + 1}`;
          return (
            <div className={styles.frame} key={id} data-frame={index + 1}>
              <label className={styles.sheet} htmlFor={`${id}-action`}>
                <span className={styles.frameTitle}>Frame {index + 1}</span>
                {example && <JumpSketch index={index} />}
                <textarea
                  id={`${id}-action`}
                  aria-label={`${name} action`}
                  rows={example ? 5 : 4}
                  placeholder={prompts[index]}
                  value={frame.action}
                  readOnly={busy}
                  autoComplete="off"
                  onChange={(event) => edit(index, "action", event.target.value)}
                />
              </label>
              <label className={styles.pause} htmlFor={`${id}-pause`}>
                <span>Pause (s)</span>
                <input
                  id={`${id}-pause`}
                  aria-label={`${name} pause in seconds`}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="3600"
                  step="any"
                  required
                  value={frame.pause}
                  readOnly={busy}
                  onChange={(event) => edit(index, "pause", event.target.value)}
                />
              </label>
              <div className={styles.track} aria-hidden="true">
                <span style={{ width: `${longest > 0 ? times[index] / longest * 100 : 0}%` }} />
              </div>
            </div>
          );
        })}
      </div>
      <div className={styles.controls}>
        <output className={styles.total} aria-live="polite">
          {valid ? <>Total pause: <strong>{Number(total.toFixed(6))} s</strong></> : "Enter a pause from 0 to 3,600 seconds for each frame."}
        </output>
        <label className={styles.paper}>
          Paper
          <select value={paper} disabled={busy} onChange={(event) => {
            setPaper(event.target.value === "Letter" ? "Letter" : "A4");
            setStatus("");
            setError("");
          }}>
            <option value="A4">A4</option>
            <option value="Letter">US Letter</option>
          </select>
        </label>
        <button type="submit" className={styles.download} disabled={busy}>
          {busy ? "Preparing PDF…" : example ? "Download example PDF" : "Download printable PDF"}
        </button>
      </div>
      <p role="status" className={styles.status}>{status}</p>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <noscript>Enable JavaScript to compare pauses and download your storyboard.</noscript>
    </form>
  );
}
