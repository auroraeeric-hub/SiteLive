const crypto=require('node:crypto');
const origin='https://site-lives.vercel.app', prefix='neblina:admin:', stateKey='neblina:site:state';
async function redis(...args){const r=await fetch(process.env.KV_REST_API_URL,{method:'POST',signal:AbortSignal.timeout(8000),headers:{Authorization:'Bearer '+process.env.KV_REST_API_TOKEN,'Content-Type':'application/json'},body:JSON.stringify(args)});const d=await r.json();if(!r.ok||d.error)throw Error('storage');return d.result;}
const hash=s=>crypto.createHash('sha256').update(s).digest();
const cookie=req=>(req.headers.cookie||'').match(/(?:^|;\s*)neblina_session=([a-f0-9]{64})(?:;|$)/)?.[1];
module.exports=async(req,res)=>{
res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
try{
const action=req.query.action||'session', token=cookie(req);
if(req.method==='GET'&&action==='state'){const raw=await redis('GET',stateKey);return res.json({state:raw?JSON.parse(raw):null,revision:raw?hash(raw).toString('hex'):'initial'});}
if(req.method==='GET'&&action==='session')return res.json({authenticated:!!(token&&await redis('GET',prefix+token))});
if(req.method!=='POST')return res.status(405).end();
if(req.headers.origin!==origin)return res.status(403).end();
const body=typeof req.body==='string'?JSON.parse(req.body):req.body||{};
if(action==='login'){
const secret=process.env.SITE_ADMIN_SECRET;if(!secret||secret.length<32)return res.status(503).json({error:'Senha administrativa não configurada'});
const ip=String(req.headers['x-real-ip']||req.headers['x-forwarded-for']||'unknown').split(',')[0];const k=prefix+'attempt:'+hash(ip).toString('hex');
const count=await redis('EVAL',"local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],900) end; return n",1,k);
if(count>8)return res.status(429).json({error:'Muitas tentativas. Aguarde 15 minutos.'});
if(typeof body.secret!=='string'||!crypto.timingSafeEqual(hash(body.secret),hash(secret)))return res.status(403).json({error:'Senha incorreta'});
if(token)await redis('DEL',prefix+token);const t=crypto.randomBytes(32).toString('hex');await redis('SET',prefix+t,'1','EX',28800);await redis('DEL',k);
res.setHeader('Set-Cookie','neblina_session='+t+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=28800');return res.json({ok:true});
}
if(!token||!await redis('GET',prefix+token))return res.status(401).end();
if(action==='logout'){await redis('DEL',prefix+token);res.setHeader('Set-Cookie','neblina_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0');return res.json({ok:true});}
if(action==='state'){const s=body.state;if(!s||typeof s!=='object'||Array.isArray(s)||!s.perfil||!['items','farm','vendas','drops','invest','gastos','saldo','prom','cot','projetos','time'].every(k=>Array.isArray(s[k])))return res.status(400).end();const raw=JSON.stringify(s);if(Buffer.byteLength(raw)>3000000)return res.status(413).end();const old=await redis('GET',stateKey);if(body.revision!==(old?hash(old).toString('hex'):'initial'))return res.status(409).json({error:'Dados atualizados em outra sessão'});const ok=await redis('EVAL',"local old=redis.call('GET',KEYS[1]); if (old or '')~=ARGV[2] then return 0 end; if old then redis.call('SET',KEYS[2],old,'EX',604800) end; redis.call('SET',KEYS[1],ARGV[1]); return 1",2,stateKey,stateKey+':backup',raw,old||'');if(!ok)return res.status(409).end();return res.json({ok:true,revision:hash(raw).toString('hex')});}
return res.status(404).end();
}catch(e){return res.status(503).json({error:'Serviço temporariamente indisponível'});}
};