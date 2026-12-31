(() => {
  const offline=parent===window;
  const screen=location.pathname.endsWith('/screen.html')||new URLSearchParams(location.search).get('role')==='screen';
  let ctx={role:screen?'screen':'p1',gameId:location.pathname.split('/').at(-2),
    baseUrl:new URL('./',location.href).pathname,mode:'1p',phase:'PLAYING',activePlayers:['p1']};
  let track={bpm:120},show={},lastMeasure='',started=false,observing=false,raf=0,ready=false;
  const events=new Map();
  function on(event){return fn=>{if (!events.has(event))events.set(event,new Set());events.get(event).add(fn);return ()=>events.get(event).delete(fn)}}
  function fire(event,...args){for(const fn of events.get(event)||[])fn(...args)}
  let interval=0,draws=0,lastDraw,lastReport;
  function presented(){
    if(offline)return;
    const t=document.timeline?.currentTime??performance.now();
    if(lastDraw===t)return;
    if(lastDraw===undefined||t-lastDraw>1000){draws=0;lastDraw=lastReport=t;return}
    draws++;lastDraw=t;
    const elapsed=t-lastReport;
    if(elapsed>=500){send('painted',Math.round(1000*draws/elapsed));draws=0;lastReport=t}
  }
  function send(type,data,priority=false){
    if(!offline)parent.postMessage({vdjArcade:1,type,data,priority},'*');
    else if(type==='game_event'&&data.kind==='finish')fire('end',data);
  }
  function input(type,data,priority){if(ctx.role!=='screen'&&ctx.phase==='PLAYING')send(type,data,priority)}
  const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
  function measure(){
    raf=0;
    if(ctx.role!=='screen'||!innerWidth||!innerHeight)return;
    const slots={};
    for(const el of document.querySelectorAll('[data-slot]')){
      const d=el.dataset,key=d.slot;
      if(!['dj','track','notice','vj'].includes(key)||slots[key])continue;
      const box=el.getBoundingClientRect();
      if(!box.width||!box.height||getComputedStyle(el).visibility==='hidden')continue;
      const x=box.left*1920/innerWidth,y=box.top*1080/innerHeight;
      const rect={x,y,w:box.width*1920/innerWidth,h:box.height*1080/innerHeight};
      if(key==='vj')Object.assign(rect,{fit:['inner','outer','stretch'].includes(d.fit)?d.fit:'inner',
        blur:d.blur==='true',dim:clamp(Number(d.dim)||0,0,1),visible:d.visible!=='false'});
      else Object.assign(rect,{variant:d.variant||'',align:d.align||'left',custom:d.custom==='true'});
      slots[key]=rect;
    }
    const sig=JSON.stringify(slots);
    if(sig!==lastMeasure){lastMeasure=sig;send('slots',slots)}
  }
  function syncSlots(){if(!raf)raf=requestAnimationFrame(measure)}
  function observe(){
    if(observing||ctx.role!=='screen')return;
    observing=true;
    const sizes=new ResizeObserver(syncSlots),tracked=new Set();
    function watch(){
      const next=new Set([document.documentElement,...document.querySelectorAll('[data-slot]')]);
      for(const node of tracked)if(!next.has(node)){sizes.unobserve(node);tracked.delete(node)}
      for(const node of next)if(!tracked.has(node)){sizes.observe(node);tracked.add(node)}
    }
    watch();
    new MutationObserver(changes=>{
      if(changes.some(m=>m.type==='childList'||m.attributeName==='data-slot'))watch();
      syncSlots();
    }).observe(document.documentElement,{attributes:true,childList:true,subtree:true});
    addEventListener('resize',syncSlots);
    document.addEventListener('transitionend',syncSlots);
    document.addEventListener('animationend',syncSlots);
    syncSlots();
  }
  function update(type,data){
    switch(type){
      case 'context':ctx=data;observe();break;
      case 'start':
        if(started)return;
        started=true;track=data.track;show=data.showState;
        fire('start',data);fire('track',track);fire('show',show);syncSlots();break;
      case 'track':track=data;fire('track',data);break;
      case 'show':show=data;fire('show',data);break;
      case 'event':fire('event',data);break;
      case 'cadence':interval=data;break;
      case 'snapshot':fire('snapshot',data.slot,data.data,data.urgent);break;
      case 'opponent':fire('opponent',data);break;
      case 'end':ctx.phase='RESULT';fire('end',data);break;
      case 'reset':if(started){started=false;ctx.phase='STANDBY';fire('reset')}break;
    }
  }
  addEventListener('message',e=>{
    if(!offline&&e.source===parent&&e.data?.vdjHost===1)update(e.data.type,e.data.data);
  });
  // Removing an iframe can discard a queued reset postMessage.
  addEventListener('pagehide',()=>update('reset'));
  window.VdjArcade={
    ready(){
      if(ready)return;ready=true;
      if(offline)queueMicrotask(()=>{update('start',{seed:1,mode:ctx.mode,activePlayers:ctx.activePlayers,track,showState:show,records:{},elapsed_ms:0});observe()});
      else send('ready',{});
    },
    getContext:()=>ctx,getTrack:()=>track,getShowState:()=>show,
    assetUrl(file){
      const path=new URL(file,new URL(ctx.baseUrl,location.href));
      if(path.origin!==location.origin||!path.pathname.startsWith(ctx.baseUrl))throw Error('Asset must be inside game directory');
      return path.pathname+path.search;
    },
    onStart:on('start'),onTrack:on('track'),onShowState:on('show'),onGameEvent:on('event'),
    onEnd:on('end'),onReset:on('reset'),onPlayerSnapshot:on('snapshot'),onOpponentSnapshot:on('opponent'),
    presented,sendInterval:()=>interval,
    sendSnapshot:(data,priority)=>input('snapshot',data,priority),
    sendAttack:data=>{if(ctx.mode==='2p')input('game_event',{...data,kind:'attack'})},
    claimSeq:seq=>input('game_event',{kind:'claim_seq',seq}),
    finish:data=>input('game_event',{...data,kind:'finish'}),
    syncSlots,playSfx:name=>{if(ctx.role==='screen')send('sfx',name)}
  };
})();
