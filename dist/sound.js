// Precompute dry sounds, material responses and the coastal wind off the main thread.
// Noise is independent of the simulator's random stream.
import { takes } from './assets/takes.js'
import { clips } from './assets/foley.js'
import { fieldClips } from './assets/field.js'
import { siegeClips } from './assets/siege-foley.js'
import { reloadClips } from './assets/reload-foley.js'
import { reconClips } from './assets/recon-foley.js'

const rate = 32000, tau = Math.PI * 2
const randomizer = seed => () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296
const random=randomizer(Date.now())
function makeBank() {
  const rand=randomizer(798231)
  const bank = {}
  // A field recording supplies the attack and irregular reflections. The
  // synthesized layers vary independently so a burst is not one repeated clip.
  const field={}
  for(const [name,data] of Object.entries(takes)){
    const bytes=atob(data), pcm=field[name]=new Float32Array(bytes.length/2)
    for(let i=0;i<pcm.length;i++)
      pcm[i]=((bytes.charCodeAt(2*i)+256*bytes.charCodeAt(2*i+1))<<16>>16)/32768
  }
  // Decode short field takes once. Log PCM keeps breath tails and very quiet
  // movements intact while avoiding a decoder or network request per event.
  const curve=Float32Array.from({length:256},(_,i)=>{
    const x=i/127.5-1
    return Math.sign(x)*(256**Math.abs(x)-1)/255
  })
  for(const [name,[hz,data]] of Object.entries({...clips,...fieldClips,...siegeClips,...reconClips,...reloadClips})){
    const bytes=atob(data), scale=hz/rate
    const pcm=field[name]=new Float32Array(Math.floor((bytes.length-1)/scale))
    for(let i=0;i<pcm.length;i++){
      const x=i*scale, n=x|0, a=curve[bytes.charCodeAt(n)]
      pcm[i]=a+(curve[bytes.charCodeAt(n+1)]-a)*(x-n)
    }
    if(reloadClips[name] || reconClips[name] || siegeClips[name] || (fieldClips[name] && !name.startsWith('gun')) || /^(pain|dying|effort|breath|cylinder|pump|seabird|portal)/.test(name))
      bank[name]=[pcm]
  }
  function sample(name, length, peak, build) {
    const p = new Float32Array(Math.ceil(rate * length))
    // An exponential resonant mode with a short downward pitch envelope.
    function mode(start, hz, decay, level, sweep=0, attack=.0004) {
      let phase=0, env=0, tail=level
      const fade=Math.exp(-1/(rate*decay)), onset=1-Math.exp(-1/(rate*attack))
      const glide=Math.exp(-1/(rate*Math.min(.028,decay*.5)))
      const n=Math.min(p.length,Math.floor((start+decay*8+attack*4)*rate))
      for (let i=Math.floor(start*rate);i<n;i++) {
        phase += tau*(hz+sweep)/rate
        sweep*=glide
        env+=(tail-env)*onset
        tail*=fade
        p[i]+=Math.sin(phase)*env
      }
    }
    function grit(start, low, high, decay, level, attack=.0003) {
      const k=1-Math.exp(-tau*high/rate), j=1-Math.exp(-tau*low/rate)
      const fade=Math.exp(-1/(rate*decay)), onset=1-Math.exp(-1/(rate*attack))
      const n=Math.min(p.length,Math.floor((start+decay*8+attack*4)*rate))
      let a=0, m=0, env=0, tail=level / Math.sqrt(k)
      for (let i=Math.floor(start*rate);i<n;i++) {
        a+=(2*rand()-1-a)*k
        m+=(a-m)*j
        env+=(tail-env)*onset
        tail*=fade
        p[i]+=(a-m)*env
      }
    }
    function catchClick(t,pitch,level) {
      grit(t,1500,9400,.009,level)
      grit(t+.011,610,3900,.012,level*.49)
      mode(t,1600*pitch,.012,level*.28)
      mode(t,3570*pitch,.026,level*.17)
      mode(t+.011,530*pitch,.019,level*.23)
    }
    // Diffuse late return. First reflections are positioned in the actual level.
    function echo(gain, scale) {
      const count=Math.floor(.04*rate)
      const wave=p.slice(0,count)
      for(let j=0;j<24;j++) {
        const offset=Math.floor((.037+j*.016+rand()*.014)*rate*scale)
        const amp=gain*Math.pow(.86,j)*(j%2?1:-1)
        let a=0
        for(let i=0;i<count && i+offset<p.length;i++){
          a+=(wave[i]-a)*.47
          p[i+offset]+=amp*a*(1-i/count)
        }
      }
    }
    // Narrow, noise-excited modes for the boxy resonance of a mechanism or a
    // protected surface. The two-pole filter avoids a pitched oscillator 'ping'.
    function band(t,center,width,decay,gain,rise=.001) {
      const start=Math.floor(t*rate),end=Math.min(p.length,start+Math.ceil((decay*7+rise*3)*rate))
      const r=Math.exp(-Math.PI*width/rate), k=2*r*Math.cos(tau*center/rate)
      const fall=Math.exp(-1/(rate*decay)), onset=1-Math.exp(-1/(rate*rise))
      let a=0,b=0,env=0,level=gain*Math.sqrt(1-r*r)*Math.sin(tau*center/rate)*1.7
      for(let i=start;i<end;i++){
        const x=(2*rand()-1)+k*a-r*r*b
        b=a; a=x
        env+=(level-env)*onset; level*=fall
        p[i]+=x*env
      }
    }
    build(mode,grit,catchClick,echo,band,p)
    let top=.0001,dc=0
    for(let i=0;i<p.length;i++){
      // Remove sub-audible rumble and gently round only high transient peaks.
      dc+=.0033*(p[i]-dc)
      const v=p[i]-dc
      p[i]=v/Math.sqrt(1+.36*v*v)*Math.min(1,(p.length-i)/240)
      top=Math.max(top,Math.abs(p[i]))
    }
    for(let i=0;i<p.length;i++) p[i]*=peak/top
    const gun=name.startsWith('gun')
    // Shot names end with a single take index. The double barrel uses a
    // second 12-gauge take with a different body and a slightly lower rate.
    const double=gun&&name.slice(0,-1)==='gun10'
    const recording=double ? field.gun41 : field[name] || (gun && field[name.slice(0,-1)])
    if(recording){
      const speed=gun ? (double ? .904 : .991)+rand()*.018 : .947+rand()*.108
      let level=.001
      for(let i=0;i<p.length;i++){
        const x=i*speed, j=Math.floor(x)
        const dry=j+1<recording.length ? recording[j]+(recording[j+1]-recording[j])*(x-j) : 0
        const mix=(gun ? .54 : .51)*p[i]+dry*(gun ? .98 : .46)
        p[i]=mix/Math.sqrt(1+.56*mix*mix)
        level=Math.max(level,Math.abs(p[i]))
      }
      for(let i=0;i<p.length;i++)p[i]*=peak/level
    }
    bank[name]=[p]
  }
  for(const [w, pitch, body, len, strength] of [
    [0,218,122,.78,.68], [1,159,92,.98,.71], [2,118,63,1.54,.86],
    [3,129,76,1.08,.72], [4,100,58,1.29,.89], [5,171,94,1.04,.74],
    [6,190,103,1.12,.81], [7,252,131,.59,.63],
    [8,134,74,1.54,.87], [9,91,55,1.73,.86], [10,115,67,1.21,.9]
  ]) {
    for(let v=0;v<3;v++) sample('gun'+w+v,.89*len,strength,(mode,grit,click,echo,band,p)=>{
      // A sharp pressure front, a shorter negative phase and a much less
      // coherent low report. Mechanical sounds sit behind the blast.
      const width=(.0013+rand()*.0004)*len
      for(let i=0;i<Math.floor(width*rate*9);i++){
        const t=i/(width*rate)
        p[i]+=1.7*(1-t)*Math.exp(-t)*Math.min(1,i*.45)
      }
      grit(0,1800,12700,.003,1.46,.0001)
      grit(.0004,430,w===0?7800:4850,.016*len,1.33)
      grit(.002,45,pitch*2.7,.044*len,1.45)
      band(.001,body,64,.041*len,.52)
      band(.003,pitch*2.7,210,.021*len,.38)
      mode(.002,body,.028*len,.63,pitch*.68)
      grit(.017,64,920,.108*len,.33,.017)
      grit(.03,740,4800,.083*len,.096,.011)
      if(w===9){
        grit(.017,60,780,.118,.91)
        grit(.08,176,2720,.19,.52,.021)
        band(.05,121,88,.13,.61,.039)
      }else if(w===8){
        grit(.009,68,2540,.049,1.05)
        band(.026,101,63,.095,.34,.009)
        grit(.078,126,1800,.13,.29,.028)
      }else if(w===2){
        grit(.008,65,1360,.058,1.28)
        band(.034,78,40,.125,.23,.015)
        band(.08,233,118,.164,.079,.03)
        grit(.106,210,1200,.184,.16,.031)
      }else if(w===3){
        // Long gas pulse followed by the bolt and the rattle of the link.
        grit(.005,82,1540,.039,.92)
        band(.033,147,72,.084,.29)
        click(.046,.81,.47)
        click(.075,1.47,.36)
        mode(.079,2816,.017,.089)
      }else if(w===10){
        // Direct blast with two short receiver resonances and no pump.
        band(.003,125,92,.054,.76)
        grit(.006,85,2820,.062,1.26)
        grit(.031,78,620,.123,.49,.018)
        band(.052,340,215,.065,.18)
      }else if(w===4){
        band(.008,93,76,.075,.63)
        grit(.011,80,2240,.072,1.14)
        grit(.036,63,570,.15,.4,.027)
      }else if(w===6){
        grit(.004,1040,8250,.021,.78)
        band(.015,414,230,.047,.31)
        grit(.019,71,510,.092,.42)
      }else if(w===7){
        grit(.002,1820,9320,.009,.73)
        click(.021,1.39,.53)
        mode(.027,3400,.013,.072)
      }else if(w===1||w===5){
        band(.017,900,240,.019,.23)
        if(w===5){
          grit(.007,151,1840,.039,.74)
          click(.062,.87,.49)
        }else click(.035,1.13,.37)
        mode(.055,3855,.026,.057)
      }else{
        band(.009,2460,800,.017,.19)
        click(.056,1.25,.5)
        mode(.062,478,.015,.15)
      }
      echo(.29,len)
    })
    // Short, damped copy of the pressure wave for image-source reflections.
    const direct=bank['gun'+w+'0'][0]
    const reflected=new Float32Array(Math.floor(.15*len*rate))
    let low=0
    for(let i=0;i<reflected.length;i++){
      low+=(direct[i]-low)*.48
      reflected[i]=low*(1-i/reflected.length)**2
    }
    bank['return'+w]=[reflected]
    // Decorrelate only the diffuse tail. The front stays centred at the muzzle
    // and the two channels downmix to the original signal at a remote panner.
    for(let v=0;v<3;v++) {
      const name='gun'+w+v
      const mono=bank[name][0],side=new Float32Array(mono.length)
      for(let j=0;j<20;j++){
        const offset=Math.floor((.023+j*.016+rand()*.015)*rate)
        const gain=(j%2?1:-1)*.142*.893**j
        let low=0
        for(let i=0;i<reflected.length && offset+i<side.length;i++){
          low+=(mono[i]-low)*.045
          side[i+offset]+=gain*(mono[i]-low)*(1-i/reflected.length)
        }
      }
      const left=new Float32Array(mono.length),right=new Float32Array(mono.length)
      for(let i=0;i<mono.length;i++){
        const room=.97-Math.abs(mono[i])
        const s=Math.max(-room,Math.min(room,side[i]))
        left[i]=mono[i]+s
        right[i]=mono[i]-s
      }
      bank[name]=[left,right]
    }
  }
  // Heel contact, boot roll, ballast and gear on the trailing foot. Dry stone
  // and a thin film of water have different attacks and different releases.
  for(let i=0;i<8;i++) sample('boot'+i,.37,.31,(mode,grit,click,echo,band)=>{
    const toe=.04+rand()*.026
    grit(0,220,2200,.021,.35,.006)
    grit(.009,46,325,.026,.87)
    mode(.012,76+18*rand(),.018,.37,40)
    band(.012,128+rand()*65,82,.022,.28)
    grit(toe,220,1560,.029,.48)
    grit(toe+.022,620,5100,.036,.23,.008)
    for(let j=0;j<9;j++)grit(.025+rand()*.068,1200,6030,.005,.14)
    grit(.12,560,4180,.038,.16,.017)
    if(i%2===0)click(.125+rand()*.037,.67,.092)
    if(i>3)grit(.017,680,4510,.034,.18,.011)
    echo(.12,.49)
  })
  // Boot pressure displaces granular snow twice, heel first then toe.
  // Upper timber rooms give a short hollow low-mid response instead.
  for(let i=0;i<4;i++){
    sample('snow'+i,.375,.29,(mode,grit,click,echo,band)=>{
      band(.006,118+24*rand(),114,.045,.5,.007)
      for(const t of [.004,.07+.02*rand()]){
        grit(t,170,1120,.045,.33,.014)
        grit(t+.004,690,5100,.045,.15,.022)
        for(let j=0;j<53;j++){
          const s=t+.1*rand()**1.7
          grit(s,630,2200+5100*rand(),.002+.005*rand(),.045+.135*rand(),.0008)
        }
      }
      grit(.161,280,3600,.032,.1,.014)
    })
    sample('timber'+i,.33,.29,(mode,grit,click,echo,band)=>{
      grit(0,95,1240,.024,.69,.003)
      band(.003,105+27*rand(),60,.043,.46)
      band(.015,294+31*rand(),85,.024,.14)
      grit(.054,330,2600,.026,.47,.004)
      grit(.1,550,3450,.027,.14,.014)
      mode(.032,80+6*rand(),.059,.078,22)
    })
  }
  sample('webbing',.41,.18,(mode,grit,click,echo,band)=>{
    grit(0,209,1270,.072,.46,.017)
    grit(.015,1300,6200,.043,.19,.021)
    click(.053,.62,.34)
    band(.061,316,110,.037,.19)
    mode(.076,3305,.022,.038)
    click(.114,.94,.18)
    grit(.15,310,2420,.058,.27,.031)
  })
  sample('metal',.56,.59,(mode,grit,click,echo)=>{
    grit(0,1900,11400,.006,1.4)
    grit(.002,360,4700,.018,.73)
    mode(.002,198,.068,.36,73)
    for(const [hz,vol,d] of [[405,.27,.12],[827,.32,.107],[1526,.33,.06],[2740,.21,.08],[4318,.14,.037]])mode(.002,hz,d,vol)
    mode(.008,1260,.024,.18,1780)
    for(let i=0;i<4;i++)mode(.031+i*.046,3000+rand()*800,.019,.1/(1+i))
    echo(.27,.68)
  })
  sample('concrete',.43,.57,(mode,grit,click,echo)=>{
    grit(0,540,4700,.011,1.45)
    grit(.001,110,740,.023,1.22)
    mode(.003,159,.018,.46,110)
    for(let i=0;i<23;i++)grit(.013+rand()**2*.19,1300,8100,.009,.09+rand()*.17)
    for(let i=0;i<6;i++)grit(.088+rand()*.22,450,2300,.009,.16)
    echo(.25,.74)
  })
  sample('wood',.39,.6,(mode,grit,click,echo)=>{
    // A hollow box resonance followed by the crack of dry fibres.
    grit(0,230,2900,.009,1.18)
    mode(0,186,.047,.57,24)
    mode(.001,354,.032,.47,53)
    mode(.004,777,.023,.31)
    mode(.022,143,.047,.38)
    for(let i=0;i<9;i++){
      const t=.008+rand()**2*.106
      mode(t,740+rand()*600,.006,.14,410)
      grit(t,1500,6300,.004,.37)
    }
    echo(.18,.58)
  })
  // Keep the dry force of a hit separate from the optional wet layers.
  for(const [name,deep,high,peak] of [
    ['body',117,1220,.61],['heavy',82,957,.76],['helmet',185,2550,.66]
  ])sample(name,.34,peak,(mode,grit,click,echo,band)=>{
    grit(0,210,4340,.006,1.24)
    grit(.002,83,high,.026,1.28)
    band(.003,deep,68,.036,.58)
    mode(.001,deep,.021,.63,deep*.78)
    band(.008,377,182,.019,.26)
    for(let i=0;i<6;i++)grit(rand()*.026,700,4000,.006,.52)
    if(name==='heavy'){
      band(.029,172,78,.049,.37)
      grit(.024,104,1610,.061,.55)
      grit(.057,360,2110,.022,.34)
    }else if(name==='helmet'){
      grit(.003,1530,9400,.009,.68)
      mode(.003,923,.028,.37)
      mode(.004,2543,.023,.24)
      band(.025,525,110,.037,.24)
    }else grit(.022,85,720,.046,.33)
  })
  // Organic contacts, clothing and gear pass straight from the field takes
  // to the mixer. No resonant modes, pitch sweeps or echo on soft contacts.
  sample('pulse',.63,.18,(mode,grit,click,echo,band)=>{
    for(const [t,hz,level] of [[0,61,.64],[.145,74,.41]]){
      band(t,hz,43,.041,level,.014)
      grit(t,55,195,.053,level*.29,.011)
    }
  })
  sample('boundary',.78,.125,(mode,grit)=>{
    for(const t of [0,.284]){
      mode(t,641,.067,.43,0,.005)
      mode(t,851,.069,.33,0,.005)
      grit(t,480,1720,.037,.089)
    }
  })
  sample('pass',.187,.44,(mode,grit,click,echo,band,p)=>{
    // A very short pressure doublet and the falling pitch of the wake.
    for(let i=0;i<21;i++)p[i]=(1-i/10.5)*.81
    grit(0,2100,14000,.006,.92)
    grit(.003,720,4300,.017,.67,.004)
    band(.008,1210,260,.019,.24)
    mode(.002,607,.018,.25,2900,.004)
    echo(.17,.33)
  })
  sample('ricochet',.37,.33,(mode,grit,click,echo,band)=>{
    grit(.003,1430,7200,.024,.58)
    band(.011,2600,680,.033,.23)
    mode(.006,1420,.048,.22,3090,.008)
    mode(.021,926,.031,.13,680,.007)
    echo(.22,.65)
  })
  sample('blast',2.45,.95,(mode,grit,click,echo)=>{
    grit(.001,930,11300,.015,2.4)
    grit(.002,45,1590,.17,1.82)
    grit(.014,32,220,.38,1.7)
    mode(.007,53,.28,1.04,156)
    grit(.09,60,620,.28,.84,.12)
    for(let i=0;i<36;i++)grit(.15+rand()*1.23,500,7000,.01,rand()*.21)
    echo(.59,2.85)
  })
  sample('ouch',.36,.41,(mode,grit)=>{
    mode(0,51,.068,.62,119)
    grit(.004,52,240,.052,.77)
  })
  sample('cloth',.31,.15,(mode,grit,click,echo,band)=>{
    grit(0,127,1370,.061,.68,.028)
    grit(.012,680,5540,.037,.39,.021)
    grit(.107,220,2320,.053,.31,.019)
    band(.041,330,200,.032,.17)
  })
  sample('release',.205,.34,(mode,grit,click,echo,band)=>{
    click(0,1.08,.91)
    mode(.001,567,.027,.29)
    band(.006,944,205,.028,.22)
    grit(.012,371,3860,.053,.49,.013)
    click(.084,.72,.29)
  })
  sample('pouch',.315,.23,(mode,grit,click,echo,band)=>{
    grit(0,431,3350,.072,.55,.033)
    for(let i=0;i<12;i++)grit(.05+rand()*.097,970,4300,.004,.25)
    band(.057,286,85,.045,.21)
    click(.092,.86,.53)
    click(.131,1.03,.31)
  })
  sample('insert',.225,.25,(mode,grit,click,echo,band)=>{
    click(0,.71,.46)
    grit(.008,532,2960,.047,.51,.019)
    band(.033,1444,177,.041,.18)
    for(let i=0;i<5;i++)grit(.016+i*.019,1240,5870,.006,.14)
  })
  sample('seat',.23,.46,(mode,grit,click,echo,band)=>{
    grit(0,88,2330,.022,.96)
    band(.002,248,61,.03,.44)
    mode(.002,463,.023,.27)
    click(.009,1.13,.72)
    click(.029,.76,.35)
    mode(.031,1289,.044,.089)
  })
  sample('draw',.216,.36,(mode,grit,click,echo,band)=>{
    click(.002,.77,.59)
    band(.009,730,270,.034,.19)
    grit(.007,510,4770,.047,.48,.019)
    for(let i=0;i<8;i++)grit(.01+rand()*.064,2270,7500,.005,.23)
    mode(.072,1531,.024,.1)
  })
  sample('rack',.234,.43,(mode,grit,click,echo,band)=>{
    grit(0,860,6020,.009,.74)
    click(.003,.97,.99)
    mode(.006,339,.025,.42)
    band(.009,625,154,.024,.24)
    click(.026,1.14,.42)
    mode(.027,2018,.035,.16)
    mode(.039,2882,.029,.067)
  })
  for(let i=0;i<2;i++)sample('brass'+i,.49,.15,(mode,grit)=>{
    let t=0
    for(let j=0;j<4;j++){
      const gain=.66**j
      grit(t,1590,8870,.004,.61*gain)
      mode(t,3770+rand()*172,.035,.34*gain)
      mode(t,6830+rand()*110,.023,.24*gain)
      mode(t,1685,.011,.22*gain)
      t+=(.12+.043*rand())*.61**j
    }
  })
  sample('confirm',.17,.23,(mode,grit)=>{
    mode(0,1870,.019,.41,780)
    mode(0,3040,.026,.32)
    grit(0,2000,11000,.012,.72)
  })
  sample('beep',.145,.25,(mode)=>{
    mode(0,1420,.029,.42,0,.002)
    mode(0,2840,.021,.12,0,.002)
  })
  sample('hover',.06,.062,(mode,grit)=>{
    mode(0,880,.009,.29)
    grit(0,1200,4800,.005,.24)
  })
  sample('tap',.15,.17,(mode,grit,click)=>{
    click(.002,1.3,.57)
    mode(0,380,.016,.39,210)
  })
  for(const [name,tones,peak] of [
    ['buy',[392,784],.17],['round',[261,392,523],.16],['go',[330,494,660],.19],
    ['kill',[415,831],.23],['plant',[880,880,1175],.17],['defuse',[1046,660,523],.18],
    ['win',[261,330,392,523],.21],['loss',[330,294,220,165],.2],
    ['health',[493,741],.14],['ammo',[466,392],.13],['respawn',[294,440,587],.15]
  ])sample(name,1.29,peak,(mode,grit,click)=>{
    const long=name==='win'||name==='loss'
    if(name==='buy'||name==='kill') click(.002,1.35,.76)
    tones.forEach((f,i)=>{
      const t=i*(long ? .159 : .079), d=long ? .16 : .052
      mode(t,f,d,.46,0,.003)
      mode(t,2*f,d*.73,.18,0,.002)
      mode(t,3*f,d*.4,.057,0,.002)
      if(long)mode(t,f/2,.27,.47,0,.013)
    })
  })
  // Two distant gull calls with a quick rising onset and a falling, raspy tail.
  for(let v=0;v<2;v++){
    const length=Math.floor(rate*(v ? .37 : .64))
    const p=new Float32Array(length)
    let phase=0, breath=0
    for(let i=0;i<length;i++){
      const t=i/length, sec=i/rate
      breath+=(2*rand()-1-breath)*.19
      const rise=1-Math.exp(-20*t)
      const hz=568+rise*(v?443:335)-350*t*t+16*Math.sin(tau*14*sec)+21*breath
      phase+=hz*tau/rate
      const cry=Math.sin(phase)+.68*Math.sin(2*phase)+.29*Math.sin(3*phase)+.37*breath
      const level=Math.min(1,t*13)*(1-t**1.4)*(.95+.05*Math.sin(tau*30*sec))
      p[i]=.085*level*cry
    }
    bank['gull'+v]=[p]
  }
  // The storm is far offshore. A cluster of long, soft arrivals avoids a
  // sudden crack the player could mistake for nearby gunfire.
  sample('thunder',5.7,.148,(mode,grit,click,echo,band)=>{
    band(0,55,49,1.18,.27,.39)
    grit(.12,30,188,1.3,.55,.42)
    for(let i=0;i<12;i++){
      const t=.25+.23*i+rand()*.255
      const level=(1-i*.061)*(.48+rand()*.4)
      band(t,48+rand()*53,46,.25+rand()*.34,.45*level,.055+rand()*.157)
      grit(t,55,267+rand()*190,.28+rand()*.29,level*.46,.127)
    }
  })
  // Stereo gusts over a shared distant surf bed. Slow variation in the wind
  // changes both amplitude and bandwidth. Crossfade a half-second of overlap.
  const length=14*rate, overlap=rate/2, air=[]
  let bass=0,dc=0
  const swell=new Float32Array(length+overlap)
  for(let i=0;i<swell.length;i++){
    bass+=(2*rand()-1-bass)*.02
    dc+=(bass-dc)*.006
    swell[i]=(bass-dc)*.075
  }
  for(let c=0;c<2;c++){
    const p=new Float32Array(length+overlap)
    let a=0,b=0,h=0,gust=0
    for(let i=0;i<p.length;i+=128){
      const t=i/length*tau
      const target=.55+.19*Math.cos(t*2+c*.54)+.145*Math.cos(3*t-.34*c)+.054*Math.sin(11*t+c)
      for(let j=i;j<Math.min(p.length,i+128);j++){
        gust+=(target-gust)*.0011
        const n=rand()*2-1
        a+=(n-a)*(.027+.057*gust)
        b+=(a-b)*.009
        h+=(n-h)*(.23+.29*gust)
        p[j]=swell[j]+gust*(.093*(a-b)+.017*h)
      }
    }
    for(let i=0;i<overlap;i++){
      const t=i/overlap
      p[i]=p[i]*t+p[i+length]*(1-t)
    }
    air[c]=p.slice(0,length)
  }
  bank.air=air
  // Rain hiss and sparse larger drops arrive independently on either ear.
  // Only the diffuse wash is heard under the arcades.
  const rain=[]
  for(let side=0;side<2;side++){
    const p=new Float32Array(rate*8)
    let mid=0,base=0
    for(let i=0;i<p.length;i++){
      const n=rand()*2-1
      mid+=(n-mid)*.81
      base+=(mid-base)*.21
      p[i]=.016*(mid-base)
    }
    for(let i=0;i<925;i++){
      const start=Math.floor(rand()*p.length)
      const amp=.014+.052*rand()**5
      const hz=1150+rand()*2940, drop=.985+rand()*.011
      let level=amp,phase=0
      for(let j=0;j<560;j++){
        phase+=tau/rate*hz*(.78+j*.002)
        p[(start+j)%p.length]+=level*((rand()-.5)*.74+.34*Math.sin(phase))
        level*=drop
      }
    }
    rain.push(p)
  }
  bank.rain=rain
  // Crossfade the end of each take into its beginning, then wrap it into
  // the existing stereo weather beds with different offsets for either ear.
  for(const [bed,clip,amount] of [[air,field.squall,.043],[rain,field.shower,.038]]){
    const n=clip.length-overlap
    for(let i=0;i<overlap;i++){
      const t=i/overlap
      clip[i]=clip[i]*t+clip[i+n]*(1-t)
    }
    for(let ch=0;ch<2;ch++){
      const p=bed[ch]
      for(let i=0;i<p.length;i++){
        const j=(i+ch*29613)%n
        const t=Math.min(1,i/overlap)
        p[i]=p[i]*.74+amount*(clip[j]*t+clip[(j+p.length)%n]*(1-t))
      }
    }
  }
  // The pulls and slips come in pulses as the climber shifts their weight.
  sample('rope',.37,.27,(mode,grit,click,echo,band)=>{
    grit(0,610,3300,.063,.76,.021)
    band(.022,350,180,.059,.38,.026)
    for(let i=0;i<17;i++){
      const t=.009*i+.001*rand()
      grit(t,1400,6200,.005,.08+.17*Math.sin(i*.2))
    }
    band(.086,1620,300,.036,.098)
    click(.157,.62,.15)
  })
  sample('sweep',.52,.21,(mode,grit,click)=>{
    click(0,.84,.29)
    for(let i=0;i<4;i++){
      const t=.023+i*.058
      mode(t,480*1.26**i,.04,.34,30,.008)
      mode(t,962*1.26**i,.015,.085,11,.007)
    }
  })
  sample('signal',.41,.19,(mode,grit)=>{
    for(const t of [0,.099]){
      mode(t,1360,.03,.45,0,.004)
      mode(t,2040,.023,.13,0,.004)
      grit(t,1230,2560,.027,.065)
    }
  })
  sample('surge',.74,.57,(mode,grit,click,echo,band)=>{
    band(0,107,56,.087,.49)
    mode(0,72,.131,.67,114)
    grit(.006,472,4700,.053,.43)
    for(let i=0;i<13;i++){
      const t=.017+rand()**2*.37
      const g=.49-t
      grit(t,1320,10400,.011,g)
      band(t,3520+rand()*1740,670,.011,g*.39)
    }
    mode(.036,393,.053,.097,1230)
    grit(.054,62,520,.091,.34,.032)
  })
  sample('cut',.92,.69,(mode,grit,click,echo,band)=>{
    grit(0,73,2100,.039,1.4)
    grit(.009,480,8240,.019,.98)
    mode(0,58,.115,.79,197)
    band(.005,121,69,.076,.64)
    grit(.059,180,2680,.117,.45,.037)
    for(let i=0;i<35;i++)grit(.062+rand()**2*.659,930,7600,.007,.09+.27*rand())
    echo(.257,.59)
  })
  // Integral cycles keep the interference loop continuous across the seam.
  const staticLoop=new Float32Array(rate)
  for(let i=0;i<rate;i++){
    const t=tau*i/rate,carrier=Math.sin(t*186)+.37*Math.sin(t*376)
    const rf=(.52+.36*Math.sin(t*9))*(rand()-.5)*Math.cos(t*3)
    staticLoop[i]=(.113*carrier+.375*rf)*(.77+.18*Math.cos(11*t))
  }
  bank.interference=[staticLoop]
  // Two independent fans at slightly different RPM. The 7-blade whine
  // beats slowly, alongside air moving through the intake grille.
  const fan=new Float32Array(3*rate)
  let grille=0,airflow=0
  for(let i=0;i<fan.length;i++){
    const t=tau*i/rate
    grille+=.203*(rand()-.5-grille)
    airflow+=.047*(grille-airflow)
    const blades=Math.sin(t*338)+.73*Math.sin(t*342)
    fan[i]=airflow*1.45+.49*grille+.092*Math.sin(t*98)+.041*blades
  }
  bank.rackFan=[fan]
  // Four-second periodic motor and blade harmonics. One positional source
  // gives the arena a fixed direction even with all players out of view.
  const turbine=new Float32Array(4*rate)
  for(let i=0;i<turbine.length;i++){
    const t=tau*i/turbine.length
    const load=.91+.09*Math.sin(t)
    turbine[i]=load*(.14*Math.sin(200*t)+.087*Math.sin(401*t)+
      .027*Math.sin(1200*t+.5*Math.sin(2*t))+.04*Math.sin(800*t))
  }
  bank.turbine=[turbine]
  for(let i=0;i<4;i++)sample('grate'+i,.42,.29,(mode,grit)=>{
    grit(.001,220,4600,.026,.29)
    mode(.002,157+9*i,.073,.27,-16)
    mode(.021,473+14*i,.095,.135,-6)
    grit(.052,700,3900,.036,.13)
    mode(.064,844-17*i,.048,.057)
  })

  sample('tune',.165,.126,(mode,grit,click)=>{
    click(.002,1.41,.24)
    grit(.008,700,6450,.026,.42)
    mode(.021,1024,.026,.32,-390,.004)
    mode(.075,1760,.018,.21,0,.003)
  })
  sample('rangefind',.265,.175,(mode,grit,click)=>{
    grit(0,540,8430,.019,.09)
    for(let j=0;j<3;j++){
      const at=.042*j
      mode(at,1110+j*196,.016,.48,140,.004)
      mode(at,2220+j*392,.014,.13,250,.003)
    }
  })
  sample('dropout',.317,.191,(mode,grit,click)=>{
    mode(.009,483,.053,.35,713)
    for(let i=0;i<21;i++){
      const at=rand()**2*.251
      grit(at,2200,9012,.006,.22+rand()*.29)
      grit(at+.003,670,2540,.005,.41)
    }
  })
  // Wideband radio hash. The irregular clicks are modulated in
  // independent channels rather than keeping a single tone in one ear.
  bank.hash=[0,1].map(()=>{
    let x=0,y=0
    const out=new Float32Array(rate)
    for(let i=0;i<out.length;i++){
      const n=rand()-.5
      x+=.38*(n-x);y+=.07*(x-y)
      out[i]=(x-y+.09*n)*(.61+.25*Math.sin(i*tau*18/rate)+.11*Math.cos(i*tau*107/rate))
    }
    return out
  })
  return bank
}

