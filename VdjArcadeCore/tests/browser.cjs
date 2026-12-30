// Optional black-box UI acceptance test. Requires Chrome and playwright-core on the test machine only.
const {chromium}=require('playwright-core');
const fs=require('node:fs'), path=require('node:path'), net=require('node:net'), dgram=require('node:dgram');
const {spawn}=require('node:child_process');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {setTimeout:delay}=require('node:timers/promises');
const root=path.resolve(__dirname,'..');
const binary=process.platform==='win32'?'game_server.exe':'game_server';
const built=process.argv[2] ? path.resolve(process.argv[2]) :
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
 fs.cpSync(path.join(root,'custom/game/sample_tap'),path.join(dir,'custom/game/sample_tap'),{recursive:true});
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
 async function open(route,width,height){
  const page=await browser.newPage({viewport:{width,height},isMobile:width<600,hasTouch:width<600});
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>{errors.push(e.message);console.error(route,e.message)});
  page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('404'))console.error(route,m.text())});
  await page.goto(addr+route);
  return page;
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
 assert.equal(await admin.locator('details').getAttribute('open'),null);
 assert.equal(await admin.locator('#alerts').innerText(),'1');
 const columns=()=>admin.evaluate(()=>getComputedStyle(document.querySelector('.layout')).gridTemplateColumns.split(' ').length);
 assert.equal(await columns(),1);
 assert.equal(await admin.locator('body').evaluate(e=>getComputedStyle(e).touchAction),'manipulation');
 assert(await admin.evaluate(()=>document.body.scrollWidth<=innerWidth&&[...document.querySelectorAll('button')].every(b=>parseFloat(getComputedStyle(b).minHeight)>=48)&&[...document.querySelectorAll('input')].every(b=>parseFloat(getComputedStyle(b).fontSize)>=16)));
 await shot(admin,'admin-mobile');await shot(p1,'p1');
 await admin.setViewportSize({width:1250,height:980});assert.equal(await columns(),2);await shot(admin,'admin-desktop');
 await admin.setViewportSize({width:390,height:844});
 send({type:'track_state',bpm:'155',title:'彩色の夜 🎧',artist:'Test',playing:true,position:.3});
 await admin.waitForSelector('#vdj.on');
 await admin.locator('#lineup button').first().click();
 await admin.fill('#notice','第二轮 · 即将开始');await admin.locator('#noticeForm button').click();
 await screen.waitForFunction(()=>['track','notice','dj'].every(id=>getComputedStyle(document.getElementById(id)).opacity==='1'));
 await shot(screen,'standby');
 assert.equal((await pixel(640,360))[3],0,'standby must be transparent');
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
 await click(p1,'solo');
 const a=p1.frameLocator('#game'),b=p2.frameLocator('#game'),s=screen.frameLocator('#game');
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
