import { Worksheet } from "./Worksheet";
import styles from "./worksheet.module.css";

export function TwoFrameView() {
  return (
    <main id="main" className={styles.main} aria-labelledby="worksheet-title">
      <h1 id="worksheet-title">2 frame vertical storyboard template</h1>
      <p className={styles.lead}>Add notes or download a blank PDF.</p>
      <Worksheet />
      <nav className={styles.related} aria-label="Related sheets">
        <a href="/">Home</a>
        <a href="/3-frame-vertical-storyboard-template">3 frame vertical storyboard template</a>
        <a href="/9-16-storyboard-template/">When turning a horizontal reference photo vertical, judge whether action on the left and the right can share one 9:16 frame</a>
      </nav>
    </main>
  );
}
