'use client';
import {useState,useRef,useEffect} from 'react';
import {ToolFrame,PrimaryAction} from '@/components/Layout';
import type {UiStrings} from '@/lib/ui-strings';
import {flushSync} from 'react-dom';
import {compose,readPhoto} from './paper';
import {ReviewFields,ReviewPrintSheet,reviewExample,reviewForPrint,type ReviewShot} from './TikTokReview';
import {SavedProjects} from './SavedProjects';
import styles from './tiktok-review.module.css';

type BoardShot=ReviewShot&{time?:string;caption?:string;position?:string;eyeline?:string;pose?:string;hold?:string};
const animationFields=[
 {key:'time',label:'Time range',hint:'0.00–0.50 s'},
 {key:'hold',label:'Hold time',hint:'0 s'},
 {key:'pose',label:'Key pose',hint:'Body and limb positions'},
 {key:'note',label:'Action',hint:'What moves, in which direction and how fast?'},
] as const;
type AnimationFrame=Record<(typeof animationFields)[number]['key'],string>;
type AnimationExample=readonly [AnimationFrame,AnimationFrame,AnimationFrame];
function animationForPrint(shot:BoardShot){
 return {...shot,note:animationFields.map(({key,label})=>`${label}: ${shot[key]??''}`).join('\n')};
}
const dialogueFields=[
 {key:'position',label:'Character position',hint:'Who is where in the frame?'},
 {key:'eyeline',label:'Eyeline direction',hint:'Screen left or screen right?'},
 {key:'note',label:'Dialogue cue',hint:'A line, pause or reaction'},
] as const;
function dialogueForPrint(shot:BoardShot){
 return {...shot,note:dialogueFields.map(({key,label})=>`${label}: ${shot[key]??''}`).join('\n')};
}
type Sheet={frames:number;paper:string;shots:BoardShot[];shootingNotes?:string};
type TutorialShot={time:string;action:string;caption:string};
type ShortsExample=readonly [TutorialShot,TutorialShot,TutorialShot];
const beats=['Problem','Action','Result'] as const;

