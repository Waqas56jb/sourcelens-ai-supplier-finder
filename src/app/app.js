import '@fontsource-variable/urbanist'
import './app.css'
import './dashboard.css'
import {PRODUCTS,ALL,byId,money,gauge,ic,bg} from '../shared/data.js'

const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
document.querySelectorAll('[data-ic]').forEach(e=>e.innerHTML=ic(e.dataset.ic,+e.dataset.s||20));
/* ---------------- mock data (everything below is demo data) ---------------- */
const S={view:'home',pid:null,photo:null,plat:'All',verified:false,sort:'match',saved:new Set([ALL.mug[0].id,ALL.mug[1].id,ALL.mug[4].id,ALL.bag[0].id,ALL.bag[1].id]),chat:null,
 history:[{pid:'mug',short:'Mug',when:'Yesterday'},{pid:'headphones',short:'Headphones',when:'2 days ago'},{pid:'lamp',short:'Lamp',when:'Last week'}],
 chats:{[ALL.mug[0].id]:[{me:1,t:'Hello, I am interested in this mug. What is your price for 500 pcs?',h:'Yesterday'},{me:0,t:'Hello! For 500 pcs the price is $0.99 per piece. Sample is available.',h:'Yesterday'}],
  [ALL.headphones[1].id]:[{me:1,t:'Hello, what is your minimum order quantity and lead time?',h:'2 days ago'},{me:0,t:'Hello! MOQ is 50 pcs, and lead time is 15 days.',h:'2 days ago'}],
  [ALL.lamp[4].id]:[{me:1,t:'Hello, can you send a sample?',h:'Last week'},{me:0,t:'Hello! Yes, I can send one. Which shade colour do you need?',h:'Last week'}]}};
/* ---------------- helpers ---------------- */
const pill=(t,c='',i)=>`<span class="pill ${c}">${i?ic(i,14,2.4):''}${t}</span>`;
let tt;function toast(t,i='check'){const e=$('#toast');e.innerHTML=ic(i,16,2.6)+t;e.classList.add('on');clearTimeout(tt);tt=setTimeout(()=>e.classList.remove('on'),2200)}
const NAV=[['home','Home','scan-search'],['results','Results','layout-grid'],['saved','Saved','bookmark'],['messages','Messages','message-circle'],['history','History','history']];
function chrome(){const unread=Object.keys(S.chats).length;
 $('#nav').innerHTML=NAV.map(([v,t,i])=>`<button class="nv ${S.view===v?'on':''}" data-go="${v}">${ic(i,20)}${t}${v==='messages'&&unread?`<b>${unread}</b>`:v==='saved'&&S.saved.size?`<b style="background:var(--d2)">${S.saved.size}</b>`:''}</button>`).join('');
 $('#tab').innerHTML=[NAV[0],NAV[2],null,NAV[3],NAV[4]].map(n=>n?`<button class="${S.view===n[0]||(n[0]==='home'&&S.view==='results')?'on':''}" data-go="${n[0]}" aria-label="${n[1]}">${ic(n[2],22)}</button>`:`<button class="fab" data-act="pick" aria-label="Upload photo">${ic('camera',26)}</button>`).join('');
 $('#ttl').textContent={home:'Home',results:'Results',saved:'Saved factories',messages:'Messages',history:'History'}[S.view];
 const b=$('#back');b.style.display=S.view==='home'?'none':'grid';b.innerHTML=ic('arrow-left',20);$('#bell').innerHTML=ic('message-circle',20)}
