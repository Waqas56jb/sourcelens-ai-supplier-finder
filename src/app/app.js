import '@fontsource-variable/urbanist'
import './app.css'
import './dashboard.css'
import {PRODUCTS,gauge,ic,bg} from '../shared/data.js'
import {api,start,login,logout} from './api.js'
import {redraw,cropFrame} from './crop.js'
import {byOrder} from '../shared/order.js'
import {isMaker,roleOf} from '../shared/role.js'
import {isLuxury} from '../shared/luxury.js'
import {landed,BULKY} from '../shared/landed.js'

const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
document.querySelectorAll('[data-ic]').forEach(e=>e.innerHTML=ic(e.dataset.ic,+e.dataset.s||20));
/* ---------------- state ----------------
   res      the open search: {search, results, links, notice, cheapest_key, best_key, ...}
   latest   the newest search, shown on Home
   sup      every supplier seen, by key, so the drawer opens from any view
   saved    Map of supplier key -> saved row {id, supplier, note}
   cmp      suppliers picked for the comparison
   opening  1688 listings whose details are being loaded, tried: those already asked for
   moqList  the list in the China tab: 'small' (MOQ 1–2 or dropshipping), 'large' (higher or unknown MOQ) or 'all'
   region   the results tab: 'china' (marketplaces), 'europe' (European manufacturers) or 'web' (suppliers on the wider web) */
const fresh=()=>({view:'home',res:null,latest:null,searches:[],saved:new Map(),msgs:[],email:'',test:null,sup:new Map(),usage:null,loading:true,err:null,retry:null,
 plat:'All',region:'china',moqList:'small',flags:new Set(),cat:'All',dropFirst:false,sort:'first',less:false,cmp:new Set(),opening:new Set(),tried:new Set(),showLux:false,chat:null,text:'',lang:'en',busy:false,open:null});
let S=fresh();
const FLAGS=[['moq1','MOQ 1','user'],['dropshipping','Dropshipping or MOQ 1–2','truck'],['small_orders','Small orders','package'],['private_label','Private label','sparkles'],['direct_shipping','Direct shipping','map-pin'],['verified','Verified','badge-check'],['maker','Factories only','factory']];
const PLATS=['1688','Alibaba','AliExpress','Made-in-China','DHgate','Global Sources'];
/* The marketplaces searched by default: where manufacturers sell. AliExpress and DHgate shops resell and are off. */
const SEARCHED=['1688','Alibaba','Made-in-China'];
/* ---------------- helpers ---------------- */
/* Listing text comes from other websites, so everything printed goes through esc(). */
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const link=u=>/^https:\/\//.test(u||'')?esc(u):'';
const photo=u=>u?`background-image:url('${esc(u.replace(/['()\\\s]/g,c=>'%'+c.charCodeAt(0).toString(16)))}')`:'';
const pill=(t,c='',i)=>`<span class="pill ${c}">${i?ic(i,14,2.4):''}${t}</span>`;
const NS='<span class="ns">Not specified</span>';
const SIGN={USD:'$',CNY:'¥',EUR:'€'};
const num=n=>n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const money=(n,c='USD')=>(SIGN[c]||(c?c+' ':''))+num(n);
const range=(a,b,c)=>b==null||num(a)===num(b)?money(a,c):`${money(a,c)} – ${num(b)}`;
/* Original currency first, USD beside it when the listing uses another one. */
const price=s=>s.price_min==null?NS:`${range(s.price_min,s.price_max,s.currency||'')}${s.currency!=='USD'&&s.price_usd_min!=null?` <small>≈ ${range(s.price_usd_min,s.price_usd_max)}</small>`:''}`;
const usd=s=>s.price_usd_min==null?NS:money(s.price_usd_min);
const moq=s=>s.moq==null?null:s.moq.toLocaleString('en-US');
/* 1688 is in Chinese, so its titles, names and places are shown in English when a translation is there. */
const nameOf=s=>esc(s.supplier_name_en||s.supplier_name||s.marketplace+' seller');
const titleOf=s=>esc(s.title_en||s.product_title);
const placeOf=s=>esc(s.location_en||s.location||'');
/* 1688 gives the MOQ only on the listing page, so those listings are opened when it matters. */
const unopened=s=>s.marketplace==='1688'&&!s.detailed&&s.moq==null;
const moqText=s=>moq(s)?'MOQ '+moq(s):S.opening.has(s.key)?'Loading MOQ':unopened(s)&&!S.tried.has(s.key)?'MOQ in details':'MOQ not specified';
/* Estimated price of one piece delivered to the buyer's country (src/shared/landed.js). Only the price and the China
   shipping come from the seller, so it is always called an estimate. */
const rules=()=>S.res?.shipping||S.latest?.shipping;
/* The searched product's category decides how it travels; a listing's own category is only the fallback. */
const catOf=s=>s.searched_for?.category||S.res?.search?.category||s.category;
const deliv=s=>landed(s,{category:catOf(s),attributes:{weight_kg:s.searched_for?.weight_kg}},rules());
const toEur=n=>rules()?.usd_eur?` <small>≈ €${num(n*rules().usd_eur)}</small>`:'';
const where=()=>countryOf(rules()?.country||'FR');
const delivLine=s=>{const l=deliv(s);return l?`<div class="s dl">${ic('truck',14)}≈ ${money(l.total)} delivered to ${esc(where())}</div>`:''};
function delivCard(s,busy){const l=deliv(s),r=rules();if(!l)return r&&BULKY.has(catOf(s))?`<div class="card dv"><div class="r sp"><span class="lbl">Delivery to ${esc(where())}</span>${pill('Freight','g')}</div><p class="s">Large goods such as furniture, machines and vehicles travel by sea or road freight, priced per shipment, not as a parcel. Ask the supplier or a freight forwarder for a quote to your address.</p></div>`:'';
 const china=s.marketplace!=='1688'?'Seller ships from China directly':l.china_known?`<span>${money(l.china)} <small>from the listing</small></span>`:busy?'<span class="ns">Loading</span>':'<span class="ns">Not listed yet</span>';
 return `<div class="card dv"><div class="r sp"><span class="lbl">Delivered to ${esc(where())}, 1 piece</span>${pill('Estimate','g')}</div>
 <div class="tier"><span>Listed price</span>${money(l.product)}</div><div class="tier"><span>Shipping inside China</span>${china}</div><div class="tier"><span>Air parcel to ${esc(where())} <small>${l.kg} kg × ${money(r.rate_usd_kg)}/kg</small></span>${money(l.freight)}</div><div class="tier"><span>Import VAT ${Math.round(r.vat*100)}%</span>${money(l.vat)}</div>
 <div class="tier tot"><span>Estimated total${l.china_known?'':' <small>without China shipping</small>'}</span><b>${money(l.total)}${toEur(l.total)}</b></div>
 <p class="s">The weight is estimated from the product. The air rate is an average 2026 China to ${esc(where())} parcel price; your shipping agent's quote can differ, and some products pay customs duty too.</p></div>`}
/* Only a score from the visual check counts as a match score. */
const scoreOf=s=>s.match?s.match_score:null;
const MATCH={same:'Same product',similar:'Very similar',different:'Less similar'};
const img=s=>link(s.product_image)?`<img class="pi" src="${link(s.product_image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`:'';
const thumb=s=>`<div class="th ph0">${ic('image',20)}${img(s)}</div>`;
const ago=d=>{const days=Math.round((new Date().setHours(0,0,0,0)-new Date(d).setHours(0,0,0,0))/864e5);return days<=0?'Today':days===1?'Yesterday':days<7?days+' days ago':new Date(d).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})};
const count=n=>`${n} ${n===1?'supplier':'suppliers'}`;
let tt;function toast(t,i='check'){const e=$('#toast');e.innerHTML=ic(i,16,2.6)+esc(t);e.classList.add('on');clearTimeout(tt);tt=setTimeout(()=>e.classList.remove('on'),3200)}
const oops=e=>toast(e.message,'triangle-alert');
const spin=t=>`<div class="card wait"><div class="stp on"><i></i>${t}</div></div>`;
/* Remembers the suppliers of a search together with the product they were found for. */
function keep(res){res.results.forEach(s=>{s.searched_for={name:res.search.product_name,category:res.search.category,weight_kg:res.search.attributes?.weight_kg||null};S.sup.set(s.key,s)});return res}
/* Suppliers from history, messages and saved rows can be opened too. */
function learn(){const add=(k,s)=>{if(s&&!S.sup.has(k))S.sup.set(k,s)};
 S.searches.forEach(h=>h.top.forEach(s=>{s.searched_for={name:h.product_name,category:h.category};add(s.key,s)}));S.saved.forEach((x,k)=>add(k,x.supplier));S.msgs.forEach(m=>add(m.supplier_key,m.supplier))}
/* ---------------- groups ---------------- */
/* The same company on the same marketplace. A listing without a company name stands for itself. */
const companyOf=s=>s.supplier_name?(s.marketplace+' '+s.supplier_name).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,''):s.key;
const RANK={same:0,similar:1,different:2};
/* A token price, or one far below what other sellers of the same product ask, is not a price to count on. */
const realPrice=s=>s.price_check||s.price_low?null:s.price_usd_min;
const shown=s=>s.match==='same'||s.match==='similar';
/* One card per supplier: its best group decides where it stands. The listing shown is the one that comes first in the chosen order. */
function cards(list){const m=new Map();list.forEach(s=>{const k=companyOf(s);m.set(k,[...(m.get(k)||[]),s])});
 return [...m.values()].map(all=>{const top=Math.min(...all.map(s=>RANK[s.match]??2)),of=all.filter(s=>(RANK[s.match]??2)===top).sort((a,b)=>S.sort==='price'?up(realPrice(a),realPrice(b)):byOrder(a,b));return {s:of[0],all}})}
/* The listings a search shows first: same and very similar ones, or, when there are none, the same type of product in other designs. */
const listed=r=>{if(!r.compared)return r.results;const c=r.results.filter(shown);return c.length?c:r.results};
/* The suppliers worth comparing: the same product, or else the closest ones, or everything in a search without visual check. */
function pool(r){const c=cards(listed(r)).map(x=>x.s);return c.some(s=>s.match==='same')?c.filter(s=>s.match==='same'):c}
const NAV=[['home','Home','scan-search'],['results','Results','layout-grid'],['saved','Saved','bookmark'],['messages','Messages','message-circle'],['history','History','history']];
/* Messages grouped by supplier, newest first. A supplier just opened for a message comes on top. */
function threads(){const m=new Map();S.msgs.forEach(x=>{const t=m.get(x.supplier_key)||{key:x.supplier_key,supplier:x.supplier,msgs:[]};t.msgs.push(x);m.delete(t.key);m.set(t.key,t)});
 const l=[...m.values()].reverse();if(S.chat&&!m.has(S.chat)&&S.sup.has(S.chat))l.unshift({key:S.chat,supplier:S.sup.get(S.chat),msgs:[]});return l}
function chrome(){const n=new Set(S.msgs.map(m=>m.supplier_key)).size;
 $('#nav').innerHTML=NAV.map(([v,t,i])=>`<button class="nv ${S.view===v||(v==='results'&&S.view==='compare')?'on':''}" data-go="${v}">${ic(i,20)}${t}${v==='messages'&&n?`<b>${n}</b>`:v==='saved'&&S.saved.size?`<b style="background:var(--d2)">${S.saved.size}</b>`:''}</button>`).join('')+`<button class="nv" data-act="logout">${ic('log-out',20)}Log out</button>`;
 $('#tab').innerHTML=[NAV[0],NAV[2],null,NAV[3],NAV[4]].map(n=>n?`<button class="${S.view===n[0]||(n[0]==='home'&&['results','compare'].includes(S.view))?'on':''}" data-go="${n[0]}" aria-label="${n[1]}">${ic(n[2],22)}</button>`:`<button class="fab" data-act="pick" aria-label="Upload photo">${ic('camera',26)}</button>`).join('');
 $('#ttl').textContent={home:'Home',results:'Results',compare:'Compare suppliers',saved:'Saved suppliers',messages:'Messages',history:'History'}[S.view];
 const b=$('#back');b.style.display=S.view==='home'?'none':'grid';b.innerHTML=ic('arrow-left',20);$('#bell').innerHTML=ic('message-circle',20)}
