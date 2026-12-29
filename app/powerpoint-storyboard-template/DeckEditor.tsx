"use client";

import { useState } from "react";
import { buildPptx, PPTX_MIME, type StorySlide } from "./pptx";
import styles from "./guide.module.css";

const FILE_NAME = "powerpoint-storyboard-template.pptx";

const EXAMPLE: readonly StorySlide[] = [
  {
    shot: 1,
    picture: "9:16 at counter height. Three cold-brew cups fill the frame, sleeves facing camera. The middle sleeve reads A. Chen. No hands. Hold one beat.",
    review: "",
  },
  {
    shot: 2,
    picture: "9:16, same three cups. A finger enters from the bottom and taps the A. Chen sleeve. Keep the other names readable. Do not cover A. Chen.",
    review: "",
  },
  {
    shot: 3,
    picture: "9:16, tight on the middle cup. Lower it into a paper bag. Keep the A. Chen sleeve facing camera. Stop while the sleeve is still above the bag.",
    review: "",
  },
  {
    shot: 4,
    picture: "9:16. The bag sits in the lower half. The barista's hand enters from screen-left, the customer's hand from screen-right. They meet on the handle. Hold after both hands let go.",
    review: "",
  },
];

const HOME_FIELD = [
  "first Notes field (home Shot 1)",
  "second Notes field (home Shot 2)",
  "third Notes field (home Shot 3)",
  "fourth Notes field (home Shot 4)",
] as const;

function pad(shot: number): string {
  return String(shot).padStart(2, "0");
}

