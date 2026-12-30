(() => {
 const $=id=>document.getElementById(id),host=FrameHost,net=ArcadeSocket;
 const full={x:0,y:0,w:1920,h:1080,fit:'inner',blur:false,dim:0,visible:true};
 const demo=new URLSearchParams(location.search).get('demo')==='1';
 const idle=r=>r?.phase==='STANDBY'&&!r.auto_demo;
 let slots={},scale=1,show={},track={},obs={},sent='',painted=false;
 // Measure only when type or slot geometry changes. The deck can send a
 // position update every 200 ms, which should never restart a title animation.
 const lines=new ResizeObserver(entries=>{
   for(const {target:line} of entries)measure(line);
 });
 function measure(line){
   const label=line.firstElementChild;
   const overflow=Math.ceil(label.offsetWidth-line.clientWidth);
   const scroll=overflow>1&&line.clientWidth>0;
   line.classList.toggle('rolling',scroll);
   if(!scroll)return;
   line.style.setProperty('--shift',-overflow+'px');
   line.style.setProperty('--duration',Math.max(5,overflow/74+3)+'s');
 }
 document.querySelectorAll('.line').forEach(line=>lines.observe(line));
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
   if(demo||idle(host.room())){slots=standby();render()}
 }
 function text(el,selector,value){
   const label=el.querySelector(selector);
   value=value||'';
   if(label.textContent===value)return;
   label.textContent=value;
   const line=label.parentElement;
   if(line.classList.contains('line')){
     line.classList.remove('rolling');
     requestAnimationFrame(()=>measure(line));
   }
 }
 function render(){
   const vj=slots.vj||full;
   if(!painted&&show.debug_vj_preview&&vj.visible){
     painted=true;drawRehearsal($('preview').querySelector('canvas'));
   }
   place($('preview'),vj,show.debug_vj_preview&&vj.visible?1:0);
   const fallback=vj.blur&&(!obs.connected||!obs.filter_available)?.42:0;
   place($('dim'),vj,vj.visible?Math.max(vj.dim||0,fallback):0);
   const layout=JSON.stringify(vj);
   if(!demo&&layout!==sent&&host.room()&&net.send('vj_layout',vj,host.room().round))sent=layout;
   const bpm=Number.isFinite(track.bpm)&&track.bpm>0?track.bpm:120;
   $('stage').classList.toggle('running',!!track.playing);
   $('stage').style.setProperty('--pulse',60/Math.min(300,Math.max(40,bpm))+'s');
   for(const [id,title,sub] of [['dj',show.dj_name,show.dj_subtitle],['track',track.title,track.artist],['notice',show.notice]]){
     const el=$(id),r=slots[id],visible=!!r&&!r.custom&&!!title?.trim();
     if(el.getAttribute('aria-hidden')!==String(!visible))el.setAttribute('aria-hidden',String(!visible));
     if(visible){
       if(el.dataset.variant!==(r.variant||''))el.dataset.variant=r.variant||'';
       if(el.dataset.align!==(r.align||'left'))el.dataset.align=r.align||'left';
       text(el,'strong',title);
       if(id!=='notice')text(el,'small',sub);
       if(id==='track'){
         text(el,'em',Number(bpm.toFixed(2))+' BPM');
         $('progress').style.strokeDashoffset=1-Math.min(1,Math.max(0,track.position||0));
       }
     }
     place(el,r,visible?1:0);
   }
 }
 host.on('room',(r,old)=>{
   if(idle(r))slots=standby();
   const result=$('result');result.hidden=r.phase!=='RESULT';
   if(r.phase==='RESULT'){
     const out=r.result;
     result.dataset.kind=r.mode==='1p'?(out.new_record?'record':'solo'):(out.draw?'draw':out.winner);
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
 addEventListener('resize',fit);
 if(demo){
   // Local rehearsal never connects to the room or sends a layout to OBS.
   show={dj_name:'DJ ANKR',dj_subtitle:'MIDNIGHT SET',notice:'下一轮挑战  ·  即将开始',debug_vj_preview:true};
   track={title:'星屑のシグナル',artist:'LUMINA  ×  NOVA',playing:true,bpm:156,position:.68};
 }
 fit();
 if(!demo)net.connect();
})();
