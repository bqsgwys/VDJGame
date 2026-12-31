(() => {
  const net=ArcadeSocket,role=net.role,screen=role==='screen';
  let frame=document.querySelector('#game'),room,track,show,mounted='',ready=false,ended=false;
  let snapshots={},lastSlots,roundStart=0,captured=0;
  const autoDemo=()=>screen&&room.phase==='STANDBY'&&room.auto_demo===true;
  const post=(type,data)=>{if(ready)frame.contentWindow.postMessage({vdjHost:1,type,data},'*')};
  const context=()=>({role,gameId:room.game_id,baseUrl:room.game.base_url,mode:room.mode,
    phase:room.phase,activePlayers:room.active_players,round:room.round});
  const callbacks={};
  const fire=(name,...args)=>callbacks[name]?.(...args);
  function deliver(slot,data,urgent=false){
    if(screen)post('snapshot',{slot,data,urgent});
    else if(room.mode==='2p'&&slot!==role)post('opponent',data);
    fire('snapshot',slot,data);
  }
  function settle(){
    if(ready&&room.phase==='RESULT'&&!ended){ended=true;post('end',room.result)}
  }
  function mount(){
    if(!room||!track||!show)return;
    const visible=autoDemo()||(room.phase!=='STANDBY'&&(screen||room.active_players.includes(role)));
    const url=screen?room.game.screen_url:room.game.play_url;
    const key=visible?[autoDemo()?'auto':room.round,room.seed,url].join('/'):''; // keep the iframe alive during RESULT
    if(mounted===key){
      if(ready){post('context',context());settle()}
      return;
    }
    post('reset',{});
    const next=frame.cloneNode(false);
    ready=false;ended=false;mounted=key;lastSlots=null;
    next.src=visible?url:'about:blank';
    next.hidden=!visible;
    frame.replaceWith(next);frame=next;
    fire('mount',visible);
  }
  addEventListener('message',e=>{
    if(!mounted||e.source!==frame.contentWindow||e.origin!=='null'||e.data?.vdjArcade!==1)return;
    const {type,data}=e.data;
    if(type==='ready'){
      if(ready)return;
      ready=true;post('context',context());
      post('cadence',net.cadence?.()||0);
      const timing=autoDemo()?{autoDemo:true,elapsed_ms:0}:{elapsed_ms:Math.max(0,Math.floor(performance.now()-roundStart))};
      post('start',{seed:room.seed,mode:room.mode,activePlayers:room.active_players,track,showState:show,
        records:room.records,seq:room.claim_seq,resumeSnapshot:snapshots[role],...timing});
      for(const [slot,value] of Object.entries(snapshots))deliver(slot,value);
      if(room.target)post('event',room.target);
      settle();
    }else if(ready&&type==='painted'){
      net.painted?.(data);
    }else if(ready&&screen){
      if(type==='slots'){lastSlots=data;fire('slots',data)}
      if(type==='sfx')fire('sfx',data);
    }else if(ready&&room.phase==='PLAYING'&&(type==='snapshot'||type==='game_event')){
      net.send(type,data,room.round,e.data.priority,type==='snapshot'?++captured:0);
    }
  });
  net.on('cadence',ms=>post('cadence',ms));
  net.on('connected',online=>{
    if(screen||online)return;
    // Drop the offline simulator before accepting input on a replacement
    // socket. Only the server's last accepted state may seed a new frame.
    post('reset',{});
    ready=false;mounted='';room=track=show=null;snapshots={};
    frame.hidden=true;frame.src='about:blank';
  });
  net.on('room_state',(r,packet)=>{
    // Both timestamps originate on the server. Phone clocks may differ by minutes.
    roundStart=performance.now()-Math.max(0,packet.ts-r.started_at);
    if(room?.round!==r.round||room.seed!==r.seed||r.phase==='STANDBY')snapshots={};
    if(!screen&&r.resume_snapshot)snapshots[role]=r.resume_snapshot;
    const previous=room;room=r;
    mount();
    fire('room',r,previous);
    if(screen&&lastSlots&&mounted)fire('slots',lastSlots);
  });
  net.on('vdj_track',data=>{track=data.effective_track;post('track',track);fire('track',track);if(!mounted)mount()});
  net.on('show_state',data=>{show=data;post('show',show);fire('show',show);if(!mounted)mount()});
  net.on('snapshot',(value,msg)=>{
    if(msg.round!==room?.round)return;
    snapshots[msg.from]=value;deliver(msg.from,value,msg.urgent);
  });
  net.on('game_event',(event,msg)=>{
    if(msg.round!==room?.round)return;
    if(event.kind==='seq_spawn'){room.target=event;room.claim_seq=event.seq}
    post('event',{...event,from:event.kind==='seq_spawn'?event.from:msg.from});
  });
  window.FrameHost={on:(key,fn)=>callbacks[key]=fn,room:()=>room};
})();
