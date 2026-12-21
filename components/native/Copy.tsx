import {Section,Points} from '@/components/Layout';
import type {NativeRouteProps} from './registry';
export function inline(text:string){return text.split(/(\[[^\]]+\]\((?:https?:\/\/|\/)[^)]*\)|\*\*[^*]+\*\*)/g).map((word,i)=>{
 const match=word.match(/^\[([^\]]+)\]\(((?:https?:\/\/|\/)[^)]*)\)$/);
 if(word.startsWith('**')&&word.endsWith('**'))return <strong key={i}>{word.slice(2,-2)}</strong>;
 return match?<a key={i} href={match[2]}>{match[1]}</a>:word;
})}
export function point(item:{title:string;body:string}){return {title:item.title,text:inline(item.body)}}
export function Copy({s}:{s:NativeRouteProps['content']['sections'][number]}){
 return <Section title={s.title} id={s.id}><p>{inline(s.body)}</p>{s.items&&<Points items={s.items.map(point)}/>}{s.steps&&<Points items={s.steps.map(point)} ordered/>}</Section>
}
