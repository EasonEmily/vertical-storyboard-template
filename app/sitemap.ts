import type { MetadataRoute } from "next";
import { absoluteSiteUrl, localePublicPath, normalizeRoutePath, siteConfig } from "../lib/site-config";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const primary: MetadataRoute.Sitemap = siteConfig.routes.filter((route) => route.index !== false).map((route) => ({
    url: absoluteSiteUrl(route.path === "/" ? "/" : route.path),
    // The page's own last content change (written when its words are), never the build time.
    ...(route.lastModified ? { lastModified: route.lastModified } : {}),
    changeFrequency: route.path === "/" ? "weekly" : "monthly",
    priority: route.path === "/" ? 1 : 0.7,
  }));
  const practicePath = "/3-frame-vertical-storyboard-template/";
  if (!primary.some((item) => item.url === absoluteSiteUrl(practicePath))) {
    primary.push({
      url: absoluteSiteUrl(practicePath),
      lastModified: "2026-12-20",
      changeFrequency: "monthly",
      priority: 0.7,
    });
  }
  const twoFramePath = "/2-frame-vertical-storyboard-template/";
  if (!primary.some((item) => item.url === absoluteSiteUrl(twoFramePath))) {
    primary.push({
      url: absoluteSiteUrl(twoFramePath),
      lastModified: "2026-12-20",
      changeFrequency: "monthly",
      priority: 0.7,
    });
  }
  const tiktokVideoUrl = absoluteSiteUrl("/tiktok-video-storyboard-template/");
  if (!primary.some((item) => item.url === tiktokVideoUrl)) {
    primary.push({
      url: tiktokVideoUrl,
      lastModified: "2026-12-26",
      changeFrequency: "monthly",
      priority: 0.7,
    });
  }
  const musicVideoUrl = absoluteSiteUrl("/music-video-storyboard-template/");
  if (!primary.some((item) => item.url === musicVideoUrl)) {
    primary.push({
      url: musicVideoUrl,
      lastModified: "2026-12-25",
      changeFrequency: "monthly",
      priority: 0.7,
    });
  }
  const printableGuideUrl = absoluteSiteUrl("/printable-storyboard-template/");
  if (!primary.some((item) => item.url === printableGuideUrl)) {
    primary.push({
      url: printableGuideUrl,
      lastModified: "2026-12-27",
      changeFrequency: "monthly",
      priority: 0.7,
    });
  }
  const framingGuideUrl = absoluteSiteUrl("/9-16-storyboard-template/");
  if (!primary.some((item) => item.url === framingGuideUrl)) {
    primary.push({
      url: framingGuideUrl,
      lastModified: "2026-12-28",
      changeFrequency: "monthly",
      priority: 0.7,
    });
  }
  // Match the dedicated guide's public canonical even on a build with a preview origin.
  const elearningGuideUrl = "https://verticalstoryboardtemplate.com/elearning-storyboard-template/";
  if (!primary.some((item) => item.url === elearningGuideUrl)) {
    primary.push({
      url: elearningGuideUrl,
      lastModified: "2026-12-29",
      changeFrequency: "monthly",
      priority: 0.7,
    });
  }
  const powerpointGuideUrl = absoluteSiteUrl("/powerpoint-storyboard-template/");
  if (!primary.some((item) => item.url === powerpointGuideUrl)) {
    primary.push({
      url: powerpointGuideUrl,
      lastModified: "2026-12-29",
      changeFrequency: "monthly",
      priority: 0.7,
    });
  }
  const verticalAnimationUrl = absoluteSiteUrl("/vertical-animation-storyboard-template/");
  if (!primary.some((item) => item.url === verticalAnimationUrl)) {
    primary.push({
      url: verticalAnimationUrl,
      lastModified: "2026-12-30",
      changeFrequency: "monthly",
      priority: 0.7,
    });
  }
  const youtubeShortsUrl = absoluteSiteUrl("/youtube-shorts-storyboard-template/");
  if (!primary.some((item) => item.url === youtubeShortsUrl)) {
    primary.push({
      url: youtubeShortsUrl,
      lastModified: "2026-12-25",
      changeFrequency: "monthly",
      priority: 0.7,
    });
  }
  const twoPersonDialogueUrl = absoluteSiteUrl("/two-person-dialogue-storyboard/");
  if (!primary.some((item) => item.url === twoPersonDialogueUrl)) {
    primary.push({
      url: twoPersonDialogueUrl,
      lastModified: "2026-12-27",
      changeFrequency: "monthly",
      priority: 0.7,
    });
  }
  const animationStoryboardUrl = absoluteSiteUrl("/animation-storyboard-template/");
  if (!primary.some((item) => item.url === animationStoryboardUrl)) {
    primary.push({
      url: animationStoryboardUrl,
      lastModified: "2026-12-26",
      changeFrequency: "monthly",
      priority: 0.7,
    });
  }
  // Locale pages ship in the same sitemap under their public /{code}/ paths;
  // a site without locales contributes nothing here.
  const locales: MetadataRoute.Sitemap = (siteConfig.locales ?? []).flatMap((locale) =>
    locale.routes.filter((route) => route.index !== false).map((route) => ({
      url: absoluteSiteUrl(localePublicPath(locale.code, route.path)),
      ...(route.lastModified ? { lastModified: route.lastModified } : {}),
      changeFrequency: normalizeRoutePath(route.path) === "/" ? "weekly" as const : "monthly" as const,
      priority: normalizeRoutePath(route.path) === "/" ? 0.8 : 0.6,
    })));
  return [...primary, ...locales];
}
