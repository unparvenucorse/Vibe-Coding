"""Focused browser checks for visibility culling and plant instance updates."""
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    for entry in ("index.html", "Cambrian shallows.html"):
        page.goto((ROOT / entry).as_uri())
        page.wait_for_function("typeof cs !== 'undefined' && cs.length > 0")
        page.evaluate("""()=>{
          const check=(condition,message)=>{if(!condition)throw new Error(message)};
          const geometries=[0,0.5,1,2].map(speed=>animalBodyGeometry({groundSpeed:1,swimmingSpeed:speed}));
          try{
            const source=sphereG.getAttribute('position'),[flat,half,swimmer,fast]=geometries.map(g=>g.getAttribute('position'));
            let flattened=0,headWider=false;
            const flatBottom=[],swimmerBottom=[];
            for(let i=0;i<source.count;i++){
              const x=source.getX(i),y=source.getY(i),z=source.getZ(i);
              check(Math.abs(swimmer.getY(i)-fast.getY(i))<1e-6,'Flattening persists above equal speeds');
              if(y>=0)check(Math.abs(flat.getY(i)-swimmer.getY(i))<1e-6,'Flattening changed the top');
              else{
                check(flat.getY(i)<=half.getY(i)+1e-6&&half.getY(i)<=swimmer.getY(i)+1e-6,'Underside does not interpolate');
                if(swimmer.getY(i)-flat.getY(i)>0.1)flattened++;
                if(y<-0.7){flatBottom.push(flat.getY(i));swimmerBottom.push(swimmer.getY(i))}
              }
              if(x>0.3&&Math.abs(z)>0.2&&Math.abs(swimmer.getZ(i))>Math.abs(z)*1.04)headWider=true;
            }
            check(flattened>10,'Crawler underside is not flattened');
            const range=values=>Math.max(...values)-Math.min(...values);
            check(range(flatBottom)<range(swimmerBottom)*0.1,'Crawler underside is not nearly flat');
            check(headWider,'Head end is not fuller');
            for(const geometry of geometries)for(const value of geometry.getAttribute('normal').array)
              check(Number.isFinite(value),'Invalid body normal');
            const a=createFishVisual({...cs[0],groupSize:1,swimmingSpeed:0.02,groundSpeed:0.04});
            const b=createFishVisual({...cs[0],groupSize:1,swimmingSpeed:0.02,groundSpeed:0.08});
            try{check(a.userData.fishBatch!==b.userData.fishBatch,'Different ground speeds share a body batch')}
            finally{disposeFishVisual(a);disposeFishVisual(b)}
          }finally{for(const geometry of geometries)geometry.dispose()}
        }""")
        page.click("button[data-panel=species]")
        page.evaluate("""()=>{
          setSpeciesListView('genus');
          const headers=[...$('speciesTableHead').querySelectorAll('th')].map(cell=>cell.textContent);
          const row=$('speciesRows').querySelector('tr');
          if(headers.includes('Founding species status')||headers.length!==13||!row||row.cells.length!==headers.length)
            throw new Error('Genus table columns are incorrect');
          const animals=cs;
          try{
            cs=[];updateSpeciesTable();
            if($('speciesRows').querySelector('td').colSpan!==headers.length)
              throw new Error('Empty genus row does not span the table');
          }finally{cs=animals;setSpeciesListView('species')}
        }""")
        page.locator("#speciesRows .species-select").first.click()
        page.wait_for_function("speciesHolotypePreview.renderer !== null")
        page.evaluate("""()=>{
          const host=$('species-holotype-model'),ruler=$('species-scale-ruler');
          const a=host.getBoundingClientRect(),b=ruler.getBoundingClientRect();
          if(ruler.offsetParent!==host||b.left<a.left||b.right>a.right||b.top<a.top||b.bottom>a.bottom)
            throw new Error('Species ruler is outside its model');
          if(!host.querySelector('canvas')||!ruler.getAttribute('aria-label').startsWith('Scale ruler: '))
            throw new Error('Species preview or scale label was not rendered');
          const camera=speciesHolotypePreview.camera;
          const unitsPerPixel=2*Math.tan(camera.fov*Math.PI/360)*camera.position.length()/host.clientHeight;
          const probe={host,camera,ruler:document.createElement('div'),label:document.createElement('span'),holotype:{}};
          for(const [meters,text] of [[.02,'2 cm'],[.2,'20 cm'],[2,'2 m'],[20,'20 m']]){
            probe.holotype.maxMassKg=(meters*1.1/(host.clientWidth*.34*unitsPerPixel))**3;
            updateHolotypePreviewRuler(probe);
            if(probe.label.textContent!==text||probe.ruler.getAttribute('aria-label')!==`Scale ruler: ${text}`)
              throw new Error(`Incorrect ruler label for ${meters} m`);
          }
        }""")
        page.evaluate("""()=>{
          const founder=species.find(item=>item.id===selectedSpeciesId),original=cs.find(item=>item.speciesId===founder.id);
          const descendant=applyBodyPartStats({...original,groupSize:1,massKg:R.massKg[1],maxMassKg:R.massKg[1],diet:1,bodyParts:{...DEFAULTS.bodyParts,eyes:makeBodyPartGene(BODY_PART_SLOTS.eyes,'photoreceptors','complexEyes',1)},damage:R.damage[1],aggressiveness:R.aggressiveness[1],birthMassFraction:R.birthMassFraction[1],averageEggs:R.averageEggs[1],gestationYears:R.gestationYears[1]});
          const branch=classifySpecies(descendant,founder.id);cs.push(descendant);
          const expected=cladesForGenus(branch.genusId).join('|');
          if(cladesForGenus(branch.genusId).length!==2)throw new Error('Expected nested clades');
          selectedSpeciesId=branch.id;updateSpeciesTable();
          const visible=() => [...$('speciesAncestry').children].map(item=>item.textContent).join('|');
          if($('speciesAncestryTitle').textContent!=='Clades (most recent first)'||visible()!==expected)
            throw new Error('Species details show incorrect clades');
          speciesListView='genus';selectedGenusId=branch.genusId;updateSpeciesTable();
          if(visible()!==expected)throw new Error('Genus details show incorrect clades');
        }""")
        page.click("button[data-panel=design]")
        page.wait_for_function("designedSpeciesPreview.renderer !== null")
        page.evaluate("""()=>{
          const host=$('design-species-model'),ruler=$('design-species-scale-ruler');
          const a=host.getBoundingClientRect(),b=ruler.getBoundingClientRect();
          if(ruler.offsetParent!==host||b.left<a.left||b.right>a.right||b.top<a.top||b.bottom>a.bottom)
            throw new Error('Design ruler is outside its model');
          const select=$('design-eyes-edge'),input=$('design-eyes');
          if(select.options.length!==4||readDesignedSpeciesProfile().bodyParts.eyes.from!=='photoreceptors')
            throw new Error('Default eyes transition is wrong');
          select.value='1';select.dispatchEvent(new Event('change'));
          if(Number(input.value)!==100)throw new Error('Switching edges did not preserve the default photoreceptors');
          for(const [percent,range,opacity] of [[0,0,0],[50,5,0.5],[100,10,1]]){
            input.value=percent;input.dispatchEvent(new Event('input'));
            const profile=readDesignedSpeciesProfile(),stats=combinedBodyPartStats(profile.bodyParts);
            if(stats.visionRangeMeters!==range)throw new Error(`Incorrect vision at ${percent}%`);
            const parts=BODY_PART_SLOTS.eyes.render(profile.bodyParts.eyes,{length:1,height:1,width:1},M4);
            if(opacity===0?parts.length!==0:parts.length!==2||parts.some(part=>part[3]!==opacity))
              throw new Error(`Incorrect eye opacity at ${percent}%`);
            const colors=designedSpeciesPreview.fish.userData.geos[0].getAttribute('color');
            if(colors.itemSize!==4||(opacity>0&&!Array.from(colors.array).some((v,i)=>i%4===3&&Math.abs(v-opacity)<1e-6)))
              throw new Error('Eye alpha did not reach the model geometry');
          }
          select.value='0';select.dispatchEvent(new Event('change'));
          if(Number(input.value)!==0)throw new Error('Returning to complex eyes changed the photoreceptors');
          select.value='2';select.dispatchEvent(new Event('change'));
          for(const [percent,range,patternOpacity] of [[0,10,0],[50,20,0.5],[100,30,1]]){
            input.value=percent;input.dispatchEvent(new Event('input'));
            const profile=readDesignedSpeciesProfile(),stats=combinedBodyPartStats(profile.bodyParts);
            if(stats.visionRangeMeters!==range||stats.visionAngleDegrees!==270)
              throw new Error(`Incorrect compound eye vision at ${percent}%`);
            const parts=BODY_PART_SLOTS.eyes.render(profile.bodyParts.eyes,{length:1,height:1,width:1},M4);
            if(parts.length!==(percent?4:2)||(percent&&(parts[1][3]!==patternOpacity||parts[3][3]!==patternOpacity)))
              throw new Error(`Incorrect compound eye pattern at ${percent}%`);
            if(percent===100&&(parts[0][2].getHex()!==0x101b50||parts[1][2].getHex()!==0x9ca5ae))
              throw new Error('Compound eye colors are incorrect');
          }
          select.value='3';select.dispatchEvent(new Event('change'));
          const bodyColor=new THREE.Color(0x12ab56),shape={length:1,height:1,width:1};
          for(const [percent,angle,upkeep] of [[0,270,0.06],[50,300,0.065],[100,330,0.07]]){
            input.value=percent;input.dispatchEvent(new Event('input'));
            const profile=readDesignedSpeciesProfile(),stats=combinedBodyPartStats(profile.bodyParts);
            const parts=BODY_PART_SLOTS.eyes.render(profile.bodyParts.eyes,shape,M4,bodyColor);
            if(stats.visionRangeMeters!==30||stats.visionAngleDegrees!==angle||Math.abs(stats.visionUpkeep-upkeep)>1e-9)
              throw new Error(`Incorrect eye stalk stats at ${percent}%`);
            if(parts.length!==(percent?6:4))throw new Error(`Incorrect stalk geometry at ${percent}%`);
            if(percent){
              if(parts[0][2]!==bodyColor||parts[3][2]!==bodyColor||parts[1][2].getHex()!==0x101b50||parts[2][2].getHex()!==0x9ca5ae)
                throw new Error('Stalks must use the body color and retain compound eyes');
              const eyeZ=parts[1][1].elements[14],patternZ=parts[2][1].elements[14],expected=0.37+0.18*percent/100;
              if(Math.abs(Math.abs(eyeZ)-expected)>1e-9||Math.abs(patternZ)<=Math.abs(eyeZ))
                throw new Error('Compound eyes and pattern did not move with the stalks');
            }
          }
          const dietInput=$('design-diet'),originalDiet=dietInput.value;
          for(const diet of [0,1]){
            dietInput.value=diet;dietInput.dispatchEvent(new Event('input'));
            const body=new THREE.Color(`hsl(${Math.round(150-diet*145)},48%,${Math.round(52-diet*8)}%)`);
            const countBodyVertices=percent=>{
              input.value=percent;input.dispatchEvent(new Event('input'));
              const colors=designedSpeciesPreview.fish.userData.geos[0].attributes.color.array;
              let count=0;
              for(let i=0;i<colors.length;i+=4)
                if(Math.abs(colors[i]-body.r)<1e-6&&Math.abs(colors[i+1]-body.g)<1e-6&&Math.abs(colors[i+2]-body.b)<1e-6)count++;
              return count;
            };
            const without=countBodyVertices(0),withStalks=countBodyVertices(100);
            if(withStalks-without!==2*eyeGeometry.index.count)
              throw new Error('Rendered stalks did not use the changing body color');
          }
          dietInput.value=originalDiet;dietInput.dispatchEvent(new Event('input'));
          const setPart=(id,edge,progress)=>{
            const edgeInput=$(`design-${id}-edge`),progressInput=$(`design-${id}`);
            edgeInput.value=edge;edgeInput.dispatchEvent(new Event('change'));
            progressInput.value=progress;progressInput.dispatchEvent(new Event('input'));
          };
          for(const [edge,progress,speed,agility,tailCount,limbCount] of [
            [0,0,0.1,1,1,0],[0,100,0.475,2.65,2,2],[1,100,1.15,5.2,2,2]
          ]){
            setPart('tail',edge,progress);setPart('limbs',edge,progress);
            const profile=readDesignedSpeciesProfile(),color=new THREE.Color(0xffffff);
            if(Math.abs(profile.swimmingSpeed-speed)>1e-9||Math.abs(profile.agility-agility)>1e-9)
              throw new Error('Design locomotion did not follow fins');
            if(BODY_PART_SLOTS.tail.render(profile.bodyParts.tail,shape,M4,color,color).length!==tailCount||
               BODY_PART_SLOTS.limbs.render(profile.bodyParts.limbs,shape,M4,color,color).length!==limbCount)
              throw new Error('Tail or limb model did not follow its gene');
            if(!$('design-locomotion-summary').textContent.includes(profile.agility.toFixed(2)))
              throw new Error('Derived locomotion summary did not update');
          }
          const fish=designedSpeciesPreview.fish,camera=designedSpeciesPreview.camera;
          for(let angle=0;angle<24;angle++){
            fish.rotation.y=angle*Math.PI/12;fish.updateMatrixWorld(true);camera.updateMatrixWorld();
            for(const mesh of [fish.children[0],fish.userData.tail.children[0]]){
              const vertices=mesh.geometry.attributes.position,point=new THREE.Vector3();
              for(let i=0;i<vertices.count;i++){
                point.fromBufferAttribute(vertices,i).applyMatrix4(mesh.matrixWorld).project(camera);
                if(Math.abs(point.x)>1||Math.abs(point.y)>1)throw new Error('Fin model is clipped in preview');
              }
            }
          }
          select.value='1';select.dispatchEvent(new Event('change'));
          input.value='0';input.dispatchEvent(new Event('input'));
          $('design-specimen-count').value='1';$('design-specimen-count').dispatchEvent(new Event('input'));
          $('design-introduce').click();
          if(!sel||sel.vision!==0||sel.visionUpkeep!==0||sel.bodyParts.eyes.from!=='noEyes'||sel.bodyParts.eyes.t!==0)
            throw new Error('Introduced animal did not inherit the designed no-eyes gene');
        }""")
        page.evaluate("""()=>{
          paused=true;reset();
          const base=cs[0],root=species.find(item=>item.id===base.speciesId);
          simulationYears=100;
          const animal=applyBodyPartStats({...base,id:++idc,massKg:R.massKg[1],maxMassKg:R.massKg[1],diet:1,bodyParts:{...DEFAULTS.bodyParts,eyes:makeBodyPartGene(BODY_PART_SLOTS.eyes,'photoreceptors','complexEyes',1)},damage:R.damage[1],aggressiveness:R.aggressiveness[1],birthMassFraction:R.birthMassFraction[1],averageEggs:R.averageEggs[1],gestationYears:R.gestationYears[1]});
          const branch=classifySpecies(animal,root.id);cs.push(animal);
          simulationYears=300;
          const descendant={...base,id:++idc,groupSize:2,massKg:2,maxMassKg:2};
          const leaf=classifySpecies(descendant,branch.id);cs.push(descendant);
          if(new Set([root.genusId,branch.genusId,leaf.genusId]).size!==3)throw new Error('Expected three nested clades');
          window.cladeFixture={root,branch,leaf,animal,descendant};
          simulationYears=100000;
        }""")
        page.click("button[data-panel=cladogram]")
        page.evaluate("""()=>{
          const {root,branch,leaf}=window.cladeFixture;
          const tree=$('cladogramTree'),nodes=[...tree.querySelectorAll('button[data-clade-id]')];
          if(nodes.length!==genera.length||tree.querySelectorAll('.clade-branch').length!==genera.length-1)
            throw new Error('Clade nodes or branches are missing');
          const position=id=>lastCladogramLayout.nodes.get(id).y;
          const rootY=position(root.genusId),branchY=position(branch.genusId),leafY=position(leaf.genusId);
          if(!(rootY<branchY&&branchY<leafY)||Math.abs((leafY-rootY)/(branchY-rootY)-3)>1e-8)
            throw new Error('Clade positions do not follow founding years');
          if($('cladogramScroll').scrollHeight<=$('cladogramScroll').clientHeight)
            throw new Error('Cladogram does not scroll vertically');
          if(![...tree.querySelectorAll('.clade-tick')].some(item=>item.textContent==='0'))
            throw new Error('Cladogram is missing year zero');
        }""")
        branch_id = page.evaluate("window.cladeFixture.branch.genusId")
        page.locator(f"#cladogramTree button[data-clade-id='{branch_id}']").click()
        page.wait_for_function("cladeHolotypePreview.renderer !== null")
        page.evaluate("""()=>{
          const {branch,animal,descendant}=window.cladeFixture;
          const name=genera.find(item=>item.id===branch.genusId).pluralName;
          if($('cladeDetailName').textContent!==`${name} (2)`||!$('cladeDetailPopulation').textContent.includes('3'))
            throw new Error('Clade detail did not include descendant population and species count');
          if(!$('cladeCurrentAverages').textContent.includes('0.9')||!$('cladeHolotype').children.length||
             !$('clade-holotype-model').querySelector('canvas'))
            throw new Error('Clade averages, holotype, or founder model are missing');
          animal.dead=true;simulationVisualRevision++;updateCladogram();
          if(!$('cladeFounderStatus').textContent.includes('Extinct')||!$('cladeDetailPopulation').textContent.includes('2'))
            throw new Error('Living descendants were lost when the founder went extinct');
          descendant.dead=true;simulationVisualRevision++;updateCladogram();
          if($('cladeDetails').hidden||$('cladeNoLiving').hidden||!$('cladeDetailPopulation').textContent.includes('0')||
             !$('cladeHolotype').children.length)throw new Error('Extinct clade details are missing');
          const crosses=$('cladogramTree').querySelectorAll('.clade-extinct').length;
          if(crosses<2)throw new Error('Extinct clades are missing their cross');
          $('cladogramHideExtinct').checked=true;$('cladogramHideExtinct').dispatchEvent(new Event('change'));
          if($('cladogramTree').querySelectorAll('[data-clade-id]').length!==genera.length-crosses||$('cladogramTree').querySelector('.clade-extinct'))throw new Error('Hide extinct filter failed');
          $('cladogramHideExtinct').checked=false;$('cladogramHideExtinct').dispatchEvent(new Event('change'));
          const scroll=$('cladogramScroll');scroll.scrollTop=200;
          const before=cladogramZoom;
          scroll.dispatchEvent(new WheelEvent('wheel',{deltaY:-200,clientX:scroll.getBoundingClientRect().left+50,clientY:scroll.getBoundingClientRect().top+50,cancelable:true}));
          if(!(cladogramZoom>before))throw new Error('Wheel did not zoom the cladogram');
          window.pruneDeadline=nextCladePruneYear;
        }""")
        page.locator("#cladeSignificance").fill("0")
        page.click("#pruneClades")
        page.evaluate("""()=>{
          if(genera.length!==3||!$('cladogramPruneStatus').textContent.includes('0 extinct clades'))
            throw new Error('A zero significance threshold should keep every clade');
        }""")
        page.locator("#cladeSignificance").fill("3")
        page.click("#pruneClades")
        page.evaluate("""()=>{
          const {root,branch,leaf}=window.cladeFixture;
          if(genera.length!==1||genera[0].id!==root.genusId||species.some(item=>item.id===branch.id||item.id===leaf.id))
            throw new Error('Manual pruning did not remove the insignificant extinct clades and their species');
          if(nextCladePruneYear!==window.pruneDeadline||selectedCladeId!==null||!$('cladeDetails').hidden||
             $('cladogramTree').querySelectorAll('[data-clade-id]').length!==1||
             !$('cladogramPruneStatus').textContent.includes('2 extinct clades'))
            throw new Error('Manual pruning did not refresh the panel or preserved automatic schedule');
          cladogramZoom=1;
          reset();updateCladogram();
          if(!$('cladeDetails').hidden||$('cladogramTree').querySelectorAll('[data-clade-id]').length!==genera.length)
            throw new Error('Reset did not clear the selected clade and rebuild the tree');
        }""")
        page.evaluate("""()=>{
          const baseGenus=genera[0],baseAnimal=cs[0],baseSpecies=species[0];
          genera=[];species=[];cs=[];eggs=[];selectedCladeId=null;
          for(let i=1;i<=30;i++){
            genera.push({...baseGenus,id:i,parentGenusId:null,foundingYear:(i-1)*5000,pluralName:`Clade ${i}`});
            for(let j=0;j<i;j++)species.push({...baseSpecies,id:i*100+j,genusId:i});
            cs.push({...baseAnimal,id:i,speciesId:i*100,dead:false});
          }
          simulationYears=200000;cladogramZoom=1;cladogramRevision++;updateCladogram();
          const scroll=$('cladogramScroll'),tree=$('cladogramTree');
          const anchor=lastCladogramLayout.nodes.get(22),oldSpacing=lastCladogramLayout.spacing;
          scroll.scrollLeft=anchor.x-250;scroll.scrollTop=600;
          const rect=scroll.getBoundingClientRect(),mx=300,my=200;
          const yearFraction=(scroll.scrollTop+my-30)/(lastCladogramLayout.height-60);
          const anchorScreenX=anchor.x-scroll.scrollLeft;
          const font=getComputedStyle(tree.querySelector('.clade-node')).fontSize;
          const tickFont=getComputedStyle(tree.querySelector('.clade-tick')).fontSize;
          const significance=cladeSignificance,records=[genera.length,species.length];
          scroll.dispatchEvent(new WheelEvent('wheel',{deltaY:Math.log(2)/0.0015,clientX:rect.left+mx,clientY:rect.top+my,cancelable:true}));
          if(tree.querySelectorAll('.clade-node').length!==15||!$('cladogramVisibility').textContent.includes('15 of 30'))
            throw new Error('Zoom did not filter living clades by significance');
          if(getComputedStyle(tree.querySelector('.clade-node')).fontSize!==font||getComputedStyle(tree.querySelector('.clade-tick')).fontSize!==tickFont)
            throw new Error('Zoom changed the text size');
          if(Math.abs(lastCladogramLayout.spacing-oldSpacing*0.5)>1e-8)
            throw new Error('Zoom did not compress the horizontal axis');
          if(Math.abs((scroll.scrollTop+my-30)/(lastCladogramLayout.height-60)-yearFraction)>0.001)
            throw new Error('Wheel zoom did not preserve the year under the pointer');
          if(Math.abs(lastCladogramLayout.nodes.get(22).x-scroll.scrollLeft-(mx+(anchorScreenX-mx)*0.5))>1)
            throw new Error('Wheel zoom did not preserve the nearby retained clade');
          if(genera.length!==records[0]||species.length!==records[1]||cladeSignificance!==significance)
            throw new Error('Display filtering changed records or pruning significance');
          genera.forEach(genus=>{genus.foundingYear=0});cladogramRevision++;updateCladogram();
          const labels=[...tree.querySelectorAll('.clade-node')].map(button=>button.getBoundingClientRect());
          if(!tree.querySelector('.clade-label-line'))throw new Error('Crowded clades lack label leader lines');
          for(let i=0;i<labels.length;i++)for(let j=0;j<i;j++){
            const a=labels[i],b=labels[j];
            if(a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom)
              throw new Error('Zoom compression caused clade labels to overlap');
          }
          genera.forEach(genus=>{genus.foundingYear=(genus.id-1)*5000});cladogramRevision++;updateCladogram();
          cs.forEach((animal,index)=>{animal.dead=index%2===0});
          $('cladogramHideExtinct').checked=true;$('cladogramHideExtinct').dispatchEvent(new Event('change'));
          if(tree.querySelectorAll('.clade-node').length!==8||tree.querySelector('.clade-extinct'))
            throw new Error('Zoom and hide-extinct filters do not compose');
          $('cladogramHideExtinct').checked=false;cladogramZoom=1;updateCladogram();
          const button=tree.querySelector('[data-clade-id="10"]');
          scroll.scrollLeft=parseFloat(button.style.left)-200;
          scroll.scrollTop=parseFloat(button.style.top)-200;
          window.panStart={left:scroll.scrollLeft,top:scroll.scrollTop};
        }""")
        node = page.locator("#cladogramTree [data-clade-id='10']")
        box = node.bounding_box()
        page.mouse.move(box["x"] + 20, box["y"] + 10)
        page.mouse.down()
        page.mouse.move(box["x"] - 50, box["y"] - 40, steps=5)
        page.mouse.up()
        page.evaluate("""()=>{
          const scroll=$('cladogramScroll');
          if(scroll.scrollLeft<window.panStart.left+60||scroll.scrollTop<window.panStart.top+40)
            throw new Error('Dragging did not pan the cladogram');
          if(selectedCladeId!==null)throw new Error('Dragging selected a clade');
        }""")
        node.click()
        if page.evaluate("selectedCladeId") != 10:
            raise AssertionError("A normal clade click did not select the clade")
    print("Both entry points show clade trees, details, extinct founders and preview rulers")
    page.goto((ROOT / "index.html").as_uri())
    page.wait_for_function("typeof cs !== 'undefined' && cs.length > 0")
    page.evaluate("""() => {
      paused=true;reset();
      const mutation=$('mut'),oldValue=mutation.value,oldMin=mutation.min;
      try{
        mutation.min='0';mutation.value='0';
        plants=[];phytoplankton=[];zooplankton=[];eggs=[];corpses=[];
        const parts={...DEFAULTS.bodyParts,tail:bodyPartNodeGene(BODY_PART_SLOTS.tail,'caudalTailFin'),limbs:bodyPartNodeGene(BODY_PART_SLOTS.limbs,'rayFin')};
        const parent=mk(500,500,3000,1,0.1,parts,0.1,0,false);
        parent.lifespanYears=999999;parent.averageEggs=100;parent.gestatingCount=1;
        parent.gestationYearsElapsed=gestationDuration(parent.birthMassFraction,parent.gestationYears);
        parent.eggInvestmentKcal=1000;cs=[parent];classifySpecies(parent);buildGrid();
        step(1);
        const egg=eggs[0];
        if(!egg||'speed' in egg||'swimmingSpeed' in egg||'groundSpeed' in egg||'agility' in egg)throw new Error('Egg stores independent locomotion genes');
        if(Math.abs(parent.currentEnergyUsageBreakdownKcalPerYear.fins-0.08)>1e-9)
          throw new Error('Fin upkeep was not charged');
        egg.offspring=1;egg.ageYears=hatchDuration(egg.birthMassFraction);step(1);
        const child=cs.find(animal=>animal!==parent);
        if(!child||Math.abs(child.swimmingSpeed-1.15)>1e-9||Math.abs(child.agility-5.2)>1e-9||
           bodyPartKey(child.bodyParts)!==bodyPartKey(parts))
          throw new Error('Hatchling did not derive locomotion from inherited fins');
      }finally{mutation.min=oldMin;mutation.value=oldValue;reset()}
    }""")
    introduction_result = page.evaluate("""() => {
      paused=true;reset();simulationYears=123;
      const check=(condition,message)=>{if(!condition)throw new Error(message)};
      const profile={massKg:1,diet:1,bodyParts:DEFAULTS.bodyParts,damage:DEFAULTS.damage,aggressiveness:2,birthMassFraction:DEFAULTS.birthMassFraction,averageEggs:DEFAULTS.averageEggs,gestationYears:DEFAULTS.gestationYears};
      const start=cs.length;introduceDesignedSpecies(profile,2);
      const [a,b]=cs.slice(start);
      check(a.energyKcal===maxEnergyKcal(a)&&b.energyKcal===maxEnergyKcal(b),'introduced animals did not start at full energy');
      check(a.introduction===b.introduction&&a.introduction.protectedUntilYear===5123,'cohort or 5000-year deadline is incorrect');
      introduceDesignedSpecies(profile,1);
      const outsider=cs[cs.length-1];
      check(canHuntAnimal(a,outsider,simulationYears)&&canHuntAnimal(outsider,a,simulationYears),'another introduction was incorrectly protected');
      for(const massKg of [R.massKg[0],R.massKg[1]]){
        introduceDesignedSpecies({...profile,massKg},1);
        const animal=cs[cs.length-1];
        check(animal.energyKcal===maxEnergyKcal(animal),`wrong initial energy for ${massKg} kg`);
      }
      plants=[];phytoplankton=[];zooplankton=[];eggs=[];corpses=[];cs=[a,b];buildGrid();
      for(const animal of cs){animal.x=animal.y=500;animal.a=0;animal.h=0;animal.pitch=0;animal.energyKcal=starvationThresholdKcal(animal)+100;animal.idle=false}
      const hitPoints=b.hitPoints;
      a.foodTarget=b;a.foodLock=100;simulationYears=5121.5;simulationStepCount=1;
      step(1);
      check(a.target!==b&&b.hitPoints===hitPoints,'a protected companion was targeted or attacked');
      a.x=b.x=500;a.y=b.y=500;a.foodTarget=b;a.foodLock=100;simulationYears=5122.5;
      step(0.5);
      check(b.hitPoints<hitPoints,'companions did not become attackable at the deadline');
      reset();
      return 'Introductions start full and cohort predation unlocks after exactly 5000 simulation years';
    }""")
    fish_result = page.evaluate("""() => {
      paused=true;
      const check=(condition,message)=>{if(!condition)throw new Error(message)};
      const a={...cs[0],swimmingSpeed:0.123456789,groupSize:1},b={...a},c={...a,diet:0.987654321};
      const first=createFishVisual(a),second=createFishVisual(b),different=createFishVisual(c);
      const shared=first.userData.fishBatch,other=different.userData.fishBatch;
      try{
        check(shared===second.userData.fishBatch&&shared!==other,'fish appearance batches are incorrect');
        first.position.set(1,2,3);second.position.set(4,5,6);different.position.set(7,8,9);
        beginSingletonFishFrame();
        appendSingletonFish(first);appendSingletonFish(second);appendSingletonFish(different);
        endSingletonFishFrame();
        check(shared.bodyMesh.count===2&&shared.tailMesh.count===2&&different.parent===scene,'wrong shared or standalone visuals');
        const matrix=new THREE.Matrix4();
        shared.bodyMesh.getMatrixAt(0,matrix);check(matrix.elements[12]===1,'first instance lost during resize');
        shared.bodyMesh.getMatrixAt(1,matrix);check(matrix.elements[12]===4,'second instance has wrong transform');
        meshes.set(a,first);
        const pose=captureCorpsePose(a,1,{x:0,y:0,z:0});
        check(pose.bodyMatrices.length===1&&pose.tailMatrices.length===1,'singleton corpse pose is missing');
        pose.bodyGeometry.dispose();pose.tailGeometry.dispose();meshes.delete(a);
        beginSingletonFishFrame();appendSingletonFish(second);endSingletonFishFrame();
        check(shared.bodyMesh.count===1,'hidden instances remained visible');
        disposeFishVisual(first);
        check(second.parent===scene&&shared.references===1,'remaining fish did not become standalone');
        const replacement=createFishVisual(a);
        check(second.parent===null&&shared.references===2,'matching fish were not rebatched');
        disposeFishVisual(replacement);
        check(second.parent===scene,'fish was lost after a second transition');
      }finally{
        meshes.delete(a);
        if(shared.visuals.has(first))disposeFishVisual(first);
        disposeFishVisual(second);disposeFishVisual(different);
      }
      check(!singletonFishBatches.has(shared.key)&&!singletonFishBatches.has(other.key),'unused batches leaked');
      return 'Shared fish instances preserve appearance, transforms, culling and corpse poses';
    }""")
    resize_result = page.evaluate("""() => {
      paused=true;
      const check=(condition,message)=>{if(!condition)throw new Error(message)};
      const c={...cs[0],x:W/2,y:H/2,groupSize:3,massKg:3,maxMassKg:3};
      const visual=createFishVisual(c),first=visual.members[0],geometry=visual.geos[0],body=visual.bodyMesh;
      try{
        updateGroupFishVisual(c,visual,0,0);
        c.groupSize=4;c.massKg=c.maxMassKg=4;resizeFlockVisual(c,visual,4);
        check(visual.bodyMesh===body&&visual.members[0]===first&&visual.geos[0]===geometry,'resize within capacity rebuilt flock');
        c.groupSize=5;c.massKg=c.maxMassKg=5;resizeFlockVisual(c,visual,5);
        check(visual.bodyMesh!==body&&visual.capacity>=5&&visual.members[0]===first,'capacity growth lost flock members');
        check(visual.bodyMesh.count===5&&visual.tailMesh.count===5,'grown instance count is incorrect');
        c.groupSize=2;c.massKg=c.maxMassKg=2;resizeFlockVisual(c,visual,2);
        check(visual.members.length===2&&visual.members[0]===first&&visual.bodyMesh.count===2,'shrink lost retained members');
        meshes.set(c,visual);
        const pose=captureCorpsePose(c,2,{x:0,y:0,z:0});
        check(pose.bodyMatrices.length===2&&pose.tailMatrices.length===2,'resized flock corpse pose is incorrect');
        pose.bodyGeometry.dispose();pose.tailGeometry.dispose();meshes.delete(c);
      }finally{meshes.delete(c);disposeFishVisual(visual)}
      return 'Flock resizing retains members and geometry across growth and shrinkage';
    }""")
    seabed_result = page.evaluate("""() => {
      paused=true;reset();
      const check=(condition,message)=>{if(!condition)throw new Error(message)};
      seabedFlatness=100;rocks=[];buildRockGrid();buildSeabedHeightmap();
      plants=[];phytoplankton=[];zooplankton=[];eggs=[];corpses=[];buildGrid();
      const fish=(mass,diet,speed)=>{
        const c=mk(500,500,0,mass,diet,DEFAULTS.bodyParts,0.1,0,false);c.swimmingSpeed=speed;c.groundSpeed=0;
        c.energyKcal=starvationThresholdKcal(c)+150;c.a=0;c.pitch=0;c.h=0;
        c.lifespanYears=999999;c.speciesId=1;return c;
      };
      for(const mass of [1,1000]){
        const c=fish(mass,1,0.1);cs=[c];
        const k={x:500,y:500,height:0,massKg:0.001,groupSize:1,energyKcal:5000,initialEnergyKcal:5000,ageYears:0,ancestors:[],vx:0,vy:0,vh:0,dead:false};
        corpses=[k];
        for(let i=0;i<300&&!c.meals;i++){
          step(1);
          check(fishY(c)+c.h-animalVerticalRadius(c)>=seabedHeight(c.x,c.y)-1e-8,'fish penetrated the seabed');
        }
        check(c.meals>0,`fish of ${mass} kg could not eat a seabed corpse`);
      }
      const grazer=fish(1000,0,0);cs=[grazer];corpses=[];
      plants=[makeSeaweed(510,500,SEAWEED_MAX_MASS_KG)];buildGrid();step(1);
      check(grazer.meals>0,'large grazer could not reach seaweed beyond the old fixed distance');
      const originalSeabed=seabedHeight;
      try{
        seabedHeight=(x,y)=>Math.max(0,(x-500)*0.1);
        plants=[];buildGrid();
        const climber=fish(1,1,1);climber.agility=10;climber.h=animalVerticalRadius(climber)-fishY(climber);cs=[climber];
        corpses=[{x:510,y:500,height:1,massKg:0.001,groupSize:1,energyKcal:5000,initialEnergyKcal:5000,ageYears:0,ancestors:[],vx:0,vy:0,vh:0,dead:false}];
        for(let i=0;i<100&&!climber.meals;i++){
          step(1);
          check(fishY(climber)+climber.h-animalVerticalRadius(climber)>=seabedHeight(climber.x,climber.y)-1e-8,'fish penetrated a slope');
        }
        check(climber.meals>0&&climber.x>505,'fish could not climb a seabed slope');
      }finally{seabedHeight=originalSeabed}
      const c=fish(1,1,0),visual=createFishVisual(c);
      try{
        const floor=seabedHeight(c.x,c.y);
        visual.position.set(c.x-W/2,floor,c.y-H/2);
        visual.rotation.set(0,0,Math.PI/2,'YXZ');visual.scale.setScalar(c.visualScale);
        visual.updateMatrixWorld(true);
        const lift=fishVisualClearance(visual.userData.geos,visual.children[0].matrixWorld,visual.userData.tail.children[0].matrixWorld);
        check(lift>0,'pitched fish was not lifted above the seabed');
        visual.position.y+=lift;visual.updateMatrixWorld(true);
        check(fishVisualClearance(visual.userData.geos,visual.children[0].matrixWorld,visual.userData.tail.children[0].matrixWorld)<1e-6,'visual remains below seabed');
      }finally{disposeFishVisual(visual)}
      reset();
      return 'Small and large fish eat seabed corpses; seaweed reach and pitched visual clearance work';
    }""")
    seabed_frame_result = page.evaluate("""async () => {
      paused=true;reset();
      seabedFlatness=100;rocks=[];buildRockGrid();buildSeabedHeightmap();
      const c=cs[0];c.x=W/2;c.y=H/2;c.h=animalVerticalRadius(c)-fishY(c);c.pitch=Math.PI/3;
      cam.target.set(0,0,0);cam.r=80;
      const wait=async()=>{await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame)};
      await wait();
      let visual=meshes.get(c);
      if(!visual.visible||fishVisualClearance(visual.userData.geos,visual.children[0].matrixWorld,visual.userData.tail.children[0].matrixWorld)>1e-5)
        throw new Error('Live singleton intersects the seabed');
      c.groupSize=4;c.massKg*=4;c.maxMassKg*=4;await wait();visual=meshes.get(c);
      if(!visual.isFlockVisual||!visual.bodyMesh.visible)throw new Error('Live flock was not rendered');
      const body=new THREE.Matrix4(),tail=new THREE.Matrix4();
      for(let i=0;i<visual.memberCount;i++){
        visual.bodyMesh.getMatrixAt(i,body);visual.tailMesh.getMatrixAt(i,tail);
        if(fishVisualClearance(visual.geos,body,tail)>1e-5)throw new Error('Live flock member intersects the seabed');
      }
      const before=visual,slot=BODY_PART_SLOTS.eyes;
      const other={...c,id:++idc,groupSize:1,massKg:1,maxMassKg:1,
        bodyParts:{...DEFAULTS.bodyParts,eyes:makeBodyPartGene(slot,'photoreceptors','complexEyes',0.5)}};
      mergeAnimalGroupData(c,other);simulationVisualRevision++;await wait();
      visual=meshes.get(c);
      if(visual===before||visual.bodyParts!==c.bodyParts||Math.abs(c.bodyParts.eyes.t-0.1)>1e-9)
        throw new Error('Merged flock did not update its eye model');
      reset();
      return 'Live singleton and flock visuals clear the seabed';
    }""")
    grouping_result = page.evaluate("""() => {
      paused=true;
      const original=mergeAnimalGroupsOnContact,steps=[];
      mergeAnimalGroupsOnContact=(...args)=>{steps.push(simulationStepCount);return original(...args)};
      try{
        for(const extra of [0,80]){
          reset();
          for(let i=0;i<extra;i++){
            const base=cs[0];
            cs.push({...base,id:++idc,x:(i*97)%W,y:(i*137)%H,ancestors:[],currentEnergyUsageBreakdownKcalPerYear:{}});
          }
          simulationStepCount=0;steps.length=0;
          for(let i=0;i<20;i++){
            if(extra&&cs.length<100)throw new Error('High-population fixture dropped below 100 groups');
            step(1);
          }
          if(steps.join(',')!=='10,20')throw new Error(`Unexpected grouping steps: ${steps}`);
        }
      }
      finally{mergeAnimalGroupsOnContact=original}
      return 'Contact grouping runs every tenth simulation step at low and high populations';
    }""")
    flock_result = page.evaluate("""() => {
      paused=true;
      const check=(condition,message)=>{if(!condition)throw new Error(message)};
      const c={...cs[0],x:W/2,y:H/2,h:0,groupSize:10,massKg:10,maxMassKg:10};
      const visual=createFishVisual(c),originalPosition=camera.position.clone();
      const radius=Math.max(visual.memberSpacing*.9,visual.memberSpacing*Math.sqrt(visual.memberCount)*.65);
      const originalValues=visual.flockCells.values,counts=[];
      let updates=0;
      visual.flockCells.values=function(){updates++;return originalValues.call(this)};
      try{
        for(const multiple of [10,200,1000]){
          camera.position.set(radius*multiple,fishY(c)+c.h,0);
          visual.flockAccumulator=0;visual.renderAccumulator=0;visual.renderedOnce=false;updates=0;
          for(let i=0;i<60;i++)updateGroupFishVisual(c,visual,i/60,1/60);
          counts.push(updates);
          check(visual.members.every(member=>Number.isFinite(member.x)&&Number.isFinite(member.vx)),'flock state is not finite');
        }
      }finally{camera.position.copy(originalPosition);disposeFishVisual(visual)}
      check(counts[0]>=29&&counts[0]<=30&&counts[1]>=19&&counts[1]<=20&&counts[2]>=9&&counts[2]<=10,`Unexpected flock update counts: ${counts}`);
      return `Flock animation updates by apparent size: ${counts.join(', ')}`;
    }""")
    status_result = page.evaluate("""() => {
      const check=(condition,message)=>{if(!condition)throw new Error(message)};
      paused=false;simulationYears=100;statusSampleYears=90;statusSampleAt=1000;statusSpeed=null;
      updateSimulationStatus(3000);
      check(statusSpeed===5&&$('current-year').textContent==='100'&&$('actual-speed').textContent.includes('years/sec'),'measured speed or year is incorrect');
      paused=true;updateSimulationStatus(3100);
      check(statusSpeed===0&&$('actual-speed').textContent.includes('0'),'paused speed did not reset');
      paused=false;simulationYears=0;updateSimulationStatus(3200);
      check(statusSpeed===null&&$('current-year').textContent==='0','reset did not clear the sample');
      paused=true;resetSimulationStatus();
      return 'Actual speed uses simulated years divided by elapsed real time';
    }""")
    live_status_result = page.evaluate("""async () => {
      $('spd').value='0.1';paused=false;resetSimulationStatus();
      const startYear=simulationYears;
      await new Promise(resolve=>setTimeout(resolve,1300));
      const measured=statusSpeed,advanced=simulationYears-startYear;
      paused=true;resetSimulationStatus();$('spd').value=String(DEFAULTS.simSpeed);
      if(!(advanced>0&&measured>0))throw new Error('Live simulation speed did not update');
      if(!$('actual-speed').textContent.includes('0'))throw new Error('Pause did not immediately show zero speed');
      return 'Live speed updates while running and resets on pause';
    }""")
    for width in (360, 700, 1280):
        page.set_viewport_size({"width": width, "height": 720})
        page.evaluate("""() => {
          sel=cs[0];selType='animal';showInfo();
          const status=$('simulation-status').getBoundingClientRect(),info=$('info').getBoundingClientRect(),nav=$('game-nav').getBoundingClientRect();
          const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
          if(!status.width||status.left<0||status.right>innerWidth||overlaps(status,info)||overlaps(status,nav))
            throw new Error('Simulation status is hidden, offscreen, or overlaps another overlay');
        }""")
    page.set_viewport_size({"width": 1280, "height": 720})
    result = page.evaluate("""() => {
      paused=true;sel=null;followSelected=false;
      const check=(condition,message)=>{if(!condition)throw new Error(message)};
      cam.target.set(0,0,0);cam.r=220;placeCam();updateVisibilityFrustum();
      const plant=(x,y)=>({x,y,baseHeight:0,massKg:1,visualScale:SEAWEED_VISUAL_SCALE});
      const first=plant(W/2,H/2),second=plant(W/2+10,H/2),outside=plant(0,0);
      plants=[first,second,outside];
      plantInstanceSlots=[];
      let writes=0;
      const original=plantMesh.setMatrixAt;
      plantMesh.setMatrixAt=function(...args){writes++;return original.apply(this,args)};
      renderPlants();
      check(plantMesh.count===2&&writes===2,'visible plants were not packed correctly');
      const version=plantMesh.instanceMatrix.version;
      renderPlants();
      check(writes===2&&plantMesh.instanceMatrix.version===version,'unchanged plants rewrote matrices');
      second.massKg=2;renderPlants();
      check(writes===3&&plantMesh.instanceMatrix.version===version+1,'changed plant was not updated');
      plants=[second,outside];renderPlants();
      check(plantMesh.count===1&&plantInstanceSlots[0].plant===second&&writes===4,'removed plant did not repack slots');
      const cloud=(x,y)=>({x,y,height:10,massKg:10,maxMassKg:30,visualScale:3,seed:0});
      const clouds=[cloud(W/2,H/2),cloud(0,0)];
      renderPlanktonClouds(phytoMesh,clouds,0);
      check(phytoMesh.count===PLANKTON_VISUAL_PARTS,'plankton culling failed');
      cam.target.set(-W/2,0,-H/2);placeCam();updateVisibilityFrustum();
      renderPlants();renderPlanktonClouds(phytoMesh,clouds,0);
      check(plantMesh.count===1&&plantInstanceSlots[0].plant===outside,'camera movement did not refresh plants');
      check(phytoMesh.count===PLANKTON_VISUAL_PARTS,'camera movement did not refresh plankton');
      const matrix=new THREE.Matrix4();phytoMesh.getMatrixAt(0,matrix);
      check(Math.abs(matrix.elements[12]+W/2)<1e-4&&Math.abs(matrix.elements[14]+H/2)<1e-4,'wrong plankton cloud remained visible');
      return 'Visibility and plant instance checks passed';
    }""")
    frame_result = page.evaluate("""async () => {
      const check=(condition,message)=>{if(!condition)throw new Error(message)};
      const wait=async()=>{await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame)};
      const animal=cs[0];animal.x=W/2;animal.y=H/2;
      eggs=[{x:W/2,y:H/2,height:10,parentMassKg:1,energyInvestedKcal:100,energyKcal:100,
        ageYears:0,birthMassFraction:0.1,maxMassKg:1,offspring:0,u:0}];
      bloodParticles=[{x:0,y:10,z:0,ageYears:0,lifespanYears:10,visualRadius:1,scavenging:false}];
      cam.target.set(0,0,0);simulationVisualRevision++;await wait();
      check(meshes.get(animal).visible&&eggMesh.count===EC&&bloodMesh.count===1,'visible entities were culled');
      cam.target.set(-W/2,0,-H/2);await wait();
      check(!meshes.get(animal).visible&&eggMesh.count===0&&bloodMesh.count===0,'offscreen entities were not culled');
      cam.target.set(0,0,0);await wait();
      check(meshes.get(animal).visible&&eggMesh.count===EC&&bloodMesh.count===1,'entities did not reappear after camera movement');
      return 'Live camera movement checks passed';
    }""")
    reset_result = page.evaluate("""()=>{
      paused=true;$('world').max='500';
      for(const size of [500,100,500,100]){
        $('world').value=String(size);reset();step(1);
        for(const [items,cells] of [[plants,grid],[phytoplankton,phytoGrid],[zooplankton,zooGrid],[cs,animalGrid]]){
          for(const item of items){
            const cell=cells[spatialCellIndex(item.x,item.y)];
            if(!cell||!cell.includes(item))throw new Error(`Missing grid member after world reset to ${size}%`);
          }
        }
      }
      return 'Sparse grids survived repeated world resizing';
    }""")
    performance_result = page.evaluate("""async () => {
      paused=false;reset();$('spd').value='1';
      const measure=async()=>{const start=simulationYears,t=performance.now();await new Promise(r=>setTimeout(r,1500));return (simulationYears-start)*1000/(performance.now()-t)};
      const normal=await measure();
      $('performanceMode').click();
      if(!$('wrap').classList.contains('performance-mode')||$('performanceNotice').hidden)throw new Error('Performance mode UI did not engage');
      const fast=await measure();
      if(!(fast>normal*3))throw new Error(`Performance mode too slow: ${fast} vs ${normal}`);
      if(!$('actual-speed').textContent.includes('years/sec'))throw new Error('Speed readout missing');
      $('performanceMode').click();
      if($('wrap').classList.contains('performance-mode')||!$('performanceNotice').hidden)throw new Error('Performance mode did not disengage');
      await new Promise(r=>setTimeout(r,300));
      return `Performance mode: ${normal.toFixed(0)} -> ${fast.toFixed(0)} years/sec`;
    }""")
    if errors:
        raise RuntimeError("; ".join(errors))
    print(performance_result)
    print(introduction_result)
    print(fish_result)
    print(resize_result)
    print(seabed_result)
    print(seabed_frame_result)
    print(grouping_result)
    print(flock_result)
    print(status_result)
    print(live_status_result)
    print(result)
    print(frame_result)
    print(reset_result)
    browser.close()
