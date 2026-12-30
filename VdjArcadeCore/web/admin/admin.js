(() => {
 const $=id=>document.getElementById(id),net=ArcadeSocket;
 let games=[],room,show={},connected=false;
 const value=id=>$(id).value.trim();
 const action=(action,data={})=>net.send('admin_cmd',{action,...data});
 const change=patch=>action('update_show',{show_state:patch});
 const led=(id,on)=>{$(id).classList.toggle('on',!!on);$(id).title=on?'在线':'离线'};
 const set=(id,val)=>{if($(id)!==document.activeElement)$(id).value=val||''};
 const bind=(id,fn)=>$(id).onsubmit=e=>{e.preventDefault();fn()};
 function render(){
   if(!room)return;
   const game=games.find(g=>g.id===room.game_id)||room.game;
   $('games').value=room.game_id;
   const auto=room.auto_demo===true;
   $('phase').textContent=connected?({STANDBY:auto?'AUTO 演示中':'待机',PLAYING:'进行中',RESULT:'结算'})[room.phase]:'连接中';
   $('phase').dataset.phase=room.phase;
   led('p1',connected&&room.online.p1);led('p2',connected&&room.online.p2);
   $('active').textContent=room.active_players.length?'参战 · '+room.active_players.join(' + ').toUpperCase():auto?'真人开局后退出演示':'等待开局';
   const button=$('autoDemo');
   if(button){
     button.hidden=!game.supports_auto;
     button.disabled=!connected||room.phase!=='STANDBY'||!game.supports_auto;
     button.setAttribute('aria-pressed',String(auto));
     button.querySelector('span').textContent=auto?'停止大屏演示':'开启大屏演示';
   }
   $('modes').replaceChildren(...game.supported_modes.map(m=>{
     const b=document.createElement('b');b.textContent=m.toUpperCase();b.dataset.mode=m;return b;
   }));
   for(const [id,mode] of [['start1','1p'],['start2','2p'],['player','1p']])$(id).disabled=!connected||!game.supported_modes.includes(mode);
 }
 net.on('connected',on=>{connected=on;if(!on){
   for(const id of ['p1','p2','vdj','obs'])led(id,false);
   $('obsState').textContent='离线';
 }render()});
 net.on('room_state',r=>{room=r;render()});
 net.on('games_reloaded',catalog=>{
   games=catalog.games;
   $('games').replaceChildren(...games.map(g=>new Option('['+(g.source==='builtin'?'内置':'外部')+'] '+g.name+' · '+g.supported_modes.join(' / ').toUpperCase(),g.id)));
   $('alerts').hidden=!catalog.warnings.length;$('alerts').textContent=catalog.warnings.length;
   $('warnings').replaceChildren(...catalog.warnings.map(w=>{
     const row=document.createElement('p');row.textContent=w.dir+' · '+w.error;return row;
   }));
   if(!catalog.warnings.length)$('warnings').textContent='无告警';
   render();
 });
 net.on('obs_status',s=>{
   led('obs',s.connected&&s.synced);
   $('obsState').textContent=!s.connected?'离线':s.synced?'已对齐':'已连接，等待对齐';
   if(s.connected&&!s.synced)$('obs').title='已连接，正在核对节目场景中的浏览器源和 Spout / Syphon 源';
 });
 net.on('vj_layout',l=>$('layout').textContent=JSON.stringify(l,(key,v)=>typeof v==='number'?Number(v.toFixed(2)):v,2));
 net.on('vdj_track',data=>{
   led('vdj',data.online);
   const t=data.raw_track;
   $('autoTitle').textContent=[t.title,t.artist].filter(Boolean).join(' · ')||'等待曲目';
   $('autoBPM').textContent=t.title?t.bpm+' BPM':'';
   $('source').textContent=(data.mock?'模拟输入':'VDJ 自动')+(show.track_override?.title?'  /  手动覆盖生效':'');
 });
 net.on('show_state',s=>{
   const old=show;show=s;
   for(const [id,key] of [['dj','dj_name'],['subtitle','dj_subtitle'],['notice','notice']])
     if(old[key]!==s[key])set(id,s[key]);
   for(const key of ['title','artist','bpm'])
     if(old.track_override?.[key]!==s.track_override[key])set(key,s.track_override[key]);
   $('preview').checked=s.debug_vj_preview;
   $('lineup').replaceChildren();$('members').replaceChildren();
   (s.dj_lineup||[]).forEach((dj,i)=>{
     const b=document.createElement('button');b.textContent=dj.name;
     b.setAttribute('aria-pressed',s.dj_name===dj.name&&s.dj_subtitle===dj.subtitle);
     b.onclick=()=>{set('dj',dj.name);set('subtitle',dj.subtitle);change({dj_name:dj.name,dj_subtitle:dj.subtitle})};
     $('lineup').append(b);
     const row=document.createElement('div'),del=document.createElement('button');
     row.className='row';row.textContent=[dj.name,dj.subtitle].filter(Boolean).join(' · ');
     del.textContent='移除';del.className='link';del.onclick=()=>change({dj_lineup:s.dj_lineup.filter((_,n)=>n!==i)});
     row.append(del);$('members').append(row);
   });
 });
 net.on('ack',({action})=>{
   const tip={refresh_obs_screen:'已请求刷新 OBS 浏览器源',send_vdj:'测试指令已发出',reload_games:'正在重新扫描游戏目录',update_show:'演出信息已更新',clear_records:'今夜纪录已清空'}[action];
   if(tip)net.toast(tip);
 });
 $('games').onchange=()=>action('select_game',{game_id:value('games')});
 $('start1').onclick=()=>action('start_1p',{player:value('player')});
 $('start2').onclick=()=>action('start_2p');
 $('autoDemo')?.addEventListener('click',()=>action('auto_demo',{enabled:!room.auto_demo,game_id:room.game_id}));
 for(const [id,cmd] of [['standby','standby'],['reload','reload_games'],['refresh','refresh_obs_screen']])$(id).onclick=()=>action(cmd);
 $('preview').onchange=()=>action('debug_vj_preview',{enabled:$('preview').checked});
 $('reset').onclick=()=>{if(confirm('清空全部游戏的今夜纪录？'))action('clear_records')};
 $('editList').onclick=()=>$('roster').showModal();
 $('closeList').onclick=()=>$('roster').close();
 bind('addForm',()=>{
   if(!value('memberName'))return;
   change({dj_lineup:[...(show.dj_lineup||[]),{name:value('memberName'),subtitle:value('memberSub')}]});$('addForm').reset();
 });
 bind('djForm',()=>change({dj_name:value('dj'),dj_subtitle:value('subtitle')}));
 bind('noticeForm',()=>change({notice:value('notice')}));
 bind('trackForm',()=>change({track_override:{title:value('title'),artist:value('artist'),bpm:value('bpm')}}));
 $('clearDJ').onclick=()=>{$('djForm').reset();change({dj_name:'',dj_subtitle:''})};
 $('clearNotice').onclick=()=>{$('noticeForm').reset();change({notice:''})};
 $('clearTrack').onclick=()=>{$('trackForm').reset();change({track_override:{title:'',artist:'',bpm:''}})};
 bind('mockForm',()=>action('mock_vdj',{track:{title:value('mockTitle'),artist:value('mockArtist'),bpm:value('mockBpm')}}));
 bind('cmdForm',()=>action('send_vdj',{cmd:value('command')}));
 net.connect();
})();
