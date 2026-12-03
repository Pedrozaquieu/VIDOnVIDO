import {CatalogSync} from './catalog-sync.mjs';
import {initializeAccounts,dataKey,ownersKey,accountUser,accountSettingsHTML,signOutAccount,accountRpc} from './account-ui.mjs';
import {publicMovie,cleanPlaylist,playlistRpc} from './playlists.mjs';
import { backend } from './backend-config.mjs';
import { backendApi } from './backend-client.mjs';
import {norm,key,parseLine,exactMatch,filterSort,normalizeMovie,validateBackup,titleMatches} from './core.mjs?v=playlists-1';
await initializeAccounts();
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const image=(path,size='w500')=>typeof path==='string'&&/^\/[a-zA-Z0-9_.-]+$/.test(path)?`https://image.tmdb.org/t/p/${size}${path}`:'';
const genres={28:'Ação',12:'Aventura',16:'Animação',35:'Comédia',80:'Crime',99:'Documentário',18:'Drama',10751:'Família',14:'Fantasia',36:'História',27:'Terror',10402:'Música',9648:'Mistério',10749:'Romance',878:'Ficção científica',10770:'Filme para TV',53:'Suspense',10752:'Guerra',37:'Faroeste',10759:'Ação e aventura',10762:'Infantil',10763:'Notícias',10764:'Reality',10765:'Sci-Fi e fantasia',10766:'Novela',10767:'Talk show',10768:'Guerra e política'};
const statuses={unseen:'Não assistido',watching:'Assistindo',seen:'Assistido'};const names={catalog:'Meu catálogo',discover:'Descobrir',recommend:'Social',playlists:'Playlists',bulk:'Adicionar em massa',settings:'Configurações & backup'};
let db={version:1,items:[],playlists:[]},token='',storageError=false;try{const raw=localStorage.getItem(dataKey());if(raw)db=validateBackup(JSON.parse(raw));token=localStorage.getItem('vnv-token')||'';}catch{storageError=true;}
let view='catalog',shown=[],remote=[],page=1,hasMore=false,selected=new Set(),selectMode=false,activePlaylist=null,requestId=0;
let f={q:'',type:'',status:'',genre:'',from:'',to:'',rating:'',sort:'recent'};
let bulk={rows:[],running:false,stop:false,text:'',kind:'multi'};
let displayMode='5';try{const stored=localStorage.getItem('vnv-display');if(['5','3','1','13'].includes(stored))displayMode=stored;}catch{}
let sharedPlaylist=null;let shareOwners={};try{shareOwners=JSON.parse(localStorage.getItem(ownersKey())||'{}');}catch{};let shareQueue=Promise.resolve();
let cloud=null,syncState='saved';
const syncMessages={saved:'Salvo na nuvem',pending:'Alterações pendentes',saving:'Salvando na nuvem…',offline:'Sem sincronização: alterações guardadas neste aparelho',conflict:'Há versões diferentes. Exporte suas pendências e escolha a versão da nuvem nas configurações.'};
function syncStatus(state){syncState=state;const el=$('#sync-status');if(el)el.textContent=syncMessages[state];const indicator=$('.local-indicator');if(indicator)indicator.textContent=syncMessages[state];if(state==='conflict')setTimeout(()=>{view='settings';render();const warning=$('#sync-status');if(warning)warning.textContent=syncMessages.conflict;},0);}
function applyCloud(payload){db=validateBackup(payload.db);shareOwners=payload.owners||{};localStorage.setItem(dataKey(),JSON.stringify(db));localStorage.setItem(ownersKey(),JSON.stringify(shareOwners));}
if(accountUser()){
 cloud=new CatalogSync({rpc:accountRpc,storage:localStorage,prefix:dataKey()+'-pending-',onStatus:syncStatus});
 // Never start with an empty local catalog when the cloud request fails.
 while(true){try{applyCloud(await cloud.load());break;}catch{
 $('#main').innerHTML='<div class="empty"><h2>Vamos conectar seu acervo.</h2><p>Não foi possível carregar sua conta. Seus dados foram preservados.</p><button id="cloud-load-retry">Tentar novamente</button>';
 await new Promise(resolve=>$('#cloud-load-retry').onclick=resolve);
 }}
}
let navbarPinned=true;try{navbarPinned=localStorage.getItem('vnv-navbar-pinned')!=='false';}catch{}
const detailCache=new Map();let detailVersion=0;
function toast(t){$('#toast').textContent=t;$('#toast').style.display='block';clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').style.display='none',4500);}
function save(){try{if(cloud?.blocked){applyCloud(cloud.payload);toast(syncMessages.conflict);return false;}if(cloud){cloud.stage({db,owners:shareOwners});void cloud.flush();}localStorage.setItem(dataKey(),JSON.stringify(db));queueSharedUpdates();return true;}catch{toast('Não foi possível salvar neste navegador. Exporte um backup agora.');return false;}}
function setConnection(){ $('#connection').textContent=backend.enabled?'TMDB · conexão do site':token?'TMDB · token configurado':'TMDB não conectado';}
function download(name,content,type='application/json'){const u=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),2000);}
async function api(path,params={},attempt=0,credential=token){if(backend.enabled)return backendApi(path,params);if(!credential)throw Error('Conecte o TMDB nas configurações para buscar títulos.');let response;try{response=await fetch(`https://api.themoviedb.org/3/${path}?${new URLSearchParams({language:'pt-BR',include_adult:'false',...params})}`,{headers:{Authorization:`Bearer ${credential}`},signal:AbortSignal.timeout(20000)});}catch{throw Error('Não foi possível acessar o TMDB. Confira a conexão e tente novamente.');}if(response.status===429&&attempt<3){await new Promise(r=>setTimeout(r,Math.min(Number(response.headers.get('Retry-After'))||2,15)*1000));return api(path,params,attempt+1,credential);}if(!response.ok)throw Error(response.status===401?'Token inválido. Confira o Token de Leitura da API nas configurações.':`O TMDB respondeu com erro ${response.status}. Tente novamente.`);return response.json();}
function remember(m){return db.items.find(x=>key(x)===key(m))||m;}
async function enrich(m){const k=key(m);if(detailCache.has(k))return {...m,...detailCache.get(k)};const r=await api(`${m.type}/${m.id}`,{append_to_response:'alternative_titles'});let romanized=m.romanized||'';if(m.language==='ja'&&!romanized){const alt=r.alternative_titles?.titles||r.alternative_titles?.results||[];romanized=alt.find(t=>/romaji|romaniz|translit/i.test(t.type||'')&&!/[\u3040-\u30ff\u3400-\u9fff]/u.test(t.title))?.title||'';}const detail={...normalizeMovie(r,m.type),runtime:r.runtime||r.episode_run_time?.[0]||null,seasons:r.number_of_seasons||null,romanized,enriched:true};detailCache.set(k,detail);return {...m,...detail};}
async function add(m,status='unseen'){if(db.items.some(x=>key(x)===key(m)))return false;let full=m;try{full=await enrich(m);}catch{/* Search metadata is sufficient; details can be retried later. */}if(db.items.some(x=>key(x)===key(m)))return false;db.items.push({...full,status,added:Date.now(),personalRating:null});save();return true;}
function original(m){if(m.romanized)return m.romanized;if(m.language==='ja'&&/[\u3040-\u30ff\u3400-\u9fff]/u.test(m.original))return 'Título romanizado não disponível';return m.original===m.title?'':m.original;}
function card(m){const k=key(m),saved=db.items.find(x=>key(x)===k),data=saved||m;return `<article class="card" data-key="${k}"><div class="card-art">${selectMode?`<input class="pick" type="checkbox" aria-label="Selecionar ${esc(m.title)}" ${selected.has(k)?'checked':''}>`:''}<button class="poster" data-action="detail" aria-label="Ver detalhes de ${esc(m.title)}">${image(m.poster)?`<img loading="lazy" src="${image(m.poster)}" alt="Pôster de ${esc(m.title)}">`:`<span class="fallback">${displayMode==='13'?'◇':esc(m.title)}</span>`}${saved?`<span class="badge">${saved.status==='seen'?'✓ ':''}${statuses[saved.status]}</span>`:''}</button></div><button class="card-menu" data-action="menu" aria-label="Opções de ${esc(m.title)}">⋯</button><div class="card-info"><h3>${esc(m.title)}</h3><div class="original">${esc(original(data))}</div><div class="card-meta"><span>${m.year||'Sem ano'} / ${m.anime?'ANIME':m.type==='tv'?'SÉRIE':'FILME'}</span><span class="rating">★ ${m.rating?m.rating.toFixed(1):'—'} TMDB</span></div>${displayMode==='1'?`<div class="row-facts">${data.runtime?`<span>${data.runtime} min</span>`:''}${data.seasons?`<span>${data.seasons} temporadas</span>`:''}${data.genres.map(g=>genres[g]).filter(Boolean).map(g=>`<span>${esc(g)}</span>`).join('')}${saved?`<span>${statuses[saved.status]}</span>`:''}${saved?.personalRating!=null?`<span>Minha nota: ${saved.personalRating}/10</span>`:''}</div><p class="row-synopsis">${esc(data.overview||'Sinopse em português não disponível.')}</p><div class="actions"><button data-action="detail">${selectMode?'Selecionar título':'Ver detalhes'}</button><button data-action="menu">Mais opções ⋯</button></div>`:''}</div></article>`;}
function densityInfo(mode){
 const width=window.innerWidth;
 const counts=width<=520?{'1':1,'3':1,'5':2,'13':4}:width<=700?{'1':1,'3':1,'5':3,'13':6}:null;
 const count=counts?.[mode]||Number(mode);
 return {count,label:mode==='1'?'Lista detalhada':count+' pôster'+(count>1?'es':'')+' por linha'+(mode==='13'?' · Só pôsteres':'')};
}
function displayControls(){const values=['1','3','5','13'],current=densityInfo(displayMode);return `<div class="density-control"><button type="button" id="density-toggle" aria-expanded="false" aria-controls="density-panel" aria-label="Visualização: ${current.label}"><span id="density-number">${current.count}</span><span class="density-chevron" aria-hidden="true"></span></button><div id="density-panel" hidden><div class="density-track"><input id="density-range" type="range" min="0" max="3" step="1" value="${values.indexOf(displayMode)}" aria-label="Visualização do catálogo" aria-orientation="vertical" aria-valuetext="${current.label}"><div class="density-stops">${[...values].reverse().map(v=>`<button type="button" data-density="${v}" data-tip="${densityInfo(v).label}" aria-label="${densityInfo(v).label}">${v==='1'?'≡':densityInfo(v).count}</button>`).join('')}</div></div></div></div>`;}
function changeDisplay(mode){
 if(!['5','3','1','13'].includes(mode))return;
 const oldY=window.scrollY,bar=$('.catalog-controls'),edge=Math.max(0,bar?bar.getBoundingClientRect().bottom:0);
 const anchor=$$('#results .card').find(el=>el.getBoundingClientRect().bottom>edge);
 const rect=anchor?.getBoundingClientRect();
 const anchored=rect&&oldY>0&&$('#results').getBoundingClientRect().top<edge;
 const anchorKey=anchor?.dataset.key;
 const hiddenFraction=anchored?Math.max(0,(edge-rect.top)/rect.height):0;
 displayMode=mode;
 try{localStorage.setItem('vnv-display',displayMode);}catch{toast('Visualização alterada, mas não foi possível salvar a preferência.');}
 collection();
 const restore=()=>{
  const target=anchored?$$('#results .card').find(el=>el.dataset.key===anchorKey):null;
  if(target){const r=target.getBoundingClientRect();const bottom=Math.max(0,$('.catalog-controls')?.getBoundingClientRect().bottom||0);window.scrollTo({top:Math.max(0,window.scrollY+r.top-bottom+hiddenFraction*r.height),behavior:'instant'});}
  else window.scrollTo({top:oldY,behavior:'instant'});
 };
 restore();requestAnimationFrame(restore);
}
function resetCatalogScroll(){window.scrollTo({top:0,behavior:'instant'});}

