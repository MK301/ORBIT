import {createHash,timingSafeEqual} from 'node:crypto';
import {Problem,complete,conversation} from '../completion.mjs';

const digest=value=>createHash('sha256').update(value).digest();

function providers(){
  const options=[];
  const key=process.env.ORCAROUTER_API_KEY?.trim();
  if(key){
    const model=process.env.ORBIT_MODEL?.trim()||'deepseek/deepseek-v4-flash-vision-exp';
    options.push({label:'OrcaRouter',base:'https://api.orcarouter.ai/v1',model,id:model,temperature:0.2,limit:8192,key});
  }
  const azureKey=process.env.AZURE_OPENAI_API_KEY?.trim();
  const endpoint=process.env.AZURE_OPENAI_ENDPOINT?.trim().replace(/\/+$/,'');
  let warning='';
  if(azureKey||endpoint){
    if(!azureKey||!endpoint||!/^https:\/\/[a-z0-9-]+\.(services\.ai|openai)\.azure\.com(\/openai\/v1)?$/i.test(endpoint)){
      warning='Zkontroluj AZURE_OPENAI_API_KEY a AZURE_OPENAI_ENDPOINT ve Vercelu. Použij adresu služby bez /api/projects/.';
    }else{
      const base=endpoint.replace(/\/openai\/v1$/i,'')+'/openai/v1';
      const model=process.env.AZURE_OPENAI_DEPLOYMENT?.trim()||'gpt-6.3-astra';
      options.push({label:'Azure OpenAI',base,model,id:`azure:${base}:${model}`,limit:8192,key:azureKey,responses:true});
    }
  }
  if(!options.length)throw new Problem(503,warning||'Nastav ve Vercelu připojení Azure OpenAI nebo ORCAROUTER_API_KEY a proveď nové nasazení.');
  return {options,warning};
}

export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store');
  try{
    if(req.method!=='POST'||req.headers['content-type']!=='application/json')
      throw new Problem(400,'Očekávám POST s JSON.');
    const password=process.env.ORBIT_PASSWORD;
    if(!password||password.trim().length<16)
      throw new Problem(503,'Na Vercelu nastav ORBIT_PASSWORD (alespoň 16 znaků) a proveď nové nasazení.');
    const {action,password:input,messages,id}=req.body??{};
    if(typeof input!=='string'||!timingSafeEqual(digest(input),digest(password)))
      throw new Problem(401,'Nesprávné heslo k Orbitu.');
    const {options,warning}=providers();
    if(action==='status'){
      const models=options.map(({label,base,model,id})=>({label,base,model,id}));
      return res.status(200).json({...models[0],models,warning});
    }
    if(action!=='chat')throw new Problem(400,'Neznámá operace.');
    const config=options.find(option=>option.id===id);
    if(!config)throw new Problem(409,'Model se změnil. Přihlas se znovu.');
    const chat=conversation(messages);
    if(JSON.stringify(chat).length>750000)throw new Problem(413,'Konverzace je příliš dlouhá. Otevři nový chat.');
    if(config.responses&&req.body.stream===true){
      const send=event=>{
        if(!res.headersSent)res.setHeader('Content-Type','application/x-ndjson; charset=utf-8');
        res.write(JSON.stringify(event)+'\n');
      };
      const answer=await complete(config,chat,false,delta=>send({delta}));
      send({answer});
      return res.end();
    }
    return res.status(200).json(await complete(config,chat));
  }catch(err){
    const error=err instanceof Problem?err.message:'Komunikace s API selhala.';
    if(res.headersSent)return res.end(JSON.stringify({error})+'\n');
    return res.status(err instanceof Problem?err.status:502).json({error});
  }
}
