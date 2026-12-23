(() => {
'use strict';
const $ = id => document.getElementById(id);
const screens = ['write','choose','review'].map($);
const games = {
  cover: ['双人封面','你做半张封面，TA 来选道具、按快门。','Camera'],
  bread: ['掰面包','掰开热乎乎的面包，分给 TA 一半。','Croissant'],
  scarf: ['织围巾','再织几针，就够两个人围了。','Spool'],
  tracks: ['找脚印','转动望远镜，在雪地里找三对脚印。','Footprints'],
  classic: ['经典三店','逛完面包房、毛线铺和阁楼，再拆信。','Store']
};
const roles = {letter:'第四封信', clue:'线索', cover:'封面', unused:'暂不使用'};
const textFields = ['letter','to','from','clue','title','prop','early'];
const id = () => [...crypto.getRandomValues(new Uint8Array(16))].map(n=>n.toString(16).padStart(2,'0')).join('');
function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  const use = document.createElementNS(svg.namespaceURI,'use');
  svg.setAttribute('aria-hidden','true');
  svg.setAttribute('class','icon');
  use.setAttribute('href','#i-'+name);
  svg.append(use);
  return svg;
}
function button(text, onclick, cls, glyph) {
  const b = el('button',text,cls);
  b.type = 'button';
  if (glyph) b.prepend(icon(glyph));
  b.addEventListener('click',onclick);
  return b;
}
function group(cls,...nodes) {
  const box = el('div',null,cls);
  box.append(...nodes);
  return box;
}
function image(src, alt) {
  const img=el('img');
  img.src=src;
  img.alt=alt;
  return img;
}
const minor = text => el('p',text,'minor');
const formatDate = ms => new Date(ms).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
const segmenter = typeof Intl.Segmenter==='function' && new Intl.Segmenter('zh',{granularity:'grapheme'});
function length(text) {
  if (!segmenter) return Array.from(text.normalize('NFC')).length;
  let n=0;
  for(const part of segmenter.segment(text)) n++;
  return n;
}
function blank() {
  return {
    key:id(), owner:null, id:null, rev:0, active:false, dirty:true, step:0, scene:'intro', requestId:null,
    card:{to:'',from:'',letter:'',clue:'',game:'bread',title:'咱俩',prop:'圆眼镜',early:false,photos:[]}
  };
}
let draft=blank(), user=null, db, saving, planning, processing=0, errors=[], stack=[], typing;
let idbFailed=false, change=0, pendingPicker, modalVersion=0, frozen=false;
const dialog=$('sheet'), body=$('body');
const cache=new Map();
const cloneCard = c => ({...c,photos:c.photos.map(p=>({...p}))});
function gift() {
  const data = cloneCard(draft.card);
  data.photos = data.photos.filter(p=>p.role!=='unused');
  if(data.game!=='cover') {
    data.title=''; data.prop=''; data.early=false;
  } else if(!data.title.trim()) data.title='咱俩';
  return data;
}
function alertHere(text='') {
  const area=screens[draft.step].querySelector('.error');
  area.textContent=text;
  if (text) area.scrollIntoView({block:'nearest'});
}
// 本机草稿按作品保存。正文和图片在同一次写入中落盘。
function database() {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('winter-free-studio',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('drafts',{keyPath:'key'});
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
    req.onblocked=()=>reject(Error('请关闭其他页面重试。'));
  });
}
function store(mode, fn) {
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('drafts',mode);
    const req=fn(tx.objectStore('drafts'));
    tx.oncomplete=()=>resolve(req?.result);
    tx.onabort=tx.onerror=()=>reject(tx.error);
  });
}
function lastKey(value) {
  try {
    if (value) localStorage.setItem('winter.free.current',value);
    return localStorage.getItem('winter.free.current');
  } catch { return null }
}
function saveLabel(text, warning=false){
  $('saved').classList.toggle('warn',warning);
  $('saved').textContent=text;
}
function noSave(){
  idbFailed=true;
  saveLabel('未保存。可移除照片腾出空间，或下载离线贺卡。',true);
}
async function saveNow() {
  clearTimeout(saving); saving=null;
  const item=draft, seq=change;
  if(!item.updated) return;
  cache.set(item.key,item);
  try {
    await store('readwrite',s=>s.put(item));
    if(item!==draft || seq!==change) return;
    idbFailed=false;
    lastKey(item.key);
    saveLabel('本机已保存 · '+formatDate(item.updated));
  } catch { if(item===draft && seq===change) noSave() }
}
function queueSave() {
  draft.updated=Date.now();
  clearTimeout(saving);
  saveLabel('正在保存到本机…');
  saving=setTimeout(saveNow,260);
}
function flush() { if(saving) saveNow() }
window.addEventListener('pagehide',flush);
document.addEventListener('visibilitychange',()=>{if(document.hidden) flush()});
window.addEventListener('beforeunload',e=>{
  if((draft.updated && idbFailed) || processing){ e.preventDefault(); e.returnValue='' }
});
async function removeKeys(keys) {
  if(!keys.length) return;
  keys.forEach(k=>cache.delete(k));
  if(db) await store('readwrite',s=>{for(const k of keys) s.delete(k)});
}
function openDraft(item) {
  flush();
  cancelPlan();
  change++;
  draft=item;
  stack=[]; typing=null; errors=[]; pendingPicker=null;
  $('names').open=false;
  $('planMessage').replaceChildren();
  lastKey(draft.key);
  if(idbFailed) noSave();
  else saveLabel(draft.updated?'本机已保存 · '+formatDate(draft.updated):'草稿只存在此浏览器');
  paint();
  if(dialog.open) dialog.close();
}
function changed() {
  cancelPlan();
  change++;
  draft.dirty=true;
  draft.requestId=null;
  $('planMessage').replaceChildren();
  alertHere();
  refresh();
  queueSave();
}
function edit(apply, field=null) {
  if(!field || typing!==field) {
    stack.push(cloneCard(draft.card));
    if(stack.length>25) stack.shift();
  }
  typing=field;
  apply(draft.card);
  changed();
}
$('undo').onclick=()=>{
  if(!stack.length || processing || errors.length) return;
  draft.card=stack.pop();
  typing=null;
  changed();paint();
};
function refresh() {
  const c=draft.card;
  $('undo').disabled=!stack.length || !!processing || !!errors.length;
  $('add').disabled=!!processing || c.photos.length>=4 || !!errors.length;
  $('onEnvelope').textContent=c.to.trim()?'给 '+c.to.trim():'给你';
  const rem=5000-length(c.letter);
  $('remaining').textContent=(rem>=0?'还可写 ':'已超出 ')+Math.abs(rem).toLocaleString('zh-CN')+' 字';
  $('remaining').classList.toggle('excess',rem<0);
  for(const radio of $('games').querySelectorAll('input')) radio.checked=radio.value===c.game;
  $('coverSetup').hidden=c.game!=='cover';
}
function paint() {
  const c=draft.card;
  for (const k of textFields) {
    if(k==='early') $(k).checked=c[k];
    else $(k).value=c[k]||'';
  }
  if(!$('prop').value) $('prop').value='圆眼镜';
  $('scene').value=draft.scene;
  renderPhotos();refresh();page(draft.step,false);
}
function page(step, focus=true) {
  screens.forEach((screen,i)=>{screen.hidden=i!==step});
  document.querySelectorAll('[data-step]').forEach(b=>{
    if(+b.dataset.step===step) b.setAttribute('aria-current','step');
    else b.removeAttribute('aria-current');
  });
  draft.step=step;
  alertHere();
  if(step===2) review();
  if(focus){
    screens[step].querySelector('h2').focus({preventScroll:true});
    const y=$('paper').getBoundingClientRect().top;
    if(y<0 || y>innerHeight*.32) $('paper').scrollIntoView({block:'start'});
    queueSave();
  }
}
function valid() {
  const c=draft.card;
  let msg='', target='letter';
  if(processing) msg='照片还在处理，请稍等。';
  else if(errors.length) msg='请先替换或放弃没能读入的照片。';
  else if(!c.letter.trim() && !c.photos.some(p=>p.role!=='unused')) msg='写一句，或放一张照片吧';
  else if(length(c.letter)>5000) msg='正文超出 '+(length(c.letter)-5000)+' 字，原稿已保留。';
  else {
    for (const [k,label,max] of [['to','称呼',80],['from','署名',80],['clue','暗号',300],['title','刊名',80]]) {
      if(k==='title' && c.game!=='cover') continue;
      const over=Array.from(c[k]).length-max;
      if(over>0) { msg=label+'超出 '+over+' 字，请缩短后继续。';target=k;break }
    }
    const i=c.photos.findIndex(p=>Array.from(p.caption).length>300);
    if(i!==-1) {msg='第 '+(i+1)+' 张图注最多写 300 字。';target='caption'+i}
  }
  if(!msg) return true;
  const step=target==='title'?1:0;
  if(draft.step!==step) page(step);
  if(['to','from','clue'].includes(target)) $('names').open=true;
  $(target)?.focus({preventScroll:true});
  alertHere(msg);
  return false;
}
function go(step) {
  if(step===draft.step || (step>draft.step && !valid())) return;
  cancelPlan();page(step);
}
for(const b of document.querySelectorAll('[data-step],[data-back]')) b.onclick=()=>go(+(b.dataset.step??b.dataset.back));
$('next').onclick=()=>go(1);
$('compose').onclick=()=>go(2);
function field(node,set) {
  const check=node.type==='checkbox', pick=check||node.tagName==='SELECT';
  node.addEventListener(pick?'change':'input',()=>edit(c=>set(c,check?node.checked:node.value),pick?null:node));
  node.addEventListener('blur',()=>{if(typing===node) typing=null});
}
for(const k of textFields) field($(k),(c,value)=>{c[k]=value});
$('scene').onchange=()=>{draft.scene=$('scene').value;queueSave()};
for(const [key,[name,desc,glyph]] of Object.entries(games)) {
  const radio=el('input'), label=el('label',null,'game');
  radio.type='radio';radio.name='game';radio.value=key;
  radio.onchange=()=>edit(c=>{c.game=key});
  label.append(icon(glyph),group('',el('strong',name),el('small',desc)),radio);
  $('games').append(label);
}
function cancelPlan(){
  if(!planning) return;
  planning.abort();
  planning=null;
  $('plan').querySelector('span').textContent='帮我挑玩法';
  $('planMessage').replaceChildren();
}
$('plan').onclick=async()=>{
  if(planning){cancelPlan();return}
  if(!valid()) return;
  const token=planning=new AbortController(), old=change;
  const {letter,clue,photos}=gift();
  $('plan').querySelector('span').textContent='取消生成';
  $('planMessage').textContent='正在读信、挑选玩法…';
  try {
    const result=await localPlan({letter,clue,captions:photos.map(p=>p.caption).filter(Boolean)},token,12000);
    if(planning!==token || change!==old) return;
    if(typeof result.game!=='string' || !Object.hasOwn(games,result.game)) throw Error('没找到合适的玩法。');
    cancelPlan();
    if(draft.card.game!==result.game) edit(c=>{c.game=result.game});
    $('planMessage').textContent='给你挑了「'+games[result.game][0]+'」。也可以在下面换一个。';
  } catch(e) {
    if(planning!==token) return;
    cancelPlan();
    $('planMessage').append(minor(e.message),group('buttons',button('再试一次',()=>$('plan').click()),button('自己选玩法',()=>$('games').querySelector(':checked').focus())));
  }
};