function heading(title,subtitle,action=''){return `<div class="heading"><div><div class="eyebrow">VIDOnVIDO / ARQUIVO PESSOAL</div><h1>${title}</h1><p>${subtitle}</p></div>${action}</div>`;}
function opts(values,current){return Object.entries(values).sort(([a],[b])=>a===''?-1:b===''?1:0).map(([k,v])=>`<option value="${esc(k)}" ${current===k?'selected':''}>${esc(v)}</option>`).join('');}
function filters(){return `<form id="filters" class="toolbar"><a class="brand nav-brand" href="#" aria-label="VnV · início">V<span>n</span>V</a><input aria-label="Buscar título" name="q" type="search" value="${esc(f.q)}" placeholder="${view==='catalog'?'Buscar no acervo…':'Buscar no TMDB…'}"><select name="type" aria-label="Tipo de produção">${opts({'':'Tudo',movie:'Filmes',tv:'Séries',anime:'Animes'},f.type)}</select><select name="status" aria-label="Status">${opts({'':'Todos os status',...statuses},f.status)}</select><select name="genre" aria-label="Gênero">${opts({'':'Todos os gêneros',...genres},f.genre)}</select><select name="sort" aria-label="Ordenar">${opts({recent:'Adicionados recentemente',az:'Título: A–Z',za:'Título: Z–A',new:'Mais novos',old:'Mais antigos',rating:'Maior nota TMDB'},f.sort)}</select><button type="button" id="clear-filters" aria-label="Limpar filtros">↺</button><button type="button" id="mobile-filters-toggle" aria-expanded="false" aria-label="Mostrar filtros">Filtros${Object.entries(f).filter(([k,v])=>["type","status","genre"].includes(k)&&v).length?" · "+Object.entries(f).filter(([k,v])=>["type","status","genre"].includes(k)&&v).length:""}</button>${displayControls()}${pinControl()}</form>`;}
function currentPlaylist(){return activePlaylist==='shared'?sharedPlaylist:db.playlists.find(p=>p.id===activePlaylist);}
function playlistMovies(p){return p.items.map(k=>db.items.find(m=>key(m)===k)||p.movies?.find(m=>key(m)===k)).filter(Boolean).map(m=>({...publicMovie(m),status:db.items.find(x=>key(x)===key(m))?.status||'unseen',added:db.items.find(x=>key(x)===key(m))?.added||0}));}
function baseItems(){return activePlaylist?playlistMovies(currentPlaylist()||{items:[]}):db.items;}
function collection(){const stats=$$('.stat b');if(stats.length===3){[db.items.length,db.items.filter(m=>m.status==='seen').length,db.items.filter(m=>m.status==='unseen').length].forEach((v,i)=>stats[i].textContent=String(v).padStart(2,'0'));}const items=view==='catalog'?baseItems():remote.map(m=>({...m,...(db.items.find(x=>key(x)===key(m))||{}),status:db.items.find(x=>key(x)===key(m))?.status||'unseen'}));shown=filterSort(items,f);$('#results').dataset.display=displayMode;$('#results').innerHTML=shown.length?shown.map(card).join(''):`<div class="empty"><div class="symbol">◇</div><h2>${view==='catalog'&&!db.items.length?'Seu acervo começa com uma história.':'Nenhum título por aqui.'}</h2><p>${view==='catalog'&&!db.items.length?'Explore os filmes e escolha o primeiro para o seu catálogo. Cada título encontra o seu lugar aqui.':'Tente outros filtros ou uma nova busca.'}</p><button class="primary" data-view="${view==='catalog'?'discover':'settings'}">${view==='catalog'?'Explorar filmes':'Configurar TMDB'}</button></div>`;$('#count').textContent=`${shown.length} ${shown.length===1?'TÍTULO':'TÍTULOS'}${view==='catalog'?(activePlaylist?' NESTA PLAYLIST':' NO SEU ACERVO'):' CARREGADOS · NOTAS DO TMDB'}`;if(view==='catalog'&&!activePlaylist&&f.q.trim()){
 const action='<button class="primary" id="search-others">Buscar outros no TMDB</button>';
 if(shown.length)$('#results').insertAdjacentHTML('beforeend','<div class="empty" style="min-height:140px"><p>Não encontrou o que procura?</p>'+action+'</div>');
 else $('#results').innerHTML='<div class="empty"><h2>Nenhum título nesta seleção.</h2><p>Quer buscar “'+esc(f.q)+'” no banco de filmes? Os filtros atuais também podem estar ocultando títulos do seu acervo.</p>'+action+'</div>';
 }if($('#more'))$('#more').hidden=!hasMore||view==='catalog';selectionBar();}
function render(){
 setConnection();selectionBar();
 $$('nav button').forEach(b=>b.classList.toggle('active',b.dataset.view===view));
 $('#crumb').textContent=names[view].toUpperCase();
 const main=$('#main'),isCatalog=view==='catalog';
 main.classList.toggle('catalog-main',isCatalog);
 main.classList.toggle('bulk-main',view==='bulk');
 $('header').classList.toggle('bulk-header',view==='bulk');
 $('#bulk-header-title').hidden=view!=='bulk';
 $('#header-stats').hidden=!isCatalog;
 $('#header-add').hidden=!isCatalog;
 if(['catalog','discover'].includes(view)){
  const p=currentPlaylist();
  const intro=isCatalog?'':heading(view==='discover'?'Fora do óbvio.':'No seu universo.',view==='discover'?'Explore o catálogo do TMDB e escolha o que merece entrar no seu.':'Sugestões a partir dos seus títulos salvos; suas notas ajudam a escolher as referências.',`<button class="primary" data-view="discover">＋ Explorar títulos</button>`);
  const connect=!backend.enabled&&!token&&!isCatalog?`<div class="hero"><div class="eyebrow">CONECTE SEU CATÁLOGO</div><h2>Milhares de histórias. A sua seleção.</h2><p>Conecte o TMDB uma vez para buscar capas, sinopses e títulos. Seu acervo fica salvo neste navegador, sem criar conta no VnV.</p><button data-view="settings">Conectar ao TMDB</button></div>`:'';
  const playlist=p?playlistHeading(p):'';
  main.innerHTML=intro+connect+playlist+'<section class="catalog-controls'+(navbarPinned?'':' is-unpinned')+'" aria-label="Filtros e visualização">'+filters()+`</section><div class="meta-line"><span id="count"></span><div class="view-tools"><button id="select-mode">${selectMode?'Concluir seleção':'Selecionar vários'}</button></div></div><div class="grid" id="results"></div><div class="row-end"><button id="more" hidden>Carregar mais</button></div>`;
  collection();
 }else if(view==='recommend')renderSocial();else if(view==='bulk')renderBulk();else if(view==='playlists')renderPlaylists();else renderSettings();
}

