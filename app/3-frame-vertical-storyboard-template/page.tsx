import type { Metadata } from "next";
import { isPreviewDeployment, siteConfig } from "@/lib/site-config";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { PrintButton } from "./PrintButton";
import styles from "./worksheet.module.css";

export const metadata: Metadata = {
  title: "3 Frame Vertical Storyboard Template — Cut Alignment Practice",
  description:
    "Practice this 3 frame vertical storyboard template for cut alignment: three blank 9:16 frames and two writing boxes for the subject anchor, exit and entry, and motion direction.",
  robots: isPreviewDeployment()
    ? { index: false, follow: false }
    : { index: true, follow: true },
};

type Pt = [number, number];

function shorten(from: Pt, to: Pt, dist: number): Pt {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.hypot(dx, dy) || 1;
  return [to[0] - (dx / len) * dist, to[1] - (dy / len) * dist];
}

function AlignmentMarks() {
  return (
    <svg className={styles.marks} viewBox="0 0 90 160" aria-hidden="true" focusable="false">
      <path d="M30 3 V157 M60 3 V157 M3 53.3 H87 M3 106.7 H87" fill="none" stroke="#3a4f4a" strokeWidth="0.75" strokeDasharray="2.4 2.2" />
      <path d="M45 2 V9 M45 151 V158 M2 80 H9 M81 80 H88" fill="none" stroke="#092f2b" strokeWidth="1.5" />
      <path d="M45 71 V89 M36 80 H54" fill="none" stroke="#092f2b" strokeWidth="1.45" />
      <circle cx="45" cy="80" r="4.2" fill="none" stroke="#092f2b" strokeWidth="1.2" />
      <circle cx="45" cy="80" r="1" fill="#092f2b" />
    </svg>
  );
}

