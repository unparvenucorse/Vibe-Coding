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
// Full simulation updates represent one year; fractional updates are also
// possible. Filtering arrays after each phase removes objects marked dead.
//
let cs,plants,phytoplankton=[],zooplankton=[],eggs=[],corpses=[],bloodParticles=[],rocks=[],hist,species=[],genera=[],speciesIdCounter=0,genusIdCounter=0,selectedSpeciesId=null,selectedGenusId=null,selectedCladeId=null,cladogramRevision=0,lastCladogramKey=null,lastCladogramLayout=null,cladogramZoom=1,cladeSignificance=3,nextCladePruneYear=CLADE_PRUNE_INTERVAL_YEARS,speciesListView='species',paused=false,simulationYears=0,simulationVisualRevision=0,historySampleElapsedYears=0,idc=0,sel=null,selType=null,acc=0,followSelected=true,lastFollowSelection=null,lastFollowSelectionType=null;
const meshes=new Map();
const simulationPerformanceProfile=new URLSearchParams(location.search).has('profile')?{steps:0,phases:{}}:null;
if(simulationPerformanceProfile)window.__cambrianPerf=simulationPerformanceProfile;
function recordSimulationPerformance(name,elapsedMs){
  if(!simulationPerformanceProfile)return;
  const phase=simulationPerformanceProfile.phases[name]||(simulationPerformanceProfile.phases[name]={samples:0,totalMs:0,averageMs:0,maxMs:0});
  phase.samples++;phase.totalMs+=elapsedMs;phase.averageMs=phase.totalMs/phase.samples;phase.maxMs=Math.max(phase.maxMs,elapsedMs);
}
const FOOD_DIET_THRESHOLDS=Object.freeze({livePrey:0.3,zooplankton:0.2,egg:0.1,corpse:0.1});
const MAX_EGG_CLUTCHES=250;
const hungerFraction=c=>{
  const hungerEnergyKcal=ENERGY_USE_SCALE*HUNGER_START_FRACTION*energyReserveKcal(c);
  return clamp(1-(c.energyKcal-starvationThresholdKcal(c))/hungerEnergyKcal,0,1);
};
const foodEfficiency=(c,hunger)=>c.diet+(1-c.diet)*0.3*hunger;
// fish geometry is built by the scene helpers above

