"""Compare separate fish meshes with shared instances for one identical shape.

This isolated prototype excludes simulation, selection, flocking and varied
fish traits. Timings cover CPU-side matrix updates and render submission, not
GPU completion or actual game frame rate.
"""
import argparse
import json
import pathlib
import statistics
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--fish", type=int, default=600)
parser.add_argument("--frames", type=int, default=100)
parser.add_argument("--warmup", type=int, default=30)
parser.add_argument("--runs", type=int, default=3)
args = parser.parse_args()
if args.fish < 1 or args.frames < 1 or args.warmup < 0 or args.runs < 1:
    parser.error("fish, frames, and runs must be positive; warmup must be nonnegative")

BENCHMARK = """([count,frames,warmup,runs])=>{
  paused=true;
  const template=buildFish(cs[0]),individuals=[],individualScene=new THREE.Scene(),instancedScene=new THREE.Scene();
  for(const s of [individualScene,instancedScene])s.add(new THREE.HemisphereLight(0xdff9ff,0x8a7a50,1));
  const cameraTest=new THREE.OrthographicCamera(-60,60,45,-45,1,1000);
  cameraTest.position.set(0,90,120);cameraTest.lookAt(0,0,0);
  const body=new THREE.InstancedMesh(template.userData.geos[0],fishMat,count),tail=new THREE.InstancedMesh(template.userData.geos[1],fishMat,count);
  body.frustumCulled=false;tail.frustumCulled=false;instancedScene.add(body,tail);
  for(let i=0;i<count;i++){
    const fish=new THREE.Group(),bodyPart=new THREE.Mesh(template.userData.geos[0],fishMat),tailGroup=new THREE.Group(),tailPart=new THREE.Mesh(template.userData.geos[1],fishMat);
    tailGroup.position.x=-0.95*template.userData.bodyLength;tailGroup.scale.setScalar(template.userData.tailScale);tailGroup.add(tailPart);fish.add(bodyPart,tailGroup);
    fish.scale.setScalar(ANIMAL_VISUAL_SCALE);
    for(const child of fish.children){child.frustumCulled=false;for(const part of child.children)part.frustumCulled=false}
    individualScene.add(fish);individuals.push(fish);
  }
  const root=new THREE.Object3D(),fin=new THREE.Object3D(),tailMatrix=new THREE.Matrix4(),target=new THREE.WebGLRenderTarget(640,360);
  root.scale.setScalar(ANIMAL_VISUAL_SCALE);
  fin.position.x=-0.95*template.userData.bodyLength;fin.scale.setScalar(template.userData.tailScale);
  const columns=Math.ceil(Math.sqrt(count)),results={individual:[],instanced:[]};
  function run(mode){
    const instanced=mode==='instanced',sceneTest=instanced?instancedScene:individualScene;
    let started=0;
    for(let frame=0;frame<warmup+frames;frame++){
      if(frame===warmup)started=performance.now();
      for(let i=0;i<count;i++){
        const x=(i%columns-columns/2)*3,z=(Math.floor(i/columns)-columns/2)*3,heading=Math.sin(frame*0.02+i*0.1)*0.4,wag=Math.sin(frame*0.1+i)*0.3;
        if(instanced){
          root.position.set(x,0,z);root.rotation.y=heading;root.updateMatrix();
          fin.rotation.y=wag;fin.updateMatrix();
          body.setMatrixAt(i,root.matrix);tailMatrix.multiplyMatrices(root.matrix,fin.matrix);tail.setMatrixAt(i,tailMatrix);
        }else{
          const fish=individuals[i];fish.position.set(x,0,z);fish.rotation.y=heading;fish.children[1].rotation.y=wag;
        }
      }
      if(instanced){body.instanceMatrix.needsUpdate=true;tail.instanceMatrix.needsUpdate=true}
      renderer.render(sceneTest,cameraTest);
    }
    return{msPerFrame:(performance.now()-started)/frames,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles};
  }
  try{
    renderer.setRenderTarget(target);
    for(let i=0;i<runs;i++)for(const mode of (i%2?['instanced','individual']:['individual','instanced']))results[mode].push(run(mode));
  }finally{
    renderer.setRenderTarget(null);body.dispose();tail.dispose();target.dispose();template.userData.geos.forEach(geometry=>geometry.dispose());
  }
  return results;
}"""

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page()
    page.goto((ROOT / "index.html").as_uri())
    page.wait_for_function("typeof cs !== 'undefined' && cs.length > 0")
    results = page.evaluate(BENCHMARK, [args.fish, args.frames, args.warmup, args.runs])
    browser.close()

print(json.dumps({
    "fish": args.fish,
    "frames": args.frames,
    "warmup": args.warmup,
    "runs": {
        mode: {
            "ms_per_frame": [round(run["msPerFrame"], 3) for run in runs],
            "median_ms_per_frame": round(statistics.median(run["msPerFrame"] for run in runs), 3),
            "draw_calls": runs[0]["drawCalls"],
            "triangles": runs[0]["triangles"],
        }
        for mode, runs in results.items()
    },
}, indent=2))
