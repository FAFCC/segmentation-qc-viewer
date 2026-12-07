    const CONFIG_STORAGE_KEY='segqc_public_config_v1';
    function getConfig(){return JSON.parse(JSON.stringify(config));}
    function applyConfig(value,persist=true){
      const next=C.validate(value);
      if(state.importing||state.loadingSequence||Object.keys(state.imageTree).length||Object.keys(state.roiTree).length||state.xlsx)throw Error('请备份审核后重新打开网页，在加载数据前修改配置');
      if(persist)localStorage.setItem(CONFIG_STORAGE_KEY,JSON.stringify(next));
      config=next;document.title=config.title;$('projectBrand').textContent=config.title+' 3.0.0';renderClinicalReports();renderReviewForm();return true;
    }
    function loadProjectConfig(){try{const raw=localStorage.getItem(CONFIG_STORAGE_KEY);if(raw)applyConfig(JSON.parse(raw),false);}catch(e){toast('配置读取失败，已使用默认配置：'+e.message);}}
    async function importConfig(file){try{applyConfig(JSON.parse(await file.text()));showConfig();toast('项目配置已载入，请再导入数据');}catch(e){toast('配置导入失败：'+e.message);}}
    function showConfig(){$('configSummary').textContent=config.title+'：'+config.fields.length+' 个表格字段、'+config.reports.length+' 个报告分组、'+config.issues.length+' 个问题类型';$('configModal').classList.remove('hidden');}
    function bindConfigUI(){
      $('btnConfig').onclick=showConfig;$('btnCloseConfig').onclick=()=>$('configModal').classList.add('hidden');
      $('btnImportConfig').onclick=()=>$('fileConfig').click();$('fileConfig').onchange=e=>{if(e.target.files[0])importConfig(e.target.files[0]);e.target.value='';};
      $('btnExportConfig').onclick=()=>downloadText(JSON.stringify(config,null,2),'application/json','segqc-config.json');
      $('btnResetConfig').onclick=()=>{try{applyConfig(C.defaults());showConfig();toast('已恢复默认配置');}catch(e){toast(e.message);}};
    }
    function labelColor(m,v){return labelInfo(m,v).color||L.color(v);}

    function issueLabel(id,record){return record?.issueLabels?.[id]||config.issues.find(i=>i.id===id)?.label||id;}
    function effectiveLabelNames(){
      const out={};for(const file of new Set([...Object.keys(config.labels),...Object.keys(state.labelNames)])){
        out[file]={};for(const value of new Set([...Object.keys(config.labels[file]||{}),...Object.keys(state.labelNames[file]||{})]))out[file][value]={...config.labels[file]?.[value],...state.labelNames[file]?.[value]};
      }return L.names(out);
    }
    function archivePayload(){return {schemaVersion:4,datasetId:state.signature,datasetLabel:state.datasetLabel,exportedAt:new Date().toISOString(),annotations:state.annot,labelCatalog:state.labelCatalog,labelNames:effectiveLabelNames(),configSnapshot:getConfig(),issueDictionary:Object.fromEntries(config.issues.map(i=>[i.id,i.label]))};}
    function archiveConfigHint(snapshot){return snapshot&&JSON.stringify(snapshot)!==JSON.stringify(config)?'；原配置与当前不同，历史问题名称已保留，当前配置未改变':'';}
