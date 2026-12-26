import type {Shot} from './paper';
import styles from './tiktok-review.module.css';

// The original note remains the description of the shot before the edit.
export type ReviewShot = Shot & {moveTo?:string;recheck?:string};

const fields = [
 {key:'note',label:'Before: what’s covered?',print:'Before (covered)',hint:'Caption under the username at bottom left'},
 {key:'moveTo',label:'Move to',print:'Move to',hint:'Lift the caption above the username'},
 {key:'recheck',label:'After: recheck result',print:'After (recheck)',hint:'Is it clear in the new post preview?'},
] as const;

export function reviewForPrint(shot:ReviewShot):Shot {
 return {...shot,note:fields.map(({key,print})=>`${print}: ${shot[key] || '________'}`).join('\n')};
}

export function ReviewFields({shot,number,onChange}:{shot:ReviewShot;number:number;onChange:(values:Partial<ReviewShot>)=>void}) {
 return <>{fields.map(({key,label,hint})=><label className={styles.field} key={key}>
  {label}
  <textarea rows={3} name={key==='note'?'notes':key} aria-label={`${label} — Shot ${number}`} data-tool-input={key==='note'&&number===1?'notes':undefined} placeholder={hint} value={shot[key]??''} onChange={e=>onChange({[key]:e.target.value})}/>
 </label>)}</>;
}

// Self-contained illustrations, not screenshots of a real account or a fixed safe-zone guide.
function examplePreview(product:boolean) {
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="360" height="640" viewBox="0 0 360 640">
  <rect width="360" height="640" fill="${product?'#f6d5ae':'#b9e7d8'}"/>
  <path d="M0 425L360 370V640H0Z" fill="${product?'#d69b7e':'#76b6a7'}"/>
  <g font-family="Arial,sans-serif" font-weight="bold">
   <rect x="16" y="18" width="257" height="36" rx="8" fill="#092f2b"/>
   <text x="28" y="42" font-size="17" fill="white">Example preview · ${product?'0:05':'0:02'}</text>
   <g transform="translate(${product?214:100} 0)">
    <rect x="36" y="130" width="74" height="64" rx="8" fill="#123e37"/>
    <rect x="0" y="182" width="146" height="262" rx="38" fill="#005548"/>
    <rect x="10" y="260" width="126" height="90" rx="8" fill="#fffbe9"/>
    <text x="73" y="315" text-anchor="middle" font-size="35" fill="#092f2b">MINT</text>
   </g>
   ${product?'':'<text x="18" y="528" font-size="36" fill="#092f2b">Twist the cap</text>'}
   <g fill="#233e3b">
    <circle cx="321" cy="303" r="29"/><circle cx="321" cy="380" r="29"/><circle cx="321" cy="457" r="29"/>
    <rect x="10" y="503" width="128" height="36" rx="7"/><rect y="575" width="360" height="65"/>
   </g>
   <g fill="white" font-size="20">
    <path d="M321 318C289 295 315 281 321 296C328 281 353 295 321 318Z"/>
    <path d="M305 369H337V387H324L314 396V387H305Z"/>
    <path d="M303 466Q304 449 324 449V441L340 455L324 468V461Q313 459 303 466Z"/>
    <text x="20" y="528">@mintlab</text><text x="20" y="615">Add a comment…</text>
   </g>
  </g>
 </svg>`;
 return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function reviewExample():ReviewShot[] {
 return [
  {id:0,image:examplePreview(false),filename:'Example: caption behind the account name',note:'0:02 — The account name covers “Twist” at bottom left.',moveTo:'Lift “Twist the cap” above the account name.',recheck:'The full caption stays visible through the cut.'},
  {id:1,image:examplePreview(true),filename:'Example: bottle label behind the Like button',note:'0:05 — The Like button covers the right side of the MINT label.',moveTo:'Shift the bottle left to the center of the frame.',recheck:'The label is clear at 0:05, but the T slips behind the button at 0:06.'},
 ];
}

// Browser Print also works before a PDF preview has been opened. Use the same
// live shot values, never the scrollable contents of a textarea.
export function ReviewPrintSheet({shots,paper}:{shots:ReviewShot[];paper:string}) {
 return <div className={`proof ${styles.printSheet}`} aria-hidden="true">
  <style>{`@page{size:${paper} landscape;margin:12mm}`}</style>
  {shots.map((shot,i)=><article key={shot.id}>
   <h2>TikTok storyboard · Shot {i+1}</h2>
   {shot.image&&<img src={shot.image} alt={`Post preview for shot ${i+1}`}/>}
   <dl>{fields.map(({key,print})=><div key={key}>
    <dt>{print}</dt><dd>{shot[key]||'____________________________'}</dd>
   </div>)}</dl>
  </article>)}
 </div>;
}