function shootingScript(shots:BoardShot[],notes=''){
 const sections=shots.map((shot,i)=>[
  `Shot ${i+1} — ${beats[i]}`,
  `Time: ${shot.time??''}`,
  `On-screen action: ${shot.note}`,
  `Caption: ${shot.caption??''}`,
 ].join('\n'));
 const text=['YouTube Shorts — Shooting script (9:16)',...sections,`Shooting notes:\n${notes}`].join('\n\n');
 return {pages:[] as string[],blob:new Blob([text],{type:'text/plain;charset=utf-8'})};
}
const fresh=(notes:readonly string[]=[],frames=3):Sheet=>({frames,paper:'A4',shots:Array.from({length:6},(_,id)=>({id,note:notes[id]??''}))});
function shortsSheet(example:ShortsExample){
 const sheet=fresh();
 sheet.shots.splice(0,3,...example.map(({time,action,caption},id)=>({id,time,note:action,caption})));
 return sheet;
}
export function Board({ui,initialNotes,mode,notesFirst=false,musicExample,shortsExample,animationExample}:{ui:UiStrings;initialNotes?:readonly string[];mode?:'tiktok'|'dialogue';notesFirst?:boolean;musicExample?:readonly string[];shortsExample?:ShortsExample;animationExample?:AnimationExample}){
 const shorts=!!shortsExample;
 const tiktok=mode==='tiktok'&&!shorts;
 const dialogue=mode==='dialogue'&&!shorts;
 const animation=!shorts&&!tiktok&&!dialogue?animationExample:undefined;
 const defaultFrames=tiktok||dialogue?2:3;
 const [board,set]=useState(()=>shortsExample?shortsSheet(shortsExample):fresh(initialNotes,defaultFrames)), [past,back]=useState<Sheet[]>([]), [future,ahead]=useState<Sheet[]>([]);
 const [moving,move]=useState<number>(), [badPhoto,bad]=useState<number>(),[loading,load]=useState<number>();
 const [state,status]=useState<'idle'|'working'|'success'|'error'>('idle');
 const [progress,report]=useState(0), [open,show]=useState(false);
 const [result,save]=useState<{sheet:Sheet;tiktok:boolean;pages:string[];url:string}>();
 const preview=useRef<HTMLDivElement>(null);
 const inputs=useRef<HTMLFieldSetElement>(null);
 const {shots,frames,paper}=board, visible=shots.slice(0,frames);
 const filled=!!board.shootingNotes?.trim()||visible.some(s=>s.image||s.note.trim()||(animation&&(s.time?.trim()||s.pose?.trim()||s.hold?.trim()))||(dialogue&&(s.position?.trim()||s.eyeline?.trim()))||(shorts&&(s.time?.trim()||s.caption?.trim()))||(tiktok&&(s.moveTo?.trim()||s.recheck?.trim())));
 const busy=state==='working'||loading!==undefined;
 const ready=result&&result.sheet===board&&result.tiktok===tiktok&&(!tiktok||loading===undefined)?result:undefined;
 useEffect(()=>()=>{if(result)URL.revokeObjectURL(result.url)},[result]);
 function change(next:Sheet,history=[...past.slice(-79),board],undo:Sheet[]=[]){
   set(next);back(history);ahead(undo);move(undefined);bad(undefined);status('idle');show(false);
 }
 function patch(i:number,values:Partial<BoardShot>){change({...board,shots:shots.map((s,j)=>j===i?{...s,...values}:s)})}
 function noteField(shot:BoardShot,i:number){
  if(animation)return <>{animationFields.map(({key,label,hint})=>{
   const props={name:`${key==='note'?'action':key}-${i+1}`,'aria-label':`${label} — Frame ${i+1}`,placeholder:hint,value:shot[key]??''};
   return <label className="animation-field" key={key}>
    {label}
    {key==='time'||key==='hold'?
     <input type="text" {...props} onChange={e=>patch(i,{[key]:e.target.value})}/>:
     <textarea {...props} rows={2} data-tool-input={key==='note'&&i===0?'notes':undefined} onChange={e=>patch(i,{[key]:e.target.value})}/>}
   </label>;
  })}</>;
  if(tiktok)return <ReviewFields shot={shot} number={i+1} onChange={values=>patch(i,values)}/>;
  if(dialogue)return <>{dialogueFields.map(({key,label,hint})=><label className="dialogue-field" key={key}>
   {label}
   <textarea rows={key==='note'?2:1} name={`${key==='note'?'dialogue':key}-${i+1}`} aria-label={`${label} — Shot ${i+1}`} data-tool-input={key==='position'&&i===0?'notes':undefined} placeholder={hint} value={shot[key]??''} onChange={e=>patch(i,{[key]:e.target.value})}/>
  </label>)}</>;
  const action=<label className="note">{shorts?'On-screen action':ui.notes}<textarea aria-label={shorts?`${beats[i]} on-screen action`:`${ui.notes} ${i+1}`} rows={shorts?5:2} name={shorts?`action-${i+1}`:'notes'} data-tool-input={i===0?'notes':undefined} value={shot.note} onChange={e=>patch(i,{note:e.target.value})}/></label>;
  if(!shorts)return action;
  return <>
   <strong className="shorts-heading"><span aria-hidden="true">{i+1}</span>{beats[i]}</strong>
   <label>Time<input type="text" name={`time-${i+1}`} aria-label={`${beats[i]} time`} value={shot.time??''} onChange={e=>patch(i,{time:e.target.value})}/></label>
   {action}
   <label>Caption<textarea rows={2} name={`caption-${i+1}`} aria-label={`${beats[i]} caption`} value={shot.caption??''} onChange={e=>patch(i,{caption:e.target.value})}/></label>
  </>;
 }
 function loadAnimationExample(){
  if(!animation||busy)return;
  const edited=frames!==3||future.length>0||shots.some(s=>s.image||s.note||s.time||s.pose||s.hold);
  if(edited&&!window.confirm('Replace all frames, including hidden frames, with the three-frame jump example? You can undo this change.'))return;
  const next=fresh();
  next.paper=paper;
  animation.forEach((frame,id)=>{next.shots[id]={id,...frame}});
  change(next);
  requestAnimationFrame(()=>inputs.current?.querySelector<HTMLInputElement>('[name="time-1"]')?.focus());
 }
 function loadShortsExample(){
  if(!shortsExample||busy)return;
  change(shortsSheet(shortsExample));
  requestAnimationFrame(()=>inputs.current?.querySelector('input')?.focus());
 }
 const canLoadDialogue=dialogue&&!busy&&shots.every(s=>!s.image&&!s.note&&!s.position&&!s.eyeline);
 function focusReverseEyeline(){
  requestAnimationFrame(()=>{
   const field=inputs.current?.querySelector<HTMLTextAreaElement>('[name="eyeline-2"]');
   field?.focus();field?.select();
  });
 }
 function loadDialogueExample(){
  if(!canLoadDialogue)return;
  const next=fresh(['Mina: Is this seat taken?','Leo: I saved it for you.'],2);
  next.paper=paper;
  next.shots[0]={...next.shots[0],position:'Mina seated on the left at the café table',eyeline:'Screen right'};
  next.shots[1]={...next.shots[1],position:'Leo seated on the right at the same table',eyeline:'Screen right'};
  change(next);
  focusReverseEyeline();
 }
 const canLoadMusic=!!musicExample&&!busy&&shots.every(s=>!s.image&&!s.note&&!s.moveTo&&!s.recheck);
 function loadMusicExample(){
  if(!musicExample||!canLoadMusic)return;
  change({...fresh(musicExample),paper});
  requestAnimationFrame(()=>inputs.current?.querySelector('textarea')?.focus());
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
     const printShots=tiktok?visible.map(reviewForPrint):dialogue?visible.map(dialogueForPrint):animation?visible.map(animationForPrint):visible;
     const {pages,blob}=shorts?shootingScript(visible,board.shootingNotes):await compose(printShots,ui,report,paper);
     current={sheet:board,tiktok,pages,url:URL.createObjectURL(blob)};save(current);
    }
    status('success');
    if(download){const a=document.createElement('a');a.href=current.url;a.download=shorts?'youtube-shorts-shooting-script.txt':`storyboard-${frames}-${paper}.pdf`;document.body.append(a);a.click();a.remove()}
    else{show(true);requestAnimationFrame(()=>preview.current?.scrollIntoView({block:'start'}))}
   }catch{status('error')}
 }
 const historyControls=<div className="history"><button disabled={busy||!past.length} onClick={()=>change(past[past.length-1],past.slice(0,-1),[board,...future])}>{ui.undo}</button><button disabled={busy||!future.length} onClick={()=>change(future[0],[...past,board],future.slice(1))}>{ui.redo}</button></div>;
 return <div data-tool="board" data-capability="board" data-operation="board" className={tiktok?styles.review:undefined} data-clarity-mask={tiktok||shorts||dialogue||animation?'true':undefined}>
  <ToolFrame id="board" label={shorts?'YouTube Shorts shooting script':ui.board} className="editor" state={state} error={shorts?'script_failed':'pdf_failed'}>
   <fieldset ref={inputs} disabled={busy}>
   {!shorts&&<div className="tools">
    <label>{ui.frames}<select data-tool-input="frames" name="frames" value={frames} onChange={e=>change({...board,frames:+e.target.value})}>{[3,2,6].map(n=><option key={n}>{n}</option>)}</select></label>
    <label>{ui.paper}<select data-tool-input="paper" name="paper" value={paper} onChange={e=>change({...board,paper:e.target.value})}><option>A4</option><option>Letter</option></select></label>
    {historyControls}
   </div>}
   <div className="frames" data-count={frames}>
    {visible.map((shot,i)=><div className="shot" key={shot.id} data-shot={i+1}>
     {shorts?noteField(shot,i):<>
     <div className="number"><strong>{ui.shot} {i+1}</strong><button aria-expanded={moving===i} onClick={()=>move(moving===i?undefined:i)}>{ui.move}</button>
      {moving===i&&<div className="moves"><button disabled={!i} onClick={()=>swap(i,i-1)}>{ui.earlier}</button><button disabled={i===frames-1} onClick={()=>swap(i,i+1)}>{ui.later}</button></div>}
     </div>
     {notesFirst&&noteField(shot,i)}
     <label className="photo">
      {shot.image?<img alt={shot.filename} src={shot.image}/>:<svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M16 5v22M5 16h22"/></svg>}
      <span>{loading===i?ui.reading:tiktok?(shot.image?'Replace screenshot':'Add screenshot'):shot.image?ui.replace:ui.image}</span>
      <input type="file" accept="image/jpeg,image/png,image/webp" aria-label={tiktok?`${shot.image?'Replace':'Add'} post preview screenshot — Shot ${i+1}`:`${ui.image} ${i+1}`} name="image" data-tool-input={i===0?'image':undefined} onChange={e=>{const f=e.target.files?.[0];if(f)void photo(i,f);e.target.value=''}}/>
     </label>
     {badPhoto===i&&<p role="alert">{ui.photoError}</p>}
     {!notesFirst&&noteField(shot,i)}
     {shot.image&&<button className="remove" onClick={()=>patch(i,{image:undefined,filename:undefined})}>{ui.remove}</button>}
     </>}
    </div>)}
   </div>
   {shorts&&<label className="shorts-notes">Shooting notes<textarea name="shooting-notes" rows={2} placeholder="Camera marks, props or extra takes" value={board.shootingNotes??''} onChange={e=>change({...board,shootingNotes:e.target.value})}/></label>}
   </fieldset>
   {/* Specialty boards include fields the saved-project format cannot retain. */}
   {!tiktok&&!shorts&&!dialogue&&!animation&&<SavedProjects sheet={board} disabled={busy} open={next=>change(next)}
    prepare={async s=>(await compose(s.shots.slice(0,s.frames),ui,()=>{},s.paper)).blob}/>}
   <div className="finish">
    <PrimaryAction data-tool-run="board" aria-disabled={busy} onClick={()=>output(true)}>{shorts?(busy?'Preparing script…':'Download shooting script (TXT)'):state==='working'?ui.generating:loading!==undefined?ui.reading:filled?ui.filled:ui.blank}</PrimaryAction>
    {shorts?historyControls:<button disabled={busy} onClick={()=>open?show(false):output(false)}>{open?ui.close:ui.preview}</button>}
    {filled&&<button disabled={busy} onClick={()=>change(fresh([],defaultFrames))}>{ui.reset}</button>}
   </div>
   {!shorts&&state==='working'&&<progress value={progress} max={frames} aria-label={ui.generating}/>}
   {state==='error'&&<p role="alert">{shorts?'Could not prepare the shooting script. Please try again.':ui.exportError}</p>}
   <div data-tool-output="board" aria-live="polite">
    {ready&&(shorts?<div className="receipt" data-state="result">Your shooting script is ready. Check your downloads for the TXT file.</div>:<div className="receipt" data-state="result">{ui.ready}: {frames} {ui.frames}, {paper} <button disabled={busy} onClick={()=>void printSheet()}>{ui.print}</button></div>)}
   </div>
   {open&&ready&&<div className="proof" ref={preview}><style>{`@page{size:${ready.sheet.paper} landscape;margin:0}`}</style>{ready.pages.map((src,i)=><img key={i} src={src} alt={`${ui.page} ${i+1}`}/>)}</div>}
   {tiktok&&<div className={styles.example} data-shipsite-sample="">
    <p>Try an editable example with an obscured caption and a product label. The previews are illustrations.</p>
    <button type="button" disabled={busy} onClick={loadExample}>Load 2-shot example</button>
   </div>}
  </ToolFrame>
  {animation&&<div className="animation-example" data-shipsite-sample="">
   <p><strong>Try a jump in one fixed 9:16 shot.</strong> Keep the whole character in view through takeoff, a pause in midair and a landing on the same floor mark.</p>
   <button type="button" className="ss-secondary" disabled={busy} onClick={loadAnimationExample}>Load jump example</button>
  </div>}
  {dialogue&&<div className="dialogue-example" data-shipsite-sample="">
   <h2 className="text-heading">Try a mismatched reverse shot</h2>
   <p>In this café scene, Mina and Leo both look screen right. Keep Mina looking screen right in Shot 1 and change Leo’s eyeline in Shot 2 to <strong>Screen left</strong> so they look at each other.</p>
   {shots[0].eyeline==='Screen right'&&shots[1].eyeline==='Screen right'?
    <button type="button" className="ss-secondary" disabled={busy} onClick={()=>{patch(1,{eyeline:'Screen left'});focusReverseEyeline()}}>Set Shot 2 to screen left</button>:
    <><button type="button" className="ss-secondary" disabled={!canLoadDialogue} onClick={loadDialogueExample}>Load 2-shot example</button>
    {!canLoadDialogue&&!busy&&<p className="ss-small">The example loads only on an empty board so it won’t replace your work.</p>}</>}
  </div>}
  {shortsExample&&<div className="shorts-example" data-shipsite-sample="">
   <button type="button" className="ss-secondary" disabled={busy} onClick={loadShortsExample}>Load 15-second example</button>
   <p>Try the cable clip tutorial. Undo restores your previous draft.</p>
  </div>}
  {musicExample&&<div className="mt-s text-center print:hidden">
   <p>Try a verse-to-chorus cut at 120 BPM on an empty board.</p>
   <button type="button" className="ss-secondary mt-2" disabled={!canLoadMusic} onClick={loadMusicExample}>Load 3-shot music example</button>
  </div>}
  {tiktok&&!(open&&ready)&&<ReviewPrintSheet shots={visible} paper={paper}/>}
 </div>
}
