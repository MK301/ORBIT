import {createHash,timingSafeEqual} from 'node:crypto';
import {Problem,complete,conversation} from '../completion.mjs';

const digest=value=>createHash('sha256').update(value).digest();

export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store');
  try{
    if(req.method!=='POST'||req.headers['content-type']!=='application/json')
      throw new Problem(400,'Očekávám POST s JSON.');
    const password=process.env.ORBIT_PASSWORD;
    const key=process.env.ORCAROUTER_API_KEY?.trim();
    if(!key||!password||password.trim().length<16)
      throw new Problem(503,'Na Vercelu nastav ORCAROUTER_API_KEY a ORBIT_PASSWORD (alespoň 16 znaků) a proveď nové nasazení.');
    const {action,password:input,messages,id}=req.body??{};
    if(typeof input!=='string'||!timingSafeEqual(digest(input),digest(password)))
      throw new Problem(401,'Nesprávné heslo k Orbitu.');
    const model=process.env.ORBIT_MODEL?.trim()||'deepseek/deepseek-v4-flash-vision-exp';
    const config={base:'https://api.orcarouter.ai/v1',model,id:model,temperature:0.2,limit:8192};
    if(action==='status')return res.status(200).json(config);
    if(action!=='chat')throw new Problem(400,'Neznámá operace.');
    if(id!==model)throw new Problem(409,'Model se změnil. Přihlas se znovu.');
    const chat=conversation(messages);
    if(JSON.stringify(chat).length>750000)throw new Problem(413,'Konverzace je příliš dlouhá. Otevři nový chat.');
    return res.status(200).json(await complete({...config,key},chat));
  }catch(err){
    if(err instanceof Problem)return res.status(err.status).json({error:err.message});
    return res.status(502).json({error:err.name==='TimeoutError'?'API neodpovědělo do 90 sekund.':'Komunikace s API selhala.'});
  }
}
