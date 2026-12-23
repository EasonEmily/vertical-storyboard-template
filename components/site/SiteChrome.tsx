'use client';
import { useEffect } from 'react';
import { Header, Footer } from '@/components/Layout';
import { mayReport } from '@/lib/shipsite-events';
import measurementMode from '@/lib/shipsite-measure-mode';
import {usePathname} from 'next/navigation';
import { uiStringsFor } from '@/lib/ui-strings';
import type { NativeRouteProps } from '../native/registry';

const analyticsTags = {
  plausible: {
    src: 'https://plausible.shipsolo.io/js/script.js',
    domain: 'verticalstoryboardtemplate.com',
  },
} as const;

// Keep the public loader outside the measurement kit, which is regenerated on build.
export function ProductionAnalytics() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== 'production' ||
        window.location.hostname !== analyticsTags.plausible.domain) return;

    function loadPlausible() {
      if (!mayReport() || document.querySelector(`script[src="${analyticsTags.plausible.src}"]`)) return;
      const script = document.createElement("script");
      script.defer = true;
      script.src = analyticsTags.plausible.src;
      script.setAttribute('data-domain', analyticsTags.plausible.domain);
      document.head.appendChild(script);
    }

    loadPlausible();
    if (measurementMode !== 'session') return;
    // The kit updates consent before this listener rechecks mayReport().
    window.addEventListener('shipsite:analytics-consent', loadPlausible);
    return () => window.removeEventListener('shipsite:analytics-consent', loadPlausible);
  }, []);
  return null;
}

export function SiteHeader({config,currentPath}:Pick<NativeRouteProps,'config'> & {route?:NativeRouteProps['route']; currentPath?: string}){
 const path=usePathname() || currentPath || '/';
 const ui=uiStringsFor(config.language);
 return <><a href="#main" className="skip-link">{ui.skip}</a><Header menuLabel={ui.menu} brand={<a className="wordmark" href="/"><img src={config.brandLogo || "/brand/logo.svg"} width="34" height="34" alt=""/>{ui.board}</a>} links={config.nav.map(l=><a key={l.href} href={l.href} aria-current={l.href.replace(/\/$/,'')===path.replace(/\/$/,'')?'page':undefined}>{l.label}</a>)}/></>
}
export function SiteFooter({config}:Pick<NativeRouteProps,'config'>){
 const ui=uiStringsFor(config.language);
 return <Footer smallprint={<>{config.footerNote} <a href="https://shipsite.ai/">{ui.credit}</a></>}>{(config.footerGroups??[]).map(g=><div key={g.title}><strong>{g.title}</strong>{g.links.map(l=><a key={l.href} href={l.href}>{l.label}</a>)}</div>)}</Footer>
}
