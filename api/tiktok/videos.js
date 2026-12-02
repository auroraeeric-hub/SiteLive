const crypto=require('node:crypto');
const key='neblina:tiktok:sandbox:authorization', lock=key+':lock';
async function redis(...args){
 const r=await fetch(process.env.KV_REST_API_URL,{method:'POST',headers:{Authorization:'Bearer '+process.env.KV_REST_API_TOKEN,'Content-Type':'application/json'},body:JSON.stringify(args)});
 const d=await r.json();if(!r.ok||d.error)throw Error('storage');return d.result;
}
async function auth(){
 const raw=await redis('GET',key);if(!raw)throw Error('not_connected');
 let a=JSON.parse(raw);if(a.expires_at>Date.now()+300000)return a;
 const id=crypto.randomUUID();if(await redis('SET',lock,id,'NX','EX',60)!=='OK')throw Error('refresh_busy');
 try{
 a=JSON.parse(await redis('GET',key));if(a.expires_at>Date.now()+300000)return a;
 const r=await fetch('https://open.tiktokapis.com/v2/oauth/token/',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','Accept':'application/json'},body:new URLSearchParams({client_key:process.env.TIKTOK_SANDBOX_CLIENT_KEY.trim(),client_secret:process.env.TIKTOK_SANDBOX_CLIENT_SECRET.trim(),grant_type:'refresh_token',refresh_token:a.refresh_token}),signal:AbortSignal.timeout(15000)});
 const d=await r.json();if(!r.ok||!d.access_token||!d.refresh_token||!Number(d.expires_in))throw Error('refresh');
 const next={...a,...d,expires_at:Date.now()+Number(d.expires_in)*1000};
 const saved=await redis('EVAL',"if redis.call('GET',KEYS[1]) == ARGV[1] and redis.call('GET',KEYS[2]) == ARGV[2] then return redis.call('SET',KEYS[2],ARGV[3]) else return 0 end",2,lock,key, id,JSON.stringify(a),JSON.stringify(next));
 if(saved!=='OK')throw Error('refresh_conflict');return next;
 }finally{await redis('EVAL',"if redis.call('GET',KEYS[1]) == ARGV[1] then return redis.call('DEL',KEYS[1]) else return 0 end",1,lock,id);}
}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');if(req.method!=='GET')return res.status(405).end();
 try{
 const a=await auth();
 const r=await fetch('https://open.tiktokapis.com/v2/video/list/?fields=id,title,video_description,cover_image_url,share_url,create_time',{method:'POST',headers:{Authorization:'Bearer '+a.access_token,'Content-Type':'application/json'},body:JSON.stringify({max_count:6}),signal:AbortSignal.timeout(15000)});
 const d=await r.json();if(!r.ok||d.error?.code!=='ok'||!Array.isArray(d.data?.videos))throw Error('video_list');
 const videos=d.data.videos.map(v=>({id:String(v.id),title:v.title||v.video_description||'Vídeo no TikTok',thumbnail:v.cover_image_url,publishedAt:new Date(v.create_time*1000).toISOString(),url:v.share_url})).sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt));
 res.setHeader('Cache-Control','public, s-maxage=300, stale-while-revalidate=60');return res.status(200).json({videos,mode:'sandbox'});
 }catch(e){console.warn('TikTok feed stage:', ['storage','not_connected','refresh_busy','refresh','refresh_conflict','video_list'].includes(e.message)?e.message:'unexpected');return res.status(503).json({error:'Vídeos temporariamente indisponíveis'});}
};