// 只有解码与重新编码都成功，才替换原图。按次序处理，降低手机内存峰值。
async function compress(file) {
  if(file.size>20*1024*1024) throw Error('超过 20 MB，请换一张小一点的照片。');
  const url=URL.createObjectURL(file);
  try {
    const img=image(url,'');
    await img.decode();
    const w=img.naturalWidth, h=img.naturalHeight;
    if(!w || !h) throw Error();
    const canvas=el('canvas'), ctx=canvas.getContext('2d',{alpha:false});
    for (const edge of [1600,1200,900]) {
      const scale=Math.min(1,edge/Math.max(w,h));
      canvas.width=Math.max(1,Math.round(w*scale));
      canvas.height=Math.max(1,Math.round(h*scale));
      ctx.fillStyle='#fffaf0';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(img,0,0,canvas.width,canvas.height);
      for (const quality of [.87,.76,.65]) {
        const src=canvas.toDataURL('image/jpeg',quality);
        if(src.startsWith('data:image/jpeg;base64,') && src.length<650*1024*4/3) return src;
      }
    }
    throw Error();
  } catch { throw Error('没能读入，请换一张 JPG、PNG 或 WebP 照片。') }
  finally { URL.revokeObjectURL(url) }
}
function pick(index=null, retry=null) {
  if(processing) return;
  pendingPicker={index,retry};
  $('file').multiple=index===null && !retry;
  $('file').value='';
  $('file').click();
}
$('add').onclick=()=>pick();
$('file').onchange=async()=>{
  if(processing || !$('file').files.length) return;
  const {index=null,retry=null}=pendingPicker || {};
  pendingPicker=null;
  const files=Array.from($('file').files);
  const slots=index===null ? 4-draft.card.photos.length : 1;
  const chosen=files.slice(0,slots);
  if(retry) errors=errors.filter(err=>err!==retry);
  processing=chosen.length;
  renderPhotos();refresh();
  for (const file of chosen) {
    $('processing').textContent='正在本机整理照片，还有 '+processing+' 张。';
    try {
      const src=await compress(file);
      edit(c=>{
        if(index===null) c.photos.push({role:'letter',src,caption:''});
        else c.photos[index].src=src;
      });
    } catch(e) { errors.push({index,name:file.name,message:e.message}) }
    processing--;
    renderPhotos();refresh();
  }
  $('processing').textContent=files.length>slots?'最多四张照片。已按顺序选入前 '+slots+' 张。':'';
  $('file').value='';
};
function previewPhoto(index) {
  const photo=draft.card.photos[index], img=image(photo.src,'照片 '+(index+1));
  img.className='pic';
  const swap=button('试试看竖版裁切',()=>{
    const crop=img.classList.toggle('crop');
    swap.textContent=crop?'看完整照片':'试试看竖版裁切';
  },'outline wide');
  modal('第 '+(index+1)+' 张 · '+roles[photo.role],img,swap,minor('这里可以试看片框。原图完整保留，实际效果请在寄出前预演。'));
}
function renderPhotos() {
  const photos=draft.card.photos, locked=!!processing || !!errors.length;
  $('photos').replaceChildren();
  if(photos.length) $('photos').append(minor('已放 '+photos.length+' / 4 张 · 每张最多 20 MB。点照片看大图。'));
  photos.forEach((p,i)=>{
    const pos='第 '+(i+1)+' 张照片';
    const thumb=button('',()=>previewPhoto(i),'thumb');
    thumb.append(image(p.src,'预看'+pos));
    const role=el('select'), caption=el('input');
    role.setAttribute('aria-label',pos+'的位置');
    for(const [k,label] of Object.entries(roles)) role.add(new Option(label,k));
    role.value=p.role;
    caption.type='text';caption.id='caption'+i;
    caption.placeholder='图注（选填）';caption.value=p.caption;
    caption.setAttribute('aria-label',pos+'的图注');
    const card=group('photo'+(p.role==='unused'?' unused':''),thumb,group('control',role,caption));
    field(role,(c,val)=>{
      c.photos[i].role=val;
      card.classList.toggle('unused',val==='unused');
    });
    field(caption,(c,val)=>{c.photos[i].caption=val});
    function move(delta) {
      edit(c=>{const [item]=c.photos.splice(i,1);c.photos.splice(i+delta,0,item)});
      renderPhotos();$('photos').querySelectorAll('.thumb')[i+delta].focus();
    }
    const up=button('',()=>move(-1),'','ArrowUp'), down=button('',()=>move(1),'','ArrowDown');
    up.setAttribute('aria-label','前移'+pos);down.setAttribute('aria-label','后移'+pos);
    const replace=button('替换',()=>pick(i)), remove=button('移除',()=>{
      edit(c=>c.photos.splice(i,1));renderPhotos();$('add').focus();
    },'danger');
    up.disabled=locked || i===0;down.disabled=locked || i===photos.length-1;
    remove.disabled=replace.disabled=locked;
    card.append(group('row',up,down,replace,remove));
    $('photos').append(card);
  });
  $('failed').replaceChildren();
  for(const err of errors){
    const retry=button('换一张',()=>pick(err.index,err));
    const skip=button(err.index===null?'放弃此图':'保留原图',()=>{
      errors=errors.filter(other=>other!==err);
      alertHere();renderPhotos();refresh();
    });
    retry.disabled=skip.disabled=!!processing;
    $('failed').append(group('fail',el('p',err.name+' · '+err.message),group('buttons',retry,skip)));
  }
}
function review() {
  const data=gift(), list=$('recap');
  function item(label,value,target) {
    return group('row',group('',minor(label),el('p',value)),button('修改',()=>go(target),'','Pencil'));
  }
  list.replaceChildren(
    item(data.to.trim()?'给 '+data.to.trim():'第四封信',data.letter.trim() || '只放照片',0),
    item('照片 · '+data.photos.length+' 张',data.photos.map(p=>roles[p.role]).join('、') || '使用小镇插画',0),
    item('玩法',games[data.game][0]+(data.game==='cover'?issue(data.title):'')+(data.early?' · 数到二抢拍':''),1)
  );
}
async function renderGift(preview) {
  if(!valid()) return;
  const action=preview?$('try'):$('download');
  const label=action.lastChild, oldLabel=label.textContent; label.textContent=preview?'准备中…':'正在打包…'; action.disabled=true;
  alertHere();
  try {
    const app=window.TownGift;
    if(!app) throw Error('贺卡素材还没准备好。请联网刷新后重试。');
    if(preview) await app.preview(gift(),draft.scene);
    else await app.download(gift());
  } catch(e){alertHere(e.message || '暂时没能打开贺卡，请重试。')}
  finally{label.textContent=oldLabel;action.disabled=false}
}
$('try').onclick=()=>renderGift(true);
$('download').onclick=()=>renderGift(false);

