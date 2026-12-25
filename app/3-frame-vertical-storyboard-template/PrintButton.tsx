"use client";

import styles from "./worksheet.module.css";

export function PrintButton() {
  return (
    <button type="button" className={styles.printButton} onClick={() => window.print()}>
      Print practice sheet
    </button>
  );
}
