import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import handler from '../api/orbit.js';

const password=randomUUID(), key=randomUUID();
const req={method:'POST',headers:{'content-type':'application/json'}};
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
