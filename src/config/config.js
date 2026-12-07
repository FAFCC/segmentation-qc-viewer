/* Configuration is data only. No scripts, templates or geometry overrides. */
(function(global){'use strict';
const builtin=typeof module!=='undefined'&&module.exports?require('./default.json'):global.ROIQCDefaults;
const clone=x=>JSON.parse(JSON.stringify(x));
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
const safe=id=>typeof id==='string'&&id.trim()===id&&id.length>0&&id.length<=100&&!['__proto__','prototype','constructor'].includes(id);
function keys(x,allowed){if(!object(x)||Object.keys(x).some(k=>!allowed.includes(k)))throw Error('配置包含未知字段或危险键');}
function text(x){if(typeof x!=='string'||!x.trim()||x.length>500)throw Error('配置文字不能为空且不能过长');}
function list(x){if(!Array.isArray(x)||x.length>500)throw Error('配置列表无效');}
function unique(items){if(new Set(items).size!==items.length)throw Error('配置标识重复');}
function validate(input){
 keys(input,['configVersion','title','fields','reports','summary','issues','directories','labels']);
 if(input.configVersion!==1)throw Error('不支持的配置版本');text(input.title);
 list(input.fields);const ids=[];
 for(const f of input.fields){keys(f,['id','label','aliases','type']);if(!safe(f.id)||!['text','date'].includes(f.type))throw Error('字段标识或类型无效');text(f.label);list(f.aliases);f.aliases.forEach(text);unique(f.aliases);ids.push(f.id);}unique(ids);
 for(const id of ['name','id','checkno'])if(!ids.includes(id))throw Error('必须保留身份字段 '+id);
 const ref=id=>{if(!ids.includes(id))throw Error('引用了未定义字段 '+id);};
 list(input.reports);if(!input.reports.length)throw Error('至少保留一个报告分组');
 const groups=[];for(const r of input.reports){keys(r,['id','label','dateField','fields']);if(!safe(r.id))throw Error('报告分组标识无效');text(r.label);list(r.fields);r.fields.forEach(ref);unique(r.fields);if(r.dateField!=null)ref(r.dateField);groups.push(r.id);}unique(groups);
 keys(input.summary,['inlineField','belowFields']);if(input.summary.inlineField!=null)ref(input.summary.inlineField);list(input.summary.belowFields);input.summary.belowFields.forEach(ref);unique(input.summary.belowFields);
 list(input.issues);const issueIds=[];for(const i of input.issues){keys(i,['id','label']);if(!safe(i.id))throw Error('问题类型标识无效');text(i.label);issueIds.push(i.id);}unique(issueIds);
 keys(input.directories,['image','roi']);const all=[];for(const role of ['image','roi']){list(input.directories[role]);if(!input.directories[role].length)throw Error('目录角色不能为空');for(const name of input.directories[role]){text(name);if(/[\\/]/.test(name)||name!==name.trim())throw Error('目录名称无效');all.push(name.toLowerCase());}}unique(all);
 if(!object(input.labels))throw Error('标签配置无效');for(const [file,entries]of Object.entries(input.labels)){if(!safe(file)||!object(entries))throw Error('标签文件标识无效');for(const [v,entry]of Object.entries(entries)){if(!Number.isSafeInteger(Number(v))||Number(v)<=0||String(Number(v))!==v)throw Error('标签值无效');keys(entry,['name','group','color']);text(entry.name);if(entry.group!=null&&typeof entry.group!=='string')throw Error('标签分组无效');if(entry.color!=null&&(!Array.isArray(entry.color)||entry.color.length!==3||entry.color.some(x=>!Number.isInteger(x)||x<0||x>255)))throw Error('颜色须为三个 0–255 整数');}}
 return clone(input);
}
const api={defaults:()=>clone(builtin),validate,safe};if(typeof module!=='undefined'&&module.exports)module.exports=api;else global.ROIQCConfig=api;
})(typeof window!=='undefined'?window:globalThis);