function MatchDiagram() {
  const origins = [6, 156, 306];
  const frameW = 88;
  const frameH = 156.44;
  const frameY = 8;
  const shots: { from: Pt; to: Pt; head: Pt; hip: Pt; feet: Pt }[] = [
    { from: [30, 118], to: [50, 74], head: [24, 112], hip: [24, 128], feet: [22, 148] },
    { from: [50, 74], to: [64, 42], head: [36, 92], hip: [36, 108], feet: [34, 132] },
    { from: [64, 42], to: [76, 20], head: [46, 64], hip: [46, 80], feet: [44, 104] },
  ];
  const matches = [74, 42];

  return (
    <svg className={styles.diagram} viewBox="0 0 400 210" aria-hidden="true" focusable="false">
      <rect width="400" height="210" fill="#ffffff" />
      <defs>
        <marker id="motion" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto">
          <path d="M0 1.2 L9 5 L0 8.8 Z" fill="#005548" />
        </marker>
      </defs>
      {shots.map((shot, index) => {
        const ox = origins[index];
        const end = index < 2 ? shorten(shot.from, shot.to, 7) : shot.to;
        const place = (pt: Pt) => ({ x: ox + pt[0], y: frameY + pt[1] });
        const head = place(shot.head);
        const hip = place(shot.hip);
        const feet = place(shot.feet);
        const from = place(shot.from);
        const to = place(shot.to);
        const tip = place(end);
        return (
          <g key={index}>
            <rect x={ox} y={frameY} width={frameW} height={frameH} rx="3" fill="#ffffff" stroke="#092f2b" strokeWidth="1.8" />
            <path
              d={`M${ox + 44} ${frameY + 2} V${frameY + 9} M${ox + 44} ${frameY + frameH - 9} V${frameY + frameH - 2} M${ox + 2} ${frameY + 78} H${ox + 9} M${ox + frameW - 9} ${frameY + 78} H${ox + frameW - 2}`}
              stroke="#092f2b"
              strokeWidth="1.3"
              fill="none"
            />
            <path
              d={`M${ox + 44} ${frameY + 70} V${frameY + 86} M${ox + 36} ${frameY + 78} H${ox + 52}`}
              stroke="#48756b"
              strokeWidth="0.8"
              fill="none"
            />
            <path
              d={`M${head.x} ${head.y + 5} L${feet.x} ${feet.y} M${hip.x} ${hip.y} L${from.x} ${from.y}`}
              stroke="#092f2b"
              strokeWidth="1.7"
              fill="none"
              strokeLinecap="round"
            />
            <circle cx={head.x} cy={head.y} r="5" fill="#ffffff" stroke="#092f2b" strokeWidth="1.6" />
            {index > 0 ? (
              <circle cx={from.x} cy={from.y} r="8" fill="none" stroke="#092f2b" strokeWidth="1.3" strokeDasharray="2 1.6" />
            ) : null}
            <line x1={from.x} y1={from.y} x2={tip.x} y2={tip.y} stroke="#005548" strokeWidth="2.3" markerEnd="url(#motion)" />
            <circle cx={from.x} cy={from.y} r="4.6" fill="#ffffff" stroke="#092f2b" strokeWidth="1.5" />
            <path d={`M${from.x} ${from.y - 8} v3.2`} stroke="#092f2b" strokeWidth="1.3" />
            {index < 2 ? <circle cx={to.x} cy={to.y} r="3.3" fill="#005548" stroke="#092f2b" strokeWidth="0.7" /> : null}
            <text x={ox + frameW / 2} y={frameY + frameH + 15} textAnchor="middle" fontSize="12" fontWeight="700" fill="#092f2b" fontFamily="Arial, sans-serif">
              Shot {index + 1}
            </text>
          </g>
        );
      })}
      {matches.map((relY, index) => {
        const y = frameY + relY;
        const x1 = origins[index] + frameW;
        const x2 = origins[index + 1];
        const labelX = (x1 + x2) / 2;
        return (
          <g key={relY}>
            <line x1={x1} y1={y} x2={x2} y2={y} stroke="#092f2b" strokeWidth="1.4" strokeDasharray="3 2" />
            <text x={labelX} y={116} textAnchor="middle" fontSize="11" fontWeight="700" fill="#092f2b" fontFamily="Arial, sans-serif">
              {index === 0 ? "Cut 1→2" : "Cut 2→3"}
            </text>
            <text x={labelX} y={130} textAnchor="middle" fontSize="9" fill="#005548" fontFamily="Arial, sans-serif">
              same position
            </text>
            <text x={labelX} y={142} textAnchor="middle" fontSize="9" fill="#005548" fontFamily="Arial, sans-serif">
              up-right
            </text>
          </g>
        );
      })}
      <text x="200" y="202" textAnchor="middle" fontSize="9" fill="#092f2b" fontFamily="Arial, sans-serif">
        Dashed line = same screen position. Solid arrow = motion direction.
      </text>
    </svg>
  );
}

function CutBox({ id, cut, title, between }: { id: string; cut: string; title: string; between: string }) {
  return (
    <section className={styles.cut} id={id} aria-labelledby={`${id}-title`} data-cut={cut}>
      <h3 id={`${id}-title`}>{title}</h3>
      <p className={styles.between}>{between}</p>
      <div className={styles.fields}>
        {["Subject anchor", "Exit and entry", "Motion direction"].map((label) => (
          <div className={styles.field} key={label}>
            <span>{label}</span>
            <span className={styles.rule} />
          </div>
        ))}
      </div>
    </section>
  );
}

