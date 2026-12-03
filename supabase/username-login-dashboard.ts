// Single-file version for the Supabase dashboard editor.
import {createClient} from 'npm:@supabase/supabase-js@2.49.1';
const origin='https://pedrozaquieu.github.io';
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'content-type,apikey','Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'no-store','Content-Type':'application/json'};
const respond=(status,body)=>new Response(JSON.stringify(body),{status,headers});
function createHandler({createClient,env}){return async(req)=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return respond(405,{error:'Método inválido.'});
 if(req.headers.get('origin')&&req.headers.get('origin')!==origin)return respond(403,{error:'Origem inválida.'});
 try{
 const text=await req.text();if(text.length>2048)return respond(413,{error:'Dados inválidos.'});
 const {username,password}=JSON.parse(text);
 if(typeof username!=='string'||!/^[a-z0-9_]{3,24}$/.test(username)||typeof password!=='string'||password.length<1||password.length>128)return respond(400,{error:'Credenciais inválidas.'});
 const url=env('SUPABASE_URL'),key=env('SUPABASE_SERVICE_ROLE_KEY'),anon=env('SUPABASE_ANON_KEY');
 const admin=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(username));
 const bucket=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
 const limit=await admin.rpc('vnv_allow_login',{p_bucket:bucket});if(limit.error)return respond(503,{error:'Serviço indisponível.'});if(!limit.data)return respond(429,{error:'Aguarde alguns minutos.'});
 const result=await admin.rpc('vnv_login_email',{p_username:username});if(result.error)return respond(503,{error:'Serviço indisponível.'});
 const auth=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
 // Unknown names still use the same password-auth path and generic response.
 const {data,error}=await auth.auth.signInWithPassword({email:result.data||'missing-user@invalid.invalid',password});
 if(error||!data.session)return respond(401,{error:'Credenciais inválidas ou e-mail não confirmado.'});
 return respond(200,{access_token:data.session.access_token,refresh_token:data.session.refresh_token});
 }catch{return respond(400,{error:'Não foi possível entrar.'});}
};}

Deno.serve(createHandler({createClient,env:name=>Deno.env.get(name)}));