function go(v){closeSup();if(v==='messages'&&innerWidth<=980&&S.view!=='messages'&&!S.fromMsg)S.chat=null;S.fromMsg=false;if(v==='results'&&!S.res)S.res=S.latest;if(v!=='results')S.err=null;S.view=v;render();window.scrollTo({top:0,behavior:'smooth'})}
/* ---------------- views ---------------- */
const V={};
/* Price per supplier: one measure, so one hue; the lowest price carries the accent. */
function priceChart(r){const l=pool(r).filter(s=>realPrice(s)!=null).sort((a,b)=>a.price_usd_min-b.price_usd_min).slice(0,9),max=Math.max(...l.map(s=>s.price_usd_min));
 return l.length?`<div class="bars">${l.map((s,i)=>`<button class="brow ${i?'':'low'}" data-sup="${esc(s.key)}" aria-label="${nameOf(s)}, ${money(s.price_usd_min)} per piece"><span class="bn el">${esc(s.marketplace)}</span><span class="bt"><i style="--w:${(s.price_usd_min/max*100).toFixed(1)}%;--d:${i*.04}s"></i></span><span class="bv">${money(s.price_usd_min)}</span><span class="tip" aria-hidden="true"><b>${nameOf(s)}</b>${moqText(s)}${s.location?' · '+placeOf(s):''}</span></button>`).join('')}</div>`:'<p class="s">This search returned no listings with a price.</p>'}
const samples=()=>`<div class="sm-sec"><h2>Try a <em>sample</em></h2><div class="samples">${PRODUCTS.map(p=>`<button class="im smp" data-sample="${p.id}" style="${bg(p.id+'_cr')}"><span></span><span class="pill">${p.short}</span></button>`).join('')}</div></div>`;
function homeCards(){if(S.loading)return `<div class="full">${spin('Loading your searches')}</div>`;
 const last=S.searches[0],r=S.latest,short=[...S.saved.values()].slice(0,4).map(x=>x.supplier),t=threads().find(x=>x.msgs.length),m=t?.msgs.at(-1);
 return `${last?`<button class="im last ph0" data-hist="${last.id}" style="${photo(last.image_url)}"><div class="r sp">${pill('Last search','gd','history')}${pill(ago(last.created_at))}</div><div class="bar gd"><div><h3>${esc(last.product_name)}</h3><span style="font-size:13px;opacity:.8">${count(last.result_count)}${last.lowest_price!=null?' · from '+money(+last.lowest_price):''}</span></div><span class="ib o">${ic('chevron-right',20)}</span></div></button>
 <div class="card chart"><div class="r sp wrap"><h3>${esc(last.product_name)}: lowest prices</h3><span class="s">USD per piece, lowest listed</span></div>${r?priceChart(r):'<p class="s">These results could not be loaded. Open the search from History to try again.</p>'}</div>`
 :'<div class="card full"><h3>No searches yet</h3><p class="s" style="margin-top:6px">Add a photo above and your latest results appear here.</p></div>'}
 <div class="card list"><div class="r sp"><h3>Saved suppliers</h3>${short.length?'<button class="pill bgp" data-go="saved">Compare</button>':''}</div>${short.length?`<div>${short.map(s=>`<button class="li" data-sup="${esc(s.key)}">${thumb(s)}<div class="grow"><b class="el">${nameOf(s)}</b><small class="el">${esc(s.marketplace)} · ${moqText(s)}</small></div><div class="price sm">${usd(s)}</div></button>`).join('')}</div>`:'<p class="s">Tap the bookmark on any supplier to keep it here.</p>'}</div>
 ${t?`<button class="card dk msgc" data-chat="${esc(t.key)}"><div class="r">${thumb(t.supplier)}<div class="grow"><h3 class="el">${nameOf(t.supplier)}</h3><span class="s el">${esc(t.supplier.marketplace)}</span></div></div><div class="bub it clip">${esc(m.body)}</div><span class="r sp"><span class="s">${ago(m.created_at)}</span><span class="pill o">Open</span></span></button>`
 :'<div class="card dk msgc"><h3>No messages yet</h3><div class="s">Open a supplier and choose Message to prepare an inquiry in English or Chinese.</div></div>'}`}
/* Optional brand, for genuine stock of a brand the photo may not show (a Moncler logo is often too small to read). */
const brandField=id=>`<label class="linkin brandin"><span>${ic('badge-check',18)}</span><input id="${id}" data-brand maxlength="60" autocomplete="off" value="${esc(S.brand||'')}" placeholder="Brand (optional), e.g. Moncler" aria-label="Brand for genuine stock, optional"></label>`;
/* When the Apify credit is used up, every marketplace search would come back empty: say so before a photo is added. */
const creditNote=()=>{const c=S.usage?.data_credit;if(!c?.out)return '';const on=c.renews?` or when it renews on ${new Date(c.renews).toLocaleDateString('en-GB',{day:'numeric',month:'short'})}`:'';
 return note('triangle-alert',`<b>Marketplace searches are paused: this month's credit of the data service (Apify) is used up</b> (${money(c.used)} of ${money(c.limit)}). Photos are still read and the Web tab still works, but no marketplace or Europe listings can load until credit is added to the Apify account${on}.`)};
V.home=()=>`<div class="dash fade">
 ${creditNote()}
 <div class="up"><h1>Find the <em>supplier</em> for any product</h1>
  <div class="drop" data-act="pick" id="drop" role="button" tabindex="0"><div class="th">${ic('image-up',30)}</div><div class="grow"><h3>Add a product photo</h3><div class="s">Drop it here or tap to browse</div></div><div class="ib o">${ic('arrow-up',20,2.4)}</div></div>
  <form class="linkin" id="linkform" novalidate><span>${ic('link',18)}</span><input id="imglink" type="url" inputmode="url" autocomplete="off" placeholder="Paste a product or image link" aria-label="Product or image link"><button class="ib s o" aria-label="Search with this link">${ic('arrow-right',18,2.4)}</button></form>
  ${brandField('brandhome')}
  <div class="r wrap mk"><span class="s">Searches</span>${SEARCHED.map(x=>pill(x)).join('')}</div></div>
 <div class="im scene" style="${bg('hero')}"><span></span><div class="bar gd"><div><h3>Try it with a sample</h3><span style="font-size:13px;opacity:.8">Runs a real search</span></div><button class="ib o" data-sample="bag" aria-label="Run a sample search">${ic('play',18)}</button></div></div>
 ${homeCards()}
 ${samples()}
</div>`;
/* A factory that the marketplace inspected stands out from one that only says so, and from resellers. */
const ROLE={checked:['Verified factory','k','badge-check'],listed:['Listed as factory','g','factory'],reseller:['Reseller','g','package']};
const roleText=s=>ROLE[roleOf(s)]?.[0];
const typePill=s=>ROLE[roleOf(s)]?pill(...ROLE[roleOf(s)]):'';
const dropPill=s=>s.dropshipping?pill('Dropshipping','o','truck'):'';
/* A token price such as ¥0.10: shown as listed, but marked. */
const checkPill=s=>s.price_check?pill('Check price','p'):s.price_low?pill('Below usual price','p'):'';
const cmpText=k=>S.cmp.has(k)?ic('check',14,2.6)+'Selected':ic('plus',14,2.6)+'Compare';
const cmpPill=s=>`<button class="pill g cp ${S.cmp.has(s.key)?'sel':''}" data-cmp="${esc(s.key)}" aria-pressed="${S.cmp.has(s.key)}" aria-label="Compare ${nameOf(s)}">${cmpText(s.key)}</button>`;
const card=({s,all},i,r)=>{const has=k=>all.some(x=>x.key===k),low=s.key===r.cheapest_key,best=has(r.best_key),more=all.length-1;return `<div class="sc" data-sup="${esc(s.key)}" data-match="${s.match||''}" style="animation-delay:${Math.min(i,12)*.05}s">
 <div class="im ph0 ${low?'best':''}">${ic('image',34)}${img(s)}<div class="r sp tp"><div class="r wrap tg">${low?pill('Lowest price','o'):''}${scoreOf(s)!=null?pill(s.match_score+'% match','gd',best?'check':''):''}</div><button class="ib s ${S.saved.has(s.key)?'on':''}" data-save="${esc(s.key)}" aria-label="Save">${ic('bookmark',16)}</button></div><div class="r sp bt2">${pill(esc(s.marketplace),'k')}${s.verified?pill('Verified','gd','badge-check'):''}</div></div>
 <div class="bd"><h3>${titleOf(s)}</h3><div class="s el">${nameOf(s)}</div>${s.location?`<div class="s r loc">${ic('map-pin',14)}<span class="el">${placeOf(s)}</span></div>`:''}<div class="s only-m">${esc(s.marketplace)}${s.verified?' · Verified':''}</div>
 <div class="r tags">${checkPill(s)}${dropPill(s)}${typePill(s)}${pill(moqText(s),s.moq===1?'o':'g')}${s.other_colour?pill('Other colour shown','g'):''}${more?`<button class="pill p" data-sup="${esc(s.key)}" data-more="1">+${more} more ${more===1?'listing':'listings'}</button>`:''}${r.compared&&shown(s)?cmpPill(s):''}</div>
 <div class="price" style="margin-top:auto;padding-top:4px">${price(s)}</div>${delivLine(s)}
 <div class="r acts"><button class="btn sm grow" data-sup="${esc(s.key)}">View supplier</button><button class="ib o" style="width:46px;height:46px" data-msg="${esc(s.key)}" aria-label="Message">${ic('message-circle',18)}</button></div></div></div>`};
/* Someone who sells one or two pieces can supply single customer orders, also when the listing does not say dropshipping. */
const single=s=>s.dropshipping===true||(s.moq!=null&&s.moq<=2);
const pass=(s,f)=>f==='moq1'?s.moq===1:f==='dropshipping'?single(s):f==='maker'?isMaker(s):s[f]===true;
/* Missing prices and MOQs sort last, and so do token prices. 'first' is the default: same product, factories before resellers, then MOQ 1, dropshipping and small orders. */
const SORT={first:byOrder,price:(a,b)=>up(realPrice(a),realPrice(b)),moq:(a,b)=>up(a.moq,b.moq),match:()=>0};
const up=(a,b)=>a===b||(a==null&&b==null)?0:a==null?1:b==null?-1:a-b;
const inList=s=>S.moqList==='all'||(S.moqList==='small')===single(s);
const filtered=()=>S.res.results.filter(s=>inList(s)&&(S.plat==='All'||s.marketplace===S.plat)&&(S.cat==='All'||s.category===S.cat)&&[...S.flags].every(f=>pass(s,f)));
const inOrder=l=>l.sort(({s:a},{s:b})=>(S.dropFirst?single(b)-single(a):0)||SORT[S.sort](a,b)||(b.match_score??0)-(a.match_score??0));
/* What went wrong at a marketplace, by name. Nothing is said about marketplaces that answered. */
function sourceNotes(r){const l=r.sources||[];return [...new Set(l.filter(x=>!x.ok).map(x=>x.marketplace))].map(m=>{const bad=l.find(x=>x.marketplace===m&&!x.ok),good=l.find(x=>x.marketplace===m&&x.ok);
 return !good?`${bad.reason||m+' could not be searched'}. Its suppliers are missing from these results.`:good.method==='photo'?`The main ${m} photo source did not answer, so the backup source was used.`:`The ${m} photo search did not answer, so ${m} was searched by keywords.`})}
