import {test} from 'node:test';import assert from 'node:assert/strict';import {parseLine,exactMatch,filterSort,validateBackup,normalizeMovie} from './core.mjs';
const a={id:1,type:'movie',title:'Duna',original:'Dune',year:2021,genres:[878],rating:8,status:'seen',added:1};const b={...a,id:2,year:1984,status:'unseen',rating:7};
test('parses numbered lists and years without corrupting numbered titles',()=>{assert.deepEqual(parseLine('1. Duna (2021)'),{query:'Duna',year:2021});assert.equal(parseLine('2001: Uma Odisseia no Espaço').query,'2001: Uma Odisseia no Espaço');});
test('ambiguous remakes require review; year disambiguates',()=>{assert.equal(exactMatch([a,b],{query:'Duna'}),null);assert.equal(exactMatch([a,b],{query:'Dune',year:2021}),a);assert.equal(exactMatch([a],{query:'Duna',year:1984}),null);});
test('filters combine and sorts follow year',()=>{assert.deepEqual(filterSort([a,b],{status:'seen',genre:'878',from:'2020',sort:'old'}),[a]);assert.deepEqual(filterSort([a,b],{sort:'old'}),[b,a]);assert.deepEqual(filterSort([a],{type:'tv'}),[]);assert.deepEqual(filterSort([{...a,anime:true}],{type:'anime'}).length,1);});
test('backs up validates and removes dangling playlist references',()=>{const data=validateBackup({version:1,items:[a],playlists:[{id:'p',name:'Teste',items:['movie:1','movie:2']}]});assert.deepEqual(data.playlists[0].items,['movie:1']);assert.throws(()=>validateBackup({items:[]}));assert.throws(()=>validateBackup({version:1,items:[a,a],playlists:[]}));});
test('TMDB TV and anime normalize',()=>{const m=normalizeMovie({id:3,name:'Teste',original_name:'Original',original_language:'ja',genre_ids:[16],first_air_date:'2020-01-01'},'tv');assert.equal(m.anime,true);assert.equal(m.year,2020);assert.equal(m.type,'tv');});

import {titleMatches} from './core.mjs';
test('catalog search tolerates partial words and small typos without accepting unrelated titles',()=>{
 assert.equal(titleMatches('Poder sem Limites','pode sem limite'),true);
 assert.equal(titleMatches('Clube da Luta','clube da lutaa'),true);
 assert.equal(titleMatches('A Viagem de Chihiro','viagem chihi'),true);
 assert.equal(titleMatches('Titanic','Matrix'),false);
 assert.equal(titleMatches('Poder sem limites','pato sem lixo'),false);
});
test('fuzzy browsing does not weaken automatic import matching',()=>{
 const movies=[{title:'Poder sem Limites',original:'Chronicle',year:2012}];
 assert.equal(exactMatch(movies,{query:'pode sem limite',year:2012}),null);
 assert.equal(exactMatch(movies,{query:'Poder sem Limites',year:2013}),null);
});

import {publicMovie,cleanPlaylist} from './playlists.mjs';
test('legacy playlists keep independent movie snapshots after catalog removal',()=>{
 const migrated=validateBackup({version:1,items:[a],playlists:[{id:'p',name:'Test',items:['movie:1']}]});
 migrated.items=[];
 const restored=validateBackup(migrated);
 assert.equal(restored.playlists[0].movies[0].title,'Duna');
 assert.deepEqual(restored.playlists[0].items,['movie:1']);
 assert.equal(restored.items.length,0);
});
test('public playlist data excludes personal state, ratings and unknown fields',()=>{
 const p=cleanPlaylist({name:'Test',movies:[{...a,personalRating:10,email:'private@example.test',ownerKey:'private'}]});
 assert.equal(p.movies[0].status,undefined);
 assert.equal(p.movies[0].personalRating,undefined);
 assert.equal(p.movies[0].email,undefined);
 assert.equal(p.movies[0].ownerKey,undefined);
 assert.equal(p.movies[0].rating,8);
});
test('playlist copies are independent and deduplicated',()=>{
 const source=cleanPlaylist({name:'Original',movies:[a,a]});
 const copy=cleanPlaylist(source);copy.name='Minha';copy.movies[0].title='Outro';copy.movies[0].genres.push(35);
 assert.equal(source.name,'Original');assert.equal(source.movies.length,1);
 assert.equal(source.movies[0].title,'Duna');assert.deepEqual(source.movies[0].genres,[878]);
 assert.throws(()=>cleanPlaylist({name:'X',movies:[{id:-1,type:'movie',title:'bad'}]}));
});