// Same-file module worker. Early clicks, unsupported workers or blocked worker
// requests fall back to a synchronous render on the first user gesture.
if(typeof DedicatedWorkerGlobalScope!=='undefined' && self instanceof DedicatedWorkerGlobalScope) {
  const pcm=makeBank()
  self.postMessage(pcm,Object.values(pcm).flat().map(x=>x.buffer))
  self.close()
}

// The first coordinate follows normalized hand motion in viewmodel.js. Trim
// points lead the visible contact by the length of the recorded approach.
// Remaining fields are sample, gain and optional pan across the player's hands.
// Sounds made by other people are positioned by the existing world panner.
const pistolReload=[
  [0,'cloth',.66],[.122,'pistolDrop',.75],[.221,'slideTick',.35],
  [.317,'pouch',.73,-.17],[.5,'insert',.56],[.616,'pistolStop',.85],
  [.727,'pistolRail',.76],[.837,'pistolSlide',.83],[.925,'cloth',.41]
]
const rifleReload=[
  [0,'cloth',.79],[.13,'rifleCatch',.65],[.304,'pouch',.93,-.21],
  [.476,'rifleIn',.55,-.08],[.625,'rifleSeat',.7],[.72,'rifleDraw',.76],
  [.83,'rifleRun',.5],[.914,'cloth',.52]
]
// Granit's recorded bolt is also used after a shot. These times, like the
// pump and Kar98K action below, are in seconds from the shot.
const granitBolt=[
  [.194,'granLift',.33],[.232,'granBack',.39],[.394,'granFeed',.35],
  [.516,'granLock',.41],[.626,'cloth',.58]
]
const granitReload=[
  [0,'cloth',.78],[.117,'longSpring',.71],[.288,'pouch',.84,-.16],
  [.473,'rockIn',.42],[.546,'insert',.66],[.602,'longThump',.74],
  [.743,'granLift',.28],[.782,'granBack',.34],[.820,'granFeed',.32],
  [.870,'granLock',.37],[.947,'cloth',.55]
]
const beltCues=[
  [0,'cloth',.72],[.044,'boxTop',.72],[.137,'beltLoose',.6,-.12],
  [.211,'boxFree',.59],[.288,'beltHang',.49,-.19],[.361,'pouch',.98,-.24],
  [.453,'cloth',.95,-.14],[.523,'insert',.65],[.554,'boxSeat',.62],
  [.606,'beltFeed',.63,-.09],[.659,'latchTick',.58],[.712,'draw',.62],
  [.754,'boxLock',.69],[.821,'akSpring',.5,.22],[.906,'akRun',.57,.21],
  [.958,'cloth',.7]
]
const pumpCues=[[.145,'pumpA',.54],[.254,'release',.44],[.319,'pumpB',.51],[.447,'seat',.54]]
// Each tube-fed shell has its own animation clock. Never schedule a whole
// magazine up front. Firing cancels the remaining gestures immediately.
const shellTakes=['shellA','shellB','shellC','shellD']
const tubeCues=shellTakes.map(name=>[
  [.015,'pouch',.47,-.18],[.291,'cloth',.46,-.09],
  [.539,name,.76],[.634,'latchTick',.36],[.797,'cloth',.43,-.12]
])
const akReload=[
  [0,'cloth',.75],[.12,'rockOut',.75],[.227,'slideTick',.44],
  [.325,'pouch',.96,-.24],[.48,'cloth',.71,-.16],[.548,'rockIn',.76],
  [.636,'rockSeat',.71],[.753,'akSpring',.53,.21],[.842,'akRun',.65,.22],
  [.93,'cloth',.67]
]
const drumCues=[
  [.025,'cloth',.7],[.065,'wheelOpen',.83],[.111,'cylinder',.31,-.14],
  [.202,'wheelEject',.65,-.13],[.342,'pouch',.72,-.18],
  [.438,'brass1',.72,-.24],[.468,'brass0',.67,-.18],[.49,'brass1',.5,-.2],
  [.513,'wheelFeed',.8,-.08],[.565,'singleRim',.52],[.627,'cylinder',.4],
  [.77,'wheelClose',.83],[.884,'cloth',.68]
]
const pdwCues=[
  [.021,'cloth',.7],[.12,'pdwRelease',.64],[.203,'pdwUnclip',.72],
  [.294,'pouch',.8,-.24],[.452,'cloth',.61,-.17],[.504,'pdwStop',.71],
  [.617,'pdwSnap',.77],[.746,'pdwPull',.64],[.838,'pdwRun',.78],[.93,'cloth',.68]
]
const mauserBolt=[[.091,'karOpen',.4],[.23,'karBack',.47],[.42,'karPush',.44],[.567,'karLock',.53],[.71,'cloth',.49]]
const mauserReload=Array.from({length:6},(_,n)=>{
  const cues=[[.02,'boltLift',.79],[.087,'karBack',.48]]
  for(let i=0;i<n;i++){
    const at=.17+(i+.62)*.645/n
    cues.push([at-.043,'cloth',.48,-.08],[at-.019,shellTakes[i%4],.53],[at,i%2?'roundB':'roundA',.32])
  }
  cues.push([.823,'karPush',.5],[.915,'boltClose',.73],[.952,'cloth',.52])
  return cues
})
const rpgCues=[
  [.034,'cloth',.69],[.124,'rocketDraw',.45,-.17],[.232,'pouch',.79,-.21],
  [.363,'cloth',.92,-.12],[.529,'rocketIn',.48],[.677,'longSpring',.49],
  [.778,'longThump',.52],[.854,'rocketLock',.49],[.941,'cloth',.71]
]
// On the break-action gun the second shell is only audible when loaded.
const doubleReload=[1,2].map(count=>[
  [.011,'cloth',.76],[.061,'latchTick',.59],[.107,'hingeOpen',.76],
  [.188,'shellKick',.47],[.246,'wheelEject',.54,.17],
  [.342,'pouch',.88,-.22],[.457,'cloth',.67,-.16],
  [.518,'shellA',.76,-.08],[.558,'singleRim',.56,-.08],
  ...(count===2?[[.614,'shellC',.83,.13],[.649,'singleRim',.62,.13]]:[]),
  [.721,'cloth',.63],[.797,'hingeClose',.79],[.875,'boxLock',.49],[.94,'cloth',.7]
])
const reloadByWeapon=[pistolReload,rifleReload,granitReload,beltCues,tubeCues[0],akReload,drumCues,pdwCues,mauserReload[5],rpgCues,doubleReload[1]]
const mechanismPitch=[1.065,1,.92,.9,.93,.98,1.02,1.11,1,.937,.88]
function reloadTrack(a){
  const ammo=a.ammo||0
  if(a.weapon===4)return tubeCues[ammo%tubeCues.length]
  if(a.weapon===8)return mauserReload[Math.min(5-ammo,a.reserve??5)]
  if(a.weapon===10)return doubleReload[Math.min(2-ammo,a.reserve??2)>1?1:0]
  return reloadByWeapon[a.weapon]
}
const inspectCues=[[.12,'cloth',.96],[.32,'pouch',.42],[1.31,'cloth',.96],[1.57,'release',.29],[2.46,'cloth',.87]]
const checkCues=[[.08,'cloth',.66],[.33,'release',.83],[.49,'insert',.63],[1.02,'insert',.65],[1.25,'seat',.87],[1.35,'pouch',.69],[1.54,'cloth',.64]]
// A blocked source may still reach the listener through a door or the
// missing cells in a wall or floor. Rebuild this compact list only when the
// structure changes. Bullet-size holes leak less sound than open passages.
const apertures=new WeakMap()
function openings(map){
  const old=apertures.get(map)
  if(old && old.revision===map.revision)return old.list
  const list=(map.doors||[]).filter(d=>!d.panel).map(d=>({x:d.x,y:d.y+1.12,z:d.z,width:1}))
  for(const p of map.panels||[]){
    if(!p.removed)continue
    if(p.removed===p.cells.length){
      list.push({x:p.x,y:p.y,z:p.z,width:1})
      continue
    }
    const floor=p.axis==='y'
    const w=(p.axis==='x'?p.d:p.w)/p.cols,h=(floor?p.d:p.h-p.low)/p.rows
    let first,area=0
    for(let j=0;j<p.rows;j++){
      for(let i=0;i<p.cols;i++){
        if(p.cells[j*p.cols+i])continue
        const dx=(i+.5-p.cols*.5)*w,dz=(j+.5-p.rows*.5)*h
        const score=dx*dx+dz*dz
        if(!first || score<first.score)first={
          x:p.x+(p.axis==='x'?0:dx),y:floor?p.y:p.low+(j+.5)*h,
          z:p.z+(floor?dz:p.axis==='x'?dx:0),score}
        area+=w*h
      }
    }
    if(first)list.push({...first,width:Math.min(1,.14+Math.sqrt(area)*.63)})
  }
  apertures.set(map,{list,revision:map.revision})
  return list
}
const separation=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z)
function bend(g,from,to,distance){
  // Budget three tests per blocked source. Openings far from the direct
  // ray, or through which one of the two legs is itself blocked, are ignored.
  const choices=[]
  for(const p of openings(g.map)){
    const total=separation(from,p)+separation(to,p)
    if(total>distance+6)continue
    const score=total-p.width*1.65
    if(choices.length===3 && choices[2].score<=score)continue
    choices.push({p,total,score})
    choices.sort((a,b)=>a.score-b.score)
    if(choices.length>3)choices.pop()
  }
  for(const c of choices){
    if(!g.wall(from,c.p,.999) && !g.wall(c.p,to,.989))return c
  }
}
function sheltered(game,p) {
  if(game.mode==='siege'){
    const y=ear(p)
    return y<game.map.roof && game.spatial.near(p.x,p.z).some(b=>b.low>y && b.h-b.low<.82 &&
      p.x>=b.x0 && p.x<=b.x1 && p.z>=b.z0 && p.z<=b.z1)
  }
  const island=game.mode==='br'
  const walls=island?game.spatial.near(p.x,p.z):game.ceilings
  return walls?.some(c=>(!island || c.kind==='roof') && c.low>ear(p) &&
    p.x>=c.x0 && p.x<=c.x1 && p.z>=c.z0 && p.z<=c.z1)
}
const introCues=[[.28,'cloth',.79],[.465,'rifleDraw',.69],[.58,'rifleRun',.5]]
const roomSources=/^(gun|body|heavy|helmet|metal|concrete|wood|boot|timber|grate|blast|rack|gran|ricochet|dying|pain|effort|pump|portal|snap|panel|hook|buckle|board|latch|crash|cut|fracture|signal|surge|slat|beam|chips|plaster|fastener|rangefind)/
const compact=globalThis.navigator?.maxTouchPoints>0 || globalThis.navigator?.hardwareConcurrency<4
const budget=compact?33:51
const ear=a=>(a.y||0)+(a.eyeHeight??1.6)

