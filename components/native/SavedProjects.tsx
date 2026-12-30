'use client';
import {useEffect,useState,useRef} from 'react';
import {useAccount,refreshAccount} from '../AccountArea';
import type {ReviewShot} from './TikTokReview';
type Sheet={frames:number;paper:string;shots:ReviewShot[]};
type Entry={id:string; title:string; kind:'save'|'folder'|'preset'; sheet?:Sheet; folder?:string};
type Props={sheet:Sheet;open:(sheet:Sheet)=>void;prepare:(sheet:Sheet)=>Promise<Blob>;disabled:boolean};
type Access={library:string;plan:'solo'|'pro'};
async function access():Promise<Access|null>{
 const r=await fetch('/api/pay/editor',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)});
 if(!r.ok)return null;
 const data=await r.json();
 return /^[a-f0-9]{64}$/.test(data.library)&&['solo','pro'].includes(data.plan)?data:null;
}
function database(key:string){
 return new Promise<IDBDatabase>((resolve,reject)=>{
  const r=indexedDB.open('vst-'+key,1);
  r.onupgradeneeded=()=>r.result.createObjectStore('items',{keyPath:'id'});
  r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
 });
}
async function local(key:string,item?:Entry,remove=false){
 const db=await database(key);
 try{return await new Promise<Entry[]>((resolve,reject)=>{
   const tx=db.transaction('items',item?'readwrite':'readonly');
   const store=tx.objectStore('items');
   if(item){if(remove)store.delete(item.id);else store.put(item)}
   const list=store.getAll();
   tx.oncomplete=()=>resolve(list.result);
   tx.onabort=()=>reject(tx.error);
 })}finally{db.close()}
}
export function SavedProjects(props:Props){
 const user=useAccount();
 if(user.status!=='signed-in'||!user.billing?.period)return null;
 return <Library key={user.user.email} {...props}/>;
}
function Library({sheet,open,prepare,disabled}:Props){
 const [current,setCurrent]=useState<Access|null>(null), [items,setItems]=useState<Entry[]>([]);
 const [title,name]=useState(''),[folder,select]=useState(''),[message,tell]=useState(''),[busy,lock]=useState(false);
 const live=useRef(false);
 useEffect(()=>{
  live.current=true;
  let stop=false;
  async function load(){
   try{
    const a=await access();if(!a)throw Error();
    const data=await local(a.library);
    if(!stop){setItems(data);setCurrent(a)}
   }catch{if(!stop)tell('Saved projects are unavailable. Your free editor still works.')}
  }
  void load();return ()=>{stop=true;live.current=false};
 },[]);
 if(!current)return message?<p role="status">{message}</p>:null;
 const {library,plan}=current;
 const pro=plan==='pro', folders=items.filter(i=>i.kind==='folder');
 async function command(kind:string,id:string,key?:string,remove=false){
  const r=await fetch('/api/pay/editor',{method:'POST',cache:'no-store',redirect:'error',
   headers:{'Content-Type':'application/json','X-Requested-With':'fetch'},
   body:JSON.stringify({library,kind,id,key,remove}),signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error(r.status===409?'Check your plan limits and the selected project.':'Please refresh your account and try again.');
 }
 async function run(fn:()=>Promise<void>){
  if(busy||disabled)return;
  lock(true);tell('');
  try{
   const a=await access();
   if(!live.current||!a||a.library!==library||a.plan!==plan){
    setCurrent(null);setItems([]);void refreshAccount();throw Error('Sign in again to open your projects.');
   }
   await fn();
  }catch(e){tell(e instanceof Error?e.message:'Unable to finish. Check browser storage and try again.')}
  finally{lock(false)}
 }
 function add(kind:Entry['kind'],source?:Entry){
  const id=crypto.randomUUID();
  const label=source?source.title+' copy':title.trim();
  if(!label)return;
  const saved:Entry={kind,id,title:label.slice(0,80)};
  if(kind==='save'){saved.sheet=source?.sheet??sheet;saved.folder=folder}
  if(kind==='preset')saved.sheet={frames:sheet.frames,paper:sheet.paper,shots:[]};
  void run(async()=>{
   // Save locally before requesting the slot. A rejected request removes
   // this draft. No images or notes are sent to the entitlement service.
   const next=await local(library,saved);
   try{await command(source?'copy':kind,id,source?.id)}
   catch(e){await local(library,saved,true);throw e}
   setItems(next);name('');tell('Saved on this browser.');void refreshAccount();
  });
 }
 function erase(item:Entry){
  if(!window.confirm('Delete “'+item.title+'” from this browser?'))return;
  void run(async()=>{
   await command(item.kind,item.id,undefined,true);setItems(await local(library,item,true));
   if(folder===item.id)select('');tell('Deleted.');void refreshAccount();
  });
 }
 function download(item:Entry){
  void run(async()=>{
   const pdf=await prepare(item.sheet!);
   if(!live.current)return;
   await command('export',crypto.randomUUID(),item.id);
   const url=URL.createObjectURL(pdf),a=document.createElement('a');
   a.href=url;a.download='storyboard.pdf';document.body.append(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(url),30000);void refreshAccount();tell('PDF exported.');
  });
 }
 return <details className="print:hidden" data-clarity-mask="true" style={{marginBlock:16}}>
  <summary style={{cursor:'pointer',fontWeight:600}}>Saved projects · {items.filter(i=>i.kind==='save').length} on this browser</summary>
  <p>Images and notes stay in this browser. Clearing site data removes these copies. Keep a separate backup.</p>
  <fieldset disabled={disabled||busy} style={{display:'grid',gap:10,minWidth:0}}>
   <label>Name <input value={title} maxLength={80} onChange={e=>name(e.target.value)} placeholder="Project or layout"/></label>
   {pro&&<label>Folder <select value={folder} onChange={e=>select(e.target.value)}>
    <option value="">All projects</option>{folders.map(f=><option key={f.id} value={f.id}>{f.title}</option>)}
   </select></label>}
   <div style={{display:'flex',flexWrap:'wrap',gap:8}}>
    <button type="button" disabled={!title.trim()} onClick={()=>add('save')}>Save a snapshot</button>
    {pro&&<><button type="button" disabled={!title.trim()} onClick={()=>add('folder')}>Create folder</button>
    <button type="button" disabled={!title.trim()} onClick={()=>add('preset')}>Save paper &amp; frame preset</button></>}
   </div>
   {items.filter(i=>i.kind==='save'?!folder||i.folder===folder:pro).map(i=>
    <div key={i.id} style={{display:'flex',alignItems:'center',flexWrap:'wrap',gap:8,overflowWrap:'anywhere'}}>
     <strong>{i.title}</strong>
     {i.sheet&&<button type="button" onClick={()=>void run(async()=>{
       open(i.kind==='preset'?{...sheet,frames:i.sheet!.frames,paper:i.sheet!.paper}:i.sheet!);
       tell('Loaded. Use Undo to restore your previous board.');
     })}>{i.kind==='preset'?'Apply layout':'Open'}</button>}
     {i.kind==='save'&&<><button type="button" onClick={()=>add('save',i)}>Make a copy</button>
      <button type="button" onClick={()=>download(i)}>Export saved PDF</button></>}
     {i.kind==='folder'&&<button type="button" onClick={()=>select(i.id)}>View folder</button>}
     <button type="button" onClick={()=>erase(i)}>Delete</button>
    </div>)}
  </fieldset><p role="status">{busy?'Working…':message}</p>
 </details>;
}
