const visitors = new Map();
const reply = (status=200) => Response.json({ok: status===200}, {status,headers:{'Cache-Control':'no-store'}});
const recordId = prefix => prefix + crypto.randomUUID().replaceAll('-','').slice(0,16);
export async function inbox(request,env) {
  const url = new URL(request.url);
  if(request.method!=='POST') return reply(405);
  if(request.headers.has('Origin') && request.headers.get('Origin')!==url.origin) return reply(403);
  if(Number(request.headers.get('content-length'))>50000) return reply(413);
  const data=await request.json().catch(()=>null);
  if(!data || typeof data!=='object') return reply(400);
  const now = new Date().toISOString();
  try {
    if(url.pathname==='/api/_site/contact') {
      const email = String(data.email||'').trim(),message = String(data.message||'').trim();
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||!message||message.length>6000) return reply(422);
      const visit = (env.SHIPSITE_ENVIRONMENT==='preview' && request.headers.get('x-shipsite-qa-visit')) || request.headers.get('CF-Connecting-IP');
      for(const [k,v] of visitors) if(v.until<Date.now()) visitors.delete(k);
      const limit=visitors.get(visit)||{count:0,until:Date.now()+60000};
      if(++limit.count>5) return reply(429);
      visitors.set(visit,limit);
      const stored=await env.DB.prepare('INSERT INTO shipsite_contact_messages(id,path,payload,created_at) VALUES (?,?,?,?)').bind(recordId('msg_'),'/contact/',JSON.stringify({name:String(data.name||'').slice(0,120),email,message}),now).run();
      return reply(stored.success?200:503);
    }
    if(url.pathname!=='/api/_site/events') return reply(404);
    if(!/^(page_view|task_start|task_complete|task_error|stylesheet_error|stylesheet_recovered|price_view|file_selected|file_ready|export|download|tool_start|tool_complete|tool_error)$/.test(data.name)) return reply(400);
    const props={};
    for(const [key,value] of Object.entries(data.props||{})) {
      if(/^(tool|tool_id|operation|capability|reason|code|error|duration_ms|elapsed_ms|retry|probe|site_version_id|experiment|variant|where|moment|offer|product|tier|format|source|device|status|step|funnel)$/.test(key) && ['number','boolean','string'].includes(typeof value) && String(value).length<160) props[key]=value;
    }
    const path=/^\/(?:[a-z]+\/)?$/.test(data.path)?data.path:'/';
    await env.DB.prepare('INSERT INTO shipsite_events(id,name,path,props,occurred_at,sid) VALUES (?,?,?,?,?,?)').bind(recordId('evt_'),data.name,path,JSON.stringify(props),now,'').run();
    return reply();
  } catch {return reply(503)}
}
