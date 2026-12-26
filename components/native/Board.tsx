'use client';
import {useState,useRef,useEffect,type ChangeEvent,type ReactNode} from 'react';
import {ToolFrame,PrimaryAction} from '@/components/Layout';
import type {UiStrings} from '@/lib/ui-strings';
import {compose,readPhoto,type Shot} from './paper';

type BoardShot=Shot & {fields?:Record<string,string>};
type Sheet={frames:number;paper:string;shots:BoardShot[]};
type NoteTemplate={
 fields:readonly {name:string;label:string;placeholder:string;rows?:number}[];
 example:{frames:readonly Record<string,string>[];preview:ReactNode;label:string;confirm:string};
};
const fresh=(notes:readonly string[]=[]):Sheet=>({frames:3,paper:'A4',shots:Array.from({length:6},(_,id)=>({id,note:notes[id]??''}))});
export function Board({ui,initialNotes,noteTemplate}:{ui:UiStrings;initialNotes?:readonly string[];noteTemplate?:NoteTemplate}){
 const [board,set]=useState(()=>fresh(initialNotes)), [past,back]=useState<Sheet[]>([]), [future,ahead]=useState<Sheet[]>([]);
 const [moving,move]=useState<number>(), [badPhoto,bad]=useState<number>(),[loading,load]=useState<number>();
 const [state,status]=useState<'idle'|'working'|'success'|'error'>('idle');
 const [progress,report]=useState(0), [open,show]=useState(false);
 const [result,save]=useState<{sheet:Sheet;pages:string[];url:string}>();
 const preview=useRef<HTMLDivElement>(null);
 const editorFields=useRef<HTMLFieldSetElement>(null);
 const {shots,frames,paper}=board, visible=shots.slice(0,frames);
 // Derive printable notes from the same snapshot as the visible controls and undo history.
 const printable=noteTemplate?visible.map(shot=>({
  ...shot,
  note:noteTemplate.fields.map(({name,label})=>{
   const value=shot.fields?.[name];
   return value?.trim()?`${label}: ${value}`:'';
  }).filter(Boolean).join('\n'),
 })):visible;
 const filled=printable.some(s=>s.image||s.note.trim());
 const busy=state==='working'||loading!==undefined;
 useEffect(()=>()=>{if(result)URL.revokeObjectURL(result.url)},[result]);
 function change(next:Sheet,history=[...past.slice(-79),board],undo:Sheet[]=[]){
   set(next);back(history);ahead(undo);move(undefined);bad(undefined);status('idle');show(false);
 }
 function patch(i:number,values:Partial<BoardShot>){change({...board,shots:shots.map((s,j)=>j===i?{...s,...values}:s)})}
 function applyExample(){
  if(!noteTemplate||busy)return;
  const example=noteTemplate.example;
  const hasEdits=shots.some(s=>s.image||s.note||Object.values(s.fields??{}).some(Boolean));
  if((hasEdits||frames!==example.frames.length)&&!window.confirm(example.confirm))return;
  change({...board,frames:example.frames.length,shots:shots.map((s,i)=>
   example.frames[i]?{...s,fields:{...example.frames[i]}}:s
  )});
  requestAnimationFrame(()=>editorFields.current?.querySelector<HTMLElement>('.note input, .note textarea')?.focus());
 }
 function swap(i:number,j:number){const next=[...shots];[next[i],next[j]]=[next[j],next[i]];change({...board,shots:next})}
 async function photo(i:number,file:File){
  load(i);bad(undefined);
  try{patch(i,{image:await readPhoto(file),filename:file.name})}catch{bad(i)}finally{load(undefined)}
 }
 async function output(download:boolean){
   if(busy)return;
   status('working');report(0);
   try{
    await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
    let current=result;
    if(!current||current.sheet!==board){
     const {pages,blob}=await compose(printable,ui,report,paper);
     current={sheet:board,pages,url:URL.createObjectURL(blob)};save(current);
    }
    status('success');
    if(download){const a=document.createElement('a');a.href=current.url;a.download=`storyboard-${frames}-${paper}.pdf`;document.body.append(a);a.click();a.remove()}
    else{show(true);requestAnimationFrame(()=>preview.current?.scrollIntoView({block:'start'}))}
   }catch{status('error')}
 }
 return <div data-tool="board" data-capability="board" data-operation="board">
  <ToolFrame id="board" label={ui.board} className="editor" state={state} error="pdf_failed">
   <fieldset ref={editorFields} disabled={busy}>
   <div className="tools">
    <label>{ui.frames}<select data-tool-input="frames" name="frames" value={frames} onChange={e=>change({...board,frames:+e.target.value})}>{[3,2,6].map(n=><option key={n}>{n}</option>)}</select></label>
    <label>{ui.paper}<select data-tool-input="paper" name="paper" value={paper} onChange={e=>change({...board,paper:e.target.value})}><option>A4</option><option>Letter</option></select></label>
    <div className="history"><button disabled={!past.length} onClick={()=>change(past[past.length-1],past.slice(0,-1),[board,...future])}>{ui.undo}</button><button disabled={!future.length} onClick={()=>change(future[0],[...past,board],future.slice(1))}>{ui.redo}</button></div>
   </div>
   <div className="frames" data-count={frames}>
    {visible.map((shot,i)=><div className="shot" key={shot.id} data-shot={i+1}>
     <div className="number"><strong>{ui.shot} {i+1}</strong><button aria-expanded={moving===i} onClick={()=>move(moving===i?undefined:i)}>{ui.move}</button>
      {moving===i&&<div className="moves"><button disabled={!i} onClick={()=>swap(i,i-1)}>{ui.earlier}</button><button disabled={i===frames-1} onClick={()=>swap(i,i+1)}>{ui.later}</button></div>}
     </div>
     <label className="photo">
      {shot.image?<img alt={shot.filename} src={shot.image}/>:<svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M16 5v22M5 16h22"/></svg>}
      <span>{loading===i?ui.reading:shot.image?ui.replace:ui.image}</span>
      <input type="file" accept="image/jpeg,image/png,image/webp" aria-label={`${ui.image} ${i+1}`} name="image" data-tool-input={i===0?'image':undefined} onChange={e=>{const f=e.target.files?.[0];if(f)void photo(i,f);e.target.value=''}}/>
     </label>
     {badPhoto===i&&<p role="alert">{ui.photoError}</p>}
     {noteTemplate?noteTemplate.fields.map(({name,label,placeholder,rows})=>{
      const control={
       name,placeholder,
       'aria-label':`${label} — ${ui.shot} ${i+1}`,
       'data-tool-input':i===0?name:undefined,
       value:shot.fields?.[name]??'',
       onChange:(e:ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>patch(i,{fields:{...shot.fields,[name]:e.target.value}}),
      };
      return <label className="note" data-field={name} key={name}>{label}
       {rows?<textarea {...control} rows={rows}/>:<input {...control} type="text"/>}
      </label>;
     }):<label className="note">{ui.notes}<textarea aria-label={`${ui.notes} ${i+1}`} rows={2} name="notes" data-tool-input={i===0?'notes':undefined} value={shot.note} onChange={e=>patch(i,{note:e.target.value})}/></label>}
     {shot.image&&<button className="remove" onClick={()=>patch(i,{image:undefined,filename:undefined})}>{ui.remove}</button>}
    </div>)}
   </div>
   </fieldset>
   <div className="finish">
    <PrimaryAction data-tool-run="board" aria-disabled={busy} onClick={()=>output(true)}>{state==='working'?ui.generating:loading!==undefined?ui.reading:filled?ui.filled:ui.blank}</PrimaryAction>
    <button disabled={busy} onClick={()=>open?show(false):output(false)}>{open?ui.close:ui.preview}</button>
    {filled&&<button disabled={busy} onClick={()=>change(fresh())}>{ui.reset}</button>}
   </div>
   {state==='working'&&<progress value={progress} max={frames} aria-label={ui.generating}/>}
   {state==='error'&&<p role="alert">{ui.exportError}</p>}
   <div data-tool-output="board" aria-live="polite">
    {result&&result.sheet===board&&<div className="receipt" data-state="result">{ui.ready}: {frames} {ui.frames}, {paper} <button onClick={()=>{show(true);setTimeout(()=>window.print(),150)}}>{ui.print}</button></div>}
   </div>
   {open&&result&&<div className="proof" ref={preview}><style>{`@page{size:${result.sheet.paper} landscape;margin:0}`}</style>{result.pages.map((src,i)=><img key={i} src={src} alt={`${ui.page} ${i+1}`}/>)}</div>}
  </ToolFrame>
  {noteTemplate&&<div className="board-example">
   {noteTemplate.example.preview}
   <button type="button" className="ss-secondary" disabled={busy} onClick={applyExample}>{noteTemplate.example.label}</button>
  </div>}
 </div>
}