function go(v){if(v==='messages'&&innerWidth<=980&&S.view!=='messages'&&!S.fromMsg)S.chat=null;S.fromMsg=false;if(v==='results'&&!S.pid)S.pid='bag';S.view=v;render();window.scrollTo({top:0,behavior:'smooth'})}
/* ---------------- views ---------------- */
const V={};
const prod=id=>PRODUCTS.find(x=>x.id===id);
const thumb=(s,c='')=>`<div class="th ${c}" style="${bg(s.img)}"></div>`;
/* Wholesale price per factory: one measure, so one hue; the lowest price carries the accent. */
function priceChart(pid){const l=ALL[pid].slice().sort((a,b)=>a.lo-b.lo),max=Math.max(...l.map(s=>s.lo));
 return `<div class="bars">${l.map((s,i)=>`<button class="brow ${i?'':'low'}" data-sup="${s.id}" aria-label="${s.name}, ${money(s.lo)} per piece"><span class="bn">${s.city.split(',')[0]}</span><span class="bt"><i style="--w:${(s.lo/max*100).toFixed(1)}%;--d:${i*.04}s"></i></span><span class="bv">${money(s.lo)}</span><span class="tip" aria-hidden="true"><b>${s.name}</b>${s.plat} · MOQ ${s.moq} · ${s.lead} days</span></button>`).join('')}</div>`}
V.home=()=>{const last=S.history[0],p=prod(last.pid),top=ALL[p.id][0],short=[...S.saved].slice(0,4).map(byId),cid=Object.keys(S.chats)[0],c=byId(cid),m=S.chats[cid].slice(-1)[0];
return `<div class="dash fade">
 <div class="up"><h1>Find the <em>factory</em> behind any product</h1>
  <div class="drop" data-act="pick" id="drop" role="button" tabindex="0"><div class="th">${ic('image-up',30)}</div><div class="grow"><h3>Add a product photo</h3><div class="s">Drop it here or tap to browse</div></div><div class="ib o">${ic('arrow-up',20,2.4)}</div></div>
  <div class="r wrap mk"><span class="s">Searches</span>${['1688','Alibaba','Made-in-China','Global Sources'].map(x=>pill(x)).join('')}</div></div>
 <div class="im scene" style="${bg('hero')}"><span></span><div class="bar gd"><div><h3>Try it with a sample</h3><span style="font-size:13px;opacity:.8">No upload needed</span></div><button class="ib o" data-sample="bag" aria-label="Run a sample search">${ic('play',18)}</button></div></div>
 <button class="im last" data-hist="${p.id}" style="${bg(p.id+'_cr')}"><div class="r sp">${pill('Last search','gd','history')}${pill(last.when)}</div><div class="bar gd"><div><h3>${p.name}</h3><span style="font-size:13px;opacity:.8">Best match ${top.match}%</span></div><span class="ib o">${ic('chevron-right',20)}</span></div></button>
 <div class="card chart"><div class="r sp wrap"><h3>${p.name}: price by factory</h3><span class="s">USD per piece, at volume</span></div>${priceChart(p.id)}</div>
 <div class="card list"><div class="r sp"><h3>Saved factories</h3><button class="pill bgp" data-go="saved">Compare</button></div>${short.length?`<div>${short.map(s=>`<button class="li" data-sup="${s.id}">${thumb(s)}<div class="grow"><b class="el">${s.name}</b><small>${s.plat} · MOQ ${s.moq}</small></div><div class="price sm">${money(s.lo)}</div></button>`).join('')}</div>`:'<p class="s">Tap the bookmark on any factory to keep it here.</p>'}</div>
 <button class="card dk msgc" data-chat="${cid}"><div class="r">${thumb(c)}<div class="grow"><h3 class="el">${c.person}</h3><span class="s el">${c.name}</span></div></div><div class="bub it">${m.t}</div><span class="r sp"><span class="s">${m.h}</span><span class="pill o">${m.me?'Open':'Reply'}</span></span></button>
 <div class="sm-sec"><div class="r sp"><h2>Try a <em>sample</em></h2>${pill('Demo data','p')}</div>
 <div class="samples">${PRODUCTS.map(p=>`<button class="im smp" data-sample="${p.id}" style="${bg(p.id+'_cr')}"><span></span><span class="pill">${p.short}</span></button>`).join('')}</div></div>
</div>`};
const card=(s,i,best)=>`<div class="sc" data-sup="${s.id}" style="animation-delay:${i*.05}s">
 <div class="im ${best?'best':''}" style="${bg(s.img)}"><div class="r sp tp">${pill(s.match+'% match',best?'o':'gd')}<button class="ib s ${S.saved.has(s.id)?'on':''}" data-save="${s.id}" aria-label="Save">${ic('bookmark',16)}</button></div><div class="r sp bt2">${pill(s.plat,'k')}${s.verified?pill('Verified','gd','badge-check'):''}</div></div>
 <div class="bd"><h3>${s.name}</h3><div class="s r loc">${ic('map-pin',14)}<span class="el">${s.city}</span></div><div class="s only-m">${s.plat}${s.verified?' · Verified':''}</div>
 <div class="r sp" style="margin-top:auto;padding-top:4px"><div class="price">${money(s.lo)}<small> – ${money(s.hi)}</small></div><span class="pill g" style="height:28px;padding:0 10px;font-size:11.5px">MOQ ${s.moq}</span></div>
 <div class="r acts"><button class="btn sm grow" data-sup="${s.id}">View factory</button><button class="ib o" style="width:46px;height:46px" data-msg="${s.id}" aria-label="Message">${ic('message-circle',18)}</button></div></div></div>`;
