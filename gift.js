(() => {
  'use strict';
  let frame, loaded, dialog, instance, returnFocus, resources;
  function initialize() {
    if (dialog) return;
    dialog = document.createElement('dialog');
    dialog.setAttribute('aria-label','从朋友的视角试玩');
    dialog.style.cssText='width:min(1040px,100%);max-width:100%;height:min(930px,96dvh);max-height:100dvh;padding:0;border:1px solid #7c8879;border-radius:16px;background:#102a36;color:#ffedca;overflow:hidden;';
    const header=document.createElement('header');
    header.style.cssText='height:48px;padding:0 14px;display:flex;align-items:center;justify-content:space-between;background:#13353c;color:#fff2db;font:15px system-ui;';
    const label=document.createElement('span'); label.textContent='朋友视角 · 试玩';
    const close=document.createElement('button'); close.type='button';close.textContent='返回编辑';
    close.style.cssText='min-height:44px;border:0;background:transparent;color:inherit;font:inherit;text-decoration:underline;cursor:pointer;';
    close.onclick=()=>dialog.close();
    header.append(label,close);
    frame=document.createElement('iframe'); frame.title='试玩这份小镇贺卡';
    frame.style.cssText='display:block;width:100%;height:calc(100% - 48px);border:0;';
    loaded=new Promise(resolve=>frame.addEventListener('load',()=>resolve(),{once:true}));
    frame.src='./preview.html';
    dialog.addEventListener('close',()=>{
      instance?.destroy();instance=null;
      returnFocus?.focus();
    });
    dialog.append(header,frame); document.body.append(dialog);
  }
  function assets() {
    if (!resources) {
      resources=Promise.all(['./play.js','./play.css'].map(async path=>{
        const res=await fetch(path,{cache:'no-cache'});
        if(!res.ok) throw Error('小镇插画尚未加载完，请联网后再试。');
        return res.text();
      })).catch(e=>{resources=null;throw e});
    }
    return resources;
  }
  function used(card) {
    const data={};
    for(const key of ['to','from','letter','clue','game','title','prop'])data[key]=String(card[key]??'');
    data.early=card.early===true;
    data.photos=(card.photos??[]).filter(p=>['clue','letter','cover'].includes(p.role)).map(p=>({
      src:p.src,role:p.role,caption:String(p.caption??'')
    }));
    return data;
  }
  async function preview(card, startScene='intro') {
    initialize();
    await loaded;
    const win=frame.contentWindow;
    if(!win?.TownPlay)throw Error('试玩场景还没加载好，请联网刷新后重试。');
    returnFocus=document.activeElement;
    dialog.showModal();
    instance=win.TownPlay.mount(win.document.getElementById('preview-stage'),used(card),{preview:true,startScene});
    win.focus();
  }
  function escapeJSON(obj){
    return JSON.stringify(obj).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026');
  }
  async function download(card){
    const data=used(card);
    if(data.photos.some(p=>!/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(p.src)))throw Error('请等照片处理完毕再导出。');
    const [script,css]=await assets();
    const version=crypto.randomUUID?.()||String(Date.now());
    const file='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data: blob:; media-src data: blob:; connect-src \'none\'; form-action \'none\'; base-uri \'none\'"><title>雪镇，等你拆</title><style>'+css+'</style><body class="tp-page"><main id="gift"></main><script id="letter-data" type="application/json">'+escapeJSON(data)+'</script><script>'+script+'</script><script>TownPlay.mount(document.getElementById("gift"),JSON.parse(document.getElementById("letter-data").textContent),{isOffline:true,version:'+JSON.stringify(version)+'});</script></body></html>';
    const url=URL.createObjectURL(new Blob([file],{type:'text/html;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='雪镇 · '+(data.to.trim()||'给你').replace(/[\\/:*?"<>|\x00-\x1f]/g,'').slice(0,45)+'.html';
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
  window.TownGift={preview,download};
})();
