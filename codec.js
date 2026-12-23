(() => {
  'use strict';
  const maxLink=7900, maxBytes=115000;
  const enc=new TextEncoder(), dec=new TextDecoder('utf-8',{fatal:true});
  function b64(bytes) {
    let str='';
    for(let i=0;i<bytes.length;i+=4096) str+=String.fromCharCode(...bytes.subarray(i,i+4096));
    return btoa(str).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  }
  async function stream(bytes, codec) {
    const reader=new Blob([bytes]).stream().pipeThrough(codec).getReader();
    const parts=[];
    let length=0;
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      length+=value.byteLength;
      if(length>maxBytes){await reader.cancel();throw Error('贺卡内容太长')}
      parts.push(value);
    }
    return new Uint8Array(await new Blob(parts).arrayBuffer());
  }
  async function encode(card, key) {
    const body=enc.encode(JSON.stringify([key,card.to,card.from,card.letter,card.clue,card.game,card.title,card.prop,card.early,
      card.photos.map(p=>[p.role,p.caption,p.src])]));
    let payload='v1u'+b64(body);
    if(typeof CompressionStream==='function' && typeof DecompressionStream==='function' && body.length>700) {
      const smaller='v1z'+b64(await stream(body,new CompressionStream('gzip')));
      if(smaller.length<payload.length) payload=smaller;
    }
    return new URL('./card.html',location.href).href+'#'+payload;
  }
  async function decode(hash) {
    if(hash.length>maxLink || !/^#v1[uz][A-Za-z0-9_-]+$/.test(hash))throw Error();
    let bytes=Uint8Array.from(atob(hash.slice(4).replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
    const compressed=hash[3]==='z';
    if(compressed) {
      if(typeof DecompressionStream!=='function') throw Error('该浏览器无法解开长链接，请用新版系统浏览器打开。');
      bytes=await stream(bytes,new DecompressionStream('gzip'));
    }
    const data=JSON.parse(dec.decode(bytes));
    if(!Array.isArray(data) || data.length!==10)throw Error();
    const [key,to,from,letter,clue,game,title,prop,early,photos]=data;
    if(typeof key!=='string' || !/^[0-9a-f]{16}$/.test(key) ||
       ![to,from,letter,clue,title,prop].every(v=>typeof v==='string') ||
       !['bread','scarf','tracks','cover','classic'].includes(game) || typeof early!=='boolean' ||
       !Array.isArray(photos) || photos.length>1 || (!letter.trim()&&!photos.length))throw Error();
    const card={to,from,letter,clue,game,title,prop,early,photos:[]};
    for (const row of photos) {
      if(!Array.isArray(row))throw Error();
      const [role,caption,src]=row;
      if(!['clue','cover','letter'].includes(role) || typeof caption!=='string' || typeof src!=='string' ||
        src.length>12000 || !/^data:image\/(webp|jpeg);base64,[a-zA-Z0-9+/]+={0,2}$/.test(src))throw Error();
      card.photos.push({role,caption,src});
    }
    return {card,version:'free-'+key};
  }
  window.FreeCard=Object.freeze({encode,decode,maxLink});
})();
