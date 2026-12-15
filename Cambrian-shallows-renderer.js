// Three.js scene, meshes, and camera
//
// This file is responsible for looking, not deciding. The simulation module
// owns positions and state; this file converts those values into geometry,
// colors, instance transforms, and camera position every frame.
//
// InstancedMesh is used for many small objects because it sends one draw call
// for many copies. `dummy` and `dummy2` hold temporary transforms; they must
// never be confused with simulation objects.
// ---------- three.js setup ----------
// THREE.Scene contains everything that can be rendered. Camera and renderer
// are the view and output devices, while lights make Lambert/Phong surfaces visible.
const wrap=$('wrap'),scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(45,1.6,1,5000);
const renderer=new THREE.WebGLRenderer({antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
wrap.appendChild(renderer.domElement);
scene.add(new THREE.HemisphereLight(0xdff9ff,0x8a7a50,0.9));
const sun=new THREE.DirectionalLight(0xffffff,0.7);sun.position.set(-300,500,200);scene.add(sun);
// ---------- ocean helpers: fish, seaweed, seabed, caustics ----------
// Reusable geometries and materials are created once. This avoids rebuilding
// the same sphere, cone, and fish fins for every animal and improves speed.
const timeU={value:0},EC=5;
const sphereG=new THREE.SphereGeometry(1,16,12),mouthG=new THREE.SphereGeometry(1,8,6);
const tailG=new THREE.ConeGeometry(0.55,0.9,4);tailG.rotateZ(-Math.PI/2);tailG.translate(-0.45,0,0);tailG.scale(1,1.15,0.18);
const finG=new THREE.ConeGeometry(0.28,0.55,3);finG.translate(0,0.275,0);finG.scale(1,1,0.2);
const toothG=new THREE.ConeGeometry(1,1,5);
const MOUTH=new THREE.Color(0x3a0d12),TOOTH=new THREE.Color(0xf6f1e4);
const fishMat=new THREE.MeshLambertMaterial({vertexColors:true,transparent:true,side:THREE.DoubleSide});
const fishY=c=>2.5+animalLinearSize(c)*0.7;
const M4=(x,y,z,sx,sy,sz,rx=0,ry=0,rz=0)=>new THREE.Matrix4().compose(new THREE.Vector3(x,y,z),new THREE.Quaternion().setFromEuler(new THREE.Euler(rx,ry,rz)),new THREE.Vector3(sx,sy,sz));
const FLOCK_SPACING_SCALE=4,FLOCK_SPEED_SCALE=2.5,FLOCK_UPDATE_INTERVAL_SECONDS=1/30;
const flockSpacingForScale=memberScale=>Math.max(0.2,memberScale*FLOCK_SPACING_SCALE*Math.min(1.5,Math.sqrt(Math.max(1,memberScale/0.8))));
// merge coloured parts into one geometry so each fish costs only two draw calls
function mergeGeos(parts){
  const pos=[],nor=[],col=[];
  for(const [g0,m,c,opacity=1] of parts){
    const g=g0.index?g0.toNonIndexed():g0.clone();g.applyMatrix4(m);
    const p=g.attributes.position.array,nn=g.attributes.normal.array;
    for(let i=0;i<p.length;i++){pos.push(p[i]);nor.push(nn[i])}
    for(let i=0;i<p.length/3;i++)col.push(c.r,c.g,c.b,opacity);
  }
  const out=new THREE.BufferGeometry();
  out.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  out.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
  out.setAttribute('color',new THREE.Float32BufferAttribute(col,4));
  return out;
}
const corpseVisuals=new Map();
// Weighted inverse scaling cancels each trait's axis change, so adjustments compose without changing body volume.
function composeVolumePreservingShapeAdjustments(adjustments){
  const scale={length:1,height:1,width:1};
  for(const {axis,factor,compensationWeights} of adjustments){
    const totalWeight=Object.values(compensationWeights).reduce((sum,weight)=>sum+weight,0);
    scale[axis]*=factor;
    for(const [compensatedAxis,weight] of Object.entries(compensationWeights)){
      scale[compensatedAxis]*=Math.pow(factor,-weight/totalWeight);
    }
  }
  return scale;
}
function animalBodyGeometry(c){
  const geometry=sphereG.clone(),positions=geometry.getAttribute('position');
  const flatten=c.groundSpeed>0?1-clamp(c.swimmingSpeed/c.groundSpeed,0,1):0;
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i),fullness=1+0.16*x;
    let y=positions.getY(i)*fullness;
    if(y<0){
      const depth=Math.min(1,-y/1.02),rounded=1-Math.pow(1-depth,1)*(1+1*depth);
      y-=flatten*1.2*(1-depth)*rounded;
    }
    positions.setXYZ(i,x,y,positions.getZ(i)*fullness);
  }
  positions.needsUpdate=true;geometry.computeVertexNormals();
  return geometry;
}
function buildFish(c){
  // Diet controls body color and mouth size; other traits shape the body and fins.
  const d=c.diet,hue=150-d*145;
  const bc=new THREE.Color(`hsl(${Math.round(hue)},48%,${Math.round(52-d*8)}%)`),fc=new THREE.Color(`hsl(${Math.round((hue+25)%360)},62%,40%)`);
  const damageNorm=clamp((c.damage-R.damage[0])/(R.damage[1]-R.damage[0]),0,1);
  const speedNorm=clamp((c.swimmingSpeed-R.swimmingSpeed[0])/(R.swimmingSpeed[1]-R.swimmingSpeed[0]),0,1),tailScale=1;
  const agilityNorm=clamp((c.agility-R.agility[0])/(R.agility[1]-R.agility[0]),0,1),dorsalScale=0.55+1.15*speedNorm;
  const bodyShape=composeVolumePreservingShapeAdjustments([
    {axis:'length',factor:1.2,compensationWeights:{height:1,width:1}},
    {axis:'length',factor:0.8+0.4*speedNorm,compensationWeights:{height:1,width:1}},
    {axis:'height',factor:0.8+0.4*agilityNorm,compensationWeights:{length:1,width:2}}
  ]);
  bodyShape.dorsalScale=dorsalScale;
  const bodyGeometry=animalBodyGeometry(c);
  const parts=[[bodyGeometry,M4(0,0,0,bodyShape.length,0.55*bodyShape.height,0.45*bodyShape.width),bc],
    [mouthG,M4(0.93*bodyShape.length,0,0,0.1,0.05+0.08*d,0.16+0.12*d),MOUTH]];
  const n=Math.round(2+damageNorm*5),len=0.12+0.42*damageNorm,rad=0.02+0.04*damageNorm;
  for(let row=0;row<2;row++)for(let i=0;i<n;i++){
    const z=n>1?(i/(n-1)-0.5)*0.5:0;
    const toothY=(row?0.08:-0.08)+(row?-1:1)*len*0.5;
    parts.push([toothG,M4((0.9-Math.abs(z)*0.3)*bodyShape.length,toothY,z*bodyShape.width,rad,len,rad,row?Math.PI:0),TOOTH]);
  }
  const tailParts=[];
  for(const [id,slot] of Object.entries(BODY_PART_SLOTS))(slot.animated?tailParts:parts).push(...slot.render(c.bodyParts[id],bodyShape,M4,bc,fc));
  const geo=mergeGeos(parts),tg=mergeGeos(tailParts);bodyGeometry.dispose();
  const fg=new THREE.Group(),tail=new THREE.Group();
  tail.position.x=-0.95*bodyShape.length;tail.scale.setScalar(tailScale);tail.add(new THREE.Mesh(tg,fishMat));
  fg.add(new THREE.Mesh(geo,fishMat),tail);
  fg.userData={tail,geos:[geo,tg],bodyLength:bodyShape.length,tailScale};
  return fg;
}
function createHolotypePreview(hostId,rulerId,labelId,ariaLabel){
  return{host:$(hostId),ruler:$(rulerId),label:$(labelId),ariaLabel,renderer:null,scene:null,camera:null,fish:null,holotype:null,animationFrame:0,lastFrameAt:0};
}
const speciesHolotypePreview=createHolotypePreview('species-holotype-model','species-scale-ruler','species-scale-label','Slowly rotating 3D model of the taxon holotype');
const cladeHolotypePreview=createHolotypePreview('clade-holotype-model','clade-scale-ruler','clade-scale-label','Slowly rotating 3D model of the clade founding holotype');
const designedSpeciesPreview=createHolotypePreview('design-species-model','design-species-scale-ruler','design-species-scale-label','Live model of the designed species');
function renderSpeciesHolotype(holotype){
  renderHolotypePreview(speciesHolotypePreview,holotype);
}
function renderDesignedSpeciesModel(profile){
  renderHolotypePreview(designedSpeciesPreview,{...profile,maxMassKg:profile.massKg});
}
function renderHolotypePreview(preview,holotype){
  const {host}=preview;
  if(!host)return;
  if(!preview.renderer){
    preview.renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});
    preview.renderer.setClearColor(0x000000,0);
    preview.scene=new THREE.Scene();
    preview.scene.add(new THREE.HemisphereLight(0xdff9ff,0x8a7a50,1));
    const light=new THREE.DirectionalLight(0xffffff,0.8);light.position.set(-3,5,4);preview.scene.add(light);
    preview.camera=new THREE.PerspectiveCamera(50,1,0.1,50);
    preview.camera.position.set(1.82,1.26,3.92);preview.camera.lookAt(0,0,0);
    preview.renderer.domElement.setAttribute('role','img');
    preview.renderer.domElement.setAttribute('aria-label',preview.ariaLabel);
    host.appendChild(preview.renderer.domElement);
  }
  const changed=preview.holotype!==holotype;
  if(changed){
    if(preview.fish){
      preview.scene.remove(preview.fish);
      preview.fish.userData.geos.forEach(geometry=>geometry.dispose());
    }
    preview.fish=buildFish(holotype);
    preview.fish.scale.setScalar(ANIMAL_VISUAL_SCALE);
    preview.fish.rotation.y=-0.12;
    preview.scene.add(preview.fish);
    preview.holotype=holotype;
  }
  resizeHolotypePreview(preview,changed);
  if(host.clientWidth&&host.clientHeight&&!preview.animationFrame){
    preview.animationFrame=requestAnimationFrame(time=>animateHolotypePreview(preview,time));
  }
}
function resizeHolotypePreview(preview,forceRender=false){
  if(!preview.renderer)return;
  const {host}=preview,width=host.clientWidth,height=host.clientHeight;
  if(!width||!height)return;
  const pixelRatio=Math.min(devicePixelRatio||1,2),pixelWidth=Math.round(width*pixelRatio),pixelHeight=Math.round(height*pixelRatio);
  if(!forceRender&&preview.renderer.domElement.width===pixelWidth&&preview.renderer.domElement.height===pixelHeight)return;
  preview.renderer.setPixelRatio(pixelRatio);
  preview.renderer.setSize(width,height,false);
  preview.camera.aspect=width/height;preview.camera.updateProjectionMatrix();
  preview.renderer.render(preview.scene,preview.camera);
  updateHolotypePreviewRuler(preview);
}
function updateHolotypePreviewRuler(preview){
  const {host,ruler,label,holotype}=preview;
  if(!holotype||!host.clientWidth||!host.clientHeight)return;
  const worldUnitsPerPixel=2*Math.tan(preview.camera.fov*Math.PI/360)*preview.camera.position.length()/host.clientHeight;
  const metersPerPixel=worldUnitsPerPixel*linearSizeFromMass(holotype.maxMassKg);
  const targetMeters=host.clientWidth*0.34*metersPerPixel,scaleMeters=niceScaleLength(targetMeters),barWidth=scaleMeters/metersPerPixel;
  const scaleText=scaleMeters<0.01?`${Number((scaleMeters*1000).toPrecision(3))} mm`:scaleMeters<1?`${Number((scaleMeters*100).toPrecision(3))} cm`:scaleMeters>=1000?`${Number((scaleMeters/1000).toPrecision(3))} km`:`${Number(scaleMeters.toPrecision(3))} m`;
  ruler.style.width=`${barWidth}px`;ruler.setAttribute('aria-label',`Scale ruler: ${scaleText}`);label.textContent=scaleText;
}
function animateHolotypePreview(preview,time){
  preview.animationFrame=0;
  const {host}=preview,bounds=host.getBoundingClientRect();
  if(!preview.fish||!bounds.width||!bounds.height||bounds.bottom<=0||bounds.top>=innerHeight||bounds.right<=0||bounds.left>=innerWidth){
    preview.lastFrameAt=0;
    return;
  }
  if(!preview.lastFrameAt)preview.lastFrameAt=time;
  if(time-preview.lastFrameAt>=1000/24){
    const elapsed=Math.min((time-preview.lastFrameAt)/1000,0.1);
    preview.fish.rotation.y+=elapsed*0.12;
    preview.lastFrameAt=time;
    preview.renderer.render(preview.scene,preview.camera);
  }
  preview.animationFrame=requestAnimationFrame(nextTime=>animateHolotypePreview(preview,nextTime));
}
addEventListener('resize',()=>{
  resizeHolotypePreview(speciesHolotypePreview);
  resizeHolotypePreview(cladeHolotypePreview);
  resizeHolotypePreview(designedSpeciesPreview);
});
function createFlockMembers(count,radius,heading,speedLimit){
  const members=[];
  for(let i=0;i<count;i++){
    const vertical=Math.random()*2-1,angle=Math.random()*Math.PI*2,radial=radius*Math.cbrt(Math.random()),horizontal=radial*Math.sqrt(1-vertical*vertical),speed=speedLimit*(0.5+Math.random()*0.25);
    members.push({
      x:horizontal*Math.cos(angle),y:radial*vertical*0.45,z:horizontal*Math.sin(angle),
      vx:Math.cos(heading)*speed+(Math.random()-0.5)*speed,
      vy:(Math.random()-0.5)*speed*0.25,
      vz:Math.sin(heading)*speed+(Math.random()-0.5)*speed
    });
  }
  return members;
}
const singletonFishBatches=new Map();
function makeSingletonFishBatch(c){
  const key=[c.swimmingSpeed,c.groundSpeed,c.diet,bodyPartKey(c.bodyParts),c.agility,c.damage].join('|');
  let batch=singletonFishBatches.get(key);
  if(batch){batch.references++;return batch}
  const template=buildFish(c),geos=template.userData.geos;
  batch={key,geos,bodyLength:template.userData.bodyLength,tailScale:template.userData.tailScale,references:1,visuals:new Set(),capacity:1,visibleCount:0};
  batch.bodyMesh=new THREE.InstancedMesh(geos[0],fishMat,1);
  batch.tailMesh=new THREE.InstancedMesh(geos[1],fishMat,1);
  batch.bodyMesh.frustumCulled=false;batch.tailMesh.frustumCulled=false;
  batch.bodyMesh.count=0;batch.tailMesh.count=0;
  singletonFishBatches.set(key,batch);
  return batch;
}
function beginSingletonFishFrame(){
  for(const batch of singletonFishBatches.values())batch.visibleCount=0;
}
function appendSingletonFish(visual){
  const batch=visual.userData.fishBatch;
  if(batch.references<2)return;
  const index=batch.visibleCount++;
  if(index>=batch.capacity){
    const body=batch.bodyMesh,tail=batch.tailMesh,capacity=batch.capacity*2;
    batch.bodyMesh=new THREE.InstancedMesh(batch.geos[0],fishMat,capacity);
    batch.tailMesh=new THREE.InstancedMesh(batch.geos[1],fishMat,capacity);
    batch.bodyMesh.frustumCulled=false;batch.tailMesh.frustumCulled=false;
    batch.bodyMesh.instanceMatrix.array.set(body.instanceMatrix.array);
    batch.tailMesh.instanceMatrix.array.set(tail.instanceMatrix.array);
    scene.remove(body,tail);body.dispose();tail.dispose();
    scene.add(batch.bodyMesh,batch.tailMesh);batch.capacity=capacity;
  }
  visual.updateMatrixWorld(true);
  batch.bodyMesh.setMatrixAt(index,visual.children[0].matrixWorld);
  batch.tailMesh.setMatrixAt(index,visual.userData.tail.children[0].matrixWorld);
}
function endSingletonFishFrame(){
  for(const batch of singletonFishBatches.values()){
    if(batch.references<2)continue;
    batch.bodyMesh.count=batch.tailMesh.count=batch.visibleCount;
    if(batch.visibleCount){batch.bodyMesh.instanceMatrix.needsUpdate=true;batch.tailMesh.instanceMatrix.needsUpdate=true}
  }
}
function createFishVisual(c){
  const memberCount=Math.max(1,Math.floor(c.groupSize||1));
  if(memberCount===1){
    const batch=makeSingletonFishBatch(c),visual=new THREE.Group(),tail=new THREE.Group();
    tail.position.x=-0.95*batch.bodyLength;tail.scale.setScalar(batch.tailScale);
    tail.add(new THREE.Mesh(batch.geos[1],fishMat));
    visual.add(new THREE.Mesh(batch.geos[0],fishMat),tail);
    visual.userData={tail,geos:batch.geos,fishBatch:batch};visual.memberCount=1;visual.bodyParts=c.bodyParts;
    batch.visuals.add(visual);
    if(batch.references===1)scene.add(visual);
    else if(batch.references===2){
      for(const member of batch.visuals)scene.remove(member);
      scene.add(batch.bodyMesh,batch.tailMesh);
    }
    return visual;
  }
  const template=buildFish(c);
  const memberScale=linearSizeFromMass(animalMemberMassKg(c))*c.visualScale,spacing=flockSpacingForScale(memberScale),radius=Math.max(spacing*0.9,spacing*Math.sqrt(memberCount)*0.65);
  const speedLimit=Math.max(0.2,memberScale*FLOCK_SPEED_SCALE);
  const members=createFlockMembers(memberCount,radius,c.a,speedLimit);
  const capacity=Math.pow(2,Math.ceil(Math.log2(memberCount)));
  const bodyMesh=new THREE.InstancedMesh(template.children[0].geometry,fishMat,capacity);
  const tailMesh=new THREE.InstancedMesh(template.userData.geos[1],fishMat,capacity);
  bodyMesh.count=memberCount;tailMesh.count=memberCount;
  bodyMesh.frustumCulled=false;tailMesh.frustumCulled=false;
  const visual={
    isFlockVisual:true,memberCount,capacity,bodyMesh,tailMesh,geos:template.userData.geos,bodyParts:c.bodyParts,
    bodyLength:template.userData.bodyLength,tailScale:template.userData.tailScale,
    members,memberSpacing:spacing,renderAccumulator:0,renderedOnce:false,
    accelerations:Array.from({length:memberCount},()=>({x:0,y:0,z:0})),flockCells:new Map(),flockAccumulator:0
  };
  scene.add(bodyMesh,tailMesh);
  return visual;
}
function resizeFlockVisual(c,visual,memberCount){
  if(memberCount>visual.capacity){
    const capacity=Math.pow(2,Math.ceil(Math.log2(memberCount)));
    const body=new THREE.InstancedMesh(visual.geos[0],fishMat,capacity),tail=new THREE.InstancedMesh(visual.geos[1],fishMat,capacity);
    body.frustumCulled=false;tail.frustumCulled=false;
    body.instanceMatrix.array.set(visual.bodyMesh.instanceMatrix.array);
    tail.instanceMatrix.array.set(visual.tailMesh.instanceMatrix.array);
    scene.remove(visual.bodyMesh,visual.tailMesh);
    visual.bodyMesh.dispose();visual.tailMesh.dispose();
    visual.bodyMesh=body;visual.tailMesh=tail;visual.capacity=capacity;
    scene.add(body,tail);
  }
  if(memberCount>visual.memberCount){
    const scale=linearSizeFromMass(animalMemberMassKg(c))*c.visualScale,spacing=flockSpacingForScale(scale);
    const radius=Math.max(spacing*0.9,spacing*Math.sqrt(memberCount)*0.65);
    visual.members.push(...createFlockMembers(memberCount-visual.memberCount,radius,c.a,Math.max(0.2,scale*FLOCK_SPEED_SCALE)));
    while(visual.accelerations.length<memberCount)visual.accelerations.push({x:0,y:0,z:0});
  }else{
    visual.members.length=memberCount;visual.accelerations.length=memberCount;
  }
  visual.memberCount=memberCount;visual.bodyMesh.count=memberCount;visual.tailMesh.count=memberCount;
  visual.renderedOnce=false;
}
function disposeFishVisual(visual){
  if(visual.isFlockVisual){
    scene.remove(visual.bodyMesh,visual.tailMesh);
    visual.bodyMesh.dispose();visual.tailMesh.dispose();
    visual.geos.forEach(geometry=>geometry.dispose());
  }else{
    const batch=visual.userData.fishBatch;
    scene.remove(visual);batch.visuals.delete(visual);
    if(--batch.references===0){
      scene.remove(batch.bodyMesh,batch.tailMesh);
      batch.bodyMesh.dispose();batch.tailMesh.dispose();
      batch.geos.forEach(geometry=>geometry.dispose());
      singletonFishBatches.delete(batch.key);
    }else if(batch.references===1){
      scene.remove(batch.bodyMesh,batch.tailMesh);
      scene.add(batch.visuals.values().next().value);
    }
  }
}
const fishBodyDummy=new THREE.Object3D(),fishTailDummy=new THREE.Object3D();
const fishTailOffset=new THREE.Vector3(),fishRootQuaternion=new THREE.Quaternion();
const fishClearanceBox=new THREE.Box3();
function fishVisualClearance(geos,bodyMatrix,tailMatrix){
  let lift=0;
  for(let i=0;i<2;i++){
    const geometry=geos[i];
    if(!geometry.attributes.position.count)continue;
    if(!geometry.boundingBox)geometry.computeBoundingBox();
    fishClearanceBox.copy(geometry.boundingBox).applyMatrix4(i?tailMatrix:bodyMatrix);
    const box=fishClearanceBox;
    for(const x of [box.min.x,(box.min.x+box.max.x)/2,box.max.x])for(const z of [box.min.z,(box.min.z+box.max.z)/2,box.max.z]){
      lift=Math.max(lift,seabedHeight(clamp(x+W/2,0,W),clamp(z+H/2,0,H))-box.min.y);
    }
  }
  return lift;
}
function updateFlockMembers(c,visual,deltaSeconds,spacing,radius,interval){
  visual.flockAccumulator+=deltaSeconds;
  if(visual.flockAccumulator<interval)return;
  const dt=Math.min(visual.flockAccumulator,Math.max(0.05,interval));visual.flockAccumulator-=dt;
  const members=visual.members,count=members.length,interactionRadius=spacing*4.5,interactionRadius2=interactionRadius*interactionRadius,spacing2=spacing*spacing,separationSoftening=spacing2*0.04,cellSize=interactionRadius;
  const cells=visual.flockCells,cellOffset=Math.ceil(radius*1.6/cellSize)+1,cellWidth=cellOffset*2+1,cellPlane=cellWidth*cellWidth;
  for(const cell of cells.values())cell.length=0;
  const cellKey=(x,y,z)=>x+cellOffset+(y+cellOffset)*cellWidth+(z+cellOffset)*cellPlane;
  for(let i=0;i<count;i++){
    const member=members[i],gx=Math.floor(member.x/cellSize),gy=Math.floor(member.y/cellSize),gz=Math.floor(member.z/cellSize),key=cellKey(gx,gy,gz);
    let cell=cells.get(key);
    if(!cell){cell=[];cells.set(key,cell)}
    cell.push(i);
  }
  const speedLimit=Math.max(0.2,linearSizeFromMass(animalMemberMassKg(c))*c.visualScale*FLOCK_SPEED_SCALE),accelerationLimit=speedLimit*4;
  for(let i=0;i<count;i++){
    const member=members[i],gx=Math.floor(member.x/cellSize),gy=Math.floor(member.y/cellSize),gz=Math.floor(member.z/cellSize);
    let neighbors=0,avgX=0,avgY=0,avgZ=0,avgVx=0,avgVy=0,avgVz=0,separateX=0,separateY=0,separateZ=0;
    for(let x=gx-1;x<=gx+1;x++)for(let y=gy-1;y<=gy+1;y++)for(let z=gz-1;z<=gz+1;z++){
      const cell=cells.get(cellKey(x,y,z));
      if(!cell||!cell.length)continue;
      for(const j of cell){
        if(j===i)continue;
        const other=members[j],dx=other.x-member.x,dy=other.y-member.y,dz=other.z-member.z,distance2=dx*dx+dy*dy+dz*dz;
        if(distance2>interactionRadius2)continue;
        neighbors++;avgX+=other.x;avgY+=other.y;avgZ+=other.z;avgVx+=other.vx;avgVy+=other.vy;avgVz+=other.vz;
        if(distance2<spacing2){
          // Soft separation allows occasional overlaps without a second collision pass.
          const weight=1/(distance2+separationSoftening);
          separateX-=dx*weight;separateY-=dy*weight;separateZ-=dz*weight;
        }
      }
    }
    const acceleration=visual.accelerations[i];
    let ax=separateX*speedLimit*spacing*0.2+Math.cos(c.a)*speedLimit*0.35-member.x*0.3;
    let ay=separateY*speedLimit*spacing*0.2-member.y*0.3;
    let az=separateZ*speedLimit*spacing*0.2+Math.sin(c.a)*speedLimit*0.35-member.z*0.3;
    if(neighbors){
      ax+=(avgVx/neighbors-member.vx)*1.2+(avgX/neighbors-member.x)*0.7;
      ay+=(avgVy/neighbors-member.vy)*1.2+(avgY/neighbors-member.y)*0.7;
      az+=(avgVz/neighbors-member.vz)*1.2+(avgZ/neighbors-member.z)*0.7;
    }
    const magnitude=Math.hypot(ax,ay,az),factor=magnitude>accelerationLimit?accelerationLimit/magnitude:1;
    acceleration.x=ax*factor;acceleration.y=ay*factor;acceleration.z=az*factor;
  }
  for(let i=0;i<count;i++){
    const member=members[i],acceleration=visual.accelerations[i];
    member.vx+=acceleration.x*dt;member.vy+=acceleration.y*dt;member.vz+=acceleration.z*dt;
    const speed=Math.hypot(member.vx,member.vy,member.vz);
    if(speed>speedLimit){const factor=speedLimit/speed;member.vx*=factor;member.vy*=factor;member.vz*=factor}
    member.x+=member.vx*dt;member.y+=member.vy*dt;member.z+=member.vz*dt;
    const distance=Math.hypot(member.x,member.y,member.z),limit=radius*1.6;
    if(distance>limit){const factor=limit/distance;member.x*=factor;member.y*=factor;member.z*=factor;member.vx*=0.5;member.vy*=0.5;member.vz*=0.5}
  }
}
function updateGroupFishVisual(c,visual,tt,deltaSeconds){
  const count=visual.memberCount,memberScale=linearSizeFromMass(animalMemberMassKg(c))*c.visualScale,spacing=flockSpacingForScale(memberScale),radius=Math.max(spacing*0.9,spacing*Math.sqrt(count)*0.65);
  if(visual.memberSpacing>0&&Math.abs(spacing-visual.memberSpacing)>0.001){
    const spread=spacing/visual.memberSpacing;
    for(const member of visual.members){member.x*=spread;member.y*=spread;member.z*=spread}
    visual.memberSpacing=spacing;
  }
  const cameraDx=camera.position.x-(c.x-W/2),cameraDy=camera.position.y-(fishY(c)+c.h),cameraDz=camera.position.z-(c.y-H/2),apparentSizeSquared=radius*radius/Math.max(1,cameraDx*cameraDx+cameraDy*cameraDy+cameraDz*cameraDz);
  const renderInterval=apparentSizeSquared<0.000009?0.1:apparentSizeSquared<0.000064?0.05:0;
  updateFlockMembers(c,visual,deltaSeconds,spacing,radius,Math.max(FLOCK_UPDATE_INTERVAL_SECONDS,renderInterval));
  visual.renderAccumulator+=deltaSeconds;
  if(visual.renderedOnce&&visual.renderAccumulator<renderInterval)return;
  visual.renderedOnce=true;visual.renderAccumulator=0;
  for(let i=0;i<count;i++){
    const member=visual.members[i],horizontalSpeed=Math.hypot(member.vx,member.vz);
    let heading=horizontalSpeed>0.01?Math.atan2(member.vz,member.vx):c.a,pitch=clamp(Math.atan2(member.vy,horizontalSpeed||0.01),-0.8,0.8);
    const renderX=member.x+member.vx*visual.flockAccumulator,renderY=member.y+member.vy*visual.flockAccumulator,renderZ=member.z+member.vz*visual.flockAccumulator;
    const x=clamp(c.x+renderX,0,W)-W/2,z=clamp(c.y+renderZ,0,H)-H/2;
    const crawling=isCrawling(c);
    let y=crawling&&isOnSeabed(c)?seabedHeight(x+W/2,z+H/2)+animalVerticalRadius(c):fishY(c)+c.h+renderY+Math.sin(tt*1.3+c.id+i)*0.06;
    if(Number.isFinite(member.renderX)){
      const dx=x-member.renderX,dy=y-member.renderY,dz=z-member.renderZ,horizontalDistance=Math.hypot(dx,dz);
      if(horizontalDistance>0.001)heading=Math.atan2(dz,dx);
      if(Math.hypot(horizontalDistance,dy)>0.001)pitch=clamp(Math.atan2(dy,horizontalDistance||0.01),-0.8,0.8);
    }
    if(crawling)pitch=seabedPitch(x+W/2,z+H/2,heading);
    const scale=linearSizeFromMass(animalMemberMassKg(c))*c.visualScale,stretch=inchwormStretch(c,simulationYears,c.id+i),thickness=1/Math.sqrt(stretch);
    fishBodyDummy.position.set(x,y,z);fishBodyDummy.rotation.order='YXZ';fishBodyDummy.rotation.set(0,-heading,pitch,'YXZ');fishBodyDummy.scale.set(scale*stretch,scale*thickness,scale*thickness);fishBodyDummy.updateMatrix();
    fishRootQuaternion.setFromEuler(fishBodyDummy.rotation);
    fishTailOffset.set(-0.95*visual.bodyLength*scale*stretch,0,0).applyQuaternion(fishRootQuaternion);
    const tailWag=Math.sin(tt*(3+c.swimmingSpeed*5)+c.id+i)*(c.idle?0.15:0.55);
    fishTailDummy.position.set(x+fishTailOffset.x,y+fishTailOffset.y,z+fishTailOffset.z);
    fishTailDummy.rotation.order='YXZ';fishTailDummy.rotation.set(0,-heading+tailWag,pitch,'YXZ');fishTailDummy.scale.set(scale*visual.tailScale*stretch,scale*visual.tailScale*thickness,scale*visual.tailScale*thickness);fishTailDummy.updateMatrix();
    if(y-seabedHeight(x+W/2,z+H/2)<scale*5+1){
      const lift=fishVisualClearance(visual.geos,fishBodyDummy.matrix,fishTailDummy.matrix);
      if(lift){y+=lift;fishBodyDummy.position.y+=lift;fishTailDummy.position.y+=lift;fishBodyDummy.updateMatrix();fishTailDummy.updateMatrix()}
    }
    member.renderX=x;member.renderY=y;member.renderZ=z;
    visual.bodyMesh.setMatrixAt(i,fishBodyDummy.matrix);
    visual.tailMesh.setMatrixAt(i,fishTailDummy.matrix);
  }
  visual.bodyMesh.instanceMatrix.needsUpdate=true;visual.tailMesh.instanceMatrix.needsUpdate=true;
}
function corpseGrayGeometry(source){
  const geometry=source.clone(),colors=geometry.getAttribute('color'),color=new THREE.Color(),hsl={};
  for(let i=0;i<colors.count;i++){
    color.fromBufferAttribute(colors,i).getHSL(hsl);
    color.setHSL(hsl.h,hsl.s*0.22,hsl.l*0.68);
    colors.setXYZ(i,color.r,color.g,color.b);
  }
  colors.needsUpdate=true;
  return geometry;
}
function captureCorpsePose(c,memberCount,origin){
  let source=meshes.get(c),temporary=false;
  if(!source){
    source=createFishVisual(c);temporary=true;
  }
  if(source.isFlockVisual){source.renderedOnce=false;updateGroupFishVisual(c,source,0,0)}
  else{
    source.position.set(c.x-W/2,fishY(c)+c.h,c.y-H/2);
    source.rotation.order='YXZ';source.rotation.set(0,-c.a,c.pitch,'YXZ');
    source.scale.setScalar(linearSizeFromMass(animalMemberMassKg(c))*c.visualScale);
    source.updateMatrixWorld(true);
    source.position.y+=fishVisualClearance(source.userData.geos,source.children[0].matrixWorld,source.userData.tail.children[0].matrixWorld);
    source.updateMatrixWorld(true);
  }
  let bodyGeometry,tailGeometry,bodyWorldMatrices=[],tailWorldMatrices=[];
  if(source.isFlockVisual){
    bodyGeometry=source.geos[0];tailGeometry=source.geos[1];
    source.bodyMesh.updateMatrixWorld(true);source.tailMesh.updateMatrixWorld(true);
    const available=source.memberCount,count=Math.min(Math.max(1,Math.floor(memberCount)),available);
    const indices=Array.from({length:available},(_,i)=>i);
    for(let i=0;i<count&&count<available;i++){
      const j=i+Math.floor(Math.random()*(available-i));
      [indices[i],indices[j]]=[indices[j],indices[i]];
    }
    for(const i of indices.slice(0,count)){
      const body=new THREE.Matrix4(),tail=new THREE.Matrix4();
      source.bodyMesh.getMatrixAt(i,body);body.premultiply(source.bodyMesh.matrixWorld);
      source.tailMesh.getMatrixAt(i,tail);tail.premultiply(source.tailMesh.matrixWorld);
      bodyWorldMatrices.push(body);tailWorldMatrices.push(tail);
    }
  }else{
    bodyGeometry=source.userData.geos[0];tailGeometry=source.userData.geos[1];
    source.updateMatrixWorld(true);
    bodyWorldMatrices.push(source.children[0].matrixWorld.clone());
    tailWorldMatrices.push(source.userData.tail.children[0].matrixWorld.clone());
  }
  const toLocal=new THREE.Matrix4().makeTranslation(-origin.x,-origin.y,-origin.z);
  const pose={
    bodyGeometry:corpseGrayGeometry(bodyGeometry),
    tailGeometry:corpseGrayGeometry(tailGeometry),
    bodyMatrices:bodyWorldMatrices.map(matrix=>toLocal.clone().multiply(matrix)),
    tailMatrices:tailWorldMatrices.map(matrix=>toLocal.clone().multiply(matrix))
  };
  if(temporary)disposeFishVisual(source);
  return pose;
}
function createCorpseVisual(corpse){
  const pose=corpse.visualPose;
  if(!pose)throw new Error('Corpse is missing its captured fish pose');
  const bodyMesh=new THREE.InstancedMesh(pose.bodyGeometry,fishMat,pose.bodyMatrices.length);
  const tailMesh=new THREE.InstancedMesh(pose.tailGeometry,fishMat,pose.tailMatrices.length);
  bodyMesh.frustumCulled=false;tailMesh.frustumCulled=false;
  scene.add(bodyMesh,tailMesh);
  let boundingRadius=0;
  for(const [geometry,matrices] of [[pose.bodyGeometry,pose.bodyMatrices],[pose.tailGeometry,pose.tailMatrices]]){
    geometry.computeBoundingSphere();
    for(const matrix of matrices){
      const center=geometry.boundingSphere.center.clone().applyMatrix4(matrix);
      boundingRadius=Math.max(boundingRadius,center.length()+geometry.boundingSphere.radius*matrix.getMaxScaleOnAxis());
    }
  }
  const visual={pose,bodyMesh,tailMesh,boundingRadius};
  updateCorpseVisual(corpse,visual);
  return visual;
}
const corpseTranslation=new THREE.Matrix4(),corpseInstanceMatrix=new THREE.Matrix4();
function updateCorpseVisual(corpse,visual){
  const {pose,bodyMesh,tailMesh}=visual;
  corpseTranslation.makeTranslation(corpse.x-W/2,corpseCenterHeight(corpse),corpse.y-H/2);
  for(let i=0;i<pose.bodyMatrices.length;i++){
    corpseInstanceMatrix.multiplyMatrices(corpseTranslation,pose.bodyMatrices[i]);
    bodyMesh.setMatrixAt(i,corpseInstanceMatrix);
    corpseInstanceMatrix.multiplyMatrices(corpseTranslation,pose.tailMatrices[i]);
    tailMesh.setMatrixAt(i,corpseInstanceMatrix);
  }
  bodyMesh.instanceMatrix.needsUpdate=true;tailMesh.instanceMatrix.needsUpdate=true;
}
function disposeCorpseVisual(visual){
  scene.remove(visual.bodyMesh,visual.tailMesh);
  visual.bodyMesh.dispose();visual.tailMesh.dispose();
  visual.pose.bodyGeometry.dispose();visual.pose.tailGeometry.dispose();
}
function clearCorpseVisuals(){
  for(const visual of corpseVisuals.values())disposeCorpseVisual(visual);
  corpseVisuals.clear();
}
function seaweedGeo(){
  const pos=[],col=[],idx=[],SEG=6,blades=[[0,7,0.9,0],[2.1,5.4,0.75,1],[4.2,6.4,0.8,2]];
  const base=new THREE.Color(0x1e6b46),tip=new THREE.Color(0xa8dc6c),cc=new THREE.Color();
  for(const [ang,h,w,b] of blades){
    const ua=[Math.cos(ang),Math.sin(ang)],va=[-Math.sin(ang),Math.cos(ang)],o=pos.length/3;
    const ox=Math.cos(ang+1.6)*0.7,oz=Math.sin(ang+1.6)*0.7;
    for(let j=0;j<=SEG;j++){
      const t=j/SEG,y=t*h,bend=Math.sin(t*2.2)*0.9,hw=w*0.5*(1-t*0.85)+0.05;
      const cx=ox+va[0]*bend,cz=oz+va[1]*bend;
      pos.push(cx-ua[0]*hw,y,cz-ua[1]*hw,cx+ua[0]*hw,y,cz+ua[1]*hw);
      cc.copy(base).lerp(tip,t*(0.85+b*0.07));col.push(cc.r,cc.g,cc.b,cc.r,cc.g,cc.b);
    }
    for(let j=0;j<SEG;j++){const a=o+j*2;idx.push(a,a+1,a+2,a+1,a+3,a+2)}
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  g.setIndex(idx);g.computeVertexNormals();return g;
}
function seabedTex(){
  // This canvas texture is procedurally generated once. It gives the floor
  // enough visual variation to read depth and movement without external assets.
  const cv=document.createElement('canvas');cv.width=512;cv.height=320;const x=cv.getContext('2d');
  const gr=x.createLinearGradient(0,0,512,320);gr.addColorStop(0,'#e3d09a');gr.addColorStop(1,'#cdb883');
  x.fillStyle=gr;x.fillRect(0,0,512,320);
  for(let i=0;i<9000;i++){x.fillStyle=Math.random()<0.5?'rgba(120,98,60,0.22)':'rgba(255,248,220,0.25)';x.fillRect(Math.random()*512,Math.random()*320,1+Math.random()*1.5,1+Math.random()*1.5)}
  x.strokeStyle='rgba(120,98,60,0.12)';x.lineWidth=2;
  for(let y=6;y<320;y+=14){x.beginPath();for(let xx=0;xx<=512;xx+=8)x.lineTo(xx,y+Math.sin(xx*0.05+y)*3);x.stroke()}
  return new THREE.CanvasTexture(cv);
}
function makeCaustics(){
  // The caustic pattern is another procedural canvas texture. Moving it slowly
  // creates the impression of light through water while keeping world geometry simple.
  const N=256,cv=document.createElement('canvas');cv.width=cv.height=N;
  const x=cv.getContext('2d'),im=x.createImageData(N,N),T=Math.PI*2/N;
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){
    const u=i*T,v=j*T,f=Math.sin(3*u+1.6*Math.sin(2*v))+Math.sin(4*v+1.6*Math.sin(3*u+1));
    const b=Math.pow(Math.max(0,1-Math.abs(f)*0.9),7),k=(j*N+i)*4;
    im.data[k]=255;im.data[k+1]=255;im.data[k+2]=235;im.data[k+3]=b*255;
  }
  x.putImageData(im,0,0);return new THREE.CanvasTexture(cv);
}
const ground=new THREE.Mesh(new THREE.PlaneGeometry(BASE_WORLD_WIDTH_METERS,BASE_WORLD_DEPTH_METERS,120,72),new THREE.MeshLambertMaterial({map:seabedTex()}));
ground.rotation.x=-Math.PI/2;scene.add(ground);
const ROCK_CAP=440,rockGeo=new THREE.SphereGeometry(1,10,8),rockMat=new THREE.MeshLambertMaterial({color:0x74746b});
const rockMesh=new THREE.InstancedMesh(rockGeo,rockMat,ROCK_CAP);
rockMesh.count=0;rockMesh.frustumCulled=false;scene.add(rockMesh);
const waterSurface=new THREE.Mesh(
  new THREE.PlaneGeometry(BASE_WORLD_WIDTH_METERS,BASE_WORLD_DEPTH_METERS),
  new THREE.MeshPhongMaterial({color:0x168aaa,specular:0x8bd8e8,shininess:48,transparent:true,opacity:0.18,depthWrite:false,side:THREE.DoubleSide})
);
waterSurface.rotation.x=-Math.PI/2;waterSurface.position.y=OCEAN_SURFACE_METERS;waterSurface.renderOrder=3;scene.add(waterSurface);
// drifting light patterns on the seabed
const caus=[],causticPlanes=[];
function addCaustic(y,rx,ry,sx,sy,op){
  const t=makeCaustics();t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rx,ry);t.sx=sx;t.sy=sy;caus.push(t);
  const m=new THREE.Mesh(new THREE.PlaneGeometry(BASE_WORLD_WIDTH_METERS,BASE_WORLD_DEPTH_METERS,120,72),new THREE.MeshBasicMaterial({map:t,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,opacity:op,fog:false}));
  m.rotation.x=-Math.PI/2;m.position.y=y;scene.add(m);causticPlanes.push(m);
}
addCaustic(0.4,4,2.4,0.012,0.007,0.55);addCaustic(0.5,3,1.8,-0.009,0.01,0.4);
function updateSeabedGeometry(){
  for(const mesh of [ground,...causticPlanes]){
    const positions=mesh.geometry.attributes.position;
    for(let i=0;i<positions.count;i++){
      const x=(positions.getX(i)+BASE_WORLD_WIDTH_METERS/2)*worldScale;
      const y=(BASE_WORLD_DEPTH_METERS/2-positions.getY(i))*worldScale;
      positions.setZ(i,seabedUndulationHeight(x,y));
    }
    positions.needsUpdate=true;
    mesh.geometry.computeVertexNormals();
    mesh.geometry.computeBoundingSphere();
  }
}
// floating plankton
const plankN=500,plankPos=new Float32Array(plankN*3);
for(let i=0;i<plankN;i++){plankPos[i*3]=(Math.random()-0.5)*W;plankPos[i*3+1]=4+Math.random()*(OCEAN_SURFACE_METERS-12);plankPos[i*3+2]=(Math.random()-0.5)*H}
const plankGeo=new THREE.BufferGeometry();plankGeo.setAttribute('position',new THREE.BufferAttribute(plankPos,3));
const plankton=new THREE.Points(plankGeo,new THREE.PointsMaterial({color:0xe8fff8,size:2.2,transparent:true,opacity:0.25,depthWrite:false}));
plankton.frustumCulled=false;scene.add(plankton);
const edge=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(BASE_WORLD_WIDTH_METERS,6,BASE_WORLD_DEPTH_METERS)),new THREE.LineBasicMaterial({color:0x9fe0e0}));
edge.position.y=3;scene.add(edge);
const surfaceEdge=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(BASE_WORLD_WIDTH_METERS,BASE_WORLD_DEPTH_METERS)),new THREE.LineBasicMaterial({color:0x9fe0e0,transparent:true,opacity:0.65}));
surfaceEdge.rotation.x=-Math.PI/2;surfaceEdge.position.y=OCEAN_SURFACE_METERS;scene.add(surfaceEdge);
// seaweed sways in the current via a small vertex-shader offset
const plantMat=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
plantMat.onBeforeCompile=sh=>{
  sh.uniforms.uTime=timeU;
  sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nuniform float uTime;')
    .replace('#include <begin_vertex>','#include <begin_vertex>\nfloat shH=max(position.y,0.0);\ntransformed.x+=sin(uTime*1.6+instanceMatrix[3].x*0.05+instanceMatrix[3].z*0.03)*shH*shH*0.02;\ntransformed.z+=cos(uTime*1.3+instanceMatrix[3].z*0.05)*shH*shH*0.015;');
};
const plantGeo=seaweedGeo();
let plantMesh=new THREE.InstancedMesh(plantGeo,plantMat,2000),plantCap=2000;
plantMesh.frustumCulled=false;scene.add(plantMesh);
const phytoGeo=new THREE.SphereGeometry(1,8,6),phytoMat=new THREE.MeshBasicMaterial({color:0x8be4c4,transparent:true,opacity:0.3,depthWrite:false}),zooMat=new THREE.MeshBasicMaterial({color:0xed83bc,transparent:true,opacity:0.34,depthWrite:false});
let phytoCap=300,phytoMesh=new THREE.InstancedMesh(phytoGeo,phytoMat,phytoCap*PLANKTON_VISUAL_PARTS);
phytoMesh.frustumCulled=false;scene.add(phytoMesh);
let zooCap=300,zooMesh=new THREE.InstancedMesh(phytoGeo,zooMat,zooCap*PLANKTON_VISUAL_PARTS);
zooMesh.frustumCulled=false;scene.add(zooMesh);
const EGGGEO=new THREE.SphereGeometry(1,10,8);
const eggMesh=new THREE.InstancedMesh(EGGGEO,new THREE.MeshPhongMaterial({color:0xf3b36b,transparent:true,opacity:0.78,shininess:90,depthWrite:false}),1300);
const eggDots=new THREE.InstancedMesh(EGGGEO,new THREE.MeshBasicMaterial({color:0x5a2a12}),1300);
eggDots.frustumCulled=false;eggDots.renderOrder=1;eggMesh.renderOrder=2;scene.add(eggDots);
eggMesh.frustumCulled=false;scene.add(eggMesh);
const BLOOD_BURST=10,BLOOD_CAP=600,BLOOD_LIFESPAN_YEARS=20;
const bloodGeo=new THREE.SphereGeometry(1,6,4),bloodMaterial=new THREE.MeshBasicMaterial({color:0xffffff,depthTest:false,depthWrite:false});
const predationBloodColor=new THREE.Color(0xc62836),scavengingBloodColor=new THREE.Color(0x8a1824);
const bloodMesh=new THREE.InstancedMesh(bloodGeo,bloodMaterial,BLOOD_CAP);
bloodMesh.setColorAt(0,predationBloodColor);
bloodMesh.frustumCulled=false;bloodMesh.renderOrder=6;scene.add(bloodMesh);
const dummy3=new THREE.Object3D();
const ring=new THREE.Mesh(new THREE.RingGeometry(1.3,1.6,32),new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0.35,side:THREE.DoubleSide,depthTest:false}));
ring.rotation.x=-Math.PI/2;ring.renderOrder=5;ring.visible=false;scene.add(ring);
const targetRing=new THREE.Mesh(new THREE.RingGeometry(1.3,1.6,32),new THREE.MeshBasicMaterial({color:0xff293a,transparent:true,opacity:0.35,side:THREE.DoubleSide,depthTest:false}));
targetRing.rotation.x=-Math.PI/2;targetRing.renderOrder=5;targetRing.visible=false;scene.add(targetRing);
const alertCanvas=document.createElement('canvas');alertCanvas.width=alertCanvas.height=64;
const alertContext=alertCanvas.getContext('2d');
alertContext.font='bold 54px sans-serif';alertContext.textAlign='center';alertContext.textBaseline='middle';
alertContext.lineWidth=5;alertContext.lineJoin='round';alertContext.strokeStyle='rgba(28,38,31,0.65)';alertContext.strokeText('!',32,32);
alertContext.fillStyle='#ffe3a1';alertContext.fillText('!',32,32);
const alertTexture=new THREE.CanvasTexture(alertCanvas),alertGeometry=new THREE.BufferGeometry();
let alertCapacity=256,alertPositions=new Float32Array(alertCapacity*3);
alertGeometry.setAttribute('position',new THREE.BufferAttribute(alertPositions,3));
alertGeometry.setDrawRange(0,0);
const alertPoints=new THREE.Points(alertGeometry,new THREE.PointsMaterial({map:alertTexture,color:0xffffff,size:14,sizeAttenuation:false,transparent:true,opacity:0.8,alphaTest:0.08,depthWrite:false}));
alertPoints.frustumCulled=false;alertPoints.renderOrder=6;scene.add(alertPoints);
const SPRINT_STREAKS=3;
let sprintTrailCapacity=SPRINT_STREAKS*256,sprintTrailPositions=new Float32Array(sprintTrailCapacity*6);
const sprintTrailGeometry=new THREE.BufferGeometry();
sprintTrailGeometry.setAttribute('position',new THREE.BufferAttribute(sprintTrailPositions,3));
sprintTrailGeometry.setDrawRange(0,0);
const sprintTrails=new THREE.LineSegments(sprintTrailGeometry,new THREE.LineBasicMaterial({color:0xf8f5e8,transparent:true,opacity:0.75,depthTest:false,depthWrite:false}));
sprintTrails.frustumCulled=false;sprintTrails.renderOrder=6.5;scene.add(sprintTrails);
// The cone is a unit-radius fan; its half-angle comes from the selected animal's eyes and is rebuilt only when it changes.
const VISION_SEGMENTS=60,visionPositions=new Float32Array((VISION_SEGMENTS+2)*3),visionIndices=[],visionOutlinePositions=new Float32Array((VISION_SEGMENTS+3)*3);
for(let i=0;i<VISION_SEGMENTS;i++)visionIndices.push(0,i+1,i+2);
const visionGeo=new THREE.BufferGeometry(),visionOutlineGeo=new THREE.BufferGeometry();
visionGeo.setAttribute('position',new THREE.BufferAttribute(visionPositions,3));visionGeo.setIndex(visionIndices);
visionOutlineGeo.setAttribute('position',new THREE.BufferAttribute(visionOutlinePositions,3));
let visionConeHalfAngle=null;
function setVisionConeAngle(halfAngle){
  if(visionConeHalfAngle===halfAngle)return;
  visionConeHalfAngle=halfAngle;
  for(let i=0;i<=VISION_SEGMENTS;i++){
    const a=-halfAngle+i*(2*halfAngle)/VISION_SEGMENTS,x=Math.cos(a),z=Math.sin(a),k=(i+1)*3;
    visionPositions[k]=x;visionPositions[k+2]=z;visionOutlinePositions[k]=x;visionOutlinePositions[k+2]=z;
  }
  visionGeo.attributes.position.needsUpdate=true;visionOutlineGeo.attributes.position.needsUpdate=true;
  visionGeo.computeVertexNormals();
}
setVisionConeAngle(3*Math.PI/4);
const visionGroup=new THREE.Group(),visionFan=new THREE.Mesh(visionGeo,new THREE.MeshBasicMaterial({color:0x9870bd,transparent:true,opacity:0.14,side:THREE.DoubleSide,depthWrite:false,depthTest:false}));
const visionOutline=new THREE.Line(visionOutlineGeo,new THREE.LineBasicMaterial({color:0x54267c,transparent:true,opacity:0.6,depthTest:false}));
visionGroup.add(visionFan,visionOutline);visionGroup.frustumCulled=false;visionGroup.renderOrder=4;visionGroup.visible=false;scene.add(visionGroup);
function applyTheme(){
  const dark=new THREE.Color(css('--bg')).getHSL({}).l<0.4;
  const water=new THREE.Color(dark?0x0d3b4a:0x3aa7b8);
  scene.background=water;scene.fog=new THREE.FogExp2(water.getHex(),dark?0.0011:0.0008);
  ground.material.color.set(dark?0x7f9490:0xffffff);
}
applyTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change',applyTheme);

