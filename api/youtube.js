module.exports=async function(req,res){
 if(req.method!=='GET')return res.status(405).end();
 res.setHeader('Cache-Control','no-store');
 try{
 const key=process.env.YOUTUBE_API_KEY,handle=process.env.YOUTUBE_HANDLE;
 if(!key||!handle)throw Error('configuration');
 async function get(path,params){
 const r=await fetch('https://www.googleapis.com/youtube/v3/'+path+'?'+new URLSearchParams({...params,key}));
 if(!r.ok)throw Error('upstream');return r.json();
 }
 const c=await get('channels',{part:'contentDetails',forHandle:handle});
 const playlistId=c.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
 if(!playlistId)throw Error('channel');
 const p=await get('playlistItems',{part:'snippet,contentDetails',playlistId,maxResults:'12'});
 const ids=(p.items||[]).map(x=>x.contentDetails?.videoId).filter(Boolean);
 const v=ids.length?await get('videos',{part:'snippet,status',id:ids.join(',')}):{items:[]};
 const videos=(v.items||[]).filter(x=>x.status?.privacyStatus==='public').sort((a,b)=>Date.parse(b.snippet.publishedAt)-Date.parse(a.snippet.publishedAt)).slice(0,6).map(x=>({id:x.id,title:x.snippet.title,publishedAt:x.snippet.publishedAt,thumbnail:x.snippet.thumbnails?.high?.url||x.snippet.thumbnails?.medium?.url||x.snippet.thumbnails?.default?.url||'',url:'https://www.youtube.com/watch?v='+x.id}));
 res.setHeader('Cache-Control','public, s-maxage=900, stale-while-revalidate=60');
 return res.status(200).json({videos});
 }catch(e){return res.status(503).json({error:'Vídeos temporariamente indisponíveis'});}
};