function go(v,query=''){if(location.hash.startsWith('#playlist='))history.replaceState(null,'',location.pathname+location.search);sharedPlaylist=null;if($('#navigation').open)$('#navigation').close();requestId++;view=v;activePlaylist=null;selected.clear();selectMode=false;f={q:'',type:'',status:'',genre:'',from:'',to:'',rating:'',sort:'recent'};f.q=query;remote=[];page=1;hasMore=false;render();window.scrollTo(0,0);if(v==='discover')loadRemote();}
async function search(query,type='multi',p=1,tolerant=false){let r=await api(`search/${type}`,{query,page:p});if(tolerant&&p===1&&!r.results.length){
 const terms=query.trim().split(/\s+/).filter(Boolean);
 const variants=[terms.slice(1).join(' '),terms.slice(0,-1).join(' '),...terms.filter(t=>t.length>=4).sort((a,b)=>b.length-a.length)].filter(v=>v&&v!==query);
 const found=[];
 for(const variant of [...new Set(variants)].slice(0,3)){
  const alt=await api('search/'+type,{query:variant,page:1});
  found.push(...alt.results.filter(m=>[m.title,m.name,m.original_title,m.original_name].some(t=>titleMatches(t,query))));
 }
 r={results:[...new Map(found.map(m=>[(m.media_type||type)+':'+m.id,m])).values()],total_pages:1};
 }return {items:r.results.filter(m=>m.media_type!=='person').map(m=>normalizeMovie(m,type==='multi'?m.media_type:type)),pages:r.total_pages};}
