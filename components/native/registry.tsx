import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import Home from "./Home";
import About from "./About";
import Contact from "./Contact";
import Cookies from "./Cookies";
import Pricing from "./Pricing";
import Privacy from "./Privacy";
import Refund from "./Refund";
import Terms from "./Terms";
import ThreeFrameTransition from "./ThreeFrameTransition";
import TwoFrameTemplate from "../../app/2-frame-vertical-storyboard-template/NativePage";

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": Home,
  "/about/": About,
  "/contact/": Contact,
  "/cookies/": Cookies,
  "/pricing/": Pricing,
  "/privacy/": Privacy,
  "/refund/": Refund,
  "/terms/": Terms,
  "/3-frame-vertical-storyboard-template/": ThreeFrameTransition,
  "/2-frame-vertical-storyboard-template/": TwoFrameTemplate,
};

