const $=s=>document.querySelector(s);
const cloud=document.body.hasAttribute('data-cloud');
const localServer=!cloud&&location.origin==='http://127.0.0.1:4174';
let password='';
const historyKey=localServer?'orbit.chats':'orbit.pages.demo.chats';
$('#config').hidden=!localServer;
$('#localHelp').hidden=localServer||cloud;
$('#cloudInfo').hidden=!cloud;
$('#protocol').hidden=cloud;
$('#login').hidden=!cloud;
const icons={
  panel:'M3 4h18v16H3zM9 4v16',info:'M3 4h18v16H3zM15 4v16',
  plus:'M4 12h16M12 4v16',send:'M12 21V3M4 11l8-8 8 8',
  chat:'M3 4h18v13H9l-6 4zM8 9h8M8 13h5',
  code:'M7 6l-6 6 6 6M17 6l6 6-6 6M14 3l-4 18',
  logs:'M12 2l9 4v6q-1 6-9 10-8-4-9-10V6zM8 12l3 3 5-6',
  settings:'M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z',
  file:'M5 2h9l5 5v15H5zM14 2v6h5M9 12h6M9 16h6',
  cube:'M12 2l10 5v10l-10 5-10-5V7zM2 7l10 5 10-5M12 12v10',
  idea:'M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9ZM10 21h4',
  folder:'M2 5h8l3 3h9v12H2z',lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3'
};
const pages={chat:['AI Chat','chat'],editor:['Editor','code'],logs:['Logy','logs'],settings:['API','settings']};
function element(tag,text){
  const node=document.createElement(tag);
  node.textContent=text;
  return node;
}
for(const [page,[title,icon]] of Object.entries(pages)){
  const button=element('button',title);
  button.dataset.page=page;
  button.dataset.icon=icon;
  $('#tabs').append(button);
  if(page!=='settings') $('nav').append(button.cloneNode(true));
}
document.querySelectorAll('[data-icon]').forEach(el=>{
  el.insertAdjacentHTML('afterbegin',`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[el.dataset.icon]}"/></svg>`);
});
function wave(){
  const ctx=$('canvas').getContext('2d');
  const gradient=ctx.createLinearGradient(0,0,1100,0);
  ['#28eec500','#22d8bc','#6effdf','#72baff','#9a77ff','#9368ff00'].forEach((color,i)=>gradient.addColorStop(i/5,color));
  ctx.strokeStyle=ctx.fillStyle=gradient;
  for(let row=0;row<52;row++){
    ctx.beginPath();
    ctx.globalAlpha=.25+.55*row/52;
    for(let x=0;x<=1100;x+=4){
      const t=row/52, u=x/1100;
      const y=193+t*53 + Math.sin(Math.PI*u)**2*(74*Math.sin(11*u+3*t)+56*Math.cos(18*u-2*t)-58);
      ctx.lineTo(x,y);
      if(x%32===0 && row%5===0) ctx.fillRect(x-1,y-1,3,3);
    }
    ctx.stroke();
  }
  for(let i=1;i<170;i++){
    ctx.globalAlpha=.15+(i%10)*.06;
    const size=i%4;
    ctx.fillRect((i*157.3)%1100,(i*i*37)%270+20,size,size);
  }
}
wave();
const layout=$('#layout'), text=$('#text'), messages=$('#messages');
function notice(message=''){
  $('#notice').hidden=!message;
  $('#notice').textContent=message;
}
function activity(label){
  const time=new Date().toLocaleTimeString('cs',{hour:'2-digit',minute:'2-digit'});
  $('#activity').prepend(element('p',`${time} · ${label}`));
}
function page(id){
  layout.className='';
  notice();
  document.querySelectorAll('.page').forEach(p=>p.hidden=p.id!==id);
  document.querySelectorAll('nav button,#tabs button,#left [data-page]').forEach(b=>b.classList.toggle('selected',b.dataset.page===id));
  if(id==='chat') resize();
}
document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>page(b.dataset.page));
$('#menu').onclick=()=>layout.className=layout.className==='left'?'':'left';
$('#info').onclick=()=>layout.className=layout.className==='right'?'':'right';
$('#mask').onclick=()=>layout.className='';
document.onkeydown=e=>{if(e.key==='Escape')layout.className=''};

