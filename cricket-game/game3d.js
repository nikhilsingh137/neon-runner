import * as THREE from './three.module.js';
import { GLTFLoader } from './examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinnedModel } from './examples/jsm/utils/SkeletonUtils.js';

/* Realtime 3D match scene with textured, rigged athletes and skeletal motion. */
(() => {
  window.THREE = THREE;
  const canvas = document.getElementById('world-canvas');
  if (!canvas) return;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  } catch (_) { return; }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#07101b');
  scene.fog = new THREE.Fog('#101d28', 28, 100);
  const camera = new THREE.PerspectiveCamera(42, 1, .1, 180);
  const hemi = new THREE.HemisphereLight('#d8e6ff', '#1b3a26', 2.0);
  scene.add(hemi);
  const key = new THREE.DirectionalLight('#fff0d3', 3.0);
  key.position.set(-12, 24, 10); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -25; key.shadow.camera.right = 25; key.shadow.camera.top = 28; key.shadow.camera.bottom = -28;
  scene.add(key);
  const fill = new THREE.DirectionalLight('#8ab9ff', 1.3); fill.position.set(12, 12, -15); scene.add(fill);

  const mat = (color, roughness = .8, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const turfMat = mat('#28783c'), pitchMat = mat('#b69a72'), lineMat = mat('#f0e6ce');
  const field = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), turfMat);
  field.rotation.x = -Math.PI / 2; field.receiveShadow = true; scene.add(field);

  // Stadium bowl, galleries, roof and crowd rings.
  for (const [radius, y, tube, color] of [[25, 4.8, .8, '#27394b'], [29, 8, .65, '#334659'], [33, 11.2, .5, '#26384a'], [35, 14.2, .3, '#89929b']]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 8, 120), mat(color, .9));
    ring.rotation.x = Math.PI / 2; ring.position.y = y; scene.add(ring);
  }
  const crowdGeo = new THREE.BoxGeometry(.18, .24, .14);
  const crowdMats = ['#d8bd8e','#c8d9df','#bd695c','#9cbb8a','#d8d9d2','#6886a1','#d7a55b'].map(c => mat(c));
  const crowdCount = 3200;
  for (let group = 0; group < crowdMats.length; group++) {
    const inst = new THREE.InstancedMesh(crowdGeo, crowdMats[group], Math.ceil(crowdCount / crowdMats.length));
    const dummy = new THREE.Object3D(); let n = 0;
    for (let i = group; i < crowdCount; i += crowdMats.length) {
      const angle = (i * 2.399963) % (Math.PI * 2);
      const row = i % 18;
      const radius = 26.5 + row * .47;
      dummy.position.set(Math.cos(angle) * radius, 5 + row * .31 + Math.sin(i * 1.7) * .08, Math.sin(angle) * radius);
      const s = .72 + ((i * 17) % 11) / 22;
      dummy.scale.set(s, s, s); dummy.rotation.y = -angle; dummy.updateMatrix(); inst.setMatrixAt(n++, dummy.matrix);
    }
    inst.count = n; scene.add(inst);
  }
  const roof = new THREE.Mesh(new THREE.TorusGeometry(36, .45, 8, 120), mat('#687786', .6, .2));
  roof.rotation.x = Math.PI / 2; roof.position.y = 15; scene.add(roof);
  for (const x of [-20, 20]) for (const z of [-17, 17]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.14, .22, 15, 8), mat('#4a5c6c', .5, .5));
    pole.position.set(x, 7.5, z); scene.add(pole);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(3.5, .28, 1), mat('#fff1c5', .22, .15));
    lamp.position.set(x, 15.2, z); scene.add(lamp);
    const light = new THREE.PointLight('#fff0c8', 220, 42, 1.6); light.position.set(x, 14.7, z); scene.add(light);
  }

  // Crease, pitch, boundary and realistic cricket equipment.
  const pitch = new THREE.Mesh(new THREE.BoxGeometry(2.9, .08, 18), pitchMat); pitch.position.set(0, .04, -.4); pitch.receiveShadow = true; scene.add(pitch);
  for (const x of [-1.3, 1.3]) {
    const sideline = new THREE.Mesh(new THREE.BoxGeometry(.045, .012, 18), lineMat); sideline.position.set(x, .092, -.4); scene.add(sideline);
  }
  for (const z of [-8.2, -7.55, 6.1, 6.75]) {
    const crease = new THREE.Mesh(new THREE.BoxGeometry(4, .018, .045), lineMat); crease.position.set(0, .1, z); scene.add(crease);
  }
  const boundary = new THREE.Mesh(new THREE.TorusGeometry(23, .055, 6, 128), mat('#f1e6bd')); boundary.rotation.x = Math.PI / 2; boundary.position.y = .025; scene.add(boundary);

  function makeStumps(z) {
    for (let x = -.18; x <= .181; x += .18) {
      const stump = new THREE.Mesh(new THREE.CylinderGeometry(.035, .04, .78, 10), mat('#f3dfab', .4));
      stump.position.set(x, .48, z); stump.castShadow = true; scene.add(stump);
    }
    const bail = new THREE.Mesh(new THREE.BoxGeometry(.48, .045, .07), mat('#f3dfab', .4));
    bail.position.set(0, .89, z); scene.add(bail);
  }
  makeStumps(-7.25); makeStumps(6.45);

  const skin = mat('#a96e4b',.7), dark = mat('#111925', .42), padMat = mat('#e4e8e5', .5);
  const sphere = new THREE.SphereGeometry(1, 18, 14);
  function mesh(parent, geometry, material, pos) {
    const o = new THREE.Mesh(geometry, material); o.position.set(...pos); o.castShadow = true; o.receiveShadow = true; parent.add(o); return o;
  }
  function segment(parent, material, radius = .11) {
    const o = new THREE.Mesh(new THREE.CylinderGeometry(radius * .82, radius, 1, 10), material);
    o.castShadow = true; parent.add(o);
    o.userData.setEnds = (a, b) => {
      const av = new THREE.Vector3(...a), bv = new THREE.Vector3(...b), delta = bv.clone().sub(av);
      o.position.copy(av.add(bv).multiplyScalar(.5)); o.scale.y = delta.length(); o.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0), delta.normalize());
    };
    return o;
  }

  function createPlayer({ shirt = '#1564bd', batter = false } = {}) {
    const root = new THREE.Group(); scene.add(root);
    const jersey = mat(shirt, .6), trousers = mat(batter ? '#172b47' : '#f0f1ec', .72), helmet = mat(batter ? '#122a4a' : shirt, .34, .1);
    const torsoProfile=[[0,0],[.25,0],[.34,.08],[.38,.25],[.33,.48],[.31,.68],[.36,.83],[.28,1],[0,1]].map(([x,y])=>new THREE.Vector2(x,y));
    const torso=mesh(root,new THREE.LatheGeometry(torsoProfile,24),jersey,[0,.96,0]);
    mesh(root,new THREE.SphereGeometry(.19,16,12),jersey,[-.34,1.77,0]);
    mesh(root,new THREE.SphereGeometry(.19,16,12),jersey,[.34,1.77,0]);
    mesh(root,new THREE.BoxGeometry(.045,.62,.014),mat('#e8edf0',.55),[0,1.46,.335]);
    mesh(root,new THREE.BoxGeometry(.14,.14,.024),mat(batter?'#e7c65e':'#e9edf0',.45),[.18,1.68,.31]);
    mesh(root,new THREE.BoxGeometry(.34,.42,.018),jersey,[0,1.45,-.32]);
    mesh(root, new THREE.CylinderGeometry(.105,.12,.16,12), skin, [0,1.98,0]);
    const head = mesh(root, sphere, skin, [0,2.18,0]); head.scale.set(.22,.28,.2);
    const cap = mesh(root, new THREE.SphereGeometry(.245,16,10,0,Math.PI*2,0,Math.PI*.56), helmet, [0,2.27,0]); cap.scale.set(1, .75, 1);
    const visor = new THREE.Group(); root.add(visor);
    if (batter) {
      const grill=mat('#aab8c3',.35,.55);
      for (const x of [-.13,-.065,0,.065,.13]) {
        const bar=mesh(root,new THREE.CylinderGeometry(.008,.008,.31,6),grill,[x,2.08,.2]); bar.rotation.z=x*.6;
      }
      const cross=mesh(root,new THREE.CylinderGeometry(.008,.008,.3,6),grill,[0,2.02,.2]); cross.rotation.z=Math.PI/2;
    } else {
      mesh(root,new THREE.SphereGeometry(.215,14,8,0,Math.PI*2,0,Math.PI*.48),mat('#17191a'),[0,2.23,-.025]);
    }
    for (const x of [-.075,.075]) {
      const eye=mesh(root,new THREE.SphereGeometry(.027,8,6),dark,[x,2.2,.176]); eye.scale.set(1,.75,.48);
      const brow=mesh(root,new THREE.BoxGeometry(.055,.015,.018),dark,[x,2.245,.174]); brow.rotation.z=x>0?-.08:.08;
    }
    mesh(root,new THREE.SphereGeometry(.035,8,6),skin,[0,2.14,.195]);
    mesh(root,new THREE.BoxGeometry(.065,.014,.018),mat('#653c32'),[0,2.085,.183]);
    const leftLeg = segment(root, trousers, .15), rightLeg = segment(root, trousers, .15);
    const leftLower = segment(root, trousers, .115), rightLower = segment(root, trousers, .115);
    const leftPad = mesh(root, new THREE.CapsuleGeometry(.105,.38,8,14), padMat, [-.17,.55,.11]); leftPad.scale.set(.85,1,.5);
    const rightPad = mesh(root, new THREE.CapsuleGeometry(.105,.38,8,14), padMat, [.17,.55,.11]); rightPad.scale.set(.85,1,.5);
    const leftShoe = mesh(root, new THREE.BoxGeometry(.26,.11,.4), dark, [-.17,.12,.08]);
    const rightShoe = mesh(root, new THREE.BoxGeometry(.26,.11,.4), dark, [.17,.12,.08]);
    const lUpper = segment(root, jersey, .12), lFore = segment(root, skin, .09);
    const rUpper = segment(root, jersey, .12), rFore = segment(root, skin, .09);
    const gloves = [mesh(root,sphere,padMat,[0,0,0]),mesh(root,sphere,padMat,[0,0,0])];
    const batPivot = new THREE.Group(); root.add(batPivot);
    const handle = mesh(batPivot,new THREE.CylinderGeometry(.035,.045,.42,8),mat('#46362c'),[0,.32,0]);
    const blade = mesh(batPivot,new THREE.BoxGeometry(.17,.72,.09),mat('#d3ac6f',.6),[0,.88,0]); blade.rotation.z = -.06;
    const batLabel = mesh(batPivot,new THREE.BoxGeometry(.11,.3,.008),mat('#f0d394'),[0,.9,.05]);
    const numberCanvas=document.createElement('canvas'); numberCanvas.width=128; numberCanvas.height=128;
    const numberCtx=numberCanvas.getContext('2d'); numberCtx.fillStyle='#f5f4ee'; numberCtx.font='900 96px Arial'; numberCtx.textAlign='center'; numberCtx.textBaseline='middle'; numberCtx.fillText(batter?'18':'07',64,66);
    const numberTexture=new THREE.CanvasTexture(numberCanvas);
    const number=mesh(root,new THREE.PlaneGeometry(.28,.3),new THREE.MeshBasicMaterial({map:numberTexture,transparent:true}),[0,1.47,-.334]); number.rotation.y=Math.PI;
    const armGuard = mesh(root,new THREE.BoxGeometry(.11,.19,.13),mat('#d9e7ed'),[0,0,0]);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(.48,24), new THREE.MeshBasicMaterial({color:'#06130c',transparent:true,opacity:.3}));
    shadow.rotation.x=-Math.PI/2; shadow.position.y=.018; root.add(shadow);
    batPivot.visible=batter; leftPad.visible=batter; rightPad.visible=batter;
    return { root, batter, jersey, leftLeg, rightLeg,leftLower,rightLower,lUpper,lFore,rUpper,rFore,gloves,batPivot,torso,head,helmet,visor,armGuard,leftPad,rightPad,leftShoe,rightShoe,shadow };
  }

  const batter = createPlayer({ shirt:'#1767c8', batter:true }); batter.root.position.set(0,0,4.35);
  const bowler = createPlayer({ shirt:'#d8bd35' }); bowler.root.position.set(0,0,-12.2);
  const keeper = createPlayer({ shirt:'#d8bd35' }); keeper.root.scale.setScalar(.65); keeper.root.position.set(0,0,-8.8);
  const nonStriker = createPlayer({ shirt:'#1767c8',batter:true }); nonStriker.root.position.set(-1.9,0,-6.4); nonStriker.root.rotation.y=0;
  const fielders = [];
  for (const [x,z,s] of [[-6,-5,.7],[6,-5,.7],[-10,1,.8],[10,1,.8],[-7,9,.82],[7,9,.82],[-13,-9,.7],[13,-9,.7]]) {
    const f = createPlayer({shirt:'#d8bd35'}); f.root.position.set(x,0,z); f.root.scale.setScalar(s); fielders.push(f);
  }

  const teamColors={home:'#1767c8',away:'#d8bd35'};
  const uniformTextureCache=new Map();
  function uniformTexture(sourceTexture,shirtColor,pantsColor){
    const key=sourceTexture.uuid+shirtColor+pantsColor;
    if(uniformTextureCache.has(key))return uniformTextureCache.get(key);
    const image=sourceTexture.image, w=image.width||1024, h=image.height||1024;
    const surface=document.createElement('canvas');surface.width=w;surface.height=h;
    const paint=surface.getContext('2d');paint.drawImage(image,0,0,w,h);
    paint.globalCompositeOperation='color';paint.fillStyle=shirtColor;
    paint.fillRect(w*.32,h*.035,w*.36,h*.92);
    paint.fillRect(0,h*.45,w*.305,h*.255);paint.fillRect(w*.695,h*.45,w*.305,h*.255);
    paint.fillStyle=pantsColor;
    paint.fillRect(0,0,w*.31,h*.43);paint.fillRect(w*.69,0,w*.31,h*.43);
    paint.globalCompositeOperation='source-over';
    const texture=new THREE.CanvasTexture(surface);texture.flipY=sourceTexture.flipY;
    texture.colorSpace=sourceTexture.colorSpace;texture.wrapS=sourceTexture.wrapS;texture.wrapT=sourceTexture.wrapT;
    texture.magFilter=sourceTexture.magFilter;texture.minFilter=sourceTexture.minFilter;texture.generateMipmaps=sourceTexture.generateMipmaps;
    texture.needsUpdate=true;uniformTextureCache.set(key,texture);return texture;
  }
  function addCricketKit(player,teamColor,isBatter){
    const model=player.rigModel;
    model.traverse((node)=>{
      if(!node.isMesh)return;
      node.castShadow=true;node.receiveShadow=true;
      const wasArray=Array.isArray(node.material),mats=wasArray?node.material:[node.material];
      const prepared=mats.map((material)=>{
        const copy=material.clone();
        if(copy.name.includes('_body')&&copy.map){copy.userData.originalUniformMap=copy.map;copy.map=uniformTexture(copy.map,teamColor,'#18324f');}
        return copy;
      });
      node.material=wasArray?prepared:prepared[0];
    });
    const gear=mat(isBatter?'#102747':teamColor,.35,.08);
    if(isBatter){
      const helmet=new THREE.Mesh(new THREE.SphereGeometry(.2,22,14,0,Math.PI*2,0,Math.PI*.62),gear);
      helmet.position.set(0,2.15,0);helmet.castShadow=true;player.root.add(helmet);
      const grill=new THREE.Group();
      for(const x of [-.12,-.06,0,.06,.12]){const bar=new THREE.Mesh(new THREE.CylinderGeometry(.007,.007,.27,6),mat('#bbc4cc',.3,.6));bar.position.set(x,1.96,.12);bar.rotation.z=x*.45;grill.add(bar);}
      const cross=new THREE.Mesh(new THREE.CylinderGeometry(.007,.007,.26,6),mat('#bbc4cc',.3,.6));cross.position.set(0,1.92,.12);cross.rotation.z=Math.PI/2;grill.add(cross);player.root.add(grill);
      for(const x of [-.19,.19]){const pad=new THREE.Mesh(new THREE.CapsuleGeometry(.095,.42,8,12),mat('#e8edf0',.5));pad.position.set(x,.52,.14);pad.castShadow=true;player.root.add(pad);}
      const bat=new THREE.Group();
      const bladeShape=new THREE.Shape();bladeShape.moveTo(-.11,-.78);bladeShape.lineTo(.11,-.78);bladeShape.lineTo(.13,-.08);bladeShape.lineTo(.09,.02);bladeShape.lineTo(-.09,.02);bladeShape.lineTo(-.13,-.08);bladeShape.closePath();
      const blade=new THREE.Mesh(new THREE.ExtrudeGeometry(bladeShape,{depth:.055,bevelEnabled:true,bevelSegments:2,steps:1,bevelSize:.012,bevelThickness:.012}),mat('#d6b176',.6));blade.position.z=-.027;blade.castShadow=true;bat.add(blade);
      const grip=new THREE.Mesh(new THREE.CylinderGeometry(.032,.036,.38,9),mat('#342c2b'));grip.position.y=.2;bat.add(grip);
      const logo=new THREE.Mesh(new THREE.BoxGeometry(.07,.22,.008),mat('#f4e6bd',.5));logo.position.set(0,-.38,.06);bat.add(logo);
      bat.position.set(.34,1.28,.16);bat.rotation.z=-.14;player.root.add(bat);player.rigBat=bat;
    }
  }
  function attachRigged(player,source,shirtColor,isBatter){
    player.root.children.forEach((child)=>{child.visible=false;});
    const rig=cloneSkinnedModel(source.scene);player.rigModel=rig;
    const bounds=new THREE.Box3().setFromObject(rig),size=bounds.getSize(new THREE.Vector3());
    // Keep the model's authored meter scale. The raw skinned-mesh bounds omit
    // the full bone pose on some devices and can otherwise scale adults up several times.
    const scale=Math.min(1,2.18/Math.max(size.y,.1));rig.scale.setScalar(scale);rig.position.y=-bounds.min.y*scale;
    player.root.add(rig);player.rigHeight=2.18;
    player.mixer=new THREE.AnimationMixer(rig);player.actions={};
    player.rigBones={rightArm:rig.getObjectByName('Bip01 R UpperArm'),leftArm:rig.getObjectByName('Bip01 L UpperArm'),rightForearm:rig.getObjectByName('Bip01 R Forearm'),leftForearm:rig.getObjectByName('Bip01 L Forearm'),spine:rig.getObjectByName('Bip01 Spine2')};
    player.teamKey=player===batter||player===nonStriker?'home':'away';
    addCricketKit(player,shirtColor,isBatter);
    return player;
  }
  function attachAnimations(player,clips){
    for(const name of ['idle','walk','run']){
      const clip=clips[name];if(!clip)continue;
      const action=player.mixer.clipAction(clip);action.enabled=true;action.setLoop(THREE.LoopRepeat,Infinity);player.actions[name]=action;
    }
    player.activeAction='';
    setAction(player,'idle',0);
  }
  function setAction(player,name,fade=.2){
    if(!player.actions?.[name]||player.activeAction===name)return;
    const next=player.actions[name],previous=player.actions[player.activeAction];
    next.reset().fadeIn(fade).play();if(previous)previous.fadeOut(fade);player.activeAction=name;
  }
  async function loadRiggedPlayers(){
    const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    try{
      await MeshoptDecoder.ready;
      const [homeModel,awayModel,idleFile,walkFile,runFile]=await Promise.all([
        loader.loadAsync('assets/third-party/cricket-player-06.glb'),
        loader.loadAsync('assets/third-party/cricket-player-away.glb'),
        loader.loadAsync('assets/third-party/idle.glb'),
        loader.loadAsync('assets/third-party/walk.glb'),
        loader.loadAsync('assets/third-party/run.glb')
      ]);
      const clips={idle:idleFile.animations[0],walk:walkFile.animations[0],run:runFile.animations[0]};
      attachRigged(batter,homeModel,teamColors.home,true);attachAnimations(batter,clips);
      attachRigged(nonStriker,homeModel,teamColors.home,false);attachAnimations(nonStriker,clips);
      attachRigged(bowler,awayModel,teamColors.away,false);attachAnimations(bowler,clips);
      attachRigged(keeper,awayModel,teamColors.away,false);attachAnimations(keeper,clips);
      fielders.forEach((player,index)=>{const source=index%2?homeModel:awayModel;attachRigged(player,source,index%2?teamColors.home:teamColors.away,false);attachAnimations(player,clips);});
      if(teamColors.home!=='#1767c8'||teamColors.away!=='#d8bd35')setTeams(teamColors.home,teamColors.away);
    }catch(error){console.warn('Rigged cricket models unavailable; using the built-in 3D players.',error);}
  }

  const ball = new THREE.Mesh(new THREE.SphereGeometry(.13,20,16), mat('#c73334',.36));
  ball.castShadow = true; scene.add(ball);
  const seam = new THREE.Mesh(new THREE.TorusGeometry(.105,.009,4,24), mat('#f3e6cf',.4));
  seam.rotation.set(.7,.6,.25); ball.add(seam);
  const ballLight = new THREE.PointLight('#ff6767', 1.8, 2.6); ball.add(ballLight);

  function setBone(bone,a,b) { bone.userData.setEnds(a,b); }
  function animatePlayer(p, kind, progress, t, swing) {
    const q = Math.max(0, Math.min(1, progress));
    const gait = Math.sin(t*11 + (kind==='bowler'?0:1));
    if(p.rigModel){
      animateRiggedPlayer(p,kind,q,t,swing);
      return;
    }
    let lx=-.17, rx=.17, ly=.12, ry=.12, lHip=-.45*gait, rHip=.45*gait;
    let lShoulder=[-.42,1.82,.0], rShoulder=[.42,1.82,0], lElbow=[-.54,1.46,0], rElbow=[.54,1.46,0], lHand=[-.52,1.14,.08], rHand=[.52,1.14,.08];
    if (kind === 'bowler') {
      const run = q < .48 ? q/.48 : 1;
      p.root.position.z = -12.2 + run*4.55;
      p.root.rotation.x = q < .48 ? -.12 : -.2;
      lHip = -.72*gait; rHip=.72*gait;
      lElbow=[-.58,1.52,.08]; lHand=[-.65,1.26,.15];
      const bowl = q < .43 ? .25 : Math.min(1,(q-.43)/.22);
      rElbow=[.5,1.55 + bowl*.5,0]; rHand=[.53,1.25+bowl*.88,0];
      if (q>.62) { rElbow=[.56,1.9, .16]; rHand=[.72,1.68,.38]; p.root.rotation.x=.28; }
    } else if (kind === 'batter') {
      p.root.position.z = 4.35;
      const backswing = progress > .54 ? Math.min(1,(progress-.54)/.16) : 0;
      const hit = swing > 0 ? Math.min(1,swing/.42) : 0;
      p.root.rotation.y = Math.PI + (hit ? -.45 + hit*.35 : backswing*-.18);
      lHip = -.12*gait; rHip=.12*gait;
      lShoulder=[-.38,1.82,.08]; rShoulder=[.38,1.82,.08];
      lElbow=[-.32,1.58,.15+backswing*.18]; rElbow=[.38,1.63,.16+backswing*.25];
      lHand=[-.2,1.42,.28+backswing*.2]; rHand=[.02,1.4,.35+backswing*.24];
      if(hit){lHand=[-.28,1.55,.35];rHand=[-.03,1.66,.34];}
      p.batPivot.position.set(.02,1.38,.34); p.batPivot.rotation.x = -1.1 + backswing*.95 - hit*1.5; p.batPivot.rotation.z = -.15 + hit*.45;
    } else {
      p.root.rotation.y=Math.atan2(-p.root.position.x,-p.root.position.z);
      p.root.rotation.x=0;
      lHip=-.08*gait; rHip=.08*gait;
      lElbow=[-.55,1.47,.04]; rElbow=[.55,1.47,.04];
      lHand=[-.58,1.18,.08]; rHand=[.58,1.18,.08];
    }
    const leg = (hip,upper,lower,pad,shoe,delta) => {
      const kneePoint=[hip[0]+Math.sin(delta)*.32, .55+Math.max(0,Math.cos(delta))*.2, hip[2]];
      const ankle=[kneePoint[0]+Math.sin(delta)*.13,.14,kneePoint[2]+.08];
      setBone(upper,hip,kneePoint); setBone(lower,kneePoint,ankle);
      pad.position.set((kneePoint[0]+ankle[0])*.5,.48,(kneePoint[2]+ankle[2])*.5+.07);
      pad.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),new THREE.Vector3(ankle[0]-kneePoint[0],ankle[1]-kneePoint[1],ankle[2]-kneePoint[2]).normalize());
      shoe.position.set(ankle[0],.1,ankle[2]+.08);
    };
    leg([-.17,.98,0],p.leftLeg,p.leftLower,p.leftPad,p.leftShoe,lHip); leg([.17,.98,0],p.rightLeg,p.rightLower,p.rightPad,p.rightShoe,rHip);
    setBone(p.lUpper,lShoulder,lElbow); setBone(p.lFore,lElbow,lHand);
    setBone(p.rUpper,rShoulder,rElbow); setBone(p.rFore,rElbow,rHand);
    p.gloves[0].position.set(...lHand); p.gloves[1].position.set(...rHand);
  }

  function animateRiggedPlayer(p,kind,q,t,swing){
    const moving=kind==='bowler'?q<.72:kind==='batter'?last.mode==='after'&&last.runs>0&&last.shot<.72:kind==='nonStriker'?last.mode==='after'&&last.runs>0&&last.shot<.72:false;
    setAction(p,moving?'run':'idle',.16);
    const bones=p.rigBones;
    if(kind==='bowler'){
      const run=Math.min(1,q/.48);
      p.root.position.set(0,0,-12.2+run*4.55);
      p.root.rotation.set(q>.62?.12:-.04,0,0);
      const release=q<.4?0:Math.sin(Math.min(1,(q-.4)/.23)*Math.PI);
      if(bones.rightArm){bones.rightArm.rotation.x-=release*.9;bones.rightArm.rotation.z+=release*.48;}
      if(bones.rightForearm)bones.rightForearm.rotation.z-=release*.62;
    }else if(kind==='batter'){
      p.root.position.set(0,0,4.35);p.root.rotation.y=Math.PI+(swing>0?-.22+Math.min(1,swing/.42)*.38:0);
      if(p.rigBat){p.rigBat.rotation.x=-.8-Math.min(1,swing/.42)*1.05;p.rigBat.rotation.z=-.12+Math.min(1,swing/.42)*.5;}
      const hit=swing>0?Math.min(1,swing/.42):0;
      if(bones.rightArm)bones.rightArm.rotation.z+=hit*.62;
      if(bones.rightForearm)bones.rightForearm.rotation.z-=hit*.3;
    }else if(kind==='nonStriker'){
      const run=last.mode==='after'&&last.runs>0?Math.min(1,last.shot/.72):0;
      p.root.position.set(-1.9+1.9*run,0,-6.4+10.75*run);p.root.rotation.y=0;
    }else{
      p.root.rotation.y=Math.atan2(-p.root.position.x,-p.root.position.z);
    }
  }

  const clock = new THREE.Clock();
  let last = { mode:'ready', progress:0, swing:0, time:0, shot:0, runs:0 };
  let cameraBaseY=7;
  function resize() {
    const rotatedPortrait=document.body.classList.contains('in-match')&&window.innerHeight>window.innerWidth;
    const w=rotatedPortrait?window.innerHeight:window.innerWidth, h=rotatedPortrait?window.innerWidth:window.innerHeight, portrait=h>w;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.7)); renderer.setSize(w,h,false);
    camera.aspect=w/h; camera.fov=portrait?52:42; cameraBaseY=portrait?6.3:6.5; camera.position.set(portrait?0:5.8,cameraBaseY,portrait?16:13);
    camera.lookAt(0,.55,-1.3); camera.updateProjectionMatrix();
  }
  window.addEventListener('resize',resize,{passive:true}); resize();
  renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  document.body.classList.add('has-3d');

  function setTeams(homeColor, awayColor) {
    if(homeColor)teamColors.home=homeColor;
    if(awayColor)teamColors.away=awayColor;
    for(const player of [batter,nonStriker,bowler,keeper,...fielders]){
      const color=teamColors[player.teamKey||((player===batter||player===nonStriker)?'home':'away')];
      player.jersey.color.set(color);
      player.rigModel?.traverse(node=>{
        if(!node.isMesh)return;
        const mats=Array.isArray(node.material)?node.material:[node.material];
        for(const material of mats)if(material.userData.originalUniformMap)material.map=uniformTexture(material.userData.originalUniformMap,color,'#18324f');
      });
    }
  }
  function update(data={}) { last={...last,...data}; }
  function frame() {
    requestAnimationFrame(frame);
    const delta=clock.getDelta(),t=clock.elapsedTime,d=last;
    const p=d.progress||0, swing=d.swing||0;
    for(const player of [batter,nonStriker,bowler,keeper,...fielders])player.mixer?.update(delta);
    animatePlayer(bowler,'bowler',d.mode==='flying'?p:0,t,0);
    animatePlayer(batter,'batter',d.mode==='flying'?p:0,t,swing);
    animatePlayer(nonStriker,'nonStriker',0,t,0);
    animatePlayer(keeper,'keeper',0,t,0);
    fielders.forEach((f,i)=>animatePlayer(f,'fielder',0,t*.24+i,0));
    if(d.mode==='flying' && p>.46){
      const u=Math.max(0,Math.min(1,(p-.46)/.54));
      ball.visible=true; ball.position.set(Math.sin(u*Math.PI)*.45,1.15+Math.sin(u*Math.PI)*.68, -7.65+u*11.45); ball.rotation.x+=.21; ball.rotation.z+=.13;
      ball.scale.setScalar(.52+u*.52);
    } else if(d.mode==='after' && d.shot>0){
      const u=Math.min(1,d.shot/.95),dir=d.direction||0;
      ball.visible=u<1; ball.position.set(dir*3.8*u,1.2+Math.sin(u*Math.PI)*4.5,5.1-u*14);
      ball.scale.setScalar(.95-u*.4);
    } else ball.visible=false;
    const impactShake=d.shot>0&&d.shot<.3?Math.sin(d.shot*85)*.05:0;
    camera.position.y = cameraBaseY + Math.sin(t*.13)*.018 + impactShake;
    camera.lookAt(0,.55,-1.2);
    renderer.render(scene,camera);
  }
  loadRiggedPlayers();
  frame();
  window.cricket3d={update,setTeams};
})();

