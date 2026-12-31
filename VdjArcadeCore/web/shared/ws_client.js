(() => {
  const sinks = new Map();
  const role = location.pathname.split('/').pop();
  // Per document, never shared by storage or copied to a QR link. A deliberate
  // reload creates a new owner. A retry of this document only resumes its own slot.
  const page = role==='p1'||role==='p2'
    ? Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')
    : '';
  const params = new URLSearchParams(location.search);
  const field = role === 'admin' ? 'pin' : 'key';
  let key = params.get(field) || params.get('key') || sessionStorage.getItem('arc-'+role) || '';
  let ws, tries = 0, heartbeat, superseded = false, toastTimer;
  // Under upload pressure, keep only the newest unsent board. Never queue
  // an action behind obsolete frames, or leak a board to another session.
  let pending,flushTimer,link,reportTimer,urgent=false;
  // bufferedAmount cannot see a backlog in the OS or access point. A new
  // server advertises a small window on join; old servers need no ACKs.
  let playingRound=0,flowRound=0,windowSize=0,sent=0,confirmed=0,latestCapture=0;
  function clearPending(){
    clearTimeout(flushTimer);
    pending=flushTimer=null;
    urgent=false;
  }
  function flush(force=false){
    if(!pending)return;
    if(ws?.readyState!==WebSocket.OPEN)return clearPending();
    // Reserve one additional in-flight slot for the latest real input.
    if(!force&&flowRound&&sent-confirmed>=windowSize+(urgent?1:0))return;
    if(!force&&ws.bufferedAmount>0){
      if(!flushTimer)flushTimer=setTimeout(()=>{flushTimer=null;flush()},8);
      return;
    }
    if(flowRound&&pending.round===flowRound)pending.snapshot_seq=++sent;
    if(link)link.send(pending,urgent);
    else ws.send(JSON.stringify(pending));
    clearPending();
  }
  function emit(type, data, raw) {
    for (const fn of sinks.get(type) || []) fn(data,raw);
  }
  function toast(message) {
    let el = document.getElementById('toast');
    if (!el) {
      if (role === 'screen') return;
      el = document.createElement('div');
      el.id = 'toast';
      el.setAttribute('role','status');
      document.body.append(el);
    }
    el.textContent = message;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(()=>el.hidden=true,2600);
  }
  function askKey() {
    let dlg = document.getElementById('access');
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'access';
      dlg.innerHTML = '<form><strong>请输入访问码</strong><input type="password" autocomplete="off" required aria-label="访问码"><button>连接</button></form>';
      document.body.append(dlg);
      dlg.querySelector('form').onsubmit = ev => {
        ev.preventDefault();
        key = dlg.querySelector('input').value;
        sessionStorage.setItem('arc-'+role,key);
        dlg.close();
        tries=0;
        connect();
      };
    }
    dlg.showModal();
  }
  function connect(resume=false) {
    if (superseded) return;
    const url = new URL('/ws',location.href);
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    url.searchParams.set('role',role);
    const stream=window.ArcadeLink&&window.ArcadeCodec;
    if(stream)url.searchParams.set('stream','1');
    if(page){
      url.searchParams.set('page',page);
      url.searchParams.set('score_only','1');
      if(resume)url.searchParams.set('resume','1');
    }
    if (key) url.searchParams.set(field,key);
    const client = ws = new WebSocket(url);
    client.binaryType='arraybuffer';
    link=stream&&window.ArcadeLink(client,role,ms=>emit('cadence',ms));
    clearInterval(reportTimer);
    if(link)reportTimer=setInterval(()=>link.report(sent-confirmed+Number(!!pending)),1000);
    playingRound=flowRound=windowSize=sent=confirmed=0;
    let joined=false;
    client.onopen=()=>{tries=0;emit('connected',true)};
    client.onmessage=ev=>{
      if(client!==ws)return;
      const packet = link?link.read(ev.data):JSON.parse(ev.data);
      if(!packet)return;
      if(packet.type==='snapshot_ack'){
        if(packet.round===flowRound&&packet.data>confirmed&&packet.data<=sent){
          confirmed=packet.data;
          link?.ack(confirmed);
          flush();
        }
        return;
      }
      if(packet.type==='room_state'){
        const state=packet.data;
        link?.room(state,packet.ts);
        if(!joined&&page)windowSize=state.snapshot_window||0;
        playingRound=state.phase==='PLAYING'?state.round:0;
        const live=windowSize&&state.mode==='1p'?playingRound:0;
        if(flowRound!==live){flowRound=live;sent=confirmed=0}
        if(pending&&(state.phase!=='PLAYING'||pending.round!==state.round))clearPending();
      }
      if (packet.type==='room_state'&&!joined) {
        joined=true;
        clearInterval(heartbeat);
        heartbeat=setInterval(()=>api.send('heartbeat',{}),packet.data.heartbeat_ms||1200);
      }
      if (packet.type==='error') toast(packet.data.message);
      emit(packet.type,packet.data,packet);
    };
    client.onclose=async ev=>{
      if (ws!==client) return;
      clearPending();
      clearInterval(heartbeat);
      clearInterval(reportTimer);
      link=null;
      emit('connected',false);
      if (ev.code===4001) {
        superseded=true;
        emit('superseded',true);
        return;
      }
      // A rejected WebSocket handshake hides HTTP status from JS. A plain
      // GET on this same endpoint distinguishes access denial from offline.
      if (!joined && role!=='screen') {
        try {
          const r=await fetch(url.pathname+url.search,{cache:'no-store'});
          if(r.status===403){askKey();return}
        } catch {}
      }
      setTimeout(()=>{if(client===ws)connect(true)},Math.min(8000,350*(2**Math.min(tries++,5)))+Math.random()*150);
    };
  }
  const api=window.ArcadeSocket={
    role,toast,connect,
    on(type,fn){if(!sinks.has(type))sinks.set(type,[]);sinks.get(type).push(fn)},
    cadence:()=>link?.cadence()||0,
    painted:n=>link?.draw(n),
    send(type,data,round=0,priority=false,capture=0){
      if(ws?.readyState!==WebSocket.OPEN){if(type!=='heartbeat')toast('连接中，请稍后再试');return false}
      if(type==='snapshot'){
        if(!data||typeof data!=='object'||Array.isArray(data))return false;
        // Capture order belongs to the host page, not the ACK window. A
        // delayed callback must not replace a newer input or paused board.
        if(capture){
          if(!playingRound||round!==playingRound)return false;
          if(capture<=latestCapture){link?.skip(false);return true}
          latestCapture=capture;
        }
        if(pending)link?.skip();
        urgent=urgent||priority===true;
        pending={type,data,round};
        flush(data.ending||data.paused||data.ready);
        return true;
      }
      if(type==='game_event')flush(true);
      const payload=JSON.stringify({type,data,round});
      if(link)link.write(payload);else ws.send(payload);
      return true;
    }
  };
})();