async function loadRemote(more=false){const run=++requestId;const targetView=view;const targetPage=more?page+1:1;if(!more){remote=[];$('#results').innerHTML='<div class="loading">Consultando histórias…</div>';}try{let list=[],pages=1;if(view==='recommend'){const seeds=[...db.items].filter(m=>m.personalRating==null||m.personalRating>=6).sort((a,b)=>(b.personalRating||0)-(a.personalRating||0)||b.added-a.added).slice(0,5);if(!seeds.length)throw Error('Adicione alguns títulos ao seu catálogo para receber recomendações.');const responses=await Promise.all(seeds.map(m=>api(`${m.type}/${m.id}/recommendations`,{page:targetPage}).then(r=>({r,type:m.type}))));list=responses.flatMap(({r,type})=>r.results.map(m=>normalizeMovie(m,type))).filter(m=>!db.items.some(x=>key(x)===key(m)));pages=Math.max(...responses.map(({r})=>r.total_pages));}else if(f.q){const r=await search(f.q,['movie','tv'].includes(f.type)?f.type:'multi',targetPage,true);list=r.items;pages=r.pages;}else{const types=['movie','tv'].includes(f.type)?[f.type]:['movie','tv'];for(const type of types){const sortMap={new:type==='movie'?'primary_release_date.desc':'first_air_date.desc',old:type==='movie'?'primary_release_date.asc':'first_air_date.asc',rating:'vote_average.desc',az:type==='movie'?'title.asc':'name.asc',za:type==='movie'?'title.desc':'name.desc',recent:'popularity.desc'};const params={page:targetPage,sort_by:sortMap[f.sort],'vote_count.gte':f.sort==='rating'?100:5};if(f.genre)params.with_genres=f.genre;if(f.type==='anime'){params.with_genres=f.genre&&f.genre!=='16'?`16,${f.genre}`:'16';params.with_original_language='ja';}if(f.rating)params['vote_average.gte']=f.rating;const date=type==='movie'?'primary_release_date':'first_air_date';if(f.from)params[date+'.gte']=`${f.from}-01-01`;if(f.to)params[date+'.lte']=`${f.to}-12-31`;const r=await api(`discover/${type}`,params);list.push(...r.results.map(m=>normalizeMovie(m,type)));pages=Math.max(pages,r.total_pages);}}if(run!==requestId||view!==targetView)return;remote=[...new Map([...(more?remote:[]),...list].map(m=>[key(m),m])).values()];page=targetPage;hasMore=page<Math.min(pages,500);collection();}catch(e){if(run===requestId){$('#results').innerHTML=`<div class="empty"><h2>Vamos ajustar isso.</h2><p>${esc(e.message)}</p><button data-view="settings">Abrir configurações</button></div>`;toast(e.message);}}}
function selectionBar(){const bar=$('#selection-bar');bar.hidden=!selectMode;bar.innerHTML=`<b>${selected.size} selecionados</b><button data-batch="all">Selecionar exibidos</button><button data-batch="seen">✓ Assistidos</button><button data-batch="unseen">Não assistidos</button><button data-batch="playlist">＋ Playlist</button><button data-batch="export">Exportar</button><button data-batch="more">⋯</button><button data-batch="close" aria-label="Sair da seleção">×</button>`;}
function byKey(k){return db.items.find(m=>key(m)===k)||remote.find(m=>key(m)===k)||shown.find(m=>key(m)===k)||db.playlists.flatMap(p=>p.movies||[]).find(m=>key(m)===k);}
function selectedMovies(){return [...selected].map(byKey).filter(Boolean);}
function openSmall(html){$('#small-body').innerHTML=html;if(!$('#small').open)$('#small').showModal();}
function closeContext(){$('#context').hidden=true;}
function menu(m,x,y){const saved=db.items.find(v=>key(v)===key(m));const c=$('#context');c.innerHTML=`<button data-menu="detail">Ver detalhes</button><button data-menu="seen">✓ Marcar como assistido</button><button data-menu="unseen">Marcar como não assistido</button><button data-menu="playlist">Adicionar à playlist</button><button data-menu="share">Compartilhar capa + título</button><button data-menu="select">Selecionar vários</button>${activePlaylist&&activePlaylist!=='shared'?'<button data-menu="remove-playlist">Remover desta playlist</button>':''}${saved?`<hr><button class="danger" data-menu="remove">Remover do catálogo…</button>`:''}`;c.hidden=false;c.style.left=Math.max(8,Math.min(x,innerWidth-240))+'px';c.style.top=Math.max(8,Math.min(y,innerHeight-c.offsetHeight-8))+'px';c.dataset.key=key(m);}
async function statusChange(m,status){const saved=db.items.find(x=>key(x)===key(m));if(saved){saved.status=status;save();}else await add(m,status);toast(statuses[status]);if(['catalog','discover','recommend'].includes(view))collection();}
async function detail(m){const version=++detailVersion;const dialog=$('#detail');function paint(data,error=''){const saved=db.items.find(x=>key(x)===key(data));$('#detail-body').innerHTML=`<div class="backdrop">${image(data.backdrop,'w1280')?`<img src="${image(data.backdrop,'w1280')}" alt="Cena de ${esc(data.title)}">`:''}</div><div class="detail-content"><div class="detail-top">${image(data.poster)?`<img class="detail-poster" src="${image(data.poster)}" alt="Pôster">`:''}<div><div class="eyebrow">${data.anime?'ANIME / ':''}${data.type==='tv'?'SÉRIE':'FILME'}</div><h1>${esc(data.title)}</h1><div class="original">${esc(original(data))}</div><div class="tags">${data.year||'Sem ano'} · ★ ${data.rating.toFixed(1)} TMDB${data.runtime?' · '+data.runtime+' min':''}${data.seasons?' · '+data.seasons+' temporadas':''}<br>${data.genres.map(g=>esc(genres[g]||'')).filter(Boolean).join(' / ')}</div></div></div><p>${esc(data.overview||'Sinopse em português não disponível.')}</p>${error?`<p class="note">${esc(error)}</p>`:''}<div class="actions">${!saved?'<button class="primary" id="detail-add">＋ Meu catálogo</button>':''}<button id="detail-status">${saved?.status==='seen'?'Marcar não assistido':'✓ Já assisti'}</button><button id="detail-playlist">＋ Playlist</button><button id="detail-share">Compartilhar</button></div>${saved?`<div class="two-col"><label>Status<select id="detail-state">${opts(statuses,saved.status)}</select></label><label>Minha nota<select id="personal-rating">${opts({'':'Sem avaliação',...Object.fromEntries(Array.from({length:11},(_,i)=>[String(i),`${i} / 10`]))},saved.personalRating==null?'':String(saved.personalRating))}</select></label></div><label>Título original / romanizado (editável)<input id="romanized" value="${esc(saved.romanized||'')}" placeholder="Nome em letras latinas"><button id="save-romanized">Salvar nome</button></label>`:''}<p class="note"><a href="https://www.themoviedb.org/${data.type}/${data.id}" target="_blank" rel="noopener">Ver no TMDB ↗</a></p></div>`;$('#detail-add')?.addEventListener('click',async e=>{e.target.disabled=true;await add(data);paint(remember(data));collectionIf();toast('Adicionado ao catálogo.');});$('#detail-status').onclick=async()=>{await statusChange(data,saved?.status==='seen'?'unseen':'seen');paint(remember(data));};$('#detail-playlist').onclick=()=>playlistPicker([data]);$('#detail-share').onclick=()=>shareCard(data);$('#detail-state')?.addEventListener('change',e=>statusChange(data,e.target.value));$('#personal-rating')?.addEventListener('change',e=>{saved.personalRating=e.target.value===''?null:Number(e.target.value);save();toast('Sua nota foi salva.');});$('#save-romanized')?.addEventListener('click',()=>{saved.romanized=$('#romanized').value.trim();detailCache.delete(key(saved));save();paint(saved);collectionIf();});}
paint(remember(m));if(!dialog.open)dialog.showModal();if(backend.enabled||token)try{const full=await enrich(m);if(version!==detailVersion||!dialog.open)return;const saved=db.items.find(x=>key(x)===key(m));if(saved){Object.assign(saved,full,{status:saved.status,added:saved.added,personalRating:saved.personalRating,romanized:saved.romanized||full.romanized});save();}paint(remember(full));}catch(e){if(version===detailVersion&&dialog.open)paint(remember(m),e.message);}}
function collectionIf(){if(['catalog','discover','recommend'].includes(view))collection();}
function playlistPicker(items){openSmall(`<h2>Adicionar à playlist</h2><p>${items.length} título(s). Os filmes ficam nesta playlist; seu catálogo pessoal não será alterado.</p><label>Escolher playlist<select id="playlist-choice"><option value="">Criar uma nova…</option>${db.playlists.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label><label>Nome da nova playlist<input id="playlist-name" maxlength="100" placeholder="Uma noite, grandes histórias"></label><div class="actions"><button class="primary" id="playlist-save">Adicionar</button></div>`);$('#playlist-save').onclick=async e=>{let p=db.playlists.find(x=>x.id===$('#playlist-choice').value);if(!p){const name=$('#playlist-name').value.trim();if(!name)return toast('Dê um nome à playlist.');p={id:crypto.randomUUID(),name,description:'',items:[],movies:[]};db.playlists.push(p);}e.target.disabled=true;for(const m of items){if(!p.items.includes(key(m))){p.items.push(key(m));(p.movies??=[]).push(publicMovie(m));}}save();$('#small').close();toast('Playlist atualizada.');if(view==='playlists')renderPlaylists();else collectionIf();};}
function renderPlaylists(){$('#main').innerHTML=heading('Seleções com intenção.','Junte histórias, crie uma sequência e compartilhe sua curadoria.','<button class="primary" id="new-playlist">＋ Criar playlist</button>')+`<div class="grid playlist-grid">${db.playlists.map(p=>`<article class="playlist-card"><div class="playlist-covers">${playlistMovies(p).slice(0,4).filter(m=>m&&image(m.poster)).map(m=>`<img src="${image(m.poster,'w185')}" alt="${esc(m.title)}">`).join('')}</div><div class="eyebrow">${p.items.length} TÍTULOS / PLAYLIST</div><h2>${esc(p.name)}</h2><div class="actions"><button data-open-list="${p.id}">Abrir</button><button data-share-list="${p.id}">Compartilhar link</button><button data-export-list="${p.id}">Exportar arquivo</button><button data-edit-list="${p.id}" aria-label="Editar playlist">⋯</button></div></article>`).join('')||'<div class="empty"><div class="symbol">▤</div><h2>Uma lista. Várias possibilidades.</h2><p>Crie sua primeira seleção. Excluir uma playlist nunca remove os títulos do seu catálogo.</p></div>'}</div>`;$('#new-playlist').onclick=()=>playlistPicker([]);}
function exportList(items,title='Seleção VIDOnVIDO'){openSmall(`<h2>Compartilhar seleção</h2><p>${esc(title)} · ${items.length} título(s)</p><div class="actions"><button id="export-text">Baixar texto</button><button id="copy-text">Copiar mensagem</button><button id="export-csv">Baixar CSV</button><button id="export-html">Página com capas (.html)</button></div><p class="note">O arquivo HTML abre sem conta e pode ser enviado como documento. As capas precisam de internet. Esta versão não cria links públicos com expiração.</p>`);const txt=title+'\n\n'+items.map((m,i)=>`${i+1}. ${m.title} (${m.year||'s/ano'})${original(m)?' — '+original(m):''}`).join('\n');$('#export-text').onclick=()=>download('VnV-lista.txt',txt,'text/plain');$('#copy-text').onclick=async()=>{try{await navigator.clipboard.writeText(txt);toast('Mensagem copiada.');}catch{toast('Não foi possível copiar. Baixe o texto.');}};$('#export-csv').onclick=()=>{const quote=v=>'"'+String(v??'').replace(/^([=+@-])/,'\'$1').replaceAll('"','""')+'"';download('VnV-lista.csv','\ufeff'+[['titulo','ano','tipo','original'],...items.map(m=>[m.title,m.year,m.type,original(m)])].map(row=>row.map(quote).join(';')).join('\r\n'),'text/csv;charset=utf-8');};$('#export-html').onclick=()=>download('VnV-playlist.html',`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(title)}</title><style>body{background:#0b0b12;color:#eee5d9;font:16px system-ui;padding:5vw}h1{color:#c4a16a}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:25px}img{width:100%;aspect-ratio:2/3;object-fit:cover}p{font-size:13px;color:#b0a5b8}a{color:#c4a16a}</style><h1>${esc(title)}</h1><p>Uma seleção VIDOnVIDO · ${items.length} títulos</p><div class="grid">${items.map(m=>`<article>${image(m.poster)?`<img src="${image(m.poster)}" alt="${esc(m.title)}">`:''}<h3>${esc(m.title)}</h3><p>${esc(original(m))} · ${m.year||''}</p><details><summary>Sinopse</summary><p>${esc(m.overview)}</p><a href="https://www.themoviedb.org/${m.type}/${m.id}">TMDB</a></details></article>`).join('')}</div><p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p></html>`,'text/html');}
async function shareCard(m){openSmall('<h2>Preparando seu card…</h2><p>Capa, título e ano em uma imagem.</p>');try{const canvas=document.createElement('canvas');canvas.width=700;canvas.height=1180;const ctx=canvas.getContext('2d');ctx.fillStyle='#0b0b12';ctx.fillRect(0,0,700,1180);ctx.fillStyle='#c4a16a';ctx.font='bold 32px sans-serif';ctx.fillText('VIDOnVIDO / VnV',38,58);if(image(m.poster)){const img=new Image();img.crossOrigin='anonymous';img.src=image(m.poster,'w780');await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('Não foi possível carregar a capa.'));});ctx.drawImage(img,38,90,624,860);}ctx.fillStyle='#eee5d9';ctx.font='bold 30px sans-serif';let lines=[''];for(const word of m.title.split(' ')){const i=lines.length-1;if(ctx.measureText(lines[i]+word).width>615)lines.push(word+' ');else lines[i]+=word+' ';}lines.slice(0,3).forEach((l,i)=>ctx.fillText(l.trim(),38,1000+i*38));ctx.font='22px sans-serif';ctx.fillStyle='#c4a16a';ctx.fillText(String(m.year||''),38,1140);const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));if(!blob)throw Error('Não foi possível gerar a imagem.');const url=URL.createObjectURL(blob);openSmall(`<h2>Uma história para compartilhar.</h2><img src="${url}" alt="Card de ${esc(m.title)}" style="width:100%;max-height:50vh;object-fit:contain"><div class="actions"><button id="save-card" class="primary">Baixar imagem</button><button id="send-card">Compartilhar</button></div>`);$('#save-card').onclick=()=>{const a=document.createElement('a');a.href=url;a.download=`VnV-${norm(m.title).replaceAll(' ','-')}.png`;a.click();};$('#send-card').onclick=async()=>{const file=new File([blob],'VnV-filme.png',{type:'image/png'});if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file],title:m.title,text:`${m.title} (${m.year||''})`});}catch(e){if(e.name!=='AbortError')toast('Compartilhamento indisponível. Baixe a imagem.');}}else toast('Neste navegador, use “Baixar imagem” e envie pelo aplicativo.');};$('#small').addEventListener('close',()=>URL.revokeObjectURL(url),{once:true});}catch(e){openSmall(`<h2>Não foi possível gerar o card.</h2><p>${esc(e.message)}</p><p>${esc(m.title)} (${m.year||''})</p>`);}}
function removeItems(items){openSmall(`<h2>Remover do catálogo?</h2><p>${items.length} título(s) serão removidos apenas do acervo. As playlists mantêm os filmes. Essa ação não pode ser desfeita.</p><button class="danger" id="confirm-remove">Remover ${items.length} título(s)</button>`);$('#confirm-remove').onclick=()=>{db.playlists.forEach(p=>p.movies=playlistMovies(p).map(publicMovie));const keys=new Set(items.map(key));db.items=db.items.filter(m=>!keys.has(key(m)));save();selected.clear();$('#small').close();render();toast('Títulos removidos.');};}
function renderBulk(){
 $('#main').innerHTML=`<div class="panel bulk-input-panel"><div class="bulk-panel-top"><div class="eyebrow">IMPORTAÇÃO EM MASSA</div><button class="primary" id="start-bulk" ${bulk.running?'disabled':''}>Buscar e adicionar</button></div><p class="note">O ano é opcional, mas ajuda a diferenciar versões. Resultados exatos entram automaticamente; os demais ficam para revisão. Duplicatas mantêm seu status.</p><textarea id="bulk-text" aria-label="Lista de títulos para importar" rows="6" placeholder="Interestelar (2014)&#10;Cidade de Deus (2002)&#10;Shrek 2 (2004)" ${bulk.running?'disabled':''}>${esc(bulk.text)}</textarea><div class="bulk-options"><label>Buscar em<select id="bulk-kind" ${bulk.running?'disabled':''}>${opts({multi:'Filmes e séries',movie:'Somente filmes',tv:'Somente séries',anime:'Animes'},bulk.kind)}</select></label><div class="actions"><button id="pause-bulk" ${bulk.running?'':'hidden'}>Pausar após o título atual</button><button id="resume-bulk" ${!bulk.running&&bulk.rows.some(r=>['pending','error'].includes(r.state))?'':'hidden'}>Retomar pendentes / tentar erros</button></div></div><div id="bulk-progress" role="status"></div></div><section class="bulk-report" aria-labelledby="bulk-report-title"><h2 id="bulk-report-title">Resultado da importação</h2><div id="bulk-rows" class="bulk-columns"></div></section><div class="panel bulk-file-panel"><label>Importar TXT ou CSV<input id="bulk-file" type="file" accept=".txt,.csv" ${bulk.running?'disabled':''}></label><p class="note">CSV: colunas “titulo” e “ano” (opcional), separadas por ponto e vírgula ou vírgula.</p></div>`;
 updateBulk();$('#bulk-text').oninput=e=>bulk.text=e.target.value;$('#bulk-kind').onchange=e=>bulk.kind=e.target.value;$('#start-bulk').onclick=()=>startBulk();$('#resume-bulk').onclick=()=>startBulk(true);$('#pause-bulk').onclick=()=>{bulk.stop=true;toast('Pausando após o título atual.');};
$('#bulk-file').onchange=async e=>{const file=e.target.files[0];if(!file)return;if(file.size>2e6)return toast('Use um arquivo de até 2 MB.');let text=await file.text();try{if(file.name.toLowerCase().endsWith('.csv')){const delimiter=text.split('\n')[0].includes(';')?';':',';const rows=[];let row=[],cell='',quoted=false;for(let i=0;i<text.length;i++){const ch=text[i];if(ch==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}else if(!quoted&&(ch===delimiter||ch==='\n')){row.push(cell.trim());cell='';if(ch==='\n'){rows.push(row);row=[];}}else if(ch!=='\r')cell+=ch;}if(cell||row.length){row.push(cell.trim());rows.push(row);}if(quoted)throw Error('CSV com aspas não fechadas.');const header=rows.shift().map(norm);const titleIndex=header.findIndex(h=>['titulo','title','nome'].includes(h));const yearIndex=header.findIndex(h=>['ano','year'].includes(h));if(titleIndex<0)throw Error('O CSV precisa da coluna titulo.');text=rows.filter(r=>r[titleIndex]).map(r=>r[titleIndex]+(yearIndex>=0&&r[yearIndex]?` (${r[yearIndex]})`:'')).join('\n');}bulk.text=text;$('#bulk-text').value=text;}catch(err){toast(err.message);}};}
function updateBulk(){
 if(view!=='bulk')return;
 const counts=bulk.rows.reduce((a,r)=>(a[r.state]=(a[r.state]||0)+1,a),{});
 $('#bulk-progress').innerHTML=bulk.rows.length?`<progress aria-label="Progresso da importação" max="${bulk.rows.length}" value="${bulk.rows.filter(r=>r.state!=='pending').length}"></progress><p class="note">${counts.pending||0} aguardando · ${(counts.review||0)+(counts.error||0)} para revisar${counts.skipped?' · '+counts.skipped+' ignorados':''}</p>`:'';
 const groups=[['added','Adicionados',r=>r.state==='added'],['duplicate','Já no catálogo',r=>r.state==='duplicate'],['review','Revisar',r=>['review','error'].includes(r.state)]];
 $('#bulk-rows').innerHTML=groups.map(([id,title,accept])=>{const rows=bulk.rows.map((r,i)=>({r,i})).filter(({r})=>accept(r));return `<section class="bulk-column bulk-column-${id}" aria-labelledby="bulk-${id}-title"><h3 id="bulk-${id}-title">${title}<span>${rows.length}</span></h3><div class="bulk-column-list">${rows.map(({r,i})=>`<div class="review"><div><b>${esc(r.entry.query)}</b><small>${r.entry.year||'Ano não informado'}${r.message?' · '+esc(r.message):''}</small></div>${id==='review'?`<button data-review="${i}">${r.state==='error'?'Tentar novamente':'Revisar'}</button>`:'<span class="result-check" aria-label="Processado">✓</span>'}</div>`).join('')||'<p class="bulk-column-empty">Nenhum título por enquanto.</p>'}</div></section>`;}).join('');
}
async function searchBulk(query,kind){const result=await search(query,kind==='anime'?'multi':kind);if(kind==='anime')result.items=result.items.filter(m=>m.anime);return result;}
async function processRow(row){try{const result=await searchBulk(row.entry.query,row.kind||'multi');row.results=result.items;const match=exactMatch(result.items,row.entry);if(match){row.state=await add(match,'unseen')?'added':'duplicate';row.message=`${match.title} (${match.year||'sem ano'})`;}else{row.state='review';row.message=result.items.length?'Escolha a produção correta.':'Nenhum resultado. Ajuste o título.';}}catch(e){row.state='error';row.message=e.message;}}
async function startBulk(resume=false){
 if(bulk.running)return;
 if(!backend.enabled&&!token)return toast('Conecte o TMDB nas configurações primeiro.');
 if(resume){bulk.rows.filter(r=>r.state==='error').forEach(r=>r.state='pending');}
 else{
  const entries=bulk.text.split(/\r?\n/).map(parseLine).filter(e=>e.query);
  if(!entries.length)return toast('Cole pelo menos um título.');
  if(entries.length>2000)return toast('Importe até 2.000 títulos por vez.');
  bulk.rows.push(...entries.map(entry=>({entry,kind:bulk.kind,state:'pending',results:[]})));
  bulk.text='';
 }
 bulk.running=true;bulk.stop=false;renderBulk();
 for(const row of bulk.rows){if(bulk.stop)break;if(row.state!=='pending')continue;await processRow(row);updateBulk();if(row.state==='error'&&/Token inválido/.test(row.message)){bulk.stop=true;break;}}
 bulk.running=false;if(view==='bulk')renderBulk();
 toast(bulk.stop?'Importação pausada. Use “Retomar pendentes / tentar erros” para continuar.':'Busca concluída. Confira a coluna Revisar.');
}
function reviewRow(index){const row=bulk.rows[index];openSmall(`<h2>Escolha a produção</h2><p>${esc(row.entry.query)} ${row.entry.year||''}</p><form id="review-search" class="actions"><input id="review-query" aria-label="Corrigir título" value="${esc(row.entry.query)}"><button>Buscar novamente</button></form><div id="review-options"></div><button id="skip-row">Ignorar este título</button>`);const paint=()=>{$('#review-options').innerHTML=row.results.slice(0,20).map((m,i)=>`<button class="result-pick" data-result="${i}">${image(m.poster)?`<img src="${image(m.poster,'w185')}" alt="">`:''}<span>${esc(m.title)}<small style="display:block">${m.year||'Sem ano'} · ${m.type==='movie'?'Filme':'Série'} · ${esc(original(m))}</small></span></button>`).join('')||'<p>Nenhum resultado. Tente outro nome.</p>';$$('[data-result]').forEach(b=>b.onclick=async()=>{b.disabled=true;const m=row.results[Number(b.dataset.result)];row.state=await add(m,'unseen')?'added':'duplicate';row.message=m.title;$('#small').close();updateBulk();});};paint();$('#review-search').onsubmit=async e=>{e.preventDefault();try{row.results=(await searchBulk($('#review-query').value,row.kind||'multi')).items;paint();}catch(err){toast(err.message);}};$('#skip-row').onclick=()=>{row.state='skipped';$('#small').close();updateBulk();};}
function renderSettings(){$('#main').innerHTML=accountSettingsHTML()+heading('Seu espaço, suas escolhas.','Conexão, conta, segurança do acervo e portabilidade.')+`<div class="panel"><div class="eyebrow">01 / CONEXÃO</div><h2>Conectar ao TMDB</h2><p>Cole o <b>Token de Leitura da API</b>. Ele é salvo apenas neste navegador e enviado ao TMDB nas consultas. Não faz parte do código publicado nem do backup.</p><form id="token-form"><label>Token de Leitura da API<input id="token" type="password" autocomplete="off" spellcheck="false" placeholder="Cole seu token aqui" value="${esc(token)}"></label><div class="actions"><button class="primary" type="submit">Testar e salvar conexão</button><button type="button" id="disconnect">Desconectar</button><a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noopener">Obter token no TMDB</a></div></form></div><div class="panel"><div class="eyebrow">02 / SEU ACERVO</div><h2>Leve suas histórias com você.</h2><p>${accountUser()?'Os dados ficam na sua conta no Supabase. Aguarde a indicação de salvo na nuvem antes de trocar de aparelho.':'Os dados ficam neste navegador.'} Exporte um backup para manter uma cópia pessoal.</p><div class="actions"><button id="backup">Exportar backup completo</button><label>Restaurar backup JSON<input type="file" id="restore" accept=".json"></label></div><p class="note">${db.items.length} títulos · ${db.playlists.length} playlists. Restaurar substitui o acervo atual após confirmação.</p></div><div class="panel"><div class="eyebrow">03 / SOBRE</div><h2>VIDOnVIDO / VnV</h2><p>Seu arquivo pessoal de filmes, séries e animes. Animes são identificados inicialmente como animações em japonês; essa classificação pode não cobrir todo o catálogo. Títulos romanizados são usados quando disponíveis e podem ser ajustados no popup.</p><p>Dados e imagens: <a href="https://www.themoviedb.org" target="_blank" rel="noopener">TMDB</a>. Notas TMDB e notas pessoais são independentes.</p><p class="note">This product uses the TMDB API but is not endorsed or certified by TMDB.</p></div>`;if(backend.enabled){const panel=$('#token-form').closest('.panel');panel.querySelector('h2').textContent='Conexão do catálogo';panel.querySelector('p').textContent='O site consulta o TMDB automaticamente. Você não precisa configurar uma chave neste aparelho.';$('#token-form').hidden=true;}$('#token-form').onsubmit=async e=>{e.preventDefault();const t=$('#token').value.trim().replace(/^Bearer\s+/i,'');const button=e.submitter;button.disabled=true;try{await api('configuration',{},0,t);localStorage.setItem('vnv-token',t);token=t;setConnection();$('#connection').textContent='TMDB · conexão verificada';toast('Conectado! Seu catálogo já pode receber títulos.');}catch(err){toast(err.message);}finally{button.disabled=false;}};$('#disconnect').onclick=()=>{token='';try{localStorage.removeItem('vnv-token');}catch{}setConnection();$('#token').value='';toast('TMDB desconectado. Seu catálogo foi preservado.');};$('#backup').onclick=()=>download(`VIDOnVIDO-backup-${new Date().toISOString().slice(0,10)}.json`,JSON.stringify(db,null,2));$('#restore').onchange=async e=>{const file=e.target.files[0];if(!file)return;if(file.size>20e6)return toast('O backup excede o limite de 20 MB.');try{const incoming=validateBackup(JSON.parse(await file.text()));openSmall(`<h2>Restaurar backup?</h2><p>Os ${db.items.length} títulos atuais serão substituídos por ${incoming.items.length} títulos e ${incoming.playlists.length} playlists do arquivo. Exporte o acervo atual antes, se quiser preservá-lo.</p><button class="primary" id="confirm-restore">Restaurar e substituir</button>`);$('#confirm-restore').onclick=()=>{db=incoming;save();$('#small').close();renderSettings();toast('Backup restaurado.');};}catch(err){toast('Não foi possível importar: '+err.message);}};}
document.addEventListener('submit',e=>{if(e.target.id==='filters'){e.preventDefault();applyLiveFilters();}});
document.addEventListener('change',e=>{if(e.target.matches('#filters select')){applyLiveFilters();return;}if(e.target.matches('.pick')){const k=e.target.closest('.card').dataset.key;e.target.checked?selected.add(k):selected.delete(k);selectionBar();}});
document.addEventListener('contextmenu',e=>{const card=e.target.closest('.card');if(!card)return;e.preventDefault();menu(byKey(card.dataset.key),e.clientX,e.clientY);});
document.addEventListener('click',async e=>{const b=e.target.closest('button,a');if(!e.target.closest('#context'))closeContext();if(!b)return;try{if(b.id==='search-others'){go('discover',f.q);return;}if(b.dataset.view){go(b.dataset.view);return;}if(b.classList.contains('brand')){e.preventDefault();go('catalog');return;}if(b.classList.contains('close')){b.closest('dialog').close();return;}if(b.dataset.type!==undefined){f.type=b.dataset.type;selected.clear();render();resetCatalogScroll();if(view!=='catalog')loadRemote();return;}if(b.id==='clear-filters'){f={q:'',type:'',status:'',genre:'',from:'',to:'',rating:'',sort:'recent'};render();resetCatalogScroll();if(view!=='catalog')loadRemote();}if(b.id==='select-mode'){selectMode=!selectMode;selected.clear();render();}if(b.id==='more')loadRemote(true);if(b.id==='exit-playlist'){go('playlists');return;}if(b.dataset.action){const m=byKey(b.closest('.card').dataset.key);if(b.dataset.action==='detail'){if(selectMode){selected.has(key(m))?selected.delete(key(m)):selected.add(key(m));collection();}else detail(m);}else menu(m,e.clientX,e.clientY);}
if(b.dataset.menu){const m=byKey($('#context').dataset.key),action=b.dataset.menu;closeContext();if(action==='detail')detail(m);else if(action==='seen'||action==='unseen')await statusChange(m,action);else if(action==='playlist')playlistPicker([m]);else if(action==='share')shareCard(m);else if(action==='select'){selectMode=true;selected.add(key(m));render();}else if(action==='remove')removeItems([m]);else if(action==='remove-playlist'){const p=db.playlists.find(p=>p.id===activePlaylist);p.items=p.items.filter(k=>k!==key(m));p.movies=(p.movies||[]).filter(x=>key(x)!==key(m));save();collection();}}
if(b.dataset.batch){const a=b.dataset.batch,items=selectedMovies();if(a==='all'){shown.forEach(m=>selected.add(key(m)));collection();}else if(a==='close'){selectMode=false;selected.clear();render();}else if(!items.length)toast('Selecione pelo menos um título.');else if(a==='playlist')playlistPicker(items);else if(a==='export')exportList(items);else if(a==='more')removeItems(items);else{b.disabled=true;for(const m of items){const saved=db.items.find(x=>key(x)===key(m));if(saved)saved.status=a;else await add(m,a);}save();collection();toast(`${items.length} títulos atualizados.`);}}
if(b.dataset.shareList){await sharePlaylist(db.playlists.find(p=>p.id===b.dataset.shareList));return;}if(b.dataset.review!==undefined)reviewRow(Number(b.dataset.review));if(b.dataset.openList){activePlaylist=b.dataset.openList;view='catalog';f={q:'',type:'',status:'',genre:'',from:'',to:'',rating:'',sort:'recent'};render();}if(b.dataset.exportList){const p=db.playlists.find(p=>p.id===b.dataset.exportList);exportList(playlistMovies(p),p.name);}if(b.dataset.editList){const p=db.playlists.find(p=>p.id===b.dataset.editList);openSmall(`<h2>Editar playlist</h2><label>Nome<input id="edit-list-name" value="${esc(p.name)}" maxlength="100"></label><div class="actions"><button id="rename-list">Salvar nome</button><button class="danger" id="delete-list">Excluir playlist…</button></div><p class="note">Os filmes continuam no seu catálogo.</p>`);$('#rename-list').onclick=()=>{const name=$('#edit-list-name').value.trim();if(!name)return;p.name=name;save();$('#small').close();renderPlaylists();};$('#delete-list').onclick=()=>{openSmall('<h2>Excluir esta playlist?</h2><p>Somente a seleção será excluída. Seus títulos ficam no catálogo.</p><button class="danger" id="confirm-delete-list">Excluir playlist</button>');$('#confirm-delete-list').onclick=async e=>{e.target.disabled=true;try{await revokeShared(p.id);db.playlists=db.playlists.filter(x=>x.id!==p.id);save();$('#small').close();renderPlaylists();}catch(err){e.target.disabled=false;toast(err.message);}};};}}catch(err){toast(err.message||'Não foi possível concluir esta ação.');}});
for(const d of $$('dialog')){d.addEventListener('click',e=>{if(e.target!==d)return;const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();});}document.addEventListener('keydown',e=>{if(e.key==='Escape')closeContext();});window.addEventListener('resize',closeContext);window.addEventListener('beforeunload',e=>{if(bulk.running){e.preventDefault();e.returnValue='';}});window.addEventListener('storage',e=>{if(!cloud&&e.key===dataKey()&&e.newValue){try{db=validateBackup(JSON.parse(e.newValue));render();toast('Acervo atualizado em outra aba.');}catch{}}});
render();if(cloud){syncStatus(syncState);void cloud.flush();}if(storageError)toast('Não foi possível ler o acervo salvo. Seus dados antigos não foram apagados; restaure um backup antes de adicionar títulos.');

