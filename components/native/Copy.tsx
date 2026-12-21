import {Section,Points} from '@/components/Layout';
import type {NativeRouteProps} from './registry';
export function inline(text:string){return text.split(/(\[[^\]]+\]\(\/[^)]*\))/g).map((word,i)=>{
 const match=word.match(/^\[([^\]]+)\]\((\/[^)]*)\)$/);
 return match?<a key={i} href={match[2]}>{match[1]}</a>:word;
})}
export function Copy({s}:{s:NativeRouteProps['content']['sections'][number]}){
 return <Section title={s.title} id={s.id}><p>{inline(s.body)}</p>{s.items&&<Points items={s.items}/>}{s.steps&&<Points items={s.steps} ordered/>}</Section>
}
