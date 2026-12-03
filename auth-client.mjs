import {createClient} from '@supabase/supabase-js';
import {backend} from './backend-config.mjs';
import {normalizeUsername,validUsername} from './account-utils.mjs';
export const supabase=createClient(backend.url,backend.publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storageKey:'vnv-auth-session'}});
export async function login(username,password){
 username=normalizeUsername(username);
 if(!validUsername(username))throw Error('Informe seu usuário: 3 a 24 letras, números ou _.');
 const response=await fetch(`${backend.url}/functions/v1/username-login`,{method:'POST',headers:{'Content-Type':'application/json',apikey:backend.publishableKey},body:JSON.stringify({username,password}),signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw Error(response.status===429?'Muitas tentativas. Aguarde alguns minutos.':'Usuário ou senha inválidos, ou e-mail ainda não confirmado.');
 const data=await response.json();
 const result=await supabase.auth.setSession({access_token:data.access_token,refresh_token:data.refresh_token});
 if(result.error)throw result.error;
 return result.data.session;
}
export async function signup(email,username,password){
 username=normalizeUsername(username);
 if(!validUsername(username))throw Error('Use 3 a 24 letras sem acento, números ou _.');
 if(password.length<8)throw Error('Use uma senha com pelo menos 8 caracteres.');
 const {data,error}=await supabase.auth.signUp({email:email.trim(),password,options:{data:{username},emailRedirectTo:location.origin+location.pathname}});
 if(error)throw Error('Não foi possível criar a conta. Confira os dados, tente outro usuário ou aguarde antes de tentar novamente.');
 return data;
}
