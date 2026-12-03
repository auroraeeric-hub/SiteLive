async function redis(...args){const r=await fetch(process.env.KV_REST_API_URL,{method:'POST',headers:{Authorization:'Bearer '+process.env.KV_REST_API_TOKEN,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(8000)});const d=await r.json();if(!r.ok||d.error)throw Error('storage');return d.result;}
module.exports=async(req,res)=>{
res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
if(req.method!=='GET')return res.status(405).end();
try{
const session=(req.headers.cookie||'').match(/(?:^|;\s*)neblina_session=([a-f0-9]{64})(?:;|$)/)?.[1];
if(!session||!await redis('GET','neblina:admin:'+session))return res.status(401).end();
const key='neblina:livepix:payments';
const cursor=String(req.query.cursor||'0');if(!/^\d{1,20}$/.test(cursor))return res.status(400).end();
const page=await redis('HSCAN',key,cursor,'COUNT',100);
const entries=page[1]||[],payments=[];
for(let i=1;i<entries.length;i+=2){const p=JSON.parse(entries[i]);payments.push({id:p.id,amountCents:p.amountCents,feeCents:p.feeCents??null,netCents:p.netCents??null,createdAt:p.createdAt,status:p.status});}
payments.sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
return res.json({payments,nextCursor:String(page[0])});
}catch(e){return res.status(503).json({error:'Histórico temporariamente indisponível'});}
};