const note=(i,t,btn='')=>`<div class="card note"><div class="th o">${ic(i,22)}</div><p class="grow">${t}</p>${btn}</div>`;
const again='<button class="btn sm" data-act="again">Search again</button>';
const head=(t,n,right='')=>`<div class="r sp gh"><h2>${t} <span>(${n})</span></h2><div class="r wrap">${right}</div></div>`;
const cmpBtn=()=>`<button class="btn o sm" data-act="compare">${ic('columns-3',17)}Compare${S.cmp.size?' '+S.cmp.size:''}</button>`;
/* Results of one search: same product first, then very similar ones. The rest stays behind a button. */
function groups(r){const l=filtered(),none=`<div class="card" style="text-align:center;padding:50px 20px"><h3>No suppliers with these filters</h3><button class="btn sm" data-act="clear" style="margin-top:16px">Clear filters</button></div>`,grid=c=>`<div class="grid">${c.map((x,i)=>card(x,i,r)).join('')}</div>`;
 if(!l.length)return none;
 if(!r.compared)return grid(inOrder(cards(l)));
 const c=inOrder(cards(l.filter(shown))),same=c.filter(x=>x.s.match==='same'),near=c.filter(x=>x.s.match==='similar'),rest=inOrder(cards(l.filter(s=>!shown(s)))),open=S.less||(!same.length&&!near.length);
 const load=l.some(s=>shown(s)&&unopened(s)&&!S.tried.has(s.key))?`<button class="btn sm w" data-act="moq" ${S.opening.size?'disabled':''}>${S.opening.size?'Loading from 1688':'Load 1688 MOQs'}</button>`:'';
 return `${same.length?head('Same product',count(same.length),load+cmpBtn())+grid(same):''}
 ${near.length?head('Very similar',near.length,same.length?'':load+cmpBtn())+grid(near):''}
 ${rest.length&&!same.length&&!near.length&&!S.less?head('Less similar: same type of product, other designs',rest.length,cmpBtn())+grid(rest):rest.length?`<button class="btn w more" data-act="less" aria-expanded="${open}">${open?'Hide':'Show'} ${rest.length} less similar ${rest.length===1?'result':'results'}${ic('chevron-down',18)}</button>${open?grid(rest):''}`:''}`}
/* What sellers of the same product usually ask, so one listing's price can be read against the others. */
const bandNote=r=>{const b=r.price_band;if(!b?.markets)return '';return `<div class="card note pb2"><div class="th o">${ic('badge-dollar-sign',22)}</div><p class="grow"><b>Usual listed price for ${b.of==='same'?'the same product':'very similar products'}: ${b.markets.map(m=>`${esc(m.marketplace)} ${money(m.low)}–${money(m.high)}`).join(' · ')}</b> (middle half of ${b.markets.map(m=>`${m.sellers} ${esc(m.marketplace)}`).join(' and ')} sellers). These are the prices sellers publish. The price for your quantity, size and colour is the one in the seller's written quote, and “Ask price” asks for it.${r.results.some(s=>s.price_low)?' Listings far below the usual price on their marketplace are marked “Below usual price”.':''}</p></div>`};
/* Two lists, as buyers use them: suppliers for single customer orders, and the best ones for larger quantities.
   A listing whose MOQ is not known yet stays in the second list until its page is opened. */
function moqLists(r){const base=listed(r),n=f=>cards(base.filter(f)).length,small=n(single),large=n(s=>!single(s));
 return `<div class="seg mq" role="tablist" aria-label="Order size">${[['small','MOQ 1–2 & dropshipping',small,'user'],['large','Higher MOQ',large,'package'],['all','All suppliers',small+large,'layout-grid']].map(([k,t,c,i])=>`<button role="tab" class="${S.moqList===k?'on':''}" data-moqlist="${k}" aria-selected="${S.moqList===k}">${ic(i,16)}<span>${t}</span><b>${c}</b></button>`).join('')}</div>
 ${S.moqList==='large'?'<p class="s mqn">The best suppliers for larger quantities: same product first, then factories, then the lowest price. A listing whose MOQ is not listed yet is here too until its page is opened.</p>':S.moqList==='small'?'<p class="s mqn">Suppliers that sell 1 or 2 pieces, or offer dropshipping: for single customer orders.</p>':''}`}
/* The shop page a photo came from, with the shop's price to compare with. */
const sourceCard=x=>x&&link(x.url)?`<a class="li src" href="${link(x.url)}" target="_blank" rel="noopener noreferrer"><div class="th o">${ic('external-link',18)}</div><div class="grow"><small>${x.price!=null?'Shop price on':'From'} ${esc(x.site)}</small><b class="el">${x.price!=null?money(x.price,x.currency||''):esc(x.title||x.site)}</b></div></a>`:'';
/* Companies with evidence that they may make the product. The server gives the reasons, and never says it is certain. */
function leadCard(r){const l=(r.leads||[]).map(x=>({...x,s:S.sup.get(x.key)})).filter(x=>x.s),brand=esc(r.search.attributes?.brand||'');if(!l.length)return '';
 return `<section class="card leads"><div><h2>Strongest factory leads</h2><p class="s">Evidence, not proof. Ask them if they make this product.</p></div>${l.map(x=>`<button class="li" data-sup="${esc(x.key)}">${thumb(x.s)}<div class="grow"><b class="el">${nameOf(x.s)}</b><span class="r wrap">${[x.photo&&'Same photos as the shop',x.same&&'Same product',x.label&&`Uses the name ${brand}`,x.checked?'Verified factory':(x.maker&&'Listed as factory'),x.design&&'Says it is its own design',x.earlier&&`Matched ${x.earlier} other ${x.earlier===1?'product':'products'} of yours`,x.s.moq!=null&&'MOQ '+moq(x.s)].filter(Boolean).map(t=>pill(t,'g')).join('')}</span></div><div class="price sm">${usd(x.s)}</div></button>`).join('')}</section>`}
