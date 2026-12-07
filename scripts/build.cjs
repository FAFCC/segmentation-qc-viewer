const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),manifest=require('./manifest.json');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
function appSource(){return '(function(){\n'+manifest.app.map(read).join('\n')+"\nif(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();\n})();";}
function assemble(){const scripts=['window.ROIQCDefaults='+read('src/config/default.json')+';'].concat(manifest.modules.map(read),appSource());for(const src of scripts)new Function(src);const safe=s=>s.replace(/<\/script/gi,'<\\/script');return '<!--\n'+read('LICENSE.md')+'\nAuthor: Liang Jincong\nAffiliation: Shenzhen University\n-->\n'+read('src/ui/shell.html').replace('<!-- STYLES -->',()=>'<style>'+read('src/ui/styles.css')+'</style>').replace('<!-- SCRIPTS -->',()=>scripts.map(s=>'<script>'+safe(s)+'</script>').join('\n'));}
function build(){const out=assemble();fs.mkdirSync(path.join(root,'dist'),{recursive:true});fs.writeFileSync(path.join(root,'dist/roi_qc_tool.html'),out);console.log('Built dist/roi_qc_tool.html ('+Buffer.byteLength(out)+' bytes)');}
module.exports={assemble,appSource};if(require.main===module)build();
