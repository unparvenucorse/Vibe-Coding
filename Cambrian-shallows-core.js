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
// Object.freeze prevents accidental code elsewhere from replacing the default
// configuration object. Individual values are still copied into mutable variables.
const DEFAULTS=Object.freeze({population:20,energyKcal:1000,speed:0.1,massKg:1,diet:0.1,vision:60,agility:1,birthMassFraction:0.1,averageEggs:AVERAGE_EGGS_MIN,gestationYears:DEFAULT_GESTATION_YEARS,initialAgeFraction:0.28,seaweed:360,phytoplankton:240,zooplankton:60,simSpeed:1,mutation:0.1,plantGrowth:0.5,worldSize:50,rockiness:50,flatness:50,groupMassThresholdKg:10});
let worldScale=DEFAULTS.worldSize/100,W=BASE_WORLD_WIDTH_METERS*worldScale,H=BASE_WORLD_DEPTH_METERS*worldScale;
let groupMassThresholdKg=DEFAULTS.groupMassThresholdKg;
let seabedRockiness=DEFAULTS.rockiness,seabedFlatness=DEFAULTS.flatness;
function seabedUndulationHeight(x,y){
  const amplitude=(100-seabedFlatness)*0.06;
  return amplitude*(0.65*Math.sin(x*0.012+Math.sin(y*0.006))+0.35*Math.cos(y*0.016+x*0.004));
}
// R contains the mutation limits for each genetic trait. `clamp()` is used when
// offspring are created so that mutations cannot leave these supported ranges.
const R={speed:[0.05,2.5],massKg:[0.1,1000],vision:[1,260],agility:[0.1,10],birthMassFraction:[0.01,0.65],averageEggs:[AVERAGE_EGGS_MIN,AVERAGE_EGGS_MAX],gestationYears:[GESTATION_YEARS_MIN,GESTATION_YEARS_MAX]};
// Movement upkeep is calibrated at default speed and mass; vision upkeep scales
// with body cost so long vision does not dominate upkeep for small animals.
const MOVEMENT_COST_AT_DEFAULT_SPEED_KCAL_PER_YEAR=1,VISION_COST=0.001,AGILITY_COST=0.1,VISION_HALF_ANGLE=3*Math.PI/4,VISION_COS_HALF=Math.cos(VISION_HALF_ANGLE);
const ENERGY_BASE_KCAL=100,ENERGY_PER_KG_KCAL=2000,STARVATION_FRACTION=0.5,HUNGER_START_FRACTION=0.3,MAX_ENERGY_MULTIPLIER=1.5,ENERGY_USE_SCALE=0.5;
const MAX_SWIM_HEIGHT=OCEAN_SURFACE_METERS-20;
// Seaweed, phytoplankton, and zooplankton use a common resource schema:
// massKg and maxMassKg are kg, visualScale is a dimensionless rendering
// factor, and energyKcalPerKg is kcal/kg. Seaweed is drawn at one tenth its former
// visual scale without changing its simulated mass or edible energy.
const SEAWEED_MAX_MASS_KG=10,SEAWEED_BITE_MASS_KG=1,SEAWEED_VISUAL_SCALE=0.1;
// Maximum horizontal center-to-center distance for eating seaweed.
const SEAWEED_INTERACTION_DISTANCE_METERS=4;
const PLANKTON_MAX_MASS_KG=30,PLANKTON_BITE_MASS_KG=0.5,PLANKTON_VISUAL_SCALE=3,PLANKTON_VISUAL_PARTS=5,PLANKTON_INTERACTION_RADIUS_METERS=20,PLANKTON_MIN_HEIGHT_METERS=4,PLANKTON_MAX_HEIGHT_METERS=88; PLANKTON_DRIFT_RATE=0.1;
const PLANT_ENERGY_KCAL_PER_KG=400;
const RESOURCE_BITE_MIN_FRACTION=0.35;
const CORPSE_BITE_MAX_KCAL=5000;
const ZOOPLANKTON_DECAY_KG_PER_YEAR=0.001;
const EGG_BITE_FRACTION=0.2;
const FOOD_BASE_NEED_KCAL=20,FOOD_MASS_NEED_KCAL_PER_KG=36;
const DEFAULT_BIRTH_MASS_FRACTION=DEFAULTS.birthMassFraction,HATCHING_YEARS=500,GROWTH_YEARS=2000,CORPSE_DECAY_YEARS=2000,EGG_SINK_METERS_PER_YEAR=0.005,CORPSE_SINK_METERS_PER_YEAR=0.005;
// Water drag dissipates predation momentum so predators can catch up to corpses.
const CORPSE_MOMENTUM_DRAG_PER_YEAR=2;
const PREDATION_CORPSE_SPEED_MULTIPLIER=1.25;
// Maximum egg investment per individual each year; groups aggregate by members.
const EGG_INVESTMENT_RATE_KCAL_PER_YEAR=1;
const PLANT_GROWTH_SCALE=0.1,SPECIES_DISTANCE=0.1;
const FLEE_DELAY_YEARS=600,FLEE_MEMORY_YEARS=120,FOOD_TARGET_LOCK_YEARS=60;
const HISTORY_SAMPLE_INTERVAL_YEARS=1000,HISTORY_MAX_YEARS=1_000_000;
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
// massScaleEfficiency makes large animals pay efficiencies of scale
// massScaleInefficiency makes large animals pay inefficencies of scale
const massScaleEfficiency=c=>animalGroupSize(c)*Math.pow(animalMemberMassKg(c),0.9);
const massScaleInefficiency=c=>animalGroupSize(c)*Math.pow(animalMemberMassKg(c),1.1);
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
const seaweedCollisionRadius=p=>Math.sqrt(p.massKg);
const foodWorthwhile=(c,energyKcal,hunger)=>energyKcal>0&&energyKcal>=(FOOD_BASE_NEED_KCAL+c.massKg*FOOD_MASS_NEED_KCAL_PER_KG)*(1-hunger);
// Plant bites are mass-limited. Herbivores receive all available plant energy
// times a diet efficiency; carnivores may not gain energy from plants.
// Bite limits scale with fullness but never fall below 25% of their maximum.
const resourceBiteMassKg=p=>p.maxMassKg>0?Math.min(Math.max(0,p.massKg),p.biteMassKg*Math.max(RESOURCE_BITE_MIN_FRACTION,clamp(p.massKg/p.maxMassKg,0,1))):0;
// Group mass is aggregate, while member mass preserves prey size and genetics.
const animalGroupSize=c=>Math.max(1,Math.floor(c.groupSize||1));
const animalMemberMassKg=c=>c.massKg/animalGroupSize(c);
const animalMemberMaxMassKg=c=>c.maxMassKg/animalGroupSize(c);
const animalBodyRadius=c=>animalMemberMassKg(c)*0.8;
const animalVerticalRadius=c=>animalMemberMassKg(c)*0.44;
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
function validFoodTarget(c,target,hunger,eff,tCh,tKill,tEgg,tCor){
  if(!target||target.dead)return false;
  if(target.id!=null)return c.diet>=tCh&&animalMemberMassKg(target)*1.15<c.massKg&&!target.ancestors.includes(c.id)&&foodWorthwhile(c,animalGroupBiteEnergyKcal(c,target)*eff,hunger);
  if(target.energyInvestedKcal!=null)return c.diet>=tEgg&&!target.ancestors.includes(c.id)&&foodWorthwhile(c,eggBiteEnergyKcal(target)*eff,hunger);
  if(target.energyKcal!=null)return c.diet>=tCor&&target.energyKcal>0&&!target.ancestors.includes(c.id)&&foodWorthwhile(c,Math.min(target.energyKcal,CORPSE_BITE_MAX_KCAL)*eff,hunger);
  if(target.kind==='zoo')return c.diet>=tKill&&foodWorthwhile(c,zooplanktonBiteEnergy(target,eff),hunger);
  if(target.kind==='seaweed'||target.kind==='phyto')return c.diet<0.95&&foodWorthwhile(c,plantBiteEnergy(c,target),hunger);
  return false;
}
function turnToward(angle,target,maxTurn){
  const delta=Math.atan2(Math.sin(target-angle),Math.cos(target-angle)),next=angle+clamp(delta,-maxTurn,maxTurn);
  return Math.atan2(Math.sin(next),Math.cos(next));
}
const css=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();