// 使用原生对话框管理分享与草稿。
function modal(title,...nodes) {
  const stamp=++modalVersion;
  $('sheetTitle').textContent=title;
  $('sheetError').textContent='';
  body.replaceChildren(...nodes);
  if(!dialog.open) dialog.showModal();
  dialog.scrollTop=0;
  return stamp;
}
function fail(text) {
  $('sheetError').textContent=text;
  $('sheetError').scrollIntoView({block:'nearest'});
}
function lock(state) {
  frozen=state;
  $('dismiss').disabled=state;
  body.inert=state;
  dialog.setAttribute('aria-busy',String(state));
}
function close() {if(!frozen) dialog.close()}
$('dismiss').onclick=close;
dialog.oncancel=e=>{if(frozen) e.preventDefault()};
dialog.onclose=()=>{if(!dialog.open){modalVersion++;body.replaceChildren()}};
function guardSwitch() {
  if(!processing && !errors.length) return true;
  alertHere(processing?'请等照片处理完成。':'请先保留原图、替换或放弃出错的照片。');
  return false;
}
function labelFor(item) {
  const card=item.card||item;
  return (card.to?.trim()?'给 '+card.to.trim():'给你')+
    (card.game && card.game!=='cover'?' · '+games[card.game][0]:card.title?' · '+issue(card.title):' · 圣诞小镇');
}
function localRecord(item) {
  const name=labelFor(item);
  const drop=button('移除',()=>modal('移除本机草稿？',
    el('p',name),minor('删除本机草稿不会收回已发出的链接或文件。'),
    group('actions',button('取消',library),button('确认移除',async()=>{
      try {
        const current=item.key===draft.key;
        if(current){clearTimeout(saving);saving=null}
        await removeKeys([item.key]);
        if(current) openDraft(blank());
        library();
      } catch { fail('未能清理本机草稿，请再试一次。') }
    },'primary'))),'danger');
  return group('record',el('p',name),minor(formatDate(item.updated)+' · '+length(item.card.letter)+' 字 · '+item.card.photos.length+' 张照片'+(item.id?' · 工作副本':'')),
    group('buttons',button('继续编辑',()=>openDraft(item),'','Pencil'),drop));
}

