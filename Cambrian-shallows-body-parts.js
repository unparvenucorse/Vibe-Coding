// Body-part nodes define both their simulation stats and their placeholder models.
// Edges are undirected and listed in a canonical direction.
const BODY_PART_SLOTS=Object.freeze({
  eyes:Object.freeze({
    label:'Eyes',
    defaultNode:'photoreceptors',
    nodes:Object.freeze({
      noEyes:Object.freeze({
        label:'No eyes',
        stats:Object.freeze({visionRangeMeters:0,visionAngleDegrees:270,visionUpkeep:0,reactionDelayYears:1000}),
        model:Object.freeze({opacity:0,scale:0.6,thickness:0.3,side:0.37,white:0,pupil:0,compound:0,stalk:0})
      }),
      photoreceptors:Object.freeze({
        label:'Photoreceptors',
        stats:Object.freeze({visionRangeMeters:10,visionAngleDegrees:270,visionUpkeep:0.03,reactionDelayYears:500}),
        model:Object.freeze({opacity:1,scale:0.6,thickness:0.3,side:0.37,white:0,pupil:0,compound:0,stalk:0})
      }),
      complexEyes:Object.freeze({
        label:'Complex eyes',
        stats:Object.freeze({visionRangeMeters:60,visionAngleDegrees:180,visionUpkeep:0.12,reactionDelayYears:100}),
        model:Object.freeze({opacity:1,scale:0.95,thickness:1,side:0.33,white:1,pupil:0.95,compound:0,stalk:0})
      }),
      compoundEyes:Object.freeze({
        label:'Compound eyes',
        stats:Object.freeze({visionRangeMeters:30,visionAngleDegrees:270,visionUpkeep:0.06,reactionDelayYears:50}),
        model:Object.freeze({opacity:1,scale:0.95,thickness:0.15,side:0.37,white:0,pupil:0,compound:1,stalk:0})
      }),
      eyeStalks:Object.freeze({
        label:'Eye stalks',
        stats:Object.freeze({visionRangeMeters:30,visionAngleDegrees:330,visionUpkeep:0.07,reactionDelayYears:50}),
        model:Object.freeze({opacity:1,scale:0.95,thickness:0.15,side:0.37,white:0,pupil:0,compound:1,stalk:1})
      })
    }),
    edges:Object.freeze([
      Object.freeze(['photoreceptors','complexEyes']),
      Object.freeze(['noEyes','photoreceptors']),
      Object.freeze(['photoreceptors','compoundEyes']),
      Object.freeze(['compoundEyes','eyeStalks'])
    ]),
    render:renderEyes
  }),
  tail:Object.freeze({
    label:'Tail',
    defaultNode:'noTail',
    nodes:Object.freeze({
      noTail:Object.freeze({
        label:'No tail',
        stats:Object.freeze({swimmingSpeed:0,groundSpeed:0,agility:0.05,finUpkeep:0}),
        model:Object.freeze({body:0,fold:0,caudal:0})
      }),
      simpleTail:Object.freeze({
        label:'Simple tail',
        stats:Object.freeze({swimmingSpeed:0.1,groundSpeed:0.025,agility:0.1,finUpkeep:0.01}),
        model:Object.freeze({body:1,fold:0,caudal:0})
      }),
      simpleFinnedTail:Object.freeze({
        label:'Simple finned tail',
        stats:Object.freeze({swimmingSpeed:0.45,groundSpeed:0.025,agility:0.15,finUpkeep:0.04}),
        model:Object.freeze({body:1,fold:1,caudal:0})
      }),
      caudalTailFin:Object.freeze({
        label:'Caudal tail fin',
        stats:Object.freeze({swimmingSpeed:1.1,groundSpeed:0.025,agility:0.2,finUpkeep:0.1}),
        model:Object.freeze({body:1,fold:0,caudal:1})
      })
    }),
    edges:Object.freeze([
      Object.freeze(['simpleTail','simpleFinnedTail']),
      Object.freeze(['simpleFinnedTail','caudalTailFin']),
      Object.freeze(['noTail','simpleTail'])
    ]),
    animated:true,
    render:renderTail
  }),
  limbs:Object.freeze({
    label:'Limbs',
    defaultNode:'noLimbs',
    nodes:Object.freeze({
      noLimbs:Object.freeze({
        label:'No limbs',
        stats:Object.freeze({swimmingSpeed:0,groundSpeed:0,agility:0.9,finUpkeep:0}),
        animations:Object.freeze({inchworm:1}),
        model:Object.freeze({fold:0,ray:0,lobopod:0})
      }),
      simpleFinFold:Object.freeze({
        label:'Simple fin fold',
        stats:Object.freeze({swimmingSpeed:0.025,groundSpeed:0,agility:2.5,finUpkeep:0.02}),
        model:Object.freeze({fold:1,ray:0,lobopod:0})
      }),
      rayFin:Object.freeze({
        label:'Ray fin',
        stats:Object.freeze({swimmingSpeed:0.05,groundSpeed:0.025,agility:5,finUpkeep:0.06}),
        model:Object.freeze({fold:0,ray:1,lobopod:0})
      }),
      smallLobopods:Object.freeze({
        label:'Small lobopods',
        stats:Object.freeze({swimmingSpeed:0,groundSpeed:0.05,agility:0.9,finUpkeep:0.02}),
        model:Object.freeze({fold:0,ray:0,lobopod:1})
      })
    }),
    edges:Object.freeze([
      Object.freeze(['noLimbs','simpleFinFold']),
      Object.freeze(['simpleFinFold','rayFin']),
      Object.freeze(['noLimbs','smallLobopods'])
    ]),
    render:renderLimbs
  }),
  back:Object.freeze({
    label:'Back',
    defaultNode:'nothing',
    nodes:Object.freeze({
      nothing:Object.freeze({
        label:'Nothing',
        stats:Object.freeze({swimmingSpeed:0,groundSpeed:0,agility:0,finUpkeep:0}),
        model:Object.freeze({fold:0,fin:0})
      }),
      simpleDorsalFin:Object.freeze({
        label:'Simple dorsal fin',
        stats:Object.freeze({swimmingSpeed:0.025,groundSpeed:0,agility:1.6,finUpkeep:0.02}),
        model:Object.freeze({fold:1,fin:0})
      }),
      dorsalFin:Object.freeze({
        label:'Dorsal fin',
        stats:Object.freeze({swimmingSpeed:0.05,groundSpeed:0,agility:4.1,finUpkeep:0.06}),
        model:Object.freeze({fold:0,fin:1})
      })
    }),
    edges:Object.freeze([
      Object.freeze(['nothing','simpleDorsalFin']),
      Object.freeze(['simpleDorsalFin','dorsalFin'])
    ]),
    render:renderBack
  })
});

