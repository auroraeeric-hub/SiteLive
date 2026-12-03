const crypto=require('node:crypto');
module.exports=async(req,res)=>{
res.setHeader('Cache-Control','no-store');
if(req.method==='GET'){res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Content-Security-Policy',"default-src 'none'; form-action 'self'; frame-ancestors 'none'");return res.end('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Teste Discord</title><h1>Teste Discord</h1><p>Entre no painel administrativo antes de enviar. Nenhum valor real será registrado.</p><form method="post"><button>Enviar mensagem fictícia de R$ 50,00</button></form></html>');}
if(req.method!=='POST')return res.status(405).end();
if(req.headers.origin!=='https://site-lives.vercel.app')return res.status(403).end();
try{
const token=(req.headers.cookie||'').match(/(?:^|;\s*)neblina_session=([a-f0-9]{64})(?:;|$)/)?.[1];
if(!token)return res.status(401).end('Entre no painel administrativo primeiro.');
async function redis(...args){const r=await fetch(process.env.KV_REST_API_URL,{method:'POST',headers:{Authorization:'Bearer '+process.env.KV_REST_API_TOKEN,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(5000)});const d=await r.json();if(!r.ok||d.error)throw Error();return d.result;}
if(!await redis('GET','neblina:admin:'+token))return res.status(401).end('Sessão expirada.');
const u=new URL(process.env.DISCORD_DONATIONS_WEBHOOK);
if(u.protocol!=='https:'||u.hostname!=='discord.com'||!/^\/api\/webhooks\/\d+\/[\w-]+$/.test(u.pathname)||u.username||u.password||u.search||u.hash||u.port)return res.status(503).end('Webhook inválido.');
if(!await redis('SET','neblina:discord:test:cooldown','1','NX','EX',30))return res.status(429).end('Aguarde 30 segundos.');
const r=await fetch(u.href,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'Neblina • Projeto',allowed_mentions:{parse:[]},embeds:[{title:'💜 Nova contribuição LivePix — TESTE',description:'Mensagem fictícia. Nenhum pagamento foi realizado e nenhuma meta foi alterada.',color:10118359,fields:[{name:'Valor bruto fictício',value:'R$ 50,00'}],timestamp:new Date().toISOString()}]}),signal:AbortSignal.timeout(5000)});
return r.ok?res.status(200).end('Mensagem de teste enviada. Confira o Discord.'):res.status(502).end('Discord recusou o envio.');
}catch(e){return res.status(503).end('Teste indisponível. Confira a configuração.');}
};