let provider=null, current=null, busy=false, chats=[];
let models=[];
const cloudModel=$('#cloudModel');
cloudModel.onchange=()=>{
  provider=models[cloudModel.selectedIndex];
  const draft=current?'':text.value;
  show(null);
  text.value=draft;
  resize();
};
try{if(!cloud)chats=JSON.parse(localStorage.getItem(historyKey)||'[]')}
catch{notice('Historii se nepodařilo načíst.')}
function save(){
  if(cloud)return;
  try{localStorage.setItem(historyKey,JSON.stringify(chats))}
  catch{notice('Historii nelze uložit do prohlížeče.')}
}
async function streamedAnswer(body,onDelta){
  let buffer='';
  for await(const chunk of body.pipeThrough(new TextDecoderStream())){
    const lines=(buffer+chunk).split('\n');
    buffer=lines.pop();
    for(const line of lines){
      const event=JSON.parse(line);
      if(event.error)throw new Error(event.error);
      if(event.answer)return event.answer;
      if(event.delta)onDelta(event.delta);
    }
  }
  throw new Error('Přenos odpovědi byl přerušen.');
}
async function api(route,data={},onDelta){
  if(!localServer&&!cloud)throw new Error('API není ve webovém demu dostupné.');
  const response=await fetch(cloud?'/api/orbit':'/'+route,{
    method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',
    signal:AbortSignal.timeout(270000),
    body:JSON.stringify(cloud?{...data,action:route,password,stream:!!onDelta}:data)
  });
  if(response.headers.get('content-type')?.includes('application/x-ndjson'))return streamedAnswer(response.body,onDelta);
  if(response.status===504&&!response.headers.get('content-type')?.includes('application/json'))
    throw new Error('Vercel ukončil požadavek po vypršení časového limitu (HTTP 504).');
  if(!response.headers.get('content-type')?.includes('application/json'))throw new Error(`Server nevrátil JSON (HTTP ${response.status}).`);
  const result=await response.json();
  if(!response.ok) throw new Error(result.error);
  return result;
}
function resize(){
  text.style.height='auto';
  text.style.height=text.scrollHeight+'px';
  $('#send').disabled=busy||!text.value.trim();
}
function render(){
  const history=$('#history');
  history.replaceChildren();
  if(!chats.length) history.append(element('p','Zatím žádné chaty'));
  for(const chat of chats){
    const row=element('div',''), open=element('button',chat.messages[0].content.slice(0,65)), del=element('button','×');
    row.className=chat===current?'row active':'row';
    open.onclick=()=>show(chat);
    del.title='Smazat chat';
    del.disabled=busy;
    del.onclick=()=>{
      if(!confirm('Smazat chat z historie?'))return;
      chats=chats.filter(c=>c!==chat);
      if(chat===current)show(null);
      else render();
      save();
    };
    row.append(open,del);
    history.append(row);
  }
  $('#chat').classList.toggle('talk',!!current);
  messages.replaceChildren();
  for(const m of current?.messages??[]){
    const div=element('div',''), body=element('p',m.content);
    body.className=m.role;
    if(m.role==='assistant')div.append(element('b',current.model));
    div.append(body);
    if(m.interrupted)div.append(element('b','Nedokončená odpověď'),element('p',m.interrupted));
    messages.append(div);
  }
  if(current?.waiting){
    const row=element('div','');
    const partial=element('p',current.partial||'Čekám na odpověď…');
    partial.id='partial';
    row.append(partial);messages.append(row);
  }
  const locked=current && current.target!==(provider?.base??'demo')+'|'+(provider?.model??'demo');
  $('#prompt').hidden=!!locked;
  $('#privacy').textContent=locked?'Jiný poskytovatel nebo model. Pro pokračování otevři nový chat.':
    provider?`Celý tento chat se odešle na ${new URL(provider.base).host} · Historie v prohlížeči`:
    'Lokální demo · Bez připojení k AI · Historie v prohlížeči';
  $('#usage').textContent=current?.tokens?.toLocaleString('cs')??'—';
  $('#model span').textContent=provider?.model??'OrcaRouter · Připojit';
  $('#connection span').textContent=provider?'Připojeno':'Lokální demo';
  $('#connection').classList.toggle('online',!!provider);
  $('#details').textContent=provider?`${provider.model} · ${new URL(provider.base).host}`:'DeepSeek V4 Flash Vision (Exp) · nepřipojeno';
  $('#subtitle').textContent=provider?provider.model:'Připoj OrcaRouter nebo si vyzkoušej lokální demo.';
  if(cloud){
    cloudModel.disabled=busy||models.length<2;
    if(provider&&!locked)$('#privacy').textContent=`Celý chat se odesílá přes Vercel na ${provider.label} · Historie jen v této kartě`;
    $('#connection span').textContent='Můj účet';
  }else if(!localServer){
    $('#connection span').textContent='Webové demo';
    $('#model span').textContent='Demo · Jak připojit AI';
    $('#details').textContent='Demo bez připojení k AI';
    $('#subtitle').textContent='Vyzkoušej ukázkový chat, editor a přehled logů.';
    $('#privacy').textContent='Ukázkové odpovědi · Historie v prohlížeči · Nevkládej citlivé údaje';
  }
  $('#disconnect').disabled=!provider||busy;
  $('#connect').disabled=busy;
  resize();messages.scrollTop=messages.scrollHeight;
}
function show(chat){
  if(cloud&&chat){
    const index=models.findIndex(m=>m.base+'|'+m.model===chat.target);
    if(index>=0){
      provider=models[index];
      cloudModel.selectedIndex=index;
    }
  }
  current=chat;
  text.value='';
  page('chat');render();
}
$('#new').onclick=()=>show(null);
text.oninput=resize;
text.onkeydown=e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){
    e.preventDefault();$('#prompt').requestSubmit();
  }
};
document.querySelectorAll('[data-example]').forEach(b=>b.onclick=()=>{
  text.value=b.dataset.example;resize();text.focus();
});
function demo(content){
  if(content.includes('async/await'))return 'async funkce vrací Promise. await počká na její výsledek, aniž by zablokoval zbytek aplikace.';
  if(content.includes('README'))return '1. Účel projektu\n2. Požadavky\n3. Lokální spuštění\n4. Nastavení API\n5. Příklady použití';
  if(content.includes('nápady'))return 'Zkus editor Markdownu, vizualizaci logů nebo časovač pracovních bloků.';
  return 'Toto je ukázková odpověď. Pro skutečnou konverzaci otevři záložku API a připoj model.';
}
$('#prompt').onsubmit=async e=>{
  e.preventDefault();
  const content=text.value.trim();
  if(!content||busy||$('#prompt').hidden)return;
  notice();
  const chat=current??{messages:[],model:provider?.model??'Demo',target:(provider?.base??'demo')+'|'+(provider?.model??'demo')};
  current=chat;
  chats=[chat,...chats.filter(c=>c!==chat)];
  chat.messages.push({role:'user',content});
  text.value='';busy=chat.waiting=true;render();
  try{
    const answer=provider?await api('chat',{id:provider.id,messages:chat.messages.map(({role,content})=>({role,content}))},delta=>{
      chat.partial=(chat.partial??'')+delta;
      if(current!==chat)return;
      const follow=messages.scrollHeight-messages.scrollTop-messages.clientHeight<60;
      $('#partial').textContent=chat.partial;
      if(follow)messages.scrollTop=messages.scrollHeight;
    }):{content:demo(content)};
    chat.messages.push({role:'assistant',content:answer.content});
    if(Number.isSafeInteger(answer.tokens)) chat.tokens=(chat.tokens??0)+answer.tokens;
    activity(provider?'Odpověď API':'Ukázková odpověď');
  }catch(err){
    if(chat.partial){
      chat.messages.at(-1).interrupted=chat.partial;
      notice(err.message+' Zobrazená část odpovědi se neodešle v dalším dotazu.');
      return;
    }
    chat.messages.pop();
    if(!chat.messages.length){
      chats=chats.filter(c=>c!==chat);
      if(current===chat)current=null;
    }
    if((current===chat||current===null)&&!text.value)text.value=content;
    notice(err.message);
  }finally{
    busy=false;delete chat.waiting;delete chat.partial;save();render();
  }
};
const presets=[
  [$('#base').defaultValue,$('#name').defaultValue],
  ['https://api.openai.com/v1','gpt-4o-mini'],
  ['http://127.0.0.1:11434/v1','llama3.2'],
  ['http://127.0.0.1:1234/v1',''],['','']
];
$('#preset').onchange=()=>{
  [$('#base').value,$('#name').value]=presets[$('#preset').selectedIndex];
  $('#key').value='';
};
$('#base').oninput=()=>{$('#key').value='';$('#preset').selectedIndex=4};
async function configure(route,data){
  busy=true;notice();render();
  $('#connect').textContent='Čekám…';
  try{
    provider=await api(route,data);
    if(provider){
      $('#base').value=provider.base;
      $('#name').value=provider.model;
      $('#temperature').value=provider.temperature;
      $('#limit').value=provider.limit;
      const index=presets.findIndex(([url])=>url===provider.base);
      $('#preset').selectedIndex=index<0?4:index;
    }
    if(route!=='status')show(null);
    activity(provider?'Model připojen':'Lokální režim');
  }catch(err){notice(err.message)}
  finally{busy=false;$('#connect').textContent='Otestovat a připojit';render()}
}
$('#config').onsubmit=e=>{
  e.preventDefault();
  if(busy)return;
  const data={base:$('#base').value,model:$('#name').value,key:$('#key').value,
    limit:$('#limit').valueAsNumber,temperature:$('#temperature').valueAsNumber};
  $('#key').value='';
  configure('connect',data);
};
$('#disconnect').onclick=()=>configure('disconnect',{id:provider.id});
const file=$('#file'),code=$('#code');
$('#pick').onclick=()=>file.click();
file.onchange=async()=>{
  const selected=file.files[0];file.value='';
  if(!selected)return;
  if(selected.size>2000000)return notice('Maximální velikost je 2 MB.');
  if(code.value&&!confirm('Nahradit aktuální obsah editoru?'))return;
  try{
    const source=new TextDecoder('utf-8',{fatal:true}).decode(await selected.arrayBuffer());
    if(source.includes('\0'))throw new Error();
    code.value=source;
    $('#filename').textContent=selected.name;
    activity('Otevřen soubor');notice();
  }catch{notice('Soubor nelze otevřít jako text UTF-8.')}
};
function download(name,content){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([content],{type:'text/plain;charset=utf-8'}));
  a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