/* Navigation is a modal drawer: native focus trapping, Escape and inert background. */
const navigation = $('#navigation');
const menuToggle = $('#menu-toggle');
menuToggle.addEventListener('click', () => {
  navigation.showModal();
  menuToggle.setAttribute('aria-expanded', 'true');
});
navigation.addEventListener('close', () => {
  menuToggle.setAttribute('aria-expanded', 'false');
  menuToggle.focus({preventScroll:true});
});

document.addEventListener('input',e=>{
 if(view==='catalog'&&e.target.matches('#filters input[name="q"]')){
  f.q=e.target.value;selected.clear();collection();
 }
});

function renderSocial(){
 $('#main').innerHTML='<section class="social-wip"><span class="eyebrow">VIDOnVIDO / SOCIAL</span><div class="wip-word">WiP<span>✦</span></div><h1>O cinema fica melhor<br>em boa companhia.</h1><p>Work in progress · Estamos preparando este espaço.</p><button data-view="catalog">Voltar ao catálogo</button></section>';
}
function playlistHeading(p){
 return '<div class="playlist-heading"><div><span class="eyebrow">'+(p._shared?'PLAYLIST COMPARTILHADA':'MINHA PLAYLIST')+'</span><h1>'+esc(p.name)+'</h1><p>'+p.items.length+' títulos · '+(p._shared?'Salve uma cópia independente ou escolha filmes para seu catálogo.':'Uma seleção com a sua assinatura.')+'</p></div><div class="actions"><button id="exit-playlist">Minhas playlists</button>'+(p._shared?'<button class="primary" id="copy-playlist">Salvar uma cópia</button>':'<button class="primary" id="playlist-find-films">＋ Adicionar filmes</button><button data-share-list="'+p.id+'">Compartilhar link</button><button data-edit-list="'+p.id+'">Editar nome</button>')+'<button id="playlist-add-all">Adicionar todos ao catálogo</button><button id="playlist-add-selected">Adicionar selecionados ao catálogo</button></div></div>';
}
function sharedPayload(p){return cleanPlaylist({...p,movies:playlistMovies(p)});}
function persistShareOwners(){localStorage.setItem(ownersKey(),JSON.stringify(shareOwners));if(cloud){cloud.stage({db,owners:shareOwners});void cloud.flush();}}
function queueSharedUpdates(){
 for(const p of db.playlists){
  const owner=shareOwners[p.id];if(!owner)continue;
  let payload;try{payload=sharedPayload(p);}catch{toast('Playlist salva localmente. O link aceita até 500 filmes.');continue;}const signature=JSON.stringify(payload);
  if(owner.signature===signature)continue;
  shareQueue=shareQueue.catch(()=>{}).then(async()=>{
   try{await playlistRpc('vnv_publish_playlist',{p_id:owner.id,p_key:owner.key,p_payload:payload});owner.signature=signature;persistShareOwners();}
   catch{toast('Playlist salva no aparelho. Não foi possível atualizar o link; use Compartilhar link para tentar novamente.');}
  });
 }
}
async function sharePlaylist(p){
 if(!p)return;
 let owner=shareOwners[p.id];
 if(!owner){owner={id:crypto.randomUUID(),key:crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','')};shareOwners[p.id]=owner;persistShareOwners();}
 const payload=sharedPayload(p);
 await shareQueue.catch(()=>{});
 await playlistRpc('vnv_publish_playlist',{p_id:owner.id,p_key:owner.key,p_payload:payload});
 owner.signature=JSON.stringify(payload);persistShareOwners();
 const url=location.origin+location.pathname+'#playlist='+owner.id;
 openSmall('<h2>Uma seleção para compartilhar.</h2><p>Quem abrir pode ver os filmes, adicionar ao catálogo ou salvar uma cópia independente. Qualquer pessoa com este link poderá visualizar a lista.</p><label>Link da playlist<input id="playlist-link" readonly value="'+esc(url)+'"></label><div class="actions"><button class="primary" id="copy-playlist-link">Copiar link</button></div><p class="note">O link acompanha suas alterações. As cópias salvas por outras pessoas são independentes.</p>');
 $('#copy-playlist-link').onclick=async e=>{
 const button=e.currentTarget;
 try{await navigator.clipboard.writeText(url);button.textContent='✓ Copiado!';button.setAttribute('aria-label','Link copiado');}
 catch{button.textContent='Copie o link acima';$('#playlist-link')?.select();}
 };
}
async function revokeShared(id){
 const owner=shareOwners[id];if(!owner)return;if(!owner.signature){delete shareOwners[id];persistShareOwners();return;}
 await shareQueue.catch(()=>{});
 await playlistRpc('vnv_publish_playlist',{p_id:owner.id,p_key:owner.key,p_payload:null});
 delete shareOwners[id];persistShareOwners();
}
async function openSharedLink(){
 if(!location.hash.startsWith('#playlist=')){if(sharedPlaylist)go('catalog');return;}
 const id=location.hash.slice(10);
 if(!/^[0-9a-f-]{36}$/i.test(id)){toast('Link de playlist inválido.');return;}
 go('catalog');history.replaceState(null,'',location.pathname+location.search+'#playlist='+id);
 const current=++requestId;
 $('#main').innerHTML='<div class="loading">Abrindo playlist compartilhada…</div>';
 try{
  const data=await playlistRpc('vnv_read_playlist',{p_id:id});
  if(requestId!==current)return;
  if(!data)throw Error('Esta playlist não está mais disponível.');
  const p=cleanPlaylist(data);
  sharedPlaylist={...p,id,items:p.movies.map(key),_shared:true};
  activePlaylist='shared';render();
 }catch(e){if(requestId===current)$('#main').innerHTML='<div class="empty"><h2>Não foi possível abrir a playlist.</h2><p>'+esc(e.message)+'</p><button data-view="catalog">Meu catálogo</button></div>';}
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b)return;
 try{
  if(b.id==='copy-playlist'){
   const source=sharedPlaylist;if(!source)return;
   openSmall('<h2>Sua própria seleção.</h2><p>A cópia será independente. Os filmes não serão adicionados ao seu catálogo.</p><label>Nome da sua playlist<input id="copy-list-name" maxlength="100" value="'+esc(source.name)+'"></label><button class="primary" id="confirm-copy-playlist">Salvar cópia</button>');
   $('#confirm-copy-playlist').onclick=()=>{
    const name=$('#copy-list-name').value.trim();if(!name)return toast('Escolha um nome.');
    const movies=source.movies.map(publicMovie);
    db.playlists.push({id:crypto.randomUUID(),name,description:source.description,items:movies.map(key),movies});
    if(!save())return;$('#small').close();toast('Cópia salva em Minhas playlists.');
   };
  }
  if(b.id==='playlist-add-all'||b.id==='playlist-add-selected'){
   const p=currentPlaylist();if(!p)return;
   if(b.id==='playlist-add-selected'&&!selectMode){selectMode=true;selected.clear();render();toast('Selecione os filmes e clique novamente em Adicionar selecionados ao catálogo.');return;}
   const movies=playlistMovies(p).filter(m=>b.id==='playlist-add-all'||selected.has(key(m)));
   if(!movies.length)return toast('Selecione pelo menos um filme.');
   b.disabled=true;let count=0;
   for(const m of movies){if(!db.items.some(x=>key(x)===key(m))){db.items.push({...publicMovie(m),status:'unseen',personalRating:null,added:Date.now()});count++;}}
   if(save()){collection();toast(count+' filmes adicionados. Os já existentes foram preservados.');}
   b.disabled=false;
  }
 }catch(e){b.disabled=false;toast(e.message);}
});
window.addEventListener('hashchange',openSharedLink);
openSharedLink();