function list(){let l=ALL[S.pid].slice();if(S.plat!=='All')l=l.filter(s=>s.plat===S.plat);if(S.verified)l=l.filter(s=>s.verified);
 l.sort(S.sort==='price'?(a,b)=>a.lo-b.lo:S.sort==='moq'?(a,b)=>a.moq-b.moq:(a,b)=>b.match-a.match);return l}
V.results=()=>{const p=PRODUCTS.find(x=>x.id===S.pid),l=list(),top=ALL[S.pid][0];
 return `<div class="res fade"><div class="pc">
  <div class="im ph" style="${bg(S.photo||p.id+'_cr')}"><div class="r sp">${pill('Your photo','gd','image')}<button class="ib s gd" data-act="pick" aria-label="New photo">${ic('refresh-cw',16)}</button></div><div class="bar gd"><div><span style="font-size:12px;opacity:.75">Detected</span><h3>${p.name}</h3></div>${pill(p.cat,'o')}</div></div>
  <div class="card dk cf">${gauge(Math.round(p.conf/10),10,104,`<span style="font-size:24px">${p.conf}</span><span style="font-size:12px;color:#A39D94">%</span>`,10)}<div><div class="only-m pn">${p.name}</div><div class="lbl">Confidence</div><div style="font-size:30px;font-weight:700;letter-spacing:-.03em;line-height:1.1">${ALL[S.pid].length} <span style="font-size:14px;color:#A39D94;font-weight:600">factories</span></div><div class="s">from ${money(top.lo)}</div></div></div>
  <div class="card at"><div class="lbl">Detected</div><div class="r wrap" style="gap:6px">${p.attrs.map(a=>`<span class="pill" style="background:var(--bg)">${a}</span>`).join('')}</div></div>
 </div><div style="display:flex;flex-direction:column;gap:14px;min-width:0">
  <div class="filters">${['All','1688','Alibaba','Made-in-China','Global Sources'].map(x=>`<button class="pill ${S.plat===x?'sel':''}" data-plat="${x}">${x}</button>`).join('')}
   <button class="pill ${S.verified?'sel':''}" data-act="ver">${ic('badge-check',14)}Verified</button>
   <select class="sel" id="sort" aria-label="Sort"><option value="match">Best match</option><option value="price">Lowest price</option><option value="moq">Lowest MOQ</option></select></div>
  <div class="grid">${l.length?l.map((s,i)=>card(s,i,s.id===top.id)).join(''):`<div class="card" style="grid-column:1/-1;text-align:center;padding:50px 20px"><h3>No factories with these filters</h3></div>`}</div>
  <div class="s" style="text-align:center;padding:6px">Demo data · matches are the closest found, the exact original factory cannot always be confirmed</div>
 </div></div>`};
