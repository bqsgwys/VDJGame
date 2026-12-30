(() => {
  let audio;
  const cues={tick:[820,570,.055],attack:[170,1250,.16],ko:[245,55,.28],record:[510,1460,.32]};
  window.playCue=name=>{
    if(!Object.hasOwn(cues,name)||!window.AudioContext)return;
    const [from,to,length]=cues[name];
    audio??=new AudioContext();
    if(audio.state==='suspended')audio.resume().catch(()=>{});
    const osc=audio.createOscillator(),gain=audio.createGain(),t=audio.currentTime;
    osc.type='sine';osc.frequency.setValueAtTime(from,t);
    osc.frequency.exponentialRampToValueAtTime(to,t+length);
    gain.gain.setValueAtTime(.001,t);gain.gain.exponentialRampToValueAtTime(.09,t+.008);
    gain.gain.exponentialRampToValueAtTime(.001,t+length);
    osc.connect(gain).connect(audio.destination);osc.start(t);osc.stop(t+length+.02);
  };
})();
