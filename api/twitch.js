let token, expires=0;
async function getToken(){
 if(token && Date.now()<expires) return token;
 const r=await fetch('https://id.twitch.tv/oauth2/token',{method:'POST',body:new URLSearchParams({client_id:process.env.TWITCH_CLIENT_ID,client_secret:process.env.TWITCH_CLIENT_SECRET,grant_type:'client_credentials'})});
 if(!r.ok) throw Error('auth');
 const d=await r.json(); token=d.access_token; expires=Date.now()+Math.max(0,d.expires_in-60)*1000; return token;
}
module.exports=async function(req,res){
 if(req.method!=='GET') return res.status(405).end();
 res.setHeader('Cache-Control','no-store');
 try{
 if(!process.env.TWITCH_CLIENT_ID||!process.env.TWITCH_CLIENT_SECRET||!process.env.TWITCH_USERNAME) throw Error('configuration');
 const query=async()=>fetch('https://api.twitch.tv/helix/streams?'+new URLSearchParams({user_login:process.env.TWITCH_USERNAME}),{headers:{'Client-Id':process.env.TWITCH_CLIENT_ID,Authorization:'Bearer '+await getToken()}});
 let r=await query(); if(r.status===401){token=null;r=await query();}
 if(!r.ok) throw Error('upstream');
 const d=await r.json(); if(!Array.isArray(d.data)) throw Error('response');
 const s=d.data[0];res.setHeader('Cache-Control','public, s-maxage=30, stale-while-revalidate=15');
 return res.status(200).json({live:!!s,title:s?.title||'',viewers:s?.viewer_count||0,thumbnail:s?.thumbnail_url?.replace('{width}','640').replace('{height}','360')||''});
 }catch(e){return res.status(503).json({live:null,error:'Status temporariamente indisponível'});}
};
