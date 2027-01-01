import * as THREE from 'three';

/* ---------- basics ---------- */
const $=id=>document.getElementById(id);
const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
const rand=(a,b)=>a+Math.random()*(b-a), pick=a=>a[Math.floor(Math.random()*a.length)];
const clamp=THREE.MathUtils.clamp, UP=V(0,1,0);
const a1=V(),a2=V(),a3=V(),O=new THREE.Object3D();

const renderer=new THREE.WebGLRenderer({canvas:$('c'),antialias:true,alpha:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2)); renderer.xr.enabled=true;
const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(50,1,.02,30); scene.add(camera);
scene.add(new THREE.HemisphereLight('#ffffff','#b89a80',2.2));
const sun=new THREE.DirectionalLight('#fff1d6',2.2); sun.position.set(-1,3,1.5); scene.add(sun);
/* Everything in the game lives on `desk`: origin on the desk top, +Z toward the player, metres. */
const desk=new THREE.Group(); scene.add(desk);
const EDGE=.13, FAR=-.42, SIDE=.34;       // near line the men stop at, their gate, half width
const head=V(0,.45,.5);                   // player's head in desk space
function resize(){
  if(renderer.xr.isPresenting)return;
  renderer.setSize(innerWidth,innerHeight,false); camera.aspect=innerWidth/innerHeight; camera.fov=camera.aspect<1?68:48; camera.updateProjectionMatrix();
}
addEventListener('resize',resize); resize();

/* ---------- modelling: many coloured parts in one mesh ---------- */
function part(geo,color,p=[0,0,0],s=1,r=[0,0,0]){
  const g=geo.index?geo.toNonIndexed():geo.clone(); O.position.set(...p);O.rotation.set(...r);Array.isArray(s)?O.scale.set(...s):O.scale.setScalar(s);O.updateMatrix();g.applyMatrix4(O.matrix);
  const c=new THREE.Color(color),n=g.attributes.position.count,a=new Float32Array(n*3);for(let i=0;i<n;i++)a.set([c.r,c.g,c.b],i*3);
  g.setAttribute('color',new THREE.BufferAttribute(a,3));return g;
}
function merge(ps){
  const out=new THREE.BufferGeometry();
  for(const k of ['position','normal','color']){const a=new Float32Array(ps.reduce((n,g)=>n+g.attributes[k].array.length,0));let o=0;for(const g of ps){a.set(g.attributes[k].array,o);o+=g.attributes[k].array.length}out.setAttribute(k,new THREE.BufferAttribute(a,3))}
  return out;
}
const paint=new THREE.MeshLambertMaterial({vertexColors:true});
const box=new THREE.BoxGeometry(1,1,1),ball=new THREE.SphereGeometry(1,14,10),cone=new THREE.ConeGeometry(1,1,12),cyl=new THREE.CylinderGeometry(1,1,1,12);
function between(m,a,b){m.position.copy(a).add(b).multiplyScalar(.5);a3.copy(b).sub(a);const l=a3.length()||1e-4;m.scale.set(1,l,1);m.quaternion.setFromUnitVectors(UP,a3.divideScalar(l))}

/* ---------- canvas text ---------- */
const F='"Lilita One",Impact,sans-serif',N='800 %px Nunito,system-ui,sans-serif';
function board(w,h,px,py){
  const c=document.createElement('canvas');c.width=px;c.height=py;const x=c.getContext('2d'),t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;
  const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({map:t,transparent:true}));
  return {m,x,c,draw(f){x.clearRect(0,0,px,py);f(x,px,py);t.needsUpdate=true}};
}
function rr(x,a,b,w,h,r,fill){x.fillStyle=fill;x.beginPath();x.roundRect(a,b,w,h,r);x.fill()}
function wrap(x,txt,w){const L=[];let l='';for(const k of txt.split(' ')){const n=l?l+' '+k:k;if(x.measureText(n).width>w&&l){L.push(l);l=k}else l=n}L.push(l);return L}

/* ---------- sound and the guide's voice ---------- */
const snd={
  ctx:null,clips:{},cur:null,
  start(){
    if(!this.ctx){try{this.ctx=new (window.AudioContext||window.webkitAudioContext)()}catch{return}
      const c=this.ctx;this.out=c.createGain();this.out.gain.value=.8;this.out.connect(c.destination);this.an=c.createAnalyser();this.an.fftSize=512;this.an.connect(this.out);this.wave=new Uint8Array(512);
      const b=this.buf=c.createBuffer(1,c.sampleRate,c.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1}
    this.ctx.resume?.().catch(()=>{});
  },
  async clip(k){return this.clips[k]??=fetch(voiceURL(k)).then(r=>r.arrayBuffer()).then(b=>this.ctx.decodeAudioData(b))},
  async say(k){
    if(!this.ctx)return 0; const id=this.id=(this.id||0)+1;
    try{const b=await this.clip(k);if(id!==this.id)return 0;this.cur?.stop();const s=this.cur=this.ctx.createBufferSource();s.buffer=b;s.connect(this.an);s.start();return b.duration}catch{return 0}
  },
  level(){if(!this.ctx)return 0;this.an.getByteTimeDomainData(this.wave);let m=0;for(const v of this.wave)m=Math.max(m,Math.abs(v-128));return Math.min(1,m/60)},
  env(vol,d,p){const c=this.ctx,g=c.createGain(),t=c.currentTime;g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.0008,t+d);if(p&&c.createStereoPanner){const s=c.createStereoPanner();s.pan.value=clamp((p.x-head.x)*2,-.8,.8);g.connect(s);s.connect(this.out)}else g.connect(this.out);return[g,t]},
  tone(f,to,d,type='sine',vol=.2,p){if(!this.ctx)return;const[g,t]=this.env(vol,d,p),o=this.ctx.createOscillator();o.type=type;o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(to,t+d);o.connect(g);o.start(t);o.stop(t+d)},
  noise(f,d,vol=.3,p){if(!this.ctx)return;const[g,t]=this.env(vol,d,p),s=this.ctx.createBufferSource(),q=this.ctx.createBiquadFilter();s.buffer=this.buf;q.type='bandpass';q.frequency.value=f;s.connect(q);q.connect(g);s.start(t,Math.random()*.5,d)},
  yell(p,s=1){const f=rand(800,1150)/s;this.tone(f,f*rand(.35,.5),.5,'sawtooth',.06,p)}, grunt(p,s=1){this.tone(520/s,760/s,.1,'square',.035,p)},
  flick(p){this.noise(1100,.09,.7,p);this.tone(260,90,.12,'triangle',.3,p)}, squash(p){this.tone(330,60,.2,'sine',.5,p);this.noise(500,.12,.6,p)},
  whoosh(p){this.noise(2600,.16,.16,p)}, clink(p){this.tone(1900,1300,.14,'triangle',.16,p)}, hit(){this.tone(140,55,.25,'triangle',.5);this.tone(900,500,.3,'sine',.1)},
  click(){this.tone(700,1050,.08,'triangle',.25)}, pop(p){this.tone(420,900,.1,'sine',.2,p)}, beat(){this.tone(62,42,.16,'sine',.7)}
};
const voiceURL=k=>window.VOICE?.[k]||`voice/${k}.mp3`;
const LINES=window.LINES||await fetch('lines.json').then(r=>r.json());

