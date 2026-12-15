// Rendering loop, controls, and startup
//
// This file connects the simulation clock to browser animation. It has no
// Three.js mesh construction, and it delegates simulation updates to step().
// Keeping controls here makes keyboard and UI behavior easy to find.
// ---------- render loop ----------
const dummy=new THREE.Object3D(),dummy2=new THREE.Object3D();
let renderedSimulationVisualRevision=-1;
const visibilityFrustum=new THREE.Frustum(),visibilityMatrix=new THREE.Matrix4(),previousVisibilityMatrix=new THREE.Matrix4(),visibilitySphere=new THREE.Sphere();
let visibilityInitialized=false,plantInstanceSlots=[];
function updateVisibilityFrustum(){
  camera.updateMatrixWorld();
  visibilityMatrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  const changed=!visibilityInitialized||!previousVisibilityMatrix.equals(visibilityMatrix);
  if(changed){visibilityFrustum.setFromProjectionMatrix(visibilityMatrix);previousVisibilityMatrix.copy(visibilityMatrix);visibilityInitialized=true}
  return changed;
}
function visibleSphere(x,y,z,radius){
  visibilitySphere.center.set(x,y,z);visibilitySphere.radius=radius;
  return visibilityFrustum.intersectsSphere(visibilitySphere);
}
function renderPlants(){
  if(plants.length>plantCap){
    scene.remove(plantMesh);plantMesh.dispose();
    plantCap=Math.max(plantCap*2,plants.length);
    plantMesh=new THREE.InstancedMesh(plantGeo,plantMat,plantCap);plantMesh.frustumCulled=false;scene.add(plantMesh);
    plantInstanceSlots=[];
  }
  let count=0,dirty=false;
  for(const p of plants){
    const k=1.5*linearSizeFromMass(p.massKg)*p.visualScale,base=p.baseHeight||0,x=p.x-W/2,z=p.y-H/2,rotation=(p.x*7.3+p.y*3.1)%6.28;
    if(!visibleSphere(x,base+3.5*k,z,8*k+1))continue;
    const previous=plantInstanceSlots[count];
    if(!previous||previous.plant!==p||previous.massKg!==p.massKg||previous.x!==x||previous.z!==z||previous.base!==base||previous.rotation!==rotation||previous.visualScale!==p.visualScale){
      dummy.position.set(x,base,z);dummy.rotation.y=rotation;dummy.scale.setScalar(k);dummy.updateMatrix();plantMesh.setMatrixAt(count,dummy.matrix);
      plantInstanceSlots[count]={plant:p,massKg:p.massKg,x,z,base,rotation,visualScale:p.visualScale};
      dirty=true;
    }
    count++;
  }
  plantMesh.count=count;
  plantInstanceSlots.length=count;
  if(dirty)plantMesh.instanceMatrix.needsUpdate=true;
}
function foodTargetMarker(target){
  if(target.id!=null){
    const memberScale=linearSizeFromMass(animalMemberMassKg(target))*target.visualScale,groupSize=animalGroupSize(target);
    const radius=Math.max(memberScale*1.8,groupSize>1?flockSpacingForScale(memberScale)*Math.sqrt(groupSize)*0.65+memberScale*1.8:0);
    return{height:selectionHeight('animal',target),radius};
  }
  if(target.energyInvestedKcal!=null)return{height:selectionHeight('egg',target),radius:Math.max(0.5,eggRadius(target)*1.8)};
  if(target.energyKcal!=null)return{height:selectionHeight('corpse',target),radius:Math.max(0.5,corpseRadius(target)*1.5)};
  if(target.kind==='phyto'||target.kind==='zoo'){
    const fullness=target.massKg/target.maxMassKg;
    return{height:target.height,radius:target.visualScale*(2+4.5*linearSizeFromMass(fullness)*0.65)};
  }
  if(target.kind==='seaweed'){
    const scale=1.5*linearSizeFromMass(target.massKg)*target.visualScale;
    return{height:target.baseHeight+scale*3.5,radius:Math.max(0.5,scale*4.5)};
  }
  return null;
}
function renderPlanktonClouds(mesh,clouds,tt){
  // Each logical cloud becomes five visible spheres. The cloud's fullness
  // determines its spread and scale, while the same cloud keeps a stable seed
  // so its drifting parts do not jump randomly each frame.
  let count=0;
  for(const p of clouds){
    const fullness=p.massKg/p.maxMassKg,scale=linearSizeFromMass(fullness)*p.visualScale,spread=4.5*scale;
    if(!visibleSphere(p.x-W/2,p.height,p.y-H/2,5*scale+0.4))continue;
    for(let k=0;k<PLANKTON_VISUAL_PARTS;k++){
      const a=p.seed+k*2.4+tt*0.08,d=k?spread*(0.45+0.2*Math.sin(tt+p.seed+k)):0;
      dummy2.position.set(p.x-W/2+Math.cos(a)*d,p.height+Math.sin(tt*0.7+p.seed+k)*0.35,p.y-H/2+Math.sin(a)*d);
      dummy2.scale.setScalar(2*scale*(k?0.75:1));dummy2.updateMatrix();mesh.setMatrixAt(count++,dummy2.matrix);
    }
  }
  mesh.count=count;
  if(count)mesh.instanceMatrix.needsUpdate=true;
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
    if(i<islandEnd){rx=(55+Math.random()*45)*worldScale;rz=(55+Math.random()*45)*worldScale;h=(105+Math.random()*50)/ROCK_HEIGHT_REDUCTION}
    else if(i<seamountEnd){rx=(28+Math.random()*42)*worldScale;rz=(28+Math.random()*42)*worldScale;h=(25+Math.random()*70)/ROCK_HEIGHT_REDUCTION}
    else if(i<boulderEnd){rx=(12+Math.random()*28)*worldScale;rz=(12+Math.random()*28)*worldScale;h=(8+Math.random()*24)/ROCK_HEIGHT_REDUCTION}
    else{rx=(4+Math.random()*16)*worldScale;rz=(4+Math.random()*16)*worldScale;h=(2+Math.random()*6)/ROCK_HEIGHT_REDUCTION}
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
let frame=0,lastT=performance.now(),lastFishVisualAt=lastT/1000,performanceMode=false,lastPerformanceUiAt=0;
const PERFORMANCE_MODE_FRAME_BUDGET_MS=40;
const statusNumberFormat=new Intl.NumberFormat(undefined,{maximumSignificantDigits:3});
let statusSampleAt=performance.now(),statusSampleYears=simulationYears,statusSpeed=null;
function resetSimulationStatus(now=performance.now()){
  statusSampleAt=now;statusSampleYears=simulationYears;statusSpeed=paused?0:null;
  updateSimulationStatus(now);
}
function updateSimulationStatus(now){
  if(simulationYears<statusSampleYears){statusSampleAt=now;statusSampleYears=simulationYears;statusSpeed=paused?0:null}
  if(paused){statusSampleAt=now;statusSampleYears=simulationYears;statusSpeed=0}
  else if(now-statusSampleAt>=1000){
    statusSpeed=(simulationYears-statusSampleYears)*1000/(now-statusSampleAt);
    statusSampleAt=now;statusSampleYears=simulationYears;
  }
  const year=Math.floor(simulationYears).toLocaleString(),speed=statusSpeed===null?'Measuring...':`${statusNumberFormat.format(statusSpeed)} years/sec`;
  if($('current-year').textContent!==year)$('current-year').textContent=year;
  if($('actual-speed').textContent!==speed)$('actual-speed').textContent=speed;
}
const keys={};
addEventListener('keydown',e=>{keys[e.key.toLowerCase()]=true});
addEventListener('keyup',e=>{keys[e.key.toLowerCase()]=false});
addEventListener('blur',()=>{for(const k in keys)keys[k]=false});
function idleTrickAnimation(c,g){
  const state=g.userData.idleTrick||(g.userData.idleTrick={wasIdle:false,type:null});
  if(isCrawling(c)||!c.idle||c.fleeing>0){state.wasIdle=false;state.type=null;return null}
  if(!state.wasIdle){state.wasIdle=true;state.nextAt=simulationYears+240+Math.random()*480}
  if(!state.type&&simulationYears>=state.nextAt){
    state.type=Math.random()<0.5?'loop':'roll';
    const saver=0.1+0.9*(1-hungerFraction(c));
    const swimSpeed=Math.max(0.01,c.swimmingSpeed*0.25*saver);
    state.radius=Math.max(state.type==='loop'?0.9:0.25,linearSizeFromMass(animalMemberMassKg(c))*c.visualScale*(state.type==='loop'?1.5:0.45));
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
  const frameStartedAt=simulationPerformanceProfile?performance.now():0;
  // Each browser frame may process zero or several years of simulation. Integer
  // multipliers handle normal speeds; the fractional remainder provides smooth
  // control for speeds below or between whole-year values.
  const sp=+$('spd').value,tt=performance.now()/1000,visualDelta=clamp(tt-lastFishVisualAt,0,0.05);lastFishVisualAt=tt;timeU.value=tt;
  for(const t of caus){t.offset.x=tt*t.sx;t.offset.y=tt*t.sy}
  if(performanceMode){
    // With rendering off, spend a fixed time budget on whole simulation years instead of the speed slider.
    if(!paused){
      const budgetEnd=performance.now()+PERFORMANCE_MODE_FRAME_BUDGET_MS;
      do step(1);while(performance.now()<budgetEnd);
    }
    const now=performance.now();
    updateSimulationStatus(now);
    if(now-lastPerformanceUiAt>=250){
      lastPerformanceUiAt=now;
      if(sel)showInfo();
      stats();
    }
    requestAnimationFrame(render);
    return;
  }
  if(!paused){
    let n=Math.floor(sp),rem=sp-n;
    while(n-->0)step(1);
    if(rem>0)step(rem);
  }
  updateSimulationStatus(performance.now());
  if(sel&&!sel.dead&&followSelected){
    const height=selectionHeight(selType,sel);
    cam.target.lerp(v3.set(sel.x-W/2,height,sel.y-H/2),0.08);
  }
  const now=performance.now(),dtc=Math.min((now-lastT)/1000,0.05);lastT=now;
  const mx=(keys.d?1:0)-(keys.a?1:0),mz=(keys.w?1:0)-(keys.s?1:0);
  if(mx||mz){
    followSelected=false;
    const mv=cam.r*0.9*dtc,sn=Math.sin(cam.theta),cn=Math.cos(cam.theta);
    cam.target.x=clamp(cam.target.x+(mx*cn-mz*sn)*mv,-W/2-100,W/2+100);
    cam.target.z=clamp(cam.target.z+(-mx*sn-mz*cn)*mv,-H/2-100,H/2+100);
  }
  cam.theta+=((keys.q?1:0)-(keys.e?1:0))*1.5*dtc;
  placeCam();
  const viewChanged=updateVisibilityFrustum();
  const refreshSimulationInstances=renderedSimulationVisualRevision!==simulationVisualRevision;
  // sync meshes
  // The live simulation objects are authoritative. These loops create, remove,
  // and transform Three.js meshes to mirror that state, but do not change the
  // simulation's stored positions or energy.
  if(refreshSimulationInstances)for(const [c,visual] of meshes)if(c.dead){disposeFishVisual(visual);meshes.delete(c)}
  for(const c of cs){
    const visual=meshes.get(c);
    const bodyPartsChanged=visual&&visual.bodyParts!==c.bodyParts&&bodyPartKey(visual.bodyParts)!==bodyPartKey(c.bodyParts);
    if(!visual||visual.memberCount!==animalGroupSize(c)||bodyPartsChanged){
      if(visual&&!bodyPartsChanged&&visual.isFlockVisual&&animalGroupSize(c)>1)resizeFlockVisual(c,visual,animalGroupSize(c));
      else{
        if(visual)disposeFishVisual(visual);
        addMesh(c);
      }
    }
    if(visual&&!bodyPartsChanged)visual.bodyParts=c.bodyParts;
  }
  beginSingletonFishFrame();
  for(const c of cs){
    const visual=meshes.get(c);
    const trick=visual.isFlockVisual?null:idleTrickAnimation(c,visual);
    const memberScale=linearSizeFromMass(animalMemberMassKg(c))*c.visualScale;
    const groupRadius=animalGroupSize(c)>1?Math.max(flockSpacingForScale(memberScale)*0.9,flockSpacingForScale(memberScale)*Math.sqrt(animalGroupSize(c))*0.65)*1.6:0;
    const fishVisible=visibleSphere(c.x-W/2,fishY(c)+c.h,c.y-H/2,groupRadius+memberScale*8+3);
    if(visual.isFlockVisual){
      visual.bodyMesh.visible=fishVisible;visual.tailMesh.visible=fishVisible;
      if(!fishVisible){visual.renderedOnce=false;continue}
    }else{
      visual.visible=fishVisible;
      if(!fishVisible)continue;
    }
    if(visual.isFlockVisual){updateGroupFishVisual(c,visual,tt,visualDelta);continue}
    const g=visual;
    const rr=linearSizeFromMass(animalMemberMassKg(c))*c.visualScale,sw=Math.sin(tt*(3+c.swimmingSpeed*5)+c.id);
    let visualX=c.x,visualY=fishY(c)+c.h+(isCrawling(c)?0:Math.sin(tt*1.3+c.id)*0.8),visualZ=c.y,pitch=isCrawling(c)?seabedPitch(c.x,c.y,c.a):c.pitch,roll=0;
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
    const stretch=inchwormStretch(c,simulationYears,c.id),thickness=1/Math.sqrt(stretch);
    g.scale.set(rr*stretch,rr*thickness,rr*thickness);
    g.userData.tail.rotation.y=sw*(c.idle?0.15:0.55);
    if(visualY-seabedHeight(visualX,visualZ)<rr*5+1){
      g.updateMatrixWorld(true);
      const lift=fishVisualClearance(g.userData.geos,g.children[0].matrixWorld,g.userData.tail.children[0].matrixWorld);
      if(lift)g.position.y+=lift;
    }
    appendSingletonFish(g);
  }
  endSingletonFishFrame();
  for(let i=0;i<plankN;i++){const j=i*3;plankPos[j+1]+=0.04;plankPos[j]+=Math.sin(tt*0.5+i)*0.03;if(plankPos[j+1]>OCEAN_SURFACE_METERS-6)plankPos[j+1]=4}
  plankGeo.attributes.position.needsUpdate=true;
  if(refreshSimulationInstances||viewChanged)renderPlants();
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
  if(refreshSimulationInstances||viewChanged){
  let eggIndex=0,embryoIndex=0;
  for(const g of eggs){
    const r=eggRadius(g),prog=g.ageYears/hatchDuration(g.birthMassFraction);
    if(!visibleSphere(g.x-W/2,g.height+r*0.95,g.y-H/2,3*r))continue;
    for(let k=0;k<EC;k++){
      const an=g.u*7+k*1.256+Math.sin(g.u*3+k)*0.4,dist=k?r*(1.15+0.5*((Math.sin(g.u*13+k*5)+1)/2)):0;
      const ex=g.x-W/2+Math.cos(an)*dist,ez=g.y-H/2+Math.sin(an)*dist;
      dummy2.position.set(ex,g.height+r*0.95,ez);dummy2.scale.setScalar(r);dummy2.updateMatrix();eggMesh.setMatrixAt(eggIndex++,dummy2.matrix);
    }
    const embryos=eggHatchlingCount(g);
    for(let k=0;k<embryos;k++){
      const an=g.u*7+k*6.283/Math.max(1,embryos),dist=embryos>1?r*0.45:0;
      dummy2.position.set(g.x-W/2+Math.cos(an)*dist,g.height+r*0.96,g.y-H/2+Math.sin(an)*dist);
      dummy2.scale.setScalar(r*(0.18+0.42*prog));dummy2.updateMatrix();eggDots.setMatrixAt(embryoIndex++,dummy2.matrix);
    }
  }
  eggMesh.count=eggIndex;eggDots.count=embryoIndex;
  eggMesh.instanceMatrix.needsUpdate=true;eggDots.instanceMatrix.needsUpdate=true;
  const activeCorpses=new Set(corpses);
  for(const [corpse,visual] of corpseVisuals)if(!activeCorpses.has(corpse)){disposeCorpseVisual(visual);corpseVisuals.delete(corpse)}
  for(const corpse of corpses){
    let visual=corpseVisuals.get(corpse);
    if(!visual){visual=createCorpseVisual(corpse);corpseVisuals.set(corpse,visual)}
    const visible=visibleSphere(corpse.x-W/2,corpseCenterHeight(corpse),corpse.y-H/2,visual.boundingRadius);
    visual.bodyMesh.visible=visible;visual.tailMesh.visible=visible;
    if(visible)updateCorpseVisual(corpse,visual);
  }
  let bloodCount=0;
  for(const p of bloodParticles){
    const fade=1-p.ageYears/p.lifespanYears;
    if(!visibleSphere(p.x,p.y,p.z,p.visualRadius*fade))continue;
    dummy3.rotation.set(0,0,0);dummy3.position.set(p.x,p.y,p.z);dummy3.scale.setScalar(p.visualRadius*fade);dummy3.updateMatrix();bloodMesh.setMatrixAt(bloodCount,dummy3.matrix);bloodMesh.setColorAt(bloodCount++,p.scavenging?scavengingBloodColor:predationBloodColor);
  }
  bloodMesh.count=bloodCount;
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
    const j=alertCount++*3;alertPositions[j]=c.x-W/2;alertPositions[j+1]=fishY(c)+c.h+linearSizeFromMass(animalMemberMassKg(c))*0.8+3;alertPositions[j+2]=c.y-H/2;
  }
  alertGeometry.attributes.position.needsUpdate=true;alertGeometry.setDrawRange(0,alertCount);
  let sprintTrailCount=0;
  for(const c of cs){
    if(c.dead||!(c.sprintingThisStep||c.sprintYearsRemaining>0))continue;
    if(sprintTrailCount+SPRINT_STREAKS>sprintTrailCapacity){
      sprintTrailCapacity*=2;
      sprintTrailPositions=new Float32Array(sprintTrailCapacity*6);
      sprintTrailGeometry.setAttribute('position',new THREE.BufferAttribute(sprintTrailPositions,3));
    }
    const bodyScale=linearSizeFromMass(animalMemberMassKg(c))*c.visualScale,trailLength=Math.max(1,bodyScale*2),sideSpacing=Math.max(0.25,bodyScale*0.55),fx=Math.cos(c.a),fz=Math.sin(c.a),x=c.x-W/2,z=c.y-H/2,y=fishY(c)+c.h;
    for(let i=0;i<SPRINT_STREAKS;i++){
      const offset=(i-1)*sideSpacing,start=bodyScale*1.8,end=start+trailLength,j=sprintTrailCount++*6;
      sprintTrailPositions[j]=x-fx*start-fz*offset;sprintTrailPositions[j+1]=y+(i-1)*bodyScale*0.12;sprintTrailPositions[j+2]=z-fz*start+fx*offset;
      sprintTrailPositions[j+3]=x-fx*end-fz*offset;sprintTrailPositions[j+4]=y+(i-1)*bodyScale*0.12;sprintTrailPositions[j+5]=z-fz*end+fx*offset;
    }
  }
  sprintTrailGeometry.attributes.position.needsUpdate=true;sprintTrailGeometry.setDrawRange(0,sprintTrailCount*2);
  const foodTarget=sel&&!sel.dead&&selType==='animal'&&!sel.fleeing?sel.target:null;
  const targetMarker=foodTarget&&!foodTarget.dead?foodTargetMarker(foodTarget):null;
  targetRing.visible=!!targetMarker;
  if(targetMarker){
    targetRing.position.set(foodTarget.x-W/2,targetMarker.height,foodTarget.y-H/2);
    targetRing.scale.setScalar(targetMarker.radius);
  }
  if(sel&&!sel.dead){
    const height=selectionHeight(selType,sel);
    ring.visible=true;ring.position.set(sel.x-W/2,height,sel.y-H/2);ring.scale.setScalar(selectionMarkerScale(selType,sel));
    if(selType==='animal'){
      visionGroup.visible=true;setVisionConeAngle(sel.visionHalfAngle);visionGroup.position.set(sel.x-W/2,height,sel.y-H/2);visionGroup.rotation.y=-sel.a;visionGroup.scale.setScalar(sel.vision);
    }else visionGroup.visible=false;
    if(frame%4===0)showInfo();
  }else if(sel)showInfo();
  renderer.render(scene,camera);
  if(frame++%6===0)stats();
  if(simulationPerformanceProfile)recordSimulationPerformance('renderFrame',performance.now()-frameStartedAt);
  requestAnimationFrame(render);
}
const historyMetrics=[
  {key:'animalEnergyKcal',color:'#d16bb4',energy:true},
  {key:'plantEnergyKcal',color:'#79aa42',energy:true},
  {key:'otherEnergyKcal',color:'#d28a45',energy:true},
  {key:'swimmingSpeed',color:'#3b82c4',normalize:v=>(v-R.swimmingSpeed[0])/(R.swimmingSpeed[1]-R.swimmingSpeed[0])},
  {key:'groundSpeed',color:'#9b7745',normalize:v=>v/0.125},
  {key:'maxMassKg',color:'#b98a2e',normalize:v=>(v-R.massKg[0])/(R.massKg[1]-R.massKg[0])},
  {key:'diet',color:'#d0453a',normalize:v=>v},
  {key:'vision',color:'#8a55aa',normalize:v=>(v-R.vision[0])/(R.vision[1]-R.vision[0])},
  {key:'agility',color:'#408b58',normalize:v=>(v-R.agility[0])/(R.agility[1]-R.agility[0])},
  {key:'damage',color:'#c75b48',normalize:v=>(v-R.damage[0])/(R.damage[1]-R.damage[0])},
  {key:'aggressiveness',color:'#a76a38',normalize:v=>(v-R.aggressiveness[0])/(R.aggressiveness[1]-R.aggressiveness[0])},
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
  $('sP').textContent=formatCompactNumber(a.n);$('sS').textContent=a.swimmingSpeed.toFixed(2);$('sGround').textContent=a.groundSpeed.toFixed(3);$('sZ').textContent=a.maxMassKg.toFixed(1);
  $('sD').textContent=a.diet.toFixed(2);$('sV').textContent=a.vision.toFixed(0);$('sG').textContent=formatCompactNumber(a.generation);$('sE').textContent=formatCompactNumber(eggs.length);$('sPl').textContent=formatCompactNumber(plants.length+phytoplankton.length+zooplankton.length);
  const chartSize=resizeHistoryCanvas();
  $('sAg').textContent=a.agility.toFixed(2);$('sEggs').textContent=a.averageEggs.toFixed(2);$('sGestation').textContent=a.gestationYears.toFixed(0);
  $('sB').textContent=(a.birthMassFraction*100).toFixed(0)+'%';updateSpeciesTable();
  if(activeGamePanel==='cladogram')updateCladogram();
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
const designTraitInputs=[...document.querySelectorAll('[data-design-trait]')],designBodyPartInputs=[...document.querySelectorAll('[data-design-body-part]')];
const designSpecimenCount=$('design-specimen-count'),designIntroduceButton=$('design-introduce');
function readDesignedSpeciesProfile(){
  const profile={bodyParts:{}};
  for(const input of designTraitInputs){
    const trait=input.dataset.designTrait,value=input.valueAsNumber;
    if(!input.checkValidity()||!Number.isFinite(value))return null;
    profile[trait]=value;
  }
  for(const input of designBodyPartInputs){
    const value=input.valueAsNumber,id=input.dataset.designBodyPart;
    const [from,to]=BODY_PART_SLOTS[id].edges[Number($(`design-${id}-edge`).value)];
    if(!input.checkValidity()||!Number.isFinite(value))return null;
    profile.bodyParts[id]=makeBodyPartGene(BODY_PART_SLOTS[id],from,to,value/100);
  }
  return Object.assign(profile,bodyPartDerivedStats(profile.bodyParts));
}
function updateDesignIntroductionButton(profile=readDesignedSpeciesProfile()){
  const count=designSpecimenCount.valueAsNumber;
  const validCount=Number.isSafeInteger(count)&&count>0&&count<=MAX_INTRODUCED_SPECIMENS;
  designSpecimenCount.setCustomValidity(validCount?'':`Enter a whole number between 1 and ${MAX_INTRODUCED_SPECIMENS}.`);
  designIntroduceButton.disabled=!profile||!validCount;
}
function refreshDesignedSpeciesPreview(){
  const profile=readDesignedSpeciesProfile();
  updateDesignIntroductionButton(profile);
  $('design-locomotion-summary').textContent=profile?`Swimming speed: ${formatCompactNumber(profile.swimmingSpeed,2)} m/year · Ground speed: ${formatCompactNumber(profile.groundSpeed,3)} m/year · Agility: ${formatCompactNumber(profile.agility,2)}`:'';
  if(profile)renderDesignedSpeciesModel(profile);
}
for(const input of designTraitInputs){
  const trait=input.dataset.designTrait,range=trait==='diet'?[0,1]:R[trait];
  if(!range||DEFAULTS[trait]===undefined)throw new Error(`Missing design settings for genetic trait: ${trait}`);
  input.min=String(range[0]);input.max=String(range[1]);input.step='any';input.value=String(DEFAULTS[trait]);
  input.addEventListener('input',()=>{$('design-status').textContent='';refreshDesignedSpeciesPreview()});
}
for(const input of designBodyPartInputs){
  const id=input.dataset.designBodyPart,slot=BODY_PART_SLOTS[id],defaultGene=DEFAULTS.bodyParts[id],select=$(`design-${id}-edge`);
  if(!slot||!defaultGene||!select)throw new Error(`Missing design settings for body part: ${id}`);
  slot.edges.forEach(([from,to],index)=>{
    const option=document.createElement('option');
    option.value=String(index);option.textContent=`${slot.nodes[from].label} → ${slot.nodes[to].label}`;
    select.appendChild(option);
  });
  select.value=String(bodyPartEdgeIndex(slot,defaultGene.from,defaultGene.to));
  input.min='0';input.max='100';input.step='any';input.value=String(defaultGene.t*100);
  input.addEventListener('input',()=>{$('design-status').textContent='';refreshDesignedSpeciesPreview()});
  select.addEventListener('change',()=>{
    const [from,to]=slot.edges[Number(select.value)];
    input.value=String(from===slot.defaultNode?0:to===slot.defaultNode?100:0);
    $('design-status').textContent='';refreshDesignedSpeciesPreview();
  });
}
designSpecimenCount.addEventListener('input',()=>{$('design-status').textContent='';updateDesignIntroductionButton()});
designIntroduceButton.addEventListener('click',()=>{
  const profile=readDesignedSpeciesProfile();
  if(!profile){
    const invalidInput=[...designTraitInputs,...designBodyPartInputs].find(input=>!input.checkValidity());
    if(invalidInput)invalidInput.reportValidity();
    return;
  }
  const count=designSpecimenCount.valueAsNumber;
  if(!Number.isSafeInteger(count)||count<1||count>MAX_INTRODUCED_SPECIMENS){designSpecimenCount.reportValidity();return}
  const createdSpecies=introduceDesignedSpecies(profile,count);
  $('design-status').textContent=`Introduced ${formatCompactNumber(count)} specimens of ${createdSpecies.name}.`;
});
const gamePanelTitles={statistics:'Statistics',species:'Species',cladogram:'Cladogram',design:'Design',history:'History',settings:'Settings'};
const gamePanelIds={statistics:'statisticsPanel',species:'speciesPanel',cladogram:'cladogramPanel',design:'designPanel',history:'historyPanel',settings:'settingsPanel'};
let activeGamePanel=null;
function setGamePanel(name){
  activeGamePanel=name===activeGamePanel?null:name;
  $('game-panel').hidden=!activeGamePanel;
  $('game-panel').classList.toggle('cladogram-open',activeGamePanel==='cladogram');
  $('game-panel-title').textContent=activeGamePanel?gamePanelTitles[activeGamePanel]:'';
  document.querySelectorAll('#game-nav [data-panel]').forEach(button=>{
    button.setAttribute('aria-expanded',String(button.dataset.panel===activeGamePanel));
  });
  Object.entries(gamePanelIds).forEach(([key,id])=>{$(id).hidden=key!==activeGamePanel});
  if(activeGamePanel==='design')refreshDesignedSpeciesPreview();
  if(activeGamePanel==='cladogram')updateCladogram();
}
document.querySelectorAll('#game-nav [data-panel]').forEach(button=>{
  button.onclick=()=>setGamePanel(button.dataset.panel);
});
$('close-game-panel').onclick=()=>setGamePanel(null);
$('pause').onclick=e=>{paused=!paused;e.target.textContent=paused?'Resume':'Pause';resetSimulationStatus()};
$('reset').onclick=()=>{reset();resetSimulationStatus()};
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
const performanceButton=$('performanceMode');
performanceButton.onclick=()=>{
  performanceMode=!performanceMode;
  performanceButton.setAttribute('aria-pressed',String(performanceMode));
  performanceButton.textContent=performanceMode?'Performance mode: on':'Performance mode: off';
  $('wrap').classList.toggle('performance-mode',performanceMode);
  $('performanceNotice').hidden=!performanceMode;
  resetSimulationStatus();
};
updateFullscreenButton();
reset();resetSimulationStatus();render();
