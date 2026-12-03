const origin='https://site-lives.vercel.app';
module.exports=async(req,res)=>{
res.setHeader('Cache-Control','no-store');
const enabled=process.env.LIVEPIX_ENABLED==='true';
const username=process.env.LIVEPIX_USERNAME||'';
const ready=enabled&&/^[a-zA-Z0-9_.-]{1,32}$/.test(username);
if(req.method!=='GET')return res.status(405).end();
return res.json({provider:'livepix',enabled:ready,...(ready?{url:'https://livepix.gg/'+encodeURIComponent(username)}:{})});
};