/* ---------- the little men ---------- */
function manGeo(tunic,metal,plume,face,shield){
  const k='#241310',p=[part(cyl,tunic,[0,.45,0],[.15,.3,.12]),part(cone,tunic,[0,.35,0],[.21,.22,.18]),part(cyl,'#6b4226',[0,.38,0],[.17,.04,.14]),
    part(ball,face,[0,.73,0],[.155,.155,.145]),part(new THREE.SphereGeometry(1,14,7,0,6.284,0,1.55),metal,[0,.76,0],[.18,.17,.17]),part(cyl,metal,[0,.765,0],[.195,.025,.19]),part(box,plume,[0,.96,-.02],[.045,.13,.26]),
    part(ball,'#fff',[-.06,.72,.115],[.042,.048,.035]),part(ball,'#fff',[.06,.72,.115],[.042,.048,.035]),part(ball,k,[-.053,.717,.145],.02),part(ball,k,[.053,.717,.145],.02),
    part(box,k,[-.062,.775,.14],[.08,.018,.02],[0,0,-.4]),part(box,k,[.062,.775,.14],[.08,.018,.02],[0,0,.4]),part(ball,face,[0,.69,.15],.028),part(ball,k,[0,.632,.118],[.05,.022,.03]),
    part(cyl,face,[.2,.5,.06],[.042,.22,.042],[-.7,0,.3])];
  if(shield)p.push(part(cyl,shield,[.24,.45,.17],[.17,.035,.17],[Math.PI/2,0,0]),part(ball,metal,[.24,.45,.19],[.05,.05,.03]));
  return merge(p);
}
const TYPES={
  spear:{name:'Spearman',h:.072,hp:1,sp:.055,geo:manGeo('#b3261e','#d9a53a','#b3261e','#e8b48c','#f3e4c4'),arm:'#e8b48c',leg:'#e8b48c',dmg:3.5},
  run:{name:'Sprinter',h:.06,hp:1,sp:.15,geo:manGeo('#2f8f5b','#b9c2c9','#f2b632','#c98d62'),arm:'#c98d62',leg:'#c98d62',dmg:2,rush:true},
  knight:{name:'Knight',h:.082,hp:3,sp:.042,geo:manGeo('#2b5d9b','#aeb9c2','#2b5d9b','#f0c3a0','#2b5d9b'),arm:'#aeb9c2',leg:'#8794a0',dmg:5},
  gun:{name:'Gunner',h:.072,hp:1,sp:.05,geo:manGeo('#3c4a57','#4a3426','#f2b632','#dca27c'),arm:'#3c4a57',leg:'#8a7a5c',dmg:3,gun:true},
  giant:{name:'Big one',h:.16,hp:6,sp:.035,geo:manGeo('#6a3b8c','#5b4a44','#e0701f','#e3a88a','#6b4226'),arm:'#e3a88a',leg:'#6b4226',dmg:9}
};
const MAX=44,SPEARS=90;
const inst=(geo,n,mat=paint)=>{const m=new THREE.InstancedMesh(geo,mat,n);m.frustumCulled=false;m.count=0;desk.add(m);return m};
for(const T of Object.values(TYPES)){
  T.body=inst(T.geo,MAX);
  T.armM=inst(merge([part(cyl,T.arm,[0,-.1,0],[.045,.24,.045]),part(ball,T.arm,[0,-.23,0],.055)]),MAX);
  T.legM=inst(merge([part(cyl,T.leg,[0,-.12,0],[.055,.26,.055]),part(box,'#4a2c1a',[0,-.25,.03],[.1,.07,.17])]),MAX*2);
}
/* spear: unit length along +Z, centred */
const spearM=inst(merge([part(cyl,'#8a5a30',[0,0,-.04],[.014,.92,.014],[Math.PI/2,0,0]),part(cone,'#dfe6ea',[0,0,.46],[.04,.16,.02],[Math.PI/2,0,0]),part(box,'#b3261e',[0,0,.36],[.035,.035,.04])]),SPEARS+MAX);
/* guns: stock at the origin, barrel along +Z */
const gunM=inst(merge([part(cyl,'#59636b',[0,.02,.3],[.03,.62,.03],[Math.PI/2,0,0]),part(cone,'#59636b',[0,.02,.6],[.06,.12,.06],[-Math.PI/2,0,0]),part(box,'#7a4a28',[0,-.01,.1],[.05,.07,.4]),part(box,'#7a4a28',[0,-.05,-.13],[.055,.13,.18],[.35,0,0]),part(box,'#f2b632',[0,.055,.02],[.03,.04,.05])]),MAX);
const ballM=inst(new THREE.SphereGeometry(1,10,8),SPEARS,new THREE.MeshLambertMaterial({color:'#33383d',emissive:'#ff7a1a',emissiveIntensity:.35}));
const shadowM=inst(new THREE.CircleGeometry(1,20).rotateX(-Math.PI/2),MAX,new THREE.MeshBasicMaterial({color:'#000',transparent:true,opacity:.28,depthWrite:false}));
const men=[],spears=[];
const spearLen=T=>T.h*1.15;
function spawn(type,o={}){
  if(men.length>=MAX)return null; const T=TYPES[type];
  const m={type,T,h:T.h,hp:T.hp,st:'walk',p:V(rand(-.05,.05),T.h/2,FAR+rand(0,.03)),v:V(),q:new THREE.Quaternion(),yaw:0,spin:V(),t:0,ph:rand(0,6),cool:rand(1.2,2.6),arm:0,armed:true,sq:1,safe:0,
    tx:rand(-SIDE+.05,SIDE-.05),tz:T.rush?EDGE:rand(-.16,.02),...o};
  men.push(m); snd.pop(m.p); return m;
}
function removeMan(m,puff=true){const i=men.indexOf(m);if(i<0)return;men.splice(i,1);for(const h of hands)if(h.held===m)h.held=null;if(puff)burst(m.p,'#fff',9,.25,.008)}
function fling(m,v,dmg=1){
  if(m.safe>0&&m.st!=='held')return; m.safe=.25; m.hp-=dmg; m.st='fly'; m.v.copy(v).clampLength(0,2.2); m.t=0; m.q.setFromAxisAngle(UP,m.yaw); m.spin.set(rand(-9,9),rand(-4,4),rand(-9,9));
  G.combo++; snd.flick(m.p); snd.yell(m.p,m.h/.07); burst(m.p,'#ffd75e',6,.3,.006); G.onFling?.(m);
}
function squash(m){
  if(m.safe>0)return; m.safe=.6;m.hp-=2;m.st='flat';m.t=0;m.sq=.14;m.p.y=m.h*.07;snd.squash(m.p);burst(m.p,'#ffd75e',10,.35,.007);G.onFling?.(m);
}
function ko(m){G.score++;removeMan(m);if(G.score%25===0&&G.step==='play')say(pick(['good1','good2']))}
const GRAV=3.2;
const onDesk=p=>Math.abs(p.x)<.62&&p.z>-.6&&p.z<.3;
function stepMan(m,dt){
  const T=m.T; m.t+=dt; m.safe=Math.max(0,m.safe-dt); m.arm=Math.max(0,m.arm-dt*3);
  if(m.st==='held')return;
  if(m.st==='fly'){
    m.v.y-=GRAV*dt; m.p.addScaledVector(m.v,dt); const s=m.spin.length(); if(s>.01)m.q.premultiply(O.quaternion.setFromAxisAngle(a1.copy(m.spin).divideScalar(s),s*dt));
    const r=m.h*.28;
    if(onDesk(m.p)&&m.p.y<r&&m.v.y<0&&m.p.y>-.08){
      const hard=-m.v.y; if(hard>1.15&&m.t>.05)m.hp--; m.p.y=r; m.v.y*=-.35; m.v.x*=.6;m.v.z*=.6; m.spin.multiplyScalar(.5); if(hard>.25)snd.tone(180,90,.07,'triangle',.14,m.p);
      if(m.v.length()<.14){m.st='down';m.t=0}
    }
    if(m.p.y<-.75||m.p.distanceTo(head)>3.5)ko(m); return;
  }
  if(m.st==='down'){if(m.hp<=0){if(m.t>.5)ko(m)}else if(m.t>1){m.st='walk';m.yaw=0;m.p.y=m.h/2;m.armed=true}return}
  if(m.st==='flat'){if(m.hp<=0){if(m.t>.6)ko(m)}else if(m.t>.9){m.sq=1;m.st='walk';m.p.y=m.h/2;snd.pop(m.p)}return}
  /* on foot */
  m.p.y=m.h/2; const dx=m.tx-m.p.x,dz=m.tz-m.p.z,d=Math.hypot(dx,dz); m.moving=d>.012;
  if(m.moving){const s=T.sp*dt/d;m.p.x+=dx*s;m.p.z+=dz*s;m.yaw+=Math.atan2(Math.sin(Math.atan2(dx,dz)-m.yaw),Math.cos(Math.atan2(dx,dz)-m.yaw))*Math.min(1,dt*8)}
  else m.yaw+=(Math.atan2(head.x-m.p.x,head.z-m.p.z)-m.yaw)*Math.min(1,dt*6);
  for(const n of men)if(n!==m&&n.st==='walk'){const x=m.p.x-n.p.x,z=m.p.z-n.p.z,l=Math.hypot(x,z),r=(m.h+n.h)*.27;if(l<r&&l>1e-4){const k=(r-l)*.3/l;m.p.x+=x*k;m.p.z+=z*k}}
  if(m.calm)return;
  if(!m.armed&&m.t>m.rearm)m.armed=true;
  if((m.cool-=dt)>0)return;
  if(T.rush){if(!m.moving){m.cool=rand(.8,1.4);m.arm=1;snd.grunt(m.p);hurt(T.dmg)}else m.cool=.2;return}
  if(m.armed){
    m.arm=1;m.t=0;m.cool=rand(2.6,4.6);if(T.gun)shoot(m);else{m.armed=false;m.rearm=1;throwSpear(m)}
    /* each throw lets them creep closer */
    m.tz=Math.min(EDGE,m.tz+rand(.02,.07));m.tx=clamp(m.tx+rand(-.06,.06),-SIDE,SIDE);
  }else m.cool=.2;
}
function throwSpear(m){
  if(spears.length>=SPEARS)spears.shift();
  const L=spearLen(m.T),p=V(m.p.x-.2*m.h,m.p.y+.35*m.h,m.p.z),to=a1.copy(head).add(a2.set(rand(-.07,.07),rand(-.16,-.02),0)),T=m.slow?1.5:rand(.85,1.1);
  const up=m.slow&&!flat&&hands.find(h=>h.on&&h.palm.y>.15);if(up)to.copy(up.palm);
  const v=to.clone().sub(p).divideScalar(T);v.y+=GRAV*T/2;spears.push({p,v,L,dmg:m.T.dmg,st:'fly',t:0,q:new THREE.Quaternion(),spin:0});snd.whoosh(m.p);snd.grunt(m.p,m.h/.07);
}
const FWD=V(0,0,1);
function aimPoint(m){const up=m.slow&&!flat&&hands.find(h=>h.on&&h.palm.y>.15);return up?up.palm.clone():head.clone().add(a2.set(rand(-.06,.06),rand(-.12,0),0))}
function shoot(m){
  if(spears.length>=SPEARS)spears.shift();
  const d=V(Math.sin(m.yaw),.25,Math.cos(m.yaw)),p=m.p.clone();p.y+=.1*m.h;p.addScaledVector(d,m.h*.7);const T=m.slow?1.1:rand(.45,.6),v=aimPoint(m).sub(p).divideScalar(T);v.y+=GRAV*T/2;
  spears.push({ball:true,p,v,L:.0055,dmg:m.T.dmg,st:'fly',t:0,q:new THREE.Quaternion(),spin:0});
  burst(p,'#ffb03a',5,.3,.005);burst(p,'#e8e4dc',6,.14,.008);snd.noise(900,.14,.6,p);snd.tone(240,70,.1,'square',.14,p);
}
function stepSpear(s,dt){
  s.t+=dt; if(s.st==='stuck')return s.t<4;
  s.v.y-=GRAV*dt;s.p.addScaledVector(s.v,dt);
  if(s.st==='fly'){
    s.q.setFromUnitVectors(FWD,a1.copy(s.v).normalize());
    for(const h of hands)if(h.on&&!h.held&&h.touches(s.p,.055)){bounce(s,a1.copy(s.p).sub(h.palm).normalize());snd.clink(s.p);G.blocks++;G.onBlock?.();return true}
    /* an unbreakable bubble around the player's head: spears always glance off it */
    if(s.p.distanceTo(head)<.27){a1.copy(s.p).sub(head).normalize();ripple(s.p,a1);bounce(s,a1);hurt(s.dmg);snd.hit();return true}
    if(onDesk(s.p)&&s.p.y<.004&&s.v.y<0){s.p.y=s.ball?s.L:.004+s.L*.2;s.st='stuck';s.t=0;snd.tone(300,160,.05,'triangle',.1,s.p)}
  }else{O.quaternion.setFromAxisAngle(a1.set(1,0,0),s.spin*dt);s.q.multiply(O.quaternion);if(onDesk(s.p)&&s.p.y<.006&&s.v.y<0){if(Math.abs(s.v.y)<.3){s.st='stuck';s.t=1.5;s.p.y=.004;s.v.y=0;a1.set(rand(-1,1),0,rand(-1,1)).normalize();s.q.setFromUnitVectors(FWD,a1)}else{s.v.y*=-.35;s.v.multiplyScalar(.6)}}}
  return s.p.y>-.8&&s.t<6;
}
function bounce(s,n){s.st='loose';s.t=0;s.v.copy(n).multiplyScalar(.5);s.v.y+=.35;s.spin=rand(10,18)*pick([-1,1])}
function drawMen(time){
  const c={};for(const k in TYPES)c[k]=[0,0];let sp=0,sh=0,gn=0,bl=0; const M=new THREE.Matrix4(),L=new THREE.Matrix4();
  const limb=(mesh,i,x,y,z,rx,rz=0,mat=M)=>{O.position.set(x,y,z);O.rotation.set(rx,0,rz);O.scale.setScalar(1);O.updateMatrix();L.multiplyMatrices(mat,O.matrix);mesh.setMatrixAt(i,L)};
  for(const m of men){
    const T=m.T,n=c[m.type],up=m.st==='walk'||m.st==='flat',air=m.st==='held'||m.st==='fly',w=m.st==='walk'&&(m.moving||m.calm);
    const s=Math.sin(time*(air?26:T.rush?22:13)+m.ph)*(air||w?1:0);
    if(up)O.quaternion.setFromEuler(new THREE.Euler(0,m.yaw,w?s*.08:0));else O.quaternion.copy(m.q);
    O.position.copy(m.p);if(w)O.position.y+=Math.abs(s)*m.h*.05;const wide=m.sq<1?1.6:1;O.scale.set(m.h*wide,m.h*m.sq,m.h*wide);O.updateMatrix();
    M.copy(O.matrix).multiply(L.makeTranslation(0,-.5,0)); T.body.setMatrixAt(n[0],M);
    limb(T.legM,n[1]++,-.085,.28,0,s*.7);limb(T.legM,n[1]++,.085,.28,0,-s*.7);
    const th=m.st==='walk'&&T.gun?-1.35-m.arm*.4:m.st==='walk'?(m.arm>0?-.6-Math.sin(m.arm*3.1)*2:m.cool<.6&&!m.calm&&m.armed?-2.7:-.5):-2.6+s*.5; limb(T.armM,n[0]++,-.19,.58,0,th,-.15);
    if(T.gun){if(m.st==='walk'||m.st==='flat'){O.position.set(-.17,.53+m.arm*.04,.12-m.arm*.07);O.rotation.set(-.25-m.arm*.35,0,0);O.scale.setScalar(.95);O.updateMatrix();L.multiplyMatrices(M,O.matrix);gunM.setMatrixAt(gn++,L)}}
    else if(m.armed&&m.st!=='fly'&&m.st!=='held'&&m.st!=='down'){
      const a=th+Math.PI/2; O.position.set(-.22,.58-.23*Math.cos(th),-.23*Math.sin(th)); O.rotation.set(th<-2?-.5:T.rush?-.15:-1.25,0,0); O.scale.setScalar(1.15);O.updateMatrix();L.multiplyMatrices(M,O.matrix);spearM.setMatrixAt(sp++,L);
    }
    if(onDesk(m.p)&&m.p.y>-.01){const k=m.h*.24*clamp(1-m.p.y*2.5,.2,1)*wide;O.position.set(m.p.x,.0015,m.p.z);O.quaternion.identity();O.scale.set(k*1.2,1,k);O.updateMatrix();shadowM.setMatrixAt(sh++,O.matrix)}
  }
  for(const s of spears){O.position.copy(s.p);O.quaternion.copy(s.q);O.scale.setScalar(s.L*(s.st==='stuck'?clamp((4-s.t)*2,0,1):1));O.updateMatrix();if(s.ball)ballM.setMatrixAt(bl++,O.matrix);else spearM.setMatrixAt(sp++,O.matrix)}
  const set=(m,n)=>{m.count=n;m.instanceMatrix.needsUpdate=true};
  for(const k in TYPES){set(TYPES[k].body,c[k][0]);set(TYPES[k].armM,c[k][0]);set(TYPES[k].legM,c[k][1])} set(spearM,sp);set(gunM,gn);set(ballM,bl);set(shadowM,sh);
}

