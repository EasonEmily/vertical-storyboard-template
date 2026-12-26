'use client';
import {useState,useRef,useEffect} from 'react';
import {ToolFrame,PrimaryAction} from '@/components/Layout';
import type {UiStrings} from '@/lib/ui-strings';
import {flushSync} from 'react-dom';
import {compose,readPhoto} from './paper';
import {ReviewFields,ReviewPrintSheet,reviewExample,reviewForPrint,type ReviewShot} from './TikTokReview';
import styles from './tiktok-review.module.css';

type ScriptShot={label:string;time:string;action:string;caption:string};
type ScriptTemplate={title:string;exampleLabel:string;shots:readonly [ScriptShot,ScriptShot,ScriptShot];notes:string};
type BoardShot=ReviewShot & {time?:string;caption?:string};
type Sheet={frames:number;paper:string;shots:BoardShot[];notes?:string};

// The script uses the board's shot note as the visual action, so all edits
// and example loads participate in the same undo/redo history.
function scriptSheet(example:ScriptTemplate):Sheet{
 return {frames:example.shots.length,paper:'A4',notes:example.notes,
  shots:example.shots.map(({time,action,caption},id)=>({id,time,note:action,caption}))};
}
function composeScript(template:ScriptTemplate,sheet:Sheet){
 const shots=sheet.shots.map((shot,i)=>[
  `${i+1}. ${template.shots[i].label}`,
  `Time: ${shot.time??''}`,
  `Visual action: ${shot.note}`,
  `Caption: ${shot.caption??''}`,
 ].join('\n'));
 const text=[template.title,...shots,`Shooting notes:\n${sheet.notes??''}`].join('\n\n');
 return {pages:[],blob:new Blob([text],{type:'text/plain;charset=utf-8'})};
}
function ScriptFields({shot,label,number,onChange}:{shot:BoardShot;label:string;number:number;onChange:(values:Partial<BoardShot>)=>void}){
 return <>
  <h2><span>{number}</span>{label}</h2>
  <label>Time<input type="text" name={`time-${number}`} data-tool-input={`time-${number}`} aria-label={`${label} time`} value={shot.time??''} onChange={e=>onChange({time:e.target.value})}/></label>
  <label>Visual action<textarea rows={3} name={`action-${number}`} data-tool-input={`action-${number}`} aria-label={`${label} visual action`} value={shot.note} onChange={e=>onChange({note:e.target.value})}/></label>
  <label>Caption<textarea rows={2} name={`caption-${number}`} data-tool-input={`caption-${number}`} aria-label={`${label} caption`} value={shot.caption??''} onChange={e=>onChange({caption:e.target.value})}/></label>
 </>;
}
const fresh=(notes:readonly string[]=[],frames=3):Sheet=>({frames,paper:'A4',shots:Array.from({length:6},(_,id)=>({id,note:notes[id]??''}))});
export function Board({ui,initialNotes,mode,script}:{ui:UiStrings;initialNotes?:readonly string[];mode?:'tiktok';script?:ScriptTemplate}){
 const tiktok=!script&&mode==='tiktok';
 const [board,set]=useState(()=>script?scriptSheet(script):fresh(initialNotes,tiktok?2:3)), [past,back]=useState<Sheet[]>([]), [future,ahead]=useState<Sheet[]>([]);
 const [moving,move]=useState<number>(), [badPhoto,bad]=useState<number>(),[loading,load]=useState<number>();
 const [state,status]=useState<'idle'|'working'|'success'|'error'>('idle');
 const [progress,report]=useState(0), [open,show]=useState(false);
 const [result,save]=useState<{sheet:Sheet;tiktok:boolean;pages:string[];url:string}>();
 const preview=useRef<HTMLDivElement>(null);
 const inputs=useRef<HTMLFieldSetElement>(null);
 const {shots,frames,paper}=board, visible=shots.slice(0,frames);
 const filled=visible.some(s=>s.image||s.note.trim()||(tiktok&&(s.moveTo?.trim()||s.recheck?.trim())));
 const busy=state==='working'||loading!==undefined;
 const ready=result&&result.sheet===board&&result.tiktok===tiktok&&(!tiktok||loading===undefined)?result:undefined;
 useEffect(()=>()=>{if(result)URL.revokeObjectURL(result.url)},[result]);
 function change(next:Sheet,history=[...past.slice(-79),board],undo:Sheet[]=[]){
   set(next);back(history);ahead(undo);move(undefined);bad(undefined);status('idle');show(false);
 }
 function patch(i:number,values:Partial<BoardShot>){change({...board,shots:shots.map((s,j)=>j===i?{...s,...values}:s)})}
 function loadScriptExample(){
  if(!script||busy)return;
  change(scriptSheet(script));
  requestAnimationFrame(()=>inputs.current?.querySelector('input')?.focus());
 }
 function loadExample(){
  if(busy)return;
  const edited=shots.some(s=>s.image||s.note||s.moveTo||s.recheck)||past.length>0||future.length>0;
  if(edited&&!window.confirm('Replace all shots, including hidden shots, with the two-shot example? You can undo this change.'))return;
  const next=fresh([],2);
  next.paper=paper;
  next.shots.splice(0,2,...reviewExample());
  change(next);
  requestAnimationFrame(()=>inputs.current?.querySelector('textarea')?.focus());
 }
 async function printSheet(){
  if(!ready||busy)return;
  if(!tiktok){show(true);setTimeout(()=>window.print(),150);return}
  flushSync(()=>show(true));
  const proof=preview.current;
  if(!proof)return;
  try{
   await Promise.all(Array.from(proof.querySelectorAll('img'),image=>image.decode()));
   if(proof===preview.current&&proof.isConnected)window.print();
  }catch{if(proof===preview.current)status('error')}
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
    let current=ready;
    if(!current){
     const printShots=tiktok?visible.map(reviewForPrint):visible;
     const {pages,blob}=script?composeScript(script,board):await compose(printShots,ui,report,paper);
     current={sheet:board,tiktok,pages,url:URL.createObjectURL(blob)};save(current);
    }
    status('success');
    if(download){const a=document.createElement('a');a.href=current.url;a.download=script?'shooting-script.txt':`storyboard-${frames}-${paper}.pdf`;document.body.append(a);a.click();a.remove()}
    else{show(true);requestAnimationFrame(()=>preview.current?.scrollIntoView({block:'start'}))}
   }catch{status('error')}
 }
 return <div data-tool="board" data-capability="board" data-operation="board" className={tiktok?styles.review:undefined} data-clarity-mask={tiktok||script?'true':undefined}>
  <ToolFrame id="board" label={script?.title??ui.board} className="editor" state={state} error={script?'script_failed':'pdf_failed'}>
   <fieldset ref={inputs} disabled={busy}>
   <div className="tools">
    {script?<strong>3 shots · 9:16</strong>:<>
    <label>{ui.frames}<select data-tool-input="frames" name="frames" value={frames} onChange={e=>change({...board,frames:+e.target.value})}>{[3,2,6].map(n=><option key={n}>{n}</option>)}</select></label>
    <label>{ui.paper}<select data-tool-input="paper" name="paper" value={paper} onChange={e=>change({...board,paper:e.target.value})}><option>A4</option><option>Letter</option></select></label>
    </>}
    <div className="history"><button disabled={!past.length} onClick={()=>change(past[past.length-1],past.slice(0,-1),[board,...future])}>{ui.undo}</button><button disabled={!future.length} onClick={()=>change(future[0],[...past,board],future.slice(1))}>{ui.redo}</button></div>
   </div>
   <div className="frames" data-count={frames}>
    {visible.map((shot,i)=><div className="shot" key={shot.id} data-shot={i+1}>
     {script?<ScriptFields shot={shot} label={script.shots[i].label} number={i+1} onChange={values=>patch(i,values)}/>:<>
     <div className="number"><strong>{ui.shot} {i+1}</strong><button aria-expanded={moving===i} onClick={()=>move(moving===i?undefined:i)}>{ui.move}</button>
      {moving===i&&<div className="moves"><button disabled={!i} onClick={()=>swap(i,i-1)}>{ui.earlier}</button><button disabled={i===frames-1} onClick={()=>swap(i,i+1)}>{ui.later}</button></div>}
     </div>
     <label className="photo">
      {shot.image?<img alt={shot.filename} src={shot.image}/>:<svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M16 5v22M5 16h22"/></svg>}
      <span>{loading===i?ui.reading:tiktok?(shot.image?'Replace screenshot':'Add screenshot'):shot.image?ui.replace:ui.image}</span>
      <input type="file" accept="image/jpeg,image/png,image/webp" aria-label={tiktok?`${shot.image?'Replace':'Add'} post preview screenshot — Shot ${i+1}`:`${ui.image} ${i+1}`} name="image" data-tool-input={i===0?'image':undefined} onChange={e=>{const f=e.target.files?.[0];if(f)void photo(i,f);e.target.value=''}}/>
     </label>
     {badPhoto===i&&<p role="alert">{ui.photoError}</p>}
     {tiktok?<ReviewFields shot={shot} number={i+1} onChange={values=>patch(i,values)}/>:<label className="note">{ui.notes}<textarea aria-label={`${ui.notes} ${i+1}`} rows={2} name="notes" data-tool-input={i===0?'notes':undefined} value={shot.note} onChange={e=>patch(i,{note:e.target.value})}/></label>}
     {shot.image&&<button className="remove" onClick={()=>patch(i,{image:undefined,filename:undefined})}>{ui.remove}</button>}
     </>}
    </div>)}
   </div>
   {script&&<label>Shooting notes<textarea name="notes" data-tool-input="notes" rows={2} value={board.notes??''} onChange={e=>change({...board,notes:e.target.value})}/></label>}
   </fieldset>
   <div className="finish">
    <PrimaryAction data-tool-run="board" aria-disabled={busy} onClick={()=>output(true)}>{script?(busy?'Preparing script…':'Download shooting script (.txt)'):state==='working'?ui.generating:loading!==undefined?ui.reading:filled?ui.filled:ui.blank}</PrimaryAction>
    {!script&&<button disabled={busy} onClick={()=>open?show(false):output(false)}>{open?ui.close:ui.preview}</button>}
    {!script&&filled&&<button disabled={busy} onClick={()=>change(fresh([],tiktok?2:3))}>{ui.reset}</button>}
   </div>
   {!script&&state==='working'&&<progress value={progress} max={frames} aria-label={ui.generating}/>}
   {state==='error'&&<p role="alert">{script?'Could not prepare your shooting script. Please try again.':ui.exportError}</p>}
   <div data-tool-output="board" aria-live="polite">
    {ready&&<div className="receipt" data-state="result">{script?'Your shooting script is ready.':<>{ui.ready}: {frames} {ui.frames}, {paper} <button disabled={busy} onClick={()=>void printSheet()}>{ui.print}</button></>}</div>}
   </div>
   {open&&ready&&<div className="proof" ref={preview}><style>{`@page{size:${ready.sheet.paper} landscape;margin:0}`}</style>{ready.pages.map((src,i)=><img key={i} src={src} alt={`${ui.page} ${i+1}`}/>)}</div>}
   {tiktok&&<div className={styles.example} data-shipsite-sample="">
    <p>Try an editable example with an obscured caption and a product label. The previews are illustrations.</p>
    <button type="button" disabled={busy} onClick={loadExample}>Load 2-shot example</button>
   </div>}
  </ToolFrame>
  {script&&<div data-shipsite-sample="">
   <button type="button" disabled={busy} onClick={loadScriptExample}>{script.exampleLabel}</button>
   <span>Replaces all three shots and notes. Undo restores your edits.</span>
  </div>}
  {tiktok&&!(open&&ready)&&<ReviewPrintSheet shots={visible} paper={paper}/>}
 </div>
}
