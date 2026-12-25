// Cloudflare Pages Function: /api/runtimes and /api/execute
// Engine: your own Piston (PISTON_BASE_URL) or, if it is not set, the free public Wandbox.
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
const ALLOWED=new Set(['c++','c','java','rust','go','csharp','php','ruby','kotlin','swift','bash','typescript','lua','rscript','dart']);
const WANDBOX='https://wandbox.org/api/';
const PUBLIC_PISTON='https://emkc.org/api/v2/piston';
const PUBLIC_JUDGE0='https://ce.judge0.com';
const RUST_PLAYGROUND='https://play.rust-lang.org/execute';
const WB_LANG={'c++':'C++',c:'C',java:'Java',rust:'Rust',go:'Go',csharp:'C#',php:'PHP',ruby:'Ruby',lua:'Lua',swift:'Swift',bash:'Bash script',typescript:'TypeScript',rscript:'R'};
const ONECOMPILER_LANG={
  'c++':{language:'cpp',extension:'cpp'},
  c:{language:'c',extension:'c'},
  java:{language:'java',extension:'java'},
  rust:{language:'rust',extension:'rs'},
  go:{language:'go',extension:'go'},
  csharp:{language:'csharp',extension:'cs'},
  php:{language:'php',extension:'php'},
  ruby:{language:'ruby',extension:'rb'},
  kotlin:{language:'kotlin',extension:'kt'},
  swift:{language:'swift',extension:'swift'},
  bash:{language:'bash',extension:'sh'},
  lua:{language:'lua',extension:'lua'},
  rscript:{language:'r',extension:'r'},
  typescript:{language:'typescript',extension:'ts'}
};
const sameKey=(given,secret)=>{const e=new TextEncoder(),a=e.encode(given),b=e.encode(String(secret));let x=a.length^b.length;for(let i=0;i<Math.max(a.length,b.length);i++)x|=(a[i]||0)^(b[i]||0);return x===0;};

async function wandbox(path,d){
  const headers={'Accept':'application/json','Content-Type':'application/json','User-Agent':'CodeForge'};
  const get=async(url,init={})=>{const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(5000),headers,...init});if(!r.ok)throw Error('HTTP '+r.status);return r.json();};
  if(path==='runtimes'){
    const list=await get(WANDBOX+'list.json');if(!Array.isArray(list))throw Error('bad list');
    const out=[];
    for(const [key,label] of Object.entries(WB_LANG)){
      const c=list.filter(x=>x&&typeof x.name==='string'&&String(x.language).toLowerCase()===label.toLowerCase());
      const pick=c.find(x=>x.name.includes('head'))||c[c.length-1];
      if(pick)out.push({language:key,version:pick.name,aliases:[]});
    }
    return json(out);
  }
  if(!/^[\w.+-]{1,64}$/.test(d.version))return json({message:'Invalid version'},400);
  const r=await get(WANDBOX+'compile.json',{method:'POST',body:JSON.stringify({compiler:d.version,code:d.files[0].content,stdin:d.stdin||'',save:false})});
  if(!r||typeof r!=='object'||!['status','program_output','program_error','compiler_error','program_message'].some(key=>key in r))throw Error('invalid compiler response');
  const failed=String(r.status)!=='0'&&r.compiler_error&&!r.program_message;
  return json(failed?{compile:{code:1,stderr:r.compiler_message||r.compiler_error}}:{run:{stdout:r.program_output||'',stderr:r.program_error||'',code:Number(r.status)||0,signal:r.signal||null}});
}