let eyeGeometry,pupilGeometry,compoundPatternGeometry,eyeBlack,eyeWhite,eyeNavy,eyeGrey;
let simpleTailGeometry,tailFoldGeometry,limbFoldGeometry,lobopodGeometry,backFoldGeometry;
function renderTail(gene,bodyShape,matrix,bodyColor,finColor){
  const model=blendBodyPartProperties(BODY_PART_SLOTS.tail,gene,'model');
  if(!simpleTailGeometry){
    simpleTailGeometry=new THREE.ConeGeometry(0.18,0.65,12);
    simpleTailGeometry.rotateZ(Math.PI/2);simpleTailGeometry.translate(-0.28,0,0);
    tailFoldGeometry=new THREE.BufferGeometry();
    tailFoldGeometry.setAttribute('position',new THREE.Float32BufferAttribute([
      -0.1,0,0,-0.58,0.22,0,-0.61,0,0,
      -0.1,0,0,-0.61,0,0,-0.58,-0.22,0
    ],3));
    tailFoldGeometry.computeVertexNormals();
  }
  const parts=[];
  if(model.body>0)parts.push([simpleTailGeometry,matrix(0,0,0,model.body,model.body,model.body),bodyColor]);
  if(model.fold>0)parts.push([tailFoldGeometry,matrix(0,0,0,1,model.fold,1),finColor]);
  if(model.caudal>0)parts.push([tailG,matrix(-0.61,0,0,0.7*model.caudal,0.7*model.caudal,0.7*model.caudal),finColor]);
  return parts;
}
function renderLimbs(gene,bodyShape,matrix,bodyColor,finColor){
  const model=blendBodyPartProperties(BODY_PART_SLOTS.limbs,gene,'model'),parts=[];
  if(model.fold>0&&!limbFoldGeometry){
    limbFoldGeometry=new THREE.BufferGeometry();
    limbFoldGeometry.setAttribute('position',new THREE.Float32BufferAttribute([
      -0.8,0,0,0.65,0,0,0.3,0,-0.17,
      -0.8,0,0,0.3,0,-0.17,-0.55,0,-0.17
    ],3));
    limbFoldGeometry.computeVertexNormals();
  }
  if(model.lobopod>0&&!lobopodGeometry)lobopodGeometry=new THREE.CylinderGeometry(0.09,0.15,0.27,10);
  for(const side of [-1,1]){
    if(model.fold>0)parts.push([limbFoldGeometry,matrix(0,-0.1*bodyShape.height,side*0.37*bodyShape.width,bodyShape.length,1,-side*model.fold),finColor]);
    if(model.ray>0)parts.push([finG,matrix(0.2*bodyShape.length,-0.18*bodyShape.height,side*0.4*bodyShape.width,model.ray,model.ray,model.ray,side*1.2,0,0.5),finColor]);
    if(model.lobopod>0)for(const x of [-0.55,-0.2,0.15,0.5]){
      parts.push([lobopodGeometry,matrix(x*bodyShape.length,(-0.4-0.1*model.lobopod)*bodyShape.height,side*0.23*bodyShape.width,model.lobopod*bodyShape.length,model.lobopod*bodyShape.height,model.lobopod*bodyShape.width),bodyColor]);
    }
  }
  return parts;
}
function renderBack(gene,bodyShape,matrix,bodyColor,finColor){
  const model=blendBodyPartProperties(BODY_PART_SLOTS.back,gene,'model'),parts=[];
  if(model.fold>0){
    if(!backFoldGeometry){
      backFoldGeometry=new THREE.BufferGeometry();
      backFoldGeometry.setAttribute('position',new THREE.Float32BufferAttribute([
        -0.75,0,0,0.7,0,0,0.3,0.22,0,
        -0.75,0,0,0.3,0.22,0,-0.5,0.22,0
      ],3));
      backFoldGeometry.computeVertexNormals();
    }
    parts.push([backFoldGeometry,matrix(0,0.4*bodyShape.height,0,bodyShape.length,model.fold,1),finColor]);
  }
  if(model.fin>0){
    const scale=bodyShape.dorsalScale*model.fin;
    parts.push([finG,matrix(-0.05*bodyShape.length,0.45*bodyShape.height,0,scale,scale,scale,0,0,0.4),finColor]);
  }
  return parts;
}
function renderEyes(gene,bodyShape,matrix,bodyColor){
  const model=blendBodyPartProperties(BODY_PART_SLOTS.eyes,gene,'model');
  if(model.opacity===0)return[];
  if(!eyeGeometry){
    eyeGeometry=new THREE.SphereGeometry(0.14,8,6);
    pupilGeometry=new THREE.SphereGeometry(0.075,6,5);
    eyeBlack=new THREE.Color(0x101010);eyeWhite=new THREE.Color(0xf4f4ee);
    eyeNavy=new THREE.Color(0x101b50);eyeGrey=new THREE.Color(0x9ca5ae);
    const positions=[],radius=0.026,innerRadius=0.022,spacing=Math.sqrt(3)*radius;
    for(let cell=-1;cell<6;cell++){
      const angle=Math.PI/6+cell*Math.PI/3;
      const x=cell<0?0:spacing*Math.cos(angle),y=cell<0?0:spacing*Math.sin(angle);
      for(let i=0;i<6;i++){
        const a=i*Math.PI/3,b=(i+1)*Math.PI/3;
        const point=(r,t)=>[x+r*Math.cos(t),y+r*Math.sin(t),0];
        positions.push(...point(radius,a),...point(radius,b),...point(innerRadius,b),
          ...point(radius,a),...point(innerRadius,b),...point(innerRadius,a));
      }
    }
    compoundPatternGeometry=new THREE.BufferGeometry();
    compoundPatternGeometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    compoundPatternGeometry.computeVertexNormals();
  }
  const color=eyeBlack.clone().lerp(eyeWhite,model.white).lerp(eyeNavy,model.compound),parts=[];
  for(const side of [-1,1]){
    const base=model.side*bodyShape.width,extension=0.18*model.stalk,eyeSide=base+extension;
    if(model.stalk>0)parts.push([eyeGeometry,matrix(0.5*bodyShape.length,0.13*bodyShape.height,side*(base+extension/2),0.32,0.32,(extension/2+0.03)/0.14),bodyColor,model.opacity]);
    parts.push([eyeGeometry,matrix(0.5*bodyShape.length,0.13*bodyShape.height,side*eyeSide,model.scale,model.scale,model.scale*model.thickness),color,model.opacity]);
    if(model.pupil>0.01)parts.push([pupilGeometry,matrix(0.57*bodyShape.length,0.14*bodyShape.height,side*(eyeSide+0.08*model.scale*model.thickness),model.pupil,model.pupil,model.pupil),eyeBlack,model.opacity]);
    if(model.compound>0)parts.push([compoundPatternGeometry,matrix(0.5*bodyShape.length,0.13*bodyShape.height,side*(eyeSide+0.14*model.scale*model.thickness+0.001),model.scale,model.scale,model.scale),eyeGrey,model.opacity*model.compound]);
  }
  return parts;
}
