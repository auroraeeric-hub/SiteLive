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
const existing=await redis('HGET',key,id);if(existing&&JSON.parse(existing).status!=='pending_reconciliation')return res.status(200).end();
const t=await json('https://oauth.livepix.gg/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'client_credentials',client_id:process.env.LIVEPIX_CLIENT_ID.trim(),client_secret:process.env.LIVEPIX_CLIENT_SECRET.trim(),scope:'payments:read messages:read'})});
const p=(await json('https://api.livepix.gg/v2/payments/'+encodeURIComponent(id),{headers:{Authorization:'Bearer '+t.access_token}})).data;
if(!p||p.id!==id||p.currency!=='BRL'||!Number.isSafeInteger(p.amount)||p.amount<=0||!Number.isFinite(Date.parse(p.createdAt)))return res.status(422).end();
if(Date.parse(p.createdAt)<since)return res.status(200).end();
const record={id,amountCents:p.amount,currency:'BRL',createdAt:p.createdAt,source:'livepix',feeCents:null,netCents:null,status:'pending_reconciliation'};
const inserted=await redis('HSETNX',key,id,JSON.stringify(record));
if(inserted===1&&process.env.DISCORD_DONATIONS_ENABLED==='true'&&process.env.DISCORD_DONATIONS_WEBHOOK){
try{
const u=new URL(process.env.DISCORD_DONATIONS_WEBHOOK);
if(u.protocol==='https:'&&u.hostname==='discord.com'&&/^\/api\/webhooks\/\d+\/[\w-]+$/.test(u.pathname)&&!u.username&&!u.password&&!u.search&&!u.hash){
const response=await fetch(u.href,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'Neblina • Projeto',allowed_mentions:{parse:[]},embeds:[{title:'Nova contribuição LivePix',description:'Uma contribuição foi registrada. O valor líquido e a destinação à meta serão conferidos no painel.',color:10118359,fields:[{name:'Valor bruto',value:(p.amount/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}],timestamp:new Date().toISOString()}]}),signal:AbortSignal.timeout(5000)});
if(!response.ok)console.warn('Discord donation notification failed',response.status);
}
}catch(e){console.warn('Discord donation notification unavailable');}
}
if(typeof p.proof==='string'&&p.proof&&typeof p.reference==='string'&&p.reference){
const q=new URLSearchParams({proof:p.proof,reference:p.reference,currency:'BRL',limit:'100'});
const messages=(await json('https://api.livepix.gg/v2/messages?'+q,{headers:{Authorization:'Bearer '+t.access_token}})).data;
const matches=Array.isArray(messages)?messages.filter(m=>m.proof===p.proof&&m.reference===p.reference&&m.currency==='BRL'):[];
const m=matches.length===1?matches[0]:null;
// Only reconcile the unambiguous case. Covered fees require statement verification.
if(m&&m.coverFees===false&&m.amount===p.amount&&Number.isSafeInteger(m.fee)&&m.fee>=0&&m.fee<=p.amount){
const raw=await redis('HGET',key,id),prev=JSON.parse(raw);
if(prev.status==='pending_reconciliation'&&prev.amountCents===p.amount){
const next={...prev,feeCents:m.fee,netCents:p.amount-m.fee,status:'reconciled',reconciledAt:new Date().toISOString(),reconciliationSource:'livepix_message'};
await redis('EVAL',"if redis.call('HGET',KEYS[1],ARGV[1])~=ARGV[2] then return 0 end; redis.call('HSET',KEYS[1],ARGV[1],ARGV[3]); return 1",1,key,id,raw,JSON.stringify(next));
}
}
}
return res.status(200).end();
}catch(e){return res.status(503).end();}
};