/* ---------- effects ---------- */
const PN=160,bits=inst(new THREE.IcosahedronGeometry(1,0),PN,new THREE.MeshLambertMaterial({color:'#fff'}));bits.count=PN;
const P=Array.from({length:PN},(_,i)=>{bits.setColorAt(i,new THREE.Color('#fff'));return{t:0,p:V(),v:V(),s:0}});let pi=0;
function burst(p,color,n,sp,size){const c=new THREE.Color(color);for(let i=0;i<n;i++){const k=pi++%PN,b=P[k];b.t=rand(.25,.55);b.p.copy(p);b.v.set(rand(-1,1),rand(0,1.3),rand(-1,1)).normalize().multiplyScalar(sp*rand(.5,1.2));b.s=size*rand(.6,1.3);bits.setColorAt(k,c)}bits.instanceColor.needsUpdate=true}
const rip=new THREE.Mesh(new THREE.RingGeometry(.6,1,6),new THREE.MeshBasicMaterial({color:'#7fd6ff',transparent:true,side:THREE.DoubleSide,depthWrite:false}));rip.visible=false;desk.add(rip);let ripT=0;
function ripple(p,n){rip.position.copy(p);rip.quaternion.setFromUnitVectors(FWD,n);ripT=1}
/* red edge when nearly beaten, kept to the outside of the view */
const vig=new THREE.Mesh(new THREE.RingGeometry(.62,2.4,48),new THREE.ShaderMaterial({transparent:true,depthTest:false,depthWrite:false,uniforms:{k:{value:0}},vertexShader:'varying float r;void main(){r=length(position.xy);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying float r;uniform float k;void main(){gl_FragColor=vec4(.8,.06,.03,smoothstep(.62,1.25,r)*k);}'}));
vig.position.z=-.8;vig.renderOrder=20;vig.visible=false;camera.add(vig);
function stepFx(dt){
  P.forEach((b,i)=>{if(b.t>0){b.t-=dt;b.v.y-=1.5*dt;b.p.addScaledVector(b.v,dt);O.position.copy(b.p);O.rotation.set(b.t*8,i,0);O.scale.setScalar(Math.max(0,b.s*Math.min(1,b.t*5)))}else O.scale.setScalar(0);O.updateMatrix();bits.setMatrixAt(i,O.matrix)});bits.instanceMatrix.needsUpdate=true;
  rip.visible=(ripT-=dt*3)>0;if(rip.visible){rip.scale.setScalar(.02+(1-ripT)*.09);rip.material.opacity=ripT*.8}
}

