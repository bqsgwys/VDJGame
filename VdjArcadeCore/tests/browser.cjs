// Optional black-box UI acceptance test. Requires Chrome and playwright-core on the test machine only.
const {chromium}=require('playwright-core');
const fs=require('node:fs'), path=require('node:path'), net=require('node:net'), dgram=require('node:dgram');
const {spawn}=require('node:child_process');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {setTimeout:delay}=require('node:timers/promises');
const root=path.resolve(__dirname,'..');
const binary=process.platform==='win32'?'game_server.exe':'game_server';
const profile=process.argv.includes('--profile');
const motion=process.argv.includes('--motion');
const uplink=process.argv.find(arg=>arg.startsWith('--uplink='));
const kbps=uplink?Number(uplink.slice(9)):0;
if(uplink)assert(profile&&Number.isFinite(kbps)&&kbps>0,'use --profile --uplink=<kbit/s>');
const executable=process.argv.slice(2).find(arg=>!['--profile','--motion','--jitter',uplink].includes(arg));
const built=executable ? path.resolve(executable) :
 path.join(root,'dist',process.platform==='win32'?'':'native',binary);
fs.accessSync(built,fs.constants.X_OK);
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'Arcade 测试 '));
const out=path.join(root,'tmp');
fs.mkdirSync(out,{recursive:true});
const host='127.0.0.1';
const udp=dgram.createSocket('udp4');
let browser,proc,udpPort;
const errors=[];
const send=data=>udp.send(Buffer.from(JSON.stringify(data)),udpPort,host);
async function run(){
 const probe=net.createServer().listen(0,host);
 await once(probe,'listening');
 const port=probe.address().port;probe.close();
 const rx=dgram.createSocket('udp4');rx.bind(0,host);await once(rx,'listening');
 udpPort=rx.address().port;rx.close();
 udp.bind(0,host);await once(udp,'listening');
 const addr='http://'+host+':'+port;
 fs.copyFileSync(built,path.join(dir,binary));
 for(const name of fs.readFileSync(path.join(root,'scripts/game_files.txt'),'utf8').trim().split(/\r?\n/)){
  const target=path.join(dir,'custom/game',name);
  fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.copyFileSync(path.join(root,'custom/game',name),target);
 }
 fs.mkdirSync(path.join(dir,'custom/game/incomplete'));
 fs.writeFileSync(path.join(dir,'config.json'),JSON.stringify({http:{listen:host+':'+port},
   vdj:{udp_listen:host+':'+udpPort,udp_cmd_target:host+':'+udp.address().port},obs:{enabled:false}}));
 proc=spawn(path.join(dir,binary),[],{windowsHide:true,stdio:['ignore','inherit','inherit']});
 await once(proc,'spawn');
 for(let i=0;i<80;i++){
  if(proc.exitCode!==null)throw Error('Local server exited during startup. Check the host OS and binary architecture.');
  try{if((await fetch(addr+'/api/games')).ok)break}catch{}
  if(i===79)throw Error('Timed out waiting for local game_server');
  await delay(60);
 }
 const chrome=process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'};
 browser=await chromium.launch({...chrome,headless:true,args:['--no-proxy-server']});
 async function open(route,width,height,base=addr){
  const page=await browser.newPage({viewport:{width,height},isMobile:width<600,hasTouch:width<600});
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>{errors.push(e.message);console.error(route,e.message)});
  page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('404'))console.error(route,m.text())});
  await page.goto(base+route);
  return page;
 }
 if(profile||motion){
  if(motion)await require('./motion.cjs')(open,process.argv.includes('--jitter'));
  else await require('./profile.cjs')(open,port,kbps);
  assert.deepEqual(errors,[]);
  return shutdown();
 }
 const [screen,admin,p1,p2]=await Promise.all([open('/screen',1280,720),open('/admin',390,844),open('/play/p1',390,844),open('/play/p2',390,844)]);
 const shot=(page,name)=>page.screenshot({path:path.join(out,name+'.png'),fullPage:true,omitBackground:true});
 async function pixel(x,y){
  const image=await screen.screenshot({clip:{x,y,width:1,height:1},omitBackground:true});
  return screen.evaluate(async b64=>{
    const img=new Image();img.src='data:image/png;base64,'+b64;await img.decode();
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    ctx.drawImage(img,0,0);return Array.from(ctx.getImageData(0,0,1,1).data);
  },image.toString('base64'));
 }
 const layout=expected=>admin.waitForFunction(expected=>{
  const l=JSON.parse(document.getElementById('layout').textContent);
  return Object.entries(expected).every(([k,v])=>l[k]===v);
 },expected);
 const click=(p,id)=>p.locator('#'+id).click();
 await admin.waitForSelector('#p1.on');await admin.waitForSelector('#p2.on');
 // Round zero is omitted from the outer envelope before the first game.
 await admin.waitForFunction(()=>document.querySelectorAll('.metric.online').length===3);
 assert.equal(await admin.locator('details').getAttribute('open'),null);
 assert.equal(await admin.locator('#alerts').innerText(),'1');
 const columns=()=>admin.evaluate(()=>getComputedStyle(document.querySelector('.layout')).gridTemplateColumns.split(' ').length);
 assert.equal(await columns(),1);
 assert.equal(await admin.locator('body').evaluate(e=>getComputedStyle(e).touchAction),'manipulation');
 assert(await admin.evaluate(()=>document.body.scrollWidth<=innerWidth&&[...document.querySelectorAll('button')].every(b=>parseFloat(getComputedStyle(b).minHeight)>=48)&&[...document.querySelectorAll('input')].every(b=>parseFloat(getComputedStyle(b).fontSize)>=16)));
 await shot(admin,'admin-mobile');await shot(p1,'p1');
 await admin.setViewportSize({width:1250,height:980});assert.equal(await columns(),2);await shot(admin,'admin-desktop');
 await admin.setViewportSize({width:390,height:844});
 const track={type:'track_state',bpm:'155',title:'彩色の夜 🎧',artist:'Test',playing:true,position:.3};
 send(track);
 await admin.waitForSelector('#vdj.on');
 await admin.locator('#lineup button').first().click();
 await admin.fill('#notice','第二轮 · 即将开始');await admin.locator('#noticeForm button').click();
 await screen.waitForFunction(()=>['track','notice','dj'].every(id=>getComputedStyle(document.getElementById(id)).opacity==='1'));
 await shot(screen,'standby');
 assert.equal((await pixel(640,360))[3],0,'standby must be transparent');
 const a=p1.frameLocator('#game'),b=p2.frameLocator('#game'),s=screen.frameLocator('#game');
 const autoDemo=async id=>{
  await click(admin,'autoDemo');
  await admin.locator('#autoDemo[aria-pressed=true]').waitFor();
  await s.getByText('AUTO 演示').waitFor();
  await s.locator('#title').getByText('彩色の夜 🎧').waitFor();
  await layout({fit:'outer',h:1080});
  for(const phone of [p1,p2])assert.equal(await phone.locator('#game').getAttribute('src'),'about:blank');
  assert(await screen.evaluate(()=>{
   const r=FrameHost.room();
   return r.auto_demo&&r.phase==='STANDBY'&&!r.active_players.length&&!r.result;
  }));
  const metric=id==='klotski'?'#combo':'#score';
  await s.locator(metric).filter({hasText:/[1-9]/}).waitFor();
  await screen.waitForFunction(()=>['track','dj'].every(id=>getComputedStyle(document.getElementById(id)).opacity==='0'));
  assert.equal((await pixel(870,470))[3],0,'AUTO must reveal OBS video');
 };
 await autoDemo('match');
 await shot(admin,'admin-auto');await shot(screen,'match-auto');
 await admin.reload();
 await admin.locator('#autoDemo[aria-pressed=true]').waitFor();
 await screen.reload();await s.getByText('AUTO 演示').waitFor();
 await click(admin,'autoDemo');
 await screen.waitForFunction(()=>!FrameHost.room()?.auto_demo&&document.getElementById('game').hidden);
 await layout({x:0,y:0,w:1920,h:1080,fit:'inner'});
 assert.equal(await screen.locator('#game').getAttribute('src'),'about:blank');
 send(track);
 await admin.waitForSelector('#vdj.on');
 await admin.fill('#title','手动覆盖');await admin.locator('#trackForm button').click();
 await screen.waitForFunction(()=>document.querySelector('#track strong').textContent==='手动覆盖');
 await click(admin,'clearTrack');
 await screen.waitForFunction(()=>document.querySelector('#track strong').textContent==='彩色の夜 🎧');
 await admin.locator('summary').click();await admin.locator('#preview').check();
 await admin.fill('#command','set test 1');
 const cmd=once(udp,'message',{signal:AbortSignal.timeout(3000)});
 await admin.locator('#cmdForm button').click();
 assert.equal(JSON.parse((await cmd)[0]).cmd,'set test 1');
 await click(admin,'refresh');await click(admin,'reload');
 // The featured game is an untimed solo round. Only the phone produces moves.
 assert.equal(await admin.inputValue('#games'),'aniso_match');
 assert(await admin.locator('#start2').isDisabled());
 await screen.evaluate(()=>FrameHost.on('snapshot',(slot,state)=>{window.latest={slot,...state}}));
 // Simulate losing the connection after the final snapshot arrived, before
 // the finish event. A reload must submit the original time and score.
 async function recoverFinish(phone,frame,afterSnapshot){
  await phone.evaluate(()=>{
   const send=ArcadeSocket.send;
   ArcadeSocket.send=function(type,data,...args){
    if(type==='game_event'&&data.kind==='finish')return true;
    return send.call(this,type,data,...args);
   };
  });
  await frame.locator('#finish').tap();
  await screen.waitForFunction(()=>window.latest?.ending&&!window.latest.pending);
  const {score,survived_ms,slot}=await screen.evaluate(()=>window.latest);
  if(afterSnapshot)await afterSnapshot();
  await delay(200);
  await phone.reload();
  await screen.waitForSelector('#result');
  const result=await screen.evaluate(slot=>FrameHost.room().result.players[slot],slot);
  assert.equal(result.survived_ms,survived_ms,'reconnect extended the completed game');
  assert.equal(result.score,score);
 }
 await click(p1,'solo');
 await a.locator('#finish:enabled').waitFor();
 await s.locator('#title').getByText('彩色の夜 🎧').waitFor();
 await s.getByText('155 BPM').waitFor();
 await s.locator('#name').getByText(/DJ SAMPLE/).first().waitFor();
 await layout({fit:'outer',h:1080});
 await screen.waitForFunction(()=>getComputedStyle(document.getElementById('notice')).opacity==='1');
 assert.equal(await p2.locator('#game').getAttribute('src'),'about:blank');
 await screen.waitForFunction(()=>window.latest?.cells?.length===60);
 // Check the actual sheet in the opaque game frame. Both ends could
 // otherwise fall back to symbols and still produce identical canvases.
 const changedColors=frame=>frame.locator('#board').evaluate(async()=>{
  const {matchPieces,pieces}=await import('./candy.js');
  return (await matchPieces()).map((tile,i)=>tile.toDataURL()!==pieces[i].toDataURL());
 });
 for(const frame of [a,s])assert.deepEqual(await changedColors(frame),Array(6).fill(true));
 await delay(1200);
 assert.equal(await screen.evaluate(()=>window.latest.score),0,'no autoplay in a live room');
 await shot(p1,'match-phone');await shot(screen,'match-screen');
 for(const [width,height] of [[320,568],[844,390],[390,844]]){
  await p1.setViewportSize({width,height});
  await p1.waitForFunction(([w,h])=>innerWidth===w&&innerHeight===h,[width,height]);
  for(const id of ['#board','#finish']){
   const r=await a.locator(id).boundingBox();
   assert(r.y>=0&&r.x>=0&&r.y+r.height<=height&&r.x+r.width<=width,
    id+' outside '+width+' × '+height+': '+JSON.stringify(r));
  }
  if(width!==390)await shot(p1,'match-'+width);
 }
 const tile=async(frame,i)=>{
  const r=await frame.locator('#board').boundingBox();
  return {x:r.x+r.width*(i%6+.5)/6,y:r.y+r.height*(Math.floor(i/6)+.5)/10};
 };
 const tapTile=async(page,frame,i)=>{
  const {x,y}=await tile(frame,i);
  await page.touchscreen.tap(x,y);
 };
 await tapTile(p1,a,14);await tapTile(p1,a,14);
 await screen.waitForFunction(()=>window.latest.score>=90);
 await p1.reload(); // Recover a bomb wave even when the board is still falling.
 await a.locator('#finish:enabled').waitFor();
 await screen.waitForFunction(()=>!window.latest.pending&&window.latest.score>=90);
 const score=await screen.evaluate(()=>window.latest.score);
 await p2.getByText('P1 · '+score+' 分').waitFor();
 const canvas=frame=>frame.locator('#board').evaluate(e=>e.toDataURL());
 assert.equal(await canvas(a)===await canvas(s),true,'settled canvases differ');
 await recoverFinish(p1,a);
 assert.equal(await screen.locator('#result strong').innerText(),score+' 分');
 await click(admin,'standby');
 await click(p2,'solo');
 await b.locator('#finish:enabled').waitFor();
 await s.getByText('P2 · PLAY').waitFor();
 await admin.locator('#preview').uncheck();
 await screen.waitForFunction(()=>getComputedStyle(document.getElementById('preview')).opacity==='0');
 assert.equal((await pixel(870,470))[3],0,'live match must reveal OBS video');
 const from=await tile(b,46),to=await tile(b,47);
 await p2.mouse.move(from.x,from.y);await p2.mouse.down();
 await p2.mouse.move(to.x,to.y,{steps:4});await p2.mouse.up();
 await b.locator('#finish').tap(); // Finish during the swap, after all cascades.
 await screen.waitForSelector('#result');
 const final=await screen.evaluate(()=>window.latest);
 assert(final.slot==='p2'&&final.score>0&&!final.pending);
 assert.equal(await screen.locator('#result strong').innerText(),final.score+' 分');
 await click(admin,'standby');
 const demo=await open('/custom/game/aniso_match/screen.html',1280,720);
 await demo.getByText('AUTO 演示').waitFor();
 await demo.waitForFunction(()=>Number(document.getElementById('score').textContent)>0);
 await shot(demo,'match-demo');await demo.close();
 // All three ANISO games share the on-air strip. The screen must never play
 // its offline demo in a live room, even while waiting for the first input.
 async function startGame(id,title,phone,frame,sp=false){
  await admin.selectOption('#games','aniso_'+id);
  await phone.getByText(title,{exact:true}).waitFor();
  assert(await admin.locator('#start2').isDisabled());
  await autoDemo(id);
  await shot(screen,id+'-auto');
  await click(phone,'solo');
  await frame.locator('#finish:enabled').waitFor();
  await s.getByText((phone===p1?'P1':'P2')+' · PLAY').waitFor();
  await admin.locator('#autoDemo[aria-pressed=false]:disabled').waitFor();
  assert.equal(await s.getByText('AUTO 演示').count(),0);
  await layout({fit:'outer',h:1080});
  assert.equal(await (phone===p1?p2:p1).locator('#game').getAttribute('src'),'about:blank');
  // The standby lower thirds fade out while moving to the game's slots.
  await screen.waitForFunction(()=>['track','dj'].every(id=>getComputedStyle(document.getElementById(id)).opacity==='0'));
  assert.equal((await pixel(870,470))[3],0,'OBS region must be transparent');
  if(!sp&&id!=='klotski'){
   for(const pane of [frame,s])await pane.locator('#mascot img').evaluate(img=>img.decode());
  }
  for(const [width,height] of [[320,568],[844,390],[390,844]]){
   await phone.setViewportSize({width,height});
   await phone.waitForFunction(([w,h])=>innerWidth===w&&innerHeight===h,[width,height]);
   // Mobile emulation resizes the parent before the sandboxed board.
   await frame.locator('body').evaluate(async(el,[w,h])=>{
    for(let t=0;t<30&&(innerWidth!==w||innerHeight!==h);t++)
     await new Promise(requestAnimationFrame);
    if(innerWidth!==w||innerHeight!==h)throw Error('game viewport did not resize');
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
   },[width,height]);
   const clipped=await frame.locator('body').evaluate(el=>[...el.querySelectorAll('button,#board,header')].filter(b=>{
    const r=b.getBoundingClientRect();
    return r.left<0||r.top<0||r.right>innerWidth||r.bottom>innerHeight;
   }).map(b=>b.id));
   if(sp&&width!==390)await shot(phone,id+'-'+width);
   assert.deepEqual(clipped,[],id+' clipped on '+width+' × '+height);
  }
  await shot(phone,id+'-phone');await shot(screen,id+'-screen');
  if(sp)return;
  assert.equal(await canvas(frame)===await canvas(s),true,id+' opening boards differ');
  if(id==='blocks')assert.equal(
   await frame.locator('#next').evaluate(el=>el.toDataURL())===await s.locator('#next').evaluate(el=>el.toDataURL()),
   true,'NEXT previews differ');
 }
 // Sample the opaque interiors of the opening food, falling piece and stack.
 // The transparent corners contain the grid and Snake's colored halos.
 async function checkCandies(frame,expected){
  const mismatch=await frame.locator('#board').evaluate(async(board,expected)=>{
   const {cols}=await import('./engine.js');
   const {matchPieces}=await import('../aniso_match/candy.js');
   const unit=board.width/cols, inset=unit/8, side=unit-2*inset;
   const tiles=await matchPieces(unit,{goldStar:true});
   const actual=board.getContext('2d');
   for(const [x,y,color] of expected){
    const ref=tiles[color].getContext('2d').getImageData(inset,inset,side,side).data;
    const cell=actual.getImageData(x*unit+inset,y*unit+inset,side,side).data;
    const mean=ref.reduce((sum,v,i)=>sum+Math.abs(v-cell[i]),0)/(side*side*3);
    if(mean>4)return {x,y,color,mean};
   }
   return null;
  },expected);
  assert.deepEqual(mismatch,null,'unexpected character tile');
 }
 async function swipe(phone,frame,x,y,dx,dy){
  const r=await frame.locator('#board').boundingBox();
  await phone.mouse.move(r.x+r.width*x,r.y+r.height*y);await phone.mouse.down();
  await phone.mouse.move(r.x+r.width*(x+dx),r.y+r.height*(y+dy),{steps:5});await phone.mouse.up();
 }
 await startGame('snake','星糖贪吃蛇',p1,a);
 await screen.waitForFunction(()=>window.latest.snake?.length===7&&window.latest.ready);
 await checkCandies(a,[[8,8,1],[3,3,3],[9,14,2]]);
 await swipe(p1,a,.3,.5,.2,0);
 await screen.waitForFunction(()=>window.latest.score>=10);
 await p1.reload();
 await a.getByText('继续',{exact:true}).waitFor();
 await screen.waitForFunction(()=>window.latest.paused&&window.latest.score>=10);
 const head=await screen.evaluate(()=>window.latest.snake[0]);
 await delay(380);
 assert.equal(await screen.evaluate(()=>window.latest.snake[0]),head);
 await a.locator('#pause').tap();
 await screen.waitForSelector('#result');
 assert.equal(await screen.evaluate(()=>window.latest.end),'wall');
 await click(admin,'standby');
 // A queued turn must reach the host without cutting short the head's slide.
 await click(p1,'solo');
 await a.locator('#pause:enabled').click();
 await screen.waitForFunction(()=>window.latest.snake?.[0]===102);
 await a.locator('#board').evaluate(board=>{
  const g=board.getContext('2d'),clear=g.clearRect;
  let paints=0;
  g.clearRect=function(...args){paints++;return clear.apply(this,args)};
  dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp'}));
  g.clearRect=clear;
  if(paints)throw Error('queued direction interrupted the head animation');
 });
 await screen.waitForFunction(()=>window.latest.dir===-12);
 await a.locator('#finish').click();await screen.waitForSelector('#result');
 await click(admin,'standby');

 await startGame('blocks','星糖落块',p2,b);
 await screen.waitForFunction(()=>window.latest.grid?.length===112&&window.latest.ready);
 await checkCandies(b,[[3,0,0],[4,0,2],[3,1,4],[0,12,1],[1,11,3],[7,13,5]]);
 await b.locator('#board').tap();
 await screen.waitForFunction(()=>window.latest.piece[0]==='51');
 await b.locator('#left').tap();
 await screen.waitForFunction(()=>window.latest.x===2);
 await b.locator('#right').tap();
 await screen.waitForFunction(()=>window.latest.x===3);
 // Crossing three columns in one pointermove must publish one board.
 const blockBoard=b.locator('#board'),bounds=await blockBoard.boundingBox();
 await blockBoard.evaluate(()=>{
  window.columns=[];
  const send=VdjArcade.sendSnapshot;
  VdjArcade.sendSnapshot=s=>{columns.push(s.x);send(s)};
 });
 for(const [from,to,x] of [[.35,.65,6],[.65,.35,3]]){
  await p2.mouse.move(bounds.x+from*bounds.width,bounds.y+.3*bounds.height);
  await p2.mouse.down();
  await p2.mouse.move(bounds.x+to*bounds.width,bounds.y+.3*bounds.height);
  await p2.mouse.up();
  await screen.waitForFunction(x=>window.latest.x===x,x);
 }
 assert.deepEqual(await blockBoard.evaluate(()=>columns.filter((v,i)=>!i||columns[i-1]!==v).slice(-2)),[6,3]);
 await swipe(p2,b,.6,.3,0,.3);
 await screen.waitForFunction(()=>window.latest.lines===2&&window.latest.score===465);
 await b.locator('#pause').tap();
 await screen.waitForFunction(()=>window.latest.paused);
 const grid=await screen.evaluate(()=>window.latest.grid);
 await p2.reload();
 await b.getByText('继续',{exact:true}).waitFor();
 assert.deepEqual(await screen.evaluate(()=>window.latest.grid),grid);
 assert.equal(await canvas(b)===await canvas(s),true,'resumed block boards differ');
 await b.locator('#finish').tap();await screen.waitForSelector('#result');
 assert.equal(await screen.locator('#result strong').innerText(),'465 分');
 await click(admin,'standby');

 await startGame('klotski','星糖华容道',p1,a);
 assert.equal(await a.locator('img[src*="host.png"],#hint').count(),0);
 await a.locator('#mascot img[alt="米歇尔"]').waitFor();
 // Compare the artwork at its starting positions, including Eve and Yukina.
 const checkArt=async frame=>frame.locator('#board').evaluate(async board=>{
  const layout=[['michelle',1,0,2,2],['nyamu',0,0,1,2],['moca',3,0,1,2],
   ['arisa',0,2,1,2],['yukina',1,2,2,1],['eve',3,2,1,2],['saya',1,3,1,1],
   ['box',2,3,1,1],['otae',0,4,1,1],['tsukushi',3,4,1,1]];
  const ref=document.createElement('canvas');
  ref.width=board.width;ref.height=board.height;
  const g=ref.getContext('2d',{willReadFrequently:true}),actual=board.getContext('2d');
  g.scale(board.width/4,board.height/5);
  for(const [name,x,y,w,h] of layout){
   const img=new Image();img.crossOrigin='anonymous';img.src='assets/'+name+'.webp';
   await img.decode();g.drawImage(img,x+.017,y+.021,w-.034,h-.042);
   const rect=[(x+.1)*board.width/4,(y+.1)*board.height/5,(w-.2)*board.width/4,(h-.2)*board.height/5];
   const pixels=actual.getImageData(...rect).data,expected=g.getImageData(...rect).data;
   // GPU and CPU sampling can disagree at hard outlines. Compare the
   // average RGB error across the artwork instead of one edge pixel.
   const mean=pixels.reduce((sum,v,i)=>sum+Math.abs(v-expected[i]),0)/(pixels.length*.75);
   if(mean>4)return {name,mean};
  }
  return null;
 });
 for(const pane of [a,s])assert.equal(await checkArt(pane),null,'unexpected Klotski tile');
 await swipe(p1,a,.125,.9,.25,0);
 await screen.waitForFunction(()=>window.latest.blocks?.[8]===17&&window.latest.moves===1);
 await p1.reload();
 await a.locator('#undo:enabled').waitFor();
 await a.locator('#undo').tap();
 await screen.waitForFunction(()=>window.latest.blocks[8]===16&&window.latest.moves===0);
 await swipe(p1,a,.875,.9,-.25,0);
 await screen.waitForFunction(()=>window.latest.blocks[9]===18);
 await a.locator('#reset').tap();
 await screen.waitForFunction(()=>window.latest.blocks[9]===19&&window.latest.moves===0);
 await a.locator('#finish').tap();await screen.waitForSelector('#result');
 assert.equal(await screen.locator('#result strong').innerText(),'0 分');
 await click(admin,'standby');
 for(const id of ['snake','blocks','klotski']){
  const preview=await open('/custom/game/aniso_'+id+'/screen.html',1280,720);
  await preview.getByText('AUTO 演示').waitFor();
  await preview.waitForFunction(id=>Number(document.getElementById(id==='klotski'?'combo':'score').textContent)>0,id);
  await shot(preview,id+'-demo');await preview.close();
 }
 async function orbitSongs(phone,frame){
  const song={...track,title:'Test A',deck:'master',bpm:120,filepath:'mix-a'};
  const dropBoards=()=>phone.evaluate(()=>{
   const send=ArcadeSocket.send;
   ArcadeSocket.send=(type,...args)=>type==='snapshot'||send(type,...args);
  });
  send(song);
  await screen.waitForFunction(()=>window.latest.ready&&window.latest.bpm===120);
  // Press D at the first note using the phone's own beat clock. No injected score.
  async function scoreAndPause(){
   await frame.locator('#board').evaluate(()=>{
    const send=VdjArcade.sendSnapshot;
    VdjArcade.sendSnapshot=(state,priority)=>{
     send(state,priority);
     if(state.beat<1.88)return;
     VdjArcade.sendSnapshot=send;
     for(const type of ['keydown','keyup'])dispatchEvent(new KeyboardEvent(type,{code:'KeyD'}));
    };
   });
   await frame.locator('#pause').tap();
   await screen.waitForFunction(()=>window.latest.score>0&&!window.latest.paused);
   await frame.locator('#pause').tap();
   await screen.waitForFunction(()=>window.latest.paused);
   return screen.evaluate(()=>window.latest);
  }
  const hit=await scoreAndPause();
  send({...song,bpm:135,playing:false});
  await screen.waitForFunction(()=>window.latest.bpm===135&&window.latest.transportPaused);
  assert.equal(await screen.evaluate(()=>window.latest.score),hit.score);
  assert.equal(await screen.evaluate(()=>window.latest.beat),hit.beat);
  // The deck changed tempo while the server still held a slower board.
  await dropBoards();
  send({...song,bpm:150});
  await s.getByText('150 BPM').waitFor();
  await phone.reload();
  await frame.getByText('继续',{exact:true}).waitFor();
  await screen.waitForFunction(()=>window.latest.bpm===150&&!window.latest.transportPaused);
  assert.equal(await screen.evaluate(()=>window.latest.score),hit.score);
  assert.equal(await screen.evaluate(()=>window.latest.beat),hit.beat);
  send({...song,title:'Test B',bpm:165,playing:false});
  await screen.waitForFunction(()=>window.latest.bpm===165&&window.latest.paused&&window.latest.score===0);
  for(const pane of [frame,s])await pane.locator('#score').getByText('000000').waitFor();
  await phone.reload();
  await frame.getByText('继续',{exact:true}).waitFor();
  assert.equal(await frame.locator('#score').textContent(),'000000');
  assert.equal(await screen.evaluate(()=>window.latest.beat),0);

  send(song);
  await screen.waitForFunction(()=>window.latest.bpm===120&&!window.latest.transportPaused);
  const prior=await scoreAndPause();
  // Hold the server's last good board across two missed track changes.
  await dropBoards();
  send({...song,title:'Test B'});
  await s.locator('#title').getByText('Test B').waitFor();
  await s.locator('#score').getByText('000000').waitFor();
  send(song);
  await s.locator('#title').getByText('Test A').waitFor();
  assert.equal(await screen.evaluate(()=>window.latest.score),prior.score);
  await phone.reload();
  await frame.getByText('继续',{exact:true}).waitFor();
  await screen.waitForFunction(key=>window.latest.songKey!==key&&window.latest.paused,prior.songKey);
  assert.deepEqual(await screen.evaluate(()=>[latest.score,latest.beat,latest.combo,latest.best]),[0,0,0,0]);
  await scoreAndPause();
  await recoverFinish(phone,frame,async()=>{
   send(track);
   await s.locator('#title').getByText(track.title).waitFor();
  });
 }
 for(const [id,title,button,field] of [
   ['tide','潮汐战线','KeyC','t'],['edge','夜港突围','Space','clock'],['orbit','星轨速递','KeyD','beat']
 ]){
  const [phone,frame]=id==='edge'?[p2,b]:[p1,a];
  await startGame(id,title,phone,frame,true);
  await screen.waitForFunction(id=>window.latest?.game==='aniso_'+id&&window.latest.ready,id);
  await frame.locator('#'+button).tap();
  await screen.waitForFunction(k=>!window.latest.ready&&window.latest[k]>.2,field);
  if(id==='tide'){
   assert(await screen.evaluate(()=>window.latest.filtered));
   assert(await screen.evaluate(()=>latest.ids.length===latest.en.length+latest.loot.length&&
     new Set(latest.ids).size===latest.ids.length&&latest.ids.every(Number.isSafeInteger)));
   await admin.waitForFunction(()=>document.querySelector('#perf-screen.online')&&
     document.querySelector('#perf-p1.online')&&document.querySelector('#lag').textContent.includes('ms')&&
     ['p1','screen'].every(k=>Number(document.querySelector('#perf-'+k+' b').textContent)>0)&&
     /增量 [1-9]/.test(document.querySelector('#saved').textContent));
   for(const width of [320,1250]){
    await admin.setViewportSize({width,height:980});
    assert(await admin.evaluate(()=>document.body.scrollWidth<=innerWidth));
    await shot(admin,'monitor-'+width);
   }
   await admin.setViewportSize({width:390,height:844});
   await frame.locator('#board').evaluate(async board=>{
    const {create}=await import('./engine.js');
    const native=window.Worker;
    let bitmaps=0;
    try{
     for(const threaded of [true,false]){
      window.Worker=threaded?class extends native{
       constructor(...args){
        super(...args);
        this.addEventListener('message',e=>{if(e.data instanceof ImageBitmap)bitmaps++});
       }
      }:undefined;
      const scene=document.createElement('canvas'),test=await create(board.cloneNode(),scene);
      const state=test.snapshot();
      try{
       test.press('KeyJ');test.release('KeyJ');
       if(test.tick(0)!==false)throw Error('priority consumed before the first step');
       test.tick(.016);
       if(!test.snapshot().shots.length)throw Error('shot tap between frames lost');
       test.restore({...test.snapshot(),power:100});
       test.press('KeyK');test.release('KeyK');test.tick(.016);
       if(!test.snapshot().blast)throw Error('burst tap between frames lost');
       test.restore({...state,shots:[],fire:0});
       test.press('KeyJ');test.clear();test.tick(.016);
       if(test.snapshot().shots.length)throw Error('cleared tap fired after pause');
       for(const effect of [0,1,2]){
        const before=bitmaps;
        test.restore({...state,t:.5,begin:0,effect});
        test.draw();
        for(let i=0;threaded&&bitmaps===before&&i<100;i++)await new Promise(r=>setTimeout(r,20));
        if(threaded&&bitmaps===before)throw Error('missing worker effect '+effect);
        const data=scene.getContext('2d').getImageData(0,0,scene.width,scene.height).data;
        let visible=false;
        for(let i=3;i<data.length;i+=100)if(data[i]){visible=true;break}
        if(!visible)throw Error('empty special effect '+effect);
       }
      }finally{test.dispose()}
     }
    }finally{window.Worker=native}
   });
  }
  if(id==='edge'){
   await frame.locator('#board').evaluate(async board=>{
    const {create}=await import('./engine.js');
    const {encode,decode}=await import('../aniso_match/stream.js');
    const test=await create(board.cloneNode());
    const start=test.snapshot(),ground=start.H.y;
    start.H.air=1;
    start.H.y-=.5;
    test.restore(start);
    test.press('KeyK');test.tick(.009);
    const packed=encode({game:'aniso_edge',...test.snapshot()});
    const landing=decode(JSON.parse(JSON.stringify(packed)));
    if(landing.H.act.id!==9||landing.H.act.drop!==.085)throw Error('expected a rounded dive');
    landing.H.act.age=.085;
    test.project(landing,0);
    if(landing.H.y!==ground||landing.H.air)throw Error('invalid hero position at dive landing');
   });
  }
  if(id==='orbit')assert.equal(await screen.evaluate(()=>window.latest.bpm),155);
  await phone.keyboard.down('KeyJ');await delay(650);await phone.keyboard.up('KeyJ');
  await shot(screen,id+'-live');
  await frame.locator('#pause').tap();
  await screen.waitForFunction(()=>window.latest.paused);
  const before=await screen.evaluate(k=>window.latest[k],field);
  await phone.reload();
  await frame.getByText('继续',{exact:true}).waitFor();
  await s.getByText('已暂停',{exact:true}).waitFor();
  assert.equal(await screen.evaluate(k=>window.latest[k],field),before);
  await frame.locator('#pause').tap();
  await screen.waitForFunction(([k,n])=>window.latest[k]>n,[field,before]);
  if(id==='tide')await recoverFinish(phone,frame);
  else {await frame.locator('#finish').tap();await screen.waitForSelector('#result');}
  assert.equal(await screen.locator('#result strong').innerText(),(await screen.evaluate(()=>window.latest.score))+' 分');
  await click(admin,'standby');
 }
 await click(p1,'solo');
 await a.locator('#finish:enabled').waitFor();
 await screen.waitForFunction(()=>window.latest?.game==='aniso_orbit'&&window.latest.ready);
 await orbitSongs(p1,a);
 await click(admin,'standby');
 await admin.locator('#preview').check();
 await admin.selectOption('#games','diag_arcade');
 await p1.getByText('脉冲联调',{exact:true}).waitFor();
 // Admin and phone receive selection changes over independent sockets.
 await admin.locator('#autoDemo').waitFor({state:'hidden'});
 await click(p1,'solo');
 await a.locator('#add').click();await s.getByText('10',{exact:true}).waitFor();
 assert.equal(await p2.locator('#game').getAttribute('src'),'about:blank');
 await p2.getByText('P1 · 10 分').waitFor();
 await screen.waitForFunction(()=>getComputedStyle(document.getElementById('notice')).opacity==='0');
 await layout({fit:'inner',x:650});
 await screen.waitForFunction(()=>getComputedStyle(document.getElementById('preview')).opacity==='1');
 const preview=await pixel(565,285);
 assert(preview[3]===255&&Math.max(...preview.slice(0,3))-Math.min(...preview.slice(0,3))>10,'iframe must reveal preview: '+preview);
 await shot(screen,'single');await shot(p2,'spectator');
 const slot=s.locator('[data-slot=vj]');
 await slot.evaluate(e=>{e.style.width='432px';e.dataset.fit='stretch';e.dataset.blur='true';e.dataset.dim='0.25'});
 await layout({w:432,fit:'stretch',dim:.25,blur:true});
 await screen.waitForFunction(()=>document.getElementById('dim').style.opacity==='0.42');
 await slot.evaluate(e=>e.remove());
 await layout({w:1920,h:1080,x:0,y:0,fit:'inner',blur:false,dim:0,visible:true});
 await a.locator('#ko').click();await screen.waitForSelector('#result');
 assert(!/获胜|平局/.test(await screen.locator('#result').innerText()));
 await click(admin,'standby');await click(p1,'duo');await click(p2,'duo');
 await b.locator('#add').click();await a.locator('#opponent').getByText('对手 10').waitFor();
 await a.locator('#attack').click();await b.locator('#claim').click();
 await s.locator('#target').getByText('1',{exact:true}).waitFor();
 await layout({fit:'outer',x:500});
 await screen.waitForFunction(()=>getComputedStyle(document.getElementById('notice')).opacity==='1');
 await delay(400);await shot(screen,'dual');await shot(p1,'controller');
 await Promise.all([a.locator('#ko').click(),b.locator('#ko').click()]);
 await screen.getByText('平局',{exact:true}).waitFor();
 await click(admin,'standby');
 await admin.selectOption('#games','sample_tap');
 await p2.getByText('极速连点',{exact:true}).waitFor();
 // P2 and admin consume independent WebSockets; wait for both updates.
 await admin.locator('#start2:disabled').waitFor();
 assert(await admin.locator('#start2').isDisabled());
 await click(p2,'solo');
 await b.locator('button').tap();await b.locator('button').tap();
 await layout({w:1920,h:820,fit:'outer'});
 await s.locator('strong').getByText('2',{exact:true}).waitFor();
 await screen.waitForFunction(()=>getComputedStyle(document.getElementById('track')).opacity==='0');
 assert(await s.locator('img').evaluate(el=>el.naturalWidth>0));
 await s.getByText('彩色の夜 🎧').waitFor();await delay(350);
 await shot(screen,'external');await shot(p2,'tap');
 await admin.locator('#preview').uncheck();
 await screen.waitForFunction(()=>getComputedStyle(document.getElementById('preview')).opacity==='0');
 const overlay=await pixel(640,360);
 assert(overlay[3]>=23&&overlay[3]<=28,'10% dim over transparent VJ slot: '+overlay);
 await p2.reload();
 await b.locator('strong').getByText('2',{exact:true}).waitFor();
 await screen.waitForSelector('#result',{timeout:17500});
 assert((await screen.locator('#result').innerText()).includes('2 分'));
 await click(admin,'standby');
 const fresh=await open('/play/p1',375,812);
 await p1.getByText('此槽位已被接管').waitFor();
 await fresh.waitForSelector('#online.on');
 await delay(900);
 assert.equal(await p1.locator('#online').innerText(),'已断开');
 assert.deepEqual(errors,[]);
 await shutdown();
}
async function shutdown(){
 const exit=once(proc,'exit');const start=performance.now();send({type:'vdj_shutdown'});
 const [code]=await exit;
 const elapsed=performance.now()-start;
 assert.equal(code,0);assert(elapsed<1000);
 console.log('Browser acceptance passed, shutdown '+elapsed.toFixed(1)+'ms');
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{
 if(browser)await browser.close();
 if(proc?.pid&&proc.exitCode===null){send({type:'vdj_shutdown'});await delay(950);if(proc.exitCode===null)proc.kill()}
 udp.close();
 if(path.dirname(dir)===require('node:os').tmpdir()&&path.basename(dir).startsWith('Arcade 测试 '))fs.rmSync(dir,{recursive:true,force:true});
});