/* Saved factories, grouped by product so prices are only ever compared like for like. */
V.saved=()=>{const l=[...S.saved].map(byId);if(!l.length)return empty('No saved factories yet','bag_pe','home','Start a search');
 return `<div class="groups fade">${PRODUCTS.filter(p=>l.some(s=>s.pid===p.id)).map(p=>{const g=l.filter(s=>s.pid===p.id).sort((a,b)=>b.match-a.match),many=g.length>1,min=k=>Math.min(...g.map(s=>s[k])),max=Math.max(...g.map(s=>s.match));
  const cell=(t,v,best)=>`<td data-l="${t}"><span class="${many&&best?'win':''}">${v}</span></td>`;
  return `<section class="card grpc"><div class="r sp"><div class="r"><div class="th" style="${bg(p.id+'_pe')}"></div><div><h3>${p.name}</h3><span class="s">${g.length} saved</span></div></div><button class="pill bgp" data-hist="${p.id}">All factories</button></div>
  <table><thead><tr><th>Factory</th><th>Match</th><th>From</th><th>MOQ</th><th>Lead time</th><th>Years</th><th><span class="vh">Actions</span></th></tr></thead><tbody>${g.map(s=>`<tr><td class="nm"><button data-sup="${s.id}"><b>${s.name}</b><small>${s.plat} · ${s.city}</small></button></td>${cell('Match',s.match+'%',s.match===max)}${cell('From',money(s.lo),s.lo===min('lo'))}${cell('MOQ',s.moq,s.moq===min('moq'))}${cell('Lead time',s.lead+' days',s.lead===min('lead'))}${cell('Years',s.years,false)}<td class="ac"><button class="ib s on" data-save="${s.id}" aria-label="Remove ${s.name}">${ic('bookmark',16)}</button><button class="ib s k" data-msg="${s.id}" aria-label="Message ${s.name}">${ic('message-circle',16)}</button></td></tr>`).join('')}</tbody></table></section>`}).join('')}
  <p class="s key"><span class="win">Highlighted</span> is the best value in each group. Demo data.</p></div>`};
V.history=()=>`<div class="hist fade">${S.history.map(h=>{const p=prod(h.pid),l=ALL[p.id];
 return `<article class="card hc"><button class="im" data-hist="${p.id}" style="${bg(p.id+'_cr')}" aria-label="Open results for ${p.name}"><div class="r sp">${pill(h.when,'gd','history')}${pill(p.cat)}</div></button><div class="hb"><div class="r sp"><h3>${p.name}</h3><div class="price sm">from ${money(l[0].lo)}</div></div>
 <div>${l.slice(0,3).map(s=>`<button class="hr" data-sup="${s.id}"><span class="el">${s.name}</span><b>${s.match}%</b></button>`).join('')}</div><button class="btn sm" data-hist="${p.id}">Open ${l.length} factories</button></div></article>`}).join('')}</div>`;
const empty=(t,img,goto,btn)=>`<div class="empty fade" style="${bg(img)}"><div class="bar gd" style="width:100%"><h3>${t}</h3><button class="btn o sm" data-go="${goto}">${btn}</button></div></div>`;
const TPL={en:{Price:'Hello, I am interested in this product. What is your best price for {q} pcs?',MOQ:'Hello, what is your minimum order quantity and lead time?',Sample:'Hello, can you send a sample? What is the sample cost and shipping time?'},
 zh:{Price:'您好，我对这款产品感兴趣。请问 {q} 件的最优价格是多少？',MOQ:'您好，请问最小起订量和交货期是多少？',Sample:'您好，可以寄样品吗？样品费用和运输时间是多少？'}};
