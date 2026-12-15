"""Compare separate fish meshes with the production singleton batching path.

Shapes are shared only when their traits are exactly equal. Timings include
CPU-side transforms and rendering submission, not simulation, flocking,
GPU completion or actual game frame rate.
"""
import argparse
import json
from pathlib import Path
import statistics

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--fish", type=int, default=300)
parser.add_argument("--variants", type=int, default=30)
parser.add_argument("--frames", type=int, default=100)
parser.add_argument("--warmup", type=int, default=30)
parser.add_argument("--runs", type=int, default=3)
args = parser.parse_args()
if min(args.fish, args.variants, args.frames, args.runs) < 1 or args.warmup < 0:
    parser.error("fish, variants, frames and runs must be positive; warmup must be nonnegative")
if args.variants > args.fish:
    parser.error("variants cannot exceed fish")

BENCHMARK = """([count,variants,frames,warmup,runs])=>{
  paused=true;
  const separateScene=new THREE.Scene(),batchScene=new THREE.Scene(),individuals=[],visuals=[],batches=new Set();
  for(const s of [separateScene,batchScene])s.add(new THREE.HemisphereLight(0xdff9ff,0x8a7a50,1));
  const cameraTest=new THREE.OrthographicCamera(-60,60,45,-45,1,1000);
  cameraTest.position.set(0,90,120);cameraTest.lookAt(0,0,0);
  for(let i=0;i<count;i++){
    const c={...cs[0],groupSize:1,swimmingSpeed:0.123456789+(i%variants)*0.00001};
    const individual=buildFish(c),visual=createFishVisual(c);
    separateScene.add(individual);individuals.push(individual);visuals.push(visual);batches.add(visual.userData.fishBatch);
  }
  beginSingletonFishFrame();for(const visual of visuals)appendSingletonFish(visual);endSingletonFishFrame();
  for(const batch of batches){
    if(batch.references>1)batchScene.add(batch.bodyMesh,batch.tailMesh);
    else batchScene.add(batch.visuals.values().next().value);
  }
  const target=new THREE.WebGLRenderTarget(640,360),columns=Math.ceil(Math.sqrt(count)),results={separate:[],batched:[]};
  function run(mode){
    const batched=mode==='batched',items=batched?visuals:individuals,sceneTest=batched?batchScene:separateScene;
    let started=0;
    for(let frame=0;frame<warmup+frames;frame++){
      if(frame===warmup)started=performance.now();
      if(batched)beginSingletonFishFrame();
      for(let i=0;i<count;i++){
        const fish=items[i],x=(i%columns-columns/2)*3,z=(Math.floor(i/columns)-columns/2)*3;
        fish.position.set(x,0,z);fish.rotation.y=Math.sin(frame*0.02+i*0.1)*0.4;
        fish.scale.setScalar(ANIMAL_VISUAL_SCALE);fish.userData.tail.rotation.y=Math.sin(frame*0.1+i)*0.3;
        if(batched)appendSingletonFish(fish);
      }
      if(batched)endSingletonFishFrame();
      renderer.render(sceneTest,cameraTest);
    }
    return{msPerFrame:(performance.now()-started)/frames,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles};
  }
  try{
    renderer.setRenderTarget(target);
    for(let i=0;i<runs;i++)for(const mode of (i%2?['batched','separate']:['separate','batched']))results[mode].push(run(mode));
  }finally{
    renderer.setRenderTarget(null);
    for(const batch of batches){
      if(batch.references>1)scene.add(batch.bodyMesh,batch.tailMesh);
      else scene.add(batch.visuals.values().next().value);
    }
    for(const visual of visuals)disposeFishVisual(visual);
    for(const fish of individuals)fish.userData.geos.forEach(geometry=>geometry.dispose());
    target.dispose();
  }
  if(results.separate[0].triangles!==results.batched[0].triangles)throw new Error('Triangle counts differ');
  return results;
}"""

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page()
    page.goto((ROOT / "index.html").as_uri())
    page.wait_for_function("typeof cs !== 'undefined' && cs.length > 0")
    results = page.evaluate(BENCHMARK, [args.fish, args.variants, args.frames, args.warmup, args.runs])
    browser.close()

print(json.dumps({
    "fish": args.fish,
    "variants": args.variants,
    "frames": args.frames,
    "warmup": args.warmup,
    "modes": {
        mode: {
            "ms_per_frame": [round(run["msPerFrame"], 3) for run in values],
            "median_ms_per_frame": round(statistics.median(run["msPerFrame"] for run in values), 3),
            "draw_calls": values[0]["drawCalls"],
            "triangles": values[0]["triangles"],
        }
        for mode, values in results.items()
    },
}, indent=2))
