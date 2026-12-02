const crypto=require('node:crypto');
const redirect='https://site-lives.vercel.app/api/tiktok/callback';
const key='neblina:tiktok:sandbox:authorization';
async function redis(...args){
 const url=process.env.KV_REST_API_URL||process.env.STORAGE_REST_API_URL;
 const token=process.env.KV_REST_API_TOKEN||process.env.STORAGE_REST_API_TOKEN;
 if(!url||!token)throw Error('configuration');
 const r=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(args)});
 const d=await r.json();if(!r.ok||d.error)throw Error('storage');return d.result;
}
function equal(a,b){const x=Buffer.from(String(a||'')),y=Buffer.from(String(b||''));return x.length===y.length&&crypto.timingSafeEqual(x,y)}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');
 try{
 const secret=process.env.TIKTOK_ADMIN_SECRET;
 if(!secret||secret.length<32||!process.env.TIKTOK_SANDBOX_CLIENT_KEY?.trim()||!process.env.TIKTOK_SANDBOX_CLIENT_SECRET?.trim())throw Error('configuration');
 if(req.method==='POST'){
 const body=typeof req.body==='string'?Object.fromEntries(new URLSearchParams(req.body)):req.body||{};
 if(!equal(body.secret,secret))return res.status(403).send('Acesso negado');
 const state=crypto.randomBytes(32).toString('hex');
 await redis('SET','neblina:tiktok:sandbox:state:'+state,'1','EX',600);
 res.setHeader('Set-Cookie','tt_state='+state+'; Path=/api/tiktok/callback; HttpOnly; Secure; SameSite=Lax; Max-Age=600');
 const q=new URLSearchParams({client_key:process.env.TIKTOK_SANDBOX_CLIENT_KEY?.trim(),response_type:'code',scope:'user.info.basic,video.list',redirect_uri:redirect,state});
 return res.redirect(303,'https://www.tiktok.com/v2/auth/authorize/?'+q);
 }
 if(req.method!=='GET')return res.status(405).end();
 const q=req.query||{};
 if(q.error)return res.status(400).send('Autorização não concluída.');
 if(q.code||q.state){
 const cookie=(req.headers.cookie||'').match(/(?:^|;\s*)tt_state=([a-f0-9]{64})(?:;|$)/)?.[1];
 if(typeof q.state!=='string'||typeof q.code!=='string'||!cookie||!equal(cookie,q.state)||await redis('GETDEL','neblina:tiktok:sandbox:state:'+cookie)!=='1')return res.status(403).send('Autorização inválida ou expirada.');
 res.setHeader('Set-Cookie','tt_state=; Path=/api/tiktok/callback; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
 const r=await fetch('https://open.tiktokapis.com/v2/oauth/token/',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','Accept':'application/json'},body:new URLSearchParams({client_key:process.env.TIKTOK_SANDBOX_CLIENT_KEY?.trim(),client_secret:process.env.TIKTOK_SANDBOX_CLIENT_SECRET?.trim(),code:q.code,grant_type:'authorization_code',redirect_uri:redirect})});
 const d=await r.json();if(!r.ok||!d.access_token||!d.refresh_token||!String(d.scope).split(',').includes('video.list')){console.warn('TikTok token exchange failed',r.status,typeof d.error==='string'&&/^[a-z_]+$/.test(d.error)?d.error:'unknown');const desc=String(d.error_description||'').toLowerCase();const hints=['client_secret','client_key','redirect_uri','code_verifier','grant_type','authorization code','content-type','expired','invalid code','missing','required'];console.warn('TikTok rejection hints:',hints.filter(x=>desc.includes(x)).join(', ')||'unclassified');throw Error('authorization');}
 await redis('SET',key,JSON.stringify({...d,expires_at:Date.now()+Number(d.expires_in)*1000}));
 return res.status(200).send('Conta autorizada. Você pode fechar esta página.');
 }
 res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://www.tiktok.com; frame-ancestors 'none'");
 return res.send('<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Neblina | TikTok</title><body style="background:#0c0714;color:white;font:18px system-ui;padding:30px"><h1>Conectar TikTok — Sandbox</h1><form method="post"><label>Senha administrativa <input type="password" name="secret" required autocomplete="current-password"></label> <button>Autorizar conta</button></form></body></html>');
 }catch(e){const stage=['configuration','storage','authorization'].includes(e.message)?e.message:'unexpected';console.warn('TikTok callback stage:',stage);return res.status(503).send('Integração temporariamente indisponível. Etapa: '+stage);}
};