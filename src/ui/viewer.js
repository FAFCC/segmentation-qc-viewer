    function ensureMinMax(vol) {
      if(vol._mm)return vol._mm;
      const slope=Number.isFinite(vol.sclSlope)&&vol.sclSlope!==0?vol.sclSlope:1;
      const inter=Number.isFinite(vol.sclSlope)&&vol.sclSlope!==0?vol.sclInter:0;
      if(!Number.isFinite(inter))throw Error('影像强度缩放无效');
      let mn=Infinity,mx=-Infinity;
      for(let i=0;i<vol.data.length;i++){const v=vol.data[i]*slope+inter;if(!Number.isFinite(v))continue;if(v<mn)mn=v;if(v>mx)mx=v;}
      if(!Number.isFinite(mn))throw Error('影像没有有限灰度值');
      vol._mm=[mn,mx];return vol._mm;
    }

    function syncWindowUI() {
      const vol=state.currentVol,enabled=!!vol;
      for(const id of ['windowWidth','windowWidthValue','windowLevel','windowLevelValue','btnResetWindow'])$(id).disabled=!enabled;
      if(!vol)return;
      const [mn,mx]=ensureMinMax(vol),span=Math.max(mx-mn,Math.abs(mx)*0.01,1e-6),width=state.windowWidth,level=state.windowLevel;
      $('windowWidth').min=Math.min(span/1000,width);$('windowWidth').max=Math.max(span*4,width*1.1);$('windowWidth').value=width;
      $('windowLevel').min=Math.min(mn-span,level-span/2);$('windowLevel').max=Math.max(mx+span,level+span/2);$('windowLevel').value=level;
      $('windowWidthValue').value=Number(width.toPrecision(10));$('windowLevelValue').value=Number(level.toPrecision(10));
    }
    function resetWindow(redraw=true) {
      if(!state.currentVol){syncWindowUI();return;}
      const initial=W.auto(ensureMinMax(state.currentVol));state.windowWidth=initial.width;state.windowLevel=initial.level;syncWindowUI();if(redraw)renderAll();
    }
    function setWindow(field,raw) {
      if(!state.currentVol)return;
      const value=String(raw).trim()===''?NaN:Number(raw),width=field==='width'?value:state.windowWidth,level=field==='level'?value:state.windowLevel;
      try{W.valid(width,level);}catch(e){toast(e.message);syncWindowUI();return;}
      state.windowWidth=width;state.windowLevel=level;syncWindowUI();renderAll();
    }

    // ---------------- 三平面渲染 ----------------
    function initViews() {
      const vol=state.currentVol;if(!vol)return;
      for(const plane of ['axial','coronal','sagittal']) {
        const g=R.makeDisplayGeometry(vol,plane,0);
        state.view[plane].slice=Math.floor(g.N/2);fitView(plane);
      }
    }
    function fitView(plane) {
      const vol=state.currentVol;if(!vol)return;
      const {W,H}=planeGeom(plane,vol),[px,py]=planeSpacing(plane);
      const cv=canvases[plane],v=state.view[plane];
      const scale=Math.min(cv.width/(W*px),cv.height/(H*py))*0.96;
      v.scale=scale;v.tx=(cv.width-W*px*scale)/2;v.ty=(cv.height-H*py*scale)/2;
    }

    // 平面几何：给定平面返回 { W, H, getIdx }（与 renderPlane 原逻辑一致，掩码层复用）
    function planeSpacing(plane) {
      if(!state.currentVol)return [1,1];
      return planeGeom(plane,state.currentVol).spacing;
    }
    function applyViewTransform(ctx,plane) {
      const v=state.view[plane],[px,py]=planeSpacing(plane);
      ctx.setTransform(v.scale*px,0,0,v.scale*py,v.tx,v.ty);
    }
    function planeGeom(plane,vol) {
      return R.makeDisplayGeometry(vol,plane,state.view[plane].slice);
    }

    // 每掩码一层 overlay：返回画好该掩码当前切片的 canvas（带缓存：同掩码同层直接复用）
    // 轮廓模式：只描 1px 边界（4 邻域），实心模式：整片填色（alpha 在合成时用 globalAlpha 控制）
    function buildMaskLayer(m, plane) {
      const vol = state.currentVol; if (!vol || !m.vol) return null;
      if (m.dimsOk === false) return null;
      const { W, H, getIdx } = planeGeom(plane, vol);
      const slice = state.view[plane].slice;
      const ck = plane + ':' + slice + ':' + state.contourMode + ':' + m.color.join(',') + ':' + m.labelFilter + ':'+(m.labelRevision||0);
      m._layerCache = m._layerCache || {};
      if (m._layerCache[plane] && m._layerCache[plane].ck === ck) return m._layerCache[plane].canvas;
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const c2 = cv.getContext('2d');
      const img = c2.createImageData(W, H); const data = img.data;
      const [r, g, b] = m.color;
      const roiData = m.vol.data;const labelColors=m.labels?.length>1?(m._labelColors||(m._labelColors=new Map(m.labels.map(v=>[v,labelColor(m,v)])))):null;
      const foreground=v=>R.isForeground(v) && !m.hiddenLabels?.has(v) && (m.labelFilter==null || v===m.labelFilter);
      const contour = state.contourMode;
      // 4 邻域边界判定需要跨行访问：预取行步长
      const nxx = vol.dims[0];
      for (let j = 0; j < H; j++) {
        for (let i = 0; i < W; i++) {
          const vi = getIdx(i, j);
          if (!foreground(roiData[vi])) continue;
          let draw = true;
          if (contour) {
            // 边界 = 前景且 4 邻域存在背景（出界视为背景）
            const w = i > 0 ? getIdx(i - 1, j) : -1;
            const e = i < W - 1 ? getIdx(i + 1, j) : -1;
            const n = j > 0 ? getIdx(i, j - 1) : -1;
            const s = j < H - 1 ? getIdx(i, j + 1) : -1;
            const isBg = (idx) => idx < 0 || !foreground(roiData[idx]) || roiData[idx]!==roiData[vi];
            draw = isBg(w) || isBg(e) || isBg(n) || isBg(s);
          }
          if (draw) {
            const p = (j * W + i) * 4;
            const rgb=labelColors?labelColors.get(roiData[vi]):[r,g,b];data[p] = rgb[0]; data[p + 1] = rgb[1]; data[p + 2] = rgb[2]; data[p + 3] = 255;
          }
        }
      }
      c2.putImageData(img, 0, 0);
      m._layerCache[plane] = { ck: ck, canvas: cv };
      return cv;
    }

    function renderPlane(plane) {
      const cv = canvases[plane]; const ctx = cv.getContext('2d');
      const vol = state.currentVol;
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cv.width, cv.height);
      if (!vol) { state.off[plane] = null; const frame=cv.parentElement;for(const edge of ['left','right','top','bottom']){const label=frame.querySelector('.edge-'+edge);if(label)label.textContent='';}const info=frame.parentElement.querySelector('.sliceinfo');if(info)info.textContent='';return; }
      const { W, H, getIdx } = planeGeom(plane, vol);
      const v = state.view[plane];

      const width=state.windowWidth,level=state.windowLevel;
      const slope = (vol.sclSlope && vol.sclSlope !== 0) ? vol.sclSlope : 1;
      const inter = (vol.sclSlope && vol.sclSlope !== 0) ? vol.sclInter : 0;


      // ① 影像层：纯灰度（ROI 不再混进像素循环）
      let off = state.off[plane];
      if (!off || off.width !== W || off.height !== H) { off = document.createElement('canvas'); off.width = W; off.height = H; state.off[plane] = off; }
      const octx = off.getContext('2d');
      const img = octx.createImageData(W, H);
      const data = img.data;
      for (let j = 0; j < H; j++) {
        for (let i = 0; i < W; i++) {
          const vi = getIdx(i, j);
          let val = vol.data[vi] * slope + inter;
          let d = Number.isFinite(val)?((val-level)/width+0.5)*255:0;
          if (d < 0) d = 0; if (d > 255) d = 255;
          const p = (j * W + i) * 4;
          data[p] = d; data[p + 1] = d; data[p + 2] = d; data[p + 3] = 255;
        }
      }
      octx.putImageData(img, 0, 0);

      // ② 合成：影像 + 每个可见掩码层（轮廓模式全不透明，实心模式用各自 alpha）
      applyViewTransform(ctx, plane);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(off, 0, 0);
      for (const m of state.masks) {
        if (!m.visible || !m.vol || m.dimsOk === false) continue;
        const layer = buildMaskLayer(m, plane);
        if (!layer) continue;
        ctx.globalAlpha = state.contourMode ? 1.0 : (m.alpha != null ? m.alpha : state.roiAlpha);
        ctx.drawImage(layer, 0, 0);
      }
      ctx.globalAlpha = 1;
      drawCrosshair(plane,ctx);
      updateSliceUI(plane);if(plane===state.activePlane&&$('labelFilterStatus').value==='current')renderLabelPanel();
    }
    function updateSliceUI(plane) {
      const vol=state.currentVol;if(!vol)return;
      const g=planeGeom(plane,vol),sl=sliceSliders[plane];
      sl.max=g.N-1;sl.value=state.view[plane].slice;
      const cv=canvases[plane],frame=cv.parentElement;
      const info=frame.parentElement.querySelector('.sliceinfo');
      if(info)info.textContent=' ['+(state.view[plane].slice+1)+'/'+g.N+'] 原始'+['i','j','k'][g.sliceAxis]+'层 ｜ ITK-SNAP方向'+(g.oblique?'（斜位原始层面）':'');
      for(const edge of ['left','right','top','bottom']){
        const label=frame.querySelector('.edge-'+edge);if(label)label.textContent=g.edgeLabels[edge];
      }
    }
    function renderAll() { for (const plane of ['axial', 'coronal', 'sagittal']) renderPlane(plane); }
    function clampSlice(plane,s) {
      if(!state.currentVol)return s;
      return Math.max(0,Math.min(planeGeom(plane,state.currentVol).N-1,s));
    }
    // 三个视图的原始轴层号组成共享定位点，不以同层号同步累加。
    function linkedVoxel() {
      if(!state.currentVol)return null;
      const voxel=[0,0,0];for(const p of ['axial','coronal','sagittal'])voxel[planeGeom(p,state.currentVol).sliceAxis]=state.view[p].slice;
      return voxel;
    }
    function setLinkMode(enabled) {
      state.linkViews=!!enabled;const button=$('btnLinkViews');button.textContent='三视图联动：'+(enabled?'开':'关');button.setAttribute?.('aria-pressed',String(!!enabled));
      button.style.background=enabled?'#1f6feb':'';renderAll();
      toast(enabled?'已开启：点击图像定位，拖动层条更新交叉线':'已关闭：独立翻层');
    }
    function setPlaneSlice(plane,value) {
      if(!state.currentVol || state.loadingSequence)return;
      state.activePlane=plane;$('issuePlane').value=plane;state.view[plane].slice=clampSlice(plane,Math.round(value));
      if(state.linkViews)renderAll();else renderPlane(plane);
    }
    function stepSlices(step,plane=state.activePlane||'axial') { setPlaneSlice(plane,state.view[plane].slice+step); }
    function locateVoxel(voxel) {
      if(!state.currentVol || state.loadingSequence || !Array.isArray(voxel) || voxel.length!==3 || !voxel.every(Number.isFinite))return;
      for(const p of ['axial','coronal','sagittal']){const g=planeGeom(p,state.currentVol);state.view[p].slice=clampSlice(p,Math.round(voxel[g.sliceAxis]));}renderAll();
    }
    function crosshairPixel(plane) {
      const voxel=linkedVoxel(),g=planeGeom(plane,state.currentVol),o=g.getVoxel(0,0),x=g.getVoxel(1,0),y=g.getVoxel(0,1);
      let px=0,py=0;for(let i=0;i<3;i++){px+=(voxel[i]-o[i])*(x[i]-o[i]);py+=(voxel[i]-o[i])*(y[i]-o[i]);}return [px+0.5,py+0.5];
    }
    function drawCrosshair(plane,ctx) {
      if(!state.linkViews || !state.currentVol)return;
      const g=planeGeom(plane,state.currentVol),[x,y]=crosshairPixel(plane),v=state.view[plane];
      // 绘制于屏幕坐标，线宽不随缩放或各向异性体素改变。
      const cx=v.tx+x*v.scale*g.spacing[0],cy=v.ty+y*v.scale*g.spacing[1],left=v.tx,top=v.ty,right=left+g.W*v.scale*g.spacing[0],bottom=top+g.H*v.scale*g.spacing[1];
      ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.strokeStyle='#55e5ee';ctx.lineWidth=1;ctx.setLineDash([5,4]);ctx.beginPath();ctx.moveTo(cx,top);ctx.lineTo(cx,bottom);ctx.moveTo(left,cy);ctx.lineTo(right,cy);ctx.stroke();ctx.restore();
    }
    function locateFromCanvas(plane,clientX,clientY) {
      if(!state.linkViews || !state.currentVol || state.loadingSequence)return;
      const cv=canvases[plane],rect=cv.getBoundingClientRect(),v=state.view[plane],g=planeGeom(plane,state.currentVol);
      const x=((clientX-rect.left)*cv.width/rect.width-v.tx)/(v.scale*g.spacing[0]);
      const y=((clientY-rect.top)*cv.height/rect.height-v.ty)/(v.scale*g.spacing[1]);
      if(x<0||x>=g.W||y<0||y>=g.H)return;
      state.activePlane=plane;$('issuePlane').value=plane;locateVoxel(g.getVoxel(Math.floor(x),Math.floor(y)));
    }
    // 以指定锚点缩放单个面（锚点为 null 时取该面中心）
    function zoomAround(plane, factor, anchorX, anchorY) {
      const v = state.view[plane];
      const cv = canvases[plane];
      const cx = anchorX != null ? anchorX : cv.width / 2;
      const cy = anchorY != null ? anchorY : cv.height / 2;
      const wx = (cx - v.tx) / v.scale, wy = (cy - v.ty) / v.scale;
      v.scale = Math.max(0.1, Math.min(20, v.scale * factor));
      v.tx = cx - wx * v.scale; v.ty = cy - wy * v.scale;
    }
    // 三平面同步缩放：光标所在面以光标为锚点，其余以各自中心为锚点，避免一次滚出过大幅度
    function zoomAll(factor, anchorX, anchorY, focusPlane) {
      for (const p of ['axial', 'coronal', 'sagittal']) {
        zoomAround(p, factor, p === focusPlane ? anchorX : null, p === focusPlane ? anchorY : null);
      }
      renderAll();
    }

    // ---------------- 信息面板 ----------------