function downloadBlob(bytes: Uint8Array, filename: string) {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  const url = URL.createObjectURL(new Blob([buffer], { type: PPTX_MIME }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function DeckEditor() {
  const [slides, setSlides] = useState<StorySlide[]>(() => EXAMPLE.map((slide) => ({ ...slide })));
  const [status, setStatus] = useState<{ where: "tool" | "handoff"; text: string }>();

  function update(shot: number, field: "picture" | "review", value: string) {
    setSlides((current) => current.map((slide) => (slide.shot === shot ? { ...slide, [field]: value } : slide)));
    setStatus(undefined);
  }

  function move(index: number, direction: -1 | 1) {
    setSlides((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = current.slice();
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
    setStatus(undefined);
  }

  function downloadPptx() {
    try {
      downloadBlob(buildPptx(slides), FILE_NAME);
      const order = slides.map((slide) => `Shot ${pad(slide.shot)}`).join(", ");
      setStatus({ where: "tool", text: `Downloaded ${FILE_NAME}. Slides follow the current page order: ${order}.` });
    } catch {
      setStatus({ where: "tool", text: "The PowerPoint file could not be created in this browser. Your edits are still on this page." });
    }
  }

  async function copyText(text: string, success: string, failure: string) {
    try {
      const clipboard = navigator.clipboard;
      if (!clipboard) throw new Error("clipboard");
      await clipboard.writeText(text);
      setStatus({ where: "handoff", text: success });
    } catch {
      setStatus({ where: "handoff", text: failure });
    }
  }

  function copyPicture(slide: StorySlide) {
    const id = pad(slide.shot);
    const field = HOME_FIELD[slide.shot - 1] ?? "matching Notes field";
    void copyText(
      slide.picture,
      `Copied Shot ${id} picture. Paste it into the ${field}. The review note was not copied.`,
      `Clipboard blocked. Copy the Shot ${id} picture from the list. Do not copy the review note.`,
    );
  }

  function copyAll() {
    const text = [...slides]
      .sort((a, b) => a.shot - b.shot)
      .map((slide) => `Shot ${pad(slide.shot)}\n${slide.picture}`)
      .join("\n\n");
    void copyText(
      text,
      "Copied confirmed pictures in shot-number order. Review notes were not included. Paste one shot at a time into its own Notes field.",
      "Clipboard blocked. Copy each picture from the list. Do not copy the review notes.",
    );
  }

  const confirmed = [...slides].sort((a, b) => a.shot - b.shot);

  return (
    <>
      <section className={styles.tool} id="powerpoint-deck" aria-label="Editable 9:16 PowerPoint storyboard" data-tool="powerpoint-storyboard" data-ratio="9:16" data-clarity-mask="true">
        <div className={styles.cards}>
          {slides.map((slide, index) => {
            const id = pad(slide.shot);
            const pictureId = `picture-${id}`;
            const reviewId = `review-${id}`;
            return (
              <article className={styles.card} key={slide.shot} data-page={index + 1} data-shot={id} data-ratio="9:16" data-picture={slide.picture} data-review={slide.review}>
                <p className={styles.meta}>
                  <span className={styles.pageNo}>Page {index + 1} of {slides.length}</span>
                  <span className={styles.shotNo}>Shot {id}</span>
                </p>
                <label className={styles.field} htmlFor={pictureId}>
                  Picture description
                  <textarea
                    id={pictureId}
                    className={styles.picture}
                    name={pictureId}
                    aria-label={`Shot ${id} picture description`}
                    rows={4}
                    value={slide.picture}
                    onChange={(event) => update(slide.shot, "picture", event.target.value)}
                  />
                </label>
                <label className={styles.field} htmlFor={reviewId}>
                  Review note, not for the camera
                  <textarea
                    id={reviewId}
                    className={styles.review}
                    name={reviewId}
                    aria-label={`Shot ${id} review note`}
                    rows={2}
                    value={slide.review}
                    placeholder="Team only, not for the camera"
                    onChange={(event) => update(slide.shot, "review", event.target.value)}
                  />
                </label>
                <div className={styles.moves}>
                  <button type="button" data-move="earlier" aria-label={`Move Shot ${id} earlier`} disabled={index === 0} onClick={() => move(index, -1)}>
                    Move earlier
                  </button>
                  <button type="button" data-move="later" aria-label={`Move Shot ${id} later`} disabled={index === slides.length - 1} onClick={() => move(index, 1)}>
                    Move later
                  </button>
                </div>
              </article>
            );
          })}
        </div>
        <div className={styles.finish}>
          <p className={styles.fileNote}>Editable .pptx, one 9:16 slide per page, in this page order. Not a PDF or a picture.</p>
          <button type="button" className={styles.download} data-tool-download="pptx" data-shipsite-export="pptx" data-slide-order={slides.map((slide) => pad(slide.shot)).join(" ")} onClick={downloadPptx}>
            Download PowerPoint
          </button>
          {status?.where === "tool" ? <p className={styles.status} role="status">{status.text}</p> : null}
        </div>
      </section>
      <section className={styles.answers} id="powerpoint-handoff" aria-labelledby="powerpoint-answer-title" data-clarity-mask="true">
        <h2 id="powerpoint-answer-title">Review in PowerPoint, then copy by shot number</h2>
        <p className={styles.lead}>The four pictures are one pickup: show the A. Chen cup, tap that sleeve, bag the cup, and hand the bag over. Page order can change. Shot numbers do not.</p>
        <h3>Annotate, reorder, and confirm in PowerPoint</h3>
        <ol className={styles.steps}>
          <li>Choose Download PowerPoint. You get a .pptx file with one 9:16 slide for each page above, in the current page order. It is not a PDF or a set of pictures. Each slide has its own text boxes, so you can keep editing them in PowerPoint.</li>
          <li>To annotate a slide, click its review text box, or use Review and then New Comment on that slide. Repeat for each slide you need to mark. Keep team notes out of the picture text box.</li>
          <li>To reorder, drag the slide thumbnail in the left pane, or open View and then Slide Sorter and drag the slide. The shot number is text on the slide. PowerPoint does not rewrite it when the slide moves. Read the number after you drop it.</li>
          <li>Confirm a picture only from the picture text box. If the camera operator can shoot from that sentence alone, it is ready. A review note or a comment is not the shooting instruction.</li>
        </ol>
        <h3>Copy confirmed pictures into the home storyboard</h3>
        <p>
          <a href="/" target="_blank" rel="noopener">Open the home storyboard in a new tab</a> and set Frames to 6. At 3 frames the fourth Notes field is hidden. Paste by shot number, not by the page order above. This page does not fill the home board for you, and it does not read the PowerPoint file back. If you change a picture in PowerPoint, copy that sentence from the slide into the matching Notes field.
        </p>
        <p>Do not paste a review note into the home board. Download the PDF from the home board and send that file to the camera operator. Name the shot you changed, for example: Shot 02 now taps the sleeve before the bag. Do not send this PowerPoint file as the shooting copy. It still holds the review notes.</p>
        <ol className={styles.handoff}>
          {confirmed.map((slide) => {
            const id = pad(slide.shot);
            const field = HOME_FIELD[slide.shot - 1] ?? "matching Notes field";
            return (
              <li className={styles.handoffItem} key={slide.shot} data-handoff-shot={id}>
                <p className={styles.handoffShot}>Shot {id}</p>
                <p>Paste into the {field}.</p>
                <p className={styles.confirmed} data-confirmed-picture={id}>{slide.picture}</p>
                <button type="button" className={styles.copy} onClick={() => copyPicture(slide)}>
                  Copy Shot {id} picture
                </button>
              </li>
            );
          })}
        </ol>
        <p>
          <button type="button" className={styles.copyAll} onClick={copyAll}>Copy all pictures by shot number</button>
        </p>
        {status?.where === "handoff" ? <p className={styles.status} role="status">{status.text}</p> : null}
        <p className={styles.related}>
          For a phone lesson you copy the same way, use the <a href="/elearning-storyboard-template/">eLearning storyboard template</a>.
        </p>
      </section>
    </>
  );
}
