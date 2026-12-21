'use client';
import {useState} from 'react';
import {Section,Field} from '@/components/Layout';
import {SiteHeader,SiteFooter} from '@/components/site/SiteChrome';
import {uiStringsFor} from '@/lib/ui-strings';
import type {NativeRouteProps} from './registry';
import {Copy} from './Copy';
export default function Contact(props:NativeRouteProps){
 const {content,config}=props,ui=uiStringsFor(config.language);
 const [busy,pending]=useState(false), [status,set]=useState('');
 return <><SiteHeader {...props}/><main className="inner" id="main">
 <Section title={content.h1} level={1} lead={content.heroText}>
 <form data-shipsite-contact="" className="letter" onSubmit={async e=>{
 e.preventDefault(); if(busy)return; const form=e.currentTarget;
 pending(true);set(ui.sending);
 try{const response=await fetch('/api/_site/contact',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(form)))});
 if(response.ok&&(await response.json()).ok){set(ui.sent);form.reset()}
 else set(response.status===429?ui.slowDown:ui.sendError)
 }catch{set(ui.sendError)}finally{pending(false)}
 }}>
 <Field label={ui.email} htmlFor="email"><input id="email" type="email" name="email" autoComplete="email" required maxLength={254} readOnly={busy}/></Field>
 <Field label={ui.message} htmlFor="message"><textarea name="message" id="message" rows={6} required maxLength={6000} readOnly={busy}/></Field>
 <button type="submit" className="return" disabled={busy}>{busy?ui.sending:ui.send}</button>
 <p data-shipsite-status="" role="status" aria-live="polite">{status}</p></form></Section>
 {content.sections.map(s=><Copy key={s.id} s={s}/>)}
 </main><SiteFooter {...props}/></>
}
