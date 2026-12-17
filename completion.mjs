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