async function piston(path,d,base,token=''){
  const headers={'Accept':'application/json'};
  if(token)headers.Authorization='Bearer '+token;
  if(path==='execute')headers['Content-Type']='application/json';
  const url=base.replace(/\/+$/,'')+'/'+path;
  const response=await fetch(url,{method:path==='execute'?'POST':'GET',headers,body:path==='execute'?JSON.stringify(d):undefined,redirect:'error',signal:AbortSignal.timeout(5000)});
  const text=await response.text();
  if(!response.ok)throw Error('HTTP '+response.status);
  let data;
  try{data=JSON.parse(text);}catch{throw Error('non-JSON response ('+(response.headers.get('content-type')||'unknown content type')+')');}
  if(path==='execute'&&(!data||typeof data!=='object'||(!data.run&&!data.compile)))throw Error('invalid execution response');
  if(path==='runtimes'){
    if(!Array.isArray(data))throw Error('bad runtime list');
    const runtimes=data.filter(r=>ALLOWED.has(r.language)).map(r=>({language:r.language,version:r.version,aliases:Array.isArray(r.aliases)?r.aliases:[]}));
    if(!runtimes.length)throw Error('no supported runtimes');
    return json(runtimes);
  }
  return json(data,response.status);
}

const JUDGE0_LANG={'c++':54,c:50,java:62,rust:73,go:60,csharp:51,php:68,ruby:72,kotlin:78,swift:83,bash:46,typescript:74,lua:64,rscript:80,dart:63};

async function rustPlayground(code){
  const response=await fetch(RUST_PLAYGROUND,{
    method:'POST',
    headers:{'Accept':'application/json','Content-Type':'application/json'},
    body:JSON.stringify({channel:'stable',mode:'debug',edition:'2021',crateType:'bin',tests:false,code}),
    redirect:'error',
    signal:AbortSignal.timeout(8000)
  });
  const text=await response.text();
  if(!response.ok)throw Error('HTTP '+response.status+' ('+(response.headers.get('content-type')||'unknown content type')+')');
  let data;
  try{data=JSON.parse(text);}catch{throw Error('non-JSON response ('+(response.headers.get('content-type')||'unknown content type')+')');}
  if(!data||typeof data!=='object'||typeof data.success!=='boolean')throw Error('invalid Rust Playground response');
  return json({run:{stdout:data.stdout||'',stderr:data.stderr||'',code:data.success?0:(Number(data.code)||1),signal:null}});
}

async function oneCompiler(path,d,token){
  if(path==='runtimes'){
    return json(Object.entries(ONECOMPILER_LANG).map(([language,runtime])=>({
      language,version:runtime.language,aliases:[]
    })));
  }
  const runtime=ONECOMPILER_LANG[d.language];
  if(!runtime)throw Error('language is not supported by OneCompiler');
  const response=await fetch('https://onecompiler.com/api/code/exec',{
    method:'POST',
    headers:{
      'Accept':'application/json',
      'Content-Type':'application/json',
      'Authorization':'Bearer '+token
    },
    body:JSON.stringify({properties:{
      language:runtime.language,
      files:[{name:'main.'+runtime.extension,content:d.files[0].content}],
      stdin:d.stdin||''
    }}),
    redirect:'error',
    signal:AbortSignal.timeout(12000)
  });
  const text=await response.text();
  if(!response.ok)throw Error('HTTP '+response.status+' ('+(response.headers.get('content-type')||'unknown content type')+')');
  let data;
  try{data=JSON.parse(text);}catch{throw Error('non-JSON response ('+(response.headers.get('content-type')||'unknown content type')+')');}
  if(!data||typeof data!=='object'||!('stdout'in data||'stderr'in data||'exception'in data))throw Error('invalid OneCompiler response');
  const stderr=[data.stderr,data.exception].filter(Boolean).join('\n');
  return json({run:{stdout:data.stdout||'',stderr,code:stderr?1:0,signal:null}});
}