/* ---------- the men's fort, and the health sign on it ---------- */
const fort=new THREE.Group();fort.position.set(0,0,FAR-.05);desk.add(fort);
{
  const c='#c99a5f',d='#a97b45',p=[];
  for(const s of [-1,1]){p.push(part(box,c,[s*.11,.075,0],[.07,.15,.07]),part(box,d,[s*.11,.152,0],[.082,.014,.082]));for(const i of [-1,0,1])p.push(part(box,c,[s*.11+i*.029,.168,.033],[.017,.02,.014]));p.push(part(box,'#3b2415',[s*.11,.09,.036],[.014,.032,.002]),part(box,'#eadbb6',[s*.11,.045,.036],[.071,.012,.001]))}
  p.push(part(box,c,[0,.118,0],[.16,.045,.05]),part(box,'#1d110b',[0,.048,-.01],[.15,.096,.01]),part(box,d,[-.066,.048,.03],[.012,.096,.05]),part(box,d,[.066,.048,.03],[.012,.096,.05]));
  fort.add(new THREE.Mesh(merge(p),paint));
}
const sign=board(.3,.085,900,255);sign.m.position.set(0,.235,0);fort.add(sign.m);fort.add(new THREE.Mesh(merge([part(cyl,'#6b4226',[-.1,.18,-.004],[.004,.09,.004]),part(cyl,'#6b4226',[.1,.18,-.004],[.004,.09,.004])]),paint));
let signKey='';
function drawSign(){
  const hp=Math.ceil(G.hp),k=hp+'|'+G.score+'|'+men.length;if(k===signKey)return;signKey=k;
  sign.draw((x,w,h)=>{rr(x,0,0,w,h,34,'#2c1a12');x.fillStyle='#fff';x.textBaseline='middle';x.font='64px '+F;x.textAlign='left';x.fillText('You '+hp+'%',40,66);x.textAlign='right';x.fillText('Bonked '+G.score,w-40,66);
    rr(x,40,126,w-80,84,26,'#5b3a2a');rr(x,48,134,Math.max(22,(w-96)*hp/100),68,20,hp<=10?'#ff4a38':hp<45?'#f2b632':'#5fc26a')});
}

