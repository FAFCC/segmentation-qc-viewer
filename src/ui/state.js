
    'use strict';
    const C=window.ROIQCConfig;
    let config=C.defaults();
    const R = window.ROIQC;
    const A = window.ROIQCReview;
    const F = window.ROIQCArchive;
    const W = window.ROIQCWindow;
    const T = window.ROIQCReports;
    const L = window.ROIQCLabels;
    const $ = (id) => document.getElementById(id);

    const state = {
      imageTree: {}, roiTree: {}, xlsx: null, colMap: null, matches: null,
      patients: [], current: null, currentKey: null,
      imgMap: null, roiMap: null, currentVol: null,
      masks: [],                 // 多掩码：[{ name, fileName, entry, vol, color, alpha, visible, dimsOk, seriesBound }]
      volCache: {}, annot: {}, verifiedReviews: {}, signature: null, draftStatus: 'todo', currentSequence: '', selectedMaskId:null,selectedLabel:null,labelCatalog:{},labelNames:{},labelPage:0, linkViews:false, activePlane:'axial', draft:null, verifiedMasks:{},
      // A+B：目录句柄（File System Access API，按需读取，按需读取，实际容量受当前病例与浏览器内存限制。
      imageHandle: null, roiHandle: null, rootHandle: null, xlsxHandle: null,
      handleMode: false,            // true = 用 showDirectoryPicker 句柄；false = 回退 webkitdirectory File 引用
      loadToken: 0, ready: false, draftDirty: false, importing: false, datasetLabel: '', lastSaved: null, storageFailed: false,
      cacheBudget: 512 * 1024 * 1024, lruOrder: [], lruMax: 3, // 缓存至多 3 个卷且总计不超过 512 MiB；当前显示卷另外持有
      windowWidth:1, windowLevel:0.5, roiAlpha: 0.45, contourMode: false,
      view: {
        axial: { slice: 0, scale: 1, tx: 0, ty: 0 },
        coronal: { slice: 0, scale: 1, tx: 0, ty: 0 },
        sagittal: { slice: 0, scale: 1, tx: 0, ty: 0 }
      },
      off: { axial: null, coronal: null, sagittal: null },
      maskOff: {}               // 每掩码 × 每平面的 overlay 缓存：{ maskName: { plane: canvas } }
    };

    const stripExt = (n) => n.replace(/\.nii\.gz$/i, '').replace(/\.nii$/i, '');
    const canvases = {};
    document.querySelectorAll('.plane canvas').forEach((cv) => { canvases[cv.dataset.plane] = cv; });
    const sliceSliders = {};
    document.querySelectorAll('.sliceSlider').forEach((sl) => { sliceSliders[sl.dataset.plane] = sl; });

    // ---------------- 提示 / 模态 ----------------
    let toastTimer = null;
    function toast(msg) {
      const t = $('toast'); t.textContent = msg; t.classList.add('show');
      clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
    }

    function setImportBusy(busy) {
      for(const id of ['btnLoadRoot','btnLoadImage','btnLoadRoi','btnLoadXlsx','btnColMap','btnImportCsv','btnRestore']) $(id).disabled=busy;
    }
    function setReviewReady(ready) {
      state.ready=ready;
      const m=selectedMask(),editable=!!m && !state.importing && !state.loadingSequence && !state.archiveCorrupt;
      const canPass=editable && !!state.currentVol && !state.currentVol.geometryError && m.dimsOk===true;
      document.querySelectorAll('#annotBox .annot-status button').forEach(b=>b.disabled=b.dataset.s==='ok'?!canPass:!editable);
      for(const id of ['noteInput','requestInput','btnSaveAnnot','btnSaveNext'])$(id).disabled=!editable;
      $('btnRecordLayer').disabled=!editable || !state.currentVol || !m.vol;
      $('btnNextCase').disabled=!state.currentKey || state.importing;
    }
    function clearVolume() {
      state.currentVol=null;syncWindowUI();renderClinicalReports();state.masks=[];state.off={axial:null,coronal:null,sagittal:null};
      setReviewReady(false);renderMaskPanel();renderAll();renderReviewForm();
    }
    function activateTrees(imageTree,roiTree,mode,label) {
      if(!Object.keys(imageTree).length && !Object.keys(roiTree).length) throw Error('没有发现 NIfTI 文件');
      commitDraft();
      if(state.storageFailed && Object.keys(state.annot).length) throw Error('浏览器保存失败，请先导出 JSON 备份并解决存储问题，再加载其它数据集');
      const oldImage=state.imageTree;
      resetTrees();
      state.imageTree=mode==='roi'?oldImage:imageTree;
      state.roiTree=roiTree;
      state.datasetLabel=mode==='root'?label:('手选配对目录');
      if(mode==='root' || mode==='image'){state.xlsx=null;state.colMap=null;}
      doMatch();
      $('loadState').textContent='已载入 '+Object.keys(state.imageTree).length+' 例影像 / '+Object.keys(state.roiTree).length+' 例掩码目录；仅扫描所选版本，点击病例浏览';
    }
