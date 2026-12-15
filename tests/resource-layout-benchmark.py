"""Compare object and Float64Array resource arithmetic, without interactions.

The typed arrays stay resident throughout the measurement. Neither version
includes feeding, grid construction, object accessors, births, deaths or the
cost of converting the production simulation to a different representation.
"""
import argparse
import json
from pathlib import Path
import statistics

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--scale", type=int, default=20)
parser.add_argument("--steps", type=int, default=300)
parser.add_argument("--warmup", type=int, default=100)
parser.add_argument("--runs", type=int, default=5)
args = parser.parse_args()
if args.scale < 1 or args.steps < 1 or args.warmup < 0 or args.runs < 1:
    parser.error("scale, steps and runs must be positive; warmup must be nonnegative")

BENCHMARK = """([scale,steps,warmup,runs])=>{
  paused=true;
  const oldYears=simulationYears;
  let seed=12345;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  const makeCloud=()=>({x:random()*W,y:random()*H,height:random()*(PLANKTON_MAX_HEIGHT_METERS-PLANKTON_MIN_HEIGHT_METERS)+PLANKTON_MIN_HEIGHT_METERS,
    vx:(random()-.5)*.25,vy:(random()-.5)*.25,seed:random()*6.28,massKg:random()*PLANKTON_MAX_MASS_KG});
  const initial={
    plants:Array.from({length:DEFAULTS.seaweed*scale},()=>({massKg:random()*SEAWEED_MAX_MASS_KG,maxMassKg:SEAWEED_MAX_MASS_KG})),
    phyto:Array.from({length:DEFAULTS.phytoplankton*scale},makeCloud),
    zoo:Array.from({length:DEFAULTS.zooplankton*scale},makeCloud)
  };
  const copyObjects=()=>Object.fromEntries(Object.entries(initial).map(([name,items])=>[name,items.map(item=>({...item}))]));
  const copyArrays=()=>Object.fromEntries(Object.entries(initial).map(([name,items])=>{
    const fields=Object.keys(items[0]);
    return[name,Object.fromEntries(fields.map(field=>[field,Float64Array.from(items,item=>item[field])]))];
  }));
  function updateObjects(data,year){
    simulationYears=year;
    for(const p of data.plants)p.massKg=Math.min(p.maxMassKg,p.massKg+0.01*PLANT_GROWTH_SCALE);
    for(const p of data.phyto){p.massKg=Math.min(PLANKTON_MAX_MASS_KG,p.massKg+0.01*PLANT_GROWTH_SCALE);driftPlankton(p,1)}
    for(const p of data.zoo)driftPlankton(p,1);
  }
  function updateArrays(data,year){
    const plants=data.plants;
    for(let i=0;i<plants.massKg.length;i++)plants.massKg[i]=Math.min(plants.maxMassKg[i],plants.massKg[i]+0.01*PLANT_GROWTH_SCALE);
    for(const [name,clouds] of [['phyto',data.phyto],['zoo',data.zoo]]){
      for(let i=0;i<clouds.x.length;i++){
        if(name==='phyto')clouds.massKg[i]=Math.min(PLANKTON_MAX_MASS_KG,clouds.massKg[i]+0.01*PLANT_GROWTH_SCALE);
        clouds.x[i]+=clouds.vx[i]*PLANKTON_DRIFT_RATE;clouds.y[i]+=clouds.vy[i]*PLANKTON_DRIFT_RATE;
        if(clouds.x[i]<0||clouds.x[i]>W){clouds.x[i]=clamp(clouds.x[i],0,W);clouds.vx[i]=-clouds.vx[i]}
        if(clouds.y[i]<0||clouds.y[i]>H){clouds.y[i]=clamp(clouds.y[i],0,H);clouds.vy[i]=-clouds.vy[i]}
        clouds.height[i]=clamp(clouds.height[i]+Math.sin(year*0.08+clouds.seed[i])*0.02,PLANKTON_MIN_HEIGHT_METERS,PLANKTON_MAX_HEIGHT_METERS);
      }
    }
  }
  const results={objects:[],arrays:[]};
  let maxDifference=0;
  try{
    for(let run=0;run<runs;run++){
      const objects=copyObjects(),arrays=copyArrays();
      for(let i=1;i<=warmup;i++){updateObjects(objects,i);updateArrays(arrays,i)}
      for(const mode of (run%2?['arrays','objects']:['objects','arrays'])){
        const update=mode==='objects'?updateObjects:updateArrays,data=mode==='objects'?objects:arrays,start=performance.now();
        for(let i=1;i<=steps;i++)update(data,warmup+i);
        results[mode].push((performance.now()-start)/steps);
      }
      for(const name of Object.keys(initial))for(let i=0;i<objects[name].length;i++)for(const field of Object.keys(objects[name][i])){
        maxDifference=Math.max(maxDifference,Math.abs(objects[name][i][field]-arrays[name][field][i]));
      }
    }
  }finally{simulationYears=oldYears}
  if(maxDifference>1e-10)throw new Error(`Object and typed-array state differ by ${maxDifference}`);
  return{results,maxDifference,counts:Object.fromEntries(Object.entries(initial).map(([name,items])=>[name,items.length]))};
}"""

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page()
    page.goto((ROOT / "index.html").as_uri())
    page.wait_for_function("typeof cs !== 'undefined' && cs.length > 0")
    result = page.evaluate(BENCHMARK, [args.scale, args.steps, args.warmup, args.runs])
    browser.close()

print(json.dumps({
    "scale": args.scale,
    "steps": args.steps,
    "warmup": args.warmup,
    "counts": result["counts"],
    "max_difference": result["maxDifference"],
    "ms_per_step": {
        mode: {"runs": [round(value, 4) for value in values],
               "median": round(statistics.median(values), 4)}
        for mode, values in result["results"].items()
    },
}, indent=2))
