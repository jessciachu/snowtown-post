const sampleLetter = {
  to:'来玩雪的朋友', from:'小兔邮差', game:'classic', early:false, photos:[],
  clue:'面包揣在左兜，右兜留给雪花。',
  letter:'我在阁楼上数脚印，\n数着数着，发现两行变成了一行。\n\n原来你一直踩着我的脚印走呀。\n\n等下一场雪，换你走在前面。\n圣诞快乐！'
};
TownPlay.mount(document.getElementById('town-receive'), sampleLetter, {
  isOffline:true, version:'classic-public-demo', shareUrl:location.href, createUrl:'../index.html?new=1'
});
