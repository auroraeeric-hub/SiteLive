const crypto=require('node:crypto');
async function json(url,opts){const r=await fetch(url,{...opts,signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error('upstream');return r.json();}
async function redis(...args){const d=await json(process.env.KV_REST_API_URL,{method:'POST',headers:{Authorization:'Bearer '+process.env.KV_REST_API_TOKEN,'Content-Type':'application/json'},body:JSON.stringify(args)});if(d.error)throw Error('redis');return d.result;}
module.exports=async(req,res)=>{
res.setHeader('Cache-Control','no-store');
if(req.method!=='POST')return res.status(405).end();
const since=Date.parse(process.env.LIVEPIX_TRACK_FROM||'');
if(process.env.LIVEPIX_ENABLED!=='true'||!Number.isFinite(since)||!process.env.LIVEPIX_USER_ID)return res.status(503).end();
try{
const b=typeof req.body==='string'?JSON.parse(req.body):req.body||{};
if(b.clientId!==process.env.LIVEPIX_CLIENT_ID.trim()||b.userId!==process.env.LIVEPIX_USER_ID)return res.status(403).end();
if(b.event!=='new'||b.resource?.type!=='payment')return res.status(200).end();
const id=b.resource.id;if(typeof id!=='string'||!/^[a-zA-Z0-9-]{1,80}$/.test(id))return res.status(400).end();
const key='neblina:livepix:payments';
if(await redis('HEXISTS',key,id))return res.status(200).end();
const t=await json('https://oauth.livepix.gg/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'client_credentials',client_id:process.env.LIVEPIX_CLIENT_ID.trim(),client_secret:process.env.LIVEPIX_CLIENT_SECRET.trim(),scope:'payments:read'})});
const p=(await json('https://api.livepix.gg/v2/payments/'+encodeURIComponent(id),{headers:{Authorization:'Bearer '+t.access_token}})).data;
if(!p||p.id!==id||p.currency!=='BRL'||!Number.isSafeInteger(p.amount)||p.amount<=0||!Number.isFinite(Date.parse(p.createdAt)))return res.status(422).end();
if(Date.parse(p.createdAt)<since)return res.status(200).end();
const record={id,amountCents:p.amount,currency:'BRL',createdAt:p.createdAt,source:'livepix',feeCents:null,netCents:null,status:'pending_reconciliation'};
await redis('HSETNX',key,id,JSON.stringify(record));
return res.status(200).end();
}catch(e){return res.status(503).end();}
};