/* ---------------- Europe ---------------- */
/* Two tabs: marketplace suppliers, which are mostly in China, and manufacturers in Europe for shorter delivery. */
const regionTabs=(r,close)=>{const n=x=>x?.ok?(x.factories||x.companies).length:null;return `<div class="seg" role="tablist" aria-label="Where the suppliers are">${[['china','Factories in China','China',close,'factory'],['europe','Factories in Europe','Europe',n(r.europe),'globe'],['web','Websites & distributors','Web',n(r.web),'link']].map(([k,a,t,c,i])=>`<button role="tab" class="${S.region===k?'on':''}" data-region="${k}" aria-selected="${S.region===k}" aria-label="${a}">${ic(i,17)}<span><i class="lg">${a}</i><i class="sh">${t}</i></span>${c!=null?`<b>${c}</b>`:''}</button>`).join('')}</div>`};
const REGION=typeof Intl.DisplayNames==='function'?new Intl.DisplayNames(['en'],{type:'region'}):null;
const countryOf=c=>{try{return REGION?.of(c)||c}catch{return c}};
/* Europages lists companies and what they make, not stock: there is no price or MOQ, and nothing is said to be this exact item. */
/* Europages photos sit on Amazon S3. The path form of the address opens on networks that block the bucket's own host name. */
const s3=u=>String(u||'').replace(/^https:\/\/([a-z0-9-]+)\.s3\.([a-z0-9-]+)\.amazonaws\.com\//,'https://s3.$2.amazonaws.com/$1/');
const euCard=(f,i)=>`<div class="sc eu\" style="animation-delay:${Math.min(i,12)*.05}s">
 <div class="im ph0">${ic('factory',34)}${link(f.image)?`<img class="pi" src="${link(s3(f.image))}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`:''}<div class="r sp tp"><div class="r wrap tg">${pill(esc(countryOf(f.country)),'gd','map-pin')}</div></div><div class="r sp bt2">${pill('Europages','k')}${f.quick?pill('Replies within a day','gd'):''}</div></div>
 <div class="bd"><h3>${esc(f.product?.name||f.name)}</h3><div class="s el">${esc(f.name)}</div><div class="s r loc">${ic('map-pin',14)}<span class="el">${esc([f.city,countryOf(f.country)].filter(Boolean).join(', '))}</span></div>
 <div class="r tags">${f.types.map(t=>pill(esc(t),t==='Manufacturer'?'o':'g',t==='Manufacturer'?'factory':'')).join('')}${f.founded?pill('Since '+f.founded,'g'):''}${f.staff?pill(esc(f.staff)+' staff','g'):''}</div>
 <div class="s" style="margin-top:auto;padding-top:4px">Price and MOQ: ask the factory</div>
 <div class="r acts">${link(f.profile_url)?`<a class="btn sm grow" href="${link(f.profile_url)}" target="_blank" rel="noopener noreferrer">${ic('message-circle',16)}Contact on Europages</a>`:''}${/^https?:\/\//.test(f.website||'')?`<a class="ib o" style="width:46px;height:46px" href="${esc(f.website)}" target="_blank" rel="noopener noreferrer" aria-label="Website of ${esc(f.name)}">${ic('external-link',18)}</a>`:''}</div></div></div>`;
function europeView(r){const e=r.europe,q=r.search;
 if(!e)return note('globe','<b>Factories in Europe were not searched for this product yet.</b> Searches made from now on include them. Search again to see them.',q.image_url?again:'');
 if(!e.ok)return note('triangle-alert',`<b>${esc(e.reason)}.</b> The factories in China are not affected. Search again in a few minutes to see the European ones.`,q.image_url?again:'');
 if(!e.factories.length)return note('globe',`<b>No manufacturer in Europe came back for “${esc(e.query)}”.</b> The European directory has no company that shows this kind of product. The factories in China are in the other tab.`);
 return `${note('globe',`<b>${count(e.factories.length).replace('supplier','manufacturer')} in Europe that make ${esc(e.query)} products.</b> They come from Europages, the European business directory, and usually make to order. None of them is shown to sell this exact item, so send them your photo. Prices and MOQ are not listed. Delivery inside Europe is shorter than from China.`)}
 ${head('Manufacturers in Europe',e.factories.length)}<div class="grid">${e.factories.map(euCard).join('')}</div>`}
/* ---------------- web ---------------- */
/* Companies found on websites, directories and brand pages. Each one comes with the page that shows it. */
const WTYPE={brand_owner:['Brand owner','k','badge-check'],licensee:['Brand licensee','k','badge-check'],manufacturer:['Manufacturer','o','factory'],authorized_distributor:['Authorized distributor','k','badge-check'],stock_wholesaler:['Branded stock wholesaler','k','package'],luxury_dropshipper:['Luxury B2B & dropshipping','k','truck'],personal_shopper:['Personal shopper','g','user'],wholesaler:['Wholesaler','g','package'],directory:['Directory listing','g','link'],retailer:['Shop','g','package']};
const WMATCH={same_product:'Same product',same_brand:'Same brand',same_type:'Same kind of product'};
const webRow=(c,i)=>{const host=u=>{try{return new URL(u).hostname.replace(/^www\./,'')}catch{return ''}},go=(u,t,ico='external-link')=>link(u)?`<a class="pill bgp" href="${link(u)}" target="_blank" rel="noopener noreferrer">${ic(ico,14)}${t}</a>`:'';
 return `<article class="card wb" style="animation-delay:${Math.min(i,12)*.04}s"><div class="r sp wrap"><div class="grow" style="min-width:0"><h3>${esc(c.name)}</h3><span class="s">${esc(c.country||'Country not specified')}${c.website?' · '+esc(host(c.website)):''}</span></div><div class="r wrap" style="gap:6px">${pill(...WTYPE[c.type])}${pill(WMATCH[c.match],c.match==='same_product'?'o':'g')}</div></div>
 ${c.evidence?`<blockquote>“${esc(c.evidence)}”<cite>${esc(c.source_site)}</cite></blockquote>`:''}
 <div class="r wrap ct">${c.email?`<a class="pill" href="mailto:${esc(c.email)}">${ic('mail',14)}${esc(c.email)}</a>`:''}${c.phone?`<a class="pill" href="tel:${esc(c.phone.replace(/[^+\d]/g,''))}">${ic('phone',14)}${esc(c.phone)}</a>`:''}${c.min_order?pill('Min. order: '+esc(c.min_order),'g'):''}</div>
 <div class="r wrap" style="gap:6px">${go(c.website,'Website')}${go(c.source_url,'Proof page','badge-check')}${c.contact_url&&c.contact_url!==c.website?go(c.contact_url,'Contact page','message-circle'):''}</div></article>`};
/* What a buyer checks before paying for branded stock. The app shows what each company says; it never says goods are genuine. */
const brandChecks=b=>`<div class="card chk"><h3>Before you buy ${esc(b)} stock</h3><ol>
 <li>Ask for the supplier's purchase invoice from ${esc(b)} or an authorised distributor, its company number and its EU VAT number, and check the VAT number on the EU VIES website.</li>
 <li>Check the company on ${esc(b)}'s own website or store list when the brand publishes one, and in the official company register of its country.</li>
 <li>Avoid prices far below ${esc(b)}'s own, and any offer that says AAA, 1:1, mirror, replica or inspired.</li>
 <li>Pay by bank transfer to an account in the company's own name, never by personal transfer, gift card or crypto.</li>
 <li>Order one piece or a small lot first and check labels, tags and codes. Many brands let you check a code or tag on their own website.</li></ol>
 <p class="s">Each company below is shown with the page where it says what it sells. SourceLens does not check whether goods are genuine.</p></div>`;
function webView(r){const w=r.web,q=r.search,brand=q.attributes?.is_branded&&q.attributes.brand;
 if(!w)return note('link','<b>The wider web was not searched for this product yet.</b> Searches made from now on include it. Search again to see the suppliers found on websites and directories.',q.image_url?again:'');
 if(!w.ok)return note('triangle-alert',`<b>${esc(w.reason)}.</b> The marketplace results are not affected. Search again in a few minutes.`,q.image_url?again:'');
 if(!w.companies.length)return note('link',`<b>No supplier for “${esc(w.query)}” came back from websites and directories.</b> The marketplace results are in the other tabs.`);
 const genuine=w.companies.filter(c=>['brand_owner','licensee','manufacturer','authorized_distributor','stock_wholesaler','luxury_dropshipper','wholesaler'].includes(c.type)).length,stock=w.companies.filter(c=>c.type==='stock_wholesaler').length;
 return `${note('link',`<b>${w.companies.length} ${w.companies.length===1?'company':'companies'} found on company websites, directories and brand pages${genuine?`, ${genuine} of them ${brand?'the brand, its distributors or wholesalers':'manufacturers or wholesalers'}`:''}.</b> Each one comes with the page that shows it: open “Proof page” to check before you buy.${brand?` For genuine ${esc(brand)} goods, buy from the brand, its authorized distributors${stock?` or the ${stock} branded stock ${stock===1?'wholesaler':'wholesalers'} below, who say on their own pages that they sell original stock to businesses`:''}. They usually sell to registered companies.`:''}`)}
 ${brand&&w.luxury?luxGuide(brand,w.companies):''}
 ${brand&&w.stock?brandChecks(brand):''}
 ${head('Suppliers on the web',w.companies.length)}<div class="wbl">${w.companies.map(webRow).join('')}</div>`}
/* How genuine luxury reaches resellers, from research on concierge and sourcing services. Each channel names how many companies of that kind the search found. */
const luxGuide=(b,list)=>{const n=t=>list.filter(c=>t.includes(c.type)).length,k=(t,x)=>n(t)?` <b>${n(t)} below.</b>`:x?` ${x}`:'';
 return `<div class="card chk"><h3>Where genuine ${esc(b)} comes from</h3><p class="s">${esc(b)} makes its goods in its own and contracted factories and sells them only through its stores, chosen stockists and distributors. It does not sell through factories or marketplaces, so a “factory price” for genuine ${esc(b)} does not exist. Luxury concierge and sourcing services use these channels:</p><ol>
 <li><b>The brand's wholesale account.</b> For a registered shop the brand accepts as a stockist; the brand chooses who.${k(['brand_owner','authorized_distributor'])}</li>
 <li><b>Stock houses and distributors.</b> Current and past-season stock and overstock lots sold to businesses, mostly in Italy.${k(['stock_wholesaler'])}</li>
 <li><b>Luxury B2B and dropshipping platforms.</b> They supply online shops from European boutique and warehouse stock, piece by piece: the closest to dropshipping genuine luxury.${k(['luxury_dropshipper'])}</li>
 <li><b>Personal shoppers and concierge services.</b> They buy at the brand's stores through their client advisors, at retail price plus a fee: for rare pieces, not for margin.${k(['personal_shopper'])}</li></ol>
 <p class="s">Prices from these channels are close to the brand's own, rarely far below. An offer far below them is a warning sign.</p></div>`};
/* A luxury brand on the marketplaces: what looks like it there is not from the brand's channels, so it is kept out of the way until asked for. */
const luxNote=r=>{const a=r.search.attributes,n=r.web?.ok?r.web.companies.filter(c=>c.type!=='retailer'&&c.type!=='directory').length:0;
 return note('badge-check',`<b>${esc(a.brand)} does not sell through 1688, Alibaba or Made-in-China.</b> The ${count(cards(listed(r)).length)} there that look like this item are not ${esc(a.brand)}'s own channels, so they are hidden. ${n?`For original ${esc(a.brand)}, open Websites & distributors: ${n} ${n===1?'company':'companies'} with the page that shows what they sell.`:'For original goods, use Websites & distributors.'}`,`<div class="r wrap">${n?`<button class="btn sm" data-region="web">${ic('link',16)}Genuine channels</button>`:''}<button class="btn o sm" data-act="showlux">Show look-alikes</button></div>`)};
const lux=r=>{const a=r.search.attributes||{};return Boolean(a.is_branded&&a.brand&&isLuxury(a.brand))};
/* For a known brand: the marketplace sellers are not checked, so point to the brand's channels and stock wholesalers. */
const genuineNote=r=>{const a=r.search.attributes||{};if(!(a.is_branded&&a.brand&&r.web?.stock))return '';const n=r.web.ok?r.web.companies.filter(c=>['brand_owner','authorized_distributor','stock_wholesaler'].includes(c.type)).length:0;
 return note('badge-check',`<b>Looking for genuine ${esc(a.brand)}? Open Websites & distributors.</b> Marketplace sellers below are not checked by ${esc(a.brand)} or by this app, and well-known brands are often copied on marketplaces. ${n?`${n} ${n===1?'company':'companies'} there ${n===1?'is':'are'} the brand or ${n===1?'a wholesaler':'wholesalers'} who say they sell original ${esc(a.brand)} stock to businesses, each with its page.`:'That tab lists the brand\'s own channels when they are public.'}`,`<button class="btn sm" data-region="web">${ic('link',16)}Genuine stock sources</button>`)};
const linkCards=r=>`<div class="links">${r.links.map(l=>`<a class="li" href="${link(l.url)}" target="_blank" rel="noopener noreferrer"><div class="th o">${ic('external-link',20)}</div><div class="grow"><b>Search on ${esc(l.marketplace)}</b><small class="el">${esc(l.keywords)}</small></div><span class="e">${ic('chevron-right',18)}</span></a>`).join('')}</div>`;
V.results=()=>{if(S.err)return `<div class="fade"><div class="card note"><div class="th o">${ic('triangle-alert',22)}</div><div class="grow"><h3>${S.retry?'The search did not finish':'This search did not open'}</h3><p class="s">${esc(S.err)}</p></div><div class="r wrap">${S.retry?'<button class="btn o sm" data-act="retry">Try again</button>':''}<button class="btn sm" data-act="pick">Choose another photo</button></div></div></div>`;
 if(!S.res)return S.loading||S.busy?spin('Loading results'):empty('No results yet','bag_pe','home','Start a search');
 const r=S.res,q=r.search,a=q.attributes||{},n=r.results.length,close=r.compared&&r.results.some(shown)?r.counts.shown_suppliers:cards(r.results).length,cats=[...new Set(r.results.map(s=>s.category))],notes=sourceNotes(r);
 /* The gauge shows how close the best listing is. Only when nothing was compared does it show how sure the AI is of the product. */
 /* For a luxury brand the card counts the genuine channels on the Web tab, not the marketplace look-alikes. */
 const luxe=lux(r)&&!S.showLux&&r.web?.ok?r.web.companies.filter(c=>c.type!=='retailer'&&c.type!=='directory').length:0;
 const top=luxe?q.confidence:r.compared&&n?Math.max(...r.results.map(s=>s.match_score??0)):q.confidence,maker=r.compared&&r.results.some(s=>s.match==='similar'&&s.private_label);
 const ones=cards(listed(r)).filter(x=>x.s.moq===1).length,other=r.compared&&n&&!r.results.some(shown);
 const about=[a.material,a.colour,...(a.features||[])].filter(Boolean);
 return `<div class="res fade"><div class="pc">
  <div class="im ph ph0" style="${photo(q.image_url)}"><div class="r sp">${pill('Your photo','gd','image')}<div class="r" style="gap:6px">${q.image_url?`<button class="ib s gd" data-act="recrop" aria-label="Adjust crop" title="Adjust crop">${ic('crop',16)}</button>`:''}<button class="ib s gd" data-act="pick" aria-label="New photo" title="New photo">${ic('refresh-cw',16)}</button></div></div><div class="bar gd"><div><span style="font-size:12px;opacity:.75">Detected</span><h3>${esc(q.product_name)}</h3></div>${pill(esc(q.category),'o')}</div></div>
  <div class="card dk cf">${gauge(Math.round(top/10),10,104,`<span style="font-size:24px">${top}</span><span style="font-size:12px;color:#A39D94">%</span>`,10)}<div><div class="only-m pn">${esc(q.product_name)}</div>${luxe?`<div class="lbl">Genuine channels</div><div style="font-size:30px;font-weight:700;letter-spacing:-.03em;line-height:1.1">${luxe} <span style="font-size:14px;color:#A39D94;font-weight:600">${luxe===1?'company':'companies'}</span></div><div class="s">brand, stock houses, B2B platforms and personal shoppers</div><div class="s">marketplace look-alikes hidden</div>`:`<div class="lbl">${r.compared&&n?'Best match':'Product recognised'}</div><div style="font-size:30px;font-weight:700;letter-spacing:-.03em;line-height:1.1">${close} <span style="font-size:14px;color:#A39D94;font-weight:600">${close===1?'supplier':'suppliers'}</span></div>${other?'<div class="s">same type, other designs</div>':r.compared?`<div class="s">${r.counts.same_suppliers} with the same product</div>`:''}${ones?`<div class="s">${ones} with MOQ 1</div>`:''}${r.lowest_price!=null?`<div class="s">from ${money(r.lowest_price)}</div>`:''}`}</div></div>
  ${sourceCard(a.source)}
  ${about.length?`<div class="card at"><div class="lbl">Detected</div><div class="r wrap" style="gap:6px">${about.map(x=>`<span class="pill" style="background:var(--bg)">${esc(x)}</span>`).join('')}</div></div>`:''}
 </div><div style="display:flex;flex-direction:column;gap:14px;min-width:0">
  ${regionTabs(r,close)}
  ${S.region==='europe'?europeView(r):S.region==='web'?webView(r):lux(r)&&!S.showLux?luxNote(r):`
  ${genuineNote(r)}
  ${a.is_branded?`<div class="card pe note"><div class="th o">${ic('badge-check',22)}</div><p class="grow">${r.compared&&n&&!r.counts.same
   ?`<b>${a.brand?esc(a.brand):'This'} is a brand, and its exact design was not found.</b> Brands often have designs made only for them, which factories do not offer to others. The closest designs are below.${maker?' Suppliers with a private label option may make a similar one for you.':''}`
   :`<b>${a.brand?esc(a.brand)+' branding was seen in this photo.':'This looks like a branded product.'}</b> Results are wholesalers, resellers or compatible products. Verify the seller before you buy.`}</p>${!r.counts.same&&maker?`<button class="btn sm" data-flag="private_label">${ic('sparkles',16)}${S.flags.has('private_label')?'Show all':'Show private label'}</button>`:''}</div>`:''}
  ${r.notice?note('scan-search',`<b>${esc(r.notice.message)}</b>`,r.notice.code==='empty'||!q.image_url?'':again):!r.compared&&n?note('scan-search','<b>These results were not compared with your photo.</b> They come from an earlier version of the search. Search again to see who sells the same product.',q.image_url?again:''):''}
  ${!r.notice&&notes.length?note('triangle-alert',notes.map(esc).join(' '),q.image_url?again:''):''}
  ${r.compared&&n&&!r.counts.same?note('scan-search',r.counts.similar?'<b>No identical product found. These are the closest alternatives.</b> A tighter crop can help when the photo shows more than the product.':`<b>No identical product found.</b> Nothing very similar came back either.${r.results.some(s=>!shown(s))?' Below are the closest listings, mostly the same type of product in other designs: check each one before you contact the seller.':''} Try a tighter crop or a clearer photo.`,q.image_url?`<button class="btn sm" data-act="recrop">${ic('crop',16)}Adjust crop</button>`:''):''}
  ${leadCard(r)}
  ${n?bandNote(r)+moqLists(r):''}
  ${n?`<div class="filters">${['All',...PLATS.filter(p=>r.results.some(s=>s.marketplace===p))].map(x=>`<button class="pill ${S.plat===x?'sel':''}" data-plat="${x}" aria-pressed="${S.plat===x}">${x}</button>`).join('')}
   ${FLAGS.map(([f,t,i])=>`<button class="pill ${S.flags.has(f)?'sel':''}" data-flag="${f}" aria-pressed="${S.flags.has(f)}">${ic(i,14)}${t}</button>`).join('')}
   <button class="pill ${S.dropFirst?'o':'p'}" data-act="dropfirst" aria-pressed="${S.dropFirst}">${ic('arrow-up',14,2.4)}Dropshipping first</button>
   <select class="sel" id="sort" aria-label="Sort"><option value="first">Factories first</option><option value="price">Lowest price</option><option value="moq">Lowest MOQ</option><option value="match">Best match</option></select></div>
  ${cats.length>1?`<div class="filters" aria-label="Category">${['All',...cats].map(c=>`<button class="pill ${S.cat===c?'sel':''}" data-cat="${esc(c)}" aria-pressed="${S.cat===c}">${c==='All'?'All categories':esc(c)}</button>`).join('')}</div>`:''}
  ${groups(r)}
  <h3 style="padding:10px 4px 0">Keep looking on the marketplaces</h3>`:''}
  ${linkCards(r)}
  `}
  <div class="s" style="text-align:center;padding:6px">Results are the closest matches found. The exact original factory cannot be confirmed. Match scores compare the listing photo with yours and are estimates. USD prices use a fixed exchange rate.${r.unrelated?` ${r.unrelated} unrelated ${r.unrelated===1?'listing was':'listings were'} left out.`:''}</div>
 </div></div>`};
/* ---------------- compare ---------------- */
const MOST=6,yesNo=v=>v==null?NS:v?'Yes':'No';
/* Suppliers side by side, one column each. The lowest price and the lowest MOQ are marked. */
V.compare=()=>{const r=S.res;if(!r)return empty('Nothing to compare yet','bag_pe','home','Start a search');
 const choice=inOrder(cards(r.results.filter(shown))).sort((a,b)=>RANK[a.s.match]-RANK[b.s.match]).map(x=>x.s),l=[...S.cmp].map(k=>S.sup.get(k)).filter(Boolean);
 const least=f=>{const v=l.map(f).filter(n=>n!=null);return v.length>1?Math.min(...v):null},lp=least(realPrice),lm=least(s=>s.moq);
 const win=(on,h,t)=>on?`<span class="win">${h}</span><small>${t}</small>`:h;
 const rows=[['Match',s=>`${MATCH[s.match]}<small>${s.match_score}%${s.other_colour?', other colour':''}</small>`],['Price',s=>win(lp!=null&&realPrice(s)===lp,price(s),'Lowest price')+(s.price_check?'<small>Check price</small>':'')],['MOQ',s=>win(lm!=null&&s.moq===lm,moq(s)||(S.opening.has(s.key)?'<span class="ns">Loading</span>':NS),'Lowest MOQ')],
  ['Delivered to '+where(),s=>{const l=deliv(s);return l?money(l.total)+'<small>estimate</small>':NS}],['Supplier type',s=>roleText(s)||NS],['Dropshipping',s=>yesNo(s.dropshipping)],['Private label',s=>yesNo(s.private_label)],['Location',s=>placeOf(s)||NS],['Verified',s=>yesNo(s.verified)],['Marketplace',s=>esc(s.marketplace)],
  ['Listing',s=>link(s.listing_url)?`<a class="pill bgp" href="${link(s.listing_url)}" target="_blank" rel="noopener noreferrer">${ic('external-link',14)}Open</a>`:NS]];
 return `<div class="cmpv fade"><div class="card pick"><div class="r sp wrap"><h3>${esc(r.search.product_name)}</h3><span class="s">${l.length} of ${MOST} selected</span></div><div class="chips">${choice.map(s=>{const on=S.cmp.has(s.key);return `<button class="chip ${on?'on':''}" data-cmp="${esc(s.key)}" aria-pressed="${on}" aria-label="${nameOf(s)}, ${MATCH[s.match]}">${thumb(s)}<span><b class="el">${nameOf(s)}</b><small class="el">${usd(s)} · ${MATCH[s.match]}</small></span></button>`}).join('')}</div></div>
 ${l.length?`<div class="card cmpt"><div class="cmps" tabindex="0" role="region" aria-label="Comparison table"><table style="--n:${l.length}"><thead><tr><th><span class="vh">Detail</span></th>${l.map(s=>`<th scope="col"><div class="im ph0">${ic('image',28)}${img(s)}<button class="ib s gd" data-cmp="${esc(s.key)}" aria-label="Remove ${nameOf(s)}">${ic('x',15)}</button></div><button class="nmb" data-sup="${esc(s.key)}">${nameOf(s)}</button></th>`).join('')}</tr></thead><tbody>${rows.map(([t,f])=>`<tr><th scope="row">${t}</th>${l.map(s=>`<td>${f(s)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>
 <p class="s" style="text-align:center">Lowest price is per piece in USD, from the listed price. Ask each supplier to confirm price, MOQ and shipping.</p>`:`<div class="card" style="text-align:center;padding:50px 20px"><h3>Pick up to ${MOST} suppliers above</h3></div>`}</div>`};
function openCompare(){const l=pool(S.res);if(!S.cmp.size)inOrder(l.map(s=>({s}))).slice(0,MOST).forEach(x=>S.cmp.add(x.s.key));go('compare');
 loadDetails([...S.cmp])}
function toggleCmp(k){if(S.cmp.has(k))S.cmp.delete(k);else if(S.cmp.size>=MOST)return toast('You can compare up to '+MOST+' suppliers','columns-3');else S.cmp.add(k);
 if(S.view==='compare'){render(true);if(S.cmp.has(k))loadDetails([k]);return}
 $$('.cp').filter(b=>b.dataset.cmp===k).forEach(b=>{const on=S.cmp.has(k);b.classList.toggle('sel',on);b.setAttribute('aria-pressed',on);b.innerHTML=cmpText(k)});
 $$('.gh [data-act=compare]').forEach(b=>b.outerHTML=cmpBtn());cmpBar()}
/* The floating button that appears once suppliers are picked on the results page. */
function cmpBar(){const b=$('#cmpbar'),on=S.view==='results'&&S.cmp.size>0;b.classList.toggle('on',on);b.tabIndex=on?0:-1;if(on)b.innerHTML=ic('columns-3',18)+'Compare '+count(S.cmp.size)}
/* ---------------- 1688 details ---------------- */
/* Opens 1688 listings on the server for MOQ, price steps and more photos. Every listing is asked for once. */
async function loadDetails(keys){const r=[S.res,S.latest].find(x=>x?.results.some(s=>keys.includes(s.key))),mine=S;
 const l=r?r.results.filter(s=>keys.includes(s.key)&&unopened(s)&&!S.tried.has(s.key)).sort((a,b)=>keys.indexOf(a.key)-keys.indexOf(b.key)).slice(0,8).map(s=>s.key):[];if(!l.length)return;
 l.forEach(k=>{S.opening.add(k);S.tried.add(k)});refresh();let fail;
 try{const {suppliers,...marks}=await api.details(r.search.id,l),now=new Map(suppliers.map(s=>[s.key,s]));if(S!==mine)return;
  r.results=r.results.map(s=>now.get(s.key)||s);Object.assign(r,marks);keep(r)}catch(e){fail=e}
 if(S!==mine)return;l.forEach(k=>S.opening.delete(k));refresh(l);if(fail)oops(fail)}
/* Repaints what is open without moving the page or replaying animations. */
function refresh(){if(S.view==='results'||S.view==='compare')render(true);const k=$('#sheet.on')&&$('#sheet').dataset.key;if(S.sup.has(k)){const y=$('#sheet .sc2').scrollTop;openSup(k);$('#sheet .sc2').scrollTop=y}}
/* Saved suppliers, grouped by the product they were found for, so prices are compared like for like. */
V.saved=()=>{if(S.loading)return spin('Loading saved suppliers');const rows=[...S.saved.values()];if(!rows.length)return empty('No saved suppliers yet','bag_pe','home','Start a search');
 const groups=new Map();rows.forEach(x=>{const f=x.supplier.searched_for||{},k=JSON.stringify([f.name||'Other products',f.category||'']);groups.set(k,[...(groups.get(k)||[]),x])});
 return `<div class="groups fade">${[...groups].map(([k,g])=>{const [name,cat]=JSON.parse(k),many=g.length>1;g.sort((a,b)=>up(a.supplier.price_usd_min,b.supplier.price_usd_min));
  const val=(s,f)=>(f==='price_usd_min'&&s.price_check)||(f==='match_score'&&!s.match)?null:s[f],ends=(f,o)=>Math[o](...g.map(x=>val(x.supplier,f)).filter(n=>n!=null));
  const cell=(t,f,v,o)=>s=>`<td data-l="${t}"><span class="${many&&o&&val(s,f)!=null&&val(s,f)===ends(f,o)?'win':''}">${s[f]==null?NS:v(s)}</span></td>`;
  const cols=[cell('Match','match_score',s=>s.match?s.match_score+'%':NS,'max'),cell('From','price_usd_min',usd,'min'),cell('MOQ','moq',moq,'min'),cell('Lead time','lead_time_days',s=>s.lead_time_days+' days','min'),cell('Years','years_in_business',s=>s.years_in_business)];
  return `<section class="card grpc"><div class="r sp"><div class="r">${thumb(g[0].supplier)}<div><h3>${esc(name)}</h3><span class="s">${g.length} saved</span></div></div>${cat?`<span class="pill bgp">${esc(cat)}</span>`:''}</div>
  <table><thead><tr><th>Supplier</th><th>Match</th><th>From</th><th>MOQ</th><th>Lead time</th><th>Years</th><th><span class="vh">Actions</span></th></tr></thead><tbody>${g.map(x=>{const s=x.supplier,key=esc(s.key);return `<tr><td class="nm"><button data-sup="${key}"><b>${nameOf(s)}</b><small>${esc(s.marketplace)}${s.location?' · '+placeOf(s):''}</small></button><input class="note-in" data-note="${key}" value="${esc(x.note)}" maxlength="1000" placeholder="Add a note" aria-label="Note for ${nameOf(s)}"></td>${cols.map(c=>c(s)).join('')}<td class="ac"><button class="ib s on" data-save="${key}" aria-label="Remove ${nameOf(s)}">${ic('bookmark',16)}</button><button class="ib s k" data-msg="${key}" aria-label="Message ${nameOf(s)}">${ic('message-circle',16)}</button></td></tr>`}).join('')}</tbody></table></section>`}).join('')}
  <p class="s key"><span class="win">Highlighted</span> is the best value in each group. Prices in USD.</p></div>`};
V.history=()=>S.loading?spin('Loading your history'):!S.searches.length?empty('No searches yet','mug_pe','home','Start a search'):`<div class="hist fade">${S.searches.map(h=>`<article class="card hc"><button class="im ph0" data-hist="${h.id}" style="${photo(h.image_url)}" aria-label="Open results for ${esc(h.product_name)}"><div class="r sp">${pill(ago(h.created_at),'gd','history')}${pill(esc(h.category))}</div></button><div class="hb"><div class="r sp"><h3>${esc(h.product_name)}</h3>${h.lowest_price!=null?`<div class="price sm">from ${money(+h.lowest_price)}</div>`:''}</div>
 ${h.top.length?`<div>${h.top.map(s=>`<button class="hr" data-sup="${esc(s.key)}"><span class="el">${nameOf(s)}</span><b>${usd(s)}</b></button>`).join('')}</div>`:'<p class="s">Direct search links only.</p>'}<button class="btn sm" data-hist="${h.id}">${h.result_count?'Open '+count(h.result_count):'Open links'}</button></div></article>`).join('')}</div>`;
const empty=(t,i,goto,btn)=>`<div class="empty fade" style="${bg(i)}"><div class="bar gd" style="width:100%"><h3>${t}</h3><button class="btn o sm" data-go="${goto}">${btn}</button></div></div>`;
const STATUS={sent:'Emailed to',failed:'Not sent to',sending:'Not confirmed:'};
const when=d=>ago(d)+', '+new Date(d).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
/* Outreach log. Messages are prepared here and sent on the marketplace or by email. */
V.messages=()=>{if(S.loading)return spin('Loading messages');const l=threads();if(!l.length)return empty('No messages yet','headphones_dk','home','Find a supplier');
 if(!S.chat&&innerWidth>980)S.chat=l[0].key;const t=l.find(x=>x.key===S.chat),c=t?.supplier,off=S.busy?'disabled':'';
 return `<div class="chat ${c?'open':''}"><div class="ls">${l.map(x=>{const m=x.msgs.at(-1);
  return `<button class="li ${x.key===S.chat?'on':''}" data-chat="${esc(x.key)}">${thumb(x.supplier)}<div class="grow"><b class="el">${nameOf(x.supplier)}</b><small class="el">${m?esc(m.body):'New message'}</small></div></button>`}).join('')}</div>
 ${c?`<div class="thread"><div class="hd"><button class="ib s bk" data-act="chats" aria-label="All messages">${ic('arrow-left',18)}</button>${thumb(c)}<div class="grow"><b class="el">${nameOf(c)}</b><span class="s el">${esc(c.marketplace)}</span></div><button class="pill ${S.lang==='zh'?'sel':'bgp'}" data-act="lang" aria-label="Message language: ${S.lang==='zh'?'Chinese':'English'}">${ic('languages',14)}${S.lang==='zh'?'中文':'EN'}</button><button class="ib s bgp" data-sup="${esc(c.key)}" aria-label="Supplier details">${ic('factory',16)}</button></div>
  <div class="msgs" id="msgs"><p class="s hint">Replies arrive on ${esc(c.marketplace)} or in your email, not in this app.${c.contact?.email?` Emails go to ${esc(c.contact.email)}.`:''}</p>${t.msgs.map(m=>`<div class="bub me">${esc(m.body)}<small>${STATUS[m.status]?STATUS[m.status]+(m.sent_to?' '+esc(m.sent_to):'')+' · ':''}${when(m.sent_at||m.created_at)} · ${m.language==='zh'?'Chinese':'English'}</small></div>`).join('')||'<div class="s" style="margin:auto;text-align:center">Pick a template or write your message</div>'}</div>
  <div class="tpl">${[['price','Ask price'],['moq','Ask MOQ'],['sample','Request sample']].map(([k,n])=>`<button class="pill" data-tpl="${k}" ${off}>${n}</button>`).join('')}${S.lang==='zh'?`<button class="pill p" data-tpl="custom" ${off}>${ic('languages',14)}Translate my text</button>`:''}</div>
  <div class="inp area"><textarea id="msg" rows="3" maxlength="2000" placeholder="${S.busy?'Writing your message…':'Write a message…'}" aria-label="Message" ${off}>${esc(S.text)}</textarea></div>
  <div class="sends"><button class="btn sm" data-send="copy">${ic('copy',16)}Copy</button><button class="btn o sm grow" data-send="open">${ic('external-link',16)}Open listing to send</button>${c.contact?.email?`<button class="btn sm" data-send="mail" ${off} title="${esc(c.contact.email)}">${ic('mail',16)}${S.sending?'Sending…':'Send by email'}</button>`:''}</div></div>
 <aside class="info"><div class="im ph0">${ic('image',34)}${img(c)}<span></span><div class="bar gd"><h3 class="el">${esc(c.marketplace)}</h3>${scoreOf(c)!=null?pill(c.match_score+'%','o'):''}</div></div><dl>${[['From',usd(c)],['MOQ',moq(c)||NS],['Lead time',c.lead_time_days!=null?c.lead_time_days+' days':NS],['Type',roleText(c)||NS]].map(x=>`<div><dt>${x[0]}</dt><dd>${x[1]}</dd></div>`).join('')}</dl><button class="btn sm" data-sup="${esc(c.key)}">View supplier</button></aside>`:''}</div>`};
/* ---------------- supplier drawer ---------------- */
/* A page on 1688 in English. Google Translate opens the public listing page, nothing is signed in or bypassed. */
const UNIT={件:'pieces',个:'pieces',块:'pieces',只:'pieces',条:'pieces',顶:'pieces',台:'pieces',套:'sets',双:'pairs',对:'pairs',米:'metres',包:'packs',盒:'boxes'};
const translated=u=>'https://translate.google.com/translate?sl=zh-CN&tl=en&u='+encodeURIComponent(u);
function openSup(key){const s=S.sup.get(key);if(!s)return toast('These details are no longer available','triangle-alert');const c=s.contact||{},k=esc(s.key);
  const row=(i,v,l,href)=>v?`<div class="li"><div class="th o" style="width:46px;height:46px">${ic(i,18)}</div><div class="grow">${href?`<a class="el" href="${esc(href)}"><b>${esc(v)}</b></a>`:`<b class="el">${esc(v)}</b>`}<small>${l}</small></div><button class="ib s bgp" data-copy="${esc(v)}" aria-label="Copy ${l.toLowerCase()}">${ic('copy',15)}</button></div>`:'';
 const contacts=row('user',c.person,'Contact person')+row('phone',c.phone,'Phone',c.phone&&'tel:'+c.phone.replace(/[^+\d]/g,''))+row('mail',c.email,'Email',c.email&&'mailto:'+c.email)+row('message-circle',c.wechat,'WeChat');
 const out=(u,t)=>`<a class="li" href="${link(u)}" target="_blank" rel="noopener noreferrer"><div class="th o" style="width:46px;height:46px">${ic('external-link',18)}</div><b class="grow">${t}</b><span class="e">${ic('chevron-right',18)}</span></a>`;
 const says=[checkPill(s),dropPill(s),s.private_label?pill('Private label','','sparkles'):'',s.direct_shipping?pill('Direct shipping','','map-pin'):'',s.small_orders?pill('Small orders','','package'):''].join('');
 const unit=esc(UNIT[s.moq_unit]||(s.moq_unit||'pieces').toLowerCase()),is1688=s.marketplace==='1688',busy=S.opening.has(s.key);
 const pics=(s.images||[]).filter(link),others=S.res?.results.includes(s)?S.res.results.filter(x=>x!==s&&companyOf(x)===companyOf(s)&&shown(x)).sort((a,b)=>RANK[a.match]-RANK[b.match]||up(realPrice(a),realPrice(b))):[];
 const facts=[['Supplier type',roleText(s)],...(s.same_photo?[['Photos','The same photos as the shop']]:s.borrowed_photos?[['Photos','Uploaded by another seller']]:[]),...(s.own_design?[['Design','Says it is its own']]:[]),['Location',placeOf(s)],['Years in business',s.years_in_business],['Verified',yesNo(s.verified)],['Dropshipping',yesNo(s.dropshipping)],['Private label',yesNo(s.private_label)],['Direct shipping',yesNo(s.direct_shipping)],['Small orders',yesNo(s.small_orders)],['Lead time',s.lead_time_days!=null?s.lead_time_days+' days':null],...(s.stock!=null?[['Stock',s.stock.toLocaleString('en-US')]]:[]),...(s.response_rate?[['Replies',esc(s.response_rate)]]:[])];
 $('#sheet').innerHTML=`<div class="sc2">
 <div class="im ph0">${ic('image',40)}${img(s)}<div class="r sp"><button class="ib s gd" data-act="close" aria-label="Close">${ic('x',18)}</button><div class="r" style="gap:6px">${pill(esc(s.marketplace),'k')}${s.verified?pill('Verified','gd','badge-check'):''}</div></div><div class="bar gd"><div style="min-width:0"><h3>${nameOf(s)}</h3>${s.location?`<span style="font-size:13px;opacity:.8">${placeOf(s)}</span>`:''}</div></div></div>
 ${pics.length>1?`<div class="gal">${pics.map((u,i)=>`<button class="th ph0 ${i?'':'on'}" data-pic="${link(u)}" aria-label="Photo ${i+1}"><img class="pi" src="${link(u)}" alt="" loading="lazy" referrerpolicy="no-referrer"></button>`).join('')}</div>`:''}
 <p class="ttl2">${titleOf(s)}${s.title_en&&s.title_en!==s.product_title?`<small>${esc(s.product_title)}</small>`:''}</p>${says?`<div class="r wrap" style="gap:6px">${says}</div>`:''}
 <div class="g2">${scoreOf(s)!=null?`<div class="stat" style="align-items:center;padding:8px">${gauge(Math.round(s.match_score/10),10,84,`<span style="font-size:19px">${s.match_score}%</span>`,8,'#E6E0D6')}<span class="lbl" style="margin-top:-12px">${MATCH[s.match]}</span></div>`:''}
  <div class="stat" style="justify-content:center"><span class="lbl">MOQ</span><b>${moq(s)||(busy?'<span class="ns">Loading</span>':NS)}</b>${s.moq!=null?`<span class="s">${unit}</span>`:''}</div></div>
 ${s.match&&(s.difference||s.other_colour)?`<p class="s dif"><b>Compared with your photo:</b> ${s.difference?esc(s.difference):'the listing shows another colour'}</p>`:''}
 ${busy?'<div class="stp on ld"><i></i>Loading MOQ, price steps and photos from 1688</div>':''}
 <div class="card dk"><div class="r sp" style="margin-bottom:6px"><span class="lbl">Listed price</span>${roleText(s)?pill(roleText(s),'d2'):''}</div>
  <div class="price pb">${price(s)}</div>${s.price_eur_min!=null?`<div class="s">≈ ${range(s.price_eur_min,s.price_eur_max,'EUR')}</div>`:''}
  ${s.price_check?'<div class="s">Far below similar listings, so it may be a placeholder. Ask the supplier for the real price.</div>':s.price_low?`<div class="s">Far below what other sellers of this product on ${esc(s.marketplace)} ask. A price this low is often for the cheapest option or a very large quantity, so ask for a written quote before you count on it.</div>`:''}
  ${(s.price_tiers||[]).map(t=>`<div class="tier"><span>${t.min_quantity.toLocaleString('en-US')}+ ${unit}</span>${money(t.price,s.currency||'')}</div>`).join('')}
  ${s.price_min!=null?`<div class="s">${s.price_max>s.price_min?'The low end of a range is usually for the largest quantity or the cheapest size or colour. ':''}This is the price the seller publishes. It is final only in the seller's written quote: “Ask price” asks for it.</div>`:''}</div>
 ${delivCard(s,busy)}
 <dl class="card facts">${facts.map(([l,v])=>`<div><dt>${l}</dt><dd>${v==null||v===''?NS:v}</dd></div>`).join('')}</dl>
 ${others.length?`<div class="grp oth"><div class="lbl">More listings from this supplier</div>${others.slice(0,8).map(x=>`<button class="li" data-sup="${esc(x.key)}">${thumb(x)}<div class="grow"><b class="el">${titleOf(x)}</b><small class="el">${MATCH[x.match]} · ${moqText(x)}</small></div><div class="price sm">${usd(x)}</div></button>`).join('')}</div>`:''}
 <div class="grp">${contacts||`<div class="li"><div class="th o" style="width:46px;height:46px">${ic('user',18)}</div><div class="grow"><b>Not specified</b><small>No phone, email or WeChat in this listing</small></div></div>`}</div>
 ${c.email?`<button class="li" data-mail="${k}"><div class="th o" style="width:46px;height:46px">${ic('mail',18)}</div><b class="grow">Send by email</b><span class="e">${ic('chevron-right',18)}</span></button>`:''}
 ${out(s.listing_url,'Open listing')}${is1688?out(translated(s.listing_url),'Open translated')+'<p class="s nt">1688 may ask you to sign in with a free account. Everything the listing search gives us is shown here, so you can compare without opening it.</p>':''}${link(c.contact_url)?out(c.contact_url,'Contact on '+esc(s.marketplace)):''}
 </div><div class="ft"><button class="ib ${S.saved.has(s.key)?'on':''}" style="width:64px;height:64px" data-save="${k}" aria-label="Save">${ic('bookmark',22)}</button><button class="slide o" data-msg="${k}"><i>${ic('message-circle',22)}</i><span>Message supplier</span><em>${ic('chevrons-right',20)}</em></button></div>`;
 openSheet(key);if(is1688)loadDetails([key])}
/* The side panel holds one thing at a time: a supplier (its key is remembered), the account or a photo. */
function openSheet(key=''){$('#sheet').dataset.key=key;$('#sheet').classList.add('on');$('#veil').classList.add('on');document.documentElement.classList.add('lock')}
/* ---------------- account ---------------- */
function openAccount(){const u=S.usage,e=u?.emails,row=(i,t,v)=>`<div class="li"><div class="th o" style="width:46px;height:46px">${ic(i,18)}</div><div class="grow"><b class="el">${v}</b><small>${t}</small></div></div>`;
 $('#sheet').innerHTML=`<div class="sc2"><div class="r sp"><h2 style="padding-left:8px">Account</h2><button class="ib s" data-act="close" aria-label="Close">${ic('x',18)}</button></div>
 <div class="grp">${row('user','Logged in as',esc(S.email))}${row('scan-search','Searches today',u?u.used:NS)}${u?.data_credit?row(u.data_credit.out?'triangle-alert':'badge-dollar-sign','Marketplace data credit this month (Apify)',`${money(u.data_credit.used)} of ${money(u.data_credit.limit)} used${u.data_credit.out?': searches paused':''}`):''}${row('mail','Emails left today',!e?NS:!e.ready?'Email is not set up':e.limit?`${Math.max(0,e.limit-e.used)} of ${e.limit}`:'No limit')}</div>
 ${u?.costs?`<div class="g2">${[['today','Today'],['month','This month']].map(([k,l])=>{const c=u.costs[k];return `<div class="stat"><span class="lbl">${l}</span><b>${money(c.ai+c.data)}</b><span class="s">${c.searches} ${c.searches===1?'search':'searches'}<br>Marketplace data ${money(c.data)}<br>AI ${money(c.ai)}</span></div>`}).join('')}</div><p class="s" style="text-align:center">Estimated cost in USD, from the list prices of Apify and OpenAI. Days run on UTC time.</p>`:''}
 <button class="btn" data-act="testmail" ${!e?.ready||S.sending?'disabled':''}>${ic('mail',18)}${S.sending?'Sending…':'Send test email to myself'}</button>
 <p class="s" style="text-align:center" role="status">${S.test?`Last test: ${S.test.status==='sent'?'sent':'not sent'}, ${when(S.test.sent_at||S.test.created_at)}`:'Checks that inquiries can be emailed from this app.'}</p></div>
 <div class="ft"><button class="btn grow" style="height:60px" data-act="logout">${ic('log-out',18)}Log out</button></div>`;
 openSheet('account')}
async function testMail(){if(S.sending)return;const mine=S;S.sending=true;openAccount();
 try{S.test=await api.testEmail();if(S===mine)toast('Test email sent to '+S.test.sent_to,'mail')}catch(e){if(S===mine){S.test={status:'failed',created_at:new Date()};oops(e)}}
 if(S!==mine)return;S.usage=await api.usage().catch(()=>S.usage);S.sending=false;if($('#sheet.on')?.dataset.key==='account')openAccount()}
function closeSup(){$('#sheet').dataset.key='';document.documentElement.classList.remove('lock');$('#sheet').classList.remove('on');$('#veil').classList.remove('on');closePhoto()}
/* ---------------- search flow ---------------- */
/* Which listings are opened by themselves: the factory leads, then factories with the closest designs. One per company. */
const toOpen=r=>[...new Set([...(r.leads||[]).map(x=>x.key),...cards(r.results.filter(shown)).map(x=>x.s).sort((a,b)=>RANK[a.match]-RANK[b.match]||isMaker(b)-isMaker(a)||byOrder(a,b)).map(s=>s.key)])];
/* A brand typed for genuine stock opens on the Web tab; a brand only seen in the photo keeps the marketplaces first, with a note. */
function openResult(r){S.res=keep(r);S.err=null;S.plat='All';S.region=(r.search.attributes?.brand_given||lux(r))&&r.web?.ok&&r.web.companies.length?'web':'china';S.showLux=false;S.moqList=(r.compared?r.results.filter(shown):r.results).some(single)?'small':'all';S.cat='All';S.flags.clear();S.dropFirst=false;S.less=false;S.cmp.clear();S.sort='first';go('results')}
/* The four steps follow the server: each one completes when that stage has really finished. */
const STAGES=['read','detect','search','compare'],STEPS=['Reading the photo','Detecting the product','Searching marketplaces','Comparing with your photo'];
/* input is a photo (Blob) or { link } to a picture. cropped: the person already cut it down to the product. */
async function search(input,cropped=false){if(S.busy)return;const mine=S;S.busy=true;S.retry=[input,cropped];closeSup();
 const local=input.link?null:URL.createObjectURL(input);$('#scanimg').style.cssText=(local?`background-image:url('${local}')`:photo(input.link))+';background-position:center;background-size:cover';
 $('#scansteps').innerHTML=STEPS.map((t,i)=>input.link&&!i?'Opening the link':t).map(t=>`<div class="stp"><i>${ic('check',14,3)}</i><span class="el">${t}</span></div>`).join('');
 const el=$$('#scansteps .stp');$('#scan').classList.add('on');el[0].classList.add('on');
 try{const r=await api.search(input,cropped,S.brand,(stage,info)=>{const i=STAGES.indexOf(stage);el[i].classList.remove('on');el[i].classList.add('ok');el[i+1]?.classList.add('on');if(info.image)$('#scanimg').style.cssText+=';'+photo(info.image);if(info.product_name)el[i].lastChild.textContent='Detected: '+info.product_name});
  await new Promise(d=>setTimeout(d,350));if(S!==mine)return;S.busy=false;S.usage=r.usage;S.latest=r;openResult(r);if(r.cached)toast('Saved result, no new cost','history');else loadDetails(toOpen(r));
  api.searches().then(x=>{if(S!==mine)return;S.searches=x;learn();if(S.view==='home'||S.view==='history')render()}).catch(()=>{})}
 catch(e){if(S!==mine)return;S.busy=false;S.err=e.message;S.view='results';render();api.usage().then(u=>{S.usage=u;chrome()}).catch(()=>{})}
 finally{$('#scan').classList.remove('on');if(local)URL.revokeObjectURL(local)}}
/* Photos are redrawn at 1600px or less. That keeps uploads small and drops location data from phone photos. */
async function readFile(f){if(!f)return;if(!f.type.startsWith('image/'))return toast('Please choose an image','image');if(f.size>25*1024*1024)return toast('The photo is larger than 25 MB','image');
 const b=await redraw(f);b?openPhoto(b):toast('This photo could not be opened','image')}
/* The photo before the search. The product is found automatically, so cropping is optional. */
let photoBox=null;
function openPhoto(blob,crop=false){closePhoto();const url=URL.createObjectURL(blob);photoBox={blob,url,area:null};
 $('#sheet').innerHTML=`<div class="sc2"><div class="r sp"><h2 style="padding-left:8px">Your photo</h2><button class="ib s" data-act="close" aria-label="Close">${ic('x',18)}</button></div>
 <div class="cropw"><div class="crop" id="crop"><img src="${url}" alt="Your photo" draggable="false"></div></div><p class="s" id="cropnote" style="text-align:center"></p>
 ${brandField('brandsheet')}<button class="btn w" data-act="crop" id="cropbtn"></button></div><div class="ft"><button class="slide o" data-act="find"><i>${ic('scan-search',22)}</i><span>Find suppliers</span><em>${ic('chevrons-right',20)}</em></button></div>`;
 setCrop(crop);openSheet('photo')}
function setCrop(on){$('#crop .frame')?.remove();photoBox.area=on?cropFrame($('#crop')):null;$('#cropbtn').innerHTML=on?ic('image',18)+'Use the whole photo':ic('crop',18)+'Adjust crop';
 $('#cropnote').textContent=on?'Drag the frame or its corners around one product.':'The main product is found for you. Adjust the crop when the photo shows several products.'}
function closePhoto(){if(photoBox)URL.revokeObjectURL(photoBox.url);photoBox=null}
async function findPhoto(){const {blob,area}=photoBox;const b=area?await redraw(blob,area()):blob;closePhoto();if(!b)return toast('This photo could not be cropped','image');search(b,!!area)}
/* The stored photo of the open search, to crop it again or to repeat the search. */
async function storedPhoto(){const r=await fetch(S.res.search.image_url,{cache:'reload'}).catch(()=>null);if(r?.ok)return r.blob();toast('The photo could not be loaded. Please add it again','triangle-alert');return null}
function searchLink(v){const u=v.trim();if(!u)return toast('Paste a link first','link');if(!/^https?:\/\/\S+\.\S+/i.test(u))return toast('That is not a web link','link');search({link:u})}
async function runSample(id){const r=await fetch(`products/${id}_cr.webp`).catch(()=>null);if(!r?.ok)return toast('The sample photo could not be loaded','triangle-alert');search(await r.blob())}
async function openHistory(id){if(S.busy)return;if(S.res?.search.id===id)return openResult(S.res);const mine=S;S.res=null;S.err=null;S.busy=true;S.view='results';render();window.scrollTo({top:0});
 try{const r=await api.openSearch(id);if(S!==mine)return;S.busy=false;if(S.view==='results')openResult(r);else S.res=keep(r)}
 catch(e){if(S!==mine)return;S.busy=false;S.err=e.message;S.retry=null;if(S.view==='results')render()}}
/* ---------------- saved and messages ---------------- */
async function toggleSave(key){const s=S.sup.get(key),had=S.saved.get(key);if(!s)return;
 const paint=()=>{$$('[data-save]').filter(b=>b.dataset.save===key).forEach(b=>b.classList.toggle('on',S.saved.has(key)));chrome();if(S.view==='saved')render()};
 had?S.saved.delete(key):S.saved.set(key,{supplier:s,note:''});paint();
 try{if(had)await api.unsave(key);else{const row=await api.save(s);if(S.saved.has(key))S.saved.set(key,row)}toast(had?'Removed':'Supplier saved','bookmark')}
 catch(e){had?S.saved.set(key,had):S.saved.delete(key);paint();oops(e)}}
async function draft(type){const s=S.sup.get(S.chat),mine=S,chat=S.chat;if(!s||S.busy)return;if(type==='custom'&&!S.text.trim())return toast('Write your message first','message-circle');
 S.busy=true;render();
 try{const text=await api.draft({supplier:{product_title:s.product_title,moq:s.moq,listing_url:s.listing_url,price_min:s.price_min,price_max:s.price_max,currency:s.currency,moq_unit:s.moq_unit},type,language:S.lang,text:S.text,product:s.searched_for?.name});if(S.chat===chat)S.text=text}catch(e){oops(e)}
 if(S!==mine)return;S.busy=false;if(S.view==='messages'){render();$('#msg')?.focus()}}
const copy=t=>navigator.clipboard?navigator.clipboard.writeText(t).then(()=>true,()=>false):Promise.resolve(false);
async function sendVia(how){const chat=S.chat,s=S.sup.get(chat),body=S.text.trim();if(!body)return toast('Write your message first','message-circle');
 const lang=/[\u4e00-\u9fff]/.test(body)?'zh':'en';
 if(how==='mail')return mailOut(chat,s,lang,body);
 const copied=copy(body);
 if(how==='open')window.open(s.listing_url,'_blank','noopener,noreferrer');
 toast(await copied?(how==='open'?'Copied. Paste it on the listing':'Copied'):'Copying is blocked. Select the text instead','copy');
 const again=S.msgs.filter(m=>m.supplier_key===chat).at(-1)?.body===body;
 try{if(!again)S.msgs.push(await api.log(s,lang,body));if(S.chat===chat&&how!=='copy'&&S.text.trim()===body)S.text='';if(S.view==='messages')render();else chrome()}catch(e){oops(e)}}
/* Emails the text in the box. Only ever called by the Send by email button. */
async function mailOut(chat,s,lang,body){if(S.busy)return;const mine=S;S.busy=S.sending=true;render();let done=false;
 try{S.msgs.push(await api.send(chat,lang,body,s.searched_for?.name));done=true}catch(e){if(S===mine)oops(e);const x=await api.messages().catch(()=>null);if(x&&S===mine)S.msgs=x.messages}
 if(S!==mine)return;S.busy=S.sending=false;if(done){toast('Email sent to '+s.contact.email,'mail');if(S.chat===chat&&S.text.trim()===body)S.text=''}
 api.usage().then(u=>{if(S===mine){S.usage=u;chrome()}}).catch(()=>{});if(S.view==='messages')render();else chrome()}
/* ---------------- rendering and events ---------------- */
function render(still=false){const rows='.filters,.chips,.cmps',pos=$$(rows).map(f=>f.scrollLeft);chrome();$('#view').classList.toggle('still',still===true);document.body.dataset.view=S.view;$('#view').innerHTML=V[S.view]();document.body.classList.toggle('in-thread',!!$('.chat.open'));$$(rows).forEach((f,i)=>f.scrollLeft=pos[i]||0);cmpBar();
 const so=$('#sort');if(so){so.value=S.sort;so.onchange=e=>{S.sort=e.target.value;render()}}
 const m=$('#msgs');if(m)m.scrollTop=m.scrollHeight;const t=$('#msg');if(t)t.oninput=()=>S.text=t.value;
 const lf=$('#linkform');if(lf)lf.onsubmit=e=>{e.preventDefault();searchLink($('#imglink').value)};
 const d=$('#drop');if(d){d.ondragover=e=>{e.preventDefault();d.classList.add('ov')};d.ondragleave=()=>d.classList.remove('ov');d.ondrop=e=>{e.preventDefault();d.classList.remove('ov');readFile(e.dataTransfer.files[0])}}}
$('#file').onchange=e=>{readFile(e.target.files[0]);e.target.value=''};
/* A listing photo that fails to load is removed, which leaves the neutral placeholder behind it. */
/* The brand typed on the home screen or in the photo sheet is used by the next searches until it is cleared. */
document.addEventListener('input',e=>{if(e.target.dataset?.brand!==undefined)S.brand=e.target.value.trim()});
document.addEventListener('error',e=>{if(e.target.classList?.contains('pi'))e.target.remove()},true);
document.addEventListener('change',async e=>{const row=S.saved.get(e.target.dataset?.note);if(!row?.id)return;
 try{row.note=(await api.note(row.id,e.target.value)).note;toast('Note saved')}catch(x){oops(x)}});
document.addEventListener('click',e=>{const t=e.target.closest('[data-go],[data-act],[data-sample],[data-save],[data-msg],[data-sup],[data-plat],[data-flag],[data-cat],[data-hist],[data-chat],[data-tpl],[data-send],[data-mail],[data-copy],[data-cmp],[data-pic],[data-region],[data-moqlist],#back,#bell,#veil');if(!t)return;const d=t.dataset;
 if(t.id==='veil')return closeSup();if(t.id==='bell')return go('messages');
 if(t.id==='back'){if(S.view==='messages'&&S.chat&&innerWidth<=980){S.chat=null;return render()}return go(S.view==='compare'?'results':'home')}
 if(d.save)return toggleSave(d.save);if(d.cmp)return toggleCmp(d.cmp);
 if(d.pic){const i=$('#sheet .sc2>.im>.pi');if(i)i.src=d.pic;else $('#sheet .sc2>.im').insertAdjacentHTML('afterbegin',`<img class="pi" src="${esc(d.pic)}" alt="" referrerpolicy="no-referrer">`);return $$('#sheet .gal .th').forEach(b=>b.classList.toggle('on',b===t))}
 if(d.mail){closeSup();if(S.chat!==d.mail)S.text='';S.chat=d.mail;S.fromMsg=true;go('messages');if(!S.text)draft('price');return}
 if(d.msg){closeSup();if(S.chat!==d.msg)S.text='';S.chat=d.msg;S.fromMsg=true;return go('messages')}
 if(d.copy)return copy(d.copy).then(ok=>toast(ok?'Copied':'Copying is blocked here','copy'));
 if(d.act==='close')return closeSup();if(d.act==='chats'){S.chat=null;return render()}if(d.act==='logout')return logout();if(d.act==='account')return openAccount();if(d.act==='testmail')return testMail();
 if(d.act==='pick')return $('#file').click();if(d.act==='retry')return search(...S.retry);
 if(d.act==='crop')return setCrop(!photoBox.area);if(d.act==='find')return findPhoto();if(d.act==='recrop')return storedPhoto().then(b=>b&&openPhoto(b,true));if(d.act==='again')return storedPhoto().then(b=>b&&search(b));
 if(d.act==='compare')return openCompare();if(d.act==='less'){S.less=!S.less;return render(true)}if(d.act==='showlux'){S.showLux=true;return render(true)}
 if(d.act==='moq')return loadDetails(inOrder(cards(filtered().filter(shown))).sort((a,b)=>RANK[a.s.match]-RANK[b.s.match]).flatMap(x=>unopened(x.s)&&!S.tried.has(x.s.key)?[x.s.key]:[]).slice(0,8));
if(d.act==='dropfirst'){S.dropFirst=!S.dropFirst;return render()}
 if(d.act==='clear'){S.flags.clear();S.plat='All';S.cat='All';S.moqList='all';return render()}if(d.act==='lang'){S.lang=S.lang==='en'?'zh':'en';return render()}
 if(d.sample)return runSample(d.sample);if(d.hist)return openHistory(d.hist);
 if(d.region){S.region=d.region;return render(true)}
 if(d.moqlist){S.moqList=d.moqlist;return render(true)}
 if(d.plat){S.plat=d.plat;return render()}if(d.cat){S.cat=d.cat;return render()}if(d.flag){S.flags.has(d.flag)?S.flags.delete(d.flag):S.flags.add(d.flag);return render()}
 if(d.chat){if(S.chat!==d.chat)S.text='';S.chat=d.chat;if(S.view!=='messages'){S.fromMsg=true;return go('messages')}return render()}
 if(d.tpl)return draft(d.tpl);if(d.send)return sendVia(d.send);
 if(d.sup)return openSup(d.sup);if(d.go)return go(d.go)});
document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.id==='drop'){e.preventDefault();$('#file').click()}if(e.key==='Escape')closeSup()});
/* ---------------- login and start ---------------- */
function showLogin(message=''){S=fresh();closeSup();$('#view').innerHTML='';$('#scan').classList.remove('on');document.body.className='locked';$('#loginerr').textContent=message;$('#password').value=''}
async function enter(user){const mine=S=fresh(),fail=[];document.body.className='';S.email=user.email||'';$('#av').textContent=(S.email||'?')[0].toUpperCase();render();arrive();
 const get=(p,f)=>p.then(x=>{if(S===mine)f(x)},e=>fail.push(e));
 await Promise.all([get(api.usage(),u=>S.usage??=u),get(api.searches(),x=>S.searches=S.searches.length?S.searches:x),get(api.saved(),x=>x.forEach(r=>S.saved.set(r.supplier_key,r))),get(api.messages(),x=>{S.msgs=x.messages;S.test=x.last_test})]);
 if(S!==mine)return;learn();if(S.searches[0]&&!S.latest)await get(api.openSearch(S.searches[0].id),r=>S.latest??=keep(r));
 if(S!==mine)return;S.loading=false;if(S.view==='results'&&S.res)chrome();else render();if(fail[0])oops(fail[0])}
$('#loginform').onsubmit=async e=>{e.preventDefault();const b=$('#enter');if(b.disabled)return;b.disabled=true;$('#loginerr').textContent='';
 try{enter(await login($('#email').value.trim(),$('#password').value));$('#password').value=''}catch(x){$('#loginerr').textContent=x.message}finally{b.disabled=false}};
/* Photos and samples chosen on the landing page wait here until the owner is logged in. */
function arrive(){if(!location.search)return;const q=new URLSearchParams(location.search),sample=q.get('sample');history.replaceState(null,'',location.pathname);
 if(q.has('photo')){const p=sessionStorage.getItem('sl-photo');sessionStorage.removeItem('sl-photo');if(p?.startsWith('data:image/'))return fetch(p).then(r=>r.blob()).then(readFile)}
 if(PRODUCTS.some(p=>p.id===sample))runSample(sample)}
$('#promo').style.cssText+=';'+bg('hero');
start(showLogin).then(user=>{if(user==='setup'){showLogin('The backend is not set up yet. Add the environment variables listed in the README.');$('#enter').disabled=true}else user==='out'?showLogin():enter(user)},e=>showLogin(e.message));
