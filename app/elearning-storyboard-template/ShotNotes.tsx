"use client";

import { useState } from "react";
import styles from "./guide.module.css";

const shots = [
  {
    title: "Show the choice",
    screen: "Clock",
    time: "",
    note: "9:16: Frame the phone upright with both Stopwatch and Timer visible in Clock.\nAction: Ask, “Which one counts down a minute?” Pause so viewers can read both tabs.",
  },
  {
    title: "Spot the mistake",
    screen: "Stopwatch",
    time: "00:00",
    note: "9:16: Keep the digits and both tabs in view.\nAction: Tap Stopwatch by mistake. It counts up from zero, with no way to set one minute. Tap Timer instead.",
  },
  {
    title: "Prove it’s running",
    screen: "Timer",
    time: "00:58",
    note: "9:16: Center the digits with Start below them.\nAction: Set Timer to one minute and tap Start. Lift your finger. Hold on the time left without a cut: 01:00 → 00:59 → 00:58.",
  },
];

function PhoneSketch({ screen, time }: { screen: string; time: string }) {
  return (
    <svg className={styles.phone} viewBox="0 0 90 160" aria-hidden="true" focusable="false" data-ratio="9:16">
      <rect x="1.5" y="1.5" width="87" height="157" rx="12" fill="#fff" stroke="#092f2b" strokeWidth="3" />
      <path d="M35 9h20" stroke="#092f2b" strokeWidth="3" strokeLinecap="round" />
      <g fill="#092f2b" fontFamily="Arial, sans-serif" fontWeight="700" textAnchor="middle">
        <text x="45" y="29" fontSize="12">{screen}</text>
        <circle cx="45" cy="65" r="26" fill="#e2f6ee" stroke="#005548" strokeWidth="2" />
        {time ? (
          <text x="45" y="70" fontSize="15">{time}</text>
        ) : (
          <path d="M45 47v18l13 7" fill="none" stroke="#005548" strokeWidth="3" strokeLinecap="round" />
        )}
        {["Stopwatch", "Timer"].map((tab, index) => (
          <g key={tab} transform={`translate(9 ${101 + index * 25})`}>
            <rect width="72" height="21" rx="5" fill={screen === tab ? "#005548" : "#e2f6ee"} />
            <text x="36" y="14.5" fontSize="11" fill={screen === tab ? "#fff" : "#092f2b"}>{tab}</text>
          </g>
        ))}
      </g>
    </svg>
  );
}

export function ShotNotes() {
  const [notes, setNotes] = useState(() => shots.map((shot) => shot.note));
  const [status, setStatus] = useState<{ index: number; message: string }>();

  async function copyNote(index: number) {
    const text = notes[index];
    try {
      await navigator.clipboard.writeText(text);
      setStatus({ index, message: `Copied. Paste into Shot ${index + 1}.` });
    } catch {
      const field = document.getElementById(`shot-${index + 1}-note`);
      if (field instanceof HTMLTextAreaElement) {
        field.focus();
        field.select();
      }
      setStatus({ index, message: "Clipboard access was blocked. Copy the selected note manually." });
    }
  }

  return (
    <section className={`ss-tool ${styles.editor}`} aria-label="Three editable phone tutorial shots" data-clarity-mask="true">
      <div className={styles.shots}>
        {shots.map((shot, index) => {
          const number = index + 1;
          const id = `shot-${number}-note`;
          return (
            <article className={styles.shot} key={id} data-shot={number} aria-labelledby={`shot-${number}-title`}>
              <div className={styles.heading}>
                <PhoneSketch screen={shot.screen} time={shot.time} />
                <h2 id={`shot-${number}-title`}>
                  <span>Shot {number}</span>
                  {shot.title}
                </h2>
              </div>
              <label className={styles.field} htmlFor={id}>
                9:16 framing and action
                <textarea
                  id={id}
                  name={id}
                  aria-label={`Shot ${number} note — 9:16 framing and action`}
                  rows={8}
                  value={notes[index]}
                  onChange={(event) => {
                    const value = event.target.value;
                    setStatus(undefined);
                    setNotes((current) => current.map((note, i) => i === index ? value : note));
                  }}
                />
              </label>
              <button type="button" className={styles.copy} disabled={!notes[index]} onClick={() => void copyNote(index)}>
                Copy Shot {number} note
              </button>
              <p className={styles.status} role="status">{status?.index === index ? status.message : ""}</p>
            </article>
          );
        })}
      </div>
    </section>
  );
}
