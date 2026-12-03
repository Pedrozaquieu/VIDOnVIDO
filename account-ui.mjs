import {backend} from './backend-config.mjs';
import {accountStorageKey} from './account-utils.mjs';
let client=null,currentUser=null;
const escape=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const dataKey=()=>currentUser?accountStorageKey(currentUser.id):'vnv-data';
export const ownersKey=()=>currentUser?accountStorageKey(currentUser.id,'share-owners'):'vnv-share-owners';
export const accountUser=()=>currentUser;
export async function accountRpc(name,args){const {data,error}=await client.supabase.rpc(name,args);if(error)throw error;return data;}
export async function signOutAccount(){
 const {error}=await client.supabase.auth.signOut({scope:'local'});
 if(error)throw Error('Não foi possível sair agora. Confira a conexão e tente novamente.');
 location.reload();
}
export async function initializeAccounts(){
 if(!backend.accountsEnabled)return;
 document.body.classList.add('auth-locked');
 const root=document.createElement('section');root.className='auth-screen';root.setAttribute('aria-label','Sua conta no VIDOnVIDO');document.body.append(root);
 let mode='login',busy=false,resolveSession,recovery=location.hash.includes('type=recovery');
 const waiting=new Promise(resolve=>resolveSession=resolve);
 function message(text){const el=root.querySelector('[role=status]');if(el)el.textContent=text;}
 function paint(){
 root.innerHTML=`<div class="auth-card"><a class="brand" href="${location.pathname}">VIDO<span>n</span>VIDO</a><div class="eyebrow">SUAS HISTÓRIAS, SEU ESPAÇO</div><h1>${mode==='signup'?'Crie sua conta.':mode==='forgot'?'Recupere seu acesso.':mode==='recovery'?'Sua nova senha.':'Bom ter você aqui.'}</h1><form id="account-form">${['signup','forgot'].includes(mode)?'<label>E-mail<input name="email" type="email" autocomplete="email" required maxlength="254"></label>':''}${['login','signup'].includes(mode)?'<label>Nome de usuário<input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" pattern="[A-Za-z0-9_]{3,24}" minlength="3" maxlength="24" required></label>':''}${mode!=='forgot'?`<label>Senha<input name="password" type="password" autocomplete="${mode==='login'?'current-password':'new-password'}" minlength="${mode==='login'?1:8}" maxlength="128" required></label>`:''}${mode==='signup'?'<p class="note">Usuário: 3 a 24 letras sem acento, números ou _. Senha: pelo menos 8 caracteres.</p>':''}<button class="primary" type="submit">${mode==='signup'?'Criar conta':mode==='forgot'?'Enviar link':mode==='recovery'?'Salvar senha':'Entrar'}</button><p role="status" aria-live="polite"></p></form><div class="auth-links">${mode==='login'?'<button data-auth-mode="signup">Criar uma conta</button><button data-auth-mode="forgot">Esqueci a senha</button>':'<button data-auth-mode="login">Voltar para entrar</button>'}</div><p class="note">Seu acesso permanece conectado neste navegador até você sair da conta.</p></div>`;
 root.querySelectorAll('[data-auth-mode]').forEach(b=>b.onclick=()=>{if(busy)return;mode=b.dataset.authMode;paint();});
 root.querySelector('form').onsubmit=async e=>{
 e.preventDefault();if(busy)return;busy=true;const button=e.submitter;button.disabled=true;message('Aguarde…');
 const values=new FormData(e.target),password=values.get('password');
 try{
 if(!client)throw Error('A conexão de contas não carregou. Atualize a página para tentar novamente.');
 if(mode==='login'){await client.login(values.get('username'),password);await finish();}
 else if(mode==='signup'){const data=await client.signup(values.get('email'),values.get('username'),password);e.target.reset();if(data.session)await finish();else message('Confira seu e-mail para confirmar o cadastro. Depois, entre com usuário e senha. Se já possui conta, use a recuperação de senha.');}
 else if(mode==='forgot'){const {error}=await client.supabase.auth.resetPasswordForEmail(values.get('email'),{redirectTo:location.origin+location.pathname});if(error)throw Error('Não foi possível enviar agora. Aguarde e tente novamente.');message('Se houver uma conta com esse e-mail, você receberá um link para recuperar o acesso.');}
 else {const {error}=await client.supabase.auth.updateUser({password});if(error)throw Error('Não foi possível salvar a nova senha. Solicite outro link e tente novamente.');await client.supabase.auth.signOut({scope:'local'});location.replace(location.pathname);}
 }catch(err){message(err.message||'Não foi possível conectar. Tente novamente.');}
 finally{busy=false;button.disabled=false;}
 };
 }
 async function finish(){
 const {data,error}=await client.supabase.auth.getUser();if(error||!data.user)throw Error('Não foi possível validar sua sessão. Confira a conexão e tente novamente.');
 currentUser=data.user;root.remove();document.body.classList.remove('auth-locked');resolveSession();
 }
 paint();
 try{
 client=await import('./auth-client.bundle.js');

 client.supabase.auth.onAuthStateChange((event,session)=>{
 if(event==='PASSWORD_RECOVERY'){recovery=true;mode='recovery';paint();}
 if(currentUser&&(event==='SIGNED_OUT'||session?.user?.id&&session.user.id!==currentUser.id))location.reload();
 });
 const {data,error}=await client.supabase.auth.getSession();if(error)throw error;
 if(recovery){mode='recovery';paint();}
 else if(data.session)await finish();
 }catch{message('Não foi possível restaurar sua conexão. Sua sessão salva foi preservada. Atualize a página ou tente entrar novamente.');}
 await waiting;
}
export function accountSettingsHTML(){
 if(!currentUser)return '';
 return `<div class="panel"><div class="eyebrow">SUA CONTA</div><h2>@${escape(currentUser.user_metadata?.username)}</h2><p>${escape(currentUser.email)}</p><p>Seu acervo e suas playlists ficam na sua conta e são sincronizados entre aparelhos.</p><p id="sync-status" role="status"></p><div class="actions"><button id="sync-retry">Sincronizar agora</button><button id="sync-backup">Exportar alterações pendentes</button><button id="sync-cloud">Usar versão da nuvem…</button></div><div class="actions"><button id="import-legacy-account">Importar catálogo anterior deste navegador</button><button id="account-signout">Sair da conta</button></div><p class="note">Sair encerra o acesso neste navegador. Seu acervo na nuvem não é apagado.</p></div>`;
}
