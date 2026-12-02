import {backend} from './backend-config.mjs';
export function publicMovie(m){
 if(!m||!Number.isSafeInteger(m.id)||m.id<1||!['movie','tv'].includes(m.type)||typeof m.title!=='string')throw Error('Filme inválido na playlist.');
 const text=(v,n)=>String(v||'').slice(0,n);
 return {id:m.id,type:m.type,title:text(m.title,300),original:text(m.original,300),romanized:text(m.romanized,300),language:text(m.language,10),year:Number(m.year)||null,poster:text(m.poster,200)||null,backdrop:text(m.backdrop,200)||null,overview:text(m.overview,6000),rating:Number(m.rating)||0,genres:Array.isArray(m.genres)?m.genres.filter(Number.isInteger):[],anime:!!m.anime,runtime:Number(m.runtime)||null,seasons:Number(m.seasons)||null};
}
export function cleanPlaylist(p){
 if(!p||typeof p.name!=='string'||!p.name.trim()||!Array.isArray(p.movies)||p.movies.length>500)throw Error('Playlist inválida ou acima de 500 títulos.');
 return {name:p.name.trim().slice(0,100),description:String(p.description||'').slice(0,2000),movies:[...new Map(p.movies.map(m=>{const movie=publicMovie(m);return [movie.type+':'+movie.id,movie];})).values()]};
}
export async function playlistRpc(method,args){
 const response=await fetch(backend.url+'/rest/v1/rpc/'+method,{method:'POST',headers:{apikey:backend.publishableKey,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(20000)});
 const data=await response.json().catch(()=>null);
 if(!response.ok)throw Error(response.status===404?'Compartilhamento ainda não ativado no servidor. Suas playlists locais continuam disponíveis.':'Não foi possível acessar a playlist compartilhada. Tente novamente.');
 return data;
}
