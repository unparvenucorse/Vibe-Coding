// World state and simulation
// ---------- simulation ----------
//
// This file owns the mutable world state and the rules that advance it.
// Arrays such as `cs` and `eggs` hold the simulation objects; Three.js meshes
// are visual representations that the renderer module creates and updates.
//
// Common property names:
// - x, y: horizontal world position
// - h: vertical offset above the fish's standard center height
// - energyKcal: stored energy in kcal
// - massKg: current body or resource mass
// - groupSize: represented animal count; grouped mass and energy are aggregate
//   while genetic traits describe each member.
// - energyInvestedKcal: egg energy originally invested
// - energyKcal: egg or corpse energy still remaining, in kcal
//
// Each simulation update represents one year. Filtering arrays after each phase
// removes objects marked dead, preventing them from remaining active later.
//
let cs,plants,phytoplankton=[],zooplankton=[],eggs=[],corpses=[],bloodParticles=[],rocks=[],hist,species=[],speciesIdCounter=0,selectedSpeciesId=null,paused=false,simulationYears=0,simulationVisualRevision=0,historySampleElapsedYears=0,idc=0,sel=null,selType=null,acc=0,followSelected=true,lastFollowSelection=null,lastFollowSelectionType=null;
const meshes=new Map();
const FOOD_DIET_THRESHOLDS=Object.freeze({livePrey:0.3,zooplankton:0.2,egg:0.1,corpse:0.1});
const hungerFraction=c=>{
  const hungerEnergyKcal=ENERGY_USE_SCALE*HUNGER_START_FRACTION*energyReserveKcal(c);
  return clamp(1-(c.energyKcal-starvationThresholdKcal(c))/hungerEnergyKcal,0,1);
};
const foodEfficiency=(c,hunger)=>c.diet+(1-c.diet)*0.3*hunger;
// fish geometry is built by the scene helpers above