let lang='en';
V.messages=()=>{const ids=Object.keys(S.chats);if(!ids.length)return empty('No conversations yet','headphones_dk','home','Find a factory');
 if(!S.chat&&innerWidth>980)S.chat=ids[0];const c=S.chat&&byId(S.chat);
 return `<div class="chat ${c?'open':''}"><div class="ls">${ids.map(id=>{const s=byId(id),m=S.chats[id].slice(-1)[0];
  return `<button class="li ${id===S.chat?'on':''}" data-chat="${id}"><div class="th" style="${bg(s.img)}"></div><div class="grow" style="min-width:0"><b style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${s.name}</b><small style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${m?m.t:'New conversation'}</small></div></button>`}).join('')}</div>
 ${c?`<div class="thread"><div class="hd"><button class="ib s bk" data-act="chats" aria-label="All messages">${ic('arrow-left',18)}</button><div class="th" style="${bg(c.img)}"></div><div class="grow" style="min-width:0"><b style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${c.name}</b><span class="s">${c.person} · replies ${c.reply}</span></div><button class="pill ${lang==='zh'?'sel':''}" style="background:var(--bg)" data-act="lang">${ic('languages',14)}${lang==='zh'?'中文':'EN'}</button><button class="ib s" style="background:var(--bg)" data-sup="${c.id}" aria-label="Factory">${ic('factory',16)}</button></div>
  <div class="msgs" id="msgs">${S.chats[c.id].length?S.chats[c.id].map(m=>`<div class="bub ${m.me?'me':'it'}">${m.t}<small>${m.h}</small></div>`).join(''):`<div class="s" style="margin:auto;text-align:center">Pick a template or write your message</div>`}</div>
  <div class="tpl">${Object.keys(TPL.en).map(k=>`<button class="pill" data-tpl="${k}">${k==='Price'?'Ask price':k==='MOQ'?'Ask MOQ':'Request sample'}</button>`).join('')}</div>
  <form class="inp" id="send"><input id="msg" placeholder="Write a message…" autocomplete="off" enterkeyhint="send" aria-label="Message"><button class="ib o" aria-label="Send">${ic('arrow-up',20,2.4)}</button></form></div>
 <aside class="info"><div class="im" style="${bg(c.img)}"><span></span><div class="bar gd"><div><h3>${c.city.split(',')[0]}</h3><span style="font-size:13px;opacity:.8">${c.plat}</span></div>${pill(c.match+'%','o')}</div></div><dl>${[['From',money(c.lo)],['MOQ',c.moq+' pcs'],['Lead time',c.lead+' days'],['Type',c.type]].map(x=>`<div><dt>${x[0]}</dt><dd>${x[1]}</dd></div>`).join('')}</dl><button class="btn sm" data-sup="${c.id}">View factory</button></aside>`:''}</div>`};
