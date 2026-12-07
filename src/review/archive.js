/* Decode archives without applying their project configuration to the current viewer. */
(function(global){'use strict';
const node=typeof module!=='undefined'&&module.exports;
const A=node?require('./annotation.js'):global.ROIQCReview,C=node?require('../config/config.js'):global.ROIQCConfig;
function decode(payload){
 if(!payload||typeof payload!=='object')throw Error('无效备份');
 const configSnapshot=payload.configSnapshot==null?null:C.validate(payload.configSnapshot);
 const dictionary=payload.issueDictionary==null?{}:A.validateIssueLabels(payload.issueDictionary);
 const defaults=Object.fromEntries((configSnapshot||C.defaults()).issues.map(i=>[i.id,i.label]));
 const annotations=A.normalizeAnnotations(payload.annotations,payload.schemaVersion);
 for(const c of Object.values(annotations))for(const r of Object.values(c.masks)){
  r.issueLabels=Object.fromEntries(r.issues.map(id=>[id,r.issueLabels?.[id]||dictionary[id]||defaults[id]||id]));
 }
 return {annotations,configSnapshot};
}
const api={decode};if(node)module.exports=api;else global.ROIQCArchive=api;
})(typeof window!=='undefined'?window:globalThis);