function findFilmsForPlaylist(){
 const p=currentPlaylist();
 if(!p||p._shared)return;
 openSmall('<h2>Adicionar filmes</h2><p>Escolha títulos para “'+esc(p.name)+'”. Seu catálogo pessoal não será alterado.</p><form id="playlist-film-search"><label>Buscar no TMDB<input name="query" id="playlist-film-query" type="search" maxlength="200" placeholder="Nome do filme ou série" required></label><div class="actions"><button class="primary" type="submit">Buscar</button></div></form><p id="playlist-film-feedback" role="status" aria-live="polite"></p><div id="playlist-film-results"></div>');
 const form=$('#playlist-film-search'),results=$('#playlist-film-results'),feedback=$('#playlist-film-feedback');
 let generation=0;
 form.onsubmit=async e=>{
  e.preventDefault();
  const query=$('#playlist-film-query').value.trim();if(!query)return;
  const run=++generation;
  feedback.textContent='Buscando títulos…';results.innerHTML='';
  try{
   const response=await search(query,'multi',1,true);
   if(run!==generation||!results.isConnected||!$('#small').open)return;
   feedback.textContent=response.items.length?'Clique em um título para adicioná-lo à playlist.':'Nenhum título encontrado. Tente outro nome.';
   results.innerHTML=response.items.map((m,i)=>'<button type="button" class="result-pick" data-film-index="'+i+'" '+(p.items.includes(key(m))?'disabled':'')+'>'+(image(m.poster)?'<img src="'+image(m.poster,'w185')+'" alt="">':'')+'<span>'+esc(m.title)+'<small style="display:block">'+(m.year||'Sem ano')+' · '+(m.type==='tv'?'Série':'Filme')+' · <span class="film-add-label">'+(p.items.includes(key(m))?'Já na playlist':'Adicionar')+'</span></small></span></button>').join('');
   results.querySelectorAll('[data-film-index]').forEach(button=>button.onclick=()=>{
    const current=db.playlists.find(x=>x.id===p.id);
    if(!current){feedback.textContent='Esta playlist não está mais disponível.';return;}
    const m=response.items[Number(button.dataset.filmIndex)],k=key(m);
    if(current.items.includes(k)){button.disabled=true;return;}
    const previousItems=[...current.items],previousMovies=[...(current.movies||[])];
    current.items.push(k);(current.movies??=[]).push(publicMovie(m));
    if(!save()){current.items=previousItems;current.movies=previousMovies;feedback.textContent='Não foi possível salvar. Libere espaço ou exporte um backup antes de tentar novamente.';return;}
    button.disabled=true;button.querySelector('.film-add-label').textContent='✓ Adicionado';
    feedback.textContent=m.title+' adicionado à playlist.';
    render();
   });
  }catch(err){if(run===generation&&feedback.isConnected)feedback.textContent=err.message;}
 };
 $('#playlist-film-query').focus();
}
document.addEventListener('click',e=>{
 if(e.target.closest('#playlist-find-films'))findFilmsForPlaylist();
});

