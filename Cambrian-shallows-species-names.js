const FOUNDING_GENUS_NAME='Protoichthys',FOUNDING_SPECIES_EPITHET='primus';
//Singular is used for genus name, plural is used for name of corresponding clade
const GENUS_NAME_TABLE=[
  {name:'Protoichthys',pluralName:'Protoichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Thalassichthys',pluralName:'Thalassichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Pelagocetus',pluralName:'Pelagoceti',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Abyssichthys',pluralName:'Abyssichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Littorichthys',pluralName:'Littorichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Nerithys',pluralName:'Nerithyes',grammaticalGender:'feminine',grammaticalNumber:'singular',weight:1},
  {name:'Caeruleichthys',pluralName:'Caeruleichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Bathypiscis',pluralName:'Bathypisces',grammaticalGender:'feminine',grammaticalNumber:'singular',weight:1},
  {name:'Dorsichthys',pluralName:'Dorsichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Acanthichthys',pluralName:'Acanthichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Actinichthys',pluralName:'Actinichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Aerichthys',pluralName:'Aerichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Ammichthys',pluralName:'Ammichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Anthichthys',pluralName:'Anthichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Argentichthys',pluralName:'Argentichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Astrichthys',pluralName:'Astrichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Aurorichthys',pluralName:'Aurorichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Benthichthys',pluralName:'Benthichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Boreichthys',pluralName:'Boreichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Brontichthys',pluralName:'Brontichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Calichthys',pluralName:'Calichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Chelonichthys',pluralName:'Chelonichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Chlorichthys',pluralName:'Chlorichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Chromichthys',pluralName:'Chromichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Corallichthys',pluralName:'Corallichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Cryptichthys',pluralName:'Cryptichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Cyanichthys',pluralName:'Cyanichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Cyprichthys',pluralName:'Cyprichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Dendrichthys',pluralName:'Dendrichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Dracichthys',pluralName:'Dracichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Echinichthys',pluralName:'Echinichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Eoichthys',pluralName:'Eoichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Euryichthys',pluralName:'Euryichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Galeneichthys',pluralName:'Galeneichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Glaucichthys',pluralName:'Glaucichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Helioichthys',pluralName:'Helioichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Helmichthys',pluralName:'Helmichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Hyalichthys',pluralName:'Hyalichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Hydrichthys',pluralName:'Hydrichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Kymichthys',pluralName:'Kymichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Lamprichthys',pluralName:'Lamprichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Leptichthys',pluralName:'Leptichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Limnichthys',pluralName:'Limnichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Lithichthys',pluralName:'Lithichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Luminichthys',pluralName:'Luminichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Macrichthys',pluralName:'Macrichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Melanichthys',pluralName:'Melanichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Mesichthys',pluralName:'Mesichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Micrichthys',pluralName:'Micrichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Nectichthys',pluralName:'Nectichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Neichthys',pluralName:'Neichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Notoichthys',pluralName:'Notoichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Nyctichthys',pluralName:'Nyctichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Oceanoichthys',pluralName:'Oceanoichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Pachyichthys',pluralName:'Pachyichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Palaeichthys',pluralName:'Palaeichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Photicthys',pluralName:'Photicthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Platyichthys',pluralName:'Platyichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Psammichthys',pluralName:'Psammichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Rhodichthys',pluralName:'Rhodichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Selenichthys',pluralName:'Selenichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Siderichthys',pluralName:'Siderichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Stenichthys',pluralName:'Stenichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Thalattichthys',pluralName:'Thalattichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Thermichthys',pluralName:'Thermichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Trichichthys',pluralName:'Trichichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Xanthichthys',pluralName:'Xanthichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Zephyrichthys',pluralName:'Zephyrichthyes',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Acanthaspis',pluralName:'Acanthaspides',grammaticalGender:'feminine',grammaticalNumber:'singular',weight:1},
  {name:'Astraspis',pluralName:'Astraspides',grammaticalGender:'feminine',grammaticalNumber:'singular',weight:1},
  {name:'Bathyaspis',pluralName:'Bathyaspides',grammaticalGender:'feminine',grammaticalNumber:'singular',weight:1},
  {name:'Lithaspis',pluralName:'Lithaspides',grammaticalGender:'feminine',grammaticalNumber:'singular',weight:1},
  {name:'Pelagaspis',pluralName:'Pelagaspides',grammaticalGender:'feminine',grammaticalNumber:'singular',weight:1},
  {name:'Protoaspis',pluralName:'Protoaspides',grammaticalGender:'feminine',grammaticalNumber:'singular',weight:1},
  {name:'Thalassaspis',pluralName:'Thalassaspides',grammaticalGender:'feminine',grammaticalNumber:'singular',weight:1},
  {name:'Abyssocaris',pluralName:'Abyssocarides',grammaticalGender:'feminine',grammaticalNumber:'singular',weight:1},
  {name:'Eocaris',pluralName:'Eocarides',grammaticalGender:'feminine',grammaticalNumber:'singular',weight:1},
  {name:'Littoricaris',pluralName:'Littoricarides',grammaticalGender:'feminine',grammaticalNumber:'singular',weight:1},
  {name:'Nectocaris',pluralName:'Nectocarides',grammaticalGender:'feminine',grammaticalNumber:'singular',weight:1},
  {name:'Pelagocaris',pluralName:'Pelagocarides',grammaticalGender:'feminine',grammaticalNumber:'singular',weight:1},
  {name:'Protoderma',pluralName:'Protodermata',grammaticalGender:'neuter',grammaticalNumber:'singular',weight:1},
  {name:'Acanthoderma',pluralName:'Acanthodermata',grammaticalGender:'neuter',grammaticalNumber:'singular',weight:1},
  {name:'Chromoderma',pluralName:'Chromodermata',grammaticalGender:'neuter',grammaticalNumber:'singular',weight:1},
  {name:'Lithoderma',pluralName:'Lithodermata',grammaticalGender:'neuter',grammaticalNumber:'singular',weight:1},
  {name:'Thalassoderma',pluralName:'Thalassodermata',grammaticalGender:'neuter',grammaticalNumber:'singular',weight:1},
  {name:'Abyssocetus',pluralName:'Abyssoceti',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Auroracetus',pluralName:'Auroraceti',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Bathyocetus',pluralName:'Bathyoceti',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Eocetus',pluralName:'Eoceti',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Littorocetus',pluralName:'Littoroceti',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Nectocetus',pluralName:'Nectoceti',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Protocetus',pluralName:'Protoceti',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Thalassocetus',pluralName:'Thalassoceti',grammaticalGender:'masculine',grammaticalNumber:'singular',weight:1},
  {name:'Abyssopiscis',pluralName:'Abyssopisces',grammaticalGender:'feminine',grammaticalNumber:'singular',weight:1},
  {name:'Littoripiscis',pluralName:'Littoripisces',grammaticalGender:'feminine',grammaticalNumber:'singular',weight:1},
  {name:'Pelagopiscis',pluralName:'Pelagopisces',grammaticalGender:'feminine',grammaticalNumber:'singular',weight:1},
  {name:'Protopiscis',pluralName:'Protopisces',grammaticalGender:'feminine',grammaticalNumber:'singular',weight:1},
  {name:'Thalassopiscis',pluralName:'Thalassopisces',grammaticalGender:'feminine',grammaticalNumber:'singular',weight:1}
];
const SPECIES_EPITHET_TABLE=[
  {name:'maynardi',forms:{masculine:{singular:'maynardi',plural:'maynardi'},feminine:{singular:'maynardi',plural:'maynardi'},neuter:{singular:'maynardi',plural:'maynardi'}},weight:1,traitWeights:{}},
  {name:'zunigai',forms:{masculine:{singular:'zunigai',plural:'zunigai'},feminine:{singular:'zunigai',plural:'zunigai'},neuter:{singular:'zunigai',plural:'zunigai'}},weight:1,traitWeights:{}},
  {name:'primus',forms:{masculine:{singular:'primus',plural:'primi'},feminine:{singular:'prima',plural:'primae'},neuter:{singular:'primum',plural:'prima'}},weight:1,traitWeights:{}},
  {name:'lucens',forms:{masculine:{singular:'lucens',plural:'lucentes'},feminine:{singular:'lucens',plural:'lucentes'},neuter:{singular:'lucens',plural:'lucentia'}},weight:1,traitWeights:{}},
  {name:'pusillum',forms:{masculine:{singular:'pusillus',plural:'pusilli'},feminine:{singular:'pusilla',plural:'pusillae'},neuter:{singular:'pusillum',plural:'pusilla'}},weight:1,traitWeights:{smaller:6}},
  {name:'parvulum',forms:{masculine:{singular:'parvulus',plural:'parvuli'},feminine:{singular:'parvula',plural:'parvulae'},neuter:{singular:'parvulum',plural:'parvula'}},weight:1,traitWeights:{smaller:6}},
  {name:'minor',forms:{masculine:{singular:'minor',plural:'minores'},feminine:{singular:'minor',plural:'minores'},neuter:{singular:'minus',plural:'minora'}},weight:1,traitWeights:{smaller:8}},
  {name:'major',forms:{masculine:{singular:'major',plural:'majores'},feminine:{singular:'major',plural:'majores'},neuter:{singular:'majus',plural:'majora'}},weight:1,traitWeights:{larger:8}},
  {name:'gigantea',forms:{masculine:{singular:'giganteus',plural:'gigantei'},feminine:{singular:'gigantea',plural:'giganteae'},neuter:{singular:'giganteum',plural:'gigantea'}},weight:1,traitWeights:{larger:8}},
  {name:'velox',forms:{masculine:{singular:'velox',plural:'veloces'},feminine:{singular:'velox',plural:'veloces'},neuter:{singular:'veloce',plural:'velocia'}},weight:1,traitWeights:{faster:8}},
  {name:'robustus',forms:{masculine:{singular:'robustus',plural:'robusti'},feminine:{singular:'robusta',plural:'robustae'},neuter:{singular:'robustum',plural:'robusta'}},weight:1,traitWeights:{}},
  {name:'gracilis',forms:{masculine:{singular:'gracilis',plural:'graciles'},feminine:{singular:'gracilis',plural:'graciles'},neuter:{singular:'gracile',plural:'gracilia'}},weight:1,traitWeights:{smaller:4}},
  {name:'ovalis',forms:{masculine:{singular:'ovalis',plural:'ovales'},feminine:{singular:'ovalis',plural:'ovales'},neuter:{singular:'ovale',plural:'ovalia'}},weight:1,traitWeights:{}},
  {name:'elongata',forms:{masculine:{singular:'elongatus',plural:'elongati'},feminine:{singular:'elongata',plural:'elongatae'},neuter:{singular:'elongatum',plural:'elongata'}},weight:1,traitWeights:{}},
  {name:'longicauda',forms:{masculine:{singular:'longicaudus',plural:'longicaudi'},feminine:{singular:'longicauda',plural:'longicaudae'},neuter:{singular:'longicaudum',plural:'longicauda'}},weight:1,traitWeights:{}},
  {name:'umbratus',forms:{masculine:{singular:'umbratus',plural:'umbrati'},feminine:{singular:'umbrata',plural:'umbratae'},neuter:{singular:'umbratum',plural:'umbrata'}},weight:1,traitWeights:{}},
  {name:'simplex',forms:{masculine:{singular:'simplex',plural:'simplices'},feminine:{singular:'simplex',plural:'simplices'},neuter:{singular:'simplex',plural:'simplicia'}},weight:1,traitWeights:{}},
  {name:'marinus',forms:{masculine:{singular:'marinus',plural:'marini'},feminine:{singular:'marina',plural:'marinae'},neuter:{singular:'marinum',plural:'marina'}},weight:1,traitWeights:{}},
  {name:'parvus',forms:{masculine:{singular:'parvus',plural:'parvi'},feminine:{singular:'parva',plural:'parvae'},neuter:{singular:'parvum',plural:'parva'}},weight:1,traitWeights:{smaller:6}},
  {name:'ferox',forms:{masculine:{singular:'ferox',plural:'feroces'},feminine:{singular:'ferox',plural:'feroces'},neuter:{singular:'ferox',plural:'ferocia'}},weight:1,traitWeights:{moreAggressive:8}},
  {name:'vulgaris',forms:{masculine:{singular:'vulgaris',plural:'vulgares'},feminine:{singular:'vulgaris',plural:'vulgares'},neuter:{singular:'vulgare',plural:'vulgaria'}},weight:1,traitWeights:{}},
  {name:'spectabilis',forms:{masculine:{singular:'spectabilis',plural:'spectabiles'},feminine:{singular:'spectabilis',plural:'spectabiles'},neuter:{singular:'spectabile',plural:'spectabilia'}},weight:1,traitWeights:{}}
];
function requireNameEntry(table,name,category){
  const entry=table.find(candidate=>candidate.name===name);
  if(!entry)throw new Error(`Unknown ${category} name: ${name}`);
  return entry;
}
function chooseWeightedEntry(entries,weightFor,category){
  const weighted=entries.map(entry=>({entry,weight:weightFor(entry)}));
  if(!weighted.length||weighted.some(candidate=>!Number.isFinite(candidate.weight)||candidate.weight<0))throw new Error(`Invalid ${category} name weights`);
  const total=weighted.reduce((sum,candidate)=>sum+candidate.weight,0);
  if(total<=0)throw new Error(`No ${category} names have positive weight`);
  let choice=Math.random()*total;
  for(const candidate of weighted){choice-=candidate.weight;if(choice<0)return candidate.entry}
  throw new Error(`Unable to choose a ${category} name`);
}
function speciesEpithetWeights(holotype,reference){
  const bias=(value,baseline)=>value===baseline?0:value===0||baseline===0?1:clamp(Math.abs(Math.log(value/baseline))/Math.log(2),0,1);
  const sizeBias=bias(holotype.maxMassKg,reference.maxMassKg),speedBias=bias(holotype.swimmingSpeed,reference.swimmingSpeed),aggressionBias=bias(holotype.aggressiveness,reference.aggressiveness);
  return SPECIES_EPITHET_TABLE.map(entry=>{
    const traits=entry.traitWeights||{};
    let weight=entry.weight;
    if(holotype.maxMassKg>reference.maxMassKg*1.1)weight+=(traits.larger||0)*sizeBias;
    if(holotype.maxMassKg<reference.maxMassKg*0.91)weight+=(traits.smaller||0)*sizeBias;
    if(holotype.swimmingSpeed>reference.swimmingSpeed*1.1)weight+=(traits.faster||0)*speedBias;
    if(holotype.aggressiveness>reference.aggressiveness*1.1)weight+=(traits.moreAggressive||0)*aggressionBias;
    return{epithet:entry.name,entry,weight};
  });
}
function speciesEpithetForm(entry,genus){
  const genderForms=entry.forms&&entry.forms[genus.grammaticalGender],form=genderForms&&genderForms[genus.grammaticalNumber];
  if(typeof form!=='string'||!form)throw new Error(`Missing ${genus.grammaticalGender} ${genus.grammaticalNumber} form for epithet ${entry.name}`);
  return form;
}
function chooseWeightedEpithet(holotype,reference,genus){
  const candidates=speciesEpithetWeights(holotype,reference),selected=chooseWeightedEntry(candidates,candidate=>candidate.weight,'species epithet');
  return speciesEpithetForm(selected.entry,genus);
}
function makeGenusName(){
  if(!genera.length)return requireNameEntry(GENUS_NAME_TABLE,FOUNDING_GENUS_NAME,'founding genus');
  const unused=GENUS_NAME_TABLE.filter(entry=>!genera.some(genus=>genus.name===entry.name));
  const selected=chooseWeightedEntry(unused.length?unused:GENUS_NAME_TABLE,entry=>entry.weight,'genus');
  const suffix=unused.length?'':` ${genera.length+1}`;
  return{...selected,name:selected.name+suffix,pluralName:selected.pluralName+suffix};
}
function makeSpeciesName(genus,holotype){
  if(!species.length){
    const foundingEpithet=requireNameEntry(SPECIES_EPITHET_TABLE,FOUNDING_SPECIES_EPITHET,'founding species epithet');
    return`${genus.name} ${speciesEpithetForm(foundingEpithet,genus)}`;
  }
  const base=`${genus.name} ${chooseWeightedEpithet(holotype,genus.foundingHolotype,genus)}`;
  return species.some(candidate=>candidate.name===base)?`${base} ${formatCompactNumber(speciesIdCounter)}`:base;
}
