"use client";

import { useEffect } from "react";
import { mayReport } from "./shipsite-events";

const analyticsTags = {
  clarity: "zyjqkum3ut",
};

type ClarityWindow = Window & {
  clarity?: (...args: unknown[]) => void;
};

let state: "idle" | "running" | "stopped" = "idle";

function syncClarity(allowed: boolean): void {
  const w = window as ClarityWindow;
  if (!allowed || !mayReport()) {
    if (state === "running") {
      state = "stopped";
      w.clarity?.("stop");
    }
    return;
  }

  if (state === "stopped") {
    state = "running";
    w.clarity?.("start");
    return;
  }
  if (state !== "idle" || w.clarity || document.querySelector('script[src^="https://www.clarity.ms/tag/"]')) return;

  // Queue the kit's existing Clarity calls while the asynchronous tag loads.
  const queue: unknown[][] = [];
  w.clarity = Object.assign((...args: unknown[]) => { queue.push(args); }, { q: queue });
  // Aggregate measurement must not enable analytics or advertising cookies.
  w.clarity("consentv2", { ad_Storage: "denied", analytics_Storage: "denied" });
  // Mask page content, including the visitor's storyboard notes and previews.
  document.body.setAttribute("data-clarity-mask", "true");

  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.clarity.ms/tag/${analyticsTags.clarity}`;
  state = "running";
  document.head.appendChild(script);
}

export function ProductionAnalyticsTags(): null {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production" ||
        window.location.hostname !== "verticalstoryboardtemplate.com") return;

    const onConsent = (event: Event) => syncClarity((event as CustomEvent).detail === true);
    window.addEventListener("shipsite:analytics-consent", onConsent);
    syncClarity(true);
    return () => window.removeEventListener("shipsite:analytics-consent", onConsent);
  }, []);

  return null;
}
