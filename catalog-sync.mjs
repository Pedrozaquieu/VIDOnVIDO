const canonical=value=>JSON.stringify(value,(_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
// RPC transport is injected so races and network failures can be tested offline.
export class CatalogSync {
 constructor({rpc,storage,prefix,onStatus=()=>{}}){Object.assign(this,{rpc,storage,prefix,onStatus});this.slot=prefix+crypto.randomUUID();this.revision=0;this.payload=null;this.pending=false;this.blocked=false;this.running=null;}
 records(){const rows=[];for(let i=0;i<this.storage.length;i++){const k=this.storage.key(i);if(k.startsWith(this.prefix)){try{rows.push({key:k,...JSON.parse(this.storage.getItem(k))});}catch{this.blocked=true;}}}return rows;}
 async load(){
 const remote=await this.rpc('vnv_get_catalog',{});this.revision=remote.revision;this.payload=remote.payload;
 const records=this.records().filter(r=>{if(canonical(r.payload)===canonical(remote.payload)){this.storage.removeItem(r.key);return false;}return true;});
 if(records.length===1&&records[0].revision===remote.revision&&!this.blocked){this.payload=records[0].payload;this.recovered=records[0];this.pending=true;this.onStatus('pending');}
 else if(records.length||this.blocked){this.blocked=true;this.onStatus('conflict');}
 else this.onStatus('saved');
 return this.payload;
 }
 stage(payload){
 if(this.blocked)throw Error('Resolva as alterações pendentes nas configurações antes de editar.');
 const snapshot=JSON.parse(JSON.stringify(payload));
 this.storage.setItem(this.slot,JSON.stringify({revision:this.revision,payload:snapshot}));
 this.payload=snapshot;this.pending=true;this.onStatus('pending');
 }
 async flush(){
 if(this.running)return this.running;
 this.running=this.drain();try{return await this.running;}finally{this.running=null;}
 }
 async drain(){
 if(this.blocked)return false;
 while(this.pending){
 const payload=this.payload;
 try{
 this.storage.setItem(this.slot,JSON.stringify({revision:this.revision,payload}));this.onStatus('saving');const result=await this.rpc('vnv_put_catalog',{p_revision:this.revision,p_payload:payload});
 this.revision=result.revision;
 if(this.recovered){const saved=this.storage.getItem(this.recovered.key);if(saved&&canonical(JSON.parse(saved).payload)===canonical(this.recovered.payload))this.storage.removeItem(this.recovered.key);this.recovered=null;}
 if(this.payload===payload){this.storage.removeItem(this.slot);this.pending=false;this.onStatus('saved');}
 else this.storage.setItem(this.slot,JSON.stringify({revision:this.revision,payload:this.payload}));
 }catch(error){if(error.code==='PT409'||error.status===409){this.blocked=true;this.onStatus('conflict');}else this.onStatus('offline');return false;}
 }
 return true;
 }
 async pull(){if(this.pending||this.running||this.blocked)return null;const r=await this.rpc('vnv_get_catalog',{});if(this.pending||this.running||this.blocked)return null;if(r.revision===this.revision)return null;this.revision=r.revision;this.payload=r.payload;return r.payload;}
 async useCloud(){if(this.running)await this.running;const r=await this.rpc('vnv_get_catalog',{});this.records().forEach(x=>this.storage.removeItem(x.key));this.blocked=false;this.pending=false;this.revision=r.revision;this.payload=r.payload;this.onStatus('saved');return r.payload;}
}
