(() => {
 const $=id=>document.getElementById(id),host=FrameHost,net=ArcadeSocket;
 const full={x:0,y:0,w:1920,h:1080,fit:'inner',blur:false,dim:0,visible:true};
 let slots={},scale=1,show={},track={},obs={},sent='';
 function place(el,r,alpha){
   if(r)Object.assign(el.style,{transform:`translate3d(${r.x}px,${r.y}px,0)`,width:r.w+'px',height:r.h+'px'});
   el.style.opacity=String(alpha);
 }
 function standby(){
   const origin=$('stage').getBoundingClientRect();
   const table={};
   for(const node of document.querySelectorAll('#standby [data-slot]')){
     const r=node.getBoundingClientRect();
     table[node.dataset.slot]={...node.dataset,x:(r.x-origin.x)/scale,y:(r.y-origin.y)/scale,w:r.width/scale,h:r.height/scale};
   }
   table.vj=full;
   return table;
 }
 function fit(){
   scale=Math.min(innerWidth/1920,innerHeight/1080)||1;
   $('stage').style.transform='scale('+scale+') translate(-50%,-50%)';
   if(host.room()?.phase==='STANDBY'){slots=standby();render()}
 }
 function text(el,selector,value){el.querySelector(selector).textContent=value||''}
 function render(){
   const vj=slots.vj||full;
   place($('preview'),vj,show.debug_vj_preview&&vj.visible?1:0);
   const fallback=vj.blur&&(!obs.connected||!obs.filter_available)?.42:0;
   place($('dim'),vj,vj.visible?Math.max(vj.dim||0,fallback):0);
   const layout=JSON.stringify(vj);
   if(layout!==sent&&host.room()&&net.send('vj_layout',vj,host.room().round))sent=layout;
   for(const [id,title,sub] of [['dj',show.dj_name,show.dj_subtitle],['track',track.title,track.artist],['notice',show.notice]]){
     const el=$(id),r=slots[id],visible=!!r&&!r.custom&&!!title?.trim();
     if(visible){
       el.dataset.variant=r.variant||'';el.dataset.align=r.align||'left';
       text(el,'strong',title);
       if(id!=='notice')text(el,'small',sub);
       if(id==='track'){
         text(el,'em',Number((track.bpm||120).toFixed(2))+' BPM');
         el.style.setProperty('--pulse',60/(track.bpm||120)+'s');
         $('progress').style.width=100*(track.position||0)+'%';
       }
     }
     place(el,r,visible?1:0);
   }
 }
 host.on('room',(r,old)=>{
   if(r.phase==='STANDBY')slots=standby();
   const result=$('result');result.hidden=r.phase!=='RESULT';
   if(r.phase==='RESULT'){
     const out=r.result;
     if(r.mode==='1p'){
       const p=out.players[r.active_players[0]];
       text(result,'em',out.new_record?'今夜新纪录':'单人结算');
       text(result,'strong',p.score+' 分');
       text(result,'span','存活 '+(p.survived_ms/1000).toFixed(2)+' 秒');
     }else{
       text(result,'em','双人结算');text(result,'strong',out.draw?'平局':out.winner.toUpperCase()+' 获胜');
       text(result,'span','P1   '+out.players.p1.score+'   ·   P2   '+out.players.p2.score);
     }
     if(old?.phase==='PLAYING')playCue(out.new_record?'record':'ko');
   }
   render();
 });
 // Hold the prior layout while the incoming frame measures its slots.
 // Only an actual report without vj, or standby, should restore fullscreen.
 host.on('mount',visible=>{if(!visible)slots=standby()});
 host.on('slots',table=>{slots=table;render()});
 host.on('show',s=>{show=s;render()});host.on('track',t=>{track=t;render()});
 host.on('sfx',playCue);
 net.on('obs_status',s=>{obs=s;render()});
 net.on('connected',()=>sent='');
 addEventListener('resize',fit);fit();net.connect();
})();