/* ---------- poke menu ---------- */
const panel=new THREE.Group();panel.position.set(-.37,.215,-.02);panel.rotation.set(-.25,.6,0,'YXZ');desk.add(panel);
const PW=.25,PH=.365;panel.add(new THREE.Mesh(merge([part(box,'#2c1a12',[0,0,-.012],[PW+.02,PH+.02,.014]),part(box,'#f2b632',[0,-PH/2-.032,-.01],[.13,.016,.016])]),paint));
const title=board(PW,.04,750,120);title.m.position.set(0,PH/2-.024,-.003);panel.add(title.m);
const BTN=[['spear','Spearman','#b3261e'],['gun','Gunner','#4b5b69'],['run','Sprinter','#2f8f5b'],['knight','Knight','#2b5d9b'],['giant','Big one','#6a3b8c'],['army','Army of 10','#c9591a'],['squad','Gun squad','#c9591a'],['auto','','#3e5a66'],['clear','Clear desk','#3e5a66'],['tut','Tutorial','#3e5a66'],['move','Move desk','#3e5a66'],['quit','Stop playing','#3e5a66']].map(([id,label,col],i)=>{
  const b=board(.116,.046,464,184),g=new THREE.Group();b.m.position.z=.0062;g.add(new THREE.Mesh(merge([part(box,col,[0,0,0],[.116,.046,.012])]),paint),b.m);
  g.position.set(i%2?.0625:-.0625,PH/2-.075-(i>>1)*.052,0);panel.add(g);return{id,label,col,b,g,press:0,hot:0,armed:true};
});
function labels(){
  title.draw((x,w,h)=>{x.fillStyle='#fff';x.textAlign='center';x.textBaseline='middle';x.font='70px '+F;x.fillText('Make tiny men',w/2,h/2)});
  for(const b of BTN)b.b.draw((x,w,h)=>{const t=b.id==='auto'?(G.auto?'Attacks: on':'Attacks: off'):b.label;x.fillStyle='#fff';x.textAlign='center';x.textBaseline='middle';x.font='66px '+F;x.fillText(t,w/2,h/2,w-30)});
}
function pressBtn(b){
  b.press=1;snd.click();
  if(TYPES[b.id]){if(b.id==='giant'&&G.step==='play')say('big');spawn(b.id);G.onPoke?.()}
  else if(b.id==='army'){if(G.step==='play')say('army');for(let i=0;i<10;i++)later(i*.18,()=>spawn(pick(['spear','spear','gun','run','knight'])));G.onPoke?.()}
  else if(b.id==='squad'){for(let i=0;i<5;i++)later(i*.2,()=>spawn('gun'));G.onPoke?.()}
  else if(b.id==='auto'){G.auto=!G.auto;labels();if(!G.auto)say('peace')}
  else if(b.id==='clear'){for(const m of [...men])removeMan(m);spears.length=0}
  else if(b.id==='tut'){say('again');later(1.6,()=>go('placed'))}
  else if(b.id==='move'){if(XR)startPlace('move')}
  else if(b.id==='quit')XR?XR.end():stopFlat();
}
function stepPanel(dt){
  panel.updateMatrixWorld();
  for(const b of BTN){
    b.hot=0;
    for(const h of hands){if(!h.on||!h.poke||h.held)continue;const l=b.g.worldToLocal(desk.localToWorld(a1.copy(h.tip)));
      if(Math.abs(l.x)<.06&&Math.abs(l.y)<.025&&l.z<.06&&l.z>-.05){b.hot=1;if(l.z<.014&&b.armed){b.armed=false;pressBtn(b)}if(l.z>.022)b.armed=true}else if(l.z>.022||Math.abs(l.x)>.07||Math.abs(l.y)>.035)b.armed=b.hot?b.armed:true}
    b.press=Math.max(0,b.press-dt*4);b.g.position.z=-.008*b.press+.003*b.hot;
  }
}

/* ---------- Gus, the floating guide ---------- */
const gus=new THREE.Group();const GUS=V(.33,.24,-.16);gus.position.copy(GUS);desk.add(gus);const gBody=new THREE.Group();gus.add(gBody);
{
  const r='#6a3b8c',sk='#e6a77c',w='#fffaf0',k='#241310';
  gBody.add(new THREE.Mesh(merge([part(ball,'#fff',[0,-.055,0],[.052,.02,.04]),part(ball,'#eef4fa',[-.038,-.05,.01],[.026,.019,.026]),part(ball,'#fff',[.04,-.05,0],[.028,.02,.028]),part(ball,'#eef4fa',[.005,-.05,.026],[.03,.018,.02]),
    part(cone,r,[0,-.005,0],[.042,.085,.036]),part(ball,r,[-.022,-.036,.022],[.024,.013,.02]),part(ball,r,[.022,-.036,.022],[.024,.013,.02]),part(ball,sk,[0,.048,0],[.033,.032,.03]),part(ball,sk,[-.034,.046,0],[.008,.011,.006]),part(ball,sk,[.034,.046,0],[.008,.011,.006]),
    part(ball,w,[0,.02,.02],[.025,.02,.014]),part(cone,w,[0,-.008,.024],[.018,.045,.01],[Math.PI-.15,0,0]),part(ball,w,[-.012,.036,.029],[.013,.006,.006],[0,0,.35]),part(ball,w,[.012,.036,.029],[.013,.006,.006],[0,0,-.35]),part(ball,'#d98560',[0,.045,.032],[.008,.007,.008]),
    part(ball,w,[-.012,.068,.027],[.01,.004,.005],[0,0,.2]),part(ball,w,[.012,.068,.027],[.01,.004,.005],[0,0,-.2]),
    part(cyl,r,[0,.073,-.002],[.046,.005,.043]),part(cone,r,[0,.107,-.004],[.03,.07,.029],[-.12,0,0]),part(cyl,'#f2b632',[0,.079,-.002],[.031,.007,.03]),part(ball,'#f2b632',[0,.143,-.008],.006)]),paint));
  for(const s of [-1,1]){gus['eye'+s]=new THREE.Mesh(merge([part(ball,'#fff',[0,0,0],[.0072,.0085,.005]),part(ball,k,[0,-.0003,.0035],.0036)]),paint);gus['eye'+s].position.set(s*.0125,.056,.0265);gBody.add(gus['eye'+s]);
    const a=gus['arm'+s]=new THREE.Mesh(merge([part(cone,r,[0,-.018,0],[.013,.042,.013]),part(ball,sk,[0,-.041,0],.009)]),paint);a.position.set(s*.026,.014,.004);gBody.add(a)}
  gus.mouth=new THREE.Mesh(merge([part(ball,'#5a1512',[0,0,0],1)]),paint);gus.mouth.position.set(0,.0265,.0325);gBody.add(gus.mouth);
}
const bub=board(.25,.125,1000,500);bub.m.position.set(0,.225,0);gus.add(bub.m);let bubT=0,sayEnd=0,now=0;
async function say(k){
  const t=LINES[k];bubT=2.2+t.length*.055;sayEnd=now+1.2+t.length*.06;
  bub.draw((x,w,h)=>{x.font=N.replace('%',56);let L=wrap(x,t,w-110),s=56;if(L.length>5){s=48;x.font=N.replace('%',s);L=wrap(x,t,w-110)}const H=L.length*s*1.2+60,y=h-34-H;rr(x,10,y,w-20,H,44,'#fffaf0');x.beginPath();x.moveTo(w/2-34,h-36);x.lineTo(w/2+34,h-36);x.lineTo(w/2,h-2);x.fill();x.fillStyle='#2c1a12';x.textBaseline='middle';x.textAlign='center';L.forEach((l,i)=>x.fillText(l,w/2,y+30+s*.6+i*s*1.2))});
  const d=await snd.say(k);if(d)sayEnd=Math.max(now+d+.3,now);
}
function stepGus(dt,time){
  const v=snd.level(),talk=Math.max(v,0);gBody.position.y=Math.sin(time*1.6)*.008;
  a1.copy(head).sub(gus.position);gus.rotation.y+=(Math.atan2(a1.x,a1.z)-gus.rotation.y)*Math.min(1,dt*3);gBody.rotation.z=Math.sin(time*1.1)*.05;gBody.rotation.x=-.06;
  gus.mouth.scale.set(.0075,.0015+talk*.0075,.003);const bl=time%3.7<.12?.1:1;for(const s of [-1,1]){gus['eye'+s].scale.y=bl;gus['arm'+s].rotation.set(-.35-talk*1.1*(s>0?1:.5)+Math.sin(time*3+s)*.1,0,s*(.5+talk*.35))}
  bubT-=dt;bub.m.visible=bubT>0;
}