// mk creates an animal. For hatchlings, `young` sets current massKg to a
// fraction of the inherited adult maximum while preserving the adult target.
// This lets the animal grow toward `maxMassKg` over subsequent years.
function mk(x,y,energyKcal,sp,maxMassKg,d,v,ag,birthMassFraction,g,young,ancestors=[],averageEggs=DEFAULTS.averageEggs,gestationYears=DEFAULTS.gestationYears){return{id:++idc,x,y,h:0,pitch:0,a:Math.random()*6.28,energyKcal,currentEnergyUsageKcalPerYear:0,currentEnergyUsageBreakdownKcalPerYear:{},speed:sp,massKg:young?maxMassKg*birthMassFraction:maxMassKg,maxMassKg,groupSize:1,visualScale:ANIMAL_VISUAL_SCALE,idle:false,feedingCooldownYears:0,lifespanYears:5000+maxMassKg*(1000*Math.random()),diet:d,vision:v,agility:ag,birthMassFraction,averageEggs,gestationYears,gen:g,ancestors:ancestors.slice(),ageYears:0,meals:0,kids:0,offspringHatched:0,eggInvestmentKcal:0,gestationYearsElapsed:-1,dead:false,target:null,foodTarget:null,foodLock:0,fleeDelay:0,fleeing:0,fleeCourseTimer:0,fleeAngle:0,alert:0}}
const SPECIES_GENERA=['Thalassichthys','Pelagocetus','Abyssichthys','Littorichthys','Nerithys','Caeruleichthys','Bathypiscis','Dorsichthys'];
const SPECIES_EPITHETS=['lucens','minor','major','velox','robustus','gracilis','longicauda','umbratus','marinus','parvus','ferox'];
function geneticProfile(c){
  const normalize=(value,key)=>(value-R[key][0])/(R[key][1]-R[key][0]);
  return[normalize(c.speed,'speed'),normalize(animalMemberMaxMassKg(c),'massKg'),c.diet,normalize(c.vision,'vision'),normalize(c.agility,'agility'),normalize(c.birthMassFraction,'birthMassFraction'),averageEggsNormalized(c.averageEggs),gestationYearsNormalized(c.gestationYears)];
}
function speciesHolotype(c){
  return Object.freeze({
    speed:c.speed,
    maxMassKg:animalMemberMaxMassKg(c),
    diet:c.diet,
    vision:c.vision,
    agility:c.agility,
    birthMassFraction:c.birthMassFraction,
    averageEggs:c.averageEggs,
    gestationYears:c.gestationYears
  });
}
function logFactorial(n){
  if(n<2)return 0;
  if(n<10){let sum=0;for(let i=2;i<=n;i++)sum+=Math.log(i);return sum}
  const inverse=1/n,inverseSquared=inverse*inverse;
  return(n+0.5)*Math.log(n)-n+0.5*Math.log(2*Math.PI)+inverse/12-inverse*inverseSquared/360+inverse*inverseSquared*inverseSquared/1260;
}
// Use Knuth for small means and transformed rejection for large clutches.
function samplePoisson(mean){
  if(mean<=0)return 0;
  if(mean<30){
    const limit=Math.exp(-mean);let product=1,count=0;
    do{count++;product*=Math.random()}while(product>limit);
    return count-1;
  }
  const root=Math.sqrt(mean),b=0.931+2.53*root,a=-0.059+0.02483*b,inverseAlpha=1.1239+1.1328/(b-3.4),squeeze=0.9277-3.6224/(b-2);
  while(true){
    const u=Math.random()-0.5,v=Math.random(),us=0.5-Math.abs(u),count=Math.floor((2*a/us+b)*u+mean+0.43);
    if(us>=0.07&&v<=squeeze)return count;
    if(count<0||(us<0.013&&v>us))continue;
    if(Math.log(v*inverseAlpha/(a/(us*us)+b))<=-mean+count*Math.log(mean)-logFactorial(count))return count;
  }
}
function makeSpeciesName(){
  const base=`${SPECIES_GENERA[Math.floor(Math.random()*SPECIES_GENERA.length)]} ${SPECIES_EPITHETS[Math.floor(Math.random()*SPECIES_EPITHETS.length)]}`;
  return species.some(s=>s.name===base)?`${base} ${formatCompactNumber(speciesIdCounter)}`:base;
}
function classifySpecies(c,parentSpeciesId=null){
  const profile=geneticProfile(c);
  let {closest,distance}=closestSpeciesByHolotype(profile,species,parentSpeciesId);
  if(parentSpeciesId!==null&&!closest)throw new Error(`Unknown parent species id: ${parentSpeciesId}`);
  if(!closest||distance>SPECIES_DISTANCE){
    const parent=closest,holotype=speciesHolotype(c);
    closest={
      id:++speciesIdCounter,
      name:makeSpeciesName(),
      holotype,
      holotypeProfile:Object.freeze(profile),
      parentSpeciesId:parent?parent.id:null
    };
    species.push(closest);
    if(parent)for(const member of cs){
      if(member.dead||member.speciesId!==parent.id)continue;
      if(isProfileCloserTo(geneticProfile(member),closest.holotypeProfile,parent.holotypeProfile))member.speciesId=closest.id;
    }
  }
  c.speciesId=closest.id;
  return closest;
}
function hatchGroupCounts(hatchlingCount,individualBirthMassKg){
  let groupCount=1;
  while(groupCount<hatchlingCount&&Math.ceil(hatchlingCount/groupCount)*individualBirthMassKg>groupMassThresholdKg)groupCount=Math.min(hatchlingCount,groupCount*2);
  return Array.from({length:groupCount},(_,index)=>Math.floor(hatchlingCount/groupCount)+(index<hatchlingCount%groupCount?1:0));
}
function splitAnimalGroup(c){
  const pending=[c],groups=[];
  while(pending.length){
    const group=pending.pop(),count=animalGroupSize(group);
    if(count<=1||group.massKg<=groupMassThresholdKg){groups.push(group);continue}
    const firstCount=Math.floor(count/2),secondCount=count-firstCount,fraction=firstCount/count,centerX=group.x,centerY=group.y,angle=Math.random()*Math.PI*2;
    const sibling={...group,id:++idc,groupSize:secondCount,massKg:group.massKg*(1-fraction),maxMassKg:group.maxMassKg*(1-fraction),energyKcal:group.energyKcal*(1-fraction),eggInvestmentKcal:group.eggInvestmentKcal*(1-fraction),ancestors:group.ancestors.slice(),currentEnergyUsageKcalPerYear:0,currentEnergyUsageBreakdownKcalPerYear:{},target:null,foodTarget:null,foodLock:0};
    group.groupSize=firstCount;group.massKg*=fraction;group.maxMassKg*=fraction;group.energyKcal*=fraction;group.eggInvestmentKcal*=fraction;
    group.currentEnergyUsageKcalPerYear=0;group.currentEnergyUsageBreakdownKcalPerYear={};group.target=null;group.foodTarget=null;group.foodLock=0;
    const separation=Math.max(2,Math.max(animalMemberMassKg(group),animalMemberMassKg(sibling))*1.6);
    group.x=clamp(centerX+Math.cos(angle)*separation,0,W);group.y=clamp(centerY+Math.sin(angle)*separation,0,H);
    sibling.x=clamp(centerX-Math.cos(angle)*separation,0,W);sibling.y=clamp(centerY-Math.sin(angle)*separation,0,H);
    group.a=angle;sibling.a=angle+Math.PI;
    pending.push(group,sibling);
  }
  return groups;
}
function splitOversizedAnimalGroups(animals){
  const result=[];
  for(const animal of animals){
    if(animalGroupSize(animal)>1&&animal.massKg>groupMassThresholdKg)for(const group of splitAnimalGroup(animal))result.push(group);
    else result.push(animal);
  }
  return result;
}
function makePhytoplankton(x,y,height,massKg){return{kind:'phyto',x,y,height,massKg,maxMassKg:PLANKTON_MAX_MASS_KG,visualScale:PLANKTON_VISUAL_SCALE,biteMassKg:PLANKTON_BITE_MASS_KG,energyKcalPerKg:PLANT_ENERGY_KCAL_PER_KG,seed:Math.random()*6.28,vx:(Math.random()-0.5)*0.25,vy:(Math.random()-0.5)*0.25}}
function makeZooplankton(x,y,height,massKg){return{kind:'zoo',x,y,height,massKg,maxMassKg:PLANKTON_MAX_MASS_KG,visualScale:PLANKTON_VISUAL_SCALE,biteMassKg:PLANKTON_BITE_MASS_KG,energyKcalPerKg:PLANT_ENERGY_KCAL_PER_KG,seed:Math.random()*6.28,vx:(Math.random()-0.5)*0.25,vy:(Math.random()-0.5)*0.25}}
// Plankton is biased toward the upper water but can appear throughout the
// supported depth range. 1 - random^2 makes deep locations less likely.
const randomPlanktonHeight=()=>PLANKTON_MIN_HEIGHT_METERS+(PLANKTON_MAX_HEIGHT_METERS-PLANKTON_MIN_HEIGHT_METERS)*(1-Math.random()*Math.random());
function driftPlankton(p,yearsElapsed){
  p.x+=p.vx*yearsElapsed*PLANKTON_DRIFT_RATE;p.y+=p.vy*yearsElapsed*PLANKTON_DRIFT_RATE;
  if(p.x<0||p.x>W){p.x=clamp(p.x,0,W);p.vx=-p.vx}
  if(p.y<0||p.y>H){p.y=clamp(p.y,0,H);p.vy=-p.vy}
  p.height=clamp(p.height+Math.sin(simulationYears*0.08+p.seed)*0.02*yearsElapsed,PLANKTON_MIN_HEIGHT_METERS,PLANKTON_MAX_HEIGHT_METERS);
}
function seabedHeight(x,y){
  let height=seabedUndulationHeight(x,y);
  for(const r of rocksNear(x,y,MAX_ROCK_RADIUS)){
    const dx=x-r.x,dy=y-r.y,co=Math.cos(r.a),si=Math.sin(r.a);
    const lx=(co*dx-si*dy)/r.rx,lz=(si*dx+co*dy)/r.rz,d2=lx*lx+lz*lz;
    if(d2<1)height=Math.max(height,seabedUndulationHeight(r.x,r.y)+r.h*Math.sqrt(1-d2));
  }
  return height;
}
function makeSeaweed(x,y,massKg){
  const baseHeight=seabedHeight(x,y);
  // Seaweed is not placed on terrain that would already reach too close to
  // the surface. This keeps every plant physically below the open-water line.
  return baseHeight+7.5<OCEAN_SURFACE_METERS?{kind:'seaweed',x,y,massKg,maxMassKg:SEAWEED_MAX_MASS_KG,visualScale:SEAWEED_VISUAL_SCALE,biteMassKg:SEAWEED_BITE_MASS_KG,energyKcalPerKg:PLANT_ENERGY_KCAL_PER_KG,baseHeight}:null;
}
function randomSeabedPosition(){
  // Try to choose open seabed rather than a rock or seamount. The 100-attempt
  // fallback prevents an unusually enclosed rock layout from hanging reset.
  for(let i=0;i<100;i++){
    const x=Math.random()*W,y=Math.random()*H;
    if(seabedHeight(x,y)<3.5)return{x,y};
  }
  return{x:Math.random()*W,y:Math.random()*H};
}
function addMesh(c){
  meshes.set(c,createFishVisual(c));
}
function reset(){
  for(const visual of meshes.values())disposeFishVisual(visual);
  meshes.clear();clearCorpseVisuals();cs=[];plants=[];phytoplankton=[];zooplankton=[];eggs=[];corpses=[];bloodParticles=[];hist=[];species=[];speciesIdCounter=0;selectedSpeciesId=null;simulationYears=0;historySampleElapsedYears=0;sel=null;selType=null;$('msg').textContent='';updateSpeciesDetails();showInfo();
  applyWorldSettings();
  updateSeabedGeometry();
  resetRocks();
  const initialEnergyKcal=starvationThresholdKcal({massKg:DEFAULTS.massKg})+DEFAULTS.energyKcal/2;
  for(let i=0;i<DEFAULTS.population;i++){
    const p=randomSeabedPosition(),c=mk(p.x,p.y,initialEnergyKcal,DEFAULTS.speed,DEFAULTS.massKg,DEFAULTS.diet,DEFAULTS.vision,DEFAULTS.agility,DEFAULTS.birthMassFraction,0,false);
    c.ageYears=Math.random()*c.lifespanYears*DEFAULTS.initialAgeFraction;classifySpecies(c);cs.push(c);
  }
  let planted=0,tries=0;
  while(planted<DEFAULTS.seaweed&&tries++<600){const p=makeSeaweed(Math.random()*W,Math.random()*H,SEAWEED_MAX_MASS_KG);if(p){plants.push(p);planted++}}
  for(let i=0;i<DEFAULTS.phytoplankton;i++)phytoplankton.push(makePhytoplankton(Math.random()*W,Math.random()*H,randomPlanktonHeight(),PLANKTON_MAX_MASS_KG));
  for(let i=0;i<DEFAULTS.zooplankton;i++)zooplankton.push(makeZooplankton(Math.random()*W,Math.random()*H,randomPlanktonHeight(),PLANKTON_MAX_MASS_KG*0.5));
  hist.push(historySnapshot());
  simulationVisualRevision++;
}
function nearestCandidates(c,candidates,filter){
  let best=null,bd=Infinity,fx=Math.cos(c.a),fy=Math.sin(c.a);
  for(const o of candidates){
    if(o===c||o.dead||(filter&&!filter(o)))continue;
    const dx=o.x-c.x,dy=o.y-c.y,d2=dx*dx+dy*dy;
    if(d2>=c.vision*c.vision||dx*fx+dy*fy<VISION_COS_HALF*Math.sqrt(d2))continue;
    const dh=targetCenterHeight(o)-fishY(c)-c.h,distance=d2+dh*dh;
    if(distance<bd){bd=distance;best=o}
  }
  return best;
}
const nearest=(c,list,filter)=>nearestCandidates(c,list,filter);
const nearestAnimal=(c,filter)=>nearestCandidates(c,animalsNear(c.x,c.y,c.vision),filter);
const nearestZooplankton=(c,filter)=>nearestCandidates(c,zooplanktonNear(c.x,c.y,c.vision),filter);
// spatial grid so plant lookups stay fast however many plants exist
const CELL=40;let GW=Math.ceil(W/CELL),GH=Math.ceil(H/CELL);
let grid=[],phytoGrid=[],zooGrid=[],rockGrid=[],animalGrid=[],maxAnimalMemberMassKg=0;
const gridQueryBuffers=new WeakMap(),animalCellIndex=new Map(),animalIndex=new Map();
function reuseGrid(source){
  if(source.length!==GW*GH)return Array.from({length:GW*GH},()=>[]);
  for(const cell of source)cell.length=0;
  return source;
}
const spatialCellIndex=(x,y)=>Math.min(GW-1,Math.max(0,Math.floor(x/CELL)))+Math.min(GH-1,Math.max(0,Math.floor(y/CELL)))*GW;
function applyWorldSettings(){
  worldScale=+$('world').value/100;W=BASE_WORLD_WIDTH_METERS*worldScale;H=BASE_WORLD_DEPTH_METERS*worldScale;
  seabedRockiness=+$('rockiness').value;seabedFlatness=+$('flatness').value;
  MAX_ROCK_RADIUS=100*worldScale;GW=Math.ceil(W/CELL);GH=Math.ceil(H/CELL);
  ground.scale.set(worldScale,worldScale,1);waterSurface.scale.set(worldScale,worldScale,1);
  edge.scale.set(worldScale,1,worldScale);surfaceEdge.scale.set(worldScale,worldScale,1);
  for(const plane of causticPlanes)plane.scale.set(worldScale,worldScale,1);
  for(let i=0;i<plankN;i++){
    const j=i*3;plankPos[j]=(Math.random()-0.5)*W;plankPos[j+1]=4+Math.random()*(OCEAN_SURFACE_METERS-12);plankPos[j+2]=(Math.random()-0.5)*H;
  }
  plankGeo.attributes.position.needsUpdate=true;
  cam.target.set(0,0,0);cam.r=Math.max(W,H)*0.7;
}
function buildGrid(){
  // Spatial grids divide the world into 40-unit cells. Nearby lookups inspect
  // only neighboring cells instead of scanning every plant and plankton cloud.
  grid=reuseGrid(grid);phytoGrid=reuseGrid(phytoGrid);zooGrid=reuseGrid(zooGrid);
  for(const p of plants)grid[spatialCellIndex(p.x,p.y)].push(p);
  for(const p of phytoplankton)phytoGrid[spatialCellIndex(p.x,p.y)].push(p);
  for(const p of zooplankton)zooGrid[spatialCellIndex(p.x,p.y)].push(p);
}
function gridNear(source,x,y,r){
  // The result buffer is reused per grid; consume it before querying that grid again.
  let out=gridQueryBuffers.get(source);
  if(!out){out=[];gridQueryBuffers.set(source,out)}
  out.length=0;
  const x0=Math.max(0,Math.floor((x-r)/CELL)),x1=Math.min(GW-1,Math.floor((x+r)/CELL)),y0=Math.max(0,Math.floor((y-r)/CELL)),y1=Math.min(GH-1,Math.floor((y+r)/CELL));
  for(let gy=y0;gy<=y1;gy++)for(let gx=x0;gx<=x1;gx++){const cell=source[gx+gy*GW];if(cell)for(const p of cell)out.push(p)}
  return out;
}
function buildRockGrid(){
  rockGrid=reuseGrid(rockGrid);
  for(const r of rocks)rockGrid[spatialCellIndex(r.x,r.y)].push(r);
}
function buildAnimalGrid(){
  animalGrid=reuseGrid(animalGrid);animalCellIndex.clear();animalIndex.clear();maxAnimalMemberMassKg=0;
  for(let i=0;i<cs.length;i++){
    const c=cs[i];
    if(c.dead)continue;
    const cell=spatialCellIndex(c.x,c.y);
    animalGrid[cell].push(c);animalCellIndex.set(c,cell);animalIndex.set(c,i);
    maxAnimalMemberMassKg=Math.max(maxAnimalMemberMassKg,animalMemberMaxMassKg(c));
  }
}
function updateAnimalGridPosition(c){
  const previousCell=animalCellIndex.get(c);
  if(previousCell===undefined)return;
  const nextCell=spatialCellIndex(c.x,c.y);
  if(previousCell===nextCell)return;
  const oldCell=animalGrid[previousCell],index=oldCell.indexOf(c);
  if(index>=0)oldCell.splice(index,1);
  animalGrid[nextCell].push(c);animalCellIndex.set(c,nextCell);
}
const plantsNear=(x,y,r)=>gridNear(grid,x,y,r),phytoplanktonNear=(x,y,r)=>gridNear(phytoGrid,x,y,r),zooplanktonNear=(x,y,r)=>gridNear(zooGrid,x,y,r);
const rocksNear=(x,y,r)=>gridNear(rockGrid,x,y,r),animalsNear=(x,y,r)=>gridNear(animalGrid,x,y,r);
function nearestPlant(c,filter){
  let best=null,bd=Infinity,fx=Math.cos(c.a),fy=Math.sin(c.a);
  const consider=p=>{
    if(p.dead||(filter&&!filter(p)))return;
    const dx=p.x-c.x,dy=p.y-c.y,d2=dx*dx+dy*dy;
    if(d2>=c.vision*c.vision||dx*fx+dy*fy<VISION_COS_HALF*Math.sqrt(d2))return;
    const distance=targetTravelCost(c,p);
    if(distance<bd){bd=distance;best=p}
  };
  for(const p of plantsNear(c.x,c.y,c.vision))consider(p);
  for(const p of phytoplanktonNear(c.x,c.y,c.vision))consider(p);
  return best;
}
function spawnBlood(c,scavenging=false){
  const scale=scavenging?0.75:1;
  const burst=scavenging?Math.max(3,Math.round(BLOOD_BURST*clamp(c.massKg/5,0.2,2)*0.75)):Math.max(3,Math.round(BLOOD_BURST*clamp(c.massKg/5,0.2,2)));
  if(bloodParticles.length>BLOOD_CAP-burst)bloodParticles.splice(0,bloodParticles.length-(BLOOD_CAP-burst));
  const spread=Math.max(0.2,c.massKg*0.8)*scale,centerHeight=scavenging?corpseCenterHeight(c):fishY(c)+c.h;
  for(let i=0;i<burst;i++){
    const a=Math.random()*Math.PI*2,r=spread*Math.sqrt(Math.random()),vertical=(Math.random()-0.5)*spread*0.65;
    bloodParticles.push({x:c.x-W/2+Math.cos(a)*r,y:centerHeight+vertical,z:c.y-H/2+Math.sin(a)*r,vx:(Math.random()-0.5)*0.45*scale,vy:(0.02+Math.random()*0.1)*scale,vz:(Math.random()-0.5)*0.45*scale,ageYears:0,lifespanYears:BLOOD_LIFESPAN_YEARS*scale*(0.8+Math.random()*0.4),visualRadius:1.5*Math.max(0.16,c.massKg*0.16)*(0.65+Math.random()*0.7)*scale,scavenging});
  }
}
function predatorMomentumForCorpse(predator,prey,vx,vy,vh){
  // Transfer at most all predator momentum while capping corpse launch speed.
  const momentumFraction=Math.min(1,PREDATION_CORPSE_SPEED_MULTIPLIER*prey.massKg/predator.massKg);
  const velocityScale=momentumFraction*predator.massKg/prey.massKg;
  return{vx:vx*velocityScale,vy:vy*velocityScale,vh:vh*velocityScale};
}
function corpseFromAnimal(c,groupSize=animalGroupSize(c),massKg=c.massKg,energyKcal=c.energyKcal,velocity=c.corpseVelocity,cause=c.cause){
  const corpseAnimal={...c,groupSize,massKg,corpseEnergyKcal:energyKcal,cause},corpseR=massKg/Math.max(1,groupSize)*0.8;
  const height=Math.max(seabedHeight(c.x,c.y),fishY({...c,massKg})+c.h-corpseR*0.45);
  const visualPose=captureCorpsePose(c,groupSize,{x:c.x-W/2,y:height+corpseR*0.45,z:c.y-H/2});
  return{x:c.x,y:c.y,height,massKg,a:c.a,groupSize,energyKcal,initialEnergyKcal:energyKcal,ageYears:0,ancestors:c.ancestors.slice(),deathSummary:animalDeathSummary(corpseAnimal),visualPose,vx:velocity?velocity.vx:0,vy:velocity?velocity.vy:0,vh:velocity?velocity.vh:0,dead:false};
}
function updateBlood(yearsElapsed){
  for(const p of bloodParticles){
    p.ageYears+=yearsElapsed;p.x+=p.vx*yearsElapsed;p.y=Math.max(0.8,p.y+p.vy*yearsElapsed);p.z+=p.vz*yearsElapsed;
    p.vy-=0.008*yearsElapsed;
  }
  bloodParticles=bloodParticles.filter(p=>p.ageYears<p.lifespanYears);
}
const eggRadiusForParent=parentMassKg=>0.1+parentMassKg*0.16;
const eggRemainingFraction=g=>g.energyInvestedKcal>0?clamp(g.energyKcal/g.energyInvestedKcal,0,1):0;
const eggHatchlingCount=g=>{
  const potentialHatchlings=Math.round(g.offspring*eggRemainingFraction(g));
  const minimumEnergyKcal=starvationThresholdKcal({massKg:g.maxMassKg*g.birthMassFraction,groupSize:1});
  // The starvation check kills at or below threshold, so exact-threshold hatchlings are not viable.
  const energySupportedHatchlings=Math.max(0,Math.ceil(g.energyKcal/minimumEnergyKcal)-1);
  return Math.min(potentialHatchlings,energySupportedHatchlings);
};
const eggRadius=g=>eggRadiusForParent(g.parentMassKg)*Math.pow(eggRemainingFraction(g),1/3);
const corpseRadius=k=>k.massKg/animalGroupSize(k)*0.8;
const eggCenterHeight=g=>g.height+eggRadius(g)*0.95;
const corpseCenterHeight=k=>k.height+corpseRadius(k)*0.45;
function targetCenterHeight(target){
  if(target.kind==='phyto'||target.kind==='zoo')return target.height;
  if(target.id!=null)return fishY(target)+target.h;
  if(target.energyInvestedKcal!=null)return eggCenterHeight(target);
  if(target.energyKcal!=null)return corpseCenterHeight(target);
  return(target.baseHeight||0)+3.75;
}
const targetDistanceSq=(c,target)=>{
  const dx=target.x-c.x,dy=target.y-c.y,dh=targetCenterHeight(target)-fishY(c)-c.h;
  return dx*dx+dy*dy+dh*dh;
};
function targetTravelCost(c,target){
  const distance=Math.sqrt(targetDistanceSq(c,target));
  if(target.kind!=='phyto'&&target.kind!=='zoo')return distance;
  const seabedCenter=Math.max(fishY(c),seabedHeight(target.x,target.y)+animalVerticalRadius(c));
  return distance+Math.max(0,targetCenterHeight(target)-seabedCenter);
}
function swimHeight(c,target){
  const targetCenter=target?targetCenterHeight(target):fishY(c);
  const targetHeight=targetCenter-fishY(c);
  const memberMass=animalMemberMassKg(c),bodyRadius=animalBodyRadius(c),verticalRadius=animalVerticalRadius(c);
  const lookAhead=Math.min(36,Math.max(18,memberMass*3)),targetDistance=target?Math.hypot(target.x-c.x,target.y-c.y):lookAhead;
  const limit=Math.min(lookAhead,targetDistance-2);
  if(limit<=0)return clamp(targetHeight,0,MAX_SWIM_HEIGHT);
  const fx=Math.cos(c.a),fy=Math.sin(c.a);
  let height=targetHeight;
  for(const p of plantsNear(c.x,c.y,lookAhead)){
    if(p===target||p.dead)continue;
    const dx=p.x-c.x,dy=p.y-c.y,forward=dx*fx+dy*fy,side=Math.abs(-dx*fy+dy*fx);
    const radius=bodyRadius+seaweedCollisionRadius(p)+3;
    if(forward>-radius&&forward<limit&&side<radius)height=Math.max(height,7.5+verticalRadius-fishY(c)+(p.baseHeight||0));
  }
  for(const r of rocksNear(c.x,c.y,lookAhead+MAX_ROCK_RADIUS)){
    const dx=r.x-c.x,dy=r.y-c.y,forward=dx*fx+dy*fy,side=Math.abs(-dx*fy+dy*fx);
    const radius=Math.max(r.rx,r.rz)+bodyRadius;
    if(forward>-radius&&forward<limit+radius&&side<radius){
      const co=Math.cos(r.a),si=Math.sin(r.a),lx=(co*dx-si*dy)/r.rx,lz=(si*dx+co*dy)/r.rz,d2=lx*lx+lz*lz;
      if(d2<1)height=Math.max(height,r.h*Math.sqrt(1-d2)+verticalRadius-fishY(c));
    }
  }
  for(const o of animalsNear(c.x,c.y,(memberMass+maxAnimalMemberMassKg)*0.8)){
    if(o===c||o===target||o.dead)continue;
    const dx=o.x-c.x,dy=o.y-c.y,forward=dx*fx+dy*fy,side=Math.abs(-dx*fy+dy*fx);
    const radius=bodyRadius+animalBodyRadius(o);
    if(forward>-radius&&forward<limit&&side<radius)height=Math.max(height,fishY(o)+o.h+animalVerticalRadius(o)+1.2-fishY(c)+verticalRadius);
  }
  return clamp(height,0,MAX_SWIM_HEIGHT);
}
function rockAvoidanceHeading(c,heading,target){
  const look=target?Math.min(160,Math.max(30,Math.hypot(target.x-c.x,target.y-c.y))):48,fx=Math.cos(heading),fy=Math.sin(heading);
  let nearestForward=Infinity,avoidHeading=heading;
  for(const r of rocksNear(c.x,c.y,look+MAX_ROCK_RADIUS)){
    const dx=r.x-c.x,dy=r.y-c.y,forward=dx*fx+dy*fy,lateral=-dx*fy+dy*fx,radius=Math.max(r.rx,r.rz)+animalBodyRadius(c);
    if(forward< -radius||forward>look+radius||Math.abs(lateral)>radius)continue;
    const along=clamp(forward,0,look),px=c.x+fx*along-r.x,py=c.y+fy*along-r.y,co=Math.cos(r.a),si=Math.sin(r.a);
    const lx=(co*px-si*py)/r.rx,lz=(si*px+co*py)/r.rz,d2=lx*lx+lz*lz;
    if(d2>=1||r.h*Math.sqrt(1-d2)+animalVerticalRadius(c)<=fishY(c)+MAX_SWIM_HEIGHT)continue;
    const distance=Math.hypot(dx,dy),centerAngle=Math.atan2(dy,dx);
    const side= lateral>0?-1:lateral<0?1:(c.id%2?1:-1);
    const detour=distance<radius?Math.atan2(-dy,-dx):centerAngle+side*Math.acos(clamp(radius/distance,0,1));
    const priority=Math.max(0,forward);
    if(priority<nearestForward){nearestForward=priority;avoidHeading=detour}
  }
  return avoidHeading;
}
function step(yearsElapsed){
  const m=+$('mut').value;
  simulationVisualRevision++;simulationYears+=yearsElapsed;buildGrid();updateBlood(yearsElapsed);
  // ---------- plant and plankton production ----------
  // Plants gain mass using energy from sunlight, an external energy source.
  // Their growth is not powered by stored energy from the simulated animals.
  // Seaweed grows by fractional massKg. It spreads only when a plant is
  // sufficiently mature and only if the destination has room for another plant.
  // plants seed their neighbours; random spawns only when nearly extinct
  const np=plants.length,nphy=phytoplankton.length,nzoo=zooplankton.length,fg=+$('food').value;
  for(const q of plants)q.massKg=Math.min(q.maxMassKg,q.massKg+0.01*PLANT_GROWTH_SCALE*yearsElapsed);
  for(let i=0;i<np;i++)if(plants[i].massKg>0.5&&Math.random()<0.006*PLANT_GROWTH_SCALE*fg*yearsElapsed){
    const p=plants[i],an=Math.random()*6.28,d=8+Math.random()*400;
    const nx=clamp(p.x+Math.cos(an)*d,0,W),ny=clamp(p.y+Math.sin(an)*d,0,H);
    if(!plantsNear(nx,ny,8).some(o=>(o.x-nx)**2+(o.y-ny)**2<64)){const child=makeSeaweed(nx,ny,0.15);if(child)plants.push(child)}
  }
  if(np<6&&Math.random()<0.03*PLANT_GROWTH_SCALE*yearsElapsed){const child=makeSeaweed(Math.random()*W,Math.random()*H,0.3);if(child)plants.push(child)}
  for(const p of phytoplankton){
    // Phytoplankton grows toward its full cloud mass. Feeding zooplankton or
    // fish removes mass, so these values may be lower than PLANKTON_MAX_MASS_KG.
    p.massKg=Math.min(PLANKTON_MAX_MASS_KG,p.massKg+0.01*PLANT_GROWTH_SCALE*fg*yearsElapsed);
    driftPlankton(p,yearsElapsed);
  }
  for(const p of zooplankton){
    driftPlankton(p,yearsElapsed);
  }
  for(let i=0;i<nphy;i++)if(phytoplankton[i].massKg>PLANKTON_MAX_MASS_KG*0.7&&Math.random()<0.002*PLANT_GROWTH_SCALE*fg*yearsElapsed){
    const p=phytoplankton[i],a=Math.random()*6.28,d=24+Math.random()*56;
    const nx=clamp(p.x+Math.cos(a)*d,0,W),ny=clamp(p.y+Math.sin(a)*d,0,H);
    const nh=clamp(p.height+(Math.random()-0.5)*8,PLANKTON_MIN_HEIGHT_METERS,PLANKTON_MAX_HEIGHT_METERS);
    if(!phytoplanktonNear(nx,ny,28).some(o=>(o.x-nx)**2+(o.y-ny)**2<28**2&&Math.abs(o.height-nh)<12))phytoplankton.push(makePhytoplankton(nx,ny,nh,PLANKTON_MAX_MASS_KG*0.1));
  }
  if(nphy<4&&Math.random()<0.015*PLANT_GROWTH_SCALE*fg*yearsElapsed)phytoplankton.push(makePhytoplankton(Math.random()*W,Math.random()*H,randomPlanktonHeight(),PLANKTON_MAX_MASS_KG*0.1));
  if(nzoo<4&&Math.random()<0.015*PLANT_GROWTH_SCALE*fg*yearsElapsed)zooplankton.push(makeZooplankton(Math.random()*W,Math.random()*H,randomPlanktonHeight(),PLANKTON_MAX_MASS_KG*0.1));
  buildGrid();buildAnimalGrid();
  // ---------- animal update ----------
  // `born` collects hatchlings until the loop finishes, preventing new
  // hatchlings from being processed as adults in their birth year.
  const born=[],pendingCorpses=[],targeters=new Map();
  for(const hunter of cs)if(!hunter.dead&&hunter.target&&!hunter.target.dead){
    let group=targeters.get(hunter.target);
    if(!group){group=[];targeters.set(hunter.target,group)}
    group.push(hunter);
  }
  for(const c of cs){
    if(c.dead)continue;
    let energyUsedKcal=0,growthEnergyUsedKcal=0,basalEnergyUsedKcal=0,movementEnergyUsedKcal=0,visionEnergyUsedKcal=0,agilityEnergyUsedKcal=0,eggInvestmentEnergyUsedKcal=0;
    c.currentEnergyUsageKcalPerYear=0;
    c.currentEnergyUsageBreakdownKcalPerYear={};
    c.ageYears+=yearsElapsed;c.feedingCooldownYears-=yearsElapsed;
    if(c.ageYears>=c.lifespanYears){c.dead=true;c.cause='old age';continue}
    if(c.massKg<c.maxMassKg){
      // hatchlings grow toward their genetic maximum size, which costs energy
      const reserve=STARVATION_FRACTION*energyReserveKcal(c),growthCostKcalPerKg=growthEnergyKcalPerKg(c);
      const affordableGrowth=Math.max(0,(c.energyKcal-reserve)/(growthCostKcalPerKg+STARVATION_FRACTION*ENERGY_PER_KG_KCAL));
      const gr=Math.min(c.maxMassKg-c.massKg,c.maxMassKg*0.65/GROWTH_YEARS*yearsElapsed,affordableGrowth);
      if(gr>0){const growthCostKcal=gr*growthCostKcalPerKg;c.massKg=c.maxMassKg-c.massKg-gr<1e-6?c.maxMassKg:c.massKg+gr;c.energyKcal-=growthCostKcal;energyUsedKcal+=growthCostKcal;growthEnergyUsedKcal+=growthCostKcal}
    }
    // Animals rest at full capacity and resume foraging below 90% of that capacity.
    const thc=energyReserveKcal(c),energyCap=maxEnergyKcal(c);
    if(c.energyKcal>=energyCap*1)c.idle=true;else if(c.energyKcal<energyCap*0.85)c.idle=false;
    const idle=c.idle;
    // Hunger changes the minimum acceptable prey type. A starving grazer
    // accepts carcasses and eggs before it accepts progressively more risky
    // live prey. This is a behavior threshold, not a change in real massKg.
    // starvation lowers the diet needed to eat meat; eggs and corpses need less than live prey
    const hg=hungerFraction(c),mt=Math.max(0,1-1.5*hg);
    const tCh=FOOD_DIET_THRESHOLDS.livePrey*mt,tKill=FOOD_DIET_THRESHOLDS.zooplankton*mt,tEgg=FOOD_DIET_THRESHOLDS.egg*mt,tCor=FOOD_DIET_THRESHOLDS.corpse*mt;
    const eff=foodEfficiency(c,hg);
    let t=null;
    // Food targeting is held for 30 years in normal foraging. This prevents a
    // animal from changing targets every frame solely because another item
    // became slightly closer. If idle, it gives up the target and rests.
    if(idle){c.foodTarget=null;c.foodLock=0}
    else if(c.foodLock>0&&(!c.foodTarget||validFoodTarget(c,c.foodTarget,hg,eff,tCh,tKill,tEgg,tCor))){
      t=c.foodTarget;c.foodLock=Math.max(0,c.foodLock-yearsElapsed);
    }else{
      if(c.diet>=tCh){
        t=nearestAnimal(c,o=>animalMemberMassKg(o)*1.15<c.massKg&&!o.ancestors.includes(c.id)&&foodWorthwhile(c,animalGroupBiteEnergyKcal(c,o)*eff,hg));
        const te=nearest(c,eggs,o=>!o.ancestors.includes(c.id)&&foodWorthwhile(c,eggBiteEnergyKcal(o)*eff,hg));
        if(te&&(!t||targetTravelCost(c,te)<targetTravelCost(c,t)))t=te;
      }
      if(c.diet>=tKill){
        const tz=nearestZooplankton(c,p=>foodWorthwhile(c,zooplanktonBiteEnergy(p,eff),hg));
        if(tz&&(!t||targetTravelCost(c,tz)<targetTravelCost(c,t)))t=tz;
      }
      if(c.diet>=tEgg){
        const te2=nearest(c,eggs,o=>!o.ancestors.includes(c.id)&&foodWorthwhile(c,eggBiteEnergyKcal(o)*eff,hg));
        if(te2&&(!t||targetTravelCost(c,te2)<targetTravelCost(c,t)))t=te2;
      }
      if(c.diet>=tCor){
        const tk=nearest(c,corpses,k=>k.energyKcal>0&&!k.ancestors.includes(c.id)&&foodWorthwhile(c,Math.min(k.energyKcal,CORPSE_BITE_MAX_KCAL)*eff,hg));
        if(tk&&(!t||targetTravelCost(c,tk)<targetTravelCost(c,t)))t=tk;
      }
      if(!t&&c.diet<0.95)t=nearestPlant(c,p=>foodWorthwhile(c,plantBiteEnergy(c,p),hg));
      c.foodTarget=t;c.foodLock=FOOD_TARGET_LOCK_YEARS;
    }
    let targetA=t?Math.atan2(t.y-c.y,t.x-c.x):c.a+(Math.random()-0.5)*0.5*yearsElapsed;
    const threat=nearest(c,targeters.get(c)||[]),simRate=Math.max(0.02,+$('spd').value);
    if(threat){
      if(c.fleeing<=0){
        if(c.fleeDelay<=0)c.fleeDelay=FLEE_DELAY_YEARS*simRate;
        c.fleeDelay-=yearsElapsed;
        if(c.fleeDelay<=0){c.fleeing=FLEE_MEMORY_YEARS*simRate;c.fleeCourseTimer=0}
      }
      if(c.fleeing>0)c.fleeing=FLEE_MEMORY_YEARS*simRate;
    }else{
      c.fleeDelay=0;c.fleeing=Math.max(0,c.fleeing-yearsElapsed);
    }
    const fleeing=c.fleeing>0;
    if(fleeing){
      c.fleeCourseTimer-=yearsElapsed;
      if(c.fleeCourseTimer<=0){
        const away=threat?Math.atan2(c.y-threat.y,c.x-threat.x):c.fleeAngle;
        c.fleeAngle=away+(Math.random()-0.5)*(threat?0.65:1.0);
        c.fleeCourseTimer=(0.6+Math.random()*1.1)*simRate;
      }
      targetA=c.fleeAngle;t=null;
    }
    c.alert=fleeing?1:0;c.target=t;
    targetA=rockAvoidanceHeading(c,targetA,t);
    const turnLimit=maxTurnRate(c)*yearsElapsed;
    c.a=turnToward(c.a,targetA,turnLimit);
    const targetH=idle&&!fleeing?c.h:swimHeight(c,t);
    // Heading and pitch both turn at the animal's agility-limited rate. Pitch
    // controls vertical motion while seabed clearance still limits movement.
    // low energyKcal: energy-saving mode slows movement by up to 90%
    const saver=0.1+0.9*(1-hg);
    const spd=((idle&&!fleeing)?c.speed*0.25:c.speed)*saver;
    const heightDelta=targetH-c.h,horizontalDistance=t?Math.hypot(t.x-c.x,t.y-c.y):36;
    const targetPitch=Math.atan2(heightDelta,horizontalDistance);
    c.pitch=turnToward(c.pitch,targetPitch,turnLimit);
    const desiredVspd=spd*Math.sin(c.pitch),oldX=c.x,oldY=c.y,oldH=c.h;
    c.h=clamp(c.h+clamp(desiredVspd*yearsElapsed,-spd*yearsElapsed,spd*yearsElapsed),0,MAX_SWIM_HEIGHT);
    const vspd=(c.h-oldH)/yearsElapsed,hspd=Math.sqrt(Math.max(0,spd*spd-vspd*vspd));
    const nx=clamp(c.x+Math.cos(c.a)*hspd*yearsElapsed,0,W),ny=clamp(c.y+Math.sin(c.a)*hspd*yearsElapsed,0,H);
    const floorBefore=seabedHeight(oldX,oldY),floorNext=seabedHeight(nx,ny),fishBottom=fishY(c)+c.h-animalVerticalRadius(c);
    if(floorNext<=fishBottom||(floorBefore>fishBottom&&floorNext<=floorBefore)){c.x=nx;c.y=ny}
    updateAnimalGridPosition(c);
    const actualHspd=Math.hypot(c.x-oldX,c.y-oldY)/yearsElapsed;
    c.pitch=Math.atan2(vspd,actualHspd);
    const moveSpeed=Math.hypot(actualHspd,vspd);
    // Every maintenance and movement cost is subtracted from stored energy.
    // No cost function here should return or fabricate energy.
    const scaleEfficiency=massScaleEfficiency(c);
    const scaleInefficiency=massScaleInefficiency(c);
    // Basal, vision, movement, and gestation investment have efficiencies of scale
    // Agility has inefficiencies of scale
    // Actual speed preserves idle/starvation savings; power scaling makes fast movement disproportionately costly.
    const basalCostKcalPerYear=scaleEfficiency/10*ENERGY_USE_SCALE;
    const movementCostKcalPerYear=MOVEMENT_COST_AT_DEFAULT_SPEED_KCAL_PER_YEAR*Math.pow(moveSpeed/DEFAULTS.speed,1.1)*scaleEfficiency*ENERGY_USE_SCALE;
    const visionCostKcalPerYear=c.vision*VISION_COST*scaleEfficiency*ENERGY_USE_SCALE;
    const agilityCostKcalPerYear=c.agility*AGILITY_COST*scaleInefficiency*ENERGY_USE_SCALE;
    const maintenanceCostKcalPerYear=basalCostKcalPerYear+movementCostKcalPerYear+visionCostKcalPerYear+agilityCostKcalPerYear;
    const requestedMaintenanceKcal=maintenanceCostKcalPerYear*yearsElapsed,maintenanceUseFraction=requestedMaintenanceKcal?Math.min(1,Math.max(0,c.energyKcal-starvationThresholdKcal(c))/requestedMaintenanceKcal):0;
    basalEnergyUsedKcal+=basalCostKcalPerYear*yearsElapsed*maintenanceUseFraction;
    movementEnergyUsedKcal+=movementCostKcalPerYear*yearsElapsed*maintenanceUseFraction;
    visionEnergyUsedKcal+=visionCostKcalPerYear*yearsElapsed*maintenanceUseFraction;
    agilityEnergyUsedKcal+=agilityCostKcalPerYear*yearsElapsed*maintenanceUseFraction;
    c.energyKcal-=requestedMaintenanceKcal*maintenanceUseFraction;energyUsedKcal+=requestedMaintenanceKcal*maintenanceUseFraction;
    if(!idle)for(const p of plantsNear(c.x,c.y,SEAWEED_INTERACTION_DISTANCE_METERS)){
      if(p.dead)continue;
      const dx=p.x-c.x,dy=p.y-c.y;
      const base=p.baseHeight||0,fishBottom=fishY(c)+c.h-animalVerticalRadius(c),fishTop=fishY(c)+c.h+animalVerticalRadius(c);
      if(dx*dx+dy*dy<SEAWEED_INTERACTION_DISTANCE_METERS**2&&fishBottom<=base+7.5&&fishTop>=base){
        // one bite at a time: smaller plants give less energy per bite
        if(c.feedingCooldownYears<=0&&c.diet<0.95){
          const bite=resourceBiteMassKg(p);
          const gain=plantBiteEnergy(c,p);
          // One bite removes plant massKg and transfers a matching, bounded
          // fraction as stored animal energy. Diet efficiency acts as digestion loss.
          if(!foodWorthwhile(c,gain,hg))continue;
          c.energyKcal+=gain;c.meals++;c.feedingCooldownYears=10;p.massKg-=bite;
          if(p.massKg<0.04){p.dead=true;p.cause='eaten'}
        }
        break;
      }
    }
    if(!idle&&c.feedingCooldownYears<=0&&c.diet<0.95)for(const p of phytoplanktonNear(c.x,c.y,animalBodyRadius(c)+PLANKTON_INTERACTION_RADIUS_METERS)){
      if(p.dead||p.massKg<=0)continue;
      const dx=p.x-c.x,dy=p.y-c.y,dh=fishY(c)+c.h-p.height,reach=animalBodyRadius(c)+PLANKTON_INTERACTION_RADIUS_METERS;
      const bite=resourceBiteMassKg(p),gain=plantBiteEnergy(c,p);
      if(!foodWorthwhile(c,gain,hg))continue;
      if(dx*dx+dy*dy+dh*dh<reach*reach){
        c.energyKcal+=gain;c.meals++;c.feedingCooldownYears=10;p.massKg-=bite;
        if(p.massKg<PLANKTON_BITE_MASS_KG){p.dead=true;p.cause='eaten'}
        break;
      }
    }
    if(!idle&&c.feedingCooldownYears<=0&&c.diet>=tKill)for(const p of zooplanktonNear(c.x,c.y,animalBodyRadius(c)+PLANKTON_INTERACTION_RADIUS_METERS)){
      if(p.dead||p.massKg<=0)continue;
      const dx=p.x-c.x,dy=p.y-c.y,dh=fishY(c)+c.h-p.height,reach=animalBodyRadius(c)+PLANKTON_INTERACTION_RADIUS_METERS;
      const bite=resourceBiteMassKg(p),gain=zooplanktonBiteEnergy(p,eff);
      if(!foodWorthwhile(c,gain,hg))continue;
      if(dx*dx+dy*dy+dh*dh<reach*reach){
        c.energyKcal+=gain;c.meals++;c.feedingCooldownYears=10;p.massKg-=bite;
        if(p.massKg<PLANKTON_BITE_MASS_KG){p.dead=true;p.cause='eaten'}
        break;
      }
    }
    if(!idle&&c.diet>=tKill)for(const o of animalsNear(c.x,c.y,Math.sqrt(0.85)*(animalMemberMassKg(c)+maxAnimalMemberMassKg))){
      const eatenCount=animalGroupBiteCount(c,o),preyCount=animalGroupSize(o),memberMass=animalMemberMassKg(o),memberMaxMass=animalMemberMaxMassKg(o),eatenMass=memberMass*eatenCount,eatenEnergy=o.energyKcal*eatenCount/preyCount;
      if(o===c||o.dead||memberMass*1.15>=c.massKg||o.ancestors.includes(c.id)||!foodWorthwhile(c,eatenEnergy*eff,hg))continue;
      const dx=o.x-c.x,dy=o.y-c.y;
      const dh=fishY(c)+c.h-fishY(o)-o.h;
      if(dx*dx+dy*dy+dh*dh<(animalMemberMassKg(c)+memberMass)**2*0.85){
        const preyBite={...o,massKg:eatenMass,h:o.h},velocity=predatorMomentumForCorpse(c,preyBite,(c.x-oldX)/yearsElapsed,(c.y-oldY)/yearsElapsed,vspd);
        if(eatenCount>=preyCount){o.dead=true;o.cause='predation';o.corpseVelocity=velocity}
        else{
          if(corpses.length+pendingCorpses.length<390)pendingCorpses.push(corpseFromAnimal(o,eatenCount,eatenMass,eatenEnergy,velocity,'predation'));
          const eatenFraction=eatenCount/preyCount;
          o.groupSize-=eatenCount;o.massKg-=eatenMass;o.maxMassKg-=memberMaxMass*eatenCount;o.energyKcal-=eatenEnergy;o.eggInvestmentKcal*=1-eatenFraction;
        }
        spawnBlood(preyBite);c.meals++;break;
      }
    }
    if(!idle&&c.diet>=tEgg&&c.feedingCooldownYears<=0)for(const g of eggs){
      if(g.dead||g.ancestors.includes(c.id)||!foodWorthwhile(c,eggBiteEnergyKcal(g)*eff,hg))continue;
      // Eating an egg consumes 20% of its remaining cluster energy per bite.
      // The egg loses exactly the transferred amount; digestion efficiency may
      // retain less as animal energy, never more.
      const dx=g.x-c.x,dy=g.y-c.y,dh=fishY(c)+c.h-eggCenterHeight(g),reach=animalBodyRadius(c)+eggRadius(g)+2;
      if(dx*dx+dy*dy+dh*dh<reach*reach){
        const take=eggBiteEnergyKcal(g);
        g.energyKcal=Math.max(0,g.energyKcal-take);c.energyKcal+=take*eff;c.meals++;c.feedingCooldownYears=10;
        if(g.energyKcal<=0){g.dead=true;g.cause='eaten'}
        break;
      }
    }
    if(!idle&&c.diet>=tCor&&c.feedingCooldownYears<=0)for(const k of corpses){
      // scavenge a corpse bite by bite; meat is energy-dense
      if(k.dead||k.energyKcal<=0||k.ancestors.includes(c.id)||!foodWorthwhile(c,Math.min(k.energyKcal,CORPSE_BITE_MAX_KCAL)*eff,hg))continue;
      const dx=k.x-c.x,dy=k.y-c.y,dh=fishY(c)+c.h-corpseCenterHeight(k),rr=animalBodyRadius(c)+corpseRadius(k)+2;
      if(dx*dx+dy*dy+dh*dh<rr*rr){
        const take=Math.min(k.energyKcal,CORPSE_BITE_MAX_KCAL);
        // A corpse loses the taken energy. The scavenger receives at most that
        // amount times a diet-dependent efficiency, so there is no x2 bonus.
        k.energyKcal-=take;c.energyKcal+=take*eff;c.meals++;c.feedingCooldownYears=10;spawnBlood(k,true);
        if(k.energyKcal<=0.5){k.dead=true;k.cause='consumed'}
        break;
      }
    }
    if(c.energyKcal<=starvationThresholdKcal(c)){c.dead=true;c.cause='starvation'}
    if(!c.dead){
      c.energyKcal=Math.min(c.energyKcal,maxEnergyKcal(c));
      // The animal cannot exceed its energy capacity. Extra eaten energy is
      // clamped rather than silently converted into additional egg investment.
      if(c.gestationYearsElapsed<0&&c.massKg>=c.maxMassKg*0.75&&c.energyKcal>starvationThresholdKcal(c))c.gestationYearsElapsed=0;
      if(c.gestationYearsElapsed>=0){
        const duration=gestationDuration(c.birthMassFraction,c.gestationYears),gestationYears=Math.min(yearsElapsed,Math.max(0,duration-c.gestationYearsElapsed));
        const investment=Math.min(eggInvestmentRateKcalPerYear(c)*gestationYears,Math.max(0,c.energyKcal-starvationThresholdKcal(c)));
        c.energyKcal-=investment;c.eggInvestmentKcal+=investment;energyUsedKcal+=investment;eggInvestmentEnergyUsedKcal+=investment;
        c.gestationYearsElapsed=Math.min(duration,c.gestationYearsElapsed+yearsElapsed);
        if(c.gestationYearsElapsed>=duration&&eggs.length<250){
          const j=()=>1+(Math.random()*2-1)*m;
          const eggInvestmentKcal=c.eggInvestmentKcal,parentMassKg=animalMemberMaxMassKg(c),eggR=eggRadiusForParent(parentMassKg),offspring=animalGroupSize(c)*samplePoisson(c.averageEggs),averageEggs=mutateAverageEggs(c.averageEggs,m),offspringGestationYears=mutateGestationYears(c.gestationYears,m),birthMassFraction=clamp(c.birthMassFraction*j(),...R.birthMassFraction);
          eggs.push({x:c.x,y:c.y,height:Math.max(seabedHeight(c.x,c.y),fishY(c)+c.h-eggR*0.95),ageYears:0,energyInvestedKcal:eggInvestmentKcal,energyKcal:eggInvestmentKcal,parentMassKg,offspring,speed:clamp(c.speed*j(),...R.speed),maxMassKg:clamp(animalMemberMaxMassKg(c)*j(),...R.massKg),diet:clamp(c.diet+(Math.random()*2-1)*m,0,1),vision:clamp(c.vision*j(),...R.vision),agility:clamp(c.agility*j(),...R.agility),birthMassFraction,averageEggs,gestationYears:offspringGestationYears,gen:c.gen+1,ancestors:[...c.ancestors,c.id],parentAnimal:c,parentSpeciesId:c.speciesId,u:Math.random()*100,dead:false});
          c.eggInvestmentKcal=0;c.gestationYearsElapsed=-1;c.kids++;
        }
      }
      c.currentEnergyUsageKcalPerYear=energyUsedKcal/yearsElapsed;
      c.currentEnergyUsageBreakdownKcalPerYear={
        basal:basalEnergyUsedKcal/yearsElapsed,
        movement:movementEnergyUsedKcal/yearsElapsed,
        vision:visionEnergyUsedKcal/yearsElapsed,
        agility:agilityEnergyUsedKcal/yearsElapsed,
        growth:growthEnergyUsedKcal/yearsElapsed,
        eggInvestment:eggInvestmentEnergyUsedKcal/yearsElapsed
      };
    }
  }
  for(const corpse of pendingCorpses)if(corpses.length<390)corpses.push(corpse);
  for(let i=0;i<nzoo;i++){
    const z=zooplankton[i];
    // Zooplankton converts phytoplankton mass directly into its own mass.
    // The feeding step removes the same bite mass from the phytoplankton cloud.
    if(z.dead)continue;
    let fed=false;
    if(z.massKg<PLANKTON_MAX_MASS_KG)for(const p of phytoplanktonNear(z.x,z.y,PLANKTON_INTERACTION_RADIUS_METERS)){
      if(p.dead||p.massKg<=0)continue;
      const dx=p.x-z.x,dy=p.y-z.y,dh=p.height-z.height;
      if(dx*dx+dy*dy+dh*dh>=PLANKTON_INTERACTION_RADIUS_METERS*PLANKTON_INTERACTION_RADIUS_METERS)continue;
      const bite=Math.min(resourceBiteMassKg(p),PLANKTON_MAX_MASS_KG-z.massKg)*0.1;
      p.massKg-=bite;z.massKg+=bite;fed=true;
      if(p.massKg<PLANKTON_BITE_MASS_KG){p.dead=true;p.cause='consumed'}
      break;
    }
    if(!fed)z.massKg=Math.max(0,z.massKg-ZOOPLANKTON_DECAY_KG_PER_YEAR*yearsElapsed);
    if(z.massKg<=0){z.dead=true;z.cause='starved';continue}
    if(z.massKg>=PLANKTON_MAX_MASS_KG-1e-8){
      const half=z.massKg/2,angle=Math.random()*6.28,offset=PLANKTON_INTERACTION_RADIUS_METERS*1.5;
      z.massKg=half;
      zooplankton.push(makeZooplankton(clamp(z.x+Math.cos(angle)*offset,0,W),clamp(z.y+Math.sin(angle)*offset,0,H),z.height,half));
    }
  }
  for(const g of eggs){
    if(g.dead)continue;
    g.ageYears+=yearsElapsed;g.height=Math.max(seabedHeight(g.x,g.y),g.height-EGG_SINK_METERS_PER_YEAR*yearsElapsed);
    if(g.ageYears>=hatchDuration(g.birthMassFraction)){
      const hatchlings=eggHatchlingCount(g),energyKcalPerHatchling=hatchlings?g.energyKcal/hatchlings:0;
      // Egg energy is divided among hatchlings, never duplicated. Predation can
      // reduce the cluster energy before hatching, so fewer successful offspring
      // survive and the remaining energy is distributed across those survivors.
      g.dead=true;g.cause=hatchlings?'hatched':'failed to hatch';
      if(g.parentAnimal)g.parentAnimal.offspringHatched+=hatchlings;
      for(const groupSize of (hatchlings?hatchGroupCounts(hatchlings,g.maxMassKg*g.birthMassFraction):[])){
        const groupMaxMassKg=g.maxMassKg*groupSize,group=mk(g.x,g.y,energyKcalPerHatchling*groupSize,g.speed,groupMaxMassKg,g.diet,g.vision,g.agility,g.birthMassFraction,g.gen,true,g.ancestors,g.averageEggs,g.gestationYears);
        group.groupSize=groupSize;classifySpecies(group,g.parentSpeciesId);
        group.h=Math.max(0,eggCenterHeight(g)-fishY(group),seabedHeight(g.x,g.y)+animalVerticalRadius(group)-fishY(group));born.push(group);
      }
    }
  }
  eggs=eggs.filter(g=>!g.dead);
  plants=plants.filter(p=>!p.dead);
  phytoplankton=phytoplankton.filter(p=>!p.dead);
  zooplankton=zooplankton.filter(p=>!p.dead);
  // The dead leave corpses holding their stored energy, but the stored energy
  // is not multiplied. Starved animals therefore leave whatever positive
  // reserve they had at the moment of death, and no new energy is invented.
  for(const c of cs)if(c.dead){
    const en=Math.max(0,c.energyKcal);c.corpseEnergyKcal=en;
    if(corpses.length<390)corpses.push(corpseFromAnimal(c,animalGroupSize(c),c.massKg,en,c.corpseVelocity));
  }
  const corpseMomentumDamping=Math.exp(-CORPSE_MOMENTUM_DRAG_PER_YEAR*yearsElapsed);
  for(const k of corpses){
    k.ageYears+=yearsElapsed;
    k.x=clamp(k.x+k.vx*yearsElapsed,0,W);k.y=clamp(k.y+k.vy*yearsElapsed,0,H);
    k.height=Math.max(seabedHeight(k.x,k.y),k.height+(k.vh-CORPSE_SINK_METERS_PER_YEAR)*yearsElapsed);
    k.vx*=corpseMomentumDamping;k.vy*=corpseMomentumDamping;k.vh*=corpseMomentumDamping;
    k.energyKcal=Math.max(0,k.energyKcal-k.initialEnergyKcal*yearsElapsed/CORPSE_DECAY_YEARS);
    if(k.ageYears>=CORPSE_DECAY_YEARS){k.dead=true;k.cause='decayed'}
  }
  corpses=corpses.filter(k=>!k.dead);
  cs=splitOversizedAnimalGroups(cs.filter(c=>!c.dead).concat(born));
  collide();
  historySampleElapsedYears+=yearsElapsed;
  while(historySampleElapsedYears>=HISTORY_SAMPLE_INTERVAL_YEARS){
    historySampleElapsedYears-=HISTORY_SAMPLE_INTERVAL_YEARS;
    hist.push(historySnapshot());
    while(hist.length&&hist[0].year<simulationYears-HISTORY_MAX_YEARS)hist.shift();
  }
  if(!cs.length)$('msg').textContent='Extinct. Press Reset to try again.';
}
// animals are solid: overlapping pairs are pushed apart, the lighter one moves more
function collide(){
  const candidateIndices=[];
  for(let pass=0;pass<3;pass++){
    buildAnimalGrid();
    let changed=false;
    for(let i=0;i<cs.length;i++){
      const a=cs[i];candidateIndices.length=0;
      for(const b of animalsNear(a.x,a.y,animalBodyRadius(a)+maxAnimalMemberMassKg*0.8)){
        const j=animalIndex.get(b);
        if(j>i)candidateIndices.push(j);
      }
      candidateIndices.sort((a,b)=>a-b);
      for(const j of candidateIndices){
        const b=cs[j],dx=b.x-a.x,dy=b.y-a.y,min=animalBodyRadius(a)+animalBodyRadius(b);
        if(Math.abs(fishY(a)+a.h-fishY(b)-b.h)>animalVerticalRadius(a)+animalVerticalRadius(b))continue;
        if(Math.abs(dx)>min||Math.abs(dy)>min)continue;
        const d2=dx*dx+dy*dy;if(d2>=min*min)continue;
        let d=Math.sqrt(d2),nx,ny;
        if(d<0.001){const t=Math.random()*6.28;nx=Math.cos(t);ny=Math.sin(t);d=0}else{nx=dx/d;ny=dy/d}
        const over=min-d,ma=animalMemberMassKg(a)**2,mb=animalMemberMassKg(b)**2,tot=ma+mb;
        a.x-=nx*over*mb/tot;a.y-=ny*over*mb/tot;b.x+=nx*over*ma/tot;b.y+=ny*over*ma/tot;
        updateAnimalGridPosition(a);updateAnimalGridPosition(b);changed=true;
      }
    }
    if(!changed)break;
  }
  for(const c of cs){
    const fishBottom=fishY(c)+c.h-animalVerticalRadius(c),fishTop=fishY(c)+c.h+animalVerticalRadius(c);
    // plants are solid: animals are pushed out of them
    const cr=animalBodyRadius(c);
    for(const p of plantsNear(c.x,c.y,cr+4.5)){
      if(p.dead)continue;
      const base=p.baseHeight||0;
      if(fishBottom>base+7.5||fishTop<base)continue;
      const dx=c.x-p.x,dy=c.y-p.y,min=cr+seaweedCollisionRadius(p);
      if(Math.abs(dx)>min||Math.abs(dy)>min)continue;
      const d2=dx*dx+dy*dy;if(d2>=min*min)continue;
      const d=Math.sqrt(d2)||0.001,ov=min-d;
      c.x+=dx/d*ov;c.y+=dy/d*ov;
    }
    c.x=clamp(c.x,0,W);c.y=clamp(c.y,0,H);
  }
}
function avg(){
  let n=0;
  let sumSpeed=0,sumAdultMassKg=0,sumDiet=0,sumVision=0,sumAgility=0,sumBirthSize=0,sumAverageEggs=0,sumGestationYears=0,maxGeneration=0;
  for(const c of cs){
    const members=animalGroupSize(c);
    n+=members;
    sumSpeed+=c.speed*members;
    sumAdultMassKg+=animalMemberMaxMassKg(c)*members;
    sumDiet+=c.diet*members;
    sumVision+=c.vision*members;
    sumAgility+=c.agility*members;
    sumBirthSize+=c.birthMassFraction*members;
    sumAverageEggs+=c.averageEggs*members;
    sumGestationYears+=c.gestationYears*members;
    maxGeneration=Math.max(maxGeneration,c.gen);
  }
  const divisor=n||1;
  return{
    n,
    speed:sumSpeed/divisor,
    maxMassKg:sumAdultMassKg/divisor,
    diet:sumDiet/divisor,
    vision:sumVision/divisor,
    agility:sumAgility/divisor,
    birthMassFraction:sumBirthSize/divisor,
    averageEggs:sumAverageEggs/divisor,
    gestationYears:sumGestationYears/divisor,
    generation:maxGeneration
  };
}
// Energy history counts each store once: animals include unlaid egg investment
// and zooplankton, plants include seaweed and phytoplankton, and "other"
// includes laid eggs and corpses.
function historySnapshot(){
  let animalEnergyKcal=0,plantEnergyKcal=0,otherEnergyKcal=0;
  for(const c of cs)animalEnergyKcal+=c.energyKcal+c.eggInvestmentKcal;
  for(const p of plants)plantEnergyKcal+=p.massKg*p.energyKcalPerKg;
  for(const p of phytoplankton)plantEnergyKcal+=p.massKg*p.energyKcalPerKg;
  for(const p of zooplankton)animalEnergyKcal+=p.massKg*p.energyKcalPerKg;
  for(const g of eggs)otherEnergyKcal+=g.energyKcal;
  for(const k of corpses)otherEnergyKcal+=k.energyKcal;
  return{...avg(),year:simulationYears,animalEnergyKcal,plantEnergyKcal,otherEnergyKcal};
}
const speciesRowElements=new Map();
function updateSpeciesTable(){
  const groups=new Map(),names=new Map(species.map(s=>[s.id,s.name]));
  for(const c of cs){
    const members=animalGroupSize(c),memberMaxMass=animalMemberMaxMassKg(c);
    let g=groups.get(c.speciesId);
    if(!g){g={n:0,speed:0,maxMassKg:0,diet:0,vision:0,agility:0,birthMassFraction:0,averageEggs:0,gestationYears:0};groups.set(c.speciesId,g)}
    g.n+=members;
    g.speed+=c.speed*members;
    g.maxMassKg+=memberMaxMass*members;
    g.diet+=c.diet*members;
    g.vision+=c.vision*members;
    g.agility+=c.agility*members;
    g.birthMassFraction+=c.birthMassFraction*members;
    g.averageEggs+=c.averageEggs*members;
    g.gestationYears+=c.gestationYears*members;
  }
  const rows=Array.from(groups.entries()).sort((a,b)=>b[1].n-a[1].n).slice(0,8),tbody=$('speciesRows');
  if(!rows.length){
    for(const row of speciesRowElements.values())row.remove();
    speciesRowElements.clear();
    if(!tbody.querySelector('[data-empty]')){
      const emptyRow=document.createElement('tr'),emptyCell=document.createElement('td');
      emptyRow.dataset.empty='true';emptyCell.colSpan=10;emptyCell.textContent='No living species.';
      emptyRow.appendChild(emptyCell);tbody.replaceChildren(emptyRow);
    }
    updateSpeciesDetails();
    return;
  }
  for(const row of [...tbody.children])if(!row.dataset.speciesId)row.remove();
  const activeIds=new Set(),orderedRows=[];
  for(const [id,g] of rows){
    const key=String(id);activeIds.add(key);
    let row=speciesRowElements.get(key);
    if(!row){
      row=document.createElement('tr');row.dataset.speciesId=key;
      const nameCell=row.insertCell(),button=document.createElement('button');
      button.type='button';button.className='species-select';button.dataset.speciesId=key;
      nameCell.appendChild(button);
      for(let i=1;i<10;i++)row.insertCell();
      speciesRowElements.set(key,row);
    }
    const values=[
      names.get(id)||'Unclassified',formatCompactNumber(g.n),(g.speed/g.n).toFixed(2),
      (g.maxMassKg/g.n).toFixed(1),(g.diet/g.n).toFixed(2),(g.vision/g.n).toFixed(0),
      (g.agility/g.n).toFixed(2),(g.birthMassFraction/g.n*100).toFixed(0)+'%',(g.averageEggs/g.n).toFixed(2),formatCompactNumber(g.gestationYears/g.n,0)
    ];
    const button=row.cells[0].firstElementChild;
    if(button.textContent!==values[0])button.textContent=values[0];
    for(let i=1;i<values.length;i++)if(row.cells[i].textContent!==values[i])row.cells[i].textContent=values[i];
    orderedRows.push(row);
  }
  for(const [id,row] of speciesRowElements)if(!activeIds.has(id)){row.remove();speciesRowElements.delete(id)}
  for(let i=0;i<orderedRows.length;i++){
    const current=tbody.children[i];
    if(current!==orderedRows[i])tbody.insertBefore(orderedRows[i],current||null);
  }
  updateSpeciesDetails();
}
function updateSpeciesDetails(){
  const details=$('speciesDetails'),current=species.find(item=>item.id===selectedSpeciesId);
  if(!current){details.hidden=true;return}
  let population=0;
  for(const member of cs)if(!member.dead&&member.speciesId===current.id)population+=animalGroupSize(member);
  if(!population){details.hidden=true;return}
  details.hidden=false;
  $('speciesDetailName').textContent=current.name;
  $('speciesDetailPopulation').textContent=`Living population: ${formatCompactNumber(population)}`;
  const holotype=current.holotype;
  const traits=[
    ['Speed',`${formatCompactNumber(holotype.speed,2)} m/year`],
    ['Maximum mass',`${formatCompactNumber(holotype.maxMassKg,2)} kg`],
    ['Diet',`${holotype.diet.toFixed(2)} (${dietName(holotype.diet)})`],
    ['Vision',`${formatCompactNumber(holotype.vision,1)} m`],
    ['Agility',formatCompactNumber(holotype.agility,2)],
    ['Birth mass',`${(holotype.birthMassFraction*100).toFixed(1)}% of adult`],
    ['Average eggs',formatCompactNumber(holotype.averageEggs,2)],
    ['Gestation',`${formatCompactNumber(holotype.gestationYears,1)} years`]
  ];
  $('speciesHolotype').innerHTML=traits.map(([label,value])=>`<div><dt>${label}</dt><dd>${value}</dd></div>`).join('');
  const ancestors=[],visited=new Set([current.id]);
  let parentId=current.parentSpeciesId;
  while(parentId!==null&&!visited.has(parentId)){
    visited.add(parentId);
    const parent=species.find(item=>item.id===parentId);
    if(!parent)break;
    ancestors.push(parent.name);
    parentId=parent.parentSpeciesId;
  }
  $('speciesAncestry').innerHTML=ancestors.length?ancestors.map(name=>`<li>${name}</li>`).join(''):'<li>Root species; no known ancestors.</li>';
  renderSpeciesHolotype(holotype);
}
// ---------- selection and info panel ----------
// Selection is separate from simulation state. It translates a world object
// into a screen-space target, stores it in `sel`, and formats diagnostic text.
// The ring and vision cone are renderer objects, not additional simulation entities.
const v3=new THREE.Vector3();
function selectionHeight(type,item){
  if(type==='animal')return fishY(item)+item.h;
  if(type==='egg')return eggCenterHeight(item);
  if(type==='corpse')return corpseCenterHeight(item);
  if(type==='phyto'||type==='zooplankton')return item.height;
  return (item.baseHeight||0)+3.5;
}
function selectionMarkerScale(type,item){
  if(type==='animal')return item.massKg*item.visualScale*1.4+4;
  if(type==='egg')return eggRadius(item)+3;
  if(type==='corpse')return corpseRadius(item)+3;
  return type==='phyto'||type==='zooplankton'?PLANKTON_INTERACTION_RADIUS_METERS:4;
}
const seaweedEnergy=massKg=>massKg*PLANT_ENERGY_KCAL_PER_KG;
const seaweedBiteEnergy=p=>resourceBiteMassKg(p)*p.energyKcalPerKg;
function pick(e){
  const r=cvs.getBoundingClientRect(),px=e.clientX-r.left,py=e.clientY-r.top;
  let best=null,bd=Infinity;
  const consider=(type,item,height,hitRadius)=>{
    v3.set(item.x-W/2,height,item.y-H/2).project(camera);
    if(v3.z<-1||v3.z>1)return;
    const sx=(v3.x+1)/2*r.width,sy=(1-v3.y)/2*r.height,d=Math.hypot(sx-px,sy-py);
    if(d<=hitRadius&&d<bd){bd=d;best={type,item}}
  };
  for(const c of cs)consider('animal',c,selectionHeight('animal',c),30);
  for(const g of eggs)consider('egg',g,selectionHeight('egg',g),18+eggRadius(g)*4);
  for(const k of corpses)consider('corpse',k,selectionHeight('corpse',k),24);
  for(const p of plants)consider('seaweed',p,selectionHeight('seaweed',p),22);
  for(const p of phytoplankton)consider('phyto',p,selectionHeight('phyto',p),30);
  for(const p of zooplankton)consider('zooplankton',p,selectionHeight('zooplankton',p),30);
  sel=best?best.item:null;selType=best?best.type:null;showInfo();
}
document.getElementById('speciesRows').addEventListener('click',event=>{
  const button=event.target.closest('button[data-species-id]');
  if(!button)return;
  const speciesId=Number(button.dataset.speciesId),candidates=cs.filter(c=>c.speciesId===speciesId);
  if(!candidates.length){$('msg').textContent='No living animals remain in this species.';return}
  selectedSpeciesId=speciesId;updateSpeciesDetails();
  sel=candidates[Math.floor(Math.random()*candidates.length)];selType='animal';$('msg').textContent='';showInfo();
});
const dietName=d=>d<0.25?'Herbivore':d<0.6?'Omnivore':'Carnivore';
const speciesNameFor=c=>{const s=species.find(item=>item.id===c.speciesId);return s?s.name:'Unclassified'};
const escapeHtml=value=>String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const animalDeathSummary=c=>`This ${animalGroupSize(c)>1?`group of ${formatCompactNumber(animalGroupSize(c))} animals`:'animal'} died of ${c.cause||'unknown causes'} after ${formatCompactNumber(Math.round(c.ageYears))} years, having laid ${formatCompactNumber(c.kids)} egg clusters and produced ${formatCompactNumber(c.offspringHatched||0)} offspring that hatched. Its corpse held ${formatCompactNumber(Math.round(c.corpseEnergyKcal||0))} kcal.`;
let activeTooltipKey=null,restoringTooltipFocus=false;
function setInfoContent(el,html){
  const focused=document.activeElement,focusedKey=el.contains(focused)&&focused.classList.contains('row-tooltip')?focused.dataset.tooltipKey:null;
  const followFocused=el.contains(focused)&&focused.id==='follow';
  const tooltipKey=activeTooltipKey||focusedKey;
  restoringTooltipFocus=Boolean(focusedKey);
  el.innerHTML=html;
  const trigger=tooltipKey?[...el.querySelectorAll('.row-tooltip')].find(item=>item.dataset.tooltipKey===tooltipKey):null;
  if(trigger){
    trigger.dataset.tooltipOpen='';
  }
  if(followFocused)el.querySelector('#follow')?.focus();
  else if(trigger&&focusedKey)trigger.focus();
  else if(!focusedKey)activeTooltipKey=null;
  restoringTooltipFocus=false;
}
function setupInfoTooltips(el){
  if(el.dataset.infoListeners)return;
  el.dataset.infoListeners='true';
  el.addEventListener('change',event=>{
    if(event.target.id==='follow')followSelected=event.target.checked;
  });
  el.addEventListener('pointermove',event=>{
    const trigger=event.target.closest('.row-tooltip');
    activeTooltipKey=trigger?trigger.dataset.tooltipKey:null;
    for(const item of el.querySelectorAll('.row-tooltip[data-tooltip-open]'))if(!trigger||item!==trigger)item.removeAttribute('data-tooltip-open');
    if(trigger)trigger.dataset.tooltipOpen='';
  });
  el.addEventListener('pointerleave',()=>{
    activeTooltipKey=null;
    for(const item of el.querySelectorAll('.row-tooltip[data-tooltip-open]'))item.removeAttribute('data-tooltip-open');
  });
  el.addEventListener('focusin',event=>{
    const trigger=event.target.closest('.row-tooltip');
    if(trigger){activeTooltipKey=trigger.dataset.tooltipKey;trigger.dataset.tooltipOpen=''}
  });
  el.addEventListener('focusout',event=>{
    if(restoringTooltipFocus)return;
    const trigger=event.target.closest('.row-tooltip');
    const next=event.relatedTarget&&event.relatedTarget.closest?event.relatedTarget.closest('.row-tooltip'):null;
    if(trigger&&(!next||next.dataset.tooltipKey!==trigger.dataset.tooltipKey)){
      activeTooltipKey=next?next.dataset.tooltipKey:null;
      trigger.removeAttribute('data-tooltip-open');
    }
  });
}
const row=(l,v,f,tooltip)=>`<div class="row">${tooltip?`<span class="row-tooltip" tabindex="0" aria-label="${escapeHtml(`${l}: ${tooltip}`)}" data-tooltip="${escapeHtml(tooltip)}" data-tooltip-key="${escapeHtml(l)}">${l}</span>`:l}<span>${v}</span></div>${f==null?'':`<div class="bar"><i style="width:${clamp(f,0,1)*100}%"></i></div>`}`;
const followControlMarkup=()=>`<label class="chk follow-control"><input type="checkbox" id="follow"${followSelected?' checked':''}> Follow selected</label>`;
const altitudeRow=(height,x,y)=>row('Altitude (m)',formatCompactNumber(height-OCEAN_SURFACE_METERS,1),null,`Sea level is 0 m; below sea level is negative.\nAbove ground: ${formatCompactNumber(height-seabedHeight(x,y),1)} m`);
const energyUsageTooltip=c=>[
  ['Basal upkeep',c.currentEnergyUsageBreakdownKcalPerYear.basal],
  ['Movement upkeep',c.currentEnergyUsageBreakdownKcalPerYear.movement],
  ['Vision upkeep',c.currentEnergyUsageBreakdownKcalPerYear.vision],
  ['Agility upkeep',c.currentEnergyUsageBreakdownKcalPerYear.agility],
  ['Growth',c.currentEnergyUsageBreakdownKcalPerYear.growth],
  ['Egg investment',c.currentEnergyUsageBreakdownKcalPerYear.eggInvestment]
].filter(([,usage])=>usage>0).map(([label,usage])=>`${label}: ${formatCompactNumber(usage,usage<0.01?4:2)} kcal/year`).concat('Starvation begins at 50% reserve, leaving calories in the corpse.').join('\n');
const agilityTooltip=c=>[
  `Max turn: ${(maxTurnRate(c)*180/Math.PI).toFixed(1)} degrees/year`,
  `Agility upkeep: ${formatCompactNumber(c.agility*AGILITY_COST*massScaleInefficiency(c)*ENERGY_USE_SCALE,3)} kcal/year`
].join('\n');
const bodyMassTooltip=c=>{
  const memberMass=animalMemberMassKg(c),memberMaxMass=animalMemberMaxMassKg(c),remainingMass=Math.max(0,memberMaxMass-memberMass),maxGrowthRate=memberMaxMass*0.65/GROWTH_YEARS,grouped=animalGroupSize(c)>1;
  return[
    `Adult size: ${memberMaxMass.toFixed(1)} kg${grouped?' per animal':''}`,
    grouped?`Group mass: ${c.massKg.toFixed(1)} / ${c.maxMassKg.toFixed(1)} kg`:`Current mass: ${memberMass.toFixed(1)} kg`,
    `Birth mass: ${(c.birthMassFraction*100).toFixed(0)}% of adult size`,
    `Growth progress: ${(clamp(memberMass/memberMaxMass,0,1)*100).toFixed(0)}%`,
    remainingMass>0.01?`Remaining growth: ${remainingMass.toFixed(2)} kg; at max growth rate, about ${(remainingMass/maxGrowthRate).toFixed(0)} years if energy allows`:'Adult size reached'
  ].join('\n');
};
const dietTooltip=c=>{
  const hunger=hungerFraction(c),animalFoodEfficiency=foodEfficiency(c,hunger),reserve=energyReserveKcal(c);
  const foodThreshold=(baseDietThreshold)=>{
    if(c.diet>=baseDietThreshold)return'Always considered';
    const requiredHunger=(1-c.diet/baseDietThreshold)/1.5;
    const energyLimit=starvationThresholdKcal(c)+(1-requiredHunger)*ENERGY_USE_SCALE*HUNGER_START_FRACTION*reserve;
    return`At or below ${formatCompactNumber(Math.round(energyLimit))} kcal (${(energyLimit/reserve*100).toFixed(0)}% of reserve)`;
  };
  return[
    c.diet<0.95?`Plant digestion efficiency: ${((1-c.diet)**1.5*100).toFixed(0)}%`:'Plant foraging is disabled at this diet',
    `Prey, egg, and corpse efficiency: ${(animalFoodEfficiency*100).toFixed(0)}% at current hunger`,
    `Meals eaten: ${c.meals}`,
    'Minimum energy for considering each food type (food must also be worthwhile and reachable):',
    `Live prey: ${foodThreshold(FOOD_DIET_THRESHOLDS.livePrey)}`,
    `Zooplankton: ${foodThreshold(FOOD_DIET_THRESHOLDS.zooplankton)}`,
    `Eggs: ${foodThreshold(FOOD_DIET_THRESHOLDS.egg)}`,
    `Corpses: ${foodThreshold(FOOD_DIET_THRESHOLDS.corpse)}`
  ].join('\n');
};
const eggClusterTooltip=c=>{
  const gestation=gestationDuration(c.birthMassFraction,c.gestationYears),investmentRate=eggInvestmentRateKcalPerYear(c),maxInvestmentRate=maxEggInvestmentRateKcalPerYear(c),investmentRateProgress=investmentRate/maxInvestmentRate;
  return[
    `Invested so far: ${formatCompactNumber(c.eggInvestmentKcal,1)} kcal`,
    `Investment rate at current reserves: ${formatCompactNumber(investmentRate,2)} / ${formatCompactNumber(maxInvestmentRate,2)} kcal/year (${(investmentRateProgress*100).toFixed(0)}% of maximum)`,
    `Average eggs: ${formatCompactNumber(c.averageEggs,2)} per member (${formatCompactNumber(c.averageEggs*animalGroupSize(c),2)} expected for this group).`,
    `Egg counts are Poisson-sampled; this genetic trait has no upkeep cost.`,
    `Inherited gestation base: ${formatCompactNumber(c.gestationYears)} years; actual duration scales with birth mass.`,
    'Hatchling count is limited by egg energy so each starts above its starvation threshold.',
    c.gestationYearsElapsed>=0?`Gestation: ${formatCompactNumber(Math.round(c.gestationYearsElapsed))} / ${formatCompactNumber(Math.round(gestation))} years (${(clamp(c.gestationYearsElapsed/gestation,0,1)*100).toFixed(0)}%)`:'Eligible adults begin gestation when above the starvation threshold.',
    'Investment is 0% at 50% reserve, 50% at 75%, and maximum at 100%.',
    `Hatching takes ${formatCompactNumber(Math.round(hatchDuration(c.birthMassFraction)))} years after laying`,
    `Egg clusters laid: ${formatCompactNumber(c.kids)}`,
    `Total offspring hatched: ${formatCompactNumber(c.offspringHatched||0)}`
  ].join('\n');
};
function showInfo(){
  if(sel!==lastFollowSelection||selType!==lastFollowSelectionType){
    if(sel&&selType==='animal'&&!sel.dead)followSelected=true;
    lastFollowSelection=sel;lastFollowSelectionType=selType;
  }
  const el=$('info');
  setupInfoTooltips(el);
  if(!sel){el.hidden=true;activeTooltipKey=null;ring.visible=false;visionGroup.visible=false;return}
  el.hidden=false;
  if(sel.dead){
    const typeName={animal:'animal',egg:'egg cluster',corpse:'corpse',seaweed:'seaweed plant',phyto:'phytoplankton cluster',zooplankton:'zooplankton cloud'}[selType];
    if(selType==='animal')setInfoContent(el,`<h2>${animalGroupSize(sel)>1?`Group of ${formatCompactNumber(animalGroupSize(sel))} animals`:`Animal #${formatCompactNumber(sel.id)}`}</h2><div class="row">${escapeHtml(animalDeathSummary(sel))}</div>`);
    else setInfoContent(el,`<h2>${typeName}</h2><div class="row">This ${typeName} is no longer available${sel.cause?`: ${sel.cause}`:''}.</div>`);
    ring.visible=false;visionGroup.visible=false;return;
  }
  const focusedElement=document.activeElement;
  const hoveredTooltip=el.querySelector('.row-tooltip:hover');
  // Replacing innerHTML while a tooltip is active tears down its hover/focus target.
  if(activeTooltipKey||hoveredTooltip||(el.contains(focusedElement)&&focusedElement.classList.contains('row-tooltip')))return;
  if(selType==='animal'){
    const members=animalGroupSize(sel),grouped=members>1,memberMass=animalMemberMassKg(sel),memberMaxMass=animalMemberMaxMassKg(sel),energyCap=maxEnergyKcal(sel),starvationThreshold=starvationThresholdKcal(sel),gestation=gestationDuration(sel.birthMassFraction,sel.gestationYears),gestating=sel.gestationYearsElapsed>=0,pregnancyProgress=gestating?clamp(sel.gestationYearsElapsed/gestation,0,1):0;
    // Guard the panel against partially migrated animal objects. This keeps
    // selection usable while surfacing missing fields as an explicit state.
    if(!Number.isFinite(sel.massKg)||!Number.isFinite(sel.maxMassKg)){
      setInfoContent(el,`<h2>Animal #${formatCompactNumber(sel.id)}</h2><div class="row">This animal is missing massKg data and cannot be inspected.</div>`+followControlMarkup());
      ring.visible=false;
      visionGroup.visible=false;
      return;
    }
    const massRows=grouped?
      row('Group size',formatCompactNumber(members))+
      row('Group mass (kg)',`${sel.massKg.toFixed(1)} / ${sel.maxMassKg.toFixed(1)}`,sel.massKg/sel.maxMassKg,bodyMassTooltip(sel))+
      row('Member mass (kg)',`${memberMass.toFixed(2)} / ${memberMaxMass.toFixed(2)}`):
      row('Body mass (kg)',`${sel.massKg.toFixed(1)} / ${sel.maxMassKg.toFixed(1)}`,(sel.maxMassKg-R.massKg[0])/(R.massKg[1]-R.massKg[0]),bodyMassTooltip(sel));
    setInfoContent(el,`<h2>${grouped?`Group #${formatCompactNumber(sel.id)} · ${formatCompactNumber(members)} animals`:`Animal #${formatCompactNumber(sel.id)}`} · ${dietName(sel.diet)}</h2>`+
      row('Species',speciesNameFor(sel))+
      row('Speed (m/year)',sel.speed.toFixed(2),(sel.speed-R.speed[0])/(R.speed[1]-R.speed[0]))+
      row('Agility',sel.agility.toFixed(2),(sel.agility-R.agility[0])/(R.agility[1]-R.agility[0]),agilityTooltip(sel))+
      row('Average number of eggs',formatCompactNumber(sel.averageEggs,2),averageEggsNormalized(sel.averageEggs),'Genetic mean: 1–100 eggs per animal per clutch; Poisson-sampled, so an individual clutch can be zero. No upkeep cost.')+
      row('Gestation time (years)',formatCompactNumber(sel.gestationYears),gestationYearsNormalized(sel.gestationYears),'Inherited base duration, deterministic and log-scale mutated from 100 to 10,000 years. Actual duration scales with birth mass and sets the egg-investment period.')+
      massRows+
      row('Diet',sel.diet.toFixed(2),sel.diet,dietTooltip(sel))+altitudeRow(fishY(sel)+sel.h,sel.x,sel.y)+
      row('Vision range (m)',`${sel.vision.toFixed(0)} · 270°`,(sel.vision-R.vision[0])/(R.vision[1]-R.vision[0]))+
      row('Energy (kcal)',`${formatCompactNumber(Math.round(sel.energyKcal))} / ${formatCompactNumber(Math.round(energyCap))}`,(sel.energyKcal-starvationThreshold)/(energyCap-starvationThreshold))+
      row('Current usage',`${formatCompactNumber(sel.currentEnergyUsageKcalPerYear,1)} kcal/year`,null,energyUsageTooltip(sel))+
      row('State',sel.alert?'Fleeing':sel.idle?'Resting (full)':sel.energyKcal<=starvationThreshold?'Starving':sel.massKg<sel.maxMassKg-0.01?'Growing':'Foraging')+
      row('Pregnancy',gestating?`Gestating ${Math.round(pregnancyProgress*100)}%`:'None',pregnancyProgress,eggClusterTooltip(sel))+
      row('Generation',formatCompactNumber(sel.gen))+row('Age',`${formatCompactNumber(Math.round(sel.ageYears))} / ${formatCompactNumber(Math.round(sel.lifespanYears))}`,sel.ageYears/sel.lifespanYears)+
      followControlMarkup());
  }else if(selType==='egg'){
    const duration=hatchDuration(sel.birthMassFraction);
    setInfoContent(el,`<h2>Egg cluster · Generation ${formatCompactNumber(sel.gen)}</h2>`+
      row('Time to hatch (years)',formatCompactNumber(Math.round(Math.max(0,duration-sel.ageYears))))+
      row('Hatch progress',`${(clamp(sel.ageYears/duration,0,1)*100).toFixed(0)}%`,sel.ageYears/duration)+
      altitudeRow(eggCenterHeight(sel),sel.x,sel.y)+
      row('Energy invested (kcal)',formatCompactNumber(sel.energyInvestedKcal,1))+
      row('Energy remaining (kcal)',formatCompactNumber(sel.energyKcal,1))+
      row('Energy per bite (kcal)',formatCompactNumber(eggBiteEnergyKcal(sel),1))+
      row('Parent mass (kg)',sel.parentMassKg.toFixed(1))+
      row('Offspring if intact',sel.offspring)+
      row('Would hatch now',eggHatchlingCount(sel))+
      row('Birth mass (% adult)',`${(sel.birthMassFraction*100).toFixed(0)}%`)+
      row('Adult mass (kg)',sel.maxMassKg.toFixed(1))+
      row('Agility',sel.agility.toFixed(2))+
      row('Average number of eggs',formatCompactNumber(sel.averageEggs,2))+
      row('Gestation time (years)',formatCompactNumber(sel.gestationYears)));
  }else if(selType==='corpse'){
    setInfoContent(el,`<h2>${animalGroupSize(sel)>1?`Corpse of ${formatCompactNumber(animalGroupSize(sel))} animals`:'Corpse'}</h2>`+
      (sel.deathSummary?`<div class="row">${escapeHtml(sel.deathSummary)}</div>`:'')+
      altitudeRow(corpseCenterHeight(sel),sel.x,sel.y)+
      (animalGroupSize(sel)>1?row('Animals in corpse',formatCompactNumber(animalGroupSize(sel))):'')+
      row('Energy available (kcal)',formatCompactNumber(sel.energyKcal,1))+
      row('Time until decay (years)',formatCompactNumber(Math.round(Math.max(0,CORPSE_DECAY_YEARS-sel.ageYears))))+
      row('Original energy (kcal)',formatCompactNumber(sel.initialEnergyKcal,1)));
  }else if(selType==='seaweed'){
    setInfoContent(el,'<h2>Seaweed</h2>'+
      row('Mass (kg)',`${sel.massKg.toFixed(2)} / ${sel.maxMassKg.toFixed(2)}`,sel.massKg/sel.maxMassKg)+
      row('Energy available (kcal)',formatCompactNumber(seaweedEnergy(sel.massKg),1))+
      row('Energy per bite (kcal)',formatCompactNumber(seaweedBiteEnergy(sel),1)));
  }else if(selType==='zooplankton'){
    setInfoContent(el,'<h2>Zooplankton cloud</h2>'+
      altitudeRow(sel.height,sel.x,sel.y)+
      row('Mass (kg)',`${sel.massKg.toFixed(1)} / ${sel.maxMassKg}`,sel.massKg/sel.maxMassKg)+
      row('Energy available (kcal)',formatCompactNumber(sel.massKg*sel.energyKcalPerKg,1))+
      row('Energy per bite (kcal)',formatCompactNumber(resourceBiteMassKg(sel)*sel.energyKcalPerKg,1))+
      followControlMarkup());
  }else{
    setInfoContent(el,'<h2>Phytoplankton cluster</h2>'+
      altitudeRow(sel.height,sel.x,sel.y)+
      row('Mass (kg)',`${sel.massKg.toFixed(1)} / ${sel.maxMassKg}`,sel.massKg/sel.maxMassKg)+
      row('Energy available (kcal)',formatCompactNumber(sel.massKg*sel.energyKcalPerKg,1))+
      row('Energy per bite (kcal)',formatCompactNumber(resourceBiteMassKg(sel)*sel.energyKcalPerKg,1))+
      followControlMarkup());
  }
}
