'use client';
import { Header, Footer } from '@/components/Layout';
import {usePathname} from 'next/navigation';
import { uiStringsFor } from '@/lib/ui-strings';
import type { NativeRouteProps } from '../native/registry';
export function SiteHeader({config,currentPath}:Pick<NativeRouteProps,'config'> & {route?:NativeRouteProps['route']; currentPath?: string}){
 const path=usePathname() || currentPath || '/';
 const ui=uiStringsFor(config.language);
 return <><a href="#main" className="skip-link">{ui.skip}</a><Header menuLabel={ui.menu} brand={<a className="wordmark" href="/"><img src={config.brandLogo || "/brand/logo.svg"} width="34" height="34" alt=""/>{ui.board}</a>} links={config.nav.map(l=><a key={l.href} href={l.href} aria-current={l.href.replace(/\/$/,'')===path.replace(/\/$/,'')?'page':undefined}>{l.label}</a>)}/></>
}
export function SiteFooter({config}:Pick<NativeRouteProps,'config'>){
 const ui=uiStringsFor(config.language);
 return <Footer smallprint={<>{config.footerNote} <a href="https://shipsite.ai/">{ui.credit}</a></>}>{(config.footerGroups??[]).map(g=><div key={g.title}><strong>{g.title}</strong>{g.links.map(l=><a key={l.href} href={l.href}>{l.label}</a>)}</div>)}</Footer>
}
