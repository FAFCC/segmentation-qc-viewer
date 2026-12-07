    function updateInfoPanel(p) {
      renderClinicalReports();
      const clinical=T.extract(state.xlsx,p.clinicalColumns||state.colMap,p.clinicalSource===state.xlsx&&Number.isInteger(p.row?.rowIndex)?p.row.rowIndex:null,config.fields);
      const label=id=>config.fields.find(f=>f.id===id)?.label||id,phase=clinical[config.summary.inlineField]||'';
      $('patientMeta').innerHTML='<div class="k">检查号</div><div class="exam-number">'+escapeHtml(p.check||p.folder||'未提供')+(phase?'<span class="ct-stage" title="'+escapeHtml(label(config.summary.inlineField))+'">'+escapeHtml(phase)+'</span>':'')+'</div>'+config.summary.belowFields.map(id=>clinical[id]?'<div class="histology-summary"><span class="k">'+escapeHtml(label(id))+'：</span>'+escapeHtml(clinical[id])+'</div>':'').join('')+
        (p.name?'<div class="row"><span class="k">姓名：</span>'+escapeHtml(p.name)+'</div>':'')+
        (p.id?'<div class="row"><span class="k">病人ID：</span>'+escapeHtml(p.id)+'</div>':'')+
        '<div class="row"><span class="k">掩码版本：</span>'+escapeHtml(state.datasetLabel||'当前所选目录')+'</div>';
    }
    let clinicalTab='imaging';
    function renderClinicalReports() {
      const p=state.current,available=!!(state.xlsx&&p?.clinicalSource===state.xlsx&&p?.row&&Number.isInteger(p.row.rowIndex)),r=T.extract(state.xlsx,p?.clinicalColumns||state.colMap,available?p.row.rowIndex:null,config.fields);
      $('reportIdentity').textContent=p?'检查号 '+(p.check||p.folder):'未选择检查号';
      $('clinicalHint').textContent=!p?'请选择病例':!state.xlsx?'请加载患者信息.xlsx':!available?'本检查号未匹配表格行，请核对检查号和列映射':'';
      if(!config.reports.some(g=>g.id===clinicalTab))clinicalTab=config.reports[0].id;
      const tabs=$('configuredReportTabs');tabs.innerHTML='';
      for(const group of config.reports){const b=document.createElement('button');b.textContent=group.label;b.classList.toggle('active',group.id===clinicalTab);b.onclick=()=>selectClinicalTab(group.id);tabs.appendChild(b);}
      const group=config.reports.find(g=>g.id===clinicalTab),field=id=>config.fields.find(f=>f.id===id);
      $('configuredReports').innerHTML=group.fields.map(id=>'<section><h4>'+escapeHtml(field(id).label)+'</h4><div class="clinical-text" data-report-field="'+escapeHtml(id)+'">'+escapeHtml(r[id]||'未提供')+'</div></section>').join('');
      $('reportDate').textContent=group.dateField?field(group.dateField).label+'：'+(r[group.dateField]||'未提供'):'';
      $('clinicalBody').scrollTop=0;
    }
    function selectClinicalTab(name) { if(!config.reports.some(g=>g.id===name))return;clinicalTab=name;renderClinicalReports(); }