/* ---------------- supplier drawer ---------------- */
function openSup(id){const s=byId(id);$('#sheet').innerHTML=`<div class="sc2">
 <div class="im" style="${bg(s.img)}"><div class="r sp"><button class="ib s gd" data-act="close" aria-label="Close">${ic('x',18)}</button><div class="r" style="gap:6px">${pill(s.plat,'k')}${s.verified?pill('Verified','gd','badge-check'):''}</div></div><div class="bar gd"><div><h3>${s.name}</h3><span style="font-size:13px;opacity:.8">${s.city}</span></div></div></div>
 <div class="g3"><div class="stat" style="align-items:center;padding:8px">${gauge(Math.round(s.match/10),10,84,`<span style="font-size:19px">${s.match}%</span>`,8,'#E6E0D6')}<span class="lbl" style="margin-top:-12px">Match</span></div>
  <div class="stat"><span class="lbl">MOQ</span><b>${s.moq}</b><span class="s">pieces</span></div><div class="stat"><span class="lbl">Lead time</span><b>${s.lead}</b><span class="s">days</span></div></div>
 <div class="card dk"><div class="r sp" style="margin-bottom:6px"><span class="lbl">Wholesale price</span>${pill(s.type,'d2','factory')}</div>
  ${[[s.moq,s.hi],[s.moq*5,(s.lo+s.hi)/2],[s.moq*20,s.lo]].map(t=>`<div class="tier"><span>${t[0].toLocaleString()}+ pcs</span>${money(t[1])}</div>`).join('')}</div>
 <div class="g3"><div class="stat"><span class="lbl">Years</span><b>${s.years}</b></div><div class="stat"><span class="lbl">Staff</span><b>${s.staff}</b></div><div class="stat"><span class="lbl">Replies</span><b>${s.reply}</b></div></div>
 <div class="grp">${[['user',s.person,'Sales contact'],['phone',s.phone,'Phone'],['mail',s.email,'Email'],['message-circle',s.wechat,'WeChat']].map(c=>`<div class="li"><div class="th o" style="width:46px;height:46px">${ic(c[0],18)}</div><div class="grow" style="min-width:0"><b style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${c[1]}</b><small>${c[2]}</small></div><button class="ib s" style="background:var(--bg)" data-copy="${c[1]}" aria-label="Copy">${ic('copy',15)}</button></div>`).join('')}</div>
 <button class="li" data-act="listing"><div class="th o" style="width:46px;height:46px">${ic('external-link',18)}</button>
 </div><div class="ft"><button class="ib ${S.saved.has(s.id)?'on':''}" style="width:64px;height:64px" data-save="${s.id}" aria-label="Save">${ic('bookmark',22)}</button><button class="slide o" data-msg="${s.id}"><i>${ic('message-circle',22)}</i><span>Message factory</span><em>${ic('chevrons-right',20)}</em></button></div>`;
 const b=$('#sheet [data-act=listing]');b.innerHTML=`<div class="th o" style="width:46px;height:46px">${ic('external-link',18)}</div><div><b>Open listing on ${s.plat}</b></div><div class="e">${ic('chevron-right',18)}</div>`;
 $('#sheet').classList.add('on');$('#veil').classList.add('on');document.documentElement.classList.add('lock')}
function closeSup(){document.documentElement.classList.remove('lock');$('#sheet').classList.remove('on');$('#veil').classList.remove('on')}
/* ---------------- search flow ---------------- */
function search(pid,photo){S.pid=pid;S.photo=photo||null;S.plat='All';S.verified=false;S.sort='match';
 const steps=['Reading the photo','Detecting product details','Searching marketplaces','Ranking factories'];
 $('#scanimg').style.cssText=bg(photo||pid+'_cr')+';background-size:cover;background-position:center';
 $('#scansteps').innerHTML=steps.map(t=>`<div class="stp"><i>${ic('check',14,3)}</i>${t}</div>`).join('');$('#scan').classList.add('on');
 const el=$$('#scansteps .stp');let i=0;el[0].classList.add('on');
 const t=setInterval(()=>{el[i].classList.replace('on','ok');i++;if(i<el.length)el[i].classList.add('on');else{clearInterval(t);setTimeout(()=>{$('#scan').classList.remove('on');
  S.history=S.history.filter(h=>h.pid!==pid);S.history.unshift({pid,when:'Just now'});go('results');if(photo)toast('Demo: sample results, not your photo','image')},350)}},650)}
function send(text){if(!text.trim())return;const id=S.chat,now=new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});S.chats[id].push({me:1,t:text,h:now});render();
 setTimeout(()=>{if(!S.chats[id])return;S.chats[id].push({me:0,t:lang==='zh'?'您好，感谢您的询价，我们会尽快给您报价。（演示回复）':'Hello, thank you for your inquiry. We will send you a quotation shortly. (demo reply)',h:now});if(S.view==='messages'&&S.chat===id)render()},1300)}
