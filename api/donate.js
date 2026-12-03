const crypto=require('node:crypto');
const origin='https://site-lives.vercel.app';
module.exports=async(req,res)=>{
res.setHeader('Cache-Control','no-store');
const token=process.env.MP_ACCESS_TOKEN;
const enabled=process.env.MP_DONATIONS_ENABLED==='true'&&!!token;
if(req.method==='GET')return res.json({enabled});
if(req.method!=='POST')return res.status(405).end();
if(req.headers.origin!==origin)return res.status(403).end();
if(!enabled)return res.status(503).json({error:'Doações automáticas ainda indisponíveis'});
try{
const b=typeof req.body==='string'?JSON.parse(req.body):req.body||{};
const cents=Math.round(Number(b.amount)*100);
if(!Number.isSafeInteger(cents)||cents<100||cents>100000)return res.status(400).json({error:'Valor permitido: R$ 1 a R$ 1.000'});
const id=crypto.randomUUID();
const r=await fetch('https://api.mercadopago.com/checkout/preferences',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({items:[{id:'apoio-neblina',title:'Apoio voluntário ao projeto',quantity:1,currency_id:'BRL',unit_price:cents/100}],external_reference:'neblina:'+id,back_urls:{success:origin+'/#apoio',pending:origin+'/#apoio',failure:origin+'/#apoio'},payment_methods:{excluded_payment_types:[{id:'credit_card'},{id:'debit_card'},{id:'ticket'}],installments:1}})});
const d=await r.json();if(!r.ok||!d.init_point)return res.status(502).json({error:'Não foi possível iniciar o pagamento'});
const u=new URL(d.init_point);if(u.protocol!=='https:'||!/(^|\.)mercadopago\.com(\.br)?$/.test(u.hostname))return res.status(502).end();
return res.json({url:u.href});
}catch(e){return res.status(503).json({error:'Serviço temporariamente indisponível'});}
};