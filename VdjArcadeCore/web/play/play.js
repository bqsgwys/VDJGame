(() => {
 const net=ArcadeSocket,host=FrameHost,role=net.role,$=id=>document.getElementById(id);
 let connected=false,superseded=false,score=0,track={},show={};
 $('slot').textContent=role.toUpperCase();
 document.body.classList.add(role);
 function song(){
   $('song').textContent=track.title||'等待曲目';
   $('artist').textContent=[show.dj_name,track.artist,track.title&&track.bpm+' BPM'].filter(Boolean).join('  ·  ')||'VDJ ARCADE';
 }
 function render(){
   const r=host.room();
   if(!r){
     $('lobby').hidden=false;$('game').hidden=true;
     $('solo').hidden=$('duo').hidden=true;
     $('gameTitle').textContent=superseded?'此槽位已被接管':'等待连接';
     $('hint').textContent=superseded?'如需重新接管，请刷新页面。':'连接后将恢复当前局。';
     return;
   }
   const playing=r.phase==='PLAYING',active=r.active_players.includes(role);
   $('lobby').hidden=playing&&active&&!superseded;
   $('game').hidden=!$('lobby').hidden;
   $('record').textContent='今夜纪录  '+(r.records[r.game_id]?.best_score??'—');
   const buttons=!playing&&r.allow_player_start&&!superseded;
   $('solo').hidden=!buttons||!r.game.supported_modes.includes('1p');
   $('duo').hidden=!buttons||!r.game.supported_modes.includes('2p');
   $('duo').classList.toggle('on',r.ready[role]);
   $('duo').textContent=r.ready[role]?'已准备 · 取消':'双人准备';
   $('duo').disabled=$('solo').disabled=!connected;
   $('mode').textContent=r.game.supported_modes.join('  /  ').toUpperCase()+'   •   '+(r.game.source==='external'?'CUSTOM':'ARCADE');
   $('gameTitle').textContent=r.game.name;
   let hint=!r.allow_player_start?'等待场控开始':r.ready[role]?'已准备，等待另一位玩家':r.game.description;
   if(playing&&!active){
     $('gameTitle').textContent='当前单人局进行中';
     hint=r.active_players[0].toUpperCase()+'  ·  '+score+' 分';
   }else if(r.phase==='RESULT'){
     const out=r.result;
     hint=r.mode==='1p'?out.players[r.active_players[0]].score+' 分'+(out.new_record?' · 今夜新纪录':''):out.draw?'平局':out.winner.toUpperCase()+' 获胜';
   }
   if(superseded){
     $('gameTitle').textContent='此槽位已被接管';
     hint='如需重新接管，请刷新页面。';
   }
   $('hint').textContent=hint;
 }
 host.on('room',(r,old)=>{if(r.round!==old?.round)score=0;render()});
 host.on('snapshot',(_,data)=>{
   const r=host.room(),next=data.score??0;
   if(!r||r.mode!=='1p'||r.active_players.includes(role)||score===next)return;
   score=next;
   if(r.phase==='PLAYING')$('hint').textContent=r.active_players[0].toUpperCase()+'  ·  '+score+' 分';
 });
 host.on('track',t=>{track=t;song()});host.on('show',s=>{show=s;song()});
 net.on('connected',on=>{connected=on;$('online').textContent=on?'已连接':'重连中';$('online').classList.toggle('on',on);render()});
 net.on('superseded',()=>{superseded=true;$('online').textContent='已断开';$('game').src='about:blank';render()});
 $('solo').onclick=()=>net.send('player_start_1p',{});
 $('duo').onclick=()=>net.send('player_ready',{});
 net.connect();
})();
