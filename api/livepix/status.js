let cached=null, pending=null;
async function token(){
if(cached&&cached.until>Date.now())return cached.value;
if(pending)return pending;
pending=(async()=>{const r=await fetch('https://oauth.livepix.gg/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'client_credentials',client_id:process.env.LIVEPIX_CLIENT_ID.trim(),client_secret:process.env.LIVEPIX_CLIENT_SECRET.trim(),scope:'account:read messages:read payments:read'}),signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error('oauth');const d=await r.json();if(!d.access_token)throw Error('token');cached={value:d.access_token,until:Date.now()+Math.max(0,(Number(d.expires_in)||0)-60)*1000};return cached.value;})().finally(()=>{pending=null});return pending;
}
module.exports=async(req,res)=>{
res.setHeader('Cache-Control','no-store');
if(req.method!=='GET')return res.status(405).end();
try{
const session=(req.headers.cookie||'').match(/(?:^|;\s*)neblina_session=([a-f0-9]{64})(?:;|$)/)?.[1];
if(!session)return res.status(401).end();
const rr=await fetch(process.env.KV_REST_API_URL,{method:'POST',headers:{Authorization:'Bearer '+process.env.KV_REST_API_TOKEN,'Content-Type':'application/json'},body:JSON.stringify(['GET','neblina:admin:'+session]),signal:AbortSignal.timeout(5000)});
const rd=await rr.json();if(!rr.ok||!rd.result)return res.status(401).end();
if(!process.env.LIVEPIX_CLIENT_ID||!process.env.LIVEPIX_CLIENT_SECRET)return res.status(503).json({connected:false,reason:'configuration'});
const t=await token();
const a=await fetch('https://api.livepix.gg/v2/account',{headers:{Authorization:'Bearer '+t},signal:AbortSignal.timeout(8000)});
if(!a.ok)return res.status(502).json({connected:false,reason:'account'});
const d=(await a.json()).data;
const matches=!!d&&String(d.username).toLowerCase()===String(process.env.LIVEPIX_USERNAME||'').toLowerCase();
return res.json({connected:matches,reason:matches?'ok':'account_mismatch',enabled:process.env.LIVEPIX_ENABLED==='true'});
}catch(e){return res.status(503).json({connected:false,reason:'integration_unavailable'});}
};