export default function PracticePage() {
  return (
    <html lang="en">
      <head>
        <link rel="canonical" href="https://verticalstoryboardtemplate.com/3-frame-vertical-storyboard-template/" />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;700&family=Figtree:wght@700;900&display=swap" />
        <style>{"@page{size:landscape;margin:6mm}"}</style>
      </head>
      <body data-practice-sheet="">
        <SiteHeader config={siteConfig} currentPath="/3-frame-vertical-storyboard-template/" />
        <main id="main" className={styles.main} aria-labelledby="practice-title">
          <div className={styles.tutorial}>
            <h1 id="practice-title">3 Frame Vertical Storyboard Template</h1>
            <p className={styles.lead}>
              This 3 frame vertical storyboard template is a cut-alignment practice sheet. Sketch one continuous action in three empty 9:16 frames, then write how the subject crosses cut 1→2 and cut 2→3. It is not the blank PDF maker on the home page, and it is not that page’s café pour sample.
            </p>
            <p>
              For a two-cell 9:16 shot pair, open the <a className={styles.editorLink} href="/2-frame-vertical-storyboard-template/">2 frame vertical storyboard template</a>.
            </p>
            <section aria-labelledby="match-heading">
              <h2 id="match-heading">How both cuts stay matched</h2>
              <figure className={styles.figure}>
                <MatchDiagram />
                <figcaption id="match-caption">
                  Lantern pass, an original example — not the café pour. Cut 1→2: shot 1 ends on the filled dot moving up-right, and shot 2 begins on that same screen spot (open ring). Cut 2→3: shot 2 ends on the higher dot, still up-right, and shot 3 begins there. The arrow does not flip. Left and right mean the camera’s left and right.
                </figcaption>
              </figure>
            </section>
            <section aria-labelledby="use-heading">
              <h2 id="use-heading">Use this sheet on its own</h2>
              <ol className={styles.steps}>
                <li>Pick one subject and one move that continues through all three frames. Sketch only what the camera sees inside each 9:16 frame. Screen left and screen right mean the camera’s left and right.</li>
                <li>The cross is the subject anchor, edge ticks mark the middle of each side, and dashed lines divide the frame into thirds. Copy the subject’s screen position from the end of frame 1 to the start of frame 2, and keep the motion arrow pointing the same way. That is cut 1→2.</li>
                <li>Repeat from frame 2 into frame 3 for cut 2→3. Do not flip direction unless the action really turns around.</li>
                <li>
                  In each cut box, write the subject anchor, where the subject exits and enters, and the motion direction. Print landscape on A4 or US Letter and draw in pencil. For a numbered PDF,{" "}
                  <a className={styles.editorLink} href="/#board">open the storyboard editor</a>
                  {" " }instead. This sheet does not replace that file.
                </li>
              </ol>
              <div className={styles.actions}>
                <PrintButton />
                {/* Home editor anchor is ToolFrame id="board" in components/native/Board.tsx. */}
                <a className={styles.editorLink} href="/#board">Open the storyboard editor</a>
                <a className={styles.editorLink} href="/2-frame-vertical-storyboard-template/">2 frame vertical storyboard template</a>
                <p className={styles.hint}>Print landscape on A4 or US Letter. Navigation and this button stay off the paper.</p>
                <noscript>
                  <p className={styles.hint}>If the button is unavailable, use your browser’s print command and choose landscape A4 or US Letter.</p>
                </noscript>
              </div>
            </section>
          </div>
          <article className={styles.sheet} id="practice-sheet" aria-labelledby="sheet-title">
            <div className={styles.sheetHead}>
              <h2 id="sheet-title">Practice sheet</h2>
              <p>3 frame vertical storyboard template for matching both cuts. Not the home-page blank PDF.</p>
            </div>
            <div className={styles.frames}>
              {[1, 2, 3].map((n) => (
                <figure className={styles.frame} key={n} data-shot={n}>
                  <figcaption className={styles.frameLabel}>
                    Frame {n} <span className={styles.ratio}>9:16</span>
                  </figcaption>
                  <div className={styles.canvas} data-ratio="9:16" style={{ aspectRatio: "9 / 16" }}>
                    <span className={styles.srOnly}>Blank 9:16 drawing area for frame {n}, with center, third, and edge alignment marks.</span>
                    <AlignmentMarks />
                  </div>
                </figure>
              ))}
            </div>
            <div className={styles.cuts}>
              <CutBox id="cut-12" cut="1-2" title="Cut 1 → 2" between="Frame 1 into frame 2" />
              <CutBox id="cut-23" cut="2-3" title="Cut 2 → 3" between="Frame 2 into frame 3" />
            </div>
            <p className={styles.legend}>
              Thick cross: subject anchor. Edge ticks: midpoints for exit and entry. Dashed lines: thirds. Keep the motion arrow’s direction across the cut. Left and right are the camera’s.
            </p>
          </article>
        </main>
        <SiteFooter config={siteConfig} />
      </body>
    </html>
  );
}
