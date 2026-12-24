import { Worksheet } from "./Worksheet";
import styles from "./worksheet.module.css";

export function TwoFrameView() {
  return (
    <main id="main" className={styles.main} aria-labelledby="worksheet-title">
      <h1 id="worksheet-title">2 frame vertical storyboard template</h1>
      <p className={styles.lead}>
        This 2 frame vertical storyboard template is a printable two-cell 9:16 vertical shot-pair worksheet. Fill the note fields, then download an A4 or US Letter PDF without registration.
      </p>
      <ol className={styles.steps}>
        <li>Write the first shot in frame 1 and where the pair lands in frame 2. Each note sits in a 9:16 vertical frame.</li>
        <li>Download an A4 PDF or a US Letter PDF. Nothing is uploaded, and you do not need an account.</li>
      </ol>
      <nav className={styles.related} aria-label="Related sheets">
        <a href="/">Home</a>
        <a href="/3-frame-vertical-storyboard-template">3 frame vertical storyboard template</a>
      </nav>
      <Worksheet />
    </main>
  );
}
