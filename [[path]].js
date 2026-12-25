// Cloudflare Pages Function: /api/runtimes and /api/execute
// Engine: your own Piston (PISTON_BASE_URL) or, if it is not set, the free public Wandbox (needs ACCESS_KEY).
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
const ALLOWED=new Set(['c++','c','java','rust','go','csharp','php','ruby','kotlin','swift','bash','typescript','lua','rscript','dart']);
const WANDBOX='https://wandbox.org/api/';
const WB_LANG={'c++':'C++',c:'C',java:'Java',rust:'Rust',go:'Go',csharp:'C#',php:'PHP',ruby:'Ruby',lua:'Lua',swift:'Swift',bash:'Bash script',typescript:'TypeScript',rscript:'R'};
const sameKey=(given,secret)=>{const e=new TextEncoder(),a=e.encode(given),b=e.encode(String(secret));let x=a.length^b.length;for(let i=0;i<Math.max(a.length,b.length);i++)x|=(a[i]||0)^(b[i]||0);return x===0;};

async function wandbox(path,d){
  const headers={'Accept':'application/json','Content-Type':'application/json','User-Agent':'CodeForge'};
  const get=async(url,init={})=>{const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(25000),headers,...init});if(!r.ok)throw Error('HTTP '+r.status);return r.json();};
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
  const failed=String(r.status)!=='0'&&r.compiler_error&&!r.program_message;
  return json(failed?{compile:{code:1,stderr:r.compiler_message||r.compiler_error}}:{run:{stdout:r.program_output||'',stderr:r.program_error||'',code:Number(r.status)||0,signal:r.signal||null}});
}

export async function onRequest({request,env,params}){
  const path=Array.isArray(params.path)?params.path.join('/'):params.path;
  if(!['runtimes','execute'].includes(path))return json({message:'Not found'},404);
  if(request.method!==(path==='runtimes'?'GET':'POST'))return json({message:'Method not allowed'},405);
  if(env.ACCESS_KEY&&!sameKey(request.headers.get('x-access-key')||'',env.ACCESS_KEY))return json({message:'Access key required'},401);
  const usePiston=Boolean(env.PISTON_BASE_URL);
  if(!usePiston&&!env.ACCESS_KEY)return json({message:'Set PISTON_BASE_URL (your own Piston) or ACCESS_KEY (free Wandbox engine)'},503);
  if(usePiston){try{if(new URL(env.PISTON_BASE_URL).protocol!=='https:')throw Error();}catch{return json({message:'Invalid PISTON_BASE_URL'},503);}}
  let d,body;
  if(path==='execute'){
    const raw=await request.text();if(raw.length>100000)return json({message:'Request too large'},413);
    try{d=JSON.parse(raw);}catch{return json({message:'Invalid JSON'},400);}
    if(!d||typeof d.language!=='string'||typeof d.version!=='string'||!Array.isArray(d.files)||d.files.length!==1||typeof d.files[0]?.content!=='string'||!d.files[0].content.trim()||typeof d.files[0].name!=='string'||(d.stdin!==undefined&&typeof d.stdin!=='string'))return json({message:'Invalid code request'},400);
    if(d.files[0].content.length>60000||(d.stdin||'').length>10000)return json({message:'Code or input too large'},413);
    if(!ALLOWED.has(d.language))return json({message:'Unsupported language'},400);
    body=JSON.stringify({language:d.language,version:d.version,files:[{name:d.files[0].name,content:d.files[0].content}],stdin:d.stdin||'',compile_timeout:10000,run_timeout:3000});
  }
  try{
    if(!usePiston)return await wandbox(path,d);
    const headers={'Accept':'application/json'};
    if(env.PISTON_TOKEN)headers.Authorization='Bearer '+env.PISTON_TOKEN;
    if(body)headers['Content-Type']='application/json';
    const response=await fetch(env.PISTON_BASE_URL.replace(/\/+$/,'')+'/'+path,{method:request.method,headers,body,redirect:'error',signal:AbortSignal.timeout(25000)});
    const data=await response.text();
    try{JSON.parse(data);}catch{return json({message:'Engine returned a non-JSON response'},502);}
    return new Response(data,{status:response.status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
  }catch{return json({message:'Engine connection failed or timed out'},502);}
}