/* ---------- rules and tutorial ---------- */
const G={hp:100,score:0,blocks:0,combo:0,auto:false,step:'idle',lastHit:-9,lowSaid:0,spawnT:0,since:0};
const timers=[];const later=(t,f)=>timers.push({t,f});
function hurt(d){
  if(G.step==='idle')return; const was=G.hp;
  G.hp=Math.max(1,G.hp-d);G.lastHit=now;           // never below 1%: they can get close, never finish the job
  if(G.hp<=5&&was>5&&now-G.lowSaid>12&&G.step==='play'){G.lowSaid=now;say(pick(['close1','close2','close3']))}
}
const clearOn=()=>{G.onFling=G.onBlock=G.onPoke=null};
function go(step){
  clearOn();timers.length=0;G.step=step;G.since=0;
  const next=(k,s,w=2.2)=>{clearOn();G.again=null;say(k);later(w,()=>go(s))};
  if(step==='placed'){for(const m of [...men])removeMan(m,false);spears.length=0;G.hp=100;G.auto=false;labels();say('placed');later(4,()=>go('flick'))}
  if(step==='flick'){say('flick');const mk=()=>spawn('spear',{calm:true,tx:0,tz:.02});mk();G.again=()=>{if(!men.length)mk()};G.onFling=()=>next('flicked','grab')}
  if(step==='grab'){say('grab');const mk=()=>spawn('spear',{calm:true,tx:.04,tz:.02,hp:9});mk();G.again=()=>{if(!men.length)mk()};G.onThrow=()=>{G.onThrow=null;next('grabbed','block',3)}}
  if(step==='grab'||step==='block'||step==='guns')for(const m of [...men])removeMan(m);
  if(step==='block'){say('block');const mk=()=>[-.08,.1].forEach(x=>spawn('spear',{tx:x,tz:-.1,cool:3.5,slow:true}));mk();G.again=()=>{if(!men.length)mk()};G.onBlock=()=>next('blocked','guns',1.8)}
  if(step==='guns'){say('guns');const mk=()=>[-.1,.08].forEach(x=>spawn('gun',{tx:x,tz:-.1,cool:3.5,slow:true}));mk();G.again=()=>{if(!men.length)mk()};G.onBlock=()=>next('swatted','safe',1.8)}
  if(step==='safe'){say('safe');G.again=null;later(7.5,()=>go('menu'))}
  if(step==='menu'){say('menu');G.again=null;G.onPoke=()=>next('ready','play',3.5)}
  if(step==='play'){G.again=null;G.auto=true;G.wave=0;G.spawnT=1;labels()}
}
function stepGame(dt){
  for(const t of [...timers])if((t.t-=dt)<=0){timers.splice(timers.indexOf(t),1);t.f()}
  G.since+=dt;if(LINES[G.step]&&['flick','grab','block','guns','menu'].includes(G.step)){if(G.since>16){G.since=0;say(G.step)}G.again?.()}
  if(now-G.lastHit>2.5)G.hp=Math.min(100,G.hp+dt*14);
  if(G.auto&&(G.spawnT-=dt)<0){
    G.wave+=.045;G.spawnT=Math.max(1.1,3-G.wave*.5);
    if(men.length<Math.min(12,3+G.wave*3)){const r=Math.random();spawn(G.wave>1&&r<.07&&!men.some(m=>m.type==='giant')?'giant':G.wave>.5&&r<.3?'knight':r<.45?'run':r<.7?'gun':'spear')}
  }
  const low=G.hp<25?1-G.hp/25:0;vig.material.uniforms.k.value+=(low*.42-vig.material.uniforms.k.value)*Math.min(1,dt*5);vig.visible=vig.material.uniforms.k.value>.01;
  if(G.hp<12&&(G.beat=(G.beat||0)-dt)<0){G.beat=.75;snd.beat()}
}

/* ---------- hands ---------- */
/* joints: 0 wrist, 1-4 thumb, 5-9 index, 10-14 middle, 15-19 ring, 20-24 little; the last of each is the tip */
const BONES=[[0,1],[1,2],[2,3],[3,4]];for(const m of [5,10,15,20]){BONES.push([0,m]);for(let i=0;i<4;i++)BONES.push([m+i,m+i+1])}BONES.push([6,11],[11,16],[16,21],[5,10],[10,15],[15,20]);
/* drawn to depth only: cuts the men out where your real hand is in front of them */
const occ=new THREE.MeshBasicMaterial({colorWrite:false});
const PTS=[4,7,8,9,12,13,14,18,19,23,24];
class Hand{
  constructor(){this.on=false;this.poke=true;this.j=Array.from({length:25},()=>({p:V(),o:V(),v:V(),r:.009}));this.tip=V();this.pin=V();this.pinV=V();this.palm=V();this.palmV=V();this.pinch=false;this.held=null;this.lost=9;this.hist=[];
    this.js=new THREE.InstancedMesh(new THREE.SphereGeometry(1,10,8),occ,25);this.bs=new THREE.InstancedMesh(new THREE.CylinderGeometry(1,1,1,8),occ,BONES.length);for(const m of [this.js,this.bs]){m.renderOrder=-5;m.frustumCulled=false;m.visible=false;desk.add(m)}}
  read(src,frame,ref,dt){
    let i=0;const fresh=this.lost>.12;
    for(const sp of src.hand.values()){const q=frame.getJointPose(sp,ref);if(!q)return false;const j=this.j[i++];j.o.copy(j.p);desk.worldToLocal(j.p.copy(q.transform.position));j.r=q.radius||.008;if(fresh)j.v.set(0,0,0);else j.v.lerp(a1.copy(j.p).sub(j.o).divideScalar(dt||.014),.6)}
    const J=this.j;this.tip.copy(J[9].p);this.pin.copy(J[4].p).add(J[9].p).multiplyScalar(.5);this.pinV.copy(J[4].v).add(J[9].v).multiplyScalar(.5);this.palm.copy(J[10].p).add(J[11].p).multiplyScalar(.5);this.palmV.copy(J[11].v);
    const gap=J[4].p.distanceTo(J[9].p);this.setPinch(gap<(this.pinch?.05:.026));this.lost=0;this.on=true;
    J.forEach((j,n)=>{O.position.copy(j.p);O.quaternion.identity();O.scale.setScalar(j.r*1.12);O.updateMatrix();this.js.setMatrixAt(n,O.matrix)});
    BONES.forEach(([a,b],n)=>{between(O,J[a].p,J[b].p);O.scale.x=O.scale.z=Math.min(J[a].r,J[b].r)*1.1;O.updateMatrix();this.bs.setMatrixAt(n,O.matrix)});
    this.js.instanceMatrix.needsUpdate=this.bs.instanceMatrix.needsUpdate=true;this.js.visible=this.bs.visible=true;return true;
  }
  setPinch(p){
    if(p&&!this.pinch){
      let best=null,d=.05;for(const m of men){const l=m.p.distanceTo(this.pin)-m.h*.3;if(l<d&&m.st!=='held'&&m.st!=='flat'){d=l;best=m}}
      if(best){this.held=best;best.st='held';best.q.setFromAxisAngle(UP,best.yaw);snd.yell(best.p,best.h/.07);this.hist.length=0}
      else{desk.worldToLocal(panel.localToWorld(a1.set(0,-PH/2-.032,0)));if(a1.distanceTo(this.pin)<.06){this.drag=panel.position.clone().sub(this.pin)}}
    }
    if(!p&&this.pinch){this.drag=null;if(this.held){const m=this.held;this.held=null;const v=V();for(const h of this.hist)v.add(h);if(this.hist.length)v.divideScalar(this.hist.length);m.st='fly';m.safe=0;const th=this.flat||v.length()>.2;fling(m,v.multiplyScalar(1.15),0);if(th)G.onThrow?.()}}
    this.pinch=p;
  }
  touches(p,r){return this.flat?a1.copy(p).sub(head).cross(a2.copy(this.tip).sub(head).normalize()).length()<.05&&p.z>.05:PTS.some(i=>this.j[i].p.distanceToSquared(p)<r*r)||this.palm.distanceTo(p)<r+.035}
  hitMen(dt){
    if(this.held){const m=this.held;this.hist.push(this.pinV.clone());if(this.hist.length>6)this.hist.shift();m.p.copy(this.pin);m.p.y-=m.h*.2}
    if(this.drag){panel.position.copy(this.pin).add(this.drag);panel.position.y=Math.max(.16,panel.position.y);a1.copy(head).sub(panel.position);panel.rotation.y=Math.atan2(a1.x,a1.z)}
    for(const m of [...men]){
      if(m===this.held||m.st==='held'||m.st==='flat')continue;const r=m.h*.3+.011,test=(p,v,rad)=>{
        a1.copy(m.p).sub(p);a1.y=Math.max(0,Math.abs(a1.y)-m.h*.3)*Math.sign(a1.y);const d=a1.length();if(d>rad)return false;
        const s=v.length();
        if(v.y<-.45&&-v.y>Math.hypot(v.x,v.z)*1.1&&m.st==='walk'&&p.y<m.h*1.3){squash(m);return true}
        if(s>(this.flat?.38:.3)&&!this.pinch){fling(m,a2.copy(v).multiplyScalar(.85).setY(Math.max(.45,v.y*.6+.4)),1);return true}
        if(m.st==='walk'&&d>1e-4){a1.y=0;m.p.addScaledVector(a1.normalize(),(rad-d)*.6)}return false};
      if(this.flat){/* a mouse can jump past a man between frames, so test the nearest point on its path */
        a2.copy(this.tip).sub(this.was||=this.tip.clone());const l=a2.lengthSq(),k=l?clamp(a3.copy(m.p).sub(this.was).dot(a2)/l,0,1):1;test(a3.copy(this.was).addScaledVector(a2,k).clone(),this.pinV,r+.01);continue}
      if(!PTS.some(i=>test(this.j[i].p,this.j[i].v,r)))test(this.palm,this.palmV,r+.03);
    }
  }
  tick(dt){if(this.flat)(this.was||=V()).copy(this.tip);this.lost+=dt;if(this.lost>.25&&!this.flat){this.on=false;this.js.visible=this.bs.visible=false}if(this.lost>1&&!this.flat&&this.pinch)this.setPinch(false)}
}
const hands=[new Hand(),new Hand()];

