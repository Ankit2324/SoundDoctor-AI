"use strict";
const $=id=>document.getElementById(id),ML=SoundML, machines={fan:"Industrial fan",pump:"Water pump",motor:"Electric motor"},labels={normal:"Normal",abnormal:"Abnormal",uncertain:"Uncertain"};
const get=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}};
const state=get("sounddoctor-data-v1",{datasets:{},modes:{},history:[]});
state.datasets??={};state.modes??={};state.history??=[];
let audio=null,lastResult=null,recorder=null,stream=null,recordTimer=null,recordStart=0,toastTimer,trainingBusy=false,analysisBusy=false,decodeVersion=0,trainMode="real",currentPage="dashboard",trainingKey="";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pct=x=>Math.round(x*100)+"%";
const machine=()=>$("machine").value;
const trainMachine=()=>$("training-machine").value;
const mode=m=>state.modes[m]||"real";
const data=(m,md=mode(m))=>state.datasets[m+"-"+md]??={items:[],trained:false,validation:null};
const save=()=>{try{localStorage.setItem("sounddoctor-data-v1",JSON.stringify(state));}catch{notify("Could not save locally; changes remain available in this session.");}};
function notify(msg){$("toast").textContent=msg;$("toast").classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").classList.remove("show"),4500);}
function showError(msg){$("analysis-error").hidden=!msg;$("analysis-error").textContent=msg||"";}
function showPage(p){
 if(!["dashboard","training","history","guide"].includes(p))p="dashboard";
 currentPage=p;document.querySelectorAll(".page").forEach(s=>s.hidden=s.id!==p);
 document.querySelectorAll(".nav").forEach(b=>{b.classList.toggle("active",b.dataset.page===p);b.setAttribute("aria-label",b.textContent.trim());});
 $("crumb").textContent={dashboard:"Sound analysis",training:"Model training",history:"Analysis history",guide:"How it works"}[p];
 if(p==="training")renderTraining();if(p==="history")renderHistory();if(p==="dashboard"){renderDashboard();requestAnimationFrame(drawSignals);}window.scrollTo(0,0);
}
document.querySelectorAll(".nav").forEach(b=>b.onclick=()=>showPage(b.dataset.page));document.querySelector(".brand").onclick=e=>{e.preventDefault();showPage("dashboard");};
$("help-btn").onclick=()=>showPage("guide");$("back-analysis").onclick=()=>{ $("machine").value=trainMachine();clearAudio();showPage("dashboard");};$("banner-btn").onclick=()=>{$("training-machine").value=machine();trainMode=mode(machine());showPage("training");};
function renderDashboard(){
 let h=state.history,m=machine(),d=data(m),md=mode(m);
 $("metric-total").textContent=h.length;$("metric-normal").textContent=h.filter(x=>x.label==="normal").length;$("metric-abnormal").textContent=h.filter(x=>x.label==="abnormal").length;$("history-count").textContent=h.length;
 $("metric-model").textContent=d.trained?(md==="demo"?"Demo model":"Trained"):"Not trained";
 $("metric-description").textContent=d.trained?d.items.length+" examples · "+machines[m]:"Start with demo or recordings";
 $("banner-title").textContent=d.trained?(md==="demo"?"Synthetic demo model ready":"Your recorded-audio model is ready"):"Start with an experimental model";
 $("banner-text").textContent=d.trained?(md==="demo"?"Trained on simulated data only. Do not rely on this model for actual equipment decisions.":"Trained on your labeled recordings. Validate on independent recordings before relying on predictions."):"Train on labeled recordings or try a synthetic demonstration to explore the workflow.";
 $("banner-btn").textContent=d.trained?"Manage model":"Set up model";
 $("analyze-btn").disabled=!audio||analysisBusy;
}
$("machine").onchange=()=>{clearAudio();renderDashboard();};
function selectTab(t){document.querySelectorAll(".tab").forEach(b=>b.classList.toggle("selected",b.dataset.tab===t));$("upload-tab").hidden=t!=="upload";$("record-tab").hidden=t!=="record";}
document.querySelectorAll(".tab").forEach(b=>b.onclick=()=>selectTab(b.dataset.tab));
async function decodeFile(file){
 if(file.size>30*1024*1024)throw Error("Choose an audio file under 30 MB.");
 const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw Error("This browser does not support audio decoding.");
 const ctx=new AC();try{let b=await ctx.decodeAudioData(await file.arrayBuffer()),length=Math.min(b.length,Math.ceil(b.sampleRate*15)),x=new Float32Array(length);
 for(let ch=0;ch<b.numberOfChannels;ch++){const s=b.getChannelData(ch);for(let i=0;i<length;i++)x[i]+=s[i]/b.numberOfChannels;}
 return ML.extract(x,b.sampleRate);
 }catch(e){throw Error(e.message||"Could not decode this file. Try a WAV recording.");}finally{await ctx.close().catch(()=>{});}
}
function clearResult(){lastResult=null;$("empty-result").hidden=false;$("result-content").hidden=true;}
function clearAudio(){decodeVersion++;audio=null;clearResult();showError("");$("audio-info").hidden=true;$("audio-file").value="";renderDashboard();drawSignals();}
function setAudio(obj){audio=obj;clearResult();showError("");$("audio-info").hidden=false;$("audio-name").textContent=obj.name;$("audio-details").textContent=obj.result.duration.toFixed(1)+"s analyzed · "+(obj.synthetic?"Synthetic test signal":"Local audio");renderDashboard();drawSignals();}
async function loadAudio(file){if(!file)return;const v=++decodeVersion;clearResult();audio=null;renderDashboard();showError("");$("audio-info").hidden=true;notify("Extracting acoustic features…");try{const f=await decodeFile(file);if(v!==decodeVersion)return;setAudio({name:file.name,result:f,synthetic:false});}catch(e){if(v!==decodeVersion)return;showError(e.message);}}
$("audio-file").onchange=e=>loadAudio(e.target.files[0]);$("dropzone").onclick=()=>$("audio-file").click();$("dropzone").onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();$("audio-file").click();}};
["dragenter","dragover"].forEach(ev=>$("dropzone").addEventListener(ev,e=>{e.preventDefault();$("dropzone").classList.add("drag");}));["dragleave","drop"].forEach(ev=>$("dropzone").addEventListener(ev,e=>{e.preventDefault();$("dropzone").classList.remove("drag");}));$("dropzone").addEventListener("drop",e=>loadAudio(e.dataTransfer.files[0]));
$("remove-audio").onclick=clearAudio;$("new-analysis").onclick=()=>{clearAudio();selectTab("upload");$("dropzone").focus();};
$("demo-normal").onclick=()=>demoTest("normal");$("demo-abnormal").onclick=()=>demoTest("abnormal");
function demoTest(label){decodeVersion++;try{let seed=9000+Math.floor(Math.random()*900000),result=ML.extract(ML.synth(label,seed,4,machine()),ML.SR);setAudio({name:"Generated "+label+" test.wav",synthetic:true,result});if(mode(machine())!=="demo"||!data(machine()).trained)notify("Synthetic sound loaded. Set up a synthetic demo model to classify it.");}catch(e){showError(e.message);}}
async function toggleRecording(){
 if(recorder&&recorder.state==="recording"){recorder.stop();return;}
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){showError("Microphone recording is unavailable here. Upload an audio file instead.");return;}
 $("record-btn").disabled=true;showError("");try{
 stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
 if(currentPage!=="dashboard"){stream.getTracks().forEach(t=>t.stop());return;}
 const parts=[];recorder=new MediaRecorder(stream);recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data);};recorder.onstop=()=>{
 clearInterval(recordTimer);stream.getTracks().forEach(t=>t.stop());$("record-dot").classList.remove("live");$("record-btn").textContent="Start recording";$("record-message").textContent="Record up to 15 seconds";
 const f=new File(parts,"Machine recording "+new Date().toISOString().slice(11,19).replaceAll(":","-")+".webm",{type:recorder.mimeType||"audio/webm"});recorder=null;loadAudio(f);};
 recorder.start();recordStart=Date.now();$("record-dot").classList.add("live");$("record-clock").textContent="00:00";$("record-btn").textContent="Stop recording";$("record-message").textContent="Recording locally…";recordTimer=setInterval(()=>{let s=Math.floor((Date.now()-recordStart)/1000);$("record-clock").textContent="00:"+String(s).padStart(2,"0");if(s>=15&&recorder?.state==="recording")recorder.stop();},100);
 }catch(e){stream?.getTracks().forEach(t=>t.stop());showError("Microphone access failed. Allow permission or upload a sound file.");}finally{$("record-btn").disabled=false;}
}
$("record-btn").onclick=toggleRecording;
function drawSignals(){
 const f=audio?.result;const specs=[["waveform",f?.waveform],["spectrum",f?.bands]];
 for(const [id,values] of specs){
   let c=$(id),w=c.clientWidth,h=c.clientHeight;if(!w||!h)continue;const d=Math.min(devicePixelRatio||1,2);c.width=Math.round(w*d);c.height=Math.round(h*d);let ctx=c.getContext("2d");ctx.scale(d,d);
   ctx.strokeStyle="#e5ecef";ctx.lineWidth=1;for(let i=1;i<5;i++){ctx.beginPath();ctx.moveTo(0,h*i/5);ctx.lineTo(w,h*i/5);ctx.stroke();}
   if(!values){ctx.fillStyle="#9facb8";ctx.textAlign="center";ctx.font="12px system-ui";ctx.fillText("Waiting for audio",w/2,h/2-7);continue;}
   if(id==="waveform"){let step=w/values.length,max=Math.max(...values,.02);ctx.fillStyle="#159c86";values.forEach((v,i)=>{let a=Math.max(1,v/max*(h-8)*.48);ctx.fillRect(i*step,h/2-a,Math.max(.7,step*.67),a*2);});}
   else{let step=w/values.length,max=Math.max(...values,.001);values.forEach((v,i)=>{let a=Math.log10(1+99*v/max)/2*(h-8);ctx.fillStyle=i<4?"#137e78":"#58b7ac";ctx.fillRect(i*step+3,h-a,Math.max(1,step-6),a);});}
 }
 $("signal-duration").textContent=f?f.duration.toFixed(1)+" seconds":"No audio";$("wave-end").textContent=f?f.duration.toFixed(1)+"s":"—";
 $("f-rms").textContent=f?f.rms.toFixed(4):"—";$("f-centroid").textContent=f?Math.round(f.centroid)+" Hz":"—";$("f-rolloff").textContent=f?Math.round(f.rolloff)+" Hz":"—";$("f-zcr").textContent=f?(f.zcr*100).toFixed(2)+"%":"—";
}
window.addEventListener("resize",drawSignals);
$("analyze-btn").onclick=()=>{
 if(!audio)return;const m=machine(),md=mode(m),d=data(m);
 if(!d.trained){showError("No trained model for "+machines[m]+". Set up a model in Model training first.");return;}
 if(audio.synthetic&&md!=="demo"){showError("Switch to a demo model when evaluating generated sounds.");return;}
 if(!audio.synthetic&&md==="demo"){showError("A synthetic demo model is not suitable for real audio. Train on My recordings first.");return;}
 try{const p=ML.fit(d.items).predict(audio.result.features);lastResult={...p,name:audio.name,machine:m,mode:md,synthetic:audio.synthetic,date:new Date().toISOString(),duration:audio.result.duration,rms:audio.result.rms,centroid:audio.result.centroid,rolloff:audio.result.rolloff,zcr:audio.result.zcr,examples:d.items.length};
 state.history.unshift(lastResult);state.history=state.history.slice(0,200);save();renderResult(lastResult);renderDashboard();notify("Analysis complete.");}catch(e){showError(e.message);}
};
function recommendation(r){
 if(r.mode==="demo")return "Synthetic workflow test only. This result does not describe a real machine.";
 if(r.label==="uncertain")return "This recording differs from training examples. Collect representative labeled data and seek professional inspection if concerned.";
 if(r.label==="abnormal")return "Unusual acoustic patterns detected. Consider qualified inspection before relying on the equipment.";
 return "Patterns resemble normal training examples. This is not proof of safe operation; investigate any concerning signs.";
}
function renderResult(r){
 $("empty-result").hidden=true;$("result-content").hidden=false;$("result-status").className="result-status "+r.label;
 $("result-label").textContent=labels[r.label];$("result-note").textContent=r.mode==="demo"?"Synthetic demo prediction":r.label==="uncertain"?"Outside familiar training patterns":"Based on your labeled recordings";$("result-glyph").textContent={normal:"✓",abnormal:"!",uncertain:"?"}[r.label];
 $("agreement-value").textContent=pct(r.agreement);$("agreement-fill").style.width=pct(r.agreement);$("normal-vote").textContent=pct(1-r.p);$("abnormal-vote").textContent=pct(r.p);$("normal-fill").style.width=pct(1-r.p);$("abnormal-fill").style.width=pct(r.p);$("recommendation").textContent=recommendation(r);
}
function renderTraining(){
 let m=trainMachine(),d=data(m,trainMode);$("mode-real").classList.toggle("active",trainMode==="real");$("mode-demo").classList.toggle("active",trainMode==="demo");$("real-controls").hidden=trainMode!=="real";$("demo-controls").hidden=trainMode!=="demo";
 $("dataset-info").textContent=(trainMode==="demo"?"Synthetic data is a workflow demonstration and cannot establish real machine accuracy. ":"Use independently recorded, correctly labeled clips from comparable operating conditions. ")+(d.trained?"This dataset has a trained model.":"This dataset is not trained.");
 let normal=d.items.filter(x=>x.label==="normal").length,abnormal=d.items.length-normal;
 $("train-normal").textContent=normal;$("train-abnormal").textContent=abnormal;$("train-accuracy").textContent=d.validation?pct(d.validation.accuracy):"—";$("accuracy-note").textContent=d.validation?d.validation.correct+"/"+d.validation.total+" correct · "+d.validation.unknown+" uncertain":d.trained?"Needs 4 examples per class":"Train to evaluate";
 $("train-btn").disabled=trainingBusy||normal<3||abnormal<3;$("train-btn").textContent=d.trained?"Retrain / activate model":"Train model";$("generate-demo").disabled=trainingBusy;$("add-files").disabled=trainingBusy;$("clear-dataset").disabled=trainingBusy||!d.items.length;$("training-machine").disabled=trainingBusy;$("mode-real").disabled=trainingBusy;$("mode-demo").disabled=trainingBusy;
 $("training-table").innerHTML=d.items.length?d.items.map((x,i)=>'<tr><td>'+esc(x.name)+'</td><td><span class="label-tag '+x.label+'">'+labels[x.label]+'</span></td><td>'+x.duration.toFixed(1)+'s</td><td>'+(trainMode==="demo"?"Generated":"Uploaded")+'</td><td><button class="icon-button row-delete" data-index="'+i+'" aria-label="Remove recording" '+(trainingBusy?"disabled":"")+'>×</button></td></tr>').join(""):'<tr><td colspan="5" class="empty-cell">No examples yet. Add labeled audio or generate a demonstration.</td></tr>';
 document.querySelectorAll(".row-delete").forEach(b=>b.onclick=()=>{d.items.splice(+b.dataset.index,1);d.trained=false;d.validation=null;save();renderTraining();renderDashboard();});
}
function chooseMode(md){trainMode=md;$("train-message").textContent="";renderTraining();}
$("mode-real").onclick=()=>chooseMode("real");$("mode-demo").onclick=()=>chooseMode("demo");$("training-machine").onchange=()=>{trainMode=mode(trainMachine());renderTraining();};
$("add-files").onclick=()=>$("training-files").click();
$("training-files").onchange=async e=>{
 const files=Array.from(e.target.files),m=trainMachine(),label=$("train-label").value,d=data(m,"real");if(!files.length)return;trainingBusy=true;renderTraining();let added=0,failed=[];
 for(const f of files){if(d.items.length>=100){failed.push("100 example limit reached");break;}try{const r=await decodeFile(f);d.items.push({name:f.name,label,duration:r.duration,features:r.features});added++;}catch(err){failed.push(f.name+": "+err.message);}}
 if(added){d.trained=false;d.validation=null;save();}trainingBusy=false;e.target.value="";$("train-message").textContent=added+" added. "+(failed.length?failed.join("; "):"");renderTraining();renderDashboard();
};
function makeDemo(m){
 let items=[];for(let label of ["normal","abnormal"])for(let i=0;i<8;i++){let r=ML.extract(ML.synth(label,300+17*i+(label==="normal"?0:100),3,m),ML.SR);items.push({name:"Synthetic "+label+" "+(i+1)+".wav",label,duration:r.duration,features:r.features});}return items;
}
$("quick-demo").onclick=async()=>{
 if(analysisBusy)return;let m=machine();analysisBusy=true;$("quick-demo").disabled=true;$("quick-demo").textContent="Preparing…";clearAudio();await new Promise(r=>setTimeout(r,30));
 try{let d=data(m,"demo");if(!d.trained){d.items=makeDemo(m);ML.fit(d.items);d.validation=ML.validate(d.items);d.trained=true;}state.modes[m]="demo";save();
 if(machine()!==m)return;let result=ML.extract(ML.synth("abnormal",9000,4,m),ML.SR);setAudio({name:"Generated abnormal test.wav",synthetic:true,result});
 }catch(e){showError(e.message);}finally{analysisBusy=false;$("quick-demo").disabled=false;$("quick-demo").textContent="Run demo";renderDashboard();}
 if(audio?.synthetic&&machine()===m)$("analyze-btn").click();
};
$("generate-demo").onclick=async()=>{
 const m=trainMachine(),d=data(m,"demo");trainingBusy=true;renderTraining();$("train-message").textContent="Generating simulated training audio…";await new Promise(r=>setTimeout(r,25));
 try{d.items=makeDemo(m);d.trained=false;d.validation=null;save();$("train-message").textContent="16 synthetic examples created. Train the model next.";}catch(e){$("train-message").textContent=e.message;}
 trainingBusy=false;renderTraining();renderDashboard();
};
$("train-btn").onclick=async()=>{
 let m=trainMachine(),md=trainMode,d=data(m,md);trainingBusy=true;renderTraining();$("train-message").textContent="Training and evaluating…";await new Promise(r=>setTimeout(r,25));
 try{ML.fit(d.items);d.validation=ML.validate(d.items);d.trained=true;state.modes[m]=md;save();$("train-message").textContent="Model trained and activated for "+machines[m]+". "+(md==="demo"?"Demo data only.":"Validated only on available examples.");notify("Model ready for sound analysis.");}catch(e){$("train-message").textContent=e.message;}trainingBusy=false;renderTraining();renderDashboard();
};
$("clear-dataset").onclick=()=>{if(!confirm("Remove this dataset and its trained model?"))return;const d=data(trainMachine(),trainMode);d.items=[];d.trained=false;d.validation=null;save();$("train-message").textContent="Dataset cleared.";renderTraining();renderDashboard();};
function renderHistory(){
 $("history-table").innerHTML=state.history.length?state.history.map(r=>'<tr><td>'+esc(r.name)+'</td><td>'+esc(machines[r.machine])+'</td><td><span class="label-tag '+esc(r.label)+'">'+esc(labels[r.label])+'</span></td><td>'+(r.mode==="demo"?"Synthetic demo":"My recordings")+'</td><td>'+pct(r.agreement)+'</td><td>'+esc(new Date(r.date).toLocaleString())+'</td></tr>').join(""):'<tr><td colspan="6" class="empty-cell">No analysis history. Analyze a recording to get started.</td></tr>';$("export-history").disabled=!state.history.length;$("clear-history").disabled=!state.history.length;
}
$("clear-history").onclick=()=>{if(confirm("Clear all locally saved analysis results?")){state.history=[];save();renderHistory();renderDashboard();}};
function download(name,content,type){const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function csvCell(v){let s=String(v??"");if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
$("export-history").onclick=()=>{let rows=[["Recording","Machine","Classification","Model","Neighbor agreement","Date"],...state.history.map(r=>[r.name,machines[r.machine],labels[r.label],r.mode,pct(r.agreement),r.date])];download("sounddoctor-history.csv",rows.map(r=>r.map(csvCell).join(",")).join("\r\n"),"text/csv;charset=utf-8");};
$("report-btn").onclick=()=>{if(!lastResult)return;let r=lastResult;download("sounddoctor-analysis-report.html",'<html lang="en"><meta charset="utf-8"><title>SoundDoctor analysis report</title><style>body{font:16px system-ui;color:#193447;max-width:720px;margin:50px auto;padding:24px}h1{color:#087f74}dt{font-weight:700}dd{margin:4px 0 16px}aside{background:#eef5f2;padding:16px}</style><h1>SoundDoctor AI</h1><h2>Acoustic condition report</h2><dl>'+Object.entries({"Recording":r.name,"Machine":machines[r.machine],"Analysis time":new Date(r.date).toLocaleString(),"Model":r.mode==="demo"?"Synthetic demonstration":"User-provided recordings","Training examples":r.examples,"Classification":labels[r.label],"Neighbor agreement":pct(r.agreement),"Normal vote":pct(1-r.p),"Abnormal vote":pct(r.p),"Duration":r.duration.toFixed(1)+" s","RMS":r.rms.toFixed(4),"Spectral centroid":Math.round(r.centroid)+" Hz","Spectral rolloff":Math.round(r.rolloff)+" Hz"}).map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd>').join("")+'</dl><aside>'+esc(recommendation(r))+'<p>This is an experimental ML result, not a certified diagnostic. Neighbor agreement is not diagnostic certainty. Print or save as PDF using your browser’s Print command.</p></aside></html>',"text/html;charset=utf-8");};
showPage("dashboard");
