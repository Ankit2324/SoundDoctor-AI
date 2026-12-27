const assert=require("node:assert/strict"),ML=require("../dist/ml.js");
for(const machine of ["fan","pump","motor"]){
 const items=["normal","abnormal"].flatMap(label=>Array.from({length:8},(_,i)=>({label,features:ML.extract(ML.synth(label,300+17*i+(label==="normal"?0:100),3,machine),ML.SR).features})));
 assert.equal(items[0].features.length,ML.names.length);
 assert(items.every(i=>i.features.every(Number.isFinite)));
 const model=ML.fit(items),scores=ML.validate(items);
 let correct=0,uncertain=0;
 for(const label of ["normal","abnormal"])for(let i=0;i<8;i++){
 const pred=model.predict(ML.extract(ML.synth(label,9000+37*i,4,machine),ML.SR).features);
 if(pred.label===label)correct++;if(pred.label==="uncertain")uncertain++;
 }
 console.log(machine,"LOO",scores,"unseen synthetic",correct+"/16","uncertain",uncertain);
 assert(correct>=12);
}
assert.throws(()=>ML.extract(new Float32Array(16000),16000),/quiet/);
assert.throws(()=>ML.extract(new Float32Array(8000),16000),/1 second/);
assert.throws(()=>ML.fit([]),/3 Normal/);
console.log("ML checks passed.");