/* ---------- finding the desk: hold one hand flat on it ---------- */
const spot=new THREE.Mesh(new THREE.RingGeometry(.1,.115,40).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:'#f2b632'})),fill=new THREE.Mesh(new THREE.CircleGeometry(.1,40).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:'#f2b632',transparent:true,opacity:.45,depthWrite:false}));
spot.add(fill);spot.visible=false;scene.add(spot);let hold=0,moved=false,handsT=0;
const world=[desk,hands[0].js]; const gameParts=[fort,panel];
function startPlace(line='place'){
  moved=line==='move';if(!moved)for(const m of [...men])removeMan(m,false);clearOn();timers.length=0;G.back=moved&&G.step==='play'?'play':'placed';G.step='place';hold=0;say(line);
  fort.visible=panel.visible=false;G.placing=true;
}
function place(dt){
  /* until the desk is known, the game floats at a guessed spot in front of the player so Gus is visible */
  camera.getWorldPosition(a1);camera.getWorldDirection(a2);const yaw=Math.atan2(-a2.x,-a2.z);
  if(!G.guess||desk.position.distanceTo(a1)>1.2){G.guess=true;desk.position.set(a1.x-Math.sin(yaw)*.5,a1.y-.42,a1.z-Math.cos(yaw)*.5);desk.rotation.y=yaw;desk.updateMatrixWorld()}
  let ok=null;
  for(const h of hands)if(h.on){const J=h.j,ys=[9,14,19,11,6,21].map(i=>J[i].p.y),lo=Math.min(...ys),hi=Math.max(...ys);if(hi-lo<.055&&J[11].v.length()<.09&&Math.abs(J[14].p.y-J[0].p.y)<.07&&J[14].p.distanceTo(J[0].p)>.12&&J[11].p.y<head.y-.15)ok=h}
  hold=ok?hold+dt:Math.max(0,hold-dt*2);spot.visible=!!ok;
  if((G.ask=(G.ask||0)+dt)>18){G.ask=0;say('place')}
  if(!ok)return;
  G.ask=0;const J=ok.j,y=[9,14,19].reduce((s,i)=>s+J[i].p.y-J[i].r,0)/3;spot.position.copy(desk.localToWorld(a3.set(J[11].p.x,y+.002,J[11].p.z)));fill.scale.setScalar(clamp(hold/1.4,.02,1));
  if(hold>1.4){
    const w=desk.localToWorld(V(J[11].p.x,y,J[11].p.z)),f=V(-Math.sin(yaw),0,-Math.cos(yaw)),d=clamp(w.clone().sub(a1.setY(w.y)).dot(f)+.06,.36,.6);
    desk.position.copy(a1).addScaledVector(f,d);desk.position.y=w.y;desk.rotation.y=yaw;desk.updateMatrixWorld();
    for(const h of hands)h.lost=9;spot.visible=false;G.placing=false;fort.visible=panel.visible=true;snd.click();burst(V(0,.05,0),'#f2b632',24,.5,.01);
    panel.position.set(-.37,.215,-.02);panel.rotation.set(-.25,.6,0,'YXZ');
    G.back==='play'?(G.step='play'):go('placed');
  }
}

/* ---------- headset session ---------- */
let XR=null;
async function enter(){
  snd.start();$('ar').disabled=true;
  try{
    const s=await navigator.xr.requestSession('immersive-ar',{requiredFeatures:['local-floor'],optionalFeatures:['hand-tracking']});
    renderer.xr.setReferenceSpaceType('local-floor');renderer.xr.setFoveation(.5);
    s.addEventListener('end',()=>{XR=null;for(const h of hands){h.on=false;h.held=null;h.pinch=false;h.js.visible=h.bs.visible=false}$('ar').disabled=false;G.placing=false;spot.visible=false;setTimeout(()=>{resize();poster()},50)});
    await renderer.xr.setSession(s);XR=s;renderer.xr.getReferenceSpace()?.addEventListener('reset',()=>{if(XR)startPlace('move')});
    gus.position.copy(GUS);props.visible=false;scene.background=null;$('menu').hidden=true;G.score=0;G.hp=100;G.guess=false;G.auto=false;for(const h of hands)h.flat=false;spears.length=0;startPlace();
  }catch(e){XR=null;$('ar').disabled=false;$('note').textContent='The headset could not start the game: '+(e.message||e.name)}
}
function readHands(frame,dt){
  const ref=renderer.xr.getReferenceSpace();if(!frame||!ref)return;let any=false,ctl=false;
  desk.worldToLocal(camera.getWorldPosition(head));
  for(const s of XR.inputSources){const i=s.handedness==='left'?0:s.handedness==='right'?1:-1;if(i<0)continue;if(s.hand)any=hands[i].read(s,frame,ref,dt)||any;else if(s.gamepad)ctl=true}
  if(ctl&&!any){if((handsT-=dt)<0){handsT=12;say('hands')}}else if(any)handsT=0;
}