// mk creates an animal. For hatchlings, `young` sets current massKg to a
// fraction of the inherited adult maximum while preserving the adult target.
// This lets the animal grow toward `maxMassKg` over subsequent years.
function mk(x,y,energyKcal,maxMassKg,d,bodyParts,birthMassFraction,g,young,ancestors=[],averageEggs=DEFAULTS.averageEggs,gestationYears=DEFAULTS.gestationYears,damage=DEFAULTS.damage,aggressiveness=DEFAULTS.aggressiveness){const massKg=young?maxMassKg*birthMassFraction:maxMassKg;return applyBodyPartStats({id:++idc,x,y,h:0,pitch:0,a:Math.random()*6.28,energyKcal,currentEnergyUsageKcalPerYear:0,currentEnergyUsageBreakdownKcalPerYear:{},massKg,maxMassKg,groupSize:1,hitPoints:maxHitPoints({massKg,groupSize:1}),visualScale:ANIMAL_VISUAL_SCALE,idle:false,feedingCooldownYears:0,lifespanYears:5000+maxMassKg*(1000*Math.random()),diet:d,bodyParts,damage,aggressiveness,birthMassFraction,averageEggs,gestationYears,gen:g,ancestors:ancestors.slice(),ageYears:0,meals:0,kids:0,offspringHatched:0,eggInvestmentKcal:0,gestationYearsElapsed:-1,dead:false,target:null,foodTarget:null,foodLock:0,sprintYearsRemaining:0,sprintCooldownYears:0,sprintingThisStep:false,starvationSplitCooldownYears:0,fleeDelay:0,fleeing:0,fleeCourseTimer:0,fleeAngle:0,alert:0})}
function geneticProfile(c){
  const normalize=(value,key)=>(value-R[key][0])/(R[key][1]-R[key][0]);
  return[normalize(animalMemberMaxMassKg(c),'massKg'),c.diet,...bodyPartProfileValues(c.bodyParts),normalize(c.damage,'damage'),normalize(c.aggressiveness,'aggressiveness'),normalize(c.birthMassFraction,'birthMassFraction'),averageEggsNormalized(c.averageEggs),gestationYearsNormalized(c.gestationYears)];
}
function speciesHolotype(c){
  return Object.freeze({
    maxMassKg:animalMemberMaxMassKg(c),
    diet:c.diet,
    bodyParts:c.bodyParts,
    ...bodyPartDerivedStats(c.bodyParts),
    damage:c.damage,
    aggressiveness:c.aggressiveness,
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
function sampleGroupOffspringCount(averageEggs,gestatingCount){
  // Independent Poisson clutch counts add by summing their means.
  return samplePoisson(averageEggs*gestatingCount);
}
function makeGenus(profile,foundingHolotype,parentGenus=null){
  const genusName=makeGenusName(),genus={id:++genusIdCounter,name:genusName.name,pluralName:genusName.pluralName,parentGenusId:parentGenus?parentGenus.id:null,foundingYear:simulationYears,grammaticalGender:genusName.grammaticalGender,grammaticalNumber:genusName.grammaticalNumber,holotypeProfile:Object.freeze(profile.slice()),foundingHolotype,foundingSpeciesId:null};
  genera.push(genus);
  cladogramRevision++;
  return genus;
}
function classifySpecies(c,parentSpeciesId=null,forceNewSpecies=false){
  const profile=geneticProfile(c);
  let {closest,distance}=closestSpeciesByHolotype(profile,species,parentSpeciesId);
  if(parentSpeciesId!==null&&!closest)throw new Error(`Unknown parent species id: ${parentSpeciesId}`);
  if(forceNewSpecies||!closest||distance>SPECIES_DISTANCE){
    const parent=closest,holotype=speciesHolotype(c),parentGenus=parent?genera.find(genus=>genus.id===parent.genusId):null;
    if(parent&&!parentGenus)throw new Error(`Unknown genus id for parent species: ${parent.genusId}`);
    const genus=!parentGenus||profileDistance(profile,parentGenus.holotypeProfile)>GENUS_DISTANCE?makeGenus(profile,holotype,parentGenus):parentGenus;
    closest={
      id:++speciesIdCounter,
      name:'',
      holotype,
      holotypeProfile:Object.freeze(profile),
      genusId:genus.id,
      parentSpeciesId:parent?parent.id:null
    };
    closest.name=makeSpeciesName(genus,holotype);
    if(genus.foundingSpeciesId===null)genus.foundingSpeciesId=closest.id;
    species.push(closest);
    if(parent&&!forceNewSpecies){
      const reclassified=genus.id!==parent.genusId?new Set():null;
      for(const member of cs){
        if(member.dead||member.speciesId!==parent.id)continue;
        if(isProfileCloserTo(geneticProfile(member),closest.holotypeProfile,parent.holotypeProfile)){
          member.speciesId=closest.id;
          if(reclassified)reclassified.add(member);
        }
      }
      if(reclassified&&reclassified.size)for(const egg of eggs)if(reclassified.has(egg.parentAnimal))egg.parentSpeciesId=closest.id;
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
function splitAnimalGroupOnce(group){
  const count=animalGroupSize(group);
  if(count<=1)return null;
  const firstCount=Math.floor(count/2),secondCount=count-firstCount,fraction=firstCount/count,centerX=group.x,centerY=group.y,angle=Math.random()*Math.PI*2;
  const gestatingCount=animalGestatingCount(group),firstGestatingCount=Math.floor(gestatingCount*fraction),secondGestatingCount=gestatingCount-firstGestatingCount,gestatingFraction=gestatingCount?firstGestatingCount/gestatingCount:fraction;
  const splitCount=value=>{const first=Math.floor((value||0)*fraction);return[first,(value||0)-first]};
  const[kidsFirst,kidsSecond]=splitCount(group.kids),[mealsFirst,mealsSecond]=splitCount(group.meals),[offspringFirst,offspringSecond]=splitCount(group.offspringHatched);
  const sibling={...group,id:++idc,groupSize:secondCount,massKg:group.massKg*(1-fraction),maxMassKg:group.maxMassKg*(1-fraction),energyKcal:group.energyKcal*(1-fraction),eggInvestmentKcal:group.eggInvestmentKcal*(1-gestatingFraction),gestatingCount:secondGestatingCount,kids:kidsSecond,meals:mealsSecond,offspringHatched:offspringSecond,ancestors:group.ancestors.slice(),currentEnergyUsageKcalPerYear:0,currentEnergyUsageBreakdownKcalPerYear:{},target:null,foodTarget:null,foodLock:0};
  group.groupSize=firstCount;group.massKg*=fraction;group.maxMassKg*=fraction;group.energyKcal*=fraction;group.eggInvestmentKcal*=gestatingFraction;group.gestatingCount=firstGestatingCount;group.kids=kidsFirst;group.meals=mealsFirst;group.offspringHatched=offspringFirst;
  group.currentEnergyUsageKcalPerYear=0;group.currentEnergyUsageBreakdownKcalPerYear={};group.target=null;group.foodTarget=null;group.foodLock=0;
  const separation=Math.max(2,Math.max(animalLinearSize(group),animalLinearSize(sibling))*1.6);
  group.x=clamp(centerX+Math.cos(angle)*separation,0,W);group.y=clamp(centerY+Math.sin(angle)*separation,0,H);
  sibling.x=clamp(centerX-Math.cos(angle)*separation,0,W);sibling.y=clamp(centerY-Math.sin(angle)*separation,0,H);
  group.a=angle;sibling.a=angle+Math.PI;
  return sibling;
}
function splitAnimalGroup(c){
  const pending=[c],groups=[];
  while(pending.length){
    const group=pending.pop();
    if(animalGroupSize(group)<=1||group.massKg<=groupMassThresholdKg){groups.push(group);continue}
    pending.push(group,splitAnimalGroupOnce(group));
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
function splitStarvingAnimalGroups(animals){
  const result=[];
  for(const animal of animals){
    if(animalGroupSize(animal)>1&&(animal.starvationSplitCooldownYears||0)<=0&&animal.energyKcal<=STARVATION_SPLIT_ENERGY_FRACTION*energyReserveKcal(animal)){
      const sibling=splitAnimalGroupOnce(animal);
      if(sibling){
        animal.starvationSplitCooldownYears=STARVATION_SPLIT_COOLDOWN_YEARS;
        sibling.starvationSplitCooldownYears=STARVATION_SPLIT_COOLDOWN_YEARS;
        result.push(animal,sibling);
        continue;
      }
    }
    result.push(animal);
  }
  return result;
}
function advanceStarvationSplitCooldown(animal,yearsElapsed){
  animal.starvationSplitCooldownYears=Math.max(0,(animal.starvationSplitCooldownYears||0)-yearsElapsed);
}
function mergeAnimalGroupData(a,b){
  const firstCount=animalGroupSize(a),secondCount=animalGroupSize(b),totalCount=firstCount+secondCount;
  const bodyParts=blendBodyParts(a.bodyParts,firstCount,b.bodyParts,secondCount);
  const average=(key,fallback=0)=>((Number.isFinite(a[key])?a[key]:fallback)*firstCount+(Number.isFinite(b[key])?b[key]:fallback)*secondCount)/totalCount;
  const averageAngle=key=>{
    const x=Math.cos(Number.isFinite(a[key])?a[key]:0)*firstCount+Math.cos(Number.isFinite(b[key])?b[key]:0)*secondCount;
    const y=Math.sin(Number.isFinite(a[key])?a[key]:0)*firstCount+Math.sin(Number.isFinite(b[key])?b[key]:0)*secondCount;
    return Math.hypot(x,y)<1e-9?(a[key]||0):Math.atan2(y,x);
  };
  const gestatingA=animalGestatingCount(a),gestatingB=animalGestatingCount(b),gestatingTotal=gestatingA+gestatingB;
  const averageGestationElapsed=gestatingTotal?((a.gestationYearsElapsed||0)*gestatingA+(b.gestationYearsElapsed||0)*gestatingB)/gestatingTotal:-1;
  const hitPointsA=Number.isFinite(a.hitPoints)?a.hitPoints:maxHitPoints(a),hitPointsB=Number.isFinite(b.hitPoints)?b.hitPoints:maxHitPoints(b);
  const ancestorSet=new Set([...(Array.isArray(a.ancestors)?a.ancestors:[]),...(Array.isArray(b.ancestors)?b.ancestors:[]),b.id]);
  const energyBreakdown={};
  for(const key of new Set([...Object.keys(a.currentEnergyUsageBreakdownKcalPerYear||{}),...Object.keys(b.currentEnergyUsageBreakdownKcalPerYear||{})])){
    energyBreakdown[key]=(a.currentEnergyUsageBreakdownKcalPerYear&&a.currentEnergyUsageBreakdownKcalPerYear[key]||0)+(b.currentEnergyUsageBreakdownKcalPerYear&&b.currentEnergyUsageBreakdownKcalPerYear[key]||0);
  }
  a.x=average('x');a.y=average('y');a.h=average('h');a.pitch=average('pitch');a.a=averageAngle('a');a.fleeAngle=averageAngle('fleeAngle');
  for(const key of ['diet','damage','aggressiveness','birthMassFraction','averageEggs','gestationYears','gen','ageYears','lifespanYears','feedingCooldownYears','sprintYearsRemaining','sprintCooldownYears','fleeDelay','fleeing','fleeCourseTimer','starvationSplitCooldownYears','alert'])a[key]=average(key);
  a.bodyParts=bodyParts;applyBodyPartStats(a);
  a.groupSize=totalCount;a.massKg=(a.massKg||0)+(b.massKg||0);a.maxMassKg=(a.maxMassKg||0)+(b.maxMassKg||0);
  a.energyKcal=(a.energyKcal||0)+(b.energyKcal||0);a.eggInvestmentKcal=(a.eggInvestmentKcal||0)+(b.eggInvestmentKcal||0);
  a.kids=(a.kids||0)+(b.kids||0);a.meals=(a.meals||0)+(b.meals||0);a.offspringHatched=(a.offspringHatched||0)+(b.offspringHatched||0);
  a.currentEnergyUsageKcalPerYear=(a.currentEnergyUsageKcalPerYear||0)+(b.currentEnergyUsageKcalPerYear||0);
  a.currentEnergyUsageBreakdownKcalPerYear=energyBreakdown;a.hitPoints=Math.min(maxHitPoints(a),(hitPointsA*firstCount+hitPointsB*secondCount)/totalCount);
  a.gestatingCount=gestatingTotal;a.gestationYearsElapsed=averageGestationElapsed;
  a.ancestors=Array.from(ancestorSet);a.idle=Boolean(a.idle&&b.idle);a.sprintingThisStep=Boolean(a.sprintingThisStep||b.sprintingThisStep);
  a.target=null;a.foodTarget=null;a.foodLock=0;a.dead=false;
  return a;
}
function mergeAnimalGroupsOnContact(animals,reuseAnimalGrid=false){
  if(!reuseAnimalGrid)buildAnimalGrid(animals);
  const removed=new Map(),candidateIndices=[],halfThreshold=groupMassThresholdKg/2;
  for(let i=0;i<animals.length;i++){
    const a=animals[i];
    if(removed.has(a)||a.speciesId==null||a.massKg>=halfThreshold||(a.starvationSplitCooldownYears||0)>0)continue;
    candidateIndices.length=0;
    forEachGridCandidate(animalGrid,a.x,a.y,animalBodyRadius(a)+linearSizeFromMass(maxAnimalMemberMassKg)*0.8,b=>{
      const j=b._animalIndex;
      if(j>i&&!removed.has(b)&&b.speciesId===a.speciesId&&b.massKg<halfThreshold&&(b.starvationSplitCooldownYears||0)<=0&&
        (a.introduction===b.introduction||(!introductionProtected(a,simulationYears)&&!introductionProtected(b,simulationYears))))candidateIndices.push(j);
    });
    candidateIndices.sort((left,right)=>left-right);
    for(const j of candidateIndices){
      const b=animals[j];
      if(removed.has(b)||a.massKg+b.massKg>groupMassThresholdKg)continue;
      const dx=b.x-a.x,dy=b.y-a.y,min=animalBodyRadius(a)+animalBodyRadius(b);
      if(Math.abs(fishY(a)+a.h-fishY(b)-b.h)>animalVerticalRadius(a)+animalVerticalRadius(b)||dx*dx+dy*dy>=min*min)continue;
      mergeAnimalGroupData(a,b);updateAnimalGridPosition(a);removeAnimalFromGrid(b);removed.set(b,a);b.dead=true;
      if(a.massKg>=halfThreshold)break;
    }
  }
  if(removed.size){
    const survivor=animal=>{
      let next;
      while((next=removed.get(animal)))animal=next;
      return animal;
    };
    for(const animal of animals)if(!removed.has(animal)){
      if(removed.has(animal.target))animal.target=survivor(animal.target);
      if(removed.has(animal.foodTarget))animal.foodTarget=survivor(animal.foodTarget);
    }
    for(const egg of eggs)if(removed.has(egg.parentAnimal))egg.parentAnimal=survivor(egg.parentAnimal);
    const selectionChanged=removed.has(sel);
    if(selectionChanged){sel=survivor(sel);selType='animal'}
    if(removed.has(lastFollowSelection)){lastFollowSelection=survivor(lastFollowSelection);lastFollowSelectionType='animal'}
    if(selectionChanged)showInfo();
  }
  const survivors=animals.filter(animal=>!removed.has(animal));
  for(let i=0;i<survivors.length;i++)survivors[i]._animalIndex=i;
  return survivors;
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
// At supported flatness values, the bilinear interpolation error is below 0.018 m.
const SEABED_MAP_SPACING=10;
let seabedHeightmap=null,seabedMapWidth=0,seabedMapHeight=0,seabedMapWorldWidth=0,seabedMapWorldHeight=0,seabedMapFlatness=0;
function buildSeabedHeightmap(){
  seabedMapWidth=Math.ceil(W/SEABED_MAP_SPACING)+1;seabedMapHeight=Math.ceil(H/SEABED_MAP_SPACING)+1;
  seabedMapWorldWidth=W;seabedMapWorldHeight=H;seabedMapFlatness=seabedFlatness;
  seabedHeightmap=new Float64Array(seabedMapWidth*seabedMapHeight);
  for(let y=0;y<seabedMapHeight;y++)for(let x=0;x<seabedMapWidth;x++)seabedHeightmap[x+y*seabedMapWidth]=seabedUndulationHeight(x*SEABED_MAP_SPACING,y*SEABED_MAP_SPACING);
}
function bakedSeabedUndulationHeight(x,y){
  if(!seabedHeightmap||seabedMapWorldWidth!==W||seabedMapWorldHeight!==H||seabedMapFlatness!==seabedFlatness||x<0||y<0||x>W||y>H||!Number.isFinite(x)||!Number.isFinite(y))return seabedUndulationHeight(x,y);
  const sx=x/SEABED_MAP_SPACING,sy=y/SEABED_MAP_SPACING;
  const ix=Math.min(seabedMapWidth-2,Math.floor(sx)),iy=Math.min(seabedMapHeight-2,Math.floor(sy)),fx=sx-ix,fy=sy-iy,i=ix+iy*seabedMapWidth;
  const a=seabedHeightmap[i]*(1-fx)+seabedHeightmap[i+1]*fx,b=seabedHeightmap[i+seabedMapWidth]*(1-fx)+seabedHeightmap[i+seabedMapWidth+1]*fx;
  return a*(1-fy)+b*fy;
}
function seabedHeight(x,y){
  let height=bakedSeabedUndulationHeight(x,y);
  const gx=Math.floor(x/CELL),gy=Math.floor(y/CELL);
  const cell=gx>=0&&gx<GW&&gy>=0&&gy<GH?rockGrid[gx+gy*GW]:null;
  for(const r of cell||[]){
    const dx=x-r.x,dy=y-r.y,co=r._rockCos,si=r._rockSin;
    const lx=(co*dx-si*dy)/r.rx,lz=(si*dx+co*dy)/r.rz,d2=lx*lx+lz*lz;
    if(d2<1)height=Math.max(height,r._rockBaseHeight+r.h*Math.sqrt(1-d2));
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
const designedSpeciesTraitRanges={massKg:R.massKg,diet:[0,1],damage:R.damage,aggressiveness:R.aggressiveness,birthMassFraction:R.birthMassFraction,averageEggs:R.averageEggs,gestationYears:R.gestationYears};
function validateDesignedSpeciesProfile(profile){
  if(!profile||typeof profile!=='object')throw new Error('Species design must include genetic traits.');
  for(const [trait,range] of Object.entries(designedSpeciesTraitRanges)){
    const value=profile[trait];
    if(!Number.isFinite(value)||value<range[0]||value>range[1])throw new Error(`${trait} must be between ${range[0]} and ${range[1]}.`);
  }
  designedBodyParts(profile);
}
// Validates every slot gene and returns a frozen, normalized bodyParts object.
function designedBodyParts(profile){
  const parts={};
  for(const [id,slot] of Object.entries(BODY_PART_SLOTS)){
    const gene=profile.bodyParts&&profile.bodyParts[id];
    if(!gene)throw new Error(`Species design must include body part: ${id}.`);
    parts[id]=makeBodyPartGene(slot,gene.from,gene.to,gene.t);
  }
  return Object.freeze(parts);
}
function designedSpeciesSpawnPoint(index,radius){
  const forwardX=cam.target.x-camera.position.x,forwardZ=cam.target.z-camera.position.z;
  const forwardLength=Math.hypot(forwardX,forwardZ)||1;
  const distance=Math.min(120,Math.max(35,cam.r*0.1));
  const maxRadius=Math.max(1,Math.min(W,H)/2-1),spawnRadius=Math.min(radius,maxRadius);
  const centerX=clamp(cam.target.x+forwardX/forwardLength*distance,-W/2+spawnRadius,W/2-spawnRadius);
  const centerZ=clamp(cam.target.z+forwardZ/forwardLength*distance,-H/2+spawnRadius,H/2-spawnRadius);
  const angle=index===0?0:Math.random()*Math.PI*2;
  const offset=index===0?0:spawnRadius*Math.sqrt(Math.random());
  return{
    x:clamp(W/2+centerX+Math.cos(angle)*offset,0,W),
    y:clamp(H/2+centerZ+Math.sin(angle)*offset,0,H)
  };
}
function introduceDesignedSpecies(profile,count){
  validateDesignedSpeciesProfile(profile);
  if(!Number.isSafeInteger(count)||count<1||count>MAX_INTRODUCED_SPECIMENS)throw new Error(`Specimen count must be a whole number between 1 and ${MAX_INTRODUCED_SPECIMENS}.`);
  const radius=Math.min(25,Math.max(6,Math.sqrt(count)*3));
  const initialEnergyKcal=maxEnergyKcal({massKg:profile.massKg,groupSize:1}),bodyParts=designedBodyParts(profile);
  const introduction={protectedUntilYear:simulationYears+INTRODUCTION_PROTECTION_YEARS};
  let createdSpecies=null,firstAnimal=null;
  for(let i=0;i<count;i++){
    const position=designedSpeciesSpawnPoint(i,radius);
    const animal=mk(position.x,position.y,initialEnergyKcal,profile.massKg,profile.diet,bodyParts,profile.birthMassFraction,0,false,[],profile.averageEggs,profile.gestationYears,profile.damage,profile.aggressiveness);
    animal.introduction=introduction;
    if(!createdSpecies)createdSpecies=classifySpecies(animal,null,true);
    else animal.speciesId=createdSpecies.id;
    cs.push(animal);addMesh(animal);
    if(!firstAnimal)firstAnimal=animal;
  }
  simulationVisualRevision++;
  sel=firstAnimal;selType='animal';showInfo();
  return createdSpecies;
}
function reset(){
  for(const visual of meshes.values())disposeFishVisual(visual);
  meshes.clear();clearCorpseVisuals();cs=[];plants=[];phytoplankton=[];zooplankton=[];eggs=[];corpses=[];bloodParticles=[];hist=[];species=[];genera=[];speciesIdCounter=0;genusIdCounter=0;selectedSpeciesId=null;selectedGenusId=null;selectedCladeId=null;cladogramRevision++;lastCladogramKey=null;nextCladePruneYear=CLADE_PRUNE_INTERVAL_YEARS;speciesListView='species';speciesRowElements.clear();genusRowElements.clear();speciesTableHeaderView=null;speciesControlsView=null;$('speciesRows').replaceChildren();simulationYears=0;historySampleElapsedYears=0;sel=null;selType=null;$('msg').textContent='';$('speciesDetails').hidden=true;showInfo();
  $('cladogramPruneStatus').textContent='';
  simulationStepCount=0;
  applyWorldSettings();
  updateSeabedGeometry();
  resetRocks();
  const initialEnergyKcal=starvationThresholdKcal({massKg:DEFAULTS.massKg})+DEFAULTS.energyKcal/2;
  for(let i=0;i<DEFAULTS.population;i++){
    const p=randomSeabedPosition(),c=mk(p.x,p.y,initialEnergyKcal,DEFAULTS.massKg,DEFAULTS.diet,DEFAULTS.bodyParts,DEFAULTS.birthMassFraction,0,false);
    c.ageYears=Math.random()*c.lifespanYears*DEFAULTS.initialAgeFraction;classifySpecies(c);cs.push(c);
  }
  let planted=0,tries=0;
  while(planted<DEFAULTS.seaweed&&tries++<600){const p=makeSeaweed(Math.random()*W,Math.random()*H,SEAWEED_MAX_MASS_KG);if(p){plants.push(p);planted++}}
  for(let i=0;i<DEFAULTS.phytoplankton;i++)phytoplankton.push(makePhytoplankton(Math.random()*W,Math.random()*H,randomPlanktonHeight(),PLANKTON_MAX_MASS_KG));
  for(let i=0;i<DEFAULTS.zooplankton;i++)zooplankton.push(makeZooplankton(Math.random()*W,Math.random()*H,randomPlanktonHeight(),PLANKTON_MAX_MASS_KG*0.5));
  buildGrid();
  hist.push(historySnapshot());
  simulationVisualRevision++;
}
function nearestCandidates(c,candidates,filter,prioritizeBySpeed=false,spatial=false){
  let best=null,bd=Infinity,fx=Math.cos(c.a),fy=Math.sin(c.a);
  const visionSq=c.vision*c.vision;
  const consider=o=>{
    if(o===c||o.dead||(filter&&!filter(o)))return;
    const dx=o.x-c.x,dy=o.y-c.y,d2=dx*dx+dy*dy;
    if(d2>=visionSq||outsideVisionCone(dx,dy,d2,fx,fy,c.visionCosHalf,c.visionCosHalfSq))return;
    const dh=targetCenterHeight(o)-fishY(c)-c.h,distance=Math.sqrt(d2+dh*dh),priority=prioritizeBySpeed&&o.id!=null?targetTravelCost(c,o):distance;
    if(priority<bd){bd=priority;best=o}
  };
  if(spatial)forEachGridCandidate(candidates,c.x,c.y,c.vision,consider);
  else for(const o of candidates)consider(o);
  return best;
}
const nearest=(c,list,filter)=>nearestCandidates(c,list,filter);
const nearestAnimal=(c,filter)=>nearestCandidates(c,animalGrid,filter,true,true);
const nearestZooplankton=(c,filter)=>nearestCandidates(c,zooGrid,filter,false,true);
// spatial grid so plant lookups stay fast however many plants exist
const CELL=40;let GW=Math.ceil(W/CELL),GH=Math.ceil(H/CELL);
let grid=[],phytoGrid=[],zooGrid=[],rockGrid=[],animalGrid=[],maxAnimalMemberMassKg=0;
let animalGridGeneration=0,simulationStepCount=0;
function reuseGrid(source){
  if(source.length!==GW*GH||!source._activeCells){
    source=new Array(GW*GH);source._activeCells=[];
    return source;
  }
  for(const cell of source._activeCells){cell.length=0;cell._gridActive=false}
  source._activeCells.length=0;
  return source;
}
function gridCellForInsert(source,index){
  let cell=source[index];
  if(!cell){cell=[];source[index]=cell}
  if(!cell._gridActive){source._activeCells.push(cell);cell._gridActive=true}
  return cell;
}
const spatialCellIndex=(x,y)=>Math.min(GW-1,Math.max(0,Math.floor(x/CELL)))+Math.min(GH-1,Math.max(0,Math.floor(y/CELL)))*GW;
function applyWorldSettings(){
  worldScale=+$('world').value/100;W=BASE_WORLD_WIDTH_METERS*worldScale;H=BASE_WORLD_DEPTH_METERS*worldScale;
  seabedRockiness=+$('rockiness').value;seabedFlatness=+$('flatness').value;
  MAX_ROCK_RADIUS=100*worldScale;GW=Math.ceil(W/CELL);GH=Math.ceil(H/CELL);
  buildSeabedHeightmap();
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
  for(const p of plants)gridCellForInsert(grid,spatialCellIndex(p.x,p.y)).push(p);
  for(const p of phytoplankton)gridCellForInsert(phytoGrid,spatialCellIndex(p.x,p.y)).push(p);
  for(const p of zooplankton)gridCellForInsert(zooGrid,spatialCellIndex(p.x,p.y)).push(p);
}
function forEachGridCandidate(source,x,y,r,visit){
  const x0=Math.max(0,Math.floor((x-r)/CELL)),x1=Math.min(GW-1,Math.floor((x+r)/CELL)),y0=Math.max(0,Math.floor((y-r)/CELL)),y1=Math.min(GH-1,Math.floor((y+r)/CELL));
  for(let gy=y0;gy<=y1;gy++)for(let gx=x0;gx<=x1;gx++){
    const cell=source[gx+gy*GW];
    if(cell)for(let i=0;i<cell.length;i++)if(visit(cell[i])===false)return;
  }
}
function gridSome(source,x,y,r,predicate){
  const x0=Math.max(0,Math.floor((x-r)/CELL)),x1=Math.min(GW-1,Math.floor((x+r)/CELL)),y0=Math.max(0,Math.floor((y-r)/CELL)),y1=Math.min(GH-1,Math.floor((y+r)/CELL));
  for(let gy=y0;gy<=y1;gy++)for(let gx=x0;gx<=x1;gx++){
    const cell=source[gx+gy*GW];
    if(cell)for(const item of cell)if(predicate(item))return true;
  }
  return false;
}
const emptyRockCandidates=[];
function buildRockGrid(){
  // A rock is registered in every cell its footprint can touch, so queries only need
  // the cells around the query point rather than a radius padded by the largest rock.
  rockGrid=reuseGrid(rockGrid);
  for(const r of rocks){
    r._rockCos=Math.cos(r.a);r._rockSin=Math.sin(r.a);r._rockBaseHeight=seabedUndulationHeight(r.x,r.y);
    const extent=Math.max(r.rx,r.rz);
    const x0=Math.max(0,Math.floor((r.x-extent)/CELL)),x1=Math.min(GW-1,Math.floor((r.x+extent)/CELL));
    const y0=Math.max(0,Math.floor((r.y-extent)/CELL)),y1=Math.min(GH-1,Math.floor((r.y+extent)/CELL));
    for(let gy=y0;gy<=y1;gy++)for(let gx=x0;gx<=x1;gx++)gridCellForInsert(rockGrid,gx+gy*GW).push(r);
  }
}
function buildAnimalGrid(animals=cs){
  animalGrid=reuseGrid(animalGrid);animalGridGeneration++;maxAnimalMemberMassKg=0;
  for(let i=0;i<animals.length;i++){
    const c=animals[i];
    if(c.dead)continue;
    addAnimalToGrid(c,i);
  }
}
function addAnimalToGrid(c,index){
  const cell=spatialCellIndex(c.x,c.y),bucket=gridCellForInsert(animalGrid,cell);
  c._animalGridGeneration=animalGridGeneration;c._animalCellIndex=cell;c._animalCellSlot=bucket.length;c._animalIndex=index;
  bucket.push(c);
  maxAnimalMemberMassKg=Math.max(maxAnimalMemberMassKg,animalMemberMaxMassKg(c));
}
function animalIsInGrid(c){
  return c._animalGridGeneration===animalGridGeneration&&animalGrid[c._animalCellIndex]?.[c._animalCellSlot]===c;
}
function updateAnimalGridPosition(c){
  if(!animalIsInGrid(c))return;
  const previousCell=c._animalCellIndex,previousSlot=c._animalCellSlot;
  const nextCell=spatialCellIndex(c.x,c.y);
  if(previousCell===nextCell)return;
  const oldCell=animalGrid[previousCell],last=oldCell.pop();
  if(previousSlot<oldCell.length){oldCell[previousSlot]=last;last._animalCellSlot=previousSlot}
  const next=gridCellForInsert(animalGrid,nextCell);
  c._animalCellSlot=next.length;next.push(c);c._animalCellIndex=nextCell;
}
function removeAnimalFromGrid(c){
  if(!animalIsInGrid(c))return;
  const cellIndex=c._animalCellIndex,slot=c._animalCellSlot;
  const cell=animalGrid[cellIndex],last=cell.pop();
  if(slot<cell.length){cell[slot]=last;last._animalCellSlot=slot}
  c._animalGridGeneration=0;
}
let rockQueryId=0;
const rockQueryBuffer=[];
function rocksNear(x,y,r){
  if(r===0){
    const gx=Math.floor(x/CELL),gy=Math.floor(y/CELL);
    return gx>=0&&gx<GW&&gy>=0&&gy<GH?rockGrid[gx+gy*GW]||emptyRockCandidates:emptyRockCandidates;
  }
  const x0=Math.max(0,Math.floor((x-r)/CELL)),x1=Math.min(GW-1,Math.floor((x+r)/CELL)),y0=Math.max(0,Math.floor((y-r)/CELL)),y1=Math.min(GH-1,Math.floor((y+r)/CELL));
  if(x0>x1||y0>y1)return emptyRockCandidates;
  const id=++rockQueryId;
  let count=0;
  for(let gy=y0;gy<=y1;gy++)for(let gx=x0;gx<=x1;gx++){
    const cell=rockGrid[gx+gy*GW];
    if(cell)for(const rock of cell)if(rock._rockQueryId!==id){rock._rockQueryId=id;rockQueryBuffer[count++]=rock}
  }
  rockQueryBuffer.length=count;
  return rockQueryBuffer;
}
function nearestPlant(c,filter){
  let best=null,bd=Infinity,fx=Math.cos(c.a),fy=Math.sin(c.a);
  const visionSq=c.vision*c.vision;
  const consider=p=>{
    if(p.dead||(filter&&!filter(p)))return;
    const dx=p.x-c.x,dy=p.y-c.y,d2=dx*dx+dy*dy;
    if(d2>=visionSq||outsideVisionCone(dx,dy,d2,fx,fy,c.visionCosHalf,c.visionCosHalfSq))return;
    const distance=targetTravelCost(c,p);
    if(distance<bd){bd=distance;best=p}
  };
  forEachGridCandidate(grid,c.x,c.y,c.vision,consider);
  forEachGridCandidate(phytoGrid,c.x,c.y,c.vision,consider);
  return best;
}
function spawnBlood(c,scavenging=false){
  const scale=scavenging?0.75:1;
  const burst=scavenging?Math.max(3,Math.round(BLOOD_BURST*clamp(c.massKg/5,0.2,2)*0.75)):Math.max(3,Math.round(BLOOD_BURST*clamp(c.massKg/5,0.2,2)));
  if(bloodParticles.length>BLOOD_CAP-burst)bloodParticles.splice(0,bloodParticles.length-(BLOOD_CAP-burst));
  const spread=Math.max(0.2,linearSizeFromMass(c.massKg)*0.8)*scale,centerHeight=scavenging?corpseCenterHeight(c):fishY(c)+c.h;
  for(let i=0;i<burst;i++){
    const a=Math.random()*Math.PI*2,r=spread*Math.sqrt(Math.random()),vertical=(Math.random()-0.5)*spread*0.65;
    bloodParticles.push({x:c.x-W/2+Math.cos(a)*r,y:centerHeight+vertical,z:c.y-H/2+Math.sin(a)*r,vx:(Math.random()-0.5)*0.45*scale,vy:(0.02+Math.random()*0.1)*scale,vz:(Math.random()-0.5)*0.45*scale,ageYears:0,lifespanYears:BLOOD_LIFESPAN_YEARS*scale*(0.8+Math.random()*0.4),visualRadius:1.5*Math.max(0.16,linearSizeFromMass(c.massKg)*0.16)*(0.65+Math.random()*0.7)*scale,scavenging});
  }
}
function predatorMomentumForCorpse(predator,prey,vx,vy,vh){
  // Transfer at most all predator momentum while capping corpse launch speed.
  const momentumFraction=Math.min(1,PREDATION_CORPSE_SPEED_MULTIPLIER*prey.massKg/predator.massKg);
  const velocityScale=momentumFraction*predator.massKg/prey.massKg;
  return{vx:vx*velocityScale,vy:vy*velocityScale,vh:vh*velocityScale};
}
function corpseFromAnimal(c,groupSize=animalGroupSize(c),massKg=c.massKg,energyKcal=c.energyKcal,velocity=c.corpseVelocity,cause=c.cause){
  const corpseAnimal={...c,groupSize,massKg,corpseEnergyKcal:energyKcal,cause},corpseR=linearSizeFromMass(massKg/Math.max(1,groupSize))*0.8;
  const height=Math.max(seabedHeight(c.x,c.y),fishY({...c,massKg})+c.h-corpseR*0.45);
  const visualPose=captureCorpsePose(c,groupSize,{x:c.x-W/2,y:height+corpseR*0.45,z:c.y-H/2});
  return{x:c.x,y:c.y,height,massKg,a:c.a,groupSize,energyKcal,initialEnergyKcal:energyKcal,ageYears:0,ancestors:c.ancestors.slice(),deathSummary:animalDeathSummary(corpseAnimal),visualPose,vx:velocity?velocity.vx:0,vy:velocity?velocity.vy:0,vh:velocity?velocity.vh:0,dead:false};
}
function updateBlood(yearsElapsed){
  for(const p of bloodParticles){
    p.ageYears+=yearsElapsed;p.x+=p.vx*yearsElapsed;p.y=Math.max(0.8,p.y+p.vy*yearsElapsed);p.z+=p.vz*yearsElapsed;
    p.vy-=0.008*yearsElapsed;
  }
  let kept=0;
  for(let i=0;i<bloodParticles.length;i++){const p=bloodParticles[i];if(p.ageYears<p.lifespanYears)bloodParticles[kept++]=p}
  bloodParticles.length=kept;
}
const eggRadiusForParent=parentMassKg=>0.26*linearSizeFromMass(parentMassKg);
const eggRemainingFraction=g=>g.energyInvestedKcal>0?clamp(g.energyKcal/g.energyInvestedKcal,0,1):0;
const eggClutchCountFromClusters=clusters=>clusters.reduce((total,egg)=>total+(Number.isFinite(egg.parentClutches)?egg.parentClutches:1),0);
const canAddEggClutch=(usedClutches,addedClutches)=>usedClutches+addedClutches<=MAX_EGG_CLUTCHES;
const eggHatchlingCount=g=>{
  const potentialHatchlings=Math.round(g.offspring*eggRemainingFraction(g));
  const minimumEnergyKcal=starvationThresholdKcal({massKg:g.maxMassKg*g.birthMassFraction,groupSize:1});
  // The starvation check kills at or below threshold, so exact-threshold hatchlings are not viable.
  const energySupportedHatchlings=Math.max(0,Math.ceil(g.energyKcal/minimumEnergyKcal)-1);
  return Math.min(potentialHatchlings,energySupportedHatchlings);
};
const eggRadius=g=>eggRadiusForParent(g.parentMassKg)*Math.pow(eggRemainingFraction(g),1/3);
const corpseRadius=k=>linearSizeFromMass(k.massKg/animalGroupSize(k))*0.8;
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
function pursuitSpeed(c){
  const cooldown=Number.isFinite(c.sprintCooldownYears)?c.sprintCooldownYears:0;
  return locomotionSpeed(c)*((c.sprintingThisStep||c.sprintYearsRemaining>0||cooldown<=0)?SPRINT_SPEED_MULTIPLIER:1);
}
function targetTravelCost(c,target){
  const distance=Math.sqrt(targetDistanceSq(c,target));
  if(target.id!=null)return relativeSpeedTravelCost(distance,pursuitSpeed(c),pursuitSpeed(target));
  if(target.kind!=='phyto'&&target.kind!=='zoo')return distance;
  const seabedCenter=Math.max(fishY(c),seabedHeight(target.x,target.y)+animalVerticalRadius(c));
  return distance+Math.max(0,targetCenterHeight(target)-seabedCenter);
}
function swimHeight(c,target){
  const targetCenter=target?targetCenterHeight(target):fishY(c);
  const targetHeight=targetCenter-fishY(c);
  const bodyRadius=animalBodyRadius(c),verticalRadius=animalVerticalRadius(c);
  const minimumHeight=Math.min(MAX_SWIM_HEIGHT,seabedHeight(c.x,c.y)+verticalRadius-fishY(c));
  const lookAhead=Math.min(36,Math.max(18,animalLinearSize(c)*3)),targetDistance=target?Math.hypot(target.x-c.x,target.y-c.y):lookAhead;
  const limit=Math.min(lookAhead,targetDistance-2);
  if(limit<=0)return clamp(targetHeight,minimumHeight,MAX_SWIM_HEIGHT);
  const fx=Math.cos(c.a),fy=Math.sin(c.a);
  let height=targetHeight;
  forEachGridCandidate(grid,c.x,c.y,lookAhead,p=>{
    if(p===target||p.dead)return;
    const dx=p.x-c.x,dy=p.y-c.y,forward=dx*fx+dy*fy,side=Math.abs(-dx*fy+dy*fx);
    const radius=bodyRadius+seaweedCollisionRadius(p)+3;
    if(forward>-radius&&forward<limit&&side<radius)height=Math.max(height,7.5+verticalRadius-fishY(c)+(p.baseHeight||0));
  });
  for(const r of rocksNear(c.x,c.y,0)){
    const dx=r.x-c.x,dy=r.y-c.y,forward=dx*fx+dy*fy,side=Math.abs(-dx*fy+dy*fx);
    const radius=Math.max(r.rx,r.rz)+bodyRadius;
    if(forward>-radius&&forward<limit+radius&&side<radius){
      const co=r._rockCos,si=r._rockSin,lx=(co*dx-si*dy)/r.rx,lz=(si*dx+co*dy)/r.rz,d2=lx*lx+lz*lz;
      if(d2<1)height=Math.max(height,r.h*Math.sqrt(1-d2)+verticalRadius-fishY(c));
    }
  }
  forEachGridCandidate(animalGrid,c.x,c.y,(animalLinearSize(c)+linearSizeFromMass(maxAnimalMemberMassKg))*0.8,o=>{
    if(o===c||o===target||o.dead)return;
    const dx=o.x-c.x,dy=o.y-c.y,forward=dx*fx+dy*fy,side=Math.abs(-dx*fy+dy*fx);
    const radius=bodyRadius+animalBodyRadius(o);
    if(forward>-radius&&forward<limit&&side<radius)height=Math.max(height,fishY(o)+o.h+animalVerticalRadius(o)+1.2-fishY(c)+verticalRadius);
  });
  return clamp(height,minimumHeight,MAX_SWIM_HEIGHT);
}
const seabedOffset=c=>Math.min(MAX_SWIM_HEIGHT,seabedHeight(c.x,c.y)+animalVerticalRadius(c)-fishY(c));
const isOnSeabed=c=>Math.abs(c.h-seabedOffset(c))<1e-6;
function seabedPitch(x,y,heading){
  const dx=Math.cos(heading)*0.5,dy=Math.sin(heading)*0.5;
  const ax=clamp(x-dx,0,W),ay=clamp(y-dy,0,H),bx=clamp(x+dx,0,W),by=clamp(y+dy,0,H);
  return Math.atan2(seabedHeight(bx,by)-seabedHeight(ax,ay),Math.hypot(bx-ax,by-ay));
}
function crawlStep(c,speed,yearsElapsed,turningInPlace){
  const oldX=c.x,oldY=c.y,oldH=c.h,floor=seabedOffset(c),gap=Math.max(0,c.h-floor);
  const fallingYears=Math.min(yearsElapsed,gap/GROUND_SINK_SPEED);
  c.h=Math.max(floor,c.h-GROUND_SINK_SPEED*yearsElapsed);
  const budget=turningInPlace?0:speed*(yearsElapsed-fallingYears);
  let distance=0;
  if(budget>0&&c.h<=floor+1e-9){
    const dx=Math.cos(c.a)*budget,dy=Math.sin(c.a)*budget;
    const destination=fraction=>{
      const x=clamp(oldX+dx*fraction,0,W),y=clamp(oldY+dy*fraction,0,H);
      const h=Math.min(MAX_SWIM_HEIGHT,seabedHeight(x,y)+animalVerticalRadius(c)-fishY(c));
      return{x,y,h,distance:Math.hypot(x-oldX,y-oldY,h-floor)};
    };
    let point=destination(1);
    if(point.distance>budget){
      let low=0,high=1;
      for(let i=0;i<20;i++){
        const mid=(low+high)/2;
        if(destination(mid).distance<=budget)low=mid;else high=mid;
      }
      point=destination(low);
    }
    c.x=point.x;c.y=point.y;c.h=point.h;distance=point.distance;
  }
  c.pitch=seabedPitch(c.x,c.y,c.a);
  return{vspd:(c.h-oldH)/yearsElapsed,moveSpeed:distance/yearsElapsed};
}
function canReachFood(c,target){
  if(!isCrawling(c))return true;
  const center=seabedHeight(target.x,target.y)+animalVerticalRadius(c),height=targetCenterHeight(target);
  if(target.kind==='seaweed')return center+animalVerticalRadius(c)>=(target.baseHeight||0)&&center-animalVerticalRadius(c)<=(target.baseHeight||0)+7.5;
  const reach=target.id!=null?Math.sqrt(0.85)*(animalLinearSize(c)+animalLinearSize(target)):
    target.kind==='phyto'||target.kind==='zoo'?animalBodyRadius(c)+PLANKTON_INTERACTION_RADIUS_METERS:
    target.energyInvestedKcal!=null?animalBodyRadius(c)+eggRadius(target)+2:animalBodyRadius(c)+corpseRadius(target)+2;
  return Math.abs(center-height)<reach;
}
function rockAvoidanceHeading(c,heading,target){
  const look=target?Math.min(160,Math.max(30,Math.hypot(target.x-c.x,target.y-c.y))):48,fx=Math.cos(heading),fy=Math.sin(heading);
  let nearestForward=Infinity,avoidHeading=heading;
  for(const r of rocksNear(c.x,c.y,look)){
    const dx=r.x-c.x,dy=r.y-c.y,forward=dx*fx+dy*fy,lateral=-dx*fy+dy*fx,radius=Math.max(r.rx,r.rz)+animalBodyRadius(c);
    if(forward< -radius||forward>look+radius||Math.abs(lateral)>radius)continue;
    const along=clamp(forward,0,look),px=c.x+fx*along-r.x,py=c.y+fy*along-r.y,co=r._rockCos,si=r._rockSin;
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
function advanceSprint(c,shouldSprint,yearsElapsed){
  const remaining=Math.max(0,c.sprintYearsRemaining||0);
  let sprintYears=0;
  if(remaining>0){
    sprintYears=Math.min(yearsElapsed,remaining);
    c.sprintYearsRemaining=remaining-sprintYears;
    if(c.sprintYearsRemaining<=0)c.sprintCooldownYears=Math.max(0,SPRINT_COOLDOWN_YEARS-(yearsElapsed-sprintYears));
  }else{
    const cooldown=Math.max(0,c.sprintCooldownYears||0),wait=Math.min(yearsElapsed,cooldown),availableYears=yearsElapsed-wait;
    if(shouldSprint&&availableYears>0){
      sprintYears=Math.min(availableYears,SPRINT_DURATION_YEARS);
      c.sprintYearsRemaining=SPRINT_DURATION_YEARS-sprintYears;
      c.sprintCooldownYears=c.sprintYearsRemaining>0?0:Math.max(0,SPRINT_COOLDOWN_YEARS-(availableYears-sprintYears));
    }else c.sprintCooldownYears=Math.max(0,cooldown-yearsElapsed);
  }
  c.sprintingThisStep=sprintYears>0;
  return sprintYears;
}
function animalThinkingSlots(population){
  return population<100?1:Math.min(20,Math.ceil(population/100));
}
function step(yearsElapsed){
  const profiling=simulationPerformanceProfile!==null,stepStartedAt=profiling?performance.now():0;
  let phaseStartedAt=stepStartedAt;
  const m=+$('mut').value,stepSimRate=Math.max(0.02,+$('spd').value);
  let eggClutchCount=eggClutchCountFromClusters(eggs);
  simulationVisualRevision++;simulationYears+=yearsElapsed;simulationStepCount++;updateBlood(yearsElapsed);
  if(simulationYears>=nextCladePruneYear){
    pruneExtinctClades();
    nextCladePruneYear=(Math.floor(simulationYears/CLADE_PRUNE_INTERVAL_YEARS)+1)*CLADE_PRUNE_INTERVAL_YEARS;
  }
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
    if(!gridSome(grid,nx,ny,8,o=>!o.dead&&(o.x-nx)**2+(o.y-ny)**2<64)){const child=makeSeaweed(nx,ny,0.15);if(child)plants.push(child)}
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
    if(!gridSome(phytoGrid,nx,ny,28,o=>!o.dead&&(o.x-nx)**2+(o.y-ny)**2<28**2&&Math.abs(o.height-nh)<12))phytoplankton.push(makePhytoplankton(nx,ny,nh,PLANKTON_MAX_MASS_KG*0.1));
  }
  if(nphy<4&&Math.random()<0.015*PLANT_GROWTH_SCALE*fg*yearsElapsed)phytoplankton.push(makePhytoplankton(Math.random()*W,Math.random()*H,randomPlanktonHeight(),PLANKTON_MAX_MASS_KG*0.1));
  if(nzoo<4&&Math.random()<0.015*PLANT_GROWTH_SCALE*fg*yearsElapsed)zooplankton.push(makeZooplankton(Math.random()*W,Math.random()*H,randomPlanktonHeight(),PLANKTON_MAX_MASS_KG*0.1));
  buildGrid();buildAnimalGrid();
  if(profiling){const now=performance.now();recordSimulationPerformance('production',now-phaseStartedAt);phaseStartedAt=now}
  // ---------- animal update ----------
  // `born` collects hatchlings until the loop finishes, preventing new
  // hatchlings from being processed as adults in their birth year.
  const born=[],pendingCorpses=[],targeters=new Map(),thinkingSlots=animalThinkingSlots(cs.length);
  for(const hunter of cs)if(!hunter.dead&&hunter.target&&!hunter.target.dead){
    let group=targeters.get(hunter.target);
    if(!group){group=[];targeters.set(hunter.target,group)}
    group.push(hunter);
  }
  for(const c of cs){
    if(c.dead)continue;
    advanceStarvationSplitCooldown(c,yearsElapsed);
    let energyUsedKcal=0,growthEnergyUsedKcal=0,basalEnergyUsedKcal=0,movementEnergyUsedKcal=0,visionEnergyUsedKcal=0,agilityEnergyUsedKcal=0,finEnergyUsedKcal=0,damageEnergyUsedKcal=0,eggInvestmentEnergyUsedKcal=0;
    c.currentEnergyUsageKcalPerYear=0;
    c.ageYears+=yearsElapsed;c.feedingCooldownYears-=yearsElapsed;
    if(c.ageYears>=c.lifespanYears){c.dead=true;c.cause='old age';continue}
    if(c.massKg<c.maxMassKg){
      // hatchlings grow toward their genetic maximum size, which costs energy
      const reserve=STARVATION_FRACTION*energyReserveKcal(c),growthCostKcalPerKg=growthEnergyKcalPerKg(c);
      const affordableGrowth=Math.max(0,(c.energyKcal-reserve)/(growthCostKcalPerKg+STARVATION_FRACTION*ENERGY_PER_KG_KCAL));
      const gr=Math.min(c.maxMassKg-c.massKg,c.maxMassKg*0.65/GROWTH_YEARS*yearsElapsed,affordableGrowth);
      if(gr>0){const growthCostKcal=gr*growthCostKcalPerKg;c.massKg=c.maxMassKg-c.massKg-gr<1e-6?c.maxMassKg:c.massKg+gr;c.energyKcal-=growthCostKcal;energyUsedKcal+=growthCostKcal;growthEnergyUsedKcal+=growthCostKcal}
    }
    regenerateHitPoints(c,yearsElapsed);
    // Animals rest at full capacity and resume foraging below 90% of that capacity.
    const thc=energyReserveKcal(c),energyCap=maxEnergyKcal(c);
    if(c.energyKcal>=energyCap*0.95)c.idle=true;else if(c.energyKcal<energyCap*0.85)c.idle=false;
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
    else if(c.foodLock>0&&(!c.foodTarget||(canReachFood(c,c.foodTarget)&&validFoodTarget(c,c.foodTarget,hg,eff,tCh,tKill,tEgg,tCor,simulationYears)))){
      t=c.foodTarget;c.foodLock=Math.max(0,c.foodLock-yearsElapsed);
    }else if((simulationStepCount+c.id)%thinkingSlots===0){
      if(c.diet>=tCh){
        t=nearestAnimal(c,o=>canReachFood(c,o)&&canHuntAnimal(c,o,simulationYears)&&!hasAncestor(o,c.id)&&foodWorthwhile(c,animalGroupBiteEnergyKcal(c,o)*eff,hg));
        const te=nearest(c,eggs,o=>canReachFood(c,o)&&!hasAncestor(o,c.id)&&foodWorthwhile(c,eggBiteEnergyKcal(o)*eff,hg));
        if(te&&(!t||targetTravelCost(c,te)<targetTravelCost(c,t)))t=te;
      }
      if(c.diet>=tKill){
        const tz=nearestZooplankton(c,p=>canReachFood(c,p)&&foodWorthwhile(c,zooplanktonBiteEnergy(p,eff),hg));
        if(tz&&(!t||targetTravelCost(c,tz)<targetTravelCost(c,t)))t=tz;
      }
      if(c.diet>=tEgg){
        const te2=nearest(c,eggs,o=>canReachFood(c,o)&&!hasAncestor(o,c.id)&&foodWorthwhile(c,eggBiteEnergyKcal(o)*eff,hg));
        if(te2&&(!t||targetTravelCost(c,te2)<targetTravelCost(c,t)))t=te2;
      }
      if(c.diet>=tCor){
        const tk=nearest(c,corpses,k=>canReachFood(c,k)&&k.energyKcal>0&&!hasAncestor(k,c.id)&&foodWorthwhile(c,Math.min(k.energyKcal,CORPSE_BITE_MAX_KCAL)*eff,hg));
        if(tk&&(!t||targetTravelCost(c,tk)<targetTravelCost(c,t)))t=tk;
      }
      if(!t&&c.diet<0.95)t=nearestPlant(c,p=>canReachFood(c,p)&&foodWorthwhile(c,plantBiteEnergy(c,p),hg));
      c.foodTarget=t;c.foodLock=FOOD_TARGET_LOCK_YEARS;
    }else{
      t=c.foodTarget&&canReachFood(c,c.foodTarget)&&validFoodTarget(c,c.foodTarget,hg,eff,tCh,tKill,tEgg,tCor,simulationYears)?c.foodTarget:null;
      c.foodTarget=t;c.foodLock=0;
    }
    let targetA=t?Math.atan2(t.y-c.y,t.x-c.x):c.a+(Math.random()-0.5)*0.5*yearsElapsed;
    const threat=nearest(c,targeters.get(c)||[]),simRate=stepSimRate;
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
    const sprintYears=advanceSprint(c,!!(t&&t.id!=null)||fleeing,yearsElapsed);
    const sprintScale=1+(SPRINT_SPEED_MULTIPLIER-1)*sprintYears/yearsElapsed;
    targetA=rockAvoidanceHeading(c,targetA,t);
    const turnRate=maxTurnRate(c),turnLimit=turnRate*yearsElapsed;
    const headingDelta=Math.atan2(Math.sin(targetA-c.a),Math.cos(targetA-c.a));
    const targetDistance=t?Math.hypot(t.x-c.x,t.y-c.y):Infinity;
    const saver=0.1+0.9*(1-hg);
    const crawling=isCrawling(c),baseSpeed=locomotionSpeed(c);
    const spd=((idle&&!fleeing)?baseSpeed*0.25:baseSpeed)*saver*sprintScale;
    const minimumTurnRadius=spd/turnRate;
    const turningInPlace=!!t&&needsTurnInPlace(targetDistance,minimumTurnRadius,headingDelta,turnLimit);
    c.a=turnToward(c.a,targetA,turnLimit);
    const movementSpd=turningInPlace?0:spd,oldX=c.x,oldY=c.y,oldH=c.h;
    let vspd,moveSpeed;
    if(crawling){
      ({vspd,moveSpeed}=crawlStep(c,spd,yearsElapsed,turningInPlace));
    }else{
      const targetH=(idle&&!fleeing)?c.h:swimHeight(c,t);
      // Heading and pitch both turn at the animal's agility-limited rate.
      const heightDelta=targetH-c.h,horizontalDistance=t?Math.hypot(t.x-c.x,t.y-c.y):36;
      const targetPitch=Math.atan2(heightDelta,horizontalDistance);
      c.pitch=turnToward(c.pitch,targetPitch,turnLimit);
      // Turning in place stops horizontal travel but not vertical movement.
      const verticalSpd=turningInPlace?spd:movementSpd,desiredVspd=verticalSpd*Math.sin(c.pitch);
      const floorBefore=seabedHeight(oldX,oldY),minimumHeight=Math.min(MAX_SWIM_HEIGHT,floorBefore+animalVerticalRadius(c)-fishY(c));
      c.h=clamp(c.h+clamp(desiredVspd*yearsElapsed,-verticalSpd*yearsElapsed,verticalSpd*yearsElapsed),minimumHeight,MAX_SWIM_HEIGHT);
      vspd=(c.h-oldH)/yearsElapsed;
      let hspd=turningInPlace?0:Math.sqrt(Math.max(0,movementSpd*movementSpd-vspd*vspd));
      let nx=clamp(c.x+Math.cos(c.a)*hspd*yearsElapsed,0,W),ny=clamp(c.y+Math.sin(c.a)*hspd*yearsElapsed,0,H);
      let floorNext=seabedHeight(nx,ny),fishBottom=fishY(c)+c.h-animalVerticalRadius(c);
      if(!turningInPlace&&floorNext>fishBottom){
        c.h=Math.max(minimumHeight,Math.min(MAX_SWIM_HEIGHT,oldH+movementSpd*yearsElapsed,Math.max(c.h,floorNext+animalVerticalRadius(c)-fishY(c))));
        vspd=(c.h-oldH)/yearsElapsed;
        hspd=Math.sqrt(Math.max(0,movementSpd*movementSpd-vspd*vspd));
        nx=clamp(oldX+Math.cos(c.a)*hspd*yearsElapsed,0,W);ny=clamp(oldY+Math.sin(c.a)*hspd*yearsElapsed,0,H);
        floorNext=seabedHeight(nx,ny);fishBottom=fishY(c)+c.h-animalVerticalRadius(c);
      }
      if(floorNext<=fishBottom||(floorBefore>fishBottom&&floorNext<=floorBefore)){c.x=nx;c.y=ny}
      const actualHspd=Math.hypot(c.x-oldX,c.y-oldY)/yearsElapsed;
      // Keep the commanded pitch when stationary so a vertical turn can finish.
      if(Math.hypot(actualHspd,vspd)>1e-9&&!turningInPlace)c.pitch=Math.atan2(vspd,actualHspd);
      moveSpeed=Math.hypot(actualHspd,vspd);
    }
    c.currentMovementSpeed=moveSpeed;
    updateAnimalGridPosition(c);
    // Every maintenance and movement cost is subtracted from stored energy.
    // No cost function here should return or fabricate energy.
    const scaleEfficiency=massScaleEfficiency(c);
    const scaleInefficiency=massScaleInefficiency(c);
    // Basal, vision, movement, and gestation investment have efficiencies of scale
    // Agility has inefficiencies of scale
    // Actual speed preserves idle/starvation savings; power scaling makes fast movement disproportionately costly.
    const basalCostKcalPerYear=scaleEfficiency/10*ENERGY_USE_SCALE;
    const movementCostKcalPerYear=MOVEMENT_COST_AT_DEFAULT_SPEED_KCAL_PER_YEAR*Math.pow(moveSpeed/MOVEMENT_COST_REFERENCE_SPEED,1.1)*scaleEfficiency*ENERGY_USE_SCALE*(crawling?GROUND_MOVEMENT_COST_FACTOR:1);
    const visionCostKcalPerYear=c.visionUpkeep*scaleEfficiency*ENERGY_USE_SCALE;
    const finCostKcalPerYear=c.finUpkeep*scaleEfficiency*ENERGY_USE_SCALE;
    const agilityCostKcalPerYear=c.agility*AGILITY_COST*scaleInefficiency*ENERGY_USE_SCALE;
    const damageCostKcalPerYear=damageUpkeepKcalPerYear(c);
    const maintenanceCostKcalPerYear=basalCostKcalPerYear+movementCostKcalPerYear+visionCostKcalPerYear+finCostKcalPerYear+agilityCostKcalPerYear+damageCostKcalPerYear;
    const requestedMaintenanceKcal=maintenanceCostKcalPerYear*yearsElapsed,maintenanceUseFraction=requestedMaintenanceKcal?Math.min(1,Math.max(0,c.energyKcal-starvationThresholdKcal(c))/requestedMaintenanceKcal):0;
    basalEnergyUsedKcal+=basalCostKcalPerYear*yearsElapsed*maintenanceUseFraction;
    movementEnergyUsedKcal+=movementCostKcalPerYear*yearsElapsed*maintenanceUseFraction;
    visionEnergyUsedKcal+=visionCostKcalPerYear*yearsElapsed*maintenanceUseFraction;
    finEnergyUsedKcal+=finCostKcalPerYear*yearsElapsed*maintenanceUseFraction;
    agilityEnergyUsedKcal+=agilityCostKcalPerYear*yearsElapsed*maintenanceUseFraction;
    damageEnergyUsedKcal+=damageCostKcalPerYear*yearsElapsed*maintenanceUseFraction;
    c.energyKcal-=requestedMaintenanceKcal*maintenanceUseFraction;energyUsedKcal+=requestedMaintenanceKcal*maintenanceUseFraction;
    const seaweedReach=SEAWEED_INTERACTION_DISTANCE_METERS+animalBodyRadius(c);
    if(!idle)forEachGridCandidate(grid,c.x,c.y,seaweedReach,p=>{
      if(p.dead)return;
      const dx=p.x-c.x,dy=p.y-c.y;
      const base=p.baseHeight||0,fishBottom=fishY(c)+c.h-animalVerticalRadius(c),fishTop=fishY(c)+c.h+animalVerticalRadius(c);
      if(dx*dx+dy*dy<seaweedReach*seaweedReach&&fishBottom<=base+7.5&&fishTop>=base){
        // one bite at a time: smaller plants give less energy per bite
        if(c.feedingCooldownYears<=0&&c.diet<0.95){
          const bite=resourceBiteMassKg(p);
          const gain=plantBiteEnergy(c,p);
          // One bite removes plant massKg and transfers a matching, bounded
          // fraction as stored animal energy. Diet efficiency acts as digestion loss.
          if(!foodWorthwhile(c,gain,hg))return;
          c.energyKcal+=gain;c.meals++;c.feedingCooldownYears=10;p.massKg-=bite;
          if(p.massKg<0.04){p.dead=true;p.cause='eaten'}
        }
        return false;
      }
    });
    if(!idle&&c.feedingCooldownYears<=0&&c.diet<0.95)forEachGridCandidate(phytoGrid,c.x,c.y,animalBodyRadius(c)+PLANKTON_INTERACTION_RADIUS_METERS,p=>{
      if(p.dead||p.massKg<=0)return;
      const dx=p.x-c.x,dy=p.y-c.y,dh=fishY(c)+c.h-p.height,reach=animalBodyRadius(c)+PLANKTON_INTERACTION_RADIUS_METERS;
      const bite=resourceBiteMassKg(p),gain=plantBiteEnergy(c,p);
      if(!foodWorthwhile(c,gain,hg))return;
      if(dx*dx+dy*dy+dh*dh<reach*reach){
        c.energyKcal+=gain;c.meals++;c.feedingCooldownYears=10;p.massKg-=bite;
        if(p.massKg<PLANKTON_BITE_MASS_KG){p.dead=true;p.cause='eaten'}
        return false;
      }
    });
    if(!idle&&c.feedingCooldownYears<=0&&c.diet>=tKill)forEachGridCandidate(zooGrid,c.x,c.y,animalBodyRadius(c)+PLANKTON_INTERACTION_RADIUS_METERS,p=>{
      if(p.dead||p.massKg<=0)return;
      const dx=p.x-c.x,dy=p.y-c.y,dh=fishY(c)+c.h-p.height,reach=animalBodyRadius(c)+PLANKTON_INTERACTION_RADIUS_METERS;
      const bite=resourceBiteMassKg(p),gain=zooplanktonBiteEnergy(p,eff);
      if(!foodWorthwhile(c,gain,hg))return;
      if(dx*dx+dy*dy+dh*dh<reach*reach){
        c.energyKcal+=gain;c.meals++;c.feedingCooldownYears=10;p.massKg-=bite;
        if(p.massKg<PLANKTON_BITE_MASS_KG){p.dead=true;p.cause='eaten'}
        return false;
      }
    });
    if(!idle&&c.diet>=tKill)forEachGridCandidate(animalGrid,c.x,c.y,Math.sqrt(0.85)*(animalLinearSize(c)+linearSizeFromMass(maxAnimalMemberMassKg)),o=>{
      const eatenCount=animalGroupBiteCount(c,o),preyCount=animalGroupSize(o),memberMass=animalMemberMassKg(o),memberMaxMass=animalMemberMaxMassKg(o),eatenMass=memberMass*eatenCount,eatenEnergy=o.energyKcal*eatenCount/preyCount;
      if(o===c||o.dead||!canHuntAnimal(c,o,simulationYears)||hasAncestor(o,c.id)||!foodWorthwhile(c,eatenEnergy*eff,hg))return;
      const dx=o.x-c.x,dy=o.y-c.y;
      const dh=fishY(c)+c.h-fishY(o)-o.h;
      if(dx*dx+dy*dy+dh*dh<(animalLinearSize(c)+animalLinearSize(o))**2*0.85){
        const preyBite={...o,massKg:eatenMass,h:o.h},killedCount=applyAnimalDamage(o,animalAttackDamage(c),eatenCount);
        if(!killedCount){spawnBlood({...preyBite,massKg:memberMass});return false}
        const actualEatenCount=Math.min(killedCount,preyCount),actualEatenMass=memberMass*actualEatenCount,actualEatenEnergy=o.energyKcal*actualEatenCount/preyCount;
        preyBite.massKg=actualEatenMass;
        const velocity=predatorMomentumForCorpse(c,preyBite,(c.x-oldX)/yearsElapsed,(c.y-oldY)/yearsElapsed,vspd);
        if(actualEatenCount>=preyCount){o.dead=true;o.cause='predation';o.corpseVelocity=velocity}
        else{
          if(corpses.length+pendingCorpses.length<390)pendingCorpses.push(corpseFromAnimal(o,actualEatenCount,actualEatenMass,actualEatenEnergy,velocity,'predation'));
          const eatenFraction=actualEatenCount/preyCount;
          o.groupSize-=actualEatenCount;o.massKg-=actualEatenMass;o.maxMassKg-=memberMaxMass*actualEatenCount;o.energyKcal-=actualEatenEnergy;o.eggInvestmentKcal*=1-eatenFraction;
        }
        spawnBlood(preyBite);c.meals++;return false;
      }
    });
    if(!idle&&c.diet>=tEgg&&c.feedingCooldownYears<=0)for(const g of eggs){
      if(g.dead||hasAncestor(g,c.id)||!foodWorthwhile(c,eggBiteEnergyKcal(g)*eff,hg))continue;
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
      if(k.dead||k.energyKcal<=0||hasAncestor(k,c.id)||!foodWorthwhile(c,Math.min(k.energyKcal,CORPSE_BITE_MAX_KCAL)*eff,hg))continue;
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
      if(animalGestatingCount(c)===0&&c.massKg>=c.maxMassKg*0.75&&c.energyKcal>starvationThresholdKcal(c)){c.gestatingCount=animalGroupSize(c);c.gestationYearsElapsed=0}
      if(c.gestationYearsElapsed>=0){
        const duration=gestationDuration(c.birthMassFraction,c.gestationYears),gestationYears=Math.min(yearsElapsed,Math.max(0,duration-c.gestationYearsElapsed));
        const investment=Math.min(eggInvestmentRateKcalPerYear(c)*gestationYears,Math.max(0,c.energyKcal-starvationThresholdKcal(c)));
        c.energyKcal-=investment;c.eggInvestmentKcal+=investment;energyUsedKcal+=investment;eggInvestmentEnergyUsedKcal+=investment;
        c.gestationYearsElapsed=Math.min(duration,c.gestationYearsElapsed+yearsElapsed);
        if(c.gestationYearsElapsed>=duration){
          const gestatingCount=animalGestatingCount(c);
          if(canAddEggClutch(eggClutchCount,gestatingCount)){
            const j=()=>1+(Math.random()*2-1)*m;
            const eggInvestmentKcal=c.eggInvestmentKcal,parentMassKg=animalMemberMaxMassKg(c),eggR=eggRadiusForParent(parentMassKg),offspring=sampleGroupOffspringCount(c.averageEggs,gestatingCount),averageEggs=mutateAverageEggs(c.averageEggs,m),offspringGestationYears=mutateGestationYears(c.gestationYears,m),birthMassFraction=clamp(c.birthMassFraction*j(),...R.birthMassFraction);
            eggs.push({x:c.x,y:c.y,height:Math.max(seabedHeight(c.x,c.y),fishY(c)+c.h-eggR*0.95),ageYears:0,energyInvestedKcal:eggInvestmentKcal,energyKcal:eggInvestmentKcal,parentMassKg,offspring,parentClutches:gestatingCount,maxMassKg:clamp(animalMemberMaxMassKg(c)*j(),...R.massKg),diet:clamp(c.diet+(Math.random()*2-1)*m,0,1),bodyParts:mutateBodyParts(c.bodyParts,m),damage:mutateExponentialTrait(c.damage,m,R.damage),aggressiveness:mutateExponentialTrait(c.aggressiveness,m,R.aggressiveness),birthMassFraction,averageEggs,gestationYears:offspringGestationYears,gen:c.gen+1,ancestors:[...c.ancestors,c.id],parentAnimal:c,parentSpeciesId:c.speciesId,u:Math.random()*100,dead:false});
            eggClutchCount+=gestatingCount;
            c.eggInvestmentKcal=0;c.gestatingCount=0;c.gestationYearsElapsed=-1;c.kids++;
          }
        }
      }
      c.currentEnergyUsageKcalPerYear=energyUsedKcal/yearsElapsed;
      c.currentEnergyUsageBreakdownKcalPerYear={
        basal:basalEnergyUsedKcal/yearsElapsed,
        movement:movementEnergyUsedKcal/yearsElapsed,
        vision:visionEnergyUsedKcal/yearsElapsed,
        fins:finEnergyUsedKcal/yearsElapsed,
        agility:agilityEnergyUsedKcal/yearsElapsed,
        growth:growthEnergyUsedKcal/yearsElapsed,
        damage:damageEnergyUsedKcal/yearsElapsed,
        eggInvestment:eggInvestmentEnergyUsedKcal/yearsElapsed
      };
    }
  }
  if(profiling){const now=performance.now();recordSimulationPerformance('animalUpdates',now-phaseStartedAt);phaseStartedAt=now}
  for(const corpse of pendingCorpses)if(corpses.length<390)corpses.push(corpse);
  for(let i=0;i<nzoo;i++){
    const z=zooplankton[i];
    // Zooplankton converts phytoplankton mass directly into its own mass.
    // The feeding step removes the same bite mass from the phytoplankton cloud.
    if(z.dead)continue;
    let fed=false;
    if(z.massKg<PLANKTON_MAX_MASS_KG)forEachGridCandidate(phytoGrid,z.x,z.y,PLANKTON_INTERACTION_RADIUS_METERS,p=>{
      if(p.dead||p.massKg<=0)return;
      const dx=p.x-z.x,dy=p.y-z.y,dh=p.height-z.height;
      if(dx*dx+dy*dy+dh*dh>=PLANKTON_INTERACTION_RADIUS_METERS*PLANKTON_INTERACTION_RADIUS_METERS)return;
      const bite=Math.min(resourceBiteMassKg(p),PLANKTON_MAX_MASS_KG-z.massKg)*0.1;
      p.massKg-=bite;z.massKg+=bite;fed=true;
      if(p.massKg<PLANKTON_BITE_MASS_KG){p.dead=true;p.cause='consumed'}
      return false;
    });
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
        const groupMaxMassKg=g.maxMassKg*groupSize,group=mk(g.x,g.y,energyKcalPerHatchling*groupSize,groupMaxMassKg,g.diet,g.bodyParts,g.birthMassFraction,g.gen,true,g.ancestors,g.averageEggs,g.gestationYears,g.damage,g.aggressiveness);
        group.groupSize=groupSize;group.hitPoints=maxHitPoints(group);classifySpecies(group,g.parentSpeciesId);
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
  if(profiling){const now=performance.now();recordSimulationPerformance('resourceAndEggUpdates',now-phaseStartedAt);phaseStartedAt=now}
  for(const c of cs)if(c.dead)removeAnimalFromGrid(c);
  cs=splitStarvingAnimalGroups(splitOversizedAnimalGroups(cs.filter(c=>!c.dead).concat(born)));
  for(let i=0;i<cs.length;i++){
    const c=cs[i];
    if(animalIsInGrid(c)){c._animalIndex=i;updateAnimalGridPosition(c)}
    else addAnimalToGrid(c,i);
  }
  if(simulationStepCount%10===0)cs=mergeAnimalGroupsOnContact(cs,true);
  if(profiling){const now=performance.now();recordSimulationPerformance('grouping',now-phaseStartedAt);phaseStartedAt=now}
  collide(true);
  if(profiling){const now=performance.now();recordSimulationPerformance('collisions',now-phaseStartedAt);phaseStartedAt=now}
  historySampleElapsedYears+=yearsElapsed;
  while(historySampleElapsedYears>=HISTORY_SAMPLE_INTERVAL_YEARS){
    historySampleElapsedYears-=HISTORY_SAMPLE_INTERVAL_YEARS;
    hist.push(historySnapshot());
    while(hist.length&&hist[0].year<simulationYears-HISTORY_MAX_YEARS)hist.shift();
  }
  if(!cs.length)$('msg').textContent='Extinct. Press Reset to try again.';
  if(profiling){const now=performance.now();recordSimulationPerformance('history',now-phaseStartedAt);recordSimulationPerformance('step',now-stepStartedAt);simulationPerformanceProfile.steps++}
}
// animals are solid: overlapping pairs are pushed apart, the lighter one moves more
function collide(reuseAnimalGrid=false){
  const candidateIndices=[];
  const groundedCrawlers=new Set(cs.filter(c=>isCrawling(c)&&isOnSeabed(c)));
  if(!reuseAnimalGrid)buildAnimalGrid();
  for(let pass=0;pass<3;pass++){
    let changed=false;
    for(let i=0;i<cs.length;i++){
      const a=cs[i];candidateIndices.length=0;
      forEachGridCandidate(animalGrid,a.x,a.y,animalBodyRadius(a)+linearSizeFromMass(maxAnimalMemberMassKg)*0.8,b=>{
        const j=b._animalIndex;
        if(j>i)candidateIndices.push(j);
      });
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
    forEachGridCandidate(grid,c.x,c.y,cr+4.5,p=>{
      if(p.dead)return;
      const base=p.baseHeight||0;
      if(fishBottom>base+7.5||fishTop<base)return;
      const dx=c.x-p.x,dy=c.y-p.y,min=cr+seaweedCollisionRadius(p);
      if(Math.abs(dx)>min||Math.abs(dy)>min)return;
      const d2=dx*dx+dy*dy;if(d2>=min*min)return;
      const d=Math.sqrt(d2)||0.001,ov=min-d;
      c.x+=dx/d*ov;c.y+=dy/d*ov;
    });
    c.x=clamp(c.x,0,W);c.y=clamp(c.y,0,H);
    if(groundedCrawlers.has(c))c.h=seabedOffset(c);
    updateAnimalGridPosition(c);
  }
}
function avg(){
  let n=0;
  let sumSwimmingSpeed=0,sumGroundSpeed=0,sumAdultMassKg=0,sumDiet=0,sumVision=0,sumAgility=0,sumDamage=0,sumAggressiveness=0,sumBirthSize=0,sumAverageEggs=0,sumGestationYears=0,maxGeneration=0;
  for(const c of cs){
    const members=animalGroupSize(c);
    n+=members;
    sumSwimmingSpeed+=c.swimmingSpeed*members;
    sumGroundSpeed+=c.groundSpeed*members;
    sumAdultMassKg+=animalMemberMaxMassKg(c)*members;
    sumDiet+=c.diet*members;
    sumVision+=c.vision*members;
    sumAgility+=c.agility*members;
    sumDamage+=c.damage*members;
    sumAggressiveness+=c.aggressiveness*members;
    sumBirthSize+=c.birthMassFraction*members;
    sumAverageEggs+=c.averageEggs*members;
    sumGestationYears+=c.gestationYears*members;
    maxGeneration=Math.max(maxGeneration,c.gen);
  }
  const divisor=n||1;
  return{
    n,
    swimmingSpeed:sumSwimmingSpeed/divisor,
    groundSpeed:sumGroundSpeed/divisor,
    maxMassKg:sumAdultMassKg/divisor,
    diet:sumDiet/divisor,
    vision:sumVision/divisor,
    agility:sumAgility/divisor,
    damage:sumDamage/divisor,
    aggressiveness:sumAggressiveness/divisor,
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
const speciesRowElements=new Map(),genusRowElements=new Map();
let speciesTableHeaderView=null,speciesControlsView=null;
const speciesTraitHeaders=['Swimming speed (m/year)','Ground speed (m/year)','Max mass (kg)','Diet','Vision (m)','Agility','Damage (HP/kg)','Aggressiveness','Birth mass (% adult)','Average eggs','Gestation (years)'];
function updateSpeciesViewControls(){
  if(speciesControlsView===speciesListView)return;
  const isSpeciesView=speciesListView==='species';
  $('speciesTitle').textContent=isSpeciesView?'Most populous species':'Most populous genera';
  $('speciesTableLegend').textContent=isSpeciesView
    ?"Values show each species' fixed holotype; click a name for current averages and holotype details."
    :"Values show each genus founder's holotype; the founder species' living or extinct status is listed.";
  for(const button of document.querySelectorAll('#speciesViewControls [data-species-view]')){
    button.setAttribute('aria-pressed',String(button.dataset.speciesView===speciesListView));
  }
  speciesControlsView=speciesListView;
}
function updateSpeciesTableHead(){
  if(speciesTableHeaderView===speciesListView)return speciesListView==='species'?13:14;
  const headers=speciesListView==='species'
    ?['Species','Population',...speciesTraitHeaders]
    :['Genus','Population','Founding species status',...speciesTraitHeaders];
  const row=document.createElement('tr');
  for(const label of headers){
    const cell=document.createElement('th');cell.scope='col';cell.textContent=label;row.appendChild(cell);
  }
  $('speciesTableHead').replaceChildren(row);
  speciesTableHeaderView=speciesListView;
  return headers.length;
}
function holotypeTableValues(profile){
  return[
    formatCompactNumber(profile.swimmingSpeed,2),formatCompactNumber(profile.groundSpeed,3),formatCompactNumber(profile.maxMassKg,1),
    profile.diet.toFixed(2),formatCompactNumber(profile.vision,0),profile.agility.toFixed(2),
    profile.damage.toFixed(2),profile.aggressiveness.toFixed(2),
    `${(profile.birthMassFraction*100).toFixed(0)}%`,profile.averageEggs.toFixed(2),
    formatCompactNumber(profile.gestationYears,0)
  ];
}
function founderSpeciesStatus(genus,speciesById,speciesPopulations){
  const founder=speciesById.get(genus.foundingSpeciesId);
  if(!founder)return'Founding species record unavailable';
  const population=speciesPopulations.get(founder.id)||0;
  return`${founder.name}: ${population?`Living (${formatCompactNumber(population)})`:'Extinct'}`;
}
function updateTaxonRows(rows,tableColumns){
  const tbody=$('speciesRows'),isSpeciesView=speciesListView==='species';
  const rowElements=isSpeciesView?speciesRowElements:genusRowElements;
  if(!rows.length){
    for(const row of rowElements.values())row.remove();
    rowElements.clear();
    const emptyRow=document.createElement('tr'),emptyCell=document.createElement('td');
    emptyRow.dataset.empty='true';emptyCell.colSpan=tableColumns;
    emptyCell.textContent=isSpeciesView?'No living species.':'No living genera.';
    emptyRow.appendChild(emptyCell);tbody.replaceChildren(emptyRow);
    return;
  }
  for(const child of [...tbody.children])if(child.dataset.empty)child.remove();
  const activeIds=new Set(),orderedRows=[];
  for(const item of rows){
    const taxon=item.taxon,key=String(taxon.id);
    activeIds.add(key);
    let row=rowElements.get(key);
    if(!row){
      row=document.createElement('tr');
      const idAttribute=isSpeciesView?'speciesId':'genusId';
      row.dataset[idAttribute]=key;
      const nameCell=row.insertCell(),button=document.createElement('button');
      button.type='button';button.className='species-select';button.dataset[idAttribute]=key;
      nameCell.appendChild(button);
      for(let i=1;i<tableColumns;i++)row.insertCell();
      rowElements.set(key,row);
    }
    const values=[
      taxon.name,formatCompactNumber(item.population),
      ...(isSpeciesView?[]:[item.founderStatus]),
      ...holotypeTableValues(isSpeciesView?taxon.holotype:taxon.foundingHolotype)
    ];
    const button=row.cells[0].firstElementChild;
    if(button.textContent!==values[0])button.textContent=values[0];
    for(let i=1;i<values.length;i++)if(row.cells[i].textContent!==values[i])row.cells[i].textContent=values[i];
    orderedRows.push(row);
  }
  for(const [id,row] of rowElements)if(!activeIds.has(id)){row.remove();rowElements.delete(id)}
  for(let i=0;i<orderedRows.length;i++){
    const current=tbody.children[i];
    if(current!==orderedRows[i])tbody.insertBefore(orderedRows[i],current||null);
  }
}
function currentTaxonAverages(taxonType,taxonId,speciesById){
  const sums={population:0,swimmingSpeed:0,groundSpeed:0,maxMassKg:0,diet:0,vision:0,visionAngleDegrees:0,agility:0,damage:0,aggressiveness:0,birthMassFraction:0,averageEggs:0,gestationYears:0};
  const cladeGenusIds=taxonType==='clade'?cladeDescendantIds(taxonId):null;
  for(const member of cs){
    if(member.dead)continue;
    const memberSpecies=speciesById.get(member.speciesId);
    if(!memberSpecies||(taxonType==='species'?member.speciesId!==taxonId:taxonType==='clade'?!cladeGenusIds.has(memberSpecies.genusId):memberSpecies.genusId!==taxonId))continue;
    const count=animalGroupSize(member);
    sums.population+=count;
    sums.swimmingSpeed+=member.swimmingSpeed*count;
    sums.groundSpeed+=member.groundSpeed*count;
    sums.maxMassKg+=animalMemberMaxMassKg(member)*count;
    sums.diet+=member.diet*count;
    sums.vision+=member.vision*count;
    sums.visionAngleDegrees+=member.visionHalfAngle*360/Math.PI*count;
    sums.agility+=member.agility*count;
    sums.damage+=member.damage*count;
    sums.aggressiveness+=member.aggressiveness*count;
    sums.birthMassFraction+=member.birthMassFraction*count;
    sums.averageEggs+=member.averageEggs*count;
    sums.gestationYears+=member.gestationYears*count;
  }
  if(!sums.population)return null;
  for(const key of Object.keys(sums))if(key!=='population')sums[key]/=sums.population;
  return sums;
}
function speciesTraitEntries(profile){
  const bodyPartEntries=profile.bodyParts?Object.entries(BODY_PART_SLOTS).map(([id,slot])=>[slot.label,describeBodyPart(slot,profile.bodyParts[id])]):[];
  return[
    ...bodyPartEntries,
    ['Swimming speed',`${formatCompactNumber(profile.swimmingSpeed,2)} m/year`],
    ['Ground speed',`${formatCompactNumber(profile.groundSpeed,3)} m/year`],
    ['Maximum mass',`${formatCompactNumber(profile.maxMassKg,2)} kg`],
    ['Diet',`${profile.diet.toFixed(2)} (${dietName(profile.diet)})`],
    ['Vision',`${formatCompactNumber(profile.vision,1)} m · ${formatCompactNumber(profile.visionAngleDegrees,0)}°`],
    ['Agility',formatCompactNumber(profile.agility,2)],
    ['Damage',`${formatCompactNumber(profile.damage,2)} HP/kg`],
    ['Aggressiveness',formatCompactNumber(profile.aggressiveness,2)],
    ['Birth mass',`${(profile.birthMassFraction*100).toFixed(1)}% of adult`],
    ['Average eggs',formatCompactNumber(profile.averageEggs,2)],
    ['Gestation',`${formatCompactNumber(profile.gestationYears,1)} years`]
  ];
}
function cladesForGenus(genusId){
  const clades=[],visited=new Set(),byId=new Map(genera.map(genus=>[genus.id,genus]));
  while(genusId!==null){
    if(visited.has(genusId))throw new Error(`Cyclic clade lineage at genus id: ${genusId}`);
    visited.add(genusId);
    const genus=byId.get(genusId);
    if(!genus)throw new Error(`Unknown clade genus id: ${genusId}`);
    clades.push(genus.pluralName);
    genusId=genus.parentGenusId;
  }
  return clades;
}
function cladeDescendantIds(genusId){
  const children=new Map(),ids=new Set(genera.map(genus=>genus.id));
  if(!ids.has(genusId))throw new Error(`Unknown clade genus id: ${genusId}`);
  for(const genus of genera){
    if(genus.parentGenusId===null)continue;
    if(!ids.has(genus.parentGenusId))throw new Error(`Unknown clade parent id: ${genus.parentGenusId}`);
    if(!children.has(genus.parentGenusId))children.set(genus.parentGenusId,[]);
    children.get(genus.parentGenusId).push(genus.id);
  }
  const descendants=new Set(),pending=[genusId];
  while(pending.length){
    const id=pending.pop();
    if(descendants.has(id))throw new Error(`Cyclic clade lineage at genus id: ${id}`);
    descendants.add(id);
    for(const child of children.get(id)||[])pending.push(child);
  }
  return descendants;
}
function cladogramLayout(clades,currentYear,zoom=1){
  const nodes=new Map(),roots=[];
  for(const genus of clades){
    if(nodes.has(genus.id)||!Number.isFinite(genus.foundingYear)||genus.foundingYear<0)throw new Error(`Invalid clade record: ${genus.id}`);
    nodes.set(genus.id,{genus,children:[],score:genus.holotypeProfile.reduce((sum,value)=>sum+value,0)});
  }
  for(const node of nodes.values()){
    if(node.genus.parentGenusId===null)roots.push(node);
    else{
      const parent=nodes.get(node.genus.parentGenusId);
      if(!parent||parent.genus.foundingYear>node.genus.foundingYear)throw new Error(`Invalid parent for clade: ${node.genus.id}`);
      parent.children.push(node);
    }
  }
  const compare=(a,b)=>a.score-b.score||a.genus.id-b.genus.id;
  roots.sort(compare);
  for(const node of nodes.values())node.children.sort(compare);
  const ordered=[],pending=roots.slice().reverse();
  while(pending.length){
    const node=pending.pop();
    ordered.push(node);
    for(let i=node.children.length-1;i>=0;i--)pending.push(node.children[i]);
  }
  if(ordered.length!==nodes.size)throw new Error('Invalid cyclic clade lineage');
  let latest=Math.max(1000,currentYear);
  for(const node of ordered)latest=Math.max(latest,node.genus.foundingYear);
  const tick=niceScaleLength(latest/5),maxYear=Math.max(tick*5,Math.ceil(latest/tick)*tick);
  const plotHeight=(Math.max(680,Math.min(12000,maxYear*0.02))-60)*zoom,height=plotHeight+60,spacing=140*zoom;
  let contentHeight=height;
  for(let i=0;i<ordered.length;i++){
    const node=ordered[i];
    node.x=130+i*spacing;
    node.y=30+node.genus.foundingYear/maxYear*plotHeight;
    const neighbors=[];
    for(let j=i-1;j>=0&&node.x-ordered[j].x<210;j--)neighbors.push(ordered[j]);
    let offset=0;
    while(true){
      const candidates=offset?[node.y+offset,node.y-offset]:[node.y];
      const available=candidates.find(y=>y>=14&&neighbors.every(other=>Math.abs(other.labelY-y)>=28));
      if(available!==undefined){node.labelY=available;break}
      offset+=28;
    }
    contentHeight=Math.max(contentHeight,node.labelY+14);
  }
  return{ordered,nodes,tick,maxYear,height,contentHeight,spacing,width:Math.max(350,130+Math.max(0,ordered.length-1)*spacing+220)};
}
// Rank equal-significance clades by creation order so ancestors precede descendants.
function visibleCladogramClades(clades,stats,hideExtinct,zoom){
  const eligible=clades.filter(genus=>!hideExtinct||stats.get(genus.id).living);
  const limit=Math.min(eligible.length,Math.max(5,Math.ceil(Math.min(eligible.length,80*Math.max(1,zoom))*Math.min(1,zoom))));
  const ranked=eligible.slice().sort((a,b)=>stats.get(b.id).species-stats.get(a.id).species||a.id-b.id);
  const selected=new Set(ranked.slice(0,limit).map(genus=>genus.id));
  return{clades:eligible.filter(genus=>selected.has(genus.id)),eligibleCount:eligible.length,minimumSpecies:limit?stats.get(ranked[limit-1].id).species:0};
}
// Species counts include descendant clades and every species record ever created;
// a clade is living while any animal or egg belongs to one of its species.
function cladeStatistics(){
  const livingSpecies=new Set(),stats=new Map(genera.map(genus=>[genus.id,{species:0,living:false}]));
  for(const animal of cs)if(!animal.dead&&animal.speciesId!=null)livingSpecies.add(animal.speciesId);
  for(const egg of eggs)if(!egg.dead&&egg.parentSpeciesId!=null)livingSpecies.add(egg.parentSpeciesId);
  for(const item of species){
    const stat=stats.get(item.genusId);
    if(!stat)throw new Error(`Unknown genus id for species: ${item.genusId}`);
    stat.species++;
    if(livingSpecies.has(item.id))stat.living=true;
  }
  // Parents are always created before their children, so one reverse pass accumulates descendants.
  for(let i=genera.length-1;i>=0;i--){
    const genus=genera[i];
    if(genus.parentGenusId===null)continue;
    const parent=stats.get(genus.parentGenusId),stat=stats.get(genus.id);
    if(!parent)throw new Error(`Invalid parent for clade: ${genus.id}`);
    parent.species+=stat.species;parent.living=parent.living||stat.living;
  }
  return stats;
}
function pruneExtinctClades(){
  const stats=cladeStatistics(),removed=new Set();
  for(const genus of genera){
    const stat=stats.get(genus.id);
    if(!stat.living&&stat.species<cladeSignificance)removed.add(genus.id);
  }
  if(!removed.size)return 0;
  const removedSpecies=new Set(species.filter(item=>removed.has(item.genusId)).map(item=>item.id));
  genera=genera.filter(genus=>!removed.has(genus.id));
  species=species.filter(item=>!removedSpecies.has(item.id));
  if(removed.has(selectedGenusId))selectedGenusId=null;
  if(removed.has(selectedCladeId))selectedCladeId=null;
  if(removedSpecies.has(selectedSpeciesId))selectedSpeciesId=null;
  cladogramRevision++;
  return removed.size;
}
function updateCladogram(){
  const latest=Math.max(1000,simulationYears),tick=niceScaleLength(latest/5);
  const maxYear=Math.max(tick*5,Math.ceil(latest/tick)*tick);
  const stats=cladeStatistics(),hideExtinct=$('cladogramHideExtinct').checked;
  const visible=visibleCladogramClades(genera,stats,hideExtinct,cladogramZoom);
  const statusKey=genera.map(genus=>{const stat=stats.get(genus.id);return`${stat.species}${stat.living?'':'x'}`}).join(',');
  const key=`${cladogramRevision}|${maxYear}|${tick}|${hideExtinct}|${cladogramZoom}|${statusKey}`;
  $('cladogramVisibility').textContent=visible.clades.length<visible.eligibleCount
    ?`Showing ${visible.clades.length} of ${visible.eligibleCount} clades; at least ${visible.minimumSpecies} species (ties may be limited).`
    :`Showing all ${visible.eligibleCount} eligible clades.`;
  if(key!==lastCladogramKey){
    const layout=cladogramLayout(visible.clades,simulationYears,cladogramZoom);
    const tree=$('cladogramTree'),svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    tree.style.width=`${layout.width}px`;tree.style.height=`${layout.contentHeight}px`;
    svg.setAttribute('width',layout.width);svg.setAttribute('height',layout.contentHeight);svg.setAttribute('aria-hidden','true');
    const line=(tag,attributes,className)=>{
      const element=document.createElementNS('http://www.w3.org/2000/svg',tag);
      for(const [name,value] of Object.entries(attributes))element.setAttribute(name,value);
      element.setAttribute('class',className);svg.appendChild(element);return element;
    };
    line('path',{d:`M 92 30 V ${layout.height-30}`},'clade-axis');
    for(let year=0;year<=layout.maxYear;year+=layout.tick){
      const y=30+year/layout.maxYear*(layout.height-60);
      line('path',{d:`M 85 ${y} H 98`},'clade-axis');
      const text=line('text',{x:80,y:y+4,'text-anchor':'end'},'clade-tick');
      text.textContent=formatCompactNumber(year);
    }
    const buttons=document.createDocumentFragment();
    for(const node of layout.ordered){
      const parent=layout.nodes.get(node.genus.parentGenusId);
      if(parent)line('path',{d:`M ${parent.x} ${parent.y} V ${node.y} H ${node.x}`},'clade-branch');
      if(node.labelY!==node.y)line('path',{d:`M ${node.x} ${node.y} H ${node.x+8} V ${node.labelY}`},'clade-label-line');
      line('circle',{cx:node.x,cy:node.y,r:4.5},'clade-dot');
      const button=document.createElement('button');
      button.type='button';button.className='clade-node';button.dataset.cladeId=node.genus.id;
      button.style.left=`${node.x+10}px`;button.style.top=`${node.labelY-14}px`;
      const stat=stats.get(node.genus.id);
      if(!stat.living){
        const cross=document.createElement('span');
        cross.className='clade-extinct';cross.textContent='†';cross.title='Extinct';
        button.appendChild(cross);
      }
      const label=document.createElement('span');
      label.className='clade-label';label.textContent=`${node.genus.pluralName} (${formatCompactNumber(stat.species)})`;
      button.appendChild(label);button.title=label.textContent;
      button.setAttribute('aria-label',`${node.genus.pluralName}, ${stat.species} species${stat.living?'':', extinct'}, founded in year ${formatCompactNumber(node.genus.foundingYear,1)}`);
      button.setAttribute('aria-pressed',String(node.genus.id===selectedCladeId));
      buttons.appendChild(button);
    }
    tree.replaceChildren(svg,buttons);
    lastCladogramLayout=layout;
    lastCladogramKey=key;
  }
  updateCladeDetails();
}
function updateCladeDetails(){
  const current=genera.find(genus=>genus.id===selectedCladeId),details=$('cladeDetails');
  details.hidden=!current;$('cladogramHint').hidden=!!current;
  if(!current)return;
  const speciesById=new Map(species.map(item=>[item.id,item])),averages=currentTaxonAverages('clade',current.id,speciesById);
  const founder=speciesById.get(current.foundingSpeciesId);
  const founderPopulation=founder?cs.reduce((sum,animal)=>sum+(!animal.dead&&animal.speciesId===founder.id?animalGroupSize(animal):0),0):0;
  const cladeStat=cladeStatistics().get(current.id);
  $('cladeDetailName').textContent=`${cladeStat.living?'':'† '}${current.pluralName} (${formatCompactNumber(cladeStat.species)})`;
  $('cladeDetailPopulation').textContent=`Living clade population: ${formatCompactNumber(averages?averages.population:0)}`;
  $('cladeFounderStatus').textContent=founder?`Founding species ${founder.name}: ${founderPopulation?`Living (${formatCompactNumber(founderPopulation)})`:'Extinct'}`:'Founding species record unavailable.';
  $('cladeNoLiving').hidden=!!averages;
  $('cladeCurrentAverages').innerHTML=averages?speciesTraitEntries(averages).map(([label,value])=>`<div><dt>${label}</dt><dd>${value}</dd></div>`).join(''):'';
  $('cladeHolotype').innerHTML=speciesTraitEntries(current.foundingHolotype).map(([label,value])=>`<div><dt>${label}</dt><dd>${value}</dd></div>`).join('');
  $('cladeAncestry').replaceChildren(...cladesForGenus(current.id).map(name=>{const item=document.createElement('li');item.textContent=name;return item}));
  renderHolotypePreview(cladeHolotypePreview,current.foundingHolotype);
}
$('cladogramHideExtinct').addEventListener('change',()=>{lastCladogramKey=null;updateCladogram()});
$('cladeSignificance').addEventListener('change',event=>{
  const value=Math.floor(Number(event.target.value));
  cladeSignificance=Number.isFinite(value)&&value>=0?value:0;
  event.target.value=cladeSignificance;
});
$('pruneClades').addEventListener('click',()=>{
  const removed=pruneExtinctClades();
  updateCladogram();
  $('cladogramPruneStatus').textContent=`Pruned ${removed} extinct clade${removed===1?'':'s'}.`;
});
$('cladogramScroll').addEventListener('wheel',event=>{
  event.preventDefault();
  const scroll=event.currentTarget,box=scroll.getBoundingClientRect(),mx=event.clientX-box.left,my=event.clientY-box.top;
  const delta=event.deltaMode===1?event.deltaY*33:event.deltaMode===2?event.deltaY*scroll.clientHeight:event.deltaY;
  const next=clamp(cladogramZoom*Math.exp(-delta*0.0015),0.2,4);
  if(next===cladogramZoom)return;
  if(!lastCladogramLayout)updateCladogram();
  const old=lastCladogramLayout,x=scroll.scrollLeft+mx,y=scroll.scrollTop+my;
  cladogramZoom=next;updateCladogram();
  const layout=lastCladogramLayout;
  let anchor=null;
  if(x>=130)for(const node of old.ordered){
    if(layout.nodes.has(node.genus.id)&&(!anchor||Math.abs(node.x-x)<Math.abs(anchor.x-x)))anchor=node;
  }
  const newX=anchor?layout.nodes.get(anchor.genus.id).x+(x-anchor.x)*layout.spacing/old.spacing:x;
  scroll.scrollLeft=newX-mx;
  scroll.scrollTop=30+(y-30)*(layout.height-60)/(old.height-60)-my;
},{passive:false});
let cladogramDrag=null,cladogramSuppressClick=false;
const cladogramScroll=$('cladogramScroll');
cladogramScroll.addEventListener('pointerdown',event=>{
  if(event.button!==0||event.clientX>=cladogramScroll.getBoundingClientRect().left+cladogramScroll.clientWidth||
    event.clientY>=cladogramScroll.getBoundingClientRect().top+cladogramScroll.clientHeight)return;
  cladogramDrag={pointerId:event.pointerId,x:event.clientX,y:event.clientY,left:cladogramScroll.scrollLeft,top:cladogramScroll.scrollTop,dragging:false};
});
cladogramScroll.addEventListener('pointermove',event=>{
  if(!cladogramDrag||event.pointerId!==cladogramDrag.pointerId)return;
  const dx=event.clientX-cladogramDrag.x,dy=event.clientY-cladogramDrag.y;
  if(!cladogramDrag.dragging&&Math.hypot(dx,dy)>4){
    cladogramDrag.dragging=true;cladogramScroll.setPointerCapture(event.pointerId);
    cladogramScroll.classList.add('dragging');
  }
  if(cladogramDrag.dragging){
    event.preventDefault();
    cladogramScroll.scrollLeft=cladogramDrag.left-dx;cladogramScroll.scrollTop=cladogramDrag.top-dy;
  }
});
function endCladogramDrag(event){
  if(!cladogramDrag||event.pointerId!==cladogramDrag.pointerId)return;
  cladogramSuppressClick=cladogramDrag.dragging;
  cladogramDrag=null;cladogramScroll.classList.remove('dragging');
  if(cladogramScroll.hasPointerCapture(event.pointerId))cladogramScroll.releasePointerCapture(event.pointerId);
  if(cladogramSuppressClick)setTimeout(()=>{cladogramSuppressClick=false},0);
}
cladogramScroll.addEventListener('pointerup',endCladogramDrag);
cladogramScroll.addEventListener('pointercancel',endCladogramDrag);
cladogramScroll.addEventListener('click',event=>{
  if(cladogramSuppressClick){event.preventDefault();event.stopPropagation();cladogramSuppressClick=false}
},true);
$('cladogramTree').addEventListener('click',event=>{
  const button=event.target.closest('button[data-clade-id]');
  if(!button)return;
  const previous=$('cladogramTree').querySelector('[aria-pressed="true"]');
  if(previous)previous.setAttribute('aria-pressed','false');
  selectedCladeId=Number(button.dataset.cladeId);
  button.setAttribute('aria-pressed','true');
  updateCladeDetails();
});
function updateSpeciesDetails(speciesById,speciesPopulations,genusPopulations){
  const details=$('speciesDetails'),isSpeciesView=speciesListView==='species';
  const current=isSpeciesView
    ?species.find(item=>item.id===selectedSpeciesId)
    :genera.find(item=>item.id===selectedGenusId);
  if(!current){details.hidden=true;return}
  const population=isSpeciesView
    ?speciesPopulations.get(current.id)||0
    :genusPopulations.get(current.id)||0;
  if(!population){details.hidden=true;return}
  const holotype=isSpeciesView?current.holotype:current.foundingHolotype;
  const averages=currentTaxonAverages(isSpeciesView?'species':'genus',current.id,speciesById);
  if(!averages){details.hidden=true;return}
  const founder=isSpeciesView?null:speciesById.get(current.foundingSpeciesId);
  details.hidden=false;
  $('speciesDetailName').textContent=isSpeciesView?current.name:`${current.name} genus`;
  $('speciesDetailPopulation').textContent=`Living ${isSpeciesView?'species':'genus'} population: ${formatCompactNumber(population)}`;
  const founderStatus=$('speciesFounderStatus');
  founderStatus.hidden=isSpeciesView;
  founderStatus.textContent=founder
    ?`Founding species ${founder.name}: ${speciesPopulations.get(founder.id)?`Living (${formatCompactNumber(speciesPopulations.get(founder.id))})`:'Extinct'}`
    :'Founding species record unavailable.';
  $('speciesCurrentAveragesTitle').textContent=`Current living ${isSpeciesView?'species':'genus'} averages`;
  $('speciesHolotypeTitle').textContent=isSpeciesView?'Species holotype':'Genus founding holotype';
  $('speciesHolotypeModelCaption').textContent=isSpeciesView?'Species holotype model':'Genus founding holotype model';
  $('speciesCurrentAverages').innerHTML=speciesTraitEntries(averages).map(([label,value])=>`<div><dt>${label}</dt><dd>${value}</dd></div>`).join('');
  $('speciesHolotype').innerHTML=speciesTraitEntries(holotype).map(([label,value])=>`<div><dt>${label}</dt><dd>${value}</dd></div>`).join('');
  $('speciesAncestryTitle').textContent='Clades (most recent first)';
  const clades=cladesForGenus(isSpeciesView?current.genusId:current.id);
  $('speciesAncestry').replaceChildren(...clades.map(name=>{const item=document.createElement('li');item.textContent=name;return item}));
  renderSpeciesHolotype(holotype);
}
function updateSpeciesTable(){
  updateSpeciesViewControls();
  const tableColumns=updateSpeciesTableHead();
  const speciesById=new Map(species.map(item=>[item.id,item]));
  const speciesPopulations=new Map(),genusPopulations=new Map();
  for(const animal of cs){
    if(animal.dead)continue;
    const animalSpecies=speciesById.get(animal.speciesId);
    if(!animalSpecies)continue;
    const population=animalGroupSize(animal);
    speciesPopulations.set(animalSpecies.id,(speciesPopulations.get(animalSpecies.id)||0)+population);
    genusPopulations.set(animalSpecies.genusId,(genusPopulations.get(animalSpecies.genusId)||0)+population);
  }
  const rows=[];
  if(speciesListView==='species'){
    for(const [id,population] of speciesPopulations){
      const taxon=speciesById.get(id);
      if(taxon)rows.push({taxon,population});
    }
  }else{
    const generaById=new Map(genera.map(item=>[item.id,item]));
    for(const [id,population] of genusPopulations){
      const taxon=generaById.get(id);
      if(taxon)rows.push({taxon,population,founderStatus:founderSpeciesStatus(taxon,speciesById,speciesPopulations)});
    }
  }
  rows.sort((a,b)=>b.population-a.population||a.taxon.name.localeCompare(b.taxon.name));
  updateTaxonRows(rows.slice(0,8),tableColumns);
  updateSpeciesDetails(speciesById,speciesPopulations,genusPopulations);
}
function setSpeciesListView(view){
  if(view!=='species'&&view!=='genus')return;
  if(view===speciesListView)return;
  speciesListView=view;selectedSpeciesId=null;selectedGenusId=null;
  speciesRowElements.clear();genusRowElements.clear();
  $('speciesRows').replaceChildren();
  $('speciesDetails').hidden=true;
  updateSpeciesTable();
}
for(const button of document.querySelectorAll('#speciesViewControls [data-species-view]')){
  button.addEventListener('click',()=>setSpeciesListView(button.dataset.speciesView));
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
  if(type==='animal')return linearSizeFromMass(animalMemberMassKg(item))*item.visualScale*1.4+4;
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
  const speciesButton=event.target.closest('button[data-species-id]');
  const genusButton=event.target.closest('button[data-genus-id]');
  if(!speciesButton&&!genusButton)return;
  let candidates;
  if(speciesButton){
    const speciesId=Number(speciesButton.dataset.speciesId);
    candidates=cs.filter(c=>c.speciesId===speciesId);
    if(!candidates.length){$('msg').textContent='No living animals remain in this species.';return}
    selectedSpeciesId=speciesId;selectedGenusId=null;
  }else{
    const genusId=Number(genusButton.dataset.genusId);
    const memberSpeciesIds=new Set(species.filter(item=>item.genusId===genusId).map(item=>item.id));
    candidates=cs.filter(c=>memberSpeciesIds.has(c.speciesId));
    if(!candidates.length){$('msg').textContent='No living animals remain in this genus.';return}
    selectedSpeciesId=null;selectedGenusId=genusId;
  }
  updateSpeciesTable();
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
  ['Fin upkeep',c.currentEnergyUsageBreakdownKcalPerYear.fins],
  ['Agility upkeep',c.currentEnergyUsageBreakdownKcalPerYear.agility],
  ['Damage upkeep',c.currentEnergyUsageBreakdownKcalPerYear.damage],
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
      row('Swimming speed (m/year)',sel.swimmingSpeed.toFixed(2),(sel.swimmingSpeed-R.swimmingSpeed[0])/(R.swimmingSpeed[1]-R.swimmingSpeed[0]))+
      row('Ground speed (m/year)',sel.groundSpeed.toFixed(3))+
      row('Movement type',`${isCrawling(sel)?'Crawling':'Swimming'}${sel.sprintingThisStep||sel.sprintYearsRemaining>0?' · Sprinting':''}`)+
      row('Agility',sel.agility.toFixed(2),(sel.agility-R.agility[0])/(R.agility[1]-R.agility[0]),agilityTooltip(sel))+
      row('Damage (HP/kg)',`${formatCompactNumber(sel.damage,2)} · ${formatCompactNumber(animalAttackDamage(sel),2)} HP/bite`,(sel.damage-R.damage[0])/(R.damage[1]-R.damage[0]),`Inherited damage per kilogram of member mass. Each member's bite damage scales with its mass and massScaleEfficiency, and costs ${formatCompactNumber(DAMAGE_UPKEEP_KCAL_PER_TRAIT_UNIT_PER_YEAR,2)} kcal per damage-trait unit per year.`)+
      row('Aggressiveness',sel.aggressiveness.toFixed(2),(sel.aggressiveness-R.aggressiveness[0])/(R.aggressiveness[1]-R.aggressiveness[0]),'Targets live prey whose member mass is no more than this multiple of the hunter’s member mass. This trait has no energy upkeep.')+
      row('Average number of eggs',formatCompactNumber(sel.averageEggs,2),averageEggsNormalized(sel.averageEggs),'Genetic mean: 1–100 eggs per animal per clutch; Poisson-sampled, so an individual clutch can be zero. No upkeep cost.')+
      row('Gestation time (years)',formatCompactNumber(sel.gestationYears),gestationYearsNormalized(sel.gestationYears),'Inherited base duration, deterministic and log-scale mutated from 100 to 10,000 years. Actual duration scales with birth mass and sets the egg-investment period.')+
      massRows+
      row('Hit points',`${formatCompactNumber(sel.hitPoints,1)} / ${formatCompactNumber(maxHitPoints(sel),1)} per member`,sel.hitPoints/maxHitPoints(sel),`Health scales with current member mass and massScaleEfficiency, and regenerates by ${(HIT_POINT_REGENERATION_FRACTION_PER_YEAR*100).toFixed(1)}% of maximum per simulation year.`)+
      row('Diet',sel.diet.toFixed(2),sel.diet,dietTooltip(sel))+altitudeRow(fishY(sel)+sel.h,sel.x,sel.y)+
      row('Eyes',describeBodyPart(BODY_PART_SLOTS.eyes,sel.bodyParts.eyes),null,'Vision range and cone are derived from the eye body-part blend.')+
      row('Tail',describeBodyPart(BODY_PART_SLOTS.tail,sel.bodyParts.tail),null,'Tail, limbs and back determine swimming speed, agility and fin upkeep; tails and limbs can also increase ground speed.')+
      row('Limbs',describeBodyPart(BODY_PART_SLOTS.limbs,sel.bodyParts.limbs))+
      row('Back',describeBodyPart(BODY_PART_SLOTS.back,sel.bodyParts.back))+
      row('Vision range (m)',`${sel.vision.toFixed(0)} · ${Math.round(sel.visionHalfAngle*360/Math.PI)}°`,(sel.vision-R.vision[0])/(R.vision[1]-R.vision[0]))+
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
      row('Agility',bodyPartDerivedStats(sel.bodyParts).agility.toFixed(2))+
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
