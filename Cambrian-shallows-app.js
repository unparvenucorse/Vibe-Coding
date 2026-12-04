// Rendering loop, controls, and startup
//
// This file connects the simulation clock to browser animation. It has no
// Three.js mesh construction, and it delegates simulation updates to step().
// Keeping controls here makes keyboard and UI behavior easy to find.
// ---------- render loop ----------
const dummy=new THREE.Object3D(),dummy2=new THREE.Object3D();
let renderedSimulationVisualRevision=-1;
function renderPlanktonClouds(mesh,clouds,tt){
  // Each logical cloud becomes five visible spheres. The cloud's fullness
  // determines its spread and scale, while the same cloud keeps a stable seed
  // so its drifting parts do not jump randomly each frame.
  mesh.count=clouds.length*PLANKTON_VISUAL_PARTS;
  clouds.forEach((p,i)=>{
    const fullness=p.massKg/p.maxMassKg,spread=(2+fullness*2.5)*p.visualScale;
    for(let k=0;k<PLANKTON_VISUAL_PARTS;k++){
      const a=p.seed+k*2.4+tt*0.08,d=k?spread*(0.45+0.2*Math.sin(tt+p.seed+k)):0,j=i*PLANKTON_VISUAL_PARTS+k;
      dummy2.position.set(p.x-W/2+Math.cos(a)*d,p.height+Math.sin(tt*0.7+p.seed+k)*0.35,p.y-H/2+Math.sin(a)*d);
      dummy2.scale.setScalar((1.2+fullness*0.8)*(k?0.75:1)*p.visualScale);dummy2.updateMatrix();mesh.setMatrixAt(j,dummy2.matrix);
    }
  });
  mesh.instanceMatrix.needsUpdate=true;
}
function resetRocks(){
  // Rock sizes are staged from a few large islands and seamounts down to many
  // small boulders. World size and rockiness scale the count proportionally.
  rocks=[];
  const areaScale=worldScale*worldScale,rockinessScale=seabedRockiness/DEFAULTS.rockiness;
  const islandEnd=Math.round(6*areaScale*rockinessScale),seamountEnd=Math.round(30*areaScale*rockinessScale),boulderEnd=Math.round(80*areaScale*rockinessScale);
  const rockCount=Math.min(ROCK_CAP,Math.round(ROCK_CAP*areaScale*seabedRockiness/100));
  for(let i=0;i<rockCount;i++){
    let rx,rz,h;
    if(i<islandEnd){rx=(55+Math.random()*45)*worldScale;rz=(55+Math.random()*45)*worldScale;h=105+Math.random()*50}
    else if(i<seamountEnd){rx=(28+Math.random()*42)*worldScale;rz=(28+Math.random()*42)*worldScale;h=25+Math.random()*70}
    else if(i<boulderEnd){rx=(12+Math.random()*28)*worldScale;rz=(12+Math.random()*28)*worldScale;h=8+Math.random()*24}
    else{rx=(4+Math.random()*16)*worldScale;rz=(4+Math.random()*16)*worldScale;h=2+Math.random()*6}
    const r={x:Math.random()*W,y:Math.random()*H,rx,rz,h,a:Math.random()*Math.PI*2};
    rocks.push(r);dummy.position.set(r.x-W/2,seabedUndulationHeight(r.x,r.y),r.y-H/2);dummy.rotation.set(0,r.a,0);dummy.scale.set(r.rx,r.h,r.rz);dummy.updateMatrix();rockMesh.setMatrixAt(i,dummy.matrix);
  }
  buildRockGrid();rockMesh.count=rocks.length;rockMesh.instanceMatrix.needsUpdate=true;
}
const hc=$('h'),hx=hc.getContext('2d');
function resizeHistoryCanvas(){
  const width=hc.clientWidth,height=hc.clientHeight;
  if(!width||!height)return null;
  const pixelRatio=Math.min(devicePixelRatio||1,2),pixelWidth=Math.round(width*pixelRatio),pixelHeight=Math.round(height*pixelRatio);
  if(hc.width!==pixelWidth||hc.height!==pixelHeight){hc.width=pixelWidth;hc.height=pixelHeight}
  hx.setTransform(pixelRatio,0,0,pixelRatio,0,0);
  return{width,height};
}
let frame=0,lastT=performance.now(),lastFishVisualAt=lastT/1000;
const keys={};
addEventListener('keydown',e=>{keys[e.key.toLowerCase()]=true});
addEventListener('keyup',e=>{keys[e.key.toLowerCase()]=false});
addEventListener('blur',()=>{for(const k in keys)keys[k]=false});
function idleTrickAnimation(c,g){
  const state=g.userData.idleTrick||(g.userData.idleTrick={wasIdle:false,type:null});
  if(!c.idle||c.fleeing>0){state.wasIdle=false;state.type=null;return null}
  if(!state.wasIdle){state.wasIdle=true;state.nextAt=simulationYears+240+Math.random()*480}
  if(!state.type&&simulationYears>=state.nextAt){
    state.type=Math.random()<0.5?'loop':'roll';
    const saver=0.1+0.9*(1-hungerFraction(c));
    const swimSpeed=Math.max(0.01,c.speed*0.25*saver);
    state.radius=Math.max(state.type==='loop'?0.9:0.25,c.massKg*c.visualScale*(state.type==='loop'?1.5:0.45));
    state.durationYears=clamp(2*Math.PI*state.radius/swimSpeed,state.type==='loop'?60:40,state.type==='loop'?420:180);
    state.direction=state.type==='roll'&&Math.random()<0.5?-1:1;
    state.startedAt=simulationYears;
  }
  if(!state.type)return null;
  const phase=(simulationYears-state.startedAt)/state.durationYears;
  if(phase>=1){state.type=null;state.nextAt=simulationYears+240+Math.random()*480;return null}
  return{type:state.type,phase,direction:state.direction,radius:state.radius};
}
function render(){
  // Each browser frame may process zero or several years of simulation. Integer
  // multipliers handle normal speeds; the fractional remainder provides smooth
  // control for speeds below or between whole-year values.
  const sp=+$('spd').value,tt=performance.now()/1000,visualDelta=clamp(tt-lastFishVisualAt,0,0.05);lastFishVisualAt=tt;timeU.value=tt;
  for(const t of caus){t.offset.x=tt*t.sx;t.offset.y=tt*t.sy}
  if(!paused){
    let n=Math.floor(sp),rem=sp-n;
    while(n-->0)step(1);
    if(rem>0)step(rem);
  }
  const refreshSimulationInstances=renderedSimulationVisualRevision!==simulationVisualRevision;
  // sync meshes
  // The live simulation objects are authoritative. These loops create, remove,
  // and transform Three.js meshes to mirror that state, but do not change the
  // simulation's stored positions or energy.
  if(refreshSimulationInstances)for(const [c,visual] of meshes)if(c.dead){disposeFishVisual(visual);meshes.delete(c)}
  for(const c of cs){
    let visual=meshes.get(c);
    if(!visual||visual.memberCount!==animalGroupSize(c)){
      if(visual)disposeFishVisual(visual);
      addMesh(c);visual=meshes.get(c);
    }
    if(visual.isFlockVisual){updateGroupFishVisual(c,visual,tt,visualDelta);continue}
    const g=visual;
    const rr=c.massKg*c.visualScale,sw=Math.sin(tt*(3+c.speed*5)+c.id),trick=idleTrickAnimation(c,g);
    let visualX=c.x,visualY=fishY(c)+c.h+Math.sin(tt*1.3+c.id)*0.8,visualZ=c.y,pitch=c.pitch,roll=0;
    if(trick&&trick.type==='loop'){
      const angle=trick.phase*Math.PI*2,forwardOffset=trick.radius*Math.sin(angle);
      visualX=clamp(c.x+Math.cos(c.a)*forwardOffset,0,W);
      visualZ=clamp(c.y+Math.sin(c.a)*forwardOffset,0,H);
      visualY+=trick.radius*(1-Math.cos(angle));pitch+=angle;
      const verticalExtent=Math.sqrt((rr*1.4*Math.sin(pitch))**2+(rr*0.8*Math.cos(pitch))**2);
      visualY=Math.max(visualY,seabedHeight(visualX,visualZ)+verticalExtent+0.35);
    }else if(trick&&trick.type==='roll')roll=trick.direction*trick.phase*Math.PI*2;
    g.position.set(visualX-W/2,visualY,visualZ-H/2);
    g.rotation.order='YXZ';g.rotation.set(0,-c.a,pitch,'YXZ');
    if(roll)g.rotateX(roll);
    g.scale.setScalar(rr);
    g.userData.tail.rotation.y=sw*(c.idle?0.15:0.55);
  }
  for(let i=0;i<plankN;i++){const j=i*3;plankPos[j+1]+=0.04;plankPos[j]+=Math.sin(tt*0.5+i)*0.03;if(plankPos[j+1]>OCEAN_SURFACE_METERS-6)plankPos[j+1]=4}
  plankGeo.attributes.position.needsUpdate=true;
  if(refreshSimulationInstances){
    if(plants.length>plantCap){
      // plant count is unbounded, so grow the instance buffer when needed
      scene.remove(plantMesh);plantMesh.dispose();
      plantCap=Math.max(plantCap*2,plants.length);
      plantMesh=new THREE.InstancedMesh(plantGeo,plantMat,plantCap);plantMesh.frustumCulled=false;scene.add(plantMesh);
    }
    plantMesh.count=plants.length;
    plants.forEach((p,i)=>{const k=(0.35+1.15*p.massKg)*p.visualScale;dummy.position.set(p.x-W/2,p.baseHeight||0,p.y-H/2);dummy.rotation.y=(p.x*7.3+p.y*3.1)%6.28;dummy.scale.setScalar(k);dummy.updateMatrix();plantMesh.setMatrixAt(i,dummy.matrix)});
    plantMesh.instanceMatrix.needsUpdate=true;
  }
  if(phytoplankton.length>phytoCap){
    scene.remove(phytoMesh);phytoMesh.dispose();
    phytoCap=Math.max(phytoCap*2,phytoplankton.length);
    phytoMesh=new THREE.InstancedMesh(phytoGeo,phytoMat,phytoCap*PLANKTON_VISUAL_PARTS);phytoMesh.frustumCulled=false;scene.add(phytoMesh);
  }
  renderPlanktonClouds(phytoMesh,phytoplankton,tt);
  if(zooplankton.length>zooCap){
    scene.remove(zooMesh);zooMesh.dispose();
    zooCap=Math.max(zooCap*2,zooplankton.length);
    zooMesh=new THREE.InstancedMesh(phytoGeo,zooMat,zooCap*PLANKTON_VISUAL_PARTS);zooMesh.frustumCulled=false;scene.add(zooMesh);
  }
  renderPlanktonClouds(zooMesh,zooplankton,tt);
  if(refreshSimulationInstances){
  eggMesh.count=eggs.length*EC;eggDots.count=0;
  let embryoIndex=0;
  eggs.forEach((g,i)=>{
    const r=eggRadius(g),prog=g.ageYears/hatchDuration(g.birthMassFraction);
    for(let k=0;k<EC;k++){
      const an=g.u*7+k*1.256+Math.sin(g.u*3+k)*0.4,dist=k?r*(1.15+0.5*((Math.sin(g.u*13+k*5)+1)/2)):0;
      const ex=g.x-W/2+Math.cos(an)*dist,ez=g.y-H/2+Math.sin(an)*dist,j=i*EC+k;
      dummy2.position.set(ex,g.height+r*0.95,ez);dummy2.scale.setScalar(r);dummy2.updateMatrix();eggMesh.setMatrixAt(j,dummy2.matrix);
    }
    const embryos=eggHatchlingCount(g);
    for(let k=0;k<embryos;k++){
      const an=g.u*7+k*6.283/Math.max(1,embryos),dist=embryos>1?r*0.45:0;
      dummy2.position.set(g.x-W/2+Math.cos(an)*dist,g.height+r*0.96,g.y-H/2+Math.sin(an)*dist);
      dummy2.scale.setScalar(r*(0.18+0.42*prog));dummy2.updateMatrix();eggDots.setMatrixAt(embryoIndex++,dummy2.matrix);
    }
  });
  eggDots.count=embryoIndex;
  eggMesh.instanceMatrix.needsUpdate=true;eggDots.instanceMatrix.needsUpdate=true;
  const activeCorpses=new Set(corpses);
  for(const [corpse,visual] of corpseVisuals)if(!activeCorpses.has(corpse)){disposeCorpseVisual(visual);corpseVisuals.delete(corpse)}
  for(const corpse of corpses){
    let visual=corpseVisuals.get(corpse);
    if(!visual){visual=createCorpseVisual(corpse);corpseVisuals.set(corpse,visual)}
    else updateCorpseVisual(corpse,visual);
  }
  bloodMesh.count=bloodParticles.length;
  bloodParticles.forEach((p,i)=>{
    const fade=1-p.ageYears/p.lifespanYears;
    dummy3.rotation.set(0,0,0);dummy3.position.set(p.x,p.y,p.z);dummy3.scale.setScalar(p.visualRadius*fade);dummy3.updateMatrix();bloodMesh.setMatrixAt(i,dummy3.matrix);bloodMesh.setColorAt(i,p.scavenging?scavengingBloodColor:predationBloodColor);
  });
  bloodMesh.instanceMatrix.needsUpdate=true;if(bloodMesh.instanceColor)bloodMesh.instanceColor.needsUpdate=true;
    renderedSimulationVisualRevision=simulationVisualRevision;
  }
  const alertRadius=Math.max(350,Math.min(900,cam.r*0.8)),alertRadius2=alertRadius*alertRadius;
  let alertCount=0;
  for(const c of cs)if(c.alert>0&&(c.x-W/2-cam.target.x)**2+(c.y-H/2-cam.target.z)**2<=alertRadius2){
    if(alertCount>=alertCapacity){
      alertCapacity*=2;alertPositions=new Float32Array(alertCapacity*3);
      alertGeometry.setAttribute('position',new THREE.BufferAttribute(alertPositions,3));
    }
    const j=alertCount++*3;alertPositions[j]=c.x-W/2;alertPositions[j+1]=fishY(c)+c.h+c.massKg*0.8+3;alertPositions[j+2]=c.y-H/2;
  }
  alertGeometry.attributes.position.needsUpdate=true;alertGeometry.setDrawRange(0,alertCount);
  if(sel&&!sel.dead){
    const height=selectionHeight(selType,sel);
    ring.visible=true;ring.position.set(sel.x-W/2,height,sel.y-H/2);ring.scale.setScalar(selectionMarkerScale(selType,sel));
    if(selType==='animal'){
      visionGroup.visible=true;visionGroup.position.set(sel.x-W/2,height,sel.y-H/2);visionGroup.rotation.y=-sel.a;visionGroup.scale.setScalar(sel.vision);
    }else visionGroup.visible=false;
    if(followSelected)cam.target.lerp(v3.set(sel.x-W/2,height,sel.y-H/2),0.08);
    if(frame%4===0)showInfo();
  }else if(sel)showInfo();
  // WASD pans the camera, Q/E turns it
  const now=performance.now(),dtc=Math.min((now-lastT)/1000,0.05);lastT=now;
  const mx=(keys.d?1:0)-(keys.a?1:0),mz=(keys.w?1:0)-(keys.s?1:0);
  if(mx||mz){
    followSelected=false;
    const mv=cam.r*0.9*dtc,sn=Math.sin(cam.theta),cn=Math.cos(cam.theta);
    cam.target.x=clamp(cam.target.x+(mx*cn-mz*sn)*mv,-W/2-100,W/2+100);
    cam.target.z=clamp(cam.target.z+(-mx*sn-mz*cn)*mv,-H/2-100,H/2+100);
  }
  cam.theta+=((keys.q?1:0)-(keys.e?1:0))*1.5*dtc;
  placeCam();renderer.render(scene,camera);
  if(frame++%6===0)stats();
  requestAnimationFrame(render);
}
const historyMetrics=[
  {key:'animalEnergyKcal',color:'#d16bb4',energy:true},
  {key:'plantEnergyKcal',color:'#79aa42',energy:true},
  {key:'otherEnergyKcal',color:'#d28a45',energy:true},
  {key:'speed',color:'#3b82c4',normalize:v=>(v-R.speed[0])/(R.speed[1]-R.speed[0])},
  {key:'maxMassKg',color:'#b98a2e',normalize:v=>(v-R.massKg[0])/(R.massKg[1]-R.massKg[0])},
  {key:'diet',color:'#d0453a',normalize:v=>v},
  {key:'vision',color:'#8a55aa',normalize:v=>(v-R.vision[0])/(R.vision[1]-R.vision[0])},
  {key:'agility',color:'#408b58',normalize:v=>(v-R.agility[0])/(R.agility[1]-R.agility[0])},
  {key:'birthMassFraction',color:'#279994',normalize:v=>(v-R.birthMassFraction[0])/(R.birthMassFraction[1]-R.birthMassFraction[0])},
  {key:'averageEggs',color:'#d48d36',normalize:averageEggsNormalized},
  {key:'gestationYears',color:'#6c59b5',normalize:gestationYearsNormalized}
];
let lastHistoryChartKey=null;
// Stats redraws the small dashboard and trait-history graph. It runs less
// often than the main render loop because text and canvas drawing are relatively costly.
function stats(){
  const a=avg();
  const energySample=hist.length?hist[hist.length-1]:historySnapshot();
  $('sP').textContent=formatCompactNumber(a.n);$('sS').textContent=a.speed.toFixed(2);$('sZ').textContent=a.maxMassKg.toFixed(1);
  $('sD').textContent=a.diet.toFixed(2);$('sV').textContent=a.vision.toFixed(0);$('sG').textContent=formatCompactNumber(a.generation);$('sE').textContent=formatCompactNumber(eggs.length);$('sPl').textContent=formatCompactNumber(plants.length+phytoplankton.length+zooplankton.length);
  const chartSize=resizeHistoryCanvas();
  $('sAg').textContent=a.agility.toFixed(2);$('sEggs').textContent=a.averageEggs.toFixed(2);$('sGestation').textContent=a.gestationYears.toFixed(0);
  $('sB').textContent=(a.birthMassFraction*100).toFixed(0)+'%';updateSpeciesTable();
  const kcal=value=>formatCompactNumber(Math.round(value));
  $('historyEnergyReadout').textContent=`Latest sample (year ${formatCompactNumber(energySample.year)}): animals ${kcal(energySample.animalEnergyKcal)} kcal · plants ${kcal(energySample.plantEnergyKcal)} kcal · other ${kcal(energySample.otherEnergyKcal)} kcal`;
  const horizon=+$('historyHorizon').value,startYear=simulationYears-horizon;
  const metricSelection=historyMetrics.map(metric=>$(`historyMetric-${metric.key}`).checked?'1':'0').join('');
  const chartKey=`${simulationVisualRevision}|${simulationYears}|${horizon}|${hist.length}|${chartSize?chartSize.width:0}|${chartSize?chartSize.height:0}|${hc.width}|${hc.height}|${metricSelection}`;
  if(chartKey===lastHistoryChartKey)return;
  lastHistoryChartKey=chartKey;
  if(!chartSize)return;
  hx.clearRect(0,0,chartSize.width,chartSize.height);
  hx.strokeStyle=css('--line');hx.lineWidth=1;hx.strokeRect(0.5,0.5,chartSize.width-1,chartSize.height-1);
  let low=0,high=hist.length;
  while(low<high){
    const middle=(low+high)>>1;
    if(hist[middle].year<startYear)low=middle+1;else high=middle;
  }
  const firstIndex=low,sampleCount=hist.length-firstIndex;
  if(!sampleCount)return;
  let energyMaximum=1;
  for(let i=firstIndex;i<hist.length;i++){
    const sample=hist[i];
    energyMaximum=Math.max(energyMaximum,sample.animalEnergyKcal,sample.plantEnergyKcal,sample.otherEnergyKcal);
  }
  const bucketCount=Math.min(sampleCount,Math.max(1,Math.floor(chartSize.width)));
  for(const metric of historyMetrics){
    if(!$(`historyMetric-${metric.key}`).checked)continue;
    const valueAt=index=>metric.energy?hist[index][metric.key]/energyMaximum:clamp(metric.normalize(hist[index][metric.key]),0,1);
    let hasPoint=false;
    const drawPoint=index=>{
      const value=valueAt(index),x=sampleCount>1?(index-firstIndex)/(sampleCount-1)*chartSize.width:chartSize.width,y=chartSize.height-4-value*(chartSize.height-8);
      if(hasPoint)hx.lineTo(x,y);else{hx.moveTo(x,y);hasPoint=true}
    };
    hx.strokeStyle=metric.color;hx.lineWidth=2;hx.beginPath();
    for(let bucket=0;bucket<bucketCount;bucket++){
      const bucketStart=firstIndex+Math.floor(bucket*sampleCount/bucketCount),bucketEnd=firstIndex+Math.floor((bucket+1)*sampleCount/bucketCount);
      let minimumIndex=bucketStart,maximumIndex=bucketStart,minimum=valueAt(bucketStart),maximum=minimum;
      for(let i=bucketStart+1;i<bucketEnd;i++){
        const value=valueAt(i);
        if(value<minimum){minimum=value;minimumIndex=i}
        if(value>maximum){maximum=value;maximumIndex=i}
      }
      if(minimumIndex<maximumIndex){drawPoint(minimumIndex);drawPoint(maximumIndex)}
      else if(maximumIndex<minimumIndex){drawPoint(maximumIndex);drawPoint(minimumIndex)}
      else drawPoint(minimumIndex);
    }
    hx.stroke();
  }
}
// Initial control values are set from the shared defaults. Each input handler
// updates text or simulation state, while reset applies world-size changes.
$('spd').value=DEFAULTS.simSpeed;
$('mut').value=DEFAULTS.mutation;
$('food').value=DEFAULTS.plantGrowth;
$('groupMass').value=DEFAULTS.groupMassThresholdKg;
$('world').value=DEFAULTS.worldSize;
$('rockiness').value=DEFAULTS.rockiness;
$('flatness').value=DEFAULTS.flatness;
$('spd').oninput=()=>$('spv').textContent=(+$('spd').value).toFixed(2)+' years/frame';
$('world').oninput=()=>$('wsv').textContent=$('world').value+'%';
$('rockiness').oninput=()=>$('rockinessValue').textContent=$('rockiness').value+'%';
$('flatness').oninput=()=>$('flatnessValue').textContent=$('flatness').value+'%';
$('groupMass').oninput=()=>{
  const value=+$('groupMass').value;
  if($('groupMass').value===''||!Number.isFinite(value)||value<0){$('groupMass').setCustomValidity('Enter a non-negative mass threshold.');return}
  $('groupMass').setCustomValidity('');
  groupMassThresholdKg=value;
  $('groupMassValue').textContent=formatCompactNumber(value,2)+' kg';
};
$('spd').oninput();$('world').oninput();$('rockiness').oninput();$('flatness').oninput();
$('groupMass').oninput();
$('historyHorizon').onchange=stats;
document.querySelectorAll('input[name="historyMetric"]').forEach(input=>{
  input.id=`historyMetric-${input.value}`;
  input.onchange=stats;
});
const gamePanelTitles={statistics:'Statistics',species:'Species',history:'History',settings:'Settings'};
const gamePanelIds={statistics:'statisticsPanel',species:'speciesPanel',history:'historyPanel',settings:'settingsPanel'};
let activeGamePanel=null;
function setGamePanel(name){
  activeGamePanel=name===activeGamePanel?null:name;
  $('game-panel').hidden=!activeGamePanel;
  $('game-panel-title').textContent=activeGamePanel?gamePanelTitles[activeGamePanel]:'';
  document.querySelectorAll('#game-nav [data-panel]').forEach(button=>{
    button.setAttribute('aria-expanded',String(button.dataset.panel===activeGamePanel));
  });
  Object.entries(gamePanelIds).forEach(([key,id])=>{$(id).hidden=key!==activeGamePanel});
}
document.querySelectorAll('#game-nav [data-panel]').forEach(button=>{
  button.onclick=()=>setGamePanel(button.dataset.panel);
});
$('close-game-panel').onclick=()=>setGamePanel(null);
$('pause').onclick=e=>{paused=!paused;e.target.textContent=paused?'Resume':'Pause'};
$('reset').onclick=reset;
const fullscreenButton=$('fullscreen');
const updateFullscreenButton=()=>{
  const fullscreen=document.fullscreenElement===wrap;
  fullscreenButton.textContent=fullscreen?'Exit fullscreen':'Fullscreen';
  fullscreenButton.setAttribute('aria-label',fullscreen?'Exit fullscreen mode':'Enter fullscreen mode');
  fullscreenButton.setAttribute('aria-pressed',String(fullscreen));
};
fullscreenButton.onclick=async()=>{
  try{
    if(document.fullscreenElement===wrap)await document.exitFullscreen();
    else await wrap.requestFullscreen();
  }catch(error){
    $('msg').textContent=`Fullscreen unavailable: ${error.message}`;
  }
};
document.addEventListener('fullscreenchange',()=>{updateFullscreenButton();resize()});
updateFullscreenButton();
reset();render();