function render(){chrome();document.body.dataset.view=S.view;document.body.classList.toggle('in-thread',S.view==='messages'&&!!S.chat);$('#view').innerHTML=V[S.view]();const so=$('#sort');if(so){so.value=S.sort;so.onchange=e=>{S.sort=e.target.value;render()}}
 const f=$('#send');if(f){f.onsubmit=e=>{e.preventDefault();send($('#msg').value)};const m=$('#msgs');m.scrollTop=m.scrollHeight}
 const d=$('#drop');if(d){d.ondragover=e=>{e.preventDefault();d.classList.add('ov')};d.ondragleave=()=>d.classList.remove('ov');d.ondrop=e=>{e.preventDefault();d.classList.remove('ov');readFile(e.dataTransfer.files[0])}}}
function readFile(f){if(!f||!f.type.startsWith('image/'))return toast('Please choose an image','image');const r=new FileReader();r.onload=()=>search('bag',r.result);r.readAsDataURL(f)}
$('#file').onchange=e=>{readFile(e.target.files[0]);e.target.value=''};
document.addEventListener('click',e=>{const t=e.target.closest('[data-go],[data-act],[data-sample],[data-save],[data-msg],[data-sup],[data-plat],[data-hist],[data-chat],[data-tpl],[data-copy],#back,#bell,#veil');if(!t)return;const d=t.dataset;
 if(t.id==='veil')return closeSup();if(t.id==='bell')return go('messages');
 if(t.id==='back'){if(S.view==='messages'&&S.chat&&innerWidth<=980){S.chat=null;return render()}return go('home')}
 if(d.save){e.stopPropagation();S.saved.has(d.save)?(S.saved.delete(d.save),toast('Removed','bookmark')):(S.saved.add(d.save),toast('Factory saved','bookmark'));$$(`[data-save="${d.save}"]`).forEach(b=>b.classList.toggle('on',S.saved.has(d.save)));chrome();if(S.view==='saved')render();return}
 if(d.msg){e.stopPropagation();closeSup();S.chats[d.msg]=S.chats[d.msg]||[];S.chat=d.msg;S.fromMsg=true;return go('messages')}
 if(d.copy){e.stopPropagation();navigator.clipboard&&navigator.clipboard.writeText(d.copy).catch(()=>{});return toast('Copied','copy')}
 if(d.act==='close')return closeSup();if(d.act==='chats'){S.chat=null;return render()}if(d.act==='listing')return toast('Demo: the marketplace listing opens here','external-link');
 if(d.act==='pick')return $('#file').click();if(d.act==='ver'){S.verified=!S.verified;return render()}if(d.act==='lang'){lang=lang==='en'?'zh':'en';return render()}
 if(d.sample)return search(d.sample);if(d.hist){S.pid=d.hist;S.photo=null;return go('results')}
 if(d.plat){S.plat=d.plat;return render()}if(d.chat){S.chat=d.chat;if(S.view!=='messages'){S.fromMsg=true;return go('messages')}return render()}
 if(d.tpl){const s=byId(S.chat);$('#msg').value=TPL[lang][d.tpl].replace('{q}',s.moq*5);return $('#msg').focus()}
 if(d.sup)return openSup(d.sup);if(d.go)return go(d.go)});
document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.id==='drop'){e.preventDefault();$('#file').click()}if(e.key==='Escape')closeSup()});
/* ---------------- arriving from the landing page ---------------- */
function arrive(){const q=new URLSearchParams(location.search),sample=q.get('sample'),fid=q.get('factory');history.replaceState(null,'',location.pathname);
 if(q.has('photo')){const p=sessionStorage.getItem('sl-photo');sessionStorage.removeItem('sl-photo');if(p)return search('bag',p)}
 if(PRODUCTS.some(p=>p.id===sample)){if(fid&&byId(fid)){S.pid=sample;go('results');return openSup(fid)}return search(sample)}}
$('#promo').style.cssText+=';'+bg('hero');render();arrive();
