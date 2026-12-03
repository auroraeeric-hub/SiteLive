const crypto=require('node:crypto');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
async function redis(...args){const r=await fetch(process.env.KV_REST_API_URL,{method:'POST',headers:{Authorization:'Bearer '+process.env.KV_REST_API_TOKEN,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(8000)});const d=await r.json();if(!r.ok||d.error)throw Error('storage');return d.result;}
module.exports=async(req,res)=>{
res.setHeader('Cache-Control','no-store');
if(req.method!=='POST')return res.status(405).end();
if(req.headers.origin!=='https://site-lives.vercel.app')return res.status(403).end();
try{
const session=(req.headers.cookie||'').match(/(?:^|;\s*)neblina_session=([a-f0-9]{64})(?:;|$)/)?.[1];
if(!session||!await redis('GET','neblina:admin:'+session))return res.status(401).end();
const b=typeof req.body==='string'?JSON.parse(req.body):req.body||{};
if(typeof b.id!=='string'||!/^[a-zA-Z0-9-]{1,80}$/.test(b.id)||!Number.isSafeInteger(b.index)||b.index<0||typeof b.revision!=='string')return res.status(400).end();
const pk='neblina:livepix:payments',sk='neblina:site:state',bk=sk+':backup';
const [raw,sraw]=await Promise.all([redis('HGET',pk,b.id),redis('GET',sk)]);
if(!raw||!sraw)return res.status(409).json({error:'Salve o estado inicial do projeto antes de distribuir contribuições.'});
if(hash(sraw)!==b.revision)return res.status(409).end();
const p=JSON.parse(raw),s=JSON.parse(sraw),item=s.items?.[b.index];
if(p.status!=='reconciled'||!Number.isSafeInteger(p.netCents)||p.netCents<=0||!item||item.nome!==b.name)return res.status(409).end();
const current=Math.round(Number(item.arrec||0)*100),target=Math.round(Number(item.preco||0)*100),farm=Math.round(Number(item.farm||0)*100);
if(![current,target,farm].every(Number.isSafeInteger)||current<0||farm<0||target<=0||current+farm+p.netCents>target)return res.status(422).json({error:'O valor excede o saldo restante desta meta.'});
item.arrec=(current+p.netCents)/100;
const next=JSON.stringify(s),payment=JSON.stringify({...p,status:'allocated',allocatedAt:new Date().toISOString(),goalName:item.nome});
const ok=await redis('EVAL',"if redis.call('HGET',KEYS[1],ARGV[1])~=ARGV[2] or redis.call('GET',KEYS[2])~=ARGV[3] then return 0 end; redis.call('SET',KEYS[3],ARGV[3],'EX',604800); redis.call('SET',KEYS[2],ARGV[4]); redis.call('HSET',KEYS[1],ARGV[1],ARGV[5]); return 1",3,pk,sk,bk,b.id,raw,sraw,next,payment);
return ok?res.json({ok:true,revision:hash(next)}):res.status(409).end();
}catch(e){return res.status(503).end();}
};