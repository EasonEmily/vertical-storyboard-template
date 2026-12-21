import {Section} from '@/components/Layout';
import {SiteHeader,SiteFooter} from '@/components/site/SiteChrome';
import type {NativeRouteProps} from './registry';
import {Copy,inline} from './Copy';
import {uiStringsFor} from '@/lib/ui-strings';
export default function Cookies(props:NativeRouteProps){
 const {content,config}=props, ui=uiStringsFor(config.language);
 return <><SiteHeader {...props}/><main id="main" className="inner policy">
 <Section level={1} band title={content.h1}>
 <p>{inline(content.heroText)}</p>
 <p><a href="/privacy/">{ui.policy}</a></p>
 </Section>
 {content.sections.map(s=><Copy key={s.id} s={s}/>)}
 <Section><p><a href="/">{ui.start}</a></p></Section>
 </main><SiteFooter {...props}/></>
}
