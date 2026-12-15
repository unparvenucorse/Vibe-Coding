// Shared constants and helpers
//
// This file deliberately contains no Three.js code and no DOM-only behavior.
// It provides the simulation's vocabulary: world dimensions, allowed genetic
// ranges, energy formulas, and small mathematical helpers used by several
// other files. Loading this file before the renderer and simulation is required.
//
// Concrete units used by the simulation:
// - world coordinates, vision, and model dimensions are meters;
// - organism/resource mass is kilograms;
// - stored energy is kilocalories (kcal);
// - simulation time, age, growth, and movement rates are measured in years.
//
// A few comments below define conservation rules. Those rules are important:
// eating may only transfer or lose energy, and it must never create energy.
//
const BASE_WORLD_WIDTH_METERS=1600,BASE_WORLD_DEPTH_METERS=960,OCEAN_SURFACE_METERS=100,$=id=>document.getElementById(id);
const ANIMAL_VISUAL_SCALE=0.8;
const AVERAGE_EGGS_MIN=1,AVERAGE_EGGS_MAX=100;
const GESTATION_YEARS_MIN=100,GESTATION_YEARS_MAX=10000,DEFAULT_GESTATION_YEARS=1000;
// ---------- body parts ----------
// A slot (for example the eyes) is a graph of ideal body-part nodes. An animal never
// stores a node; its gene is a position on one edge: {from,to,t}, where t=0 is the pure
// `from` part and t=1 the pure `to` part. Stats and models are proportional blends of
// the two ends, and mutation walks along edges, continuing onto a connected edge when it
// passes a node. Edges are undirected but each is listed once, in its canonical direction.
const bodyPartEdgeIndex=(slot,from,to)=>slot.edges.findIndex(edge=>edge[0]===from&&edge[1]===to);
function makeBodyPartGene(slot,from,to,t){
  if(bodyPartEdgeIndex(slot,from,to)<0)throw new Error(`Unknown body-part edge: ${from} to ${to}`);
  if(!Number.isFinite(t)||t<0||t>1)throw new Error(`Body-part progress must be between 0 and 1: ${t}`);
  return Object.freeze({from,to,t});
}
// The pure node as a gene, placed on the first edge that touches it.
function bodyPartNodeGene(slot,nodeId){
  if(!slot.nodes[nodeId])throw new Error(`Unknown body-part node: ${nodeId}`);
  const edge=slot.edges.find(candidate=>candidate[0]===nodeId||candidate[1]===nodeId);
  if(!edge)throw new Error(`Body-part node has no edges: ${nodeId}`);
  return makeBodyPartGene(slot,edge[0],edge[1],edge[0]===nodeId?0:1);
}
const defaultBodyParts=()=>Object.freeze(Object.fromEntries(Object.entries(BODY_PART_SLOTS).map(([id,slot])=>[id,bodyPartNodeGene(slot,slot.defaultNode)])));
function bodyPartNodeWeights(slot,gene){
  const weights={};
  for(const id of Object.keys(slot.nodes))weights[id]=0;
  weights[gene.from]+=1-gene.t;weights[gene.to]+=gene.t;
  return weights;
}
function blendBodyPartProperties(slot,gene,property){
  const result={},from=slot.nodes[gene.from],to=slot.nodes[gene.to];
  if(!from||!to)throw new Error(`Unknown body-part gene: ${gene.from} to ${gene.to}`);
  for(const key of Object.keys(from[property]))result[key]=from[property][key]*(1-gene.t)+to[property][key]*gene.t;
  return result;
}
const bodyPartStats=(slot,gene)=>blendBodyPartProperties(slot,gene,'stats');
function bodyPartAnimationWeight(bodyParts,animation){
  let weight=0;
  for(const [id,slot] of Object.entries(BODY_PART_SLOTS)){
    const gene=bodyParts[id],from=slot.nodes[gene.from],to=slot.nodes[gene.to];
    weight+=(from.animations&&from.animations[animation]||0)*(1-gene.t)+(to.animations&&to.animations[animation]||0)*gene.t;
  }
  return Math.min(1,weight);
}
function inchwormStretch(c,years,phase=0){
  const weight=bodyPartAnimationWeight(c.bodyParts,'inchworm');
  if(!weight||!(c.currentMovementSpeed>0))return 1;
  return 1+0.18*weight*Math.sin(years*0.1*weight+phase);
}
function mutateBodyPartGene(slot,gene,magnitude,random=Math.random){
  if(magnitude===0)return gene;
  let edge=slot.edges[bodyPartEdgeIndex(slot,gene.from,gene.to)],position=gene.t+(random()*2-1)*magnitude;
  // Passing an end node continues onto a random connected edge (or reflects back); the walk stays inside [0,1].
  for(let hops=0;(position<0||position>1)&&hops<8;hops++){
    const node=position>1?edge[1]:edge[0],overshoot=Math.min(1,position>1?position-1:-position);
    const choices=slot.edges.filter(candidate=>candidate[0]===node||candidate[1]===node),choice=choices[Math.min(choices.length-1,Math.floor(random()*choices.length))];
    position=choice[0]===node?overshoot:1-overshoot;
    edge=choice;
  }
  return makeBodyPartGene(slot,edge[0],edge[1],clamp(position,0,1));
}
function mutateBodyParts(bodyParts,magnitude,random=Math.random){
  return Object.freeze(Object.fromEntries(Object.entries(BODY_PART_SLOTS).map(([id,slot])=>[id,mutateBodyPartGene(slot,bodyParts[id],magnitude,random)])));
}
// Average positions by member count along a shortest path of unit-length edges.
// Body-part graphs are required to be connected.
function blendBodyPartGenes(slot,a,weightA,b,weightB,random=Math.random){
  if(!(weightA>0&&weightB>0&&Number.isFinite(weightA)&&Number.isFinite(weightB)))throw new Error('Body-part weights must be positive and finite');
  if(bodyPartEdgeIndex(slot,a.from,a.to)<0||bodyPartEdgeIndex(slot,b.from,b.to)<0)throw new Error('Cannot average an unknown body-part edge');
  if(a.from===b.from&&a.to===b.to)return makeBodyPartGene(slot,a.from,a.to,(a.t*weightA+b.t*weightB)/(weightA+weightB));
  const adjacency=new Map(Object.keys(slot.nodes).map(id=>[id,[]]));
  for(const [from,to] of slot.edges){
    if(!adjacency.has(from)||!adjacency.has(to))throw new Error(`Unknown body-part edge node: ${from} to ${to}`);
    adjacency.get(from).push(to);adjacency.get(to).push(from);
  }
  const distances=target=>{
    const result=new Map([[target,0]]),queue=[target];
    for(let i=0;i<queue.length;i++){
      const node=queue[i];
      for(const next of adjacency.get(node))if(!result.has(next)){
        result.set(next,result.get(node)+1);queue.push(next);
      }
    }
    return result;
  };
  const endsA=[[a.from,0,a.t],[a.to,1,1-a.t]],endsB=[[b.from,0,b.t],[b.to,1,1-b.t]];
  const options=[],maps=new Map(endsB.map(([node])=>[node,distances(node)]));
  let shortest=Infinity;
  for(const [start,startT,startDistance] of endsA)for(const [end,endT,endDistance] of endsB){
    const middle=maps.get(end).get(start);
    if(middle===undefined)continue;
    const length=startDistance+middle+endDistance;
    if(length<shortest-1e-12){shortest=length;options.length=0}
    if(Math.abs(length-shortest)<=1e-12)options.push({start,startT,end,endT,length});
  }
  if(shortest===0)return a;
  const pick=items=>items.length===1?items[0]:items[Math.floor(random()*items.length)];
  const path=pick(options),remainingDistances=maps.get(path.end),segments=[];
  segments.push({from:a.from,to:a.to,start:a.t,end:path.startT});
  let node=path.start;
  while(node!==path.end){
    const next=pick(adjacency.get(node).filter(id=>remainingDistances.get(id)===remainingDistances.get(node)-1));
    const forward=bodyPartEdgeIndex(slot,node,next)>=0;
    segments.push({from:forward?node:next,to:forward?next:node,start:forward?0:1,end:forward?1:0});
    node=next;
  }
  segments.push({from:b.from,to:b.to,start:path.endT,end:b.t});
  let distance=path.length*weightB/(weightA+weightB);
  for(const segment of segments){
    const length=Math.abs(segment.end-segment.start);
    if(distance<=length&&length>0){
      const t=segment.start+(segment.end-segment.start)*distance/length;
      return makeBodyPartGene(slot,segment.from,segment.to,clamp(t,0,1));
    }
    distance-=length;
  }
  return makeBodyPartGene(slot,b.from,b.to,b.t);
}
function blendBodyParts(a,weightA,b,weightB){
  const parts={};
  for(const [id,slot] of Object.entries(BODY_PART_SLOTS)){
    const gene=blendBodyPartGenes(slot,a[id],weightA,b[id],weightB);
    parts[id]=gene;
  }
  return Object.freeze(parts);
}
// Genetic-profile coordinates: each node's weight, so distances grow with every edge crossed.
const bodyPartProfileValues=bodyParts=>Object.entries(BODY_PART_SLOTS).flatMap(([id,slot])=>Object.values(bodyPartNodeWeights(slot,bodyParts[id])));
// Stats are summed across slots; today only the eyes provide the vision stats.
function combinedBodyPartStats(bodyParts){
  const stats={};
  for(const [id,slot] of Object.entries(BODY_PART_SLOTS)){
    if(!bodyParts||!bodyParts[id])throw new Error(`Missing body part: ${id}`);
    for(const [key,value] of Object.entries(bodyPartStats(slot,bodyParts[id])))stats[key]=(stats[key]||0)+value;
  }
  return stats;
}
function bodyPartStatRange(key){
  const values=Object.values(BODY_PART_SLOTS).flatMap(slot=>Object.values(slot.nodes).map(node=>node.stats[key])).filter(Number.isFinite);
  return[Math.min(...values),Math.max(...values)];
}
function describeBodyPart(slot,gene){
  const weights=bodyPartNodeWeights(slot,gene);
  return Object.entries(weights).filter(([,weight])=>weight>0.0005).sort((a,b)=>b[1]-a[1]).map(([id,weight])=>`${Math.round(weight*100)}% ${slot.nodes[id].label}`).join(' · ');
}
const bodyPartKey=bodyParts=>Object.entries(BODY_PART_SLOTS).map(([id])=>`${id}:${bodyParts[id].from}>${bodyParts[id].to}:${bodyParts[id].t}`).join(',');
// Derived stats are cached on the animal; call this whenever its bodyParts change.
function applyBodyPartStats(c){
  const stats=combinedBodyPartStats(c.bodyParts),halfAngle=stats.visionAngleDegrees*Math.PI/360,cosHalf=Math.cos(halfAngle);
  c.vision=stats.visionRangeMeters;c.visionUpkeep=stats.visionUpkeep;c.reactionDelayYears=stats.reactionDelayYears;c.visionHalfAngle=halfAngle;c.visionCosHalf=cosHalf;c.visionCosHalfSq=cosHalf*cosHalf;
  c.swimmingSpeed=stats.swimmingSpeed;c.groundSpeed=GROUND_SPEED+stats.groundSpeed;c.agility=stats.agility;c.finUpkeep=stats.finUpkeep;
  return c;
}
// Copyable stat fields for records (holotypes, previews) that are not live animals.
const bodyPartDerivedStats=bodyParts=>{const stats=combinedBodyPartStats(bodyParts);return{vision:stats.visionRangeMeters,visionAngleDegrees:stats.visionAngleDegrees,swimmingSpeed:stats.swimmingSpeed,groundSpeed:GROUND_SPEED+stats.groundSpeed,agility:stats.agility}};
// Object.freeze prevents accidental code elsewhere from replacing the default
// configuration object. Individual values are still copied into mutable variables.
const DEFAULTS=Object.freeze({population:50,energyKcal:1000,massKg:1,diet:0.1,bodyParts:defaultBodyParts(),damage:0.1,aggressiveness:1,birthMassFraction:0.1,averageEggs:AVERAGE_EGGS_MIN,gestationYears:DEFAULT_GESTATION_YEARS,initialAgeFraction:0.28,seaweed:1600,phytoplankton:600,zooplankton:150,simSpeed:1,mutation:0.1,plantGrowth:0.5,worldSize:100,rockiness:10,flatness:10,groupMassThresholdKg:10});
const MAX_INTRODUCED_SPECIMENS=1000,INTRODUCTION_PROTECTION_YEARS=5000,CLADE_PRUNE_INTERVAL_YEARS=100000;
let worldScale=DEFAULTS.worldSize/100,W=BASE_WORLD_WIDTH_METERS*worldScale,H=BASE_WORLD_DEPTH_METERS*worldScale;
let groupMassThresholdKg=DEFAULTS.groupMassThresholdKg;
let seabedRockiness=DEFAULTS.rockiness,seabedFlatness=DEFAULTS.flatness;
function seabedUndulationHeight(x,y){
  const amplitude=(100-seabedFlatness)*0.06;
  return amplitude*(0.65*Math.sin(x*0.012+Math.sin(y*0.006))+0.35*Math.cos(y*0.016+x*0.004));
}
// R contains the mutation limits for each genetic trait. `clamp()` is used when
// offspring are created so that mutations cannot leave these supported ranges.
// Speed and agility use fixed reference ranges for displays and turn rate; vision uses its node range.
const R={swimmingSpeed:[0,2.5],massKg:[0.1,1000],vision:bodyPartStatRange('visionRangeMeters'),agility:[0.1,10],damage:[0,20],aggressiveness:[0.1,2.5],birthMassFraction:[0.01,0.65],averageEggs:[AVERAGE_EGGS_MIN,AVERAGE_EGGS_MAX],gestationYears:[GESTATION_YEARS_MIN,GESTATION_YEARS_MAX]};
// Movement upkeep is calibrated at default speed and mass; vision upkeep scales
// with body cost so long vision does not dominate upkeep for small animals.
const GROUND_SPEED=0.025,GROUND_SINK_SPEED=0.1,GROUND_MOVEMENT_COST_FACTOR=0.5;
const MOVEMENT_COST_REFERENCE_SPEED=0.1,MOVEMENT_COST_AT_DEFAULT_SPEED_KCAL_PER_YEAR=1,AGILITY_COST=0.1;
const isCrawling=c=>c.groundSpeed>c.swimmingSpeed;
const locomotionSpeed=c=>isCrawling(c)?c.groundSpeed:c.swimmingSpeed;
const ENERGY_BASE_KCAL=100,ENERGY_PER_KG_KCAL=2000,STARVATION_FRACTION=0.5,HUNGER_START_FRACTION=0.3,MAX_ENERGY_MULTIPLIER=1.5,ENERGY_USE_SCALE=0.5;
const MAX_SWIM_HEIGHT=OCEAN_SURFACE_METERS-20;
// Seaweed, phytoplankton, and zooplankton use a common resource schema:
// massKg and maxMassKg are kg, visualScale is a dimensionless rendering
// factor, and energyKcalPerKg is kcal/kg. Seaweed is drawn at one tenth its former
// visual scale without changing its simulated mass or edible energy.
const SEAWEED_MAX_MASS_KG=10,SEAWEED_BITE_MASS_KG=1,SEAWEED_VISUAL_SCALE=0.3;
// Maximum horizontal center-to-center distance for eating seaweed.
const SEAWEED_INTERACTION_DISTANCE_METERS=4;
const PLANKTON_MAX_MASS_KG=30,PLANKTON_BITE_MASS_KG=0.5,PLANKTON_VISUAL_SCALE=3,PLANKTON_VISUAL_PARTS=5,PLANKTON_INTERACTION_RADIUS_METERS=20,PLANKTON_MIN_HEIGHT_METERS=4,PLANKTON_MAX_HEIGHT_METERS=88; PLANKTON_DRIFT_RATE=0.1;
const PLANT_ENERGY_KCAL_PER_KG=400;
const RESOURCE_BITE_MIN_FRACTION=0.35;
const CORPSE_BITE_MAX_KCAL=5000;
const ZOOPLANKTON_DECAY_KG_PER_YEAR=0.001;
const EGG_BITE_FRACTION=0.2;
const FOOD_BASE_NEED_KCAL=20,FOOD_MASS_NEED_KCAL_PER_KG=36;
const DEFAULT_BIRTH_MASS_FRACTION=DEFAULTS.birthMassFraction,HATCHING_YEARS=500,GROWTH_YEARS=2000,CORPSE_DECAY_YEARS=2500,EGG_SINK_METERS_PER_YEAR=0.0075,CORPSE_SINK_METERS_PER_YEAR=0.075;
// Water drag dissipates predation momentum so predators can catch up to corpses.
const CORPSE_MOMENTUM_DRAG_PER_YEAR=2;
const PREDATION_CORPSE_SPEED_MULTIPLIER=1.25;
// Maximum egg investment per individual each year; groups aggregate by members.
const EGG_INVESTMENT_RATE_KCAL_PER_YEAR=1;
const PLANT_GROWTH_SCALE=0.05,SPECIES_DISTANCE=0.15,GENUS_DISTANCE=SPECIES_DISTANCE*1.25;
const HIT_POINTS_PER_KG=10,HIT_POINT_REGENERATION_FRACTION_PER_YEAR=0.003,DAMAGE_UPKEEP_KCAL_PER_TRAIT_UNIT_PER_YEAR=0.01;
const FLEE_MEMORY_YEARS=120,FOOD_TARGET_LOCK_YEARS=600;
// Editable sprint balance parameters; duration and cooldown use simulation years.
const SPRINT_SPEED_MULTIPLIER=1.25,SPRINT_DURATION_YEARS=250,SPRINT_COOLDOWN_YEARS=1000;
// Split groups before their energy reaches the existing starvation boundary.
const STARVATION_SPLIT_ENERGY_FRACTION=0.625,STARVATION_SPLIT_COOLDOWN_YEARS=2500;
const HISTORY_SAMPLE_INTERVAL_YEARS=1000,HISTORY_MAX_YEARS=1_000_000;
const ROCK_HEIGHT_REDUCTION=3;
let MAX_ROCK_RADIUS=100;
// clamp keeps a value inside an inclusive range. It is useful for height,
// genetic values, energy fractions, and ratios that must not become negative.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const logScaleNormalize=(value,range)=>(Math.log(clamp(value,...range))-Math.log(range[0]))/(Math.log(range[1])-Math.log(range[0]));
const profileDistance=(a,b)=>{
  let total=0;
  for(let i=0;i<a.length;i++)total+=(a[i]-b[i])**2;
  return Math.sqrt(total/a.length);
};
const closestSpeciesByHolotype=(profile,candidates,parentSpeciesId=null)=>{
  let closest=null,distance=Infinity;
  for(const candidate of candidates){
    if(parentSpeciesId===null?candidate.parentSpeciesId!==null:candidate.id!==parentSpeciesId)continue;
    const candidateDistance=profileDistance(profile,candidate.holotypeProfile);
    if(candidateDistance<distance){closest=candidate;distance=candidateDistance}
  }
  return{closest,distance};
};
const isProfileCloserTo=(profile,candidate,reference)=>profileDistance(profile,candidate)<profileDistance(profile,reference);
const niceScaleLength=value=>{
  if(!Number.isFinite(value)||value<=0)return 0;
  const power=Math.pow(10,Math.floor(Math.log10(value))),fraction=value/power;
  return(fraction>=5?5:fraction>=2?2:1)*power;
};
// Log-space mutation makes equal gene changes scale trait values exponentially.
const mutateExponentialTrait=(value,magnitude,range)=>magnitude===0?clamp(value,...range):clamp(Math.exp(Math.log(clamp(value,...range))+(Math.random()*2-1)*magnitude),...range);
const averageEggsNormalized=value=>logScaleNormalize(value,R.averageEggs);
const mutateAverageEggs=(value,magnitude)=>mutateExponentialTrait(value,magnitude,R.averageEggs);
const gestationYearsNormalized=value=>logScaleNormalize(value,R.gestationYears);
const mutateGestationYears=(value,magnitude)=>mutateExponentialTrait(value,magnitude,R.gestationYears);
const COMPACT_NUMBER_SUFFIXES=['','k','M','B','T','Qa','Qi'];
const formatCompactNumber=(value,precision=0)=>{
  const number=Number(value),absolute=Math.abs(number);
  if(!Number.isFinite(number))return String(value);
  if(absolute<1000&&Math.abs(Number(number.toFixed(precision)))<1000)return number.toFixed(precision);
  let magnitude=Math.max(1,Math.floor(Math.log10(absolute)/3)),scaled=number/Math.pow(1000,magnitude),rounded=Number(scaled.toFixed(2));
  if(Math.abs(rounded)>=1000){magnitude++;rounded/=1000}
  if(magnitude>=COMPACT_NUMBER_SUFFIXES.length)return number.toExponential(2);
  return`${rounded.toFixed(2)}${COMPACT_NUMBER_SUFFIXES[magnitude]}`;
};
const maxTurnRate=c=>(0.02+0.12*(c.agility-R.agility[0])/(R.agility[1]-R.agility[0]));
const relativeSpeedTravelCost=(distance,hunterSpeed,targetSpeed)=>distance*Math.max(1,targetSpeed/Math.max(Number.EPSILON,hunterSpeed));
const needsTurnInPlace=(distance,turningRadius,headingDelta,turnLimit)=>distance<turningRadius&&Math.abs(headingDelta)>turnLimit;
// massScaleEfficiency makes large animals pay efficiencies of scale
// massScaleInefficiency makes large animals pay inefficencies of scale
const massScaleEfficiency=c=>animalGroupSize(c)*Math.pow(animalMemberMassKg(c),0.75);
const massScaleInefficiency=c=>animalGroupSize(c)*Math.pow(animalMemberMassKg(c),4/3);
// This is a target, not a guarantee: animals can temporarily fall below it.
// Summing each member's base reserve keeps group splitting energy-neutral.
const energyReserveKcal=c=>ENERGY_BASE_KCAL*animalGroupSize(c)+ENERGY_PER_KG_KCAL*c.massKg;
const maxEnergyKcal=c=>energyReserveKcal(c)*MAX_ENERGY_MULTIPLIER;
// Growth cost depends on each member's mass, not the group's aggregate mass.
const growthEnergyKcalPerKg=c=>400*ENERGY_USE_SCALE*animalMemberMassKg(c)/DEFAULTS.massKg;
const starvationThresholdKcal=c=>STARVATION_FRACTION*energyReserveKcal(c);
const maxEggInvestmentRateKcalPerYear=c=>EGG_INVESTMENT_RATE_KCAL_PER_YEAR*(c.gestationYearsElapsed>=0?animalGestatingCount(c):animalGroupSize(c));
const eggInvestmentRateKcalPerYear=c=>{
  const starvation=starvationThresholdKcal(c),energyCap=maxEnergyKcal(c),minimumEnergy=starvation+(energyCap-starvation)*0.5;
  return maxEggInvestmentRateKcalPerYear(c)*clamp((c.energyKcal-minimumEnergy)/(energyCap-minimumEnergy),0,1);
};
// Gestation is deterministic from the inherited base duration; both it and
// hatch duration scale with the fraction of adult mass assigned to a hatchling.
const gestationDuration=(birthMassFraction,gestationYears=DEFAULTS.gestationYears)=>gestationYears*birthMassFraction/DEFAULT_BIRTH_MASS_FRACTION;
const hatchDuration=birthMassFraction=>HATCHING_YEARS*birthMassFraction/DEFAULT_BIRTH_MASS_FRACTION;
const seaweedCollisionRadius=p=>Math.cbrt(Math.max(0,p.massKg));
// Ancestor lists are never mutated after creation, so long lists can be cached as Sets.
const ancestorSetCache=new WeakMap();
const hasAncestor=(entity,id)=>{
  const list=entity.ancestors;
  if(list.length<=12)return list.includes(id);
  let set=ancestorSetCache.get(list);
  if(!set){set=new Set(list);ancestorSetCache.set(list,set)}
  return set.has(id);
};
// Square-root-free form of dot<cosHalf*sqrt(d2). Cones wider than 180 degrees have a negative
// half-angle cosine and exclude only the rear wedge; narrower cones need a forward dot product.
const outsideVisionCone=(dx,dy,d2,fx,fy,cosHalf,cosHalfSq)=>{
  const dot=dx*fx+dy*fy;
  return cosHalf<0?dot<0&&dot*dot>cosHalfSq*d2:dot<0||dot*dot<cosHalfSq*d2;
};
const foodWorthwhile=(c,energyKcal,hunger)=>energyKcal>0&&energyKcal>=(FOOD_BASE_NEED_KCAL+c.massKg*FOOD_MASS_NEED_KCAL_PER_KG)*(1-hunger);
// Plant bites are mass-limited. Herbivores receive all available plant energy
// times a diet efficiency; carnivores may not gain energy from plants.
// Bite limits scale with fullness but never fall below 25% of their maximum.
const resourceBiteMassKg=p=>p.maxMassKg>0?Math.min(Math.max(0,p.massKg),p.biteMassKg*Math.max(RESOURCE_BITE_MIN_FRACTION,clamp(p.massKg/p.maxMassKg,0,1))):0;
// Group mass is aggregate, while member mass preserves prey size and genetics.
const animalGroupSize=c=>Math.max(1,Math.floor(c.groupSize||1));
const animalMemberMassKg=c=>c.massKg/animalGroupSize(c);
const animalMemberMaxMassKg=c=>c.maxMassKg/animalGroupSize(c);
const massScaleEfficiencyPerMember=c=>massScaleEfficiency(c)/animalGroupSize(c);
const maxHitPoints=c=>animalMemberMassKg(c)*HIT_POINTS_PER_KG*massScaleEfficiencyPerMember(c);
const introductionProtected=(animal,year)=>{
  if(!animal.introduction)return false;
  if(!Number.isFinite(year))throw new Error('Simulation year is required for introduction protection');
  return year<animal.introduction.protectedUntilYear;
};
const canHuntAnimal=(hunter,prey,year)=>!(hunter.introduction&&hunter.introduction===prey.introduction&&introductionProtected(hunter,year))&&animalMemberMassKg(prey)<=animalMemberMassKg(hunter)*hunter.aggressiveness;
const animalAttackDamage=c=>c.damage*animalMemberMassKg(c)*massScaleEfficiencyPerMember(c);
const regenerateHitPoints=(animal,yearsElapsed)=>{
  const maximum=maxHitPoints(animal),current=Number.isFinite(animal.hitPoints)?clamp(animal.hitPoints,0,maximum):maximum;
  animal.hitPoints=Math.min(maximum,current+maximum*HIT_POINT_REGENERATION_FRACTION_PER_YEAR*yearsElapsed);
};
const applyAnimalDamage=(prey,damage,attackedCount=1)=>{
  const maximum=maxHitPoints(prey),groupSize=animalGroupSize(prey),hitLimit=Math.min(groupSize,Math.max(1,Math.floor(attackedCount)));
  let current=Number.isFinite(prey.hitPoints)?clamp(prey.hitPoints,0,maximum):maximum,remainingDamage=Math.max(0,damage),killed=0;
  while(killed<hitLimit){
    if(current>0&&remainingDamage<current)break;
    if(current>0)remainingDamage-=current;
    killed++;current=maximum;
  }
  if(killed<hitLimit)current=Math.max(0,current-remainingDamage);
  prey.hitPoints=current;
  return killed;
};
const damageUpkeepKcalPerYear=c=>c.damage*DAMAGE_UPKEEP_KCAL_PER_TRAIT_UNIT_PER_YEAR*animalGroupSize(c);
// Linear body dimensions scale with the cube root of mass; 1 kg maps to 1 unit.
const linearSizeFromMass=massKg=>Math.cbrt(Math.max(0,massKg));
// The cube root is cached on the animal and recomputed only when its mass or group size changes.
const animalLinearSize=c=>{
  const mass=c.massKg,group=c.groupSize;
  if(c._sizeMass===mass&&c._sizeGroup===group)return c._size;
  const size=linearSizeFromMass(animalMemberMassKg(c));
  c._sizeMass=mass;c._sizeGroup=group;c._size=size;
  return size;
};
const animalBodyRadius=c=>animalLinearSize(c)*0.8;
const animalVerticalRadius=c=>animalLinearSize(c)*0.44;
const animalGestatingCount=c=>Math.min(animalGroupSize(c),Math.max(0,Math.floor(c.gestatingCount===undefined?(c.gestationYearsElapsed>=0?animalGroupSize(c):0):c.gestatingCount)));
// A predator can remove up to its own mass, scaled by the group's fullness.
const animalGroupBiteCount=(predator,prey)=>{
  const count=animalGroupSize(prey);
  if(count<=1)return 1;
  const fullness=prey.maxMassKg>0?clamp(prey.massKg/prey.maxMassKg,0,1):1;
  const biteMassKg=Math.min(prey.massKg,predator.massKg*Math.max(RESOURCE_BITE_MIN_FRACTION,fullness));
  return Math.min(count,Math.max(1,Math.floor(biteMassKg/animalMemberMassKg(prey)+1e-9)));
};
const animalGroupBiteEnergyKcal=(predator,prey)=>prey.energyKcal*animalGroupBiteCount(predator,prey)/animalGroupSize(prey);
const plantBiteEnergy=(c,p)=>{
  const efficiency=(1-c.diet);
  return resourceBiteMassKg(p)*p.energyKcalPerKg*efficiency;
};
const zooplanktonBiteEnergy=(p,efficiency)=>resourceBiteMassKg(p)*p.energyKcalPerKg*efficiency;
const eggBiteEnergyKcal=g=>Math.min(g.energyKcal,g.energyInvestedKcal*EGG_BITE_FRACTION);
function validFoodTarget(c,target,hunger,eff,tCh,tKill,tEgg,tCor,year){
  if(!target||target.dead)return false;
  if(target.id!=null)return c.diet>=tCh&&canHuntAnimal(c,target,year)&&!hasAncestor(target,c.id)&&foodWorthwhile(c,animalGroupBiteEnergyKcal(c,target)*eff,hunger);
  if(target.energyInvestedKcal!=null)return c.diet>=tEgg&&!hasAncestor(target,c.id)&&foodWorthwhile(c,eggBiteEnergyKcal(target)*eff,hunger);
  if(target.energyKcal!=null)return c.diet>=tCor&&target.energyKcal>0&&!hasAncestor(target,c.id)&&foodWorthwhile(c,Math.min(target.energyKcal,CORPSE_BITE_MAX_KCAL)*eff,hunger);
  if(target.kind==='zoo')return c.diet>=tKill&&foodWorthwhile(c,zooplanktonBiteEnergy(target,eff),hunger);
  if(target.kind==='seaweed'||target.kind==='phyto')return c.diet<0.95&&foodWorthwhile(c,plantBiteEnergy(c,target),hunger);
  return false;
}
function turnToward(angle,target,maxTurn){
  const delta=Math.atan2(Math.sin(target-angle),Math.cos(target-angle)),next=angle+clamp(delta,-maxTurn,maxTurn);
  return Math.atan2(Math.sin(next),Math.cos(next));
}
const css=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();
