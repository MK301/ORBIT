import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';

const host='127.0.0.1:4174';
const assets=new Map([['/','index.html'],['/app.js','app.js'],['/ui.css','ui.css']]);
let provider=null;
let windowEnd=0, requests=0;
class Problem extends Error {
  constructor(status,message){super(message);this.status=status}
}
function parseProvider(data){
  const url=new URL(data.base);
  const local=['127.0.0.1','localhost','[::1]'].includes(url.hostname);
  if((url.protocol!=='https:' && !(local && url.protocol==='http:')) ||
    url.username || url.password || url.search || url.hash || url.host===host)
    throw new Problem(400,'Použij HTTPS nebo místní HTTP bez parametrů a přihlašovacích údajů.');
  if(!data.model?.trim() || typeof data.key!=='string' || (!local && !data.key.trim()) ||
    !Number.isInteger(data.limit) || data.limit<1 || data.limit>128000 ||
    !Number.isFinite(data.temperature) || data.temperature<0 || data.temperature>2)
    throw new Problem(400,'Zkontroluj model, klíč, teplotu a limit tokenů.');
  return {id:randomUUID(),base:url.href.replace(/\/+$/,''),model:data.model.trim(),
    key:data.key.trim(),limit:data.limit,temperature:data.temperature};
}
async function complete(p,messages,test=false){
  const headers={'Content-Type':'application/json'};
  if(p.key) headers.Authorization='Bearer '+p.key;
  const response=await fetch(p.base+'/chat/completions',{
    method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(90000),
    body:JSON.stringify({model:p.model,messages,temperature:p.temperature,max_tokens:test?Math.min(256,p.limit):p.limit,stream:false})
  });
  if(!response.ok){
    await response.body?.cancel();
    throw new Problem(502,`API vrátilo HTTP ${response.status}. Zkontroluj URL, model a oprávnění klíče.`);
  }
  let text='';
  for await(const chunk of response.body.pipeThrough(new TextDecoderStream())){
    text+=chunk;
    if(text.length>4000000) throw new Problem(502,'Odpověď je příliš velká.');
  }
  let result;
  try{result=JSON.parse(text)}catch{throw new Problem(502,'API nevrátilo JSON.')}
  const content=result?.choices?.[0]?.message?.content;
  if(test && result?.choices?.[0]?.message && result.choices[0].finish_reason==='length') return;
  if(typeof content!=='string'||!content.trim()) throw new Problem(502,'API nevrátilo text. Zkontroluj formát Chat Completions a limit tokenů.');
  return {content,tokens:result.usage?.total_tokens??null};
}
createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; img-src 'self' data:");
  res.setHeader('X-Content-Type-Options','nosniff');
  const json=(data,status=200)=>{
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
    res.end(JSON.stringify(data));
  };
  try{
    if(req.headers.host!==host) throw new Problem(403,'Neplatný host.');
    if(req.method==='GET'&&assets.has(req.url)){
      const name=assets.get(req.url);
      const body=await readFile(new URL(name,import.meta.url));
      res.setHeader('Content-Type',({'app.js':'text/javascript','ui.css':'text/css','index.html':'text/html'})[name]+'; charset=utf-8');
      return res.end(body);
    }
    if(req.method!=='POST'||req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json')
      throw new Problem(403,'Požadavek není povolen.');
    if(Date.now()>windowEnd){windowEnd=Date.now()+60000;requests=0}
    if(++requests>40) throw new Problem(429,'Příliš mnoho požadavků. Počkej minutu.');
    req.setEncoding('utf8');
    let body='';
    for await(const chunk of req){
      body+=chunk;
      if(body.length>750000) throw new Problem(413,'Konverzace je příliš dlouhá. Otevři nový chat.');
    }
    const data=JSON.parse(body);
    if(req.url==='/connect'){
      const candidate=parseProvider(data);
      await complete(candidate,[{role:'user',content:'Reply OK.'}],true);
      provider=candidate;
    }else if(req.url==='/disconnect'){
      if(data.id===provider?.id) provider=null;
    }else if(req.url==='/chat'){
      if(!provider||provider.id!==data.id) throw new Problem(409,'Připojení se změnilo. Obnov stránku a zkontroluj model.');
      const messages=data.messages;
      if(!Array.isArray(messages)||messages.at(-1)?.role!=='user'||!messages.every(m=>['user','assistant'].includes(m?.role)&&typeof m.content==='string'))
        throw new Problem(400,'Neplatná konverzace.');
      return json(await complete(provider,messages.map(({role,content})=>({role,content}))));
    }else if(req.url!=='/status') throw new Problem(404,'Neznámá cesta.');
    const {key,...info}=provider??{};
    json(provider?info:null);
  }catch(err){
    if(err instanceof Problem) return json({error:err.message},err.status);
    if(err.code==='ERR_INVALID_URL'||err instanceof SyntaxError) return json({error:'Neplatná adresa nebo JSON.'},400);
    json({error:err.name==='TimeoutError'?'API neodpovědělo do 90 sekund.':'Spojení selhalo. Zkontroluj adresu a dostupnost serveru.'},502);
  }
}).listen(4174,'127.0.0.1',()=>console.log(`Workspace: http://${host}`));
