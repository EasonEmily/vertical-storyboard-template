import {Section} from '@/components/Layout';
import {SiteHeader,SiteFooter} from '@/components/site/SiteChrome';
import type {NativeRouteProps} from './registry';
import {Copy,inline} from './Copy';
export default function About(props:NativeRouteProps){
 const {content}=props;
 return <><SiteHeader {...props}/><main id="main" className="inner about">
 <Section level={1} band title={content.h1}><p>{inline(content.heroText)}</p></Section>
 {content.sections.map(s=><Copy key={s.id} s={s}/>)}
 </main><SiteFooter {...props}/></>
}