let remoteSearchTimer;
function applyLiveFilters(){
 clearTimeout(remoteSearchTimer);
 const form=$('#filters');if(!form)return;
 Object.assign(f,Object.fromEntries(new FormData(form)),{from:'',to:'',rating:''});
 selected.clear();resetCatalogScroll();
 const filterToggle=$('#mobile-filters-toggle');if(filterToggle){const count=['type','status','genre'].filter(k=>f[k]).length;filterToggle.textContent='Filtros'+(count?' · '+count:'');}
 if(view==='catalog')collection();else loadRemote();
}
function closeDensity(focus=false){
 const panel=$('#density-panel'),button=$('#density-toggle');
 if(!panel||!button)return;
 panel.hidden=true;button.setAttribute('aria-expanded','false');
 if(focus)button.focus({preventScroll:true});
}
function setDensity(value){
 if(!['1','3','5','13'].includes(value))return;
 changeDisplay(value);
 $('#density-number').textContent=densityInfo(value).count;
 $('#density-toggle').setAttribute('aria-label','Visualização: '+densityInfo(value).label);
 const input=$('#density-range');input.value=['1','3','5','13'].indexOf(value);
 input.setAttribute('aria-valuetext',densityInfo(value).label);
}
document.addEventListener('click',e=>{
 const toggle=e.target.closest('#density-toggle');
 if(toggle){
  const panel=$('#density-panel');panel.hidden=!panel.hidden;
  toggle.setAttribute('aria-expanded',String(!panel.hidden));
  return;
 }
 const stop=e.target.closest('[data-density]');if(stop){setDensity(stop.dataset.density);return;}
 if(!e.target.closest('.density-control'))closeDensity();
});
document.addEventListener('input',e=>{if(e.target.id==='density-range')setDensity(['1','3','5','13'][Number(e.target.value)]);});
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&$('#density-panel')&&!$('#density-panel').hidden){closeDensity(true);}
});
document.addEventListener('focusin',e=>{
 if(!e.target.closest('.density-control'))closeDensity();
});