const recipes=[
  {"game":"cover","words":["拍封面","合照","合影","快门","拍照","照相","照片","拍立得","镜头","相册","photo","selfie","portrait","cover","自拍","数到二","八十岁","八十岁还要一起"],"pair":[["老了","一起"],["明年","拍"],["以后","拍"],["以后","一起"],["将来","一起"]]},
  {"game":"scarf","words":["织","围巾","毛衣","针线","毛线","怕冷","暖手","抱抱","拥抱","保暖","scarf","knit","hug","缝","手套","天冷","降温"],"pair":[["冬天","暖"],["冷","裹"]]},
  {"game":"tracks","words":["脚印","足迹","寻宝","探险","迷路","散步","走走","旅行","爬山","地图","一条路","找我","寻找","猫爪","trail","hike","walk","trip","旅行搭子"],"pair":[["一起","走"],["带你","找"]]},
  {"game":"bread","words":["面包","面包店","一人一半","掰开","吐司","烤箱","早餐","可颂","分你","蛋糕","想你","想念","bread","toast","miss you"],"pair":[["好吃","一半"],["热乎","一起"]]}
]
;
function issue(value){
  const title=value.trim();
  return title.startsWith('《') && title.endsWith('》') ? title : '《'+title+'》';
}
async function localPlan({letter,clue,captions}){
  const parts=[[letter,1],[clue,3],...captions.map(s=>[s,2])];
  let game='bread',best=0;
  for(const recipe of recipes) {
    let score=0;
    for(const [value,weight] of parts) {
      const text=value.normalize('NFKC').toLowerCase();
      for(const w of recipe.words) if(text.includes(w)) score+=weight*Math.min(w.length,5);
      for(const pair of recipe.pair) if(pair.every(w=>text.includes(w))) score+=3*weight;
    }
    if(score>best){game=recipe.game;best=score}
  }
  return {game};
}
function createBlank() {
  if(guardSwitch()) openDraft(blank());
}
function library(){
  if(!guardSwitch()) return;
  flush();
  const all=Array.from(cache.values()).sort((a,b)=>b.updated-a.updated);
  modal('本机草稿',button('新建一张',createBlank,'outline wide','Plus'),
    minor('只保存在这台设备的当前浏览器里。清除网站数据会清空草稿。'),
    ...(all.length ? all.map(localRecord) : [minor('写下第一句话后，会自动保存到这里。')]));
}
$('library').onclick=library;
$('account').onclick=createBlank;
$('delivery').textContent='拿到完整链接的人都能读信、保存和转发。链接无法撤回。';
const codec=window.FreeCard;
async function mini(dataURL) {
  const img=image(dataURL,'');
  await img.decode();
  const canvas=el('canvas'),ctx=canvas.getContext('2d');
  return (edge,quality)=>{
    const ratio=Math.min(1,edge/Math.max(img.naturalWidth,img.naturalHeight));
    canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));
    canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio));
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    let src=canvas.toDataURL('image/webp',quality);
    if(!src.startsWith('data:image/webp;base64,'))src=canvas.toDataURL('image/jpeg',quality);
    return src;
  };
}
async function shareOptions(){
  if(!valid())return;
  const data=gift(), keys=new Map();
  const holder=group('packet'), caption=el('label',data.photos.length>1?'选一张小图（共 '+data.photos.length+' 张）':'链接里的照片'), select=el('select');
  data.photos.forEach((photo,i)=>select.add(new Option('第 '+(i+1)+' 张 · '+roles[photo.role],i)));
  if(data.letter.trim()) select.add(new Option('仅分享文字和玩法','-1'));
  caption.append(select);
  caption.append(minor(data.photos.length>1?'链接默认带第一张小图。要发全部照片，请下载 HTML。':'链接里是小图。想保留清晰度，请下载 HTML。'));
  caption.hidden=!data.photos.length;
  const info=minor('内容只在本机打包。拿到链接的人都能读信、保存和转发。分享后无法撤回。');
  const offline=button('下载完整离线 HTML',()=>{close();$('download').click()},'outline wide','Download');
  const stamp=modal('分享贺卡',info,caption,holder,offline);
  let seq=0;
  async function create(){
    const turn=++seq;
    if(!keys.has(select.value)) keys.set(select.value,id().slice(0,16));
    const key=keys.get(select.value);
    const active=()=>stamp===modalVersion && turn===seq && dialog.open;
    holder.replaceChildren(minor('正在本机打包…'));
    try {
      const p=data.photos[Number(select.value)];
      const tiny=p?await mini(p.src):null;
      const share={...data,photos:[]};
      let link='';
      for(const [edge,quality] of [[320,.76],[256,.7],[208,.67],[176,.6],[144,.54],[120,.48],[96,.42]]) {
        if(!active())return;
        if(p) share.photos=[{...p,src:tiny(edge,quality)}];
        link=await codec.encode(share,key);
        if(!p || link.length<=codec.maxLink) break;
      }
      if(!active())return;
      holder.replaceChildren();
      if(link.length>codec.maxLink){
        holder.append(el('p','内容太长，容易在转发时被截断。请下载离线 HTML 文件，或减少照片和正文后重试。','notice'));
        return;
      }
      if(p){
        const thumb=image(share.photos[0].src,'链接中实际包含的缩略图');
        thumb.className='compactPhoto';
        holder.append(thumb);
      }
      if(!p && data.photos.length) holder.append(el('p','已选择纯文字链接。照片和图注不会随此链接发送。','notice'));
      const long=link.length>2000;
      const size=el('p','链接 '+link.length.toLocaleString('zh-CN')+' 字符。'+
        (long?'聊天软件可能截断，建议先试开，或改发 HTML。':'复制时请保留 # 后的全部内容。'),long?'notice linkInfo':'linkInfo');
      const box=el('textarea');
      box.readOnly=true;box.value=link;box.rows=1;
      box.setAttribute('aria-label','完整分享链接');
      box.onfocus=()=>box.select();
      const copy=button('复制链接',async()=>{
        try{await navigator.clipboard.writeText(link);copy.textContent='已复制'}
        catch{box.focus();box.select();size.textContent='请长按选中全部链接，再点复制。'}
      },'primary','Copy');
      const tryIt=el('a','打开看看','outline');
      tryIt.target='_blank';tryIt.rel='noreferrer noopener';tryIt.href=link;
      holder.append(size,box,group('linkActions',copy,tryIt));
    }catch{
      if(active()) holder.replaceChildren(el('p','没能生成链接，可改发离线 HTML，或换一张照片再试。','notice'));
    }
  }
  select.onchange=create;
  await create();
}
$('publish').onclick=shareOptions;
async function init(){
  const url=new URL(location.href), fresh=url.searchParams.has('new');
  if(fresh){url.searchParams.delete('new');history.replaceState(null,'',url)}
  const current=lastKey();
  try {
    db=await database();
    const drafts=await store('readonly',s=>s.getAll());
    // 同一路径曾经部署过账号版时，不读取带账号归属的工作副本。
    for(const item of drafts)if(!item.owner)cache.set(item.key,item);
    const item=cache.get(current);
    if(!fresh && item && !draft.updated && !dialog.open && !processing)openDraft(item);
    if(fresh)lastKey(draft.key);
  }catch{noSave()}
}
paint();
init();

})();
