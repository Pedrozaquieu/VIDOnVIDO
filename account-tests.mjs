import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeUsername,validUsername,accountStorageKey} from './account-utils.mjs';
test('username normalization is stable and rejects ambiguous/injection characters',()=>{
 assert.equal(normalizeUsername('  Pedro_Z  '),'pedro_z');
 for(const v of ['pedro','user_123','abc'])assert.ok(validUsername(v));
 for(const v of ['ab','ábc','a b','a@b','<script>','a'.repeat(25),'Pedro'])assert.equal(validUsername(v),false);
});
test('different accounts and share ownership have distinct local stores',()=>{
 const a='11111111-1111-1111-1111-111111111111',b='22222222-2222-2222-2222-222222222222';
 assert.notEqual(accountStorageKey(a),accountStorageKey(b));
 assert.notEqual(accountStorageKey(a),accountStorageKey(a,'share-owners'));
 assert.notEqual(accountStorageKey(a),'vnv-data');
 assert.throws(()=>accountStorageKey(null));
});
import {createHandler} from './supabase/functions/username-login/handler.mjs';
function fixture({allowed=true,email='private@example.test',valid=true}={}){
 const calls=[];
 const handler=createHandler({env:k=>k,createClient:(url,key)=>key==='SUPABASE_SERVICE_ROLE_KEY'?{rpc:async(name,args)=>{calls.push({name,args});return {data:name==='vnv_allow_login'?allowed:email,error:null};}}:{auth:{signInWithPassword:async input=>{calls.push({auth:input});return valid?{data:{session:{access_token:'access',refresh_token:'refresh'}}}:{data:{},error:Error('bad password')};}}}});
 return {handler,calls};
}
const request=body=>new Request('https://example.test',{method:'POST',headers:{origin:'https://pedrozaquieu.github.io','content-type':'application/json'},body:JSON.stringify(body)});
test('username login returns only session tokens, never the resolved email',async()=>{
 const {handler}=fixture();const r=await handler(request({username:'pedro',password:'test-password'}));
 assert.equal(r.status,200);assert.deepEqual(await r.json(),{access_token:'access',refresh_token:'refresh'});assert.equal(r.headers.get('cache-control'),'no-store');
});
test('unknown names and wrong passwords use the same generic response',async()=>{
 const a=fixture({email:null,valid:false}),b=fixture({valid:false});
 const ra=await a.handler(request({username:'missing',password:'wrong'})),rb=await b.handler(request({username:'pedro',password:'wrong'}));
 assert.equal(ra.status,401);assert.equal(rb.status,401);assert.deepEqual(await ra.json(),await rb.json());assert.equal(a.calls.length,3);
});
test('rate limiting prevents password checks and malformed input is rejected',async()=>{
 const {handler,calls}=fixture({allowed:false});assert.equal((await handler(request({username:'pedro',password:'wrong'}))).status,429);assert.equal(calls.length,1);
 assert.equal((await handler(request({username:'<script>',password:'wrong'}))).status,400);assert.equal(calls.length,1);
});
test('server failures fail closed and do not leak privileged configuration',async()=>{
 const handler=createHandler({env:()=>{throw Error('sensitive configuration');},createClient:()=>{throw Error('must not run');}});
 const r=await handler(request({username:'pedro',password:'wrong'}));assert.equal(r.status,400);assert.ok(!(await r.text()).includes('sensitive'));
});