async function judge0(path,d,base=PUBLIC_JUDGE0,token=''){
  const headers={'Accept':'application/json'};
  if(token)headers['X-Auth-Token']=token;
  if(path==='runtimes'){
    const response=await fetch(base+'/languages',{
      headers,
      redirect:'error',
      signal:AbortSignal.timeout(5000)
    });
    if(!response.ok)throw Error('HTTP '+response.status);
    const available=await response.json();
    if(!Array.isArray(available))throw Error('bad runtime list');
    const availableIds=new Set(available.map(runtime=>runtime?.id));
    const runtimes=Object.entries(JUDGE0_LANG)
      .filter(([,id])=>availableIds.has(id))
      .map(([language,id])=>({language,version:String(id),aliases:[]}));
    if(!runtimes.length)throw Error('no supported runtimes');
    return json(runtimes);
  }
  const id=JUDGE0_LANG[d.language];
  if(!id)return json({message:'Unsupported engine language'},400);
  const response=await fetch(base+'/submissions?base64_encoded=false',{
    method:'POST',
    headers:{...headers,'Content-Type':'application/json'},
    body:JSON.stringify({language_id:id,source_code:d.files[0].content,stdin:d.stdin||''}),
    redirect:'error',
    signal:AbortSignal.timeout(5000)
  });
  const text=await response.text();
  if(!response.ok)throw Error('HTTP '+response.status+' ('+(response.headers.get('content-type')||'unknown content type')+')');
  let data;
  try{data=JSON.parse(text);}catch{throw Error('non-JSON response ('+(response.headers.get('content-type')||'unknown content type')+')');}
  if(!data?.token&&typeof data?.status?.id!=='number')throw Error(data?.error||data?.message||'invalid submission response');
  if(!data.token&&(data.status.id===1||data.status.id===2))throw Error('submission token missing');
  if(data.token){
    const token=data.token;
    const deadline=Date.now()+9500;
    for(let attempt=0;attempt<20&&Date.now()<deadline;attempt++){
      await new Promise(resolve=>setTimeout(resolve,500));
      const result=await fetch(base+'/submissions/'+encodeURIComponent(token)+'?base64_encoded=false',{
        headers,
        redirect:'error',
        signal:AbortSignal.timeout(Math.min(2500,Math.max(1,deadline-Date.now())))
      });
      const resultText=await result.text();
      try{data=JSON.parse(resultText);}catch{throw Error('non-JSON engine response');}
      if(!result.ok)throw Error('HTTP '+result.status);
      if(typeof data?.status?.id!=='number')throw Error(data?.error||data?.message||'invalid submission response');
      if(data.status?.id!==1&&data.status?.id!==2)break;
    }
    if(data.status?.id===1||data.status?.id===2)throw Error('execution timed out');
  }
  return json({run:{stdout:data.stdout||'',stderr:(data.stderr||data.compile_output||''),code:typeof data.exit_code==='number'?data.exit_code:(data.status?.id===3?0:1),signal:null}});
}

async function addConfiguredRuntimes(response,env){
  const runtimes=await response.json();
  if(!Array.isArray(runtimes))throw Error('invalid runtime response');
  if(env.ONECOMPILER_TOKEN){
    for(const [language,runtime] of Object.entries(ONECOMPILER_LANG)){
      if(!runtimes.some(item=>item.language===language))runtimes.push({language,version:runtime.language,aliases:[]});
    }
  }
  if(!runtimes.some(runtime=>runtime.language==='rust'))runtimes.push({language:'rust',version:'stable',aliases:[]});
  return json(runtimes);
}