// orbit camera
// Camera state is spherical: theta rotates around the world, phi changes pitch,
// r changes distance, and target is the point the camera follows or centers on.
const cam={theta:0.4,phi:1.0,r:Math.max(W,H)*0.7,target:new THREE.Vector3()};
const CAMERA_MIN_DISTANCE_METERS=15,CAMERA_SEAFLOOR_CLEARANCE_METERS=1.25;
// Convert spherical camera settings into a world-space camera position and
// apply limits so the view cannot become reversed or too close.
function placeCam(){
  cam.phi=clamp(cam.phi,0.12,1.5);cam.r=clamp(cam.r,CAMERA_MIN_DISTANCE_METERS,2400);
  camera.position.set(cam.target.x+cam.r*Math.sin(cam.phi)*Math.sin(cam.theta),cam.target.y+cam.r*Math.cos(cam.phi),cam.target.z+cam.r*Math.sin(cam.phi)*Math.cos(cam.theta));
  const groundX=clamp(camera.position.x+W/2,0,W),groundZ=clamp(camera.position.z+H/2,0,H);
  camera.position.y=Math.max(camera.position.y,seabedHeight(groundX,groundZ)+CAMERA_SEAFLOOR_CLEARANCE_METERS);
  camera.lookAt(cam.target);
}
function resize(){
  const w=wrap.clientWidth,h=wrap.clientHeight;
  if(!w||!h)return;
  renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();
}
addEventListener('resize',resize);resize();

// pointer: drag = orbit, tap = select
const cvs=renderer.domElement;let down=null,moved=0;
cvs.addEventListener('contextmenu',event=>event.preventDefault());
cvs.addEventListener('pointerdown',e=>{down={x:e.clientX,y:e.clientY};moved=0;cvs.setPointerCapture(e.pointerId)});
cvs.addEventListener('pointermove',e=>{
  if(!down)return;
  const dx=e.clientX-down.x,dy=e.clientY-down.y;moved+=Math.abs(dx)+Math.abs(dy);
  cam.theta-=dx*0.008;cam.phi-=dy*0.006;down={x:e.clientX,y:e.clientY};
});
cvs.addEventListener('pointerup',e=>{if(down&&moved<6)pick(e);down=null});
cvs.addEventListener('wheel',e=>{e.preventDefault();cam.r*=1+e.deltaY*0.001},{passive:false});
$('zi').onclick=()=>cam.r*=0.8;$('zo').onclick=()=>cam.r*=1.25;
// Selection helpers live in the simulation module.

