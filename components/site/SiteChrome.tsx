'use client';
import { useEffect } from 'react';
import { mayReport } from '@/lib/shipsite-events';
import { Header, Footer } from '@/components/Layout';
import { AccountArea } from '@/components/AccountArea';
import {usePathname} from 'next/navigation';
import { uiStringsFor } from '@/lib/ui-strings';
import type { NativeRouteProps } from '../native/registry';

const analyticsTags = {
  plausible: {
    src: 'https://plausible.shipsolo.io/js/script.js',
    domain: 'verticalstoryboardtemplate.com',
  },
} as const;

export function SitePlausible(): null {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== 'production') return;
    const w = window as Window & { __shipsitePlausible?: boolean; __shipsiteConsent?: boolean };
    if (window.location.hostname !== analyticsTags.plausible.domain) {
      // The older SiteEvents loader checks the build but not the hostname.
      // Reserve its Plausible guard on production-build aliases as well.
      w.__shipsitePlausible = true;
      return;
    }

    function loadPlausible() {
      if (!mayReport() || w.__shipsiteConsent === false || w.__shipsitePlausible) return;
      if (document.querySelector(`script[src="${analyticsTags.plausible.src}"]`)) return;
      const script = document.createElement("script");
      script.async = true;
      script.defer = true;
      script.setAttribute('data-domain', analyticsTags.plausible.domain);
      script.src = analyticsTags.plausible.src;
      document.head.appendChild(script);
      w.__shipsitePlausible = true;
    }

    function onConsent(event: Event) {
      if ((event as CustomEvent).detail === true) loadPlausible();
    }

    window.addEventListener('shipsite:analytics-consent', onConsent);
    loadPlausible();
    return () => window.removeEventListener('shipsite:analytics-consent', onConsent);
  }, []);
  return null;
}

export function SiteHeader({config,currentPath}:Pick<NativeRouteProps,'config'> & {route?:NativeRouteProps['route']; currentPath?: string}){
  const path = usePathname() || currentPath || '/';
  const ui = uiStringsFor(config.language);

  useEffect(() => {
    // The layout kit owns the native drawer. Keep it separate from the
    // account disclosure, including when navigating between them with Tab.
    const actions = document.querySelector<HTMLElement>('.ss-header-actions');
    if (!actions) return;
    const drawer = actions.querySelector<HTMLDetailsElement>('.ss-header-menu');
    const accountTrigger = () => actions.querySelector<HTMLButtonElement>('.site-account > button[aria-expanded="true"]');
    const dismissDrawer = (event: Event) => {
      if (drawer?.open && event.target instanceof Node && !drawer.contains(event.target)) drawer.open = false;
    };
    const onFocus = (event: FocusEvent) => {
      dismissDrawer(event);
      // AccountArea handles outside mouse presses itself. Use its own
      // disclosure toggle when keyboard focus leaves the account instead.
      const trigger = accountTrigger();
      if (trigger && event.target instanceof Node && !trigger.parentElement?.contains(event.target)) trigger.click();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (drawer?.open) {
        drawer.open = false;
        drawer.querySelector('summary')?.focus();
      } else {
        // AccountArea closes on Escape; restore focus before its panel unmounts.
        accountTrigger()?.focus();
      }
    };
    document.addEventListener('pointerdown', dismissDrawer);
    document.addEventListener('focusin', onFocus);
    actions.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', dismissDrawer);
      document.removeEventListener('focusin', onFocus);
      actions.removeEventListener('keydown', onKey);
    };
  }, []);

  return <>
    <a href="#main" className="skip-link">{ui.skip}</a>
    <Header
      menuLabel={ui.menu}
      brand={<a className="wordmark" href="/"><img src={config.brandLogo || '/brand/logo.svg'} width="34" height="34" alt=""/><span>{ui.board}</span></a>}
      links={config.nav.map(l => <a key={l.href} href={l.href} aria-current={l.href.replace(/\/$/,'') === path.replace(/\/$/,'') ? 'page' : undefined}>{l.label}</a>)}
      actions={<AccountArea className="site-account" labels={{comingSoon: 'Google sign-in unavailable'}} />}
    />
  </>;
}
export function SiteFooter({config}:Pick<NativeRouteProps,'config'>){
 const ui=uiStringsFor(config.language);
 return <Footer smallprint={<>{config.footerNote} <a href="https://shipsite.ai/">{ui.credit}</a></>}>{(config.footerGroups??[]).map(g=><div key={g.title}><strong>{g.title}</strong>{g.links.map(l=><a key={l.href} href={l.href}>{l.label}</a>)}</div>)}</Footer>
}
