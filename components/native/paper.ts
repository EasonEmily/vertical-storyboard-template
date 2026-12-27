import type {UiStrings} from '@/lib/ui-strings';
export type Shot={id:number;note:string;image?:string;filename?:string};
export async function readPhoto(file:File){
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();img.src=url;await img.decode();
  const scale=Math.min(1,1600/Math.max(img.width,img.height));
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
  const c=canvas.getContext('2d')!;c.fillStyle='white';c.fillRect(0,0,canvas.width,canvas.height);c.drawImage(img,0,0,canvas.width,canvas.height);
  return canvas.toDataURL('image/jpeg',.94);
 }finally{URL.revokeObjectURL(url)}
}
function wrap(c:CanvasRenderingContext2D,text:string,max:number){
 const lines:string[]=[];
 for(const p of text.split(/\r?\n/)){
  let line='';
  for(const word of p.match(/\s+|\S+/gu)??[]){
   if(line && c.measureText(line+word).width>max){lines.push(line);line=''}
   if(c.measureText(word).width<=max) line+=word;
   else for(const ch of word){if(c.measureText(line+ch).width>max){lines.push(line);line=''}line+=ch}
  }
  lines.push(line);
 }
 return lines;
}
export async function compose(shots:Shot[],ui:UiStrings,progress:(n:number)=>void,paper="A4",embedText=false){
 const {PDFDocument,StandardFonts,rgb}=await import('pdf-lib');
 const pdf=await PDFDocument.create();
 const font=embedText?await pdf.embedFont(StandardFonts.Helvetica).catch(()=>undefined):undefined;
 if(embedText){try{pdf.setSubject(shots.map((shot,i)=>`Shot ${i+1}: ${shot.note}`).join(' | ').replace(/[^\x20-\x7e]/g,' ').slice(0,3500))}catch{/* The page image still carries the notes. */}}
 const pages:string[]=[];
 const canvas=document.createElement('canvas');canvas.width=1650;canvas.height=1275;
 const c=canvas.getContext('2d')!;
 const ink='#092f2b';
 function title(text:string,x:number,y:number,size=32){c.font=`bold ${size}px Arial, sans-serif`;c.fillStyle=ink;c.fillText(text,x,y)}
 function begin(){c.fillStyle='white';c.fillRect(0,0,1650,1275);title(ui.board,72,90,44);title(`${ui.page} ${pages.length+1}`,1420,90)}
 async function save(){
  const url=canvas.toDataURL('image/jpeg',.94);
  const jpeg=await pdf.embedJpg(url);const a4=paper==="A4",height=a4?595.28:612,width=height*1650/1275,pw=a4?841.89:792;
  const page=pdf.addPage([pw,height]);
  page.drawImage(jpeg,{x:(pw-width)/2,y:0,width,height});
  if(embedText&&font&&pages.length===0){
   const lines=shots.flatMap((shot,i)=>[`Shot ${i+1}`,...shot.note.split(/\r?\n/)]);
   for(const line of lines){
    const clean=line.replace(/[^\x20-\x7e]/g,' ').replace(/\s+/g,' ').trim();
    if(!clean)continue;
    try{page.drawText(clean,{x:8,y:height-18,size:10,font,color:rgb(1,1,1)})}catch{/* The storyboard image still prints. */}
   }
  }
  pages.push(url);
  await new Promise(r=>setTimeout(r,0));
 }
 const extra:{n:number,lines:string[]}[]=[];
 begin();
 const columns=Math.min(3,shots.length),cell=1506/columns,small=shots.length>3;
 for(let i=0;i<shots.length;i++){
  const shot=shots[i],x=72+i%columns*cell,y=148+Math.floor(i/columns)*543;
  title(`${ui.shot} ${i+1}`,x,y+27);
  const h=small?384:704,w=h*9/16;
  const fx=small?x:x+(cell-w-32)/2,fy=y+57;
  if(shot.image){const img=new Image();img.src=shot.image;await img.decode();const s=Math.min(w/img.width,h/img.height);c.drawImage(img,fx+(w-img.width*s)/2,fy+(h-img.height*s)/2,img.width*s,img.height*s)}
  c.lineWidth=3;c.strokeStyle=ink;c.strokeRect(fx,fy,w,h);
  const left=small?x+w+20:x,top=small?fy+26:fy+h+50,width=small?cell-w-48:cell-32,rows=small?10:7;
  c.font='25px Arial, sans-serif';const lines=wrap(c,shot.note,width);
  for(let j=0;j<rows;j++){
   if(lines[j]) c.fillText(lines[j],left,top+j*36);
   else {c.fillStyle='#98aca8';c.fillRect(left,top+j*36+4,width,2);c.fillStyle=ink}
  }
  if(lines.length>rows){extra.push({n:i+1,lines:wrap(c,lines.slice(rows).join('\n'),1480)});title(`${ui.continues} ${2+extra.slice(0,-1).reduce((n,s)=>n+Math.ceil(s.lines.length/26),0)}`,left,top+rows*36,22)}
  progress(i+1);
 }
 await save();
 for(const {n,lines} of extra){for(let k=0;k<lines.length;k+=26){begin();title(`${ui.shot} ${n} — ${ui.continued}`,72,185);c.font='25px Arial, sans-serif';lines.slice(k,k+26).forEach((l,j)=>c.fillText(l,72,245+36*j));await save()}}
 const bytes=await pdf.save();return {pages,blob:new Blob([new Uint8Array(bytes)],{type:'application/pdf'})};
}
