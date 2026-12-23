(() => {
  'use strict';
  const root=document.getElementById('town-receive');
  window.addEventListener('hashchange',()=>location.reload());
  (async()=>{
    try {
      const data=location.hash==='#demo'
        ? {card:window.TownSample,version:'free-demo'}
        : await FreeCard.decode(location.hash);
      TownPlay.mount(root,data.card,{version:data.version,isOffline:true,shareUrl:location.href});
    } catch(e) {
      const notice=document.createElement('div');
      notice.className='tp-notice';
      notice.textContent=e.message?.startsWith('该浏览器') ? e.message :
        '这封信没能完整打开。请复制包含 # 后内容的完整链接，或请寄件人发来离线 HTML 文件。';
      root.replaceChildren(notice);
    }
  })();
})();
