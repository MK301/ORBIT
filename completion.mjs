export class Problem extends Error {
  constructor(status,message){super(message);this.status=status}
}
export function conversation(messages){
  if(!Array.isArray(messages)||messages.at(-1)?.role!=='user'||!messages.every(m=>['user','assistant'].includes(m?.role)&&typeof m.content==='string'))
    throw new Problem(400,'Neplatná konverzace.');
  return messages.map(({role,content})=>({role,content}));
}
async function readEvents(body,onDelta){
  let buffer='';
  for await(const chunk of body.pipeThrough(new TextDecoderStream())){
    buffer+=chunk;
    if(buffer.length>4000000)throw new Problem(502,'Událost Azure je příliš velká.');
    const frames=buffer.split(/\r?\n\r?\n/);
    buffer=frames.pop();
    for(const frame of frames){
      const data=frame.split(/\r?\n/).filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trimStart()).join('\n');
      if(!data||data==='[DONE]')continue;
      let event;
      try{event=JSON.parse(data)}catch{throw new Problem(502,'Azure poslalo nečitelnou událost.')}
      if(event.type==='response.output_text.delta'&&typeof event.delta==='string')onDelta(event.delta);
      if(['response.completed','response.incomplete','response.failed'].includes(event.type))return event.response;
      if(event.type==='error')throw new Problem(502,'Azure ohlásilo chybu během generování odpovědi.');
    }
  }
  throw new Problem(502,'Přenos z Azure skončil před dokončením odpovědi.');
}

async function readJson(response){
  let text='';
  for await(const chunk of response.body.pipeThrough(new TextDecoderStream())){
    text+=chunk;
    if(text.length>4000000) throw new Problem(502,'Odpověď je příliš velká.');
  }
  try{return JSON.parse(text)}catch{throw new Problem(502,'API nevrátilo JSON.')}
}

export async function complete(p,messages,test=false,onDelta){
  const headers={'Content-Type':'application/json'};
  if(p.responses)headers['api-key']=p.key;
  else if(p.key)headers.Authorization='Bearer '+p.key;
  const payload=p.responses
    ? {model:p.model,input:messages,store:false,max_output_tokens:p.limit}
    : {model:p.model,messages,temperature:p.temperature,max_tokens:test?Math.min(256,p.limit):p.limit,stream:false};
  if(p.responses&&onDelta)payload.stream=true;
  const timeout=p.responses?240:90;
  const signal=AbortSignal.timeout(timeout*1000);
  let result;
  try{
    const response=await fetch(p.base+(p.responses?'/responses':'/chat/completions'),{
      method:'POST',headers,redirect:'error',signal,body:JSON.stringify(payload)
    });
    if(!response.ok){
      await response.body?.cancel();
      if(p.responses){
        const hints={
          400:'Zkontroluj podporu Responses API u nasazení a délku zprávy.',
          401:'Zkontroluj AZURE_OPENAI_API_KEY a zda klíč patří ke stejnému prostředku jako endpoint.',
          403:'Ověř, že prostředek povoluje přístup z Vercelu a ověřování klíčem.',
          404:'Porovnej AZURE_OPENAI_ENDPOINT a AZURE_OPENAI_DEPLOYMENT s údaji ve Foundry.',
          429:'Azure hlásí překročení kvóty nebo příliš mnoho požadavků. Zkus to později.'
        };
        throw new Problem(502,`Azure HTTP ${response.status}. ${hints[response.status]??'Zkontroluj dostupnost služby Azure.'}`);
      }
      throw new Problem(502,`API vrátilo HTTP ${response.status}. Zkontroluj URL, model a oprávnění klíče.`);
    }
    result=payload.stream&&response.headers.get('content-type')?.includes('text/event-stream')
      ?await readEvents(response.body,onDelta):await readJson(response);
  }catch(err){
    if(signal.aborted||err.name==='TimeoutError')throw new Problem(504,`API nedokončilo odpověď do ${timeout} sekund.`);
    if(p.responses&&err.cause?.code==='ENOTFOUND')throw new Problem(502,'Adresa Azure nebyla nalezena. Zkontroluj AZURE_OPENAI_ENDPOINT.');
    throw err;
  }
  if(p.responses){
    if(result?.incomplete_details?.reason==='max_output_tokens')
      throw new Problem(502,'Azure dosáhlo limitu výstupních tokenů. Požádej o kratší odpověď.');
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
