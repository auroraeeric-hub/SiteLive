async function redis(...args){const r=await fetch(process.env.KV_REST_API_URL,{method:'POST',headers:{Authorization:'Bearer '+process.env.KV_REST_API_TOKEN,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(8000)});const d=await r.json();if(!r.ok||d.error)throw Error('storage');return d.result;}
module.exports=async(req,res)=>{
res.setHeader('Cache-Control','no-store');
if(req.method!=='POST')return res.status(405).end();
if(req.headers.origin!=='https://site-lives.vercel.app')return res.status(403).end();
try{
const session=(req.headers.cookie||'').match(/(?:^|;\s*)neblina_session=([a-f0-9]{64})(?:;|$)/)?.[1];
if(!session||!await redis('GET','neblina:admin:'+session))return res.status(401).end();
const b=typeof req.body==='string'?JSON.parse(req.body):req.body||{};
if(typeof b.id!=='string'||!/^[a-zA-Z0-9-]{1,80}$/.test(b.id)||!Number.isSafeInteger(b.feeCents)||b.feeCents<0)return res.status(400).end();
const key='neblina:livepix:payments',raw=await redis('HGET',key,b.id);
if(!raw)return res.status(404).end();
const p=JSON.parse(raw);
if(p.status!=='pending_reconciliation'||b.feeCents>p.amountCents)return res.status(409).end();
const next={...p,feeCents:b.feeCents,netCents:p.amountCents-b.feeCents,status:'reconciled',reconciledAt:new Date().toISOString(),reconciliationSource:'admin'};
const ok=await redis('EVAL',"if redis.call('HGET',KEYS[1],ARGV[1])~=ARGV[2] then return 0 end; redis.call('HSET',KEYS[1],ARGV[1],ARGV[3]); return 1",1,key,b.id,raw,JSON.stringify(next));
return ok?res.json({ok:true}):res.status(409).end();
}catch(e){return res.status(503).end();}
};