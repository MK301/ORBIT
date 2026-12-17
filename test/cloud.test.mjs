import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import handler from '../api/orbit.js';

const password=randomUUID(), key=randomUUID();
const req={method:'POST',headers:{'content-type':'application/json'}};
async function stream(t,events){
  process.env.ORBIT_PASSWORD=password;
  process.env.AZURE_OPENAI_API_KEY=randomUUID();
  process.env.AZURE_OPENAI_ENDPOINT='https://example.openai.azure.com';
  delete process.env.ORCAROUTER_API_KEY;
  const {data:{id}}=await call({action:'status',password});
  const upstream=t.mock.method(globalThis,'fetch',async()=>new Response(new ReadableStream({
    start(controller){
      for(const event of events){
        const bytes=new TextEncoder().encode(`data: ${JSON.stringify(event)}\r\n\r\n`);
        for(const byte of bytes)controller.enqueue(Uint8Array.of(byte));
      }
      controller.close();
    }
  }),{headers:{'Content-Type':'text/event-stream'}}));
  const chunks=[];
  const res={
    setHeader(){},
    write(chunk){this.headersSent=true;chunks.push(JSON.parse(chunk))},
    end(chunk){if(chunk)this.write(chunk)}
  };
  await handler({...req,body:{id,action:'chat',password,stream:true,messages:[{role:'user',content:'test'}]}},res);
  assert.equal(JSON.parse(upstream.mock.calls[0].arguments[1].body).stream,true);
  return chunks;
}

test('Azure streams split UTF-8 text and returns a complete answer once',async t=>{
  const chunks=await stream(t,[
    {type:'response.output_text.delta',delta:'Čau'},
    {type:'response.completed',response:{status:'completed',usage:{total_tokens:4},
      output:[{type:'message',content:[{type:'output_text',text:'Čau'}]}]}}
  ]);
  assert.deepEqual(chunks,[{delta:'Čau'},{answer:{content:'Čau',tokens:4}}]);
});

test('An interrupted Azure stream reports an error instead of success',async t=>{
  const chunks=await stream(t,[{type:'response.output_text.delta',delta:'část'}]);
  assert.match(chunks[1].error,/před dokončením/);
});
async function call(body){
  const res={
    setHeader(){},
    status(code){this.code=code;return this},
    json(data){return {status:this.code,data}}
  };
  return handler({...req,body},res);
}

test('Missing configuration and incorrect passwords fail before contacting the provider',async t=>{
  const upstream=t.mock.method(globalThis,'fetch',()=>{throw new Error('Unexpected request')});
  delete process.env.ORBIT_PASSWORD;
  assert.equal((await call({action:'status'})).status,503);
  process.env.ORBIT_PASSWORD=password;
  process.env.ORCAROUTER_API_KEY=key;
  assert.equal((await call({action:'chat',password:'invalid'})).status,401);
  assert.equal(upstream.mock.callCount(),0);
});

test('Only server configuration controls the upstream model, URL and credentials',async t=>{
  process.env.ORBIT_PASSWORD=password;
  process.env.ORCAROUTER_API_KEY=key;
  process.env.ORBIT_MODEL='example/model';
  const session=await call({action:'status',password});
  assert.equal(session.status,200);
  assert.ok(!JSON.stringify(session).includes(key));
  const upstream=t.mock.method(globalThis,'fetch',async()=>Response.json({
    choices:[{message:{content:'ok'}}],usage:{total_tokens:3}
  }));
  const body={action:'chat',password,id:session.data.id,model:'other',base:'https://example.org'};
  assert.equal((await call({...body,messages:[{role:'system',content:'text'}]})).status,400);
  const messages=[{role:'user',content:'Hello'}];
  assert.deepEqual((await call({...body,messages})).data,{content:'ok',tokens:3});
  assert.equal(upstream.mock.callCount(),1);
  const [url,options]=upstream.mock.calls[0].arguments;
  assert.equal(url,'https://api.orcarouter.ai/v1/chat/completions');
  assert.equal(options.headers.Authorization,`Bearer ${key}`);
  assert.equal(JSON.parse(options.body).model,session.data.id);
  assert.deepEqual(JSON.parse(options.body).messages,messages);
  assert.ok(!options.body.includes(password));
});

test('Azure uses its own key and Responses API, including when OrcaRouter is also configured',async t=>{
  const azureKey=randomUUID();
  process.env.ORBIT_PASSWORD=password;
  process.env.ORCAROUTER_API_KEY=key;
  process.env.AZURE_OPENAI_API_KEY=azureKey;
  process.env.AZURE_OPENAI_ENDPOINT='https://example.services.ai.azure.com/openai/v1/';
  process.env.AZURE_OPENAI_DEPLOYMENT='my-deployment';
  const session=await call({action:'status',password});
  assert.ok(!JSON.stringify(session).includes(azureKey));
  const azure=session.data.models[1];
  const upstream=t.mock.method(globalThis,'fetch',async()=>Response.json({
    status:'completed',output:[{type:'reasoning'},{type:'message',content:[
      {type:'output_text',text:'první'},{type:'output_text',text:'druhý'}
    ]}],usage:{total_tokens:15}
  }));
  const messages=[{role:'user',content:'Ahoj'},{role:'assistant',content:'Čau'},{role:'user',content:'Pokračuj'}];
  const result=await call({action:'chat',password,id:azure.id,messages,base:'https://example.org'});
  assert.deepEqual(result.data,{content:'první\ndruhý',tokens:15});
  const [url,options]=upstream.mock.calls[0].arguments;
  assert.equal(url,'https://example.services.ai.azure.com/openai/v1/responses');
  assert.equal(options.headers['api-key'],azureKey);
  assert.equal(options.headers.Authorization,undefined);
  assert.deepEqual(JSON.parse(options.body),{model:'my-deployment',input:messages,store:false,max_output_tokens:8192});
  delete process.env.ORCAROUTER_API_KEY;
  assert.equal((await call({action:'status',password})).data.id,azure.id);
  process.env.AZURE_OPENAI_ENDPOINT='https://example.org';
  assert.equal((await call({action:'chat',password,id:azure.id,messages})).status,503);
  assert.equal(upstream.mock.callCount(),1);
});
