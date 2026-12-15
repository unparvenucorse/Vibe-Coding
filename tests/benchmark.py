"""Seeded simulation benchmark with independent population and world scales.

Usage: python tests/benchmark.py [steps] [runs] [--population-scale 5] [--world-scale 5]
       python tests/benchmark.py --render-frames 120 --warmup 30
Requires: pip install playwright (uses the installed Microsoft Edge).
By default only simulation step() is measured; render mode measures live frames.
"""
import argparse, json, pathlib, statistics
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("steps", nargs="?", type=int, default=600)
parser.add_argument("runs", nargs="?", type=int, default=3)
parser.add_argument("--warmup", type=int, default=100)
parser.add_argument("--render-frames", type=int, default=0,
                    help="Measure live frames instead of a synchronous step loop")
parser.add_argument("--population-scale", type=int, choices=(1, 5, 10, 20), default=1)
parser.add_argument("--world-scale", type=int, choices=(1, 5, 20), default=1,
                    help="Multiplier for each world dimension (area increases by its square)")
args = parser.parse_args()
if args.steps < 1 or args.runs < 1 or args.warmup < 0 or args.render_frames < 0:
    parser.error("steps and runs must be positive; warmup and render frames must be nonnegative")

SEED_SCRIPT = """
window.__seed=s=>{let a=s>>>0;Math.random=()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296}};
window.__seed(12345);
"""

RUN_SCRIPT = """([steps,warmup,populationScale,worldScale])=>{
  window.__seed(12345);
  paused=true;
  $('world').max=String(100*worldScale);
  $('world').value=String(100*worldScale);
  reset();
  const energy=starvationThresholdKcal({massKg:DEFAULTS.massKg})+DEFAULTS.energyKcal/2;
  for(let i=DEFAULTS.population;i<DEFAULTS.population*populationScale;i++){
    const p=randomSeabedPosition(),c=mk(p.x,p.y,energy,DEFAULTS.massKg,DEFAULTS.diet,DEFAULTS.bodyParts,DEFAULTS.birthMassFraction,0,false);
    c.ageYears=Math.random()*c.lifespanYears*DEFAULTS.initialAgeFraction;classifySpecies(c);cs.push(c);
  }
  let attempts=0;
  while(plants.length<DEFAULTS.seaweed*populationScale&&attempts++<DEFAULTS.seaweed*populationScale*100){
    const p=makeSeaweed(Math.random()*W,Math.random()*H,SEAWEED_MAX_MASS_KG);
    if(p)plants.push(p);
  }
  if(plants.length!==DEFAULTS.seaweed*populationScale)throw new Error('Could not place the requested number of plants');
  for(let i=DEFAULTS.phytoplankton;i<DEFAULTS.phytoplankton*populationScale;i++)phytoplankton.push(makePhytoplankton(Math.random()*W,Math.random()*H,randomPlanktonHeight(),PLANKTON_MAX_MASS_KG));
  for(let i=DEFAULTS.zooplankton;i<DEFAULTS.zooplankton*populationScale;i++)zooplankton.push(makeZooplankton(Math.random()*W,Math.random()*H,randomPlanktonHeight(),PLANKTON_MAX_MASS_KG*0.5));
  buildGrid();
  const initial={animals:cs.length,plants:plants.length,phyto:phytoplankton.length,zoo:zooplankton.length,width:W,depth:H};
  for(let i=0;i<warmup;i++)step(1);
  if(window.__cambrianPerf){window.__cambrianPerf.phases={};window.__cambrianPerf.steps=0}
  const t0=performance.now();
  for(let i=0;i<steps;i++)step(1);
  const ms=performance.now()-t0;
  const phases={};
  if(window.__cambrianPerf)for(const [k,v] of Object.entries(window.__cambrianPerf.phases))phases[k]=v.averageMs;
  return{ms,initial,animals:cs.length,plants:plants.length,eggs:eggs.length,corpses:corpses.length,phyto:phytoplankton.length,zoo:zooplankton.length,phases};
}"""

RENDER_SCRIPT = """async ([frames,warmup])=>{
  cam.target.set(0,0,0);cam.r=220;paused=false;
  for(let i=0;i<warmup;i++)await new Promise(requestAnimationFrame);
  window.__cambrianPerf.phases={};window.__cambrianPerf.steps=0;
  for(let i=0;i<frames;i++)await new Promise(requestAnimationFrame);
  paused=true;
  const phases=window.__cambrianPerf.phases;
  return{frames:phases.renderFrame.samples,frameMs:phases.renderFrame.averageMs,
    stepMs:phases.step.averageMs,animals:cs.length,plants:plants.length,
    phyto:phytoplankton.length,zoo:zooplankton.length,
    plantInstances:plantMesh.count,phytoInstances:phytoMesh.count,zooInstances:zooMesh.count};
}"""

with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge", headless=True)
    results = []
    for _ in range(args.runs):
        page = browser.new_page()
        page.add_init_script(SEED_SCRIPT)
        page.goto((ROOT / "index.html").as_uri() + "?profile")
        page.wait_for_function("typeof step==='function'&&typeof cs!=='undefined'&&cs.length>0")
        if args.render_frames:
            page.evaluate(RUN_SCRIPT, [0, 0, args.population_scale, args.world_scale])
            results.append(page.evaluate(RENDER_SCRIPT, [args.render_frames, args.warmup]))
        else:
            results.append(page.evaluate(RUN_SCRIPT, [args.steps, args.warmup, args.population_scale, args.world_scale]))
        page.close()
    browser.close()

if args.render_frames:
    frames = [r["frameMs"] for r in results]
    median = statistics.median(frames)
    median_result = min(results, key=lambda result: abs(result["frameMs"] - median))
    print(json.dumps({
        "mode": "render",
        "requested_frames": args.render_frames,
        "warmup_frames": args.warmup,
        "population_scale": args.population_scale,
        "world_scale_per_dimension": args.world_scale,
        "frame_ms_runs": [round(t, 3) for t in frames],
        "median_frame_ms": round(median, 3),
        "median_run": median_result,
    }, indent=2))
    raise SystemExit

times = [r["ms"] for r in results]
median = statistics.median(times)
median_result = min(results, key=lambda result: abs(result["ms"] - median))
print(json.dumps({
    "steps": args.steps,
    "warmup": args.warmup,
    "population_scale": args.population_scale,
    "world_scale_per_dimension": args.world_scale,
    "initial_state": results[0]["initial"],
    "runs_ms": [round(t, 1) for t in times],
    "median_ms": round(median, 1),
    "ms_per_step": round(median / args.steps, 3),
    "counts_deterministic": all(all(r[k] == results[0][k] for k in ("initial", "animals", "plants", "eggs", "corpses", "phyto", "zoo")) for r in results),
    "final_state": {k: results[0][k] for k in ("animals", "plants", "eggs", "corpses", "phyto", "zoo")},
    "phase_avg_ms": {k: round(v, 4) for k, v in median_result["phases"].items()},
}, indent=2))
