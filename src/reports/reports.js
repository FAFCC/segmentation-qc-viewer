/* Read-only clinical report mapping; no inference and no edits to source table. */
(function(global){'use strict';
const fields=[
 ['ctStage','CT阶段',['CT阶段']],
 ['report','影像表现',['影像学表现','影像表现','影像所见','报告描述','报告','Report','影像描述','描述','所见']],
 ['diag','影像诊断',['影像学诊断','影像诊断','诊断意见','诊断','Diagnosis','印象','结论','诊断结论']],
 ['imagingDate','影像检查日期',['检查时间','影像检查日期','检查日期','影像日期']],
 ['pathologyDate','病理日期',['病理登记时间','病理日期','病理报告日期']],
 ['pathology','病理报告',['病理报告','病理诊断','病理结果']],
 ['histology','组织学类型',['组织学类型']],
 ['pathologyGross','病理大体描述',['病理大体描述']],
 ['pathologyConclusion','病理诊断结论',['病理诊断结论']],
 ['surgeryDate','手术日期',['手术日期']],
 ['surgery','手术报告',['手术报告','手术记录','手术记录全文']],
 ['specimen','取材部位',['取材部位','标本部位']],
 ['procedure','术式',['术式','手术名称']]
];
function defs(custom){return custom?custom.map(f=>[f.id,f.label,f.aliases,f.type]):fields;}
function infer(headers,custom){const out={};for(const [key,,aliases]of defs(custom)){out[key]=-1;for(const name of aliases){const index=headers.findIndex(x=>String(x??'').trim()===name);if(index>=0){out[key]=index;break;}}}return out;}
function date(value){if(value==null||value==='')return '';if(typeof value==='string'&&/^\d+(\.\d+)?$/.test(value.trim()))value=Number(value);if(typeof value==='number'&&Number.isFinite(value)&&value>=1&&value<2958466){const n=Math.floor(value);if(n===60)return '1900-02-29';const stamp=new Date(Date.UTC(1899,11,31)+(n-(n>60?1:0))*86400000+Math.round((value-n)*86400)*1000).toISOString();return value===n?stamp.slice(0,10):stamp.slice(0,19).replace('T',' ');}return String(value);}
function extract(xlsx,map,rowIndex,custom){const row=Number.isInteger(rowIndex)&&rowIndex>=0?xlsx?.dataRows?.[rowIndex]:null;const out={};for(const [key,,,type]of defs(custom)){const index=map?.[key],value=row&&Number.isInteger(index)&&index>=0?row[index]:null;out[key]=(type==='date'||!custom&&key.endsWith('Date'))?date(value):value==null?'':String(value);}if(!Object.hasOwn(out,'imaging'))out.imaging=out.report||'';return out;}
const api={fields,infer,extract,date};if(typeof module!=='undefined'&&module.exports)module.exports=api;else global.ROIQCReports=api;
})(typeof window!=='undefined'?window:globalThis);