export async function onRequest({request,env,params}){
  const path=Array.isArray(params.path)?params.path.join('/'):params.path;
  if(!['runtimes','execute','status'].includes(path))return json({message:'Not found'},404);
  if(request.method!==(['runtimes','status'].includes(path)?'GET':'POST'))return json({message:'Method not allowed'},405);
  if(env.ACCESS_KEY&&!sameKey(request.headers.get('x-access-key')||'',env.ACCESS_KEY))return json({message:'Access key required'},401);
  if(path==='status')return json({
    commitSha:env.CF_PAGES_COMMIT_SHA||null,
    branch:env.CF_PAGES_BRANCH||null,
    providers:{
      oneCompiler:Boolean(env.ONECOMPILER_TOKEN),
      judge0Token:Boolean(env.JUDGE0_TOKEN),
      judge0CustomUrl:Boolean(env.JUDGE0_BASE_URL),
      pistonToken:Boolean(env.PISTON_TOKEN),
      pistonCustomUrl:Boolean(env.PISTON_BASE_URL),
      publicFallbacks:true
    }
  });
  const usePiston=Boolean(env.PISTON_BASE_URL);
  if(usePiston){try{if(new URL(env.PISTON_BASE_URL).protocol!=='https:')throw Error();}catch{return json({message:'Invalid PISTON_BASE_URL'},503);}}
  const judge0Base=(env.JUDGE0_BASE_URL||PUBLIC_JUDGE0).replace(/\/+$/,'');
  try{if(new URL(judge0Base).protocol!=='https:')throw Error();}catch{return json({message:'Invalid JUDGE0_BASE_URL'},503);}
  let d,body;
  if(path==='execute'){
    const raw=await request.text();if(raw.length>100000)return json({message:'Request too large'},413);
    try{d=JSON.parse(raw);}catch{return json({message:'Invalid JSON'},400);}
    if(!d||typeof d.language!=='string'||typeof d.version!=='string'||!Array.isArray(d.files)||d.files.length!==1||typeof d.files[0]?.content!=='string'||!d.files[0].content.trim()||typeof d.files[0].name!=='string'||(d.stdin!==undefined&&typeof d.stdin!=='string'))return json({message:'Invalid code request'},400);
    if(d.files[0].content.length>60000||(d.stdin||'').length>10000)return json({message:'Code or input too large'},413);
    if(!ALLOWED.has(d.language))return json({message:'Unsupported language'},400);
    body=JSON.stringify({language:d.language,version:d.version,files:[{name:d.files[0].name,content:d.files[0].content}],stdin:d.stdin||'',compile_timeout:10000,run_timeout:3000});
  }
  if(!usePiston){
    const failures=[];
    if(path==='execute'&&d.language==='rust'&&!(d.stdin||'').trim()){
      try{return await rustPlayground(d.files[0].content);}
      catch(error){failures.push('Rust Playground: '+error.message);}
    }
    if(env.ONECOMPILER_TOKEN){
      try{
        const response=await oneCompiler(path,d,env.ONECOMPILER_TOKEN);
        return path==='runtimes'?await addConfiguredRuntimes(response,env):response;
      }catch(error){failures.push('OneCompiler: '+error.message);}
    }
    try{
      const response=await wandbox(path,d);
      return path==='runtimes'?await addConfiguredRuntimes(response,env):response;
    }
    catch(error){
      failures.push('Wandbox: '+error.message);
      if(env.PISTON_TOKEN){
        try{
          const response=await piston(path,d,PUBLIC_PISTON,env.PISTON_TOKEN);
          return path==='runtimes'?await addConfiguredRuntimes(response,env):response;
        }catch(error){failures.push('Piston: '+error.message);}
      }
      try{
        const response=await judge0(path,d,judge0Base,env.JUDGE0_TOKEN||'');
        return path==='runtimes'?await addConfiguredRuntimes(response,env):response;
      }catch(error){
        failures.push('Judge0: '+error.message);
        if(path==='runtimes')return json([{language:'rust',version:'stable',aliases:[]}]);
        const setup=env.JUDGE0_TOKEN||env.ONECOMPILER_TOKEN
          ?' Check the configured execution provider URL and token in Cloudflare Pages.'
          :' Public execution services are unavailable; configure ONECOMPILER_TOKEN or JUDGE0_BASE_URL and JUDGE0_TOKEN in Cloudflare Pages.';
        return json({message:'All engines failed. '+failures.join('; ')+setup},502);
      }
    }
  }
  try{
    const headers={'Accept':'application/json'};
    if(env.PISTON_TOKEN)headers.Authorization='Bearer '+env.PISTON_TOKEN;
    if(body)headers['Content-Type']='application/json';
    const response=await fetch(env.PISTON_BASE_URL.replace(/\/+$/,'')+'/'+path,{method:request.method,headers,body,redirect:'error',signal:AbortSignal.timeout(7000)});
    const data=await response.text();
    try{JSON.parse(data);}catch{return json({message:'Engine returned a non-JSON response'},502);}
    return new Response(data,{status:response.status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
  }catch{return json({message:'Engine connection failed or timed out'},502);}
}
