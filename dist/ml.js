// SoundDoctor: audio features and a supervised, standardized k-nearest-neighbor model.
// This is an experimental acoustic classifier and not a certified fault diagnostic.
(function(root){
"use strict";
const SR=16000,N=1024,PI=Math.PI;
const bands=[0,125,250,500,750,1000,1500,2000,3000,4500,6000,8000];
const names=["RMS level","Zero-crossing rate","Crest factor","Envelope variation","Spectral centroid","Spectral rolloff","Spectral flatness","Spectral flux",...bands.slice(0,-1).map((b,i)=>b+"–"+bands[i+1]+" Hz"),...Array.from({length:8},(_,i)=>"MFCC "+(i+1))];
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const sd=(a,m=mean(a))=>Math.sqrt(mean(a.map(x=>(x-m)**2)));
function fftPower(input){
  let re=new Float64Array(N),im=new Float64Array(N);
  for(let i=0,j=0;i<N;i++){re[j]=input[i]*(0.5-0.5*Math.cos(2*PI*i/(N-1)));let bit=N>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;}
  for(let len=2;len<=N;len*=2){let ang=-2*PI/len;for(let j=0;j<len/2;j++){let c=Math.cos(ang*j),s=Math.sin(ang*j);for(let k=j;k<N;k+=len){let t=k+len/2,rr=re[t]*c-im[t]*s,ii=re[t]*s+im[t]*c;re[t]=re[k]-rr;im[t]=im[k]-ii;re[k]+=rr;im[k]+=ii;}}}
  return Array.from({length:N/2+1},(_,i)=>re[i]**2+im[i]**2);
}
function resample(samples,rate){
 const len=Math.min(Math.floor(samples.length*SR/rate),SR*15),out=new Float32Array(len);
 const ratio=rate/SR;
 for(let i=0;i<len;i++){
   const center=i*ratio;
   if(ratio>1){let lo=Math.floor(center),hi=Math.min(samples.length,Math.floor(center+ratio)),sum=0;for(let j=lo;j<hi;j++)sum+=samples[j];out[i]=sum/Math.max(hi-lo,1);}
   else{let j=Math.floor(center),t=center-j;out[i]=(samples[j]||0)*(1-t)+(samples[Math.min(j+1,samples.length-1)]||0)*t;}
 }
 return out;
}
function extract(samples,rate){
 let x=resample(samples,rate);
 if(x.length<SR)throw Error("Use an audio recording at least 1 second long.");
 let dc=0;for(let y of x)dc+=y;dc/=x.length;
 let energy=0,peak=0,zc=0;for(let i=0;i<x.length;i++){x[i]-=dc;energy+=x[i]**2;peak=Math.max(peak,Math.abs(x[i]));if(i&&((x[i]>=0)!==(x[i-1]>=0)))zc++;}
 let rms=Math.sqrt(energy/x.length);if(rms<0.0004)throw Error("The audio is too quiet. Try a clear recording of the operating machine.");
 let frames=[],env=[],prev=null,fluxes=[],bandSums=Array(bands.length-1).fill(0),spectrum=Array(N/2+1).fill(0);
 let nframes=0;
 for(let start=0;start+N<=x.length;start+=512){
   let frame=x.subarray(start,start+N),powers=fftPower(frame),total=powers.reduce((s,p)=>s+p,1e-15),ratio=powers.map(p=>p/total),centroid=ratio.reduce((s,p,i)=>s+p*i*SR/N,0);
   let cum=0,roll=0;for(let i=0;i<ratio.length;i++){cum+=ratio[i];if(cum>=.85){roll=i*SR/N;break;}}
   let flat=Math.exp(mean(powers.map(p=>Math.log(p+1e-15))))/(mean(powers)+1e-15);
   let be=bandSums.map((_,i)=>{let lo=Math.ceil(bands[i]*N/SR),hi=Math.ceil(bands[i+1]*N/SR);return ratio.slice(lo,hi).reduce((s,p)=>s+p,0);});
   for(let i=0;i<be.length;i++)bandSums[i]+=be[i];for(let i=0;i<ratio.length;i++)spectrum[i]+=ratio[i];
   let mel=Array(24).fill(0),fromMel=m=>700*(10**(m/2595)-1),melMax=2595*Math.log10(1+8000/700);
   for(let b=0;b<24;b++){let l=fromMel(b*melMax/25),c=fromMel((b+1)*melMax/25),r=fromMel((b+2)*melMax/25);for(let i=Math.ceil(l*N/SR);i<=Math.floor(r*N/SR);i++){let f=i*SR/N;mel[b]+=ratio[i]*Math.max(0,f<c?(f-l)/(c-l):(r-f)/(r-c));}}
   let logMel=mel.map(v=>Math.log(v+1e-9));
   let mfcc=Array.from({length:8},(_,j)=>logMel.reduce((s,v,k)=>s+v*Math.cos(PI*(j+1)*(k+.5)/24),0)/24);
   frames.push([centroid/8000,roll/8000,flat,...mfcc]);env.push(Math.sqrt(mean(Array.from(frame,y=>y*y))));
   if(prev)fluxes.push(Math.sqrt(ratio.reduce((s,p,i)=>s+(Math.sqrt(p)-Math.sqrt(prev[i]))**2,0)));prev=ratio;nframes++;
 }
 let avg=frames[0].map((_,j)=>mean(frames.map(f=>f[j])));
 let features=[Math.log(rms+1e-9),zc/x.length,peak/rms,sd(env)/Math.max(mean(env),1e-8),avg[0],avg[1],avg[2],mean(fluxes),...bandSums.map(b=>Math.log(b/nframes+1e-8)),...avg.slice(3)];
 const waveform=Array.from({length:192},(_,i)=>{let a=Math.floor(i*x.length/192),b=Math.floor((i+1)*x.length/192),p=0;for(let j=a;j<b;j++)p=Math.max(p,Math.abs(x[j]));return p;});
 return {features,waveform,spectrum:spectrum.map(v=>v/nframes),duration:x.length/SR,rms,peak,zcr:zc/x.length,centroid:avg[0]*8000,rolloff:avg[1]*8000,flatness:avg[2],bands:bandSums.map(v=>v/nframes)};
}
function fit(items){
 if(items.length<6||["normal","abnormal"].some(l=>items.filter(e=>e.label===l).length<3))throw Error("Add at least 3 Normal and 3 Abnormal recordings to train this machine model.");
 const m=items[0].features.map((_,i)=>mean(items.map(e=>e.features[i])));
 const scale=m.map((v,i)=>Math.max(sd(items.map(e=>e.features[i]),v),.0001));
 const normalize=f=>f.map((v,i)=>(v-m[i])/scale[i]);
 const rows=items.map(e=>({label:e.label,v:normalize(e.features)}));
 const dist=(a,b)=>Math.sqrt(mean(a.map((v,i)=>(v-b[i])**2)));
 let nearest=rows.map((r,i)=>Math.min(...rows.filter((_,j)=>j!==i).map(q=>dist(q.v,r.v))));
 let threshold=Math.max(.75,mean(nearest)+3*sd(nearest));
 return {predict(f){
   let v=normalize(f),d=rows.map(r=>({label:r.label,d:dist(r.v,v)})).sort((a,b)=>a.d-b.d),k=Math.min(5,d.length),ns=d.slice(0,k),votes={normal:0,abnormal:0};
   for(let n of ns)votes[n.label]+=1/(.035+n.d);
   let p=votes.abnormal/(votes.normal+votes.abnormal),outlier=d[0].d>threshold;
   return {label:outlier?"uncertain":p>=.5?"abnormal":"normal",p,agreement:Math.max(p,1-p),distance:d[0].d,threshold,outlier};
 }};
}
function validate(items){
 if(["normal","abnormal"].some(l=>items.filter(e=>e.label===l).length<4))return null;
 let correct=0,unknown=0,tp=0,tn=0,fp=0,fn=0;
 for(let i=0;i<items.length;i++){let y=items[i].label,p=fit(items.filter((_,j)=>i!==j)).predict(items[i].features).label;
 if(p==="uncertain"){unknown++;continue;} if(y===p)correct++;if(y==="abnormal"){if(p==="abnormal")tp++;else fn++;}else if(p==="normal")tn++;else fp++;
 }
 return {accuracy:correct/items.length,correct,total:items.length,unknown,tp,tn,fp,fn};
}
function random(seed){return ()=>{seed=(seed+0x6D2B79F5)|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};}
function synth(label,seed,duration=3,machine="fan"){
 const rng=random(seed),out=new Float32Array(SR*duration),base=({fan:105,pump:170,motor:120}[machine]||105)+(rng()-.5)*16,phase=rng()*2*PI,fault=label==="abnormal",vol=.12+rng()*.11;
 for(let i=0;i<out.length;i++){let t=i/SR,hum=Math.sin(2*PI*base*t+phase)+.36*Math.sin(2*PI*base*2*t)+.17*Math.sin(2*PI*base*3*t);
 let pulse=(Math.sin(2*PI*13*t)>0.91?1:0),rough=fault?(.45*Math.sin(2*PI*(base*7.3)*t)*(1+.6*Math.sin(2*PI*13*t))+.48*(rng()-.5)*pulse+.3*Math.sin(2*PI*390*t)):0;
 out[i]=vol*(hum+rough+(.065+(fault?.095:0))*(rng()-.5));}
 return out;
}
const api={SR,names,extract,fit,validate,synth};
if(typeof module!=="undefined")module.exports=api;else root.SoundML=api;
})(typeof globalThis!=="undefined"?globalThis:this);