document.addEventListener('input',e=>{
 if(view!=='discover'||!e.target.matches('#filters input[name="q"]'))return;
 clearTimeout(remoteSearchTimer);requestId++;
 const form=e.target.form;
 remoteSearchTimer=setTimeout(()=>{if(view==='discover'&&form===$('#filters'))applyLiveFilters();},350);
});

function pinDescription(){return navbarPinned?'Desafixar barra: deixar no início da página':'Fixar barra: acompanhar a rolagem';}
function pinControl(){return '<button type="button" id="navbar-pin" aria-pressed="'+navbarPinned+'" aria-label="'+pinDescription()+'" data-tip="'+pinDescription()+'"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6l-1 7 4 4v2H6v-2l4-4-1-7Z"/><path d="M12 16v5"/></svg></button>';}
document.addEventListener('click',e=>{
 const pin=e.target.closest('#navbar-pin');if(!pin)return;
 navbarPinned=!navbarPinned;
 $('.catalog-controls')?.classList.toggle('is-unpinned',!navbarPinned);
 pin.setAttribute('aria-pressed',String(navbarPinned));
 pin.setAttribute('aria-label',pinDescription());pin.dataset.tip=pinDescription();
 try{localStorage.setItem('vnv-navbar-pinned',String(navbarPinned));}catch{toast('Preferência alterada, mas não foi possível salvá-la neste navegador.');}
});

// Touch-first filter disclosure; filtering still applies immediately.
document.addEventListener('click',e=>{
 const toggle=e.target.closest('#mobile-filters-toggle');if(!toggle)return;
 const open=toggle.getAttribute('aria-expanded')!=='true';
 toggle.setAttribute('aria-expanded',String(open));
 toggle.setAttribute('aria-label',open?'Recolher filtros':'Mostrar filtros');
 toggle.closest('.toolbar').classList.toggle('mobile-filters-open',open);
});

window.addEventListener('resize',()=>{
 const toggle=$('#density-toggle');if(!toggle)return;
 const current=densityInfo(displayMode);$('#density-number').textContent=current.count;
 toggle.setAttribute('aria-label','Visualização: '+current.label);
 $('#density-range').setAttribute('aria-valuetext',current.label);
 $$('[data-density]').forEach(b=>{const info=densityInfo(b.dataset.density);b.textContent=b.dataset.density==='1'?'≡':info.count;b.dataset.tip=info.label;b.setAttribute('aria-label',info.label);});
});

document.addEventListener('click',async e=>{
 const button=e.target.closest('button');if(!button)return;
 if(button.id==='account-signout'){
 if(bulk.running){toast('Aguarde ou interrompa a importação antes de sair.');return;}
 button.disabled=true;
 try{if(cloud&&!await cloud.flush())throw Error('Há alterações pendentes. Sincronize ou exporte suas alterações antes de sair.');await shareQueue;await signOutAccount();}catch(err){button.disabled=false;toast(err.message);}
 }
 if(button.id==='import-legacy-account'){
 try{
 const user=accountUser();if(!user)return;
 const owner=localStorage.getItem('vnv-legacy-owner');
 if(owner&&owner!==user.id)throw Error('O catálogo anterior já foi importado por outra conta neste navegador.');
 const raw=localStorage.getItem('vnv-data');if(!raw)throw Error('Não há catálogo anterior neste navegador.');
 const legacy=validateBackup(JSON.parse(raw));
 openSmall('<h2>Trazer seu catálogo anterior?</h2><p>Serão incorporados '+legacy.items.length+' títulos e '+legacy.playlists.length+' playlists. Os títulos já existentes nesta conta serão preservados.</p><button id="confirm-legacy-import" class="primary">Importar para minha conta</button>');
 $('#confirm-legacy-import').onclick=()=>{
 try{
 const present=new Set(db.items.map(key));db.items.push(...legacy.items.filter(m=>!present.has(key(m))));
 const lists=new Set(db.playlists.map(p=>p.id));db.playlists.push(...legacy.playlists.filter(p=>!lists.has(p.id)));
 if(!save())return;
 localStorage.setItem('vnv-legacy-owner',user.id);
 $('#small').close();renderSettings();toast('Catálogo importado. O backup anterior foi preservado.');
 }catch{toast('Não foi possível concluir a importação neste navegador.');}
 };
 }catch(err){toast(err.message);}
 }
});

async function refreshAccountCatalog(){
 if(!cloud||bulk.running||document.querySelector('dialog[open]')||document.activeElement?.matches('input,textarea,select'))return;
 try{await cloud.flush();const payload=await cloud.pull();if(payload){applyCloud(payload);selected.clear();if(['catalog','discover'].includes(view))collection();else if(view==='playlists')renderPlaylists();}syncStatus(syncState);}catch{syncStatus('offline');}
}
setInterval(()=>{if(!document.hidden)void refreshAccountCatalog();},15000);
window.addEventListener('focus',refreshAccountCatalog);window.addEventListener('online',refreshAccountCatalog);
window.addEventListener('beforeunload',e=>{if(cloud?.pending){e.preventDefault();e.returnValue='';}});
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b||!cloud)return;
 if(b.dataset.view==='settings')syncStatus(syncState);
 if(b.id==='sync-retry'){await refreshAccountCatalog();syncStatus(syncState);}
 if(b.id==='sync-backup')download('VnV-alteracoes-pendentes.json',JSON.stringify({pending:cloud.records().map(r=>({revision:r.revision,db:r.payload.db}))},null,2));
 if(b.id==='sync-cloud'){
 openSmall('<h2>Usar a versão da nuvem?</h2><p>As alterações pendentes deste aparelho serão substituídas. Exporte-as antes pelo botão nas configurações.</p><button id="confirm-use-cloud" class="primary">Usar versão da nuvem</button>');
 $('#confirm-use-cloud').onclick=async()=>{try{applyCloud(await cloud.useCloud());$('#small').close();renderSettings();syncStatus(syncState);}catch{toast('Não foi possível carregar a nuvem. Nada foi descartado.');}};
 }
});