// A single short stereo response handles dense late reflections for the whole
// street. Image-source echoes stay separate to keep their direction legible.
function makeRoom(c,bus){
  if(!c.createConvolver || compact)return
  const reverb=c.createConvolver(), response=c.createBuffer(2,Math.floor(c.sampleRate*.78),c.sampleRate)
  reverb.normalize=false
  const rand=randomizer(94713)
  for(let ch=0;ch<2;ch++){
    const p=response.getChannelData(ch)
    let mid=0,base=0
    for(let i=Math.floor(.035*c.sampleRate);i<p.length;i++){
      const t=i/c.sampleRate-.035
      mid+=(rand()*2-1-mid)*(.47-.35*t)
      base+=(mid-base)*.029
      p[i]=(mid-base)*Math.min(1,t*69)*Math.exp(-t*7.7)*.033
    }
  }
  reverb.buffer=response
  const level=c.createGain()
  level.gain.value=.14
  reverb.connect(level).connect(bus)
  return {reverb,level:level.gain}
}

export class Sound {
  constructor(context=null) {
    this.level=.75
    this.running=false
    this.voices=new Set()
    this.gulls=8.7
    this.thunder=3.1
    this.steps=0
    this.charge=0
    this.actions=new Map()
    this.lastShot=-1
    this.nextBrass=0
    this.snapTimes=[]
    this.splinter=0
    this.nextDrop={}
    this.nextGear=0
    this.vocals=new WeakMap()
    this.nextReaction=0
    this.nextDistantShot=0
    this.nextPass=0
    this.nextZone=0
    this.nextFabric=0
    this.nextCallout=0
    this.armed=new WeakMap()
    this.nextRF=0
    this.motors=new Map()
    this.landings=[]
    this.feed=null
    this.noSignal=false
    this.loops=new Map()
    this.recentBrass=[]
    this.exertion=0
    if(context)this.setup(context)
    else if(typeof Worker!=='undefined'){
      try {
        this.worker=new Worker(import.meta.url,{type:'module'})
        this.worker.onmessage=({data})=>{if(!this.bank)this.pcm=data}
      }catch{}
    }
  }
  setup(c) {
    this.ctx=c
    const limiter=c.createDynamicsCompressor()
    limiter.threshold.value=-10
    limiter.ratio.value=8
    limiter.attack.value=.002
    limiter.release.value=.16
    limiter.knee.value=8
    this.bus=c.createGain()
    this.out=c.createGain()
    this.out.gain.value=this.level
    if(c.createBiquadFilter){
      const low=c.createBiquadFilter(),high=c.createBiquadFilter(),level=c.createGain()
      low.type='lowpass';high.type='highpass'
      low.frequency.value=Math.min(22000,c.sampleRate*.48)
      high.frequency.value=9
      low.Q.value=high.Q.value=-3
      this.bus.connect(high).connect(low).connect(level).connect(limiter)
      this.radio={low,high,level,staticBus:limiter}
    }else this.bus.connect(limiter)
    limiter.connect(this.out).connect(c.destination)
    this.room=makeRoom(c,this.bus)
    this.worker?.terminate()
    this.bank={}
    for(const [name,channels] of Object.entries(this.pcm||makeBank())){
      const buffer=c.createBuffer(channels.length,channels[0].length,rate)
      channels.forEach((pcm,i)=>buffer.getChannelData(i).set(pcm))
      this.bank[name]=buffer
    }
    this.pcm=null
    this.active(this.running)
  }
  unlock() {
    const Context=globalThis.AudioContext || globalThis.webkitAudioContext
    if(!Context || this.failed) return
    try {
      if(!this.ctx)this.setup(new Context({latencyHint:'interactive'}))
      if(this.ctx.state==='suspended'||this.ctx.state==='interrupted') this.ctx.resume().catch(()=>{})
    } catch {
      this.failed=true
      this.bank=null
    }
  }
  volume(value) {
    this.level=Math.max(0,Math.min(1,value))
    if(this.out)this.out.gain.setTargetAtTime(this.level,this.ctx.currentTime,.015)
  }
  active(on) {
    this.running=!!on
    if(!this.bank)return
    this.bus.gain.setTargetAtTime(on?1:0,this.ctx.currentTime,.009)
    if(on && !this.wind){
      this.wind=this.play('air',1,1,null,0,true)
      this.covered=null
    } else if(!on) {
      for(const src of this.voices)src.stop(this.ctx.currentTime+.043)
      this.voices.clear()
      this.loops.clear()
      this.recentBrass.length=0
      this.wind=null
      this.game=this.lastJammer=this.rackMap=null
      this.motors.clear()
      this.landings.length=0
      this.lastRound=null
    }
  }
  ui(name) {
    if(name==='buy' && this.game && this.game.phase!=='buy'){
      if(!this.game.choosing)return
      name='tap'
    }
    if(this.bank && this.level && this.ctx.state!=='closed')
      this.play(name,1,1,null,0,false,true)
  }
  play(name, level=1, pitch=1, point=null, delay=0, loop=false, ui=false, handPan=0) {
    const c=this.ctx
    // Shed distant detail first. Reserve voices for the local weapon, incoming
    // damage and objective cues even during overlapping bursts.
    const important=!point || name==='beep' || name==='blast' || name==='blastField' || name==='pass' || name==='cut' || name==='signal'
    if(!this.bank[name] || (!loop && !ui && (this.voices.size>=budget-(important?0:7) || !this.level)))return
    if(point && !important){
      const {x,z}=this.game.view
      const d2=(point.x-x)**2+(point.z-z)**2
      if((d2>400 && !name.startsWith('gun')) || (d2>121 && this.voices.size>budget*.65))return
    }
    const src=c.createBufferSource()
    src.buffer=this.bank[name]
    src.playbackRate.value=pitch
    src.loop=loop
    const gain=c.createGain()
    gain.gain.value=level
    let node=src
    if(handPan && !point && c.createStereoPanner){
      const pan=c.createStereoPanner()
      pan.pan.value=handPan
      src.connect(pan)
      node=pan
    }else if(loop && c.createStereoPanner && name!=='air' && name!=='rain'){
      const pan=c.createStereoPanner()
      src.pan=pan.pan
      src.connect(pan)
      node=pan
    }else if(point && name==='pass' && c.createStereoPanner){
      // The wake crosses the listener's plane in a few milliseconds. Project
      // it onto the ear axis directly, avoiding a singular 3D azimuth at zero.
      const a=this.game.view, p=c.createStereoPanner()
      const pan=t=>{
        const x=point.x-a.x+t*point.dx, z=point.z-a.z+t*point.dz
        return (Math.cos(a.yaw)*x-Math.sin(a.yaw)*z)/Math.hypot(x,z,.21)
      }
      const start=c.currentTime+delay
      p.pan.setValueAtTime(pan(0),start)
      p.pan.linearRampToValueAtTime(pan(1),start+.015)
      p.pan.linearRampToValueAtTime(pan(4.5),start+.071)
      src.connect(p)
      node=p
    }else if(point){
      // Front, rear and distance follow head motion during long decays.
      const p=c.createPanner()
      p.channelCount=1
      p.panningModel='equalpower'
      p.distanceModel='inverse'
      p.refDistance=name==='blastField'?8:name.startsWith('gun')&&this.game.mode==='br'?5:3
      p.rolloffFactor=.67
      const g=this.game, a=g.view, siege=g.mode==='siege'
      const from=this.origin||{x:a.x,y:ear(a),z:a.z}
      const to={x:point.x,y:point.y??.16,z:point.z}
      let dist=separation(from,to), apparent=to
      if(dist>(siege ? .38 : 3)){
        const wall=g.wall(from,to,siege ? .995 : .975)
        const f=c.createBiquadFilter()
        f.type='lowpass'
        f.frequency.value=wall?1300:Math.max(2600,14000/(1+dist*.08))
        if(siege && wall){
          const soft=wall.mat==='wood'
          const aperture=dist<22 && !compact && /^(gun|cut|beep|signal|boot|latch|surge|panel|hook)/.test(name)
            ? bend(g,from,to,dist):null
          if(aperture){
            apparent=aperture.p
            dist=aperture.total
            const extra=dist-separation(from,apparent)
            f.frequency.value=1700+4660*apparent.width
            gain.gain.value*=(.35+.48*apparent.width)/(1+extra*.113)
          }else{
            f.frequency.value=soft?1670:774
            gain.gain.value*=soft ? .59 : .31
          }
        }
        f.Q.value=.15
        src.connect(f)
        node=f
      }
      p.setPosition(apparent.x,apparent.y,apparent.z)
      delay+=Math.min(.385,dist/343)
      node.connect(p)
      node=p
    }
    node.connect(gain).connect(ui?this.out:name==='hash'&&this.radio?this.radio.staticBus:this.bus)
    if(loop || /^(dying|pain|effort|breath|brass)/.test(name))src.fader=gain.gain
    if(this.room && (roomSources.test(name) || reloadClips[name]))gain.connect(this.room.reverb)
    if(!ui) {
      this.voices.add(src)
      src.onended=()=>this.voices.delete(src)
    }
    src.start(c.currentTime+delay)
    return src
  }
  passBy(e,a) {
    if(this.ctx.currentTime<this.nextPass)return
    const dx=e.tx-e.x,dy=e.ty-e.y,dz=e.tz-e.z
    const t=((a.x-e.x)*dx+(ear(a)-e.y)*dy+(a.z-e.z)*dz)/(dx*dx+dy*dy+dz*dz)
    if(!(t>0 && t<1))return
    const scale=1/Math.hypot(dx,dy,dz)
    const near={x:e.x+dx*t,y:e.y+dy*t,z:e.z+dz*t,dx:dx*scale,dy:dy*scale,dz:dz*scale}
    const d=Math.hypot(near.x-a.x,near.y-ear(a),near.z-a.z)
    if(d>.21 && d<1.84){
      this.play('pass',1.37-d*.56,.86+random()*.29,near,t/scale/795)
      this.nextPass=this.ctx.currentTime+.052
    }
  }
  brass(a) {
    // Let a casing bounce on the ground to the ejection side. Thin out the
    // clinks in long bursts so footsteps and other shooters remain distinct.
    const now=this.ctx.currentTime
    if(now<this.nextBrass || this.voices.size>=budget*.71)return
    this.nextBrass=now+.16
    const side=(a.lost.ra?-1:1)*(1.14+random()*.42)
    // The extractor throws brass slightly rearward, not on the ear axis.
    const back=.21+random()*.17
    const landing={x:a.x+Math.cos(a.yaw)*side+Math.sin(a.yaw)*back,y:(a.y||0)+.04,
      z:a.z-Math.sin(a.yaw)*side+Math.cos(a.yaw)*back}
    const shell=a.weapon===4
    const src=this.play(random()<.5?'brass0':'brass1',shell ? .26 : .31,(shell ? .64 : .95)+random()*.12,landing,.59+random()*.09)
    if(src){
      this.recentBrass.push(src)
      if(this.recentBrass.length>6)this.recentBrass.shift()
    }
  }
  handling(g) {
    // Advance only through observed animation states. Interrupting a reload
    // or lowering a weapon cancels later cues without touching the audio clock.
    if(this.lastPlayer!==g.player){
      this.lastPlayer=g.player
      this.actions.clear()
    }
    for(const a of g.actors){
      if(!a.alive || a.dummy || a.flight || a.vehicle || a.weapon<0 || a.weapon==null)continue
      const own=a===g.view
      if(!own && (a.x-g.view.x)**2+(a.z-g.view.z)**2>100)continue
      let state=this.actions.get(a)
      if(state && state.life!==a.life)state=null
      if(!state || state.weapon!==a.weapon){
        if(state && own && g.phase!=='buy'){
          this.play('cloth',1.1)
          this.play('pouch',.69,1,null,.095)
        }
        const intro=!state && own && g.phase==='buy' && a.weapon===1 && g.elapsed<.4
        state={life:a.life,weapon:a.weapon,drawAt:intro?null:g.elapsed+(state ? .24 : .22),intro}
        this.actions.set(a,state)
      }
      if(state.drawAt!=null && g.elapsed>=state.drawAt){
        if(own && !a.reload && !a.heat)this.play('release',.49,mechanismPitch[a.weapon]*.92)
        state.drawAt=null
      }
      if((a.weapon===2 || a.weapon===4 || a.weapon===8) && g.events.some(e=>e.type==='shot' && e.id===a.id)){
        state.boltAt=g.elapsed
        state.dropped=false
      }
      let cues,t
      if(a.checkAt!=null || a.inspectAt!=null || a.reload>0)state.intro=false
      if(state.intro && g.phase==='buy' && g.elapsed<.86){
        cues=introCues
        t=g.elapsed
      }else if(a.reload>0){
        state.boltAt=null
        cues=reloadTrack(a)
        t=1-a.reload/a.reloadTime
      }else if(state.boltAt!=null && g.elapsed-state.boltAt<.72){
        cues=a.weapon===4?pumpCues:a.weapon===8?mauserBolt:granitBolt
        t=g.elapsed-state.boltAt
        if(own && !state.dropped && t>=(a.weapon===4 ? .27 : .335)){
          this.brass(a)
          state.dropped=true
        }
      }else if(own && !a.lost.la && !a.lost.ra && a.checkAt!=null && g.elapsed-a.checkAt<1.65){
        cues=checkCues
        t=g.elapsed-a.checkAt
      }else if(own && a.inspectAt!=null && g.elapsed-a.inspectAt<2.8){
        cues=inspectCues
        t=g.elapsed-a.inspectAt
      }
      if(cues!==state.cues || t<state.t)state.index=0
      state.t=t
      state.cues=cues
      if(!cues)continue
      while(state.index<cues.length && t>=cues[state.index][0]){
        const [at,name,level,pan=.09]=cues[state.index++]
        // Walking into earshot or changing spectators mid-action must not
        // collapse a whole sequence of previously unheard sounds to one frame.
        if((t-at)*(a.reload>0?a.reloadTime:1)>.16)continue
        const pitch=(name.startsWith('gran') ? .94 : mechanismPitch[a.weapon])*(.982+random()*.036)
        const origin=own?null:{x:a.x,y:ear(a)-.34,z:a.z}
        this.play(name,own?level:level*.6,pitch,origin,0,false,false,own?pan:0)
      }
    }
  }
  // Keep the pitch of each speaker consistent. A mortal hit fades the
  // previous grunt or breathing before the last exhalation can start.
  voice(g,a,kind,point,urgent=false) {
    if(!a)return
    const now=this.ctx.currentTime, local=a===g.view || a===g.player
    const dying=kind==='dying', breath=kind==='breath'
    if(!local && !urgent && now<this.nextReaction)return
    if(!local && Math.hypot(g.view.x-a.x,g.view.z-a.z)>(urgent?20:13))return
    let actor=this.vocals.get(a)
    if(!actor || actor.life!==a.life){
      actor={life:a.life,next:0,pitch:.89+.13*((a.id*17+2)%11)/10}
      this.vocals.set(a,actor)
    }
    if(now<actor.next && (!dying || actor.dying) && !(actor.breath && !breath))return
    const previous=actor.source
    if(previous && this.voices.has(previous)){
      previous.fader.setTargetAtTime(0,now,.011)
      previous.stop(now+.054)
    }
    const group=a.id%3
    const n=dying?4:kind==='pain' && group===0?3:kind==='pain'?2:3
    let variant=Math.floor(random()*n)
    if(variant===actor.last)variant=(variant+1)%n
    actor.last=variant
    if(kind==='pain')variant+=[0,3,5][group]
    const clip=kind+variant
    const level=breath ? (a.hp<=35 ? .123 : .081) : dying ? .36 : .32
    const pitch=actor.pitch+random()*.048
    const origin=local ? null : {x:point.x,y:dying?(a.y||0)+Math.min(1.09,a.eyeHeight??1.55):ear(a)-.05,z:point.z}
    actor.source=this.play(clip,level*(local?1:1.47),pitch,origin,breath ? 0 : dying ? .116 : .069)
    actor.breath=breath
    actor.dying=dying
    actor.next=now+(breath?1.11/pitch:dying?1.64:.59+random()*.22)
    if(!local)this.nextReaction=now+(dying ? .48 : .23)
  }
  impact(g,e,own) {
    const body=e.mat==='body', head=e.zone==='head'
    const strong=body && (e.damage>=65 || e.lost || e.hp===0)
    if(e.cause==='zone'){
      if(own || !e.hp)this.voice(g,g.actors[e.target],e.hp?'breath':'dying',e,own)
      return
    }
    const armor=head && !e.rupture && (g.mode!=='br' || g.actors[e.target]?.bag?.helmet)
    const kind=body ? (armor?'helmet':strong?'heavy':'body') :
      e.mat==='vehicle'?'metal':e.mat==='ground'?'turf0':e.mat
    const pitch=body ? .94+random()*.12 : .89+random()*.22
    const direct=own || e.target===g.view.id || e.target===g.player.id
    if(body){
      const reaction=e.hp===0?'dying':strong?'effort':'pain'
      this.voice(g,g.actors[e.target],reaction,e,direct)
    }
    this.play(kind,own?1.08:.8,pitch,e,.012)
    if(!body){
      const incidence=Math.abs(e.dx*e.nx+e.dy*e.ny+e.dz*e.nz)
      const angle=kind==='metal' ? .5 : kind==='concrete' ? .18 : 0
      if(incidence<angle && this.voices.size<budget*.76)
        this.play('ricochet',.93-incidence,.82+random()*.39,e,.028)
      return
    }
    if(g.gore!==false){
      const detached=e.lost || (head && e.rupture)
      if(detached)this.play('tear',own ? .55 : .44,pitch,e,.038)
      else if(this.voices.size<budget*.78)this.play(random()<.5?'spray0':'spray1',strong ? .48 : .31,pitch,e,.027)
    }
    if(e.target===g.view.id || e.target===g.player.id)this.play('ouch',strong?1.05:.79)
    else if(own && !strong)this.play('confirm',.53,head?1.25:1,null,.032)
  }
  // Many fragments can hit the same surface in a single frame. Keep the
  // clearest contact of each material and let the rest contribute energy.
  debris(g){
    const groups={}
    const now=this.ctx.currentTime
    for(const e of g.events){
      let kind
      if(e.type==='fragment')kind=/^(helmet|goggles|radio|armor)$/.test(e.segment)?'gearDrop':'fragment'
      else if(e.type==='organ')kind='viscera'
      else if(e.type==='tear')kind='rupture'
      else continue
      if(now<this.nextDrop[kind])continue
      const mass=e.weight??.036
      const distance=Math.hypot(g.view.x-e.x,g.view.z-e.z,ear(g.view)-e.y)
      if(distance>24)continue
      const score=(mass+.015)/(distance+2)
      const cluster=groups[kind] ||= {score:0,count:0}
      if(score>cluster.score)Object.assign(cluster,{e,mass,score})
      cluster.count++
    }
    // Shells usually land at the same instant as fragments. Duck only
    // overlapping ejections so a soft contact never reads as a metal clink.
    if(groups.viscera || groups.fragment || groups.rupture){
      for(const src of this.recentBrass)if(this.voices.has(src))
        src.fader.setTargetAtTime(.016,now,.014)
      this.nextBrass=Math.max(this.nextBrass,now+.22)
      delete groups.gearDrop
      this.nextDrop.gearDrop=now+.26
    }
    for(const [kind,{e,mass,count}] of Object.entries(groups)){
      const organ=kind==='viscera', tear=kind==='rupture'
      if(!tear && this.voices.size>=budget*.74)continue
      const gain=organ ? .28+mass*3.35 : tear ? .41 : kind==='gearDrop' ? .16 : .36
      let name=kind
      if(organ){
        this.lastOrgan=((this.lastOrgan??0)+1+Math.floor(random()*4))%5
        name+=this.lastOrgan
      }else if(kind==='fragment' && random()<.5)name+='B'
      const pitch=(organ?1.09-mass*2.7:.91)+random()*.081
      const speed=e.speed!=null ? Math.min(1.13,.53+Math.abs(e.speed)*.091) : 1
      this.play(name,gain*speed*Math.min(1.26,1+Math.log(count)*.12),pitch,e,tear ? .043 : .004)
      this.nextDrop[kind]=now+(tear ? .157 : organ ? .119 : .15)
    }
  }
  // Mirror the shooter across a vertical face. The path from the mirror to the
  // listener meets that face at the bounce point. Only unobstructed paths count.
  reflect(g,e,own,pitch) {
    const a=g.view
    if(this.voices.size>budget*.63 || Math.hypot(a.x-e.x,a.z-e.z)>14)return
    const eye={x:a.x,y:ear(a),z:a.z}, paths=[]
    // The island contains thousands of trunks. Query just the shooter's
    // spatial cell, and treat its roofs separately from the vertical faces.
    const island=g.mode==='br', siege=g.mode==='siege', walls=island||siege?g.spatial.near(e.x,e.z):g.rects
    for(const wall of walls){
      if(wall.kind==='tree' || wall.h<Math.min(eye.y,e.y) || wall.low>Math.max(eye.y,e.y))continue
      const {x0,x1,z0,z1,mat}=wall
      const wx=Math.max(x0,Math.min(x1,e.x)), wz=Math.max(z0,Math.min(z1,e.z))
      // Both endpoints must lie in front of this face, on the same side.
      if((e.x-wx)*(a.x-wx)>0){
        const t=(wx-e.x)/(2*wx-e.x-a.x)
        const z=e.z+(a.z-e.z)*t,y=e.y+(eye.y-e.y)*t
        if(z>=z0 && z<=z1 && y>=wall.low && y<=wall.h)paths.push({x:wx,y,z,mat})
      }
      if((e.z-wz)*(a.z-wz)>0){
        const t=(wz-e.z)/(2*wz-e.z-a.z)
        const x=e.x+(a.x-e.x)*t,y=e.y+(eye.y-e.y)*t
        if(x>=x0 && x<=x1 && y>=wall.low && y<=wall.h)paths.push({x,y,z:wz,mat})
      }
    }
    for(const c of island||siege?walls:g.ceilings||[]){
      if((siege && c.h-c.low>.82) || (island && c.kind!=='roof') || c.low<=Math.max(e.y,eye.y))continue
      const t=(c.low-e.y)/(2*c.low-eye.y-e.y)
      const mx=e.x+t*(a.x-e.x),mz=e.z+t*(a.z-e.z)
      if(mx>=c.x0 && mx<=c.x1 && mz>=c.z0 && mz<=c.z1)
        paths.push({x:mx,y:c.low,z:mz,mat:c.mat})
    }
    for(const p of paths){
      p.from=Math.hypot(e.x-p.x,e.y-p.y,e.z-p.z)
      p.length=p.from+Math.hypot(a.x-p.x,eye.y-p.y,a.z-p.z)
    }
    paths.sort((p,q)=>p.length-q.length)
    let remaining=own?2:1, previous
    for(let i=0;i<Math.min(8,paths.length);i++){
      const p=paths[i]
      if(p.length>30 || !remaining)break
      if(previous && Math.hypot(previous.x-p.x,previous.z-p.z)<1)continue
      if(g.wall(e,p,.999) || (!own && g.wall(eye,p,.999)))continue
      const gain=p.mat==='wood' ? .19 : p.mat==='metal' ? .45 : .37
      // play() adds the second leg's travel time and listener attenuation.
      this.play('return'+e.weapon,gain/(1+p.from*.067),pitch,p,p.from/343)
      previous=p
      remaining--
    }
  }
  // Engine and wind layers use long-running voices. Updating their pitch,
  // panning and gain preserves turbine phase as the source passes the listener.
  layer(key,name,volume,speed,point=null) {
    let src=this.loops.get(key)
    if(!src){
      src=this.play(name,0,speed,null,0,true)
      if(!src)return
      this.loops.set(key,src)
    }
    src.live=true
    const now=this.ctx.currentTime
    if(now-src.tickTime<.03)return
    const jet=name==='jet'
    if(point){
      const a=this.game.view
      const dx=point.x-a.x,dz=point.z-a.z
      const dist=Math.hypot(dx,dz,(point.y??0)-(this.game.mode==='siege'?ear(a):a.y||0))
      const pan=(Math.cos(a.yaw)*dx-Math.sin(a.yaw)*dz)/Math.max(1,dist)
      src.pan?.setTargetAtTime(pan,now,jet ? .012 : .042)
      if(src.distance!=null){
        const radial=(dist-src.distance)/Math.max(.02,now-src.tickTime)
        speed*=343/(343+Math.max(-91,Math.min(91,radial)))
      }
      src.distance=dist
    }
    src.tickTime=now
    src.fader.setTargetAtTime(volume,now,jet ? .013 : .071)
    src.playbackRate.setTargetAtTime(speed,now,jet ? .027 : .098)
  }
  // The microphone follows the selected unit. Give the mixer its own view
  // instead of moving the player or the spectator inside the simulation.
  monitor(g,now) {
    const unit=g.mode==='siege' && g.reconView?.(g.view)
    const id=unit ? g.view.reconId : null
    const jammed=!!unit?.jammed
    if(id!==this.feed || jammed!==this.noSignal){
      if(unit && !jammed)this.play('tune',.75,this.noSignal ? 1.25 : 1)
      if(!unit && this.feed!=null)this.play('release',.32,1.28)
      if(jammed)this.play('dropout',.83)
      this.feed=id
      this.noSignal=jammed
      // A narrower bandwidth and low-cut are characteristic of the radio
      // link. Sweep both filters to avoid a click on a mid-burst switch.
      if(this.radio){
        const high=Math.min(this.ctx.sampleRate*.48,unit ? (jammed?794:5410) : 22000)
        this.radio.low.frequency.setTargetAtTime(high,now,.021)
        this.radio.high.frequency.setTargetAtTime(unit?171:9,now,.024)
        this.radio.level.gain.setTargetAtTime(jammed ? .046 : unit ? .86 : 1,now,.021)
      }
    }
    if(!unit)return g
    const view={...unit,eyeHeight:0,team:g.view.team,id:-1,yaw:unit.yaw||0,pitch:unit.pitch||0}
    return Object.create(g,{view:{value:view}})
  }
  surveillance(g,now){
    if(this.noSignal)this.layer('hash','hash',.298,1)
    if(!g.recon?.length)return
    const active=[]
    for(const d of g.recon){
      if(!d.alive || d.jammed)continue
      const drone=d.kind==='drone'
      const operator=d.id===this.feed
      const dist=operator?0:separation(this.origin,d)
      if(dist>(drone?12:5))continue
      let state=this.motors.get(d.id)
      if(!state){
        state={yaw:d.yaw,pitch:d.pitch,when:now,slide:0,inspect:0}
        this.motors.set(d.id,state)
      }
      if(drone){
        if(d.grounded===false)state.fall=Math.max(state.fall||0,-(d.vy||0))
        else if(state.fall){
          if(state.fall>1.25)this.play('gearDrop',Math.min(.19,state.fall*.027),1.23,d)
          state.fall=0
        }
      }
      // Other players' revs retain direction and obstruction through a wall.
      // A fixed surveillance camera only makes noise when its gimbal moves.
      const turn=Math.hypot(d.pitch-state.pitch,Math.atan2(Math.sin(d.yaw-state.yaw),Math.cos(d.yaw-state.yaw)))
      const dt=Math.max(.005,now-state.when)
      const drive=drone ? Math.min(1,Math.abs(d.speed||0)/5) : Math.min(1,turn/dt*.6)
      state.slide=Math.max(drive,state.slide*Math.exp(-dt*17))
      state.pitch=d.pitch;state.yaw=d.yaw;state.when=now
      if(!(state.slide>.05))continue
      if(!operator && (now>=state.inspect || state.revision!==g.map.revision)){
        state.inspect=now+.096
        state.revision=g.map.revision
        const wall=g.wall(this.origin,d,.985)
        state.loss=!wall?1:wall.mat==='wood' ? .39 : .16
      }
      const loss=operator?1:(state.loss??1)
      const gain=loss*Math.max(0,1-dist/(drone?12:5))**1.4
      if(gain>.02)active.push({d,gain,drone,operator,drive:state.slide})
    }
    active.sort((a,b)=>b.gain-a.gain)
    for(const {d,gain,drone,operator,drive} of active.slice(0,compact?2:4)){
      const point=operator?null:d
      const level=gain*(operator ? .061 : .104)*Math.sqrt(drive)
      if(drone){
        this.layer('motor'+d.id,'traction',level,.67+drive*.56,point)
        if(gain>.47 && d.grounded!==false)this.layer('roller'+d.id,'wheels',level*.72,.55+drive*.62,point)
      }else this.layer('swivel'+d.id,'swivel',level*.52,.7+drive*.36,point)
    }
  }
  // Delay secondary impacts by the drop height. Resolve their position at
  // scheduling time but pan and occlude at contact so an open hatch, a new
  // breach or a camera switch between fracture and landing sounds correct.
  scatter(g,e,large=false,stone=false){
    if(this.landings.length>17 || separation(this.origin,e)>15)return
    if(!large){
      if(this.nextChip>g.elapsed)return
      this.nextChip=g.elapsed+.171
    }
    for(let i=0;i<(large?3:1);i++){
      const x=e.x+(random()-.5)*(large?2:.73),z=e.z+(random()-.5)*(large?2:.73)
      const h=e.y+(large?random()*.45:0),floor=g.spatial.ground(x,z,h+.01)
      // Use the same accelerated gravity as the rendered fragments.
      const up=(large?2.7:1.1)*random()
      const t=(up+Math.sqrt(up*up+27*Math.max(.05,h-floor)))/13.5+.018+i*.071
      const name=i===0&&large ? stone?'plaster':'beam' : stone?'chipsB':'chips'
      const gain=(large ? .25 : .113)/(1+i*.26)
      this.landings.push({when:g.elapsed+t,point:{x,y:floor+.06,z},name,gain})
    }
  }
  landingSounds(g){
    if(this.lastRound!==g.round){
      this.lastRound=g.round
      this.landings.length=0
      this.motors.clear()
      this.nextChip=0
    }
    for(let i=this.landings.length-1;i>=0;i--){
      const d=this.landings[i]
      if(g.elapsed<d.when)continue
      this.landings.splice(i,1)
      if(this.voices.size<budget*.74)this.play(d.name,d.gain,.84+random()*.36,d.point)
    }
  }
  environment(g,covered) {
    const a=g.view,br=g.mode==='br',now=this.ctx.currentTime
    for(const src of this.loops.values())src.live=false
    const airborne=a.flight, onboard=airborne==='plane'
    const wind=g.map.reactor?.055:onboard ? .19 : covered ? (g.mode==='siege' ? .16 : .45) : a.vehicle ? .63 : 1
    if(this.wind && this.wind.level!==wind){
      this.wind.level=wind
      this.wind.fader.setTargetAtTime(wind,now,.095)
    }
    if(br){
      if(g.zone?.shrinking && !this.shrinking && a.alive)this.play('boundary')
      this.shrinking=g.zone?.shrinking
      if(!airborne)this.layer('field','meadow',a.vehicle||covered ? .018 : .057,1)
      const plane=g.plane
      if(onboard)this.layer('cabin','plane',.294,.945)
      else if(plane?.active){
        const d=Math.hypot(a.x-plane.x,a.z-plane.z,(a.y||0)-plane.y)
        if(d<335)this.layer('pass','planeFar',.216/(1+d/63),.914,plane)
      }
      if(airborne && !onboard){
        const open=airborne==='chute'
        const airspeed=Math.min(1,Math.hypot(a.vx||0,a.vy||0,a.vz||0)/62)
        this.layer('dive','windRush',open ? .139 : .141+airspeed*.28,open ? .73 : .86+airspeed*.46)
        if(open && now>=this.nextFabric){
          this.play('billow',.131+random()*.071,.73+random()*.41)
          this.nextFabric=now+.65+random()*1.14
        }
      }
      if(!onboard){
        const distance=p=>Math.hypot(p.x-a.x,p.z-a.z,(p.y||0)-(a.y||0))
        const cars=[]
        for(const v of g.vehicles||[]){
          if(!v.driver || !(v.hp>0))continue
          const d=distance(v)
          if(d<77)cars.push({v,d})
        }
        cars.sort((x,y)=>x.d-y.d)
        for(let i=0;i<Math.min(cars.length,compact?2:3);i++){
          const {v,d}=cars[i],inside=a.vehicle?.id===v.id
          const speed=Math.abs(v.speed)
          const gear=speed>24?3:speed>15?2:speed>7?1:0
          const rpm=.88+Math.min(1.13,speed/(8.2+gear*6.6))
          const gain=(.225+Math.min(.082,speed*.004))/(1+Math.max(0,d-3)*.116)
          this.layer('car'+v.id,v.type==='sedan'?'sedan':'motor',gain,rpm,inside?null:v)
          if(inside && speed>1.5)this.layer('road','windRush',Math.min(.148,speed*.005),.69+speed*.014)
        }
      }
    }else if(g.map.reactor){
      const d=Math.hypot(a.x,a.z)
      this.layer('rotor','turbine',.032+.159/(1+.012*d*d),1,{x:0,y:3.6,z:0})
      this.layer('vent','rackFan',.04+.037*Math.exp(-d*.08),.72)
    }else if(g.mode!=='siege'||g.variant===2)this.layer('rain','rain',covered ? .13 : .68,1)
    if(g.mode==='siege' && g.phase!=='end'){
      this.surveillance(g,now)
      if(this.rackMap!==g.map){
        this.rackMap=g.map
        this.racks=g.map.blocks.filter(b=>b.kind==='server').map(b=>({
          x:b.x,y:b.low+1.63,z:b.z-Math.sign(b.z)*(b.d*.5+.04)
        }))
      }
      if(a.y<-.2){
        const distance=Math.hypot(a.x-12.2,a.z+9.08)
        if(distance<9)this.layer('boilers','rackFan',.098*(1-distance/9),.56,{x:12.2,y:-2.3,z:-9.08})
      }
      if(covered)for(const rack of this.racks){
        if(Math.abs(ear(a)-rack.y)>1.7)continue
        const d=Math.hypot(rack.x-a.x,rack.z-a.z)
        if(d<4.8)this.layer('rackFan','rackFan',.075*(1-d/4.8),1,rack)
      }
      // Only one nearby emitter at a time. Re-evaluate obstruction as the
      // listener moves or a barrier is breached. An EMP silences both cues.
      let emitter,nearest=5.85
      for(const d of g.devices||[]){
        if(d.until>g.clock || d.paused)continue
        if(d.kind==='jammer'){
          const distance=Math.hypot(d.x-a.x,d.y-ear(a),d.z-a.z)
          if(distance<nearest){emitter=d;nearest=distance}
        }else if(d.kind==='charge'){
          const left=d.detonateAt-g.clock,stage=left<.34?2:left<.96?1:0
          if(stage>(this.armed.get(d)||0)){
            this.armed.set(d,stage)
            this.play('signal',.74,1.32+stage*.12,d)
          }
        }
      }
      if(emitter){
        if(now>=this.nextRF || this.lastJammer!==emitter){
          this.attenuation=g.wall({x:a.x,y:ear(a),z:a.z},emitter,.991) ? .24 : 1
          this.nextRF=now+.087
          this.lastJammer=emitter
        }
        this.layer('interference','interference',.156*(1-nearest/5.85)*this.attenuation,1,emitter)
      }
    }
    if(g.rockets?.length && !onboard){
      let closest,d=44
      for(const r of g.rockets){
        const range=Math.hypot(r.x-a.x,r.z-a.z,r.y-ear(a))
        if(range<d){closest=r;d=range}
      }
      if(closest)this.layer('projectile','jet',.422/(1+d*.082),1.27,closest)
    }
    for(const [key,src] of this.loops)if(!src.live){
      src.fader.setTargetAtTime(0,now,.043)
      src.stop(now+.19)
      this.loops.delete(key)
    }
  }
  siegeEvent(g,e,own,d2) {
    const point=own ? null : e
    const pitch=.93+.14*random()
    switch(e.type){
      case 'recon': {
        const here=e.reconId===this.feed
        if(e.action==='scan'){
          this.play('rangefind',here ? .9 : .51,pitch,here?null:e)
        }else if(e.action==='jump'){
          this.play('release',.56,1.26*pitch,e)
          this.play('latch',.152,1.67*pitch,e,.053)
        }else if(e.action==='break'){
          this.play('panel',.23,1.55*pitch,e)
          this.play('dropout',.57,.73,e,.009)
          this.scatter(g,e)
        }else if(e.action==='on' && e.kind==='drone'){
          this.play('hook',.125,1.18,e)
        }
        return
      }
      case 'install':
        if(d2>225)return
        if(e.action==='driver'){
          this.play('servo',.114,pitch*(1.12+.09*e.stroke),e)
          this.play('fastener',.17,pitch*.96,e,.09)
          this.play('seat',.19,pitch*.88,e,.145)
        }else if(e.action==='start'){
          this.play('webbing',.55,pitch,point)
          if(e.kind==='reinforce')this.play('panel',.26,pitch*.84,e,.25)
          else this.play('pouch',.42,pitch*1.09,point,.065)
        }else if(own)this.play('cloth',.49,pitch,point)
        return
      case 'board': {
        const wall=g.map.panels[e.panel]
        const axis=wall?.axis==='x'?'x':'z'
        // Place the latch on the face, not inside the newly solid panel.
        const face={x:e.x,y:e.y,z:e.z}
        face[axis]+=.12*Math.sign(this.origin[axis]-e[axis])
        // First slat is braced, then pinned and locked. Sequence matches the
        // player's 1.18 second placement window.
        this.play('slat1',.37,pitch,face)
        if(d2<169){
          this.play('fastener',.097,pitch,face,.17)
          this.play('slat0',.41,pitch,face,.417)
          this.play('seat',.49,pitch*.88,face,.779)
          this.play('board',.231,pitch,face,.914)
        }
        return
      }
      case 'stance':
        if(d2<77){
          this.play('cloth',own ? .92 : .67,pitch,point)
          if(e.stance==='prone')this.play('pack',.146,pitch*.77,point,.153)
        }
        return
      case 'rappel':
        if(e.action==='move'){
          if(d2<137)this.play('rope',own ? .52 : .71,pitch,point)
        }else{
          this.play(e.action==='on'?'hook':'buckle',own ? .29 : .34,pitch,point)
          this.play('webbing',.71,pitch*.81,point,.07)
        }
        return
      case 'crumble': {
        const now=this.ctx.currentTime
        if(now<(this.snapTimes[e.id]||0) || d2>361)return
        this.snapTimes[e.id]=now+.056
        this.splinter=(this.splinter+1+(random()<.5?1:0))%3
        this.play('snap'+this.splinter,own ? .48 : .39,pitch,e,.012)
        if(e.weapon===4 || e.weapon===10 || e.weapon===2)this.play('board',.22,pitch,e,.02)
        this.scatter(g,e)
        return
      }
    }
    // A deployed device has a world location even if it belongs to the
    // listener. Never attach its remote detonation or warning to the camera.
    const at=(name,level,speed=1,t=0)=>this.play(name,level,speed,e,t)
    switch(e.kind){
      case 'thermal':case 'breach':
        this.scatter(g,e,true,e.kind==='thermal')
        at('cut',1.1,pitch)
        if(e.kind==='thermal'){
          at('panel',.49,pitch*.68,.065)
          at('rubble',.41,.85,.119)
        }else at('fracture',.46,.91,.018)
        at('crash',.61,pitch,.09)
        break
      case 'charge':
        at('seat',.71,pitch)
        at('servo',.095,1.29,.064)
        at('signal',.69,1.23,.24)
        break
      case 'emp': at('surge',.94,pitch);at('pulseSwitch',.19,1.11,.13);break
      case 'scan': at('sweep',1);break
      case 'jammer': at('pouch',.83,pitch);at('pulseSwitch',.18,.83,.07);break
      case 'trap': at('latch',.28,1.47);break
      case 'sensor': at('insert',.78);at('sweep',.7,1.42,.065);break
      case 'reinforce':
        at('panel',.37,pitch)
        at('servo',.087,1.63,.023)
        at('latch',.39,1.33,.232)
        break
      case 'ping': at('signal',1.06);break
      case 'break': at('snap1',.37,pitch*1.16);at('release',.52,.76,.048);break
      case 'zap': at('surge',.92,1.46);at('rack',.74,1.37,.018);break
    }
  }
  update(g,dt) {
    if(!this.running || !this.bank || !this.level)return
    g=this.monitor(g,this.ctx.currentTime)
    const a=g.view, listener=this.ctx.listener
    const sy=Math.sin(a.yaw), cy=Math.cos(a.yaw), sp=Math.sin(a.pitch), cp=Math.cos(a.pitch)
    this.origin=a.lean && g.eye ? g.eye(a) : {x:a.x,y:ear(a),z:a.z}
    listener.setPosition(this.origin.x,this.origin.y,this.origin.z)
    listener.setOrientation(-sy*cp,sp,-cy*cp,sy*sp,cp,cy*sp)
    this.game=g
    const br=g.mode==='br',siege=g.mode==='siege',covered=!a.flight && sheltered(g,a)
    if(siege)this.landingSounds(g)
    this.environment(g,covered)
    if(covered!==this.covered || this.br!==br || this.siege!==siege){
      this.siege=siege
      this.covered=covered
      this.br=br
      const mix=siege ? (covered ? .39 : .082) : covered ? .33 : br ? .053 : .14
      this.room?.level.setTargetAtTime(mix,this.ctx.currentTime,.16)
    }
    const coast=!br&&!g.map.reactor&&(!siege||g.variant===2)
    if(coast)this.thunder-=dt
    if(coast&&this.thunder<0){
      this.thunder=23+random()*21
      this.play('thunder',.53+random()*.27,.86+random()*.23)
    }
    if(coast)this.gulls-=dt
    if(coast&&this.gulls<0){
      this.gulls=29+random()*14
      const angle=random()*tau, pitch=.89+random()*.19
      const bird={x:a.x+6*Math.cos(angle),y:8,z:a.z+6*Math.sin(angle)}
      this.play('seabird',.064,pitch,bird)
      if(random()<.48)this.play('gull1',.24,pitch,{...bird,x:bird.x+2},1.66)
    }
    if((this.phase==='buy'||this.phase==='prep') && g.phase==='live') this.play('go')
    this.phase=g.phase
    if(a.progress && Math.floor(a.progress*8)!==Math.floor(this.charge*8))this.play('tap',1.05,1+a.progress*.5)
    this.charge=a.progress
    // A shell's nine traces represent one acoustic event per victim and
    // one wall contact. Resolve the whole group before picking a reaction.
    const shells=new Map()
    const dm=g.mode==='dm' || br, now=this.ctx.currentTime
    if(this.lastListener!==a || !a.alive){
      this.exertion=0
      this.lastListener=a
    }
    if(a.alive && !a.flight && !a.vehicle){
      this.exertion=Math.max(0,Math.min(3.75,this.exertion+dt*(a.sprint?1.54:a.speed>3.1?1:-.87)))
      if(this.exertion>2.42 || (a.hp<=35 && this.exertion>.65))
        this.voice(g,a,'breath',a)
    }
    for(const e of g.events){
      const own=e.id===a.id
      const point=own?null:e
      const d2=own?0:(a.x-e.x)**2+(a.z-e.z)**2+(br||siege?(ear(a)-e.y)**2:0)
      if(br && a.flight==='plane' && !own)continue
      switch(e.type){
        case 'recon':
        case 'board':
        case 'install':
        case 'device':
        case 'crumble':
        case 'stance':
        case 'rappel':
          this.siegeEvent(g,e,own,d2)
          break
        case 'shot': {
          const pitch=.984+.032*random()
          if(!own && e.weapon!==9 && (dm || g.actors[e.id].team!==a.team))this.passBy(e,a)
          if(dm && d2>144){
            if(d2>(br?16900:1024) || now<this.nextDistantShot)break
            this.nextDistantShot=now+.096
          }
          this.lastShot=(this.lastShot+1+(random()<.5?1:0))%3
          this.play('gun'+e.weapon+this.lastShot,own ? 1 : dm ? .69 : .86,pitch,point)
          if(!dm || own || d2<42)this.reflect(g,e,own,pitch)
          if(own && e.weapon!==2 && e.weapon!==4 && e.weapon!==6 && e.weapon<8)this.brass(a)
          break
        }
        case 'hit': {
          if(!own && ((e.x-a.x)**2+(e.z-a.z)**2>(dm?121:400)) && e.target!==g.player.id)break
          if(siege && e.mat==='concrete' && d2<112)this.scatter(g,e,false,true)
          if(e.pellet==null)this.impact(g,e,own)
          else {
            const key=e.id+'/'+e.target
            const hit=shells.get(key)
            if(!hit)shells.set(key,{...e})
            else {
              hit.damage+=e.damage
              hit.hp=e.hp
              hit.lost ||= e.lost
              hit.rupture ||= e.rupture
              if(e.zone==='head')hit.zone='head'
            }
          }
          break
        }
        case 'penetration':
          if(e.tx!=null && this.voices.size<budget*.71){
            const exit={x:e.tx,y:e.ty,z:e.tz}
            const name=e.mat==='metal'?'metal':e.mat==='wood'?'wood':'concrete'
            this.play(name,.44,.74+random()*.14,exit,.021)
          }
          break
        case 'jump':
          if(e.flight){
            if(own){
              this.play('billow',.38,.858)
              this.play('webbing',.62,1.04,null,.074)
            }
          }else if(d2<81)this.play('cloth',own ? .84 : .52,1.1,point)
          break
        case 'chute':
          if(own || (d2<220 && now>=this.nextCallout)){
            this.play('canopy',own ? .53 : .29,.91+random()*.09,point)
            this.play('webbing',.68,.74,point,.174)
            this.nextCallout=now+.37
            if(own)this.nextFabric=now+1.17
          }
          break
        case 'vault':
          if(d2<81){
            this.play('pouch',.71,.89,point)
            this.play('gearDrop',.22,.96,point,.153)
          }
          break
        case 'land':
          if(d2<143){
            this.play('takeoff',Math.min(.53,.19+Math.abs(e.speed||4)*.03),.93+random()*.14,point)
            this.play('cloth',.72,.87,point,.118)
            if(e.flight)this.play('billow',.23,.72,point,.26)
          }
          break
        case 'drive':
        case 'exit':
          if(d2<324){
            this.play(e.type==='drive'?'doorIn':'doorOut',.36,.98+random()*.04,point)
            if(e.type==='drive')this.play('rev',.166,.93,point,.104)
          }
          break
        case 'zone':
          if(own && now>=this.nextZone){
            this.play('pulse',1,.98)
            this.play('pulse',.87,1.03,null,.58)
            this.nextZone=now+1.04
          }
          break
        case 'step': {
          if(d2>(dm?96:169))break
          const stance=siege && g.actors[e.id]?.stance
          if(stance==='prone'){
            this.play('cloth',own ? .5 : .59,.64+random()*.16,point)
            break
          }
          const turf=br && !g.map.towns?.some(t=>(t.x-e.x)**2+(t.z-e.z)**2<t.r*t.r)
          const outside=siege&&(e.y>g.map.roof-.12||e.y>=0&&!g.map.inside(e.x,e.z,0,e.y))
          const variant=this.steps++%4
          const grate=g.map.reactor&&e.y>2.95||siege&&g.variant===2&&e.y>=g.map.roof-.12
          const step=grate?'grate'+variant:outside&&g.variant!==2?'snow'+variant:siege&&!outside&&e.y>3.55?'timber'+variant:turf?'turf'+variant:'boot'+(variant+(sheltered(g,e)?0:4))
          this.play(step,(turf ? .31 : stance==='crouch' ? .56 : 1)*(own ? .235 : .34),.94+.12*random(),point)
          if(own && stance!=='crouch' && this.ctx.currentTime>=this.nextGear){
            this.nextGear=this.ctx.currentTime+.47
            this.play('webbing',.236,.87+random()*.2,null,.062)
          }
          break
        }
        case 'portal':
          if(!own)this.play('portal',.13,1.08,e)
          this.play('portal',own ? .175 : .117,1.27,own?null:{x:e.tx,y:e.ty,z:e.tz},.033)
          break
        case 'pickup':
          if(own){
            if(e.item==='health'||e.item==='ammo')this.play(e.item)
            if(e.item==='weapon')this.play('seat',.56,1.02)
            if(e.item==='med'||e.item==='pack'||e.item==='vest')this.play('pack',.235,.89+random()*.27)
            if(e.item==='helmet')this.play('release',.49,.97)
            this.play(e.item==='ammo'?'insert':'pouch',.69,1.14)
          }
          break
        case 'respawn':
          if(own)this.play('respawn')
          break
        case 'kill':
          if(own && e.target!==a.id && !(g.gore!==false && e.rupture))this.play('kill',.48,1,null,.052)
          if(!dm || d2<121)this.play('fall',.34,.93+.12*random(),{x:e.x,y:(g.actors[e.target]?.y||0)+.15,z:e.z},.367)
          break
        case 'beep':
          this.play('beep',1.16,g.time<6?1.14:1,e)
          break
        case 'explode':
          if(br || e.weapon===9){
            const d=Math.hypot(a.x-e.x,ear(a)-e.y,a.z-e.z)
            if(d<192){
              this.play('blastField',1.09,e.vehicle!=null ? .78 : .961+random()*.07,e)
              if(d<25)this.play('rubble',.57/(1+d*.14),.88+random()*.16,null,.021+d/343)
            }
          }else{
            this.play('blast',1.27,1,e)
            this.play('blast',.77,.78,null,.072)
          }
          break
        case 'plant':
        case 'defuse':
        case 'round':
          this.play(e.type)
          break
        case 'end':
          this.play(g.winner===0?'win':'loss',1,1,null,.38)
          break
      }
    }
    for(const e of shells.values())this.impact(g,e,e.id===a.id)
    if(g.gore!==false)this.debris(g)
    this.handling(g)
  }
}
