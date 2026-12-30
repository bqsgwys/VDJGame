// Local VJ rehearsal plate. Draw once only when a preview is requested.
function drawRehearsal(canvas){
  const g=canvas.getContext('2d',{alpha:false});
  const W=canvas.width,H=canvas.height,pi=Math.PI,tau=2*pi;
  let seed=12498;
  const rnd=()=>((seed=1664525*seed+1013904223>>>0)/4294967296);
  function spot(x,y,r,rgb,power,squash=1){
    g.save();g.translate(x,y);g.scale(1,squash);
    const grad=g.createRadialGradient(0,0,0,0,0,r);
    grad.addColorStop(0,'rgba('+rgb+','+power+')');
    grad.addColorStop(.38,'rgba('+rgb+','+power*.34+')');
    grad.addColorStop(1,'rgba('+rgb+',0)');
    g.fillStyle=grad;g.fillRect(-r,-r,r*2,r*2);g.restore();
  }
  function palette(colors){
    const grad=g.createLinearGradient(0,0,W,0);
    colors.forEach((c,i)=>grad.addColorStop(i/(colors.length-1),c));
    return grad;
  }
  function ring(x,y,r,color,line=1,start=0,end=tau){
    g.beginPath();g.arc(x,y,r,start,end);g.lineWidth=line;g.strokeStyle=color;g.stroke();
  }
  function flare(x,y,r){
    spot(x,y,125*r,'126,149,255',.5);spot(x,y,210*r,'194,223,255',.76,.018);
    spot(x,y,77*r,'116,166,255',.6,.15);spot(x,y,16*r,'245,248,255',1,1.6);
    g.fillStyle='#fcfcff';g.beginPath();g.arc(x,y,3*r,0,tau);g.fill();
  }
  g.fillStyle='#03041b';g.fillRect(0,0,W,H);
  g.globalCompositeOperation='lighter';
  spot(320,500,770,'6,82,156',.8);spot(1560,400,700,'113,12,162',.77);
  spot(1090,680,900,'64,40,235',.63);spot(960,480,485,'103,114,255',.74);
  spot(1520,808,620,'120,8,80',.52);spot(135,365,420,'0,137,192',.8,.55);
  for(let i=0;i<2100;i++){
    const x=W*rnd(),y=H*rnd(),r=rnd()**5*1.8+.4;
    g.fillStyle='rgba(168,186,255,'+(.14+rnd()**2*.65)+')';g.fillRect(x,y,r,r);
    if(i%95===0)spot(x,y,16,'152,158,255',.35);
  }
  const ice=palette(['#0fe4ff','#56fcff','#315fff','#af6dff','#ff44bb','#ff82af']);
  const pearl=palette(['#36aceb','#46e4ff','#c5dfff','#ffedff','#fb6aff','#904eff']);
  const fire=palette(['#297cfd','#7335ff','#6c40ee','#c133f2','#ff2574','#ff5ca0']);
  function silk(n,color,opacity,curve){
    g.strokeStyle=color;
    for(let i=0;i<n;i++){
      const t=i/(n-1);
      g.globalAlpha=opacity*(.45+.55*Math.cos(8*t)**2)*(.6+rnd()*.55);
      g.lineWidth=i%24===0?1.9:.78;
      g.beginPath();curve(t);g.stroke();
    }
    g.globalAlpha=1;
  }
  silk(165,ice,.29,t=>{
    g.moveTo(-80,440-160*t);g.bezierCurveTo(400,5-50*t,540,925-510*t,970,525-120*t);
    g.bezierCurveTo(1480,10+800*t,1390,6-160*t,2000,316+99*t);
  });
  const cx=960,cy=507,R=294;
  spot(cx,cy,R*1.56,'96,76,253',.88);spot(811,269,314,'15,174,247',.88);
  spot(1152,326,268,'224,45,233',.78);
  g.globalCompositeOperation='source-over';
  const orb=g.createRadialGradient(985,578,40,cx,cy,R);
  orb.addColorStop(0,'#0a0631');orb.addColorStop(.7,'#0a0930');orb.addColorStop(.955,'#18174a');orb.addColorStop(1,'#454691');
  g.fillStyle=orb;g.beginPath();g.arc(cx,cy,R,0,tau);g.fill();
  g.globalCompositeOperation='lighter';
  for(let i=0;i<14;i++) ring(cx,cy,R+i*.68,'rgba(88,132,252,'+(.43/(1+i))+')',2.5);
  ring(cx,cy,R,pearl,2.5);ring(cx,cy,R+23,'#b4dcff42');
  g.setLineDash([1.4,8.6]);ring(cx,cy,R+30,'#bdc7ff8c',6);g.setLineDash([]);
  g.save();g.translate(cx,cy);g.rotate(-.24);g.scale(1,.26);
  ring(0,0,622,'#b4caff64',2);ring(0,0,640,'#b4caff32',1.3);g.restore();
  flare(814,252,.88);flare(1244,434,.47);
  // Curves share focal points, like luminous threads folded around the eclipse.
  silk(228,ice,.265,t=>{
    g.moveTo(-120,252+223*t);g.bezierCurveTo(244,738+206*t,436,32+495*t,830,495+109*t);
    g.bezierCurveTo(1220,906-104*t,1330,202+183*t,2040,331+260*t);
  });
  silk(184,fire,.31,t=>{
    g.moveTo(-100,749+140*t);g.bezierCurveTo(478,429+397*t,644,370+50*t,1065,581+102*t);
    g.bezierCurveTo(1520,829+135*t,1680,254-260*t,2000,314+306*t);
  });
  silk(175,pearl,.32,t=>{
    const u=t*t;
    g.moveTo(-95,658-221*t);g.bezierCurveTo(288,39+230*u,484,955+135*t,965,605-68*t);
    g.bezierCurveTo(1367,282-57*t,1650,952+134*u,2030,383+243*t);
  });
  silk(76,ice,.17,t=>{
    g.moveTo(-10,400+200*t);g.bezierCurveTo(448,918-133*t,602,849-386*t,1000,524+20*t);
    g.bezierCurveTo(1412,128+480*t,1718,556-100*t,1990,874+30*t);
  });
  flare(966,551,.94);flare(342,433,.56);flare(1530,617,.68);
  const bloom=document.createElement('canvas');bloom.width=144;bloom.height=81;
  const b=bloom.getContext('2d');b.imageSmoothingQuality='high';b.drawImage(canvas,0,0,144,81);
  g.globalAlpha=.32;g.drawImage(bloom,0,0,W,H);g.globalAlpha=1;
  g.globalCompositeOperation='source-over';
  const shade=g.createLinearGradient(0,0,0,H);
  shade.addColorStop(0,'#03051b40');shade.addColorStop(.42,'#03051b00');shade.addColorStop(.68,'#03051b00');shade.addColorStop(1,'#03051ba8');
  g.fillStyle=shade;g.fillRect(0,0,W,H);
}
