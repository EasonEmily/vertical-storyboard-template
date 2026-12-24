import type { Route, SiteConfig } from "@/lib/site-config";
import type { PageContent } from "@/lib/content";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { TwoFrameView } from "./TwoFrameView";

type Props = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export default function TwoFrameTemplate(props: Props) {
  return (
    <>
      <SiteHeader {...props} />
      <TwoFrameView />
      <SiteFooter {...props} />
    </>
  );
}
