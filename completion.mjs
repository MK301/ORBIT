export class Problem extends Error {
  constructor(status,message){super(message);this.status=status}
}
export function conversation(messages){
  if(!Array.isArray(messages)||messages.at(-1)?.role!=='user'||!messages.every(m=>['user','assistant'].includes(m?.role)&&typeof m.content==='string'))
    throw new Problem(400,'Neplatná konverzace.');
  return messages.map(({role,content})=>({role,content}));
}
export async function complete(p,messages,test=false){
  const headers={'Content-Type':'application/json'};
  if(p.responses)headers['api-key']=p.key;
  else if(p.key)headers.Authorization='Bearer '+p.key;
  const payload=p.responses
    ? {model:p.model,input:messages,store:false,max_output_tokens:p.limit}
    : {model:p.model,messages,temperature:p.temperature,max_tokens:test?Math.min(256,p.limit):p.limit,stream:false};
  const response=await fetch(p.base+(p.responses?'/responses':'/chat/completions'),{
    method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(90000),
    body:JSON.stringify(payload)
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
  if(p.responses){
    if(result?.status!=='completed'||!Array.isArray(result.output))
      throw new Problem(502,'Azure nedokončilo odpověď. Zkontroluj limit tokenů a stav nasazení.');
    const content=result.output.filter(item=>item?.type==='message'&&Array.isArray(item.content))
      .flatMap(item=>item.content).map(part=>part?.type==='output_text'?part.text:part?.type==='refusal'?part.refusal:null)
      .filter(value=>typeof value==='string').join('\n');
    if(!content.trim())throw new Problem(502,'Azure nevrátilo textovou odpověď.');
    return {content,tokens:result.usage?.total_tokens??null};
  }
  const content=result?.choices?.[0]?.message?.content;
  if(test && result?.choices?.[0]?.message && result.choices[0].finish_reason==='length') return;
  if(typeof content!=='string'||!content.trim()) throw new Problem(502,'API nevrátilo text. Zkontroluj formát Chat Completions a limit tokenů.');
  return {content,tokens:result.usage?.total_tokens??null};
}
