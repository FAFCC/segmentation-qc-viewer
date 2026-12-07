const fs = require('fs');
const vm = require('vm');
const path = require('path');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const R = require('../src/imaging/core.js');
function app() {
  const html = require('../scripts/build.cjs').assemble();
  let src = require('../scripts/build.cjs').appSource();
  src = src.replace(/if\(document.readyState[\s\S]*?else init\(\);/, `
    globalThis.app = {state, ensureMaskVol, resolveVol, lruTouch, commitDraft, exportCSV,
      selectPatient, loadSequence, findPatientKey, addToTree, ingest, ingestHandle,
      computeSignature, loadPersistedAnnot, persistAnnot, filteredPatients,
      cycleMaskColor, setAllMasks, buildMaskLayer, planeGeom, planeSpacing, exportBackup, restoreBackup, applyChecklistRows, doMatch, activateTrees, setDraftStatus, ensureMinMax, currentAssetStamp, verifyCurrentReview, reviewState, confirmMaskUnits, init};
    for(const n of ["showReport","applyConfig","getConfig","importConfig","selectedMask","selectMask","caseSummary","updateInfoPanel","toggleIssue","recordLocation","jumpLocation","parseCsv","refreshReviewReadiness","goNextMask","removeLocation","expectedReviews","setLinkMode","setPlaneSlice","locateVoxel","linkedVoxel","stepSlices","crosshairPixel","locateFromCanvas","setWindow","resetWindow","renderClinicalReports","selectClinicalTab","inferColMap","loadXlsx","saveColMap","selectLabel","selectedLabelValue","renderLabelPanel","toggleLabel","showOnlySelectedLabel","knownReview","filteredLabels"]) globalThis.app[n]=eval("typeof "+n+"==='function' ? "+n+" : undefined");`);
  const nodes = {};
  function el() {
    return { value: '', textContent: '', get innerHTML(){return this._html||'';},set innerHTML(v){this._html=v;this.children=[];}, disabled: false, dataset: {}, style: {}, children: [],
      classList: {add(){}, remove(){}, toggle(){}},
      querySelector(){return el();}, querySelectorAll(){return [];},
      appendChild(x){this.children.push(x);}, addEventListener(){}, click(){},
      getContext(){return {save(){},restore(){},setLineDash(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},setTransform(){},fillRect(){},drawImage(){},createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};},putImageData(){}};}
    };
  }
  for (const [, id] of html.matchAll(/id="([^"]+)"/g)) nodes[id] = el();
  const cvs = ['axial','coronal','sagittal'].map(plane=>Object.assign(el(), {dataset:{plane},width:400,height:400,parentElement:Object.assign(el(),{parentElement:el()})}));
  const sliders = cvs.map(c=>Object.assign(el(),{dataset:c.dataset}));
  const store = new Map(), downloads = [], listeners = {};
  const ctx = {console, Uint8Array, Float32Array, ArrayBuffer, DataView, Blob, Response, DecompressionStream, crypto:require('crypto').webcrypto,
    URL:{createObjectURL(b){downloads.push(b);return 'blob:test';},revokeObjectURL(){}},
    setTimeout(){return 1;},clearTimeout(){},
    localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},
    document:{getElementById:id=>{if (!nodes[id]) throw Error('Unknown id '+id);return nodes[id];},
      querySelectorAll:q=>q==='.plane canvas'?cvs:q==='.sliceSlider'?sliders:[],createElement:()=>el()},
    window:{ROIQCArchive:require('../src/review/archive.js'),ROIQCConfig:require('../src/config/config.js'),ROIQC:R,ROIQCReview:require('../src/review/annotation.js'),ROIQCWindow:require('../src/imaging/windowing.js'),ROIQCReports:require('../src/reports/reports.js'),ROIQCLabels:require('../src/labels/labels.js'),addEventListener:(n,f)=>listeners[n]=f}};
  vm.createContext(ctx);vm.runInContext(src,ctx);
  function reportField(key){const html=nodes.configuredReports.innerHTML;const match=html.match(new RegExp('data-report-field="'+key+'">([\\s\\S]*?)</div>'));return match?match[1].replace(/&quot;/g,'"').replace(/&gt;/g,'>').replace(/&lt;/g,'<').replace(/&amp;/g,'&'):undefined;}
  return {...ctx.app, reportField, ctx, nodes, store, downloads, listeners,canvases:cvs};
}
function nii({dims=[2,2,2],spacing=[1,1,1],offset=[0,0,0],form=2,units=2,values,slope=1,inter=0}={}) {
  const b=new ArrayBuffer(352+dims.reduce((a,b)=>a*b,1)*4),d=new DataView(b);
  d.setInt32(0,348,true);d.setInt16(40,3,true);dims.forEach((x,i)=>d.setInt16(42+2*i,x,true));
  d.setInt16(70,16,true);d.setInt16(72,32,true);d.setFloat32(108,352,true);
  d.setFloat32(112,slope,true);d.setFloat32(116,inter,true);
  spacing.forEach((x,i)=>d.setFloat32(80+4*i,x,true));d.setUint8(123,units);
  d.setInt16(254,form,true);[280,296,312].forEach((o,i)=>{d.setFloat32(o+i*4,spacing[i],true);d.setFloat32(o+12,offset[i],true);});
  new Uint8Array(b).set([110,43,49,0],344);
  new Float32Array(b,352).set(values||new Array(dims.reduce((a,b)=>a*b,1)).fill(1));return b;
}
function entry(name,buffer=nii()) {return {name,path:'P/'+name,size:buffer.byteLength,file:{arrayBuffer:async()=>buffer}};}

module.exports={app,nii,entry};



