import ICO from './icons.json'

export const ic=(n,s=20,w=2)=>(ICO[n]||'').replace(/width="24"/,`width="${s}"`).replace(/height="24"/,`height="${s}"`).replace(/stroke-width="2"/,`stroke-width="${w}"`);
/** CSS background for a bundled product render, or for any image URL / data URL. */
export const imgUrl=n=>/^[a-z]+(_[a-z]+)?$/.test(n)?`products/${n}.webp`:n;
export const bg=n=>`background-image:url(${imgUrl(n)})`;

/* PRODUCTS also names the app's sample tiles. The factories below are demo data for the landing page only; the app never shows them. */
export const PRODUCTS=[
 {id:'bag',short:'Handbag',name:'Structured handbag',cat:'Bags',attrs:['PU leather','Two-tone','Top handle','Metal clasp'],conf:94,base:3.2,suf:'Leather Goods Factory'},
 {id:'headphones',short:'Headphones',name:'Over-ear headphones',cat:'Electronics',attrs:['Wireless','Foldable','Soft cushions','ABS shell'],conf:91,base:6.4,suf:'Audio Technology Co.'},
 {id:'perfume',short:'Perfume',name:'Perfume bottle 50 ml',cat:'Beauty',attrs:['Glass','Square','Spray pump','Amber tint'],conf:89,base:0.62,suf:'Cosmetic Packaging Co.'},
 {id:'lamp',short:'Lamp',name:'Table lamp',cat:'Home',attrs:['Metal base','Fabric shade','E27','Warm light'],conf:92,base:4.1,suf:'Lighting Co.'},
 {id:'mug',short:'Mug',name:'Ceramic mug 350 ml',cat:'Home',attrs:['Stoneware','Glazed','Colour band','C-handle'],conf:96,base:0.85,suf:'Ceramics Factory'},
 {id:'speaker',short:'Speaker',name:'Bookshelf speaker',cat:'Electronics',attrs:['2-way','Bluetooth','MDF cabinet','Matte black'],conf:90,base:11.5,suf:'Electronics Co.'}];
export const STEMS=['Hualin','Jinyu','Baiyun Star','Xinhe','Mingda','Oulan','Deshun','Yifeng','Kaituo'];
export const CITIES=['Guangzhou, Guangdong','Yiwu, Zhejiang','Shenzhen, Guangdong','Dongguan, Guangdong','Quanzhou, Fujian','Ningbo, Zhejiang','Foshan, Guangdong','Wenzhou, Zhejiang','Xiamen, Fujian'];
export const PLATS=['1688','Alibaba','Made-in-China','1688','Global Sources','Alibaba','1688','Alibaba','Made-in-China'];
export const PEOPLE=['Ms. Lin','Mr. Chen','Ms. Wang','Mr. Zhao','Ms. Liu','Mr. Huang','Ms. Zhou','Mr. Wu','Ms. Xu'];
export const MOQ=[100,50,200,300,100,500,200,50,300];
export const suppliers=p=>STEMS.map((st,i)=>{const city=CITIES[i],slug=st.toLowerCase().replace(/ /g,'')+'-'+p.id,lo=p.base*(1+i*.07);
 return {id:slug,pid:p.id,name:`${city.split(',')[0]} ${st} ${p.suf}`,city,plat:PLATS[i],match:97-i*3-(i%2),lo,hi:lo*1.32,moq:MOQ[i],years:4+(i*5)%11,staff:[320,80,150,60,210,45,120,95,70][i],
  verified:i%3!==2,type:i%4===3?'Trading company':'Manufacturer',lead:[12,15,10,20,14,18,25,15,21][i],reply:['≤ 3 h','≤ 6 h','≤ 12 h'][i%3],img:p.id+'_'+['cr','pe','dk'][i%3],
  person:PEOPLE[i],phone:`+86 20 5550 01${String(10+i*7).padStart(2,'0')}`,email:`sales@${slug}.example`,wechat:`${slug.replace('-','_')}_sales`}});
export const ALL={};PRODUCTS.forEach(p=>ALL[p.id]=suppliers(p));
export const byId=id=>Object.values(ALL).flat().find(s=>s.id===id);
export const money=n=>'$'+(n<10?n.toFixed(2):n.toFixed(1));

export function gauge(val,total,size,inner,sw=12,track='#3a3a3f'){const r=size/2-sw,c=size/2,sweep=250,gap=total>12?3:5,st=-90-sweep/2;let o='';
 for(let i=0;i<total;i++){const a0=(st+i*sweep/total+gap/2)*Math.PI/180,a1=(st+(i+1)*sweep/total-gap/2)*Math.PI/180;
  o+=`<path d="M${(c+r*Math.cos(a0)).toFixed(1)} ${(c+r*Math.sin(a0)).toFixed(1)}A${r} ${r} 0 0 1 ${(c+r*Math.cos(a1)).toFixed(1)} ${(c+r*Math.sin(a1)).toFixed(1)}" stroke="${i<val?'#FF6A26':track}" stroke-width="${sw}" stroke-linecap="round" fill="none"/>`}
 return `<div class="gauge" style="width:${size}px;height:${size}px"><svg viewBox="0 0 ${size} ${size}">${o}</svg><div class="c">${inner}</div></div>`}