$('#download').onclick=()=>download($('#filename').textContent,code.value);
$('#insert').onclick=()=>{
  const part=code.value.slice(code.selectionStart,code.selectionEnd)||code.value;
  if(!part)return notice('Editor je prázdný.');
  if($('#prompt').hidden)return notice('Nejdřív otevři nový chat.');
  const draft=[text.value,part].filter(Boolean).join('\n\n');
  if(draft.length>text.maxLength)return notice('Vyber kratší část kódu. Limit zprávy je 50 000 znaků.');
  text.value=draft;page('chat');text.focus();
  notice('Před odesláním odstraň z textu klíče a citlivá data.');
};
function countLogs(){
  const counts={INFO:0,WARN:0,ERROR:0,ostatní:0};
  for(const line of $('#logtext').value.split('\n')){
    if(!line.trim())continue;
    const level=line.match(/\b(INFO|WARN(?:ING)?|ERROR)\b/i)?.[1].toUpperCase();
    counts[level==='WARNING'?'WARN':level??'ostatní']++;
  }
  $('#counts').textContent=Object.entries(counts).map(([k,v])=>`${k}: ${v}`).join('    ');
  return counts;
}
$('#logtext').oninput=countLogs;
$('#report').onclick=()=>download('souhrn.json',JSON.stringify(countLogs(),null,2));
$('#login').onsubmit=async e=>{
  e.preventDefault();
  if(!cloud||busy)return;
  busy=true;
  $('#login button').disabled=true;
  $('#loginError').textContent='';
  password=$('#password').value;
  $('#password').value='';
  try{
    const session=await api('status');
    models=session.models??[{...session,label:'OrcaRouter'}];
    provider=models[0];
    cloudModel.replaceChildren(...models.map(m=>new Option(`${m.label} · ${m.model}`,m.id)));
    $('#cloudWarning').textContent=session.warning??'';
    $('#login').hidden=true;
    document.body.classList.add('unlocked');
    activity('Přihlášení');
  }catch(err){
    password='';
    $('#loginError').textContent=err.message;
  }finally{
    busy=false;
    $('#login button').disabled=false;
    render();
  }
};
$('#logout').onclick=()=>{
  password='';
  document.body.classList.remove('unlocked');
  document.querySelectorAll('textarea').forEach(field=>field.value='');
  location.reload();
};
countLogs();page('chat');
if(localServer)configure('status');
else render();
