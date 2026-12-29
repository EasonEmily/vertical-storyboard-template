import type { Metadata } from "next";
import { isPreviewDeployment, siteConfig } from "@/lib/site-config";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { PrintButton } from "./PrintButton";
import { SixShotExample } from "./SixShotExample";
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
            <p className={styles.lead}>Plan one move in three notes, then print the blank sheet to sketch both cuts.</p>
            <div className={styles.actions} id="practice-tool">
                <div className={styles.drafts} role="group" aria-label="Three-frame action notes">
                  {["Starting position", "Move and direction", "Ending position"].map((prompt, index) => (
                    <label key={prompt}>
                      <span>Frame {index + 1}</span>
                      <textarea rows={2} aria-label={`Frame ${index + 1} action note`} placeholder={prompt} />
                    </label>
                  ))}
                </div>
                <PrintButton />
                {/* Home editor anchor is ToolFrame id="board" in components/native/Board.tsx. */}
                <a className={styles.editorLink} href="/#board">Open the storyboard editor</a>
                <a className={styles.editorLink} href="/2-frame-vertical-storyboard-template/">2 frame vertical storyboard template</a>
                <p className={styles.hint}>Print landscape on A4 or US Letter. Draft notes, navigation and this button stay off the paper.</p>
                <noscript>
                  <p className={styles.hint}>If the button is unavailable, use your browser’s print command and choose landscape A4 or US Letter.</p>
                </noscript>
            </div>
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
          <div className={`${styles.sixGuide} ${styles.continuity}`}>
            <section aria-labelledby="six-main-shots">
              <h2 id="six-main-shots">Keep three main shots, add three close-ups</h2>
              <p>
                To use a 6 frame vertical storyboard template for one continuous action, keep the three views that tell the story and cut closer wherever a small change would be hard to see. The three extra views take time out of the original action. They do not ask the performer to start the move again. In this example, Jo zips up a jacket once, from the hem to the collar.
              </p>
              <p>
                Put the camera in front of Jo and frame the jacket down to the hips. Leave room above the collar and below the hem. A vertical frame suits this move because the eye can follow the zipper all the way up without a camera tilt. Keep Jo centered on a floor mark and use the same camera position for both wide shots.
              </p>
              <h3>Start with three notes</h3>
              <p>
                If your three fields above are empty, try these short inputs. If you already have a scene in progress, leave it there and work directly in the six notes below. The two sets of notes are independent.
              </p>
              <ul className={styles.steps}>
                <li><strong>Frame 1: Reach for the red tab.</strong> Start wide. Jo’s left hand steadies the hem while the right hand comes up from the side. End on the first touch.</li>
                <li><strong>Frame 2: Pull the zipper up.</strong> Move to a medium view that includes the whole zipper. Follow the right hand from the bottom of the jacket to the collar.</li>
                <li><strong>Frame 3: Let go at the top.</strong> Return to the original wide view. Jo releases the tab and lowers the right arm. The jacket stays closed.</li>
              </ul>
              <p>
                Before the first take, engage the zipper at the bottom but leave the teeth above it open. Add a little yellow tape beside the track at waist level and blue tape higher up on the chest. Keep both pieces clear of the teeth. Use the top edge of the metal slider to judge when it reaches each mark. The red tab can swing even when the slider stands still.
              </p>
              <h3>Decide where to cut in</h3>
              <p>
                The original wide, medium and wide views become shots 1, 3 and 6. Insert shot 2 between the reach and the pull. A close-up of the fingers closing around the tab shows how Jo gets a grip. In the wide view, a hand covering the bottom of the jacket could just as easily be straightening the fabric.
              </p>
              <p>
                Keep the medium view only as far as the yellow mark. Shot 4 takes over there and follows the slider to blue. Include a little track below the moving hand so the viewer sees two rows of teeth become one. That detail tells us the fastening worked, even if the jacket is dark and the two sides look alike from a distance.
              </p>
              <p>
                For shot 5, frame the blue mark and the collar together. This time the important detail is the stop. Show the last stretch of travel and the instant the slider can go no farther. Hold the fingers in place for the cut. Saving the release for shot 6 gives the return to the wide view a visible action of its own.
              </p>
            </section>
            <section aria-labelledby="six-wide-cut">
              <h2 id="six-wide-cut">Check the cut back to the wide shot</h2>
              <p>
                Edit any of the six shot notes below. Choose a cut to read the two current notes together, starting with 5 → 6. The match cue describes the original jacket move; it is a reference for your judgment, not an automatic verdict on your wording.
              </p>
              <SixShotExample />
              <h3>Make a jump, then repair it</h3>
              <p>
                Try replacing the beginning of shot 6 with “Jo’s right hand is already at the hip.” Look at the last picture promised by shot 5 and the first picture promised by your edit. The hand has traveled the length of the jacket between pictures. Even with the slider at the correct height, the arm seems to jump because we never see the fingers open or the elbow straighten.
              </p>
              <p>
                Rewrite shot 6 as “Jo centered. Left hand pins hem. Right hand holds tab at collar, releases and drops. Zip stays shut.” Read across the cut again. Both views now meet on a closed jacket and a hand still gripping the tab. The release happens once, in the wide shot, and the downward motion belongs to the empty hand rather than the zipper.
              </p>
              <h3>Check what the close-up left out</h3>
              <p>
                Compare Jo’s shoulders in shots 1 and 6. If Jo leaned toward the lens for the inserts, return to the floor mark before filming the wide ending. The zipper should sit on the same center line, and the collar should meet the same point below the chin. Matching the hand alone will not hide a sideways step.
              </p>
              <p>
                Hand names in these notes mean Jo’s own hands. From the front, Jo’s right arm approaches from screen left. Stay on that side of the action when you move closer. Keep the left hand at the hem even when it falls outside the crop. If it lets go early, the fabric may bunch up under the slider and then appear smooth again in the wide shot.
              </p>
              <p>
                Work backward through the other joins. At 4 → 5, compare the blue tape against the top of the slider. At 3 → 4, do the same at yellow. At 2 → 3, check that the fingers have their grip but the teeth are still open above the hem. At 1 → 2, look for contact without a pinch. The slider should pass each color once, always traveling up.
              </p>
              <p>
                For a quick rehearsal, film one uninterrupted wide take first. Pause it at each proposed cut and sketch the hand and slider against the nearest mark. Use those sketches to set up the inserts. If the detail shot starts too late, record a little extra movement before the mark so you have a choice of matching pictures when you edit.
              </p>
            </section>
            <section aria-labelledby="six-board-notes">
              <h2 id="six-board-notes">Try the six notes on your board</h2>
              <p>
                <a href="/#board" target="_blank" rel="noopener">Open the storyboard editor in a new tab</a> and choose <strong>6</strong> in the frame count selector. Keep this page open beside it. The example does not transfer your edits automatically. Copy each note into the matching numbered shot on the board, adding the shot size from its label if you want that instruction in the PDF.
              </p>
              <p>
                On a narrow screen, scroll sideways through the shots to reach the later numbers. Check the number above each note before pasting. In particular, the second wide view belongs in shot 6, not shot 3 as it did in the original three-frame plan. If a pair is out of order, use the shot’s move control to shift it earlier or later.
              </p>
              <p>
                Reference pictures are optional. Use the image area under a shot’s note to choose a JPEG, PNG or WebP file. For this exercise, a still of the grip at the collar is more useful than a polished picture of the finished jacket. Put that still in shot 5 and a wider picture of the same instant in shot 6. Compare the two before you export.
              </p>
              <p>
                Choose A4 or Letter and preview the board. The PDF places six vertical 9:16 frames in two rows of three on a landscape page, with notes beside the pictures. Long notes can continue onto additional pages. Check that the action at each cut is easy to find, then use the board’s PDF download button. To keep a paper copy of just the original three blank frames and cut boxes, use Print practice sheet above instead.
              </p>
            </section>
          </div>
          <div className={`${styles.tutorial} mt-group`}>
            <p>
              This 3 frame vertical storyboard template is a cut-alignment practice sheet. It is not the blank PDF maker on the home page, and it is not that page’s café pour sample.
            </p>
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
            </section>
            <section aria-labelledby="match-heading">
              <h2 id="match-heading">How both cuts stay matched</h2>
              <figure className={styles.figure}>
                <MatchDiagram />
                <figcaption id="match-caption">
                  Lantern pass, an original example — not the café pour. Cut 1→2: shot 1 ends on the filled dot moving up-right, and shot 2 begins on that same screen spot (open ring). Cut 2→3: shot 2 ends on the higher dot, still up-right, and shot 3 begins there. The arrow does not flip. Left and right mean the camera’s left and right.
                </figcaption>
              </figure>
            </section>
            <p>
              For a two-cell 9:16 shot pair, open the <a className={styles.editorLink} href="/2-frame-vertical-storyboard-template/">2 frame vertical storyboard template</a>.
            </p>
            <p>
              When the same story jumps between two places, <a className={styles.editorLink} href="/printable-storyboard-template/">shoot together by location, then restore the story by shot number</a>.
            </p>
          </div>
          <div className={styles.sixGuide}>
            <section aria-labelledby="six-frame-heading">
              <h2 id="six-frame-heading">Plan a 6 frame vertical storyboard template in two passes</h2>
              <p>
                This three-frame practice sheet is for practicing action and picture alignment. Sketch one move across three empty 9:16 frames and mark how the picture matches at each cut. A 6 frame vertical storyboard template is a shooting script for a more complete shot sequence: six 9:16 shots, planned as two groups of three. It is not a six-frame editor, and this page does not download six frames on one sheet.
              </p>
              <p>
                Fill the sheet twice. Frames 1-3 are the first pass. Frames 4-6 are the second pass. Each group has a start action, a process, and a result. When a pass is filled, use the <a className={styles.editorLink} href="#practice-tool">free three-frame editor and download</a>: Print practice sheet, or the storyboard editor for a numbered three-frame PDF. Run that once for frames 1-3 and again for frames 4-6. The doorway paper-star example below is ready to copy into the frames and the cut boxes. It is separate from the lantern pass above.
              </p>
              <h3>Frames 1-3</h3>
              <p>First pass: draw shot 1 in frame 1, shot 2 in frame 2, and shot 3 in frame 3. Print or download this pass before you clear the sheet.</p>
              <ul className={styles.steps}>
                <li><strong>Start action, frame 1:</strong> Hands enter from the bottom of a portrait doorway shot, holding a paper star on a string. Subject anchor: the star, lower third, screen center. Motion has not started.</li>
                <li><strong>Process, frame 2:</strong> The hands lift the star toward a hook at the top center. The star crosses the center cross. Exit and entry: the hands stay in frame, and the hook is the target at the top edge. Motion direction: up.</li>
                <li><strong>Result, frame 3:</strong> The star hangs on the hook, upper third, screen center. The hands leave through the bottom. Motion stops. Write this end position down. Frame 4 has to start the star on that same screen spot.</li>
              </ul>
              <p>Cut 1→2 is start action into process. Subject anchor: star moving from the lower third to the center. Exit and entry: hands stay in, star moves toward the top hook. Motion direction: up. Cut 2→3 is process into result. Subject anchor: star at the upper third, screen center. Exit and entry: hands leave the bottom, star stays on the hook. Motion direction: up, then stop.</p>
              <h3>Frames 4-6</h3>
              <p>Second pass: clear the notes, or use a second print. Sheet frame 1 is now frame 4, sheet frame 2 is frame 5, and sheet frame 3 is frame 6. Do not add cells to this sheet.</p>
              <ul className={styles.steps}>
                <li><strong>Start action, frame 4:</strong> The same star is still at the upper third, screen center, where frame 3 ended. A second person enters from the bottom, face first, eyes aimed at the star. This is the join between the two groups.</li>
                <li><strong>Process, frame 5:</strong> That person tilts up. The star stays on the frame 3 anchor. Exit and entry: the chin rises from the lower third toward center. Motion direction: eyes traveling up.</li>
                <li><strong>Result, frame 6:</strong> The eyes meet the star near the upper third. Motion stops. That look is the end of the six-frame sequence.</li>
              </ul>
              <p>Cut 1→2 is frame 4 start action into frame 5 process. Subject anchor: star held at the matched upper-third spot while the eyes enter. Exit and entry: face enters from the bottom, star does not move. Motion direction: up. Cut 2→3 is frame 5 process into frame 6 result. Subject anchor: eyes meeting the star. Exit and entry: chin settles, star stays. Motion direction: up, then stop.</p>
              <h3>How frame 3 joins frame 4</h3>
              <p>Frame 3 ends on a still star, upper third, screen center. Frame 4 begins on that same star and that same screen position, then brings the face in from the bottom. Frames 4-6 do not hang the star again. The motion arrow stays up. Left and right stay the camera left and right, the same rule as the alignment practice above.</p>
            </section>
            <section aria-labelledby="six-frame-faq">
              <h2 id="six-frame-faq">Why can this three-frame practice sheet help you plan a six-frame vertical storyboard?</h2>
              <p>
                A six-frame vertical storyboard is the same alignment job twice. Frames 1-3 are a start action, a process, and a result. Frames 4-6 are the next start action, process, and result. This sheet already asks you to mark the subject anchor, the exit and entry, and the motion direction across two cuts, which is what each group needs. It does not edit six frames at once, and it does not download six frames as one file. Go back to the <a className={styles.editorLink} href="#practice-tool">free three-frame editor and download</a> and use it twice: edit and download frames 1-3, then edit and download frames 4-6. Print practice sheet saves this paper. Open the storyboard editor if you want a numbered three-frame PDF. Copy the end position of frame 3 into the start of the second pass.
              </p>
            </section>
          </div>
        </main>
        <SiteFooter config={siteConfig} />
      </body>
    </html>
  );
}