/* ---------- mouse preview on an ordinary screen ---------- */
const props=new THREE.Group();desk.add(props);
{
  const p=[part(box,'#b9814e',[0,-.016,-.16],[1.7,.03,.95])];for(let i=0;i<6;i++)p.push(part(box,i%2?'#b37a48':'#c08a56',[0,-.0009,-.56+i*.16],[1.7,.0012,.155]));
  p.push(part(cyl,'#e8ecee',[.58,.05,-.38],[.045,.1,.045]),part(cyl,'#4a2a18',[.58,.0985,-.38],[.039,.004,.039]),part(new THREE.TorusGeometry(.028,.007,8,16),'#e8ecee',[.63,.05,-.38]));
  p.push(part(box,'#2b5d9b',[-.6,.014,-.36],[.19,.028,.26],[0,.2,0]),part(box,'#f5efe2',[-.6,.032,-.36],[.17,.012,.24],[0,.2,0]),part(box,'#b3261e',[-.6,.045,-.36],[.18,.014,.25],[0,.1,0]));
  props.add(new THREE.Mesh(merge(p),paint));
}
let flat=false;const ptr={x:0,y:0,down:false,seen:false},rc=new THREE.Raycaster(),H=hands[1];
const cursor=new THREE.Mesh(new THREE.SphereGeometry(.011,14,10),new THREE.MeshLambertMaterial({color:'#2aa3b5',emissive:'#156a78'}));cursor.visible=false;desk.add(cursor);
function aimCam(){const t=camera.aspect<1;camera.position.set(0,t?.62:.5,t?.82:.66);camera.lookAt(0,t?.05:.115,-.14);head.set(0,.42,.52)}
function poster(){
  flat=false;$('menu').hidden=false;$('back').hidden=true;$('c').style.cursor='';cursor.visible=false;props.visible=fort.visible=true;panel.visible=false;desk.position.set(0,0,0);desk.rotation.set(0,0,0);scene.background=new THREE.Color('#e9d9bf');
  clearOn();timers.length=0;men.length=spears.length=0;G.step='idle';G.auto=false;G.hp=100;vig.visible=false;bubT=0;snd.cur?.stop?.();
  [['giant',.05,-.16],['spear',-.1,.0],['knight',.03,.04],['run',.16,.06],['spear',.2,-.08],['gun',-.17,-.12],['knight',-.02,-.24]].forEach(([t,x,z])=>{const m=spawn(t,{tx:x,tz:z,calm:true});m.p.x=x;m.p.z=z});
  const t=camera.aspect<1;camera.position.set(t?.05:-.12,t?.3:.17,t?.55:.42);camera.lookAt(t?.05:-.07,t?-.12:.07,-.1);head.set(camera.position.x,.2,.6);gus.position.set(t?.2:.25,t?.2:.17,t?-.36:-.34);gus.rotation.y=0;
}
function startFlat(){gus.position.copy(GUS);snd.start();flat=true;$('menu').hidden=true;$('back').hidden=false;$('c').style.cursor='none';panel.visible=true;men.length=0;G.score=0;H.flat=true;H.on=true;H.lost=0;aimCam();cursor.visible=true;go('placed');$('c').focus()}
function stopFlat(){H.setPinch(false);H.on=false;poster()}
function mouseHand(dt){
  rc.setFromCamera(ptr,camera);const o=rc.ray.origin,d=rc.ray.direction,y=H.held?.13:.03,k=(y-o.y)/d.y,p=a1.copy(o).addScaledVector(d,clamp(k>0?k:1.2,.2,1.5));
  H.pinV.lerp(a2.copy(p).sub(H.tip).divideScalar(dt||.016),.5);H.tip.copy(p);H.pin.copy(p);H.palm.copy(p);H.palmV.copy(H.pinV);H.on=true;H.lost=0;H.poke=false;cursor.position.copy(p);
}
$('c').addEventListener('pointermove',e=>{ptr.x=e.clientX/innerWidth*2-1;ptr.y=1-e.clientY/innerHeight*2});
$('c').addEventListener('pointerdown',e=>{
  if(!flat)return;ptr.x=e.clientX/innerWidth*2-1;ptr.y=1-e.clientY/innerHeight*2;try{$('c').setPointerCapture(e.pointerId)}catch{}
  rc.setFromCamera(ptr,camera);const hit=rc.intersectObjects(BTN.map(b=>b.g),true)[0];if(hit)return pressBtn(BTN.find(b=>b.g===hit.object.parent));
  /* grab whoever is nearest the pointer's line of sight */
  let best=null,bd=.05;for(const m of men){const l=rc.ray.distanceToPoint(m.p)-m.h*.3;if(l<bd&&m.st!=='held'){bd=l;best=m}}if(best)H.pin.copy(best.p);H.setPinch(true);
});
for(const n of ['pointerup','pointercancel'])$('c').addEventListener(n,()=>{if(flat)H.setPinch(false)});
$('flat').onclick=startFlat;$('back').onclick=stopFlat;$('ar').onclick=enter;

/* ---------- main loop ---------- */
let prev=0;
renderer.setAnimationLoop((ms,frame)=>{
  const time=ms/1000,dt=clamp(time-prev,0,.04);prev=time;
  const hidden=XR&&XR.visibilityState!=='visible';
  if(!hidden){
    now+=dt;for(const h of hands)h.tick(dt);
    if(XR)readHands(frame,dt);else if(flat)mouseHand(dt);
    if(G.placing)place(dt);
    else if(XR||flat){stepPanel(dt);for(const h of hands)if(h.on)h.hitMen(dt);stepGame(dt)}
    if(!G.placing){for(const m of [...men])stepMan(m,dt);for(let i=spears.length;i--;)if(!stepSpear(spears[i],dt))spears.splice(i,1)}
    stepGus(dt,time);stepFx(dt);drawMen(time);drawSign();
  }
  renderer.render(scene,camera);
});

/* ---------- boot ---------- */
labels();poster();window.gameReady=true;
document.fonts?.load('40px "Lilita One"').then(()=>document.fonts.load('800 40px Nunito')).then(()=>{signKey='';labels()}).catch(()=>{});
{
  /* standalone headsets only; PC VR is left out on purpose */
  const u=navigator.userAgent,pc=/Windows|X11|CrOS/.test(u)&&!/OculusBrowser|Quest|Pico|Android/.test(u);let ok=false;
  try{ok=!pc&&!!(await navigator.xr?.isSessionSupported('immersive-ar'))}catch{}
  $('ar').hidden=!ok;$('note').textContent=self!==top?'This page is the mouse version. Seeing them on your real desk needs the headset version.':ok?'Put your controllers down first. The game uses only your hands.':'To see the men on your real desk, open this game in the browser on your Quest.';
}
if('serviceWorker' in navigator&&self===top&&location.protocol.startsWith('http')&&!window.VOICE)navigator.serviceWorker.register('sw.js').catch(()=>{});
window.__t={cam:camera,G,men,spears,hands,desk,head,BTN,panel,go,spawn,gus,timers,hurt};
