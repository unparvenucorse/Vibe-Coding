import pathlib, collections, sys
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
S = open(ROOT/'tests'/'benchmark.py').read().split('SEED_SCRIPT = """')[1].split('"""')[0]
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge", headless=True); pg = b.new_page(); pg.add_init_script(S)
    pg.goto((ROOT/'index.html').as_uri()); pg.wait_for_function("typeof cs!=='undefined'&&cs.length>0")
    pg.evaluate("()=>{__seed(12345);paused=true;reset();for(let i=0;i<100;i++)step(1)}")
    c = pg.context.new_cdp_session(pg)
    c.send("Profiler.enable"); c.send("Profiler.setSamplingInterval", {"interval": 100}); c.send("Profiler.start")
    pg.evaluate("()=>{for(let i=0;i<3000;i++)step(1)}")
    prof = c.send("Profiler.stop")["profile"]
    nodes = {n["id"]: n for n in prof["nodes"]}
    self_t = collections.Counter()
    dt = prof["timeDeltas"]
    for sid, d in zip(prof["samples"], dt):
        n = nodes[sid]["callFrame"]
        self_t[(n["functionName"] or "(anon)", n["url"].split("/")[-1], n["lineNumber"] + 1)] += d
    tot = sum(self_t.values())
    for k, v in self_t.most_common(int(sys.argv[1]) if len(sys.argv) > 1 else 25):
        print(f"{v/tot*100:5.1f}%  {k}")
    b.close()
