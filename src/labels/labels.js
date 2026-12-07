/* Label metadata only. No volume copies and no inferred anatomy. */
(function(global){'use strict';
function positive(v){return Number.isSafeInteger(v)&&v>0;}
function object(v){return v&&typeof v==='object'&&!Array.isArray(v);}
function safe(k){if(['__proto__','constructor','prototype'].includes(k))throw Error('无效标签元信息键');}
function color(value){
 const h=((value*137.50776405)%360)/60,c=0.72,x=c*(1-Math.abs(h%2-1)),m=0.17;
 const rgb=h<1?[c,x,0]:h<2?[x,c,0]:h<3?[0,c,x]:h<4?[0,x,c]:h<5?[x,0,c]:[c,0,x];
 return rgb.map(v=>Math.round((v+m)*255));
}
function catalog(input={}){if(!object(input))throw Error('无效标签目录');const out={};for(const [key,values]of Object.entries(input)){safe(key);if(!Array.isArray(values)||values.some(v=>!positive(v))||new Set(values).size!==values.length)throw Error('标签目录必须为不重复的正整数');out[key]=values.slice().sort((a,b)=>a-b);}return out;}
function parseNames(input){let data=typeof input==='string'?JSON.parse(input):input;if(object(data?.labels)){data=Object.fromEntries(Object.entries(data.labels).filter(([,v])=>v!==0).map(([name,v])=>[v,name]));}if(!object(data))throw Error('标签名称须为JSON对象');const out={};for(const [key,entry]of Object.entries(data)){const v=Number(key);if(v===0)continue;if(!positive(v)||String(v)!==key)throw Error('标签名称键必须为正整数');const name=typeof entry==='string'?entry:entry?.name,group=typeof entry==='string'?'':entry?.group||'';if(typeof name!=='string'||!name.trim()||typeof group!=='string')throw Error('标签名称或分组无效');const color=typeof entry==='object'?entry.color:null;if(color!=null&&(!Array.isArray(color)||color.length!==3||color.some(x=>!Number.isInteger(x)||x<0||x>255)))throw Error('无效标签颜色');out[key]={name:name.trim(),group:group.trim(),...(color?{color:color.slice()}:{})};}return out;}
function names(input={}){if(!object(input))throw Error('标签名称目录无效');const out={};for(const [key,value]of Object.entries(input)){safe(key);out[key]=parseNames(value);}return out;}
const api={color,catalog,parseNames,names,positive};if(typeof module!=='undefined'&&module.exports)module.exports=api;else global.ROIQCLabels=api;
})(typeof window!=='undefined'?window:globalThis);
