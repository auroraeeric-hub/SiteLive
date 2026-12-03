const crypto=require('node:crypto');
const key='neblina:projects:private',origin='https://site-lives.vercel.app';
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
async function redis(...args){const r=await fetch(process.env.KV_REST_API_URL,{method:'POST',headers:{Authorization:'Bearer '+process.env.KV_REST_API_TOKEN,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(8000)});const d=await r.json();if(!r.ok||d.error)throw Error('storage');return d.result;}
module.exports=async(req,res)=>{res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');try{
if(req.method==='GET'&&req.query.action==='public'){const raw=await redis('GET',key);const all=raw?JSON.parse(raw):[];return res.json({projects:all.filter(p=>p.status!=='draft'&&p.publication?.enabled===true).map(p=>({id:p.id,name:p.publication.title,status:p.status,description:p.publication.description,goal:p.publication.goal,progress:p.publication.progress,unit:p.publication.unit,accent:p.publication.accent||'#b57bff',cover:p.publication.cover||''}))});}
const token=(req.headers.cookie||'').match(/(?:^|;\s*)neblina_session=([a-f0-9]{64})(?:;|$)/)?.[1];
if(!token||!await redis('GET','neblina:admin:'+token))return res.status(401).end();
const raw=await redis('GET',key),revision=hash(raw||''),projects=raw?JSON.parse(raw):[];
if(req.method==='GET'&&req.query.action==='backup'){const backup=await redis('GET',key+':backup');return res.json({available:!!backup,revision:backup?hash(backup):null,count:backup?JSON.parse(backup).length:0});}
if(req.method==='GET')return res.json({projects,revision});
if(req.method!=='POST')return res.status(405).end();
if(req.headers.origin!==origin)return res.status(403).end();
const b=typeof req.body==='string'?JSON.parse(req.body):req.body||{};
if(b.revision!==revision)return res.status(409).end();
if(req.query.action==='restore'){const backup=await redis('GET',key+':backup');if(!backup||hash(backup)!==b.backupRevision)return res.status(409).end();const restored=await redis('EVAL',"local old=redis.call('GET',KEYS[1]); local backup=redis.call('GET',KEYS[2]); if (old or '')~=ARGV[1] or backup~=ARGV[2] then return 0 end; redis.call('SET',KEYS[1],backup); if old then redis.call('SET',KEYS[2],old,'EX',604800) else redis.call('DEL',KEYS[2]) end; return 1",2,key,key+':backup',raw||'',backup);return restored?res.json({ok:true,revision:hash(backup)}):res.status(409).end();}
if(!Array.isArray(b.projects)||b.projects.length>100)return res.status(400).end();
const ids=new Set();for(const p of b.projects){if(!p||typeof p.id!=='string'||!/^[a-f0-9-]{36}$/.test(p.id)||ids.has(p.id)||typeof p.name!=='string'||p.name.length>200||!['draft','active','archived'].includes(p.status)||!['goals','income','expenses','episodes','timeline'].every(k=>Array.isArray(p[k])))return res.status(400).end();if(p.publication!==undefined){const q=p.publication;if(!q||(q.accent!==undefined&&!/^#[0-9a-fA-F]{6}$/.test(q.accent))||(q.cover!==undefined&&(typeof q.cover!=='string'||q.cover.length>500000||q.cover!==''&&!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(q.cover)))||typeof q.enabled!=='boolean'||!['title','description','unit'].every(k=>typeof q[k]==='string'&&q[k].length<=(k==='description'?4000:200))||!['goal','progress'].every(k=>Number.isFinite(q[k])&&q[k]>=0&&q[k]<=1e12)||q.enabled&&(p.status==='draft'||!q.title.trim()))return res.status(400).end();}ids.add(p.id);}
const next=JSON.stringify(b.projects);if(Buffer.byteLength(next)>1000000)return res.status(413).end();
const ok=await redis('EVAL',"local old=redis.call('GET',KEYS[1]); if (old or '')~=ARGV[1] then return 0 end; if old then redis.call('SET',KEYS[2],old,'EX',604800) end; redis.call('SET',KEYS[1],ARGV[2]); return 1",2,key,key+':backup',raw||'',next);
return ok?res.json({ok:true,revision:hash(next)}):res.status(409).end();
}catch(e){return res.status(503).end();}};