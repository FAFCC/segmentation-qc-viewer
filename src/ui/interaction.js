    function bindCanvas(plane) {
      const cv = canvases[plane];
      cv.addEventListener('mouseenter',()=>{state.activePlane=plane;$('issuePlane').value=plane;if($('labelFilterStatus').value==='current')renderLabelPanel();});
      cv.addEventListener('wheel', (e) => {
        state.activePlane=plane;$('issuePlane').value=plane;
        e.preventDefault();
        if (e.ctrlKey || e.metaKey) {
          const rect = cv.getBoundingClientRect();
          const mx = (e.clientX - rect.left) * (cv.width / rect.width);
          const my = (e.clientY - rect.top) * (cv.height / rect.height);
          const factor = Math.exp(-e.deltaY * 0.0015); // 缩放比例随滚动量，跨鼠标/触控板一致
          zoomAll(factor, mx, my, plane); // 三平面同步缩放
        } else {
          // 按滚动距离累积（跨鼠标/触控板一致），只改变鼠标所在视图
          state._wheelAcc = (state._wheelAcc || 0) + e.deltaY;
          const STEP_PX = 100; // 约滚动 100 单位 = 1 层，避免一次滚出十几层
          const step = Math.trunc(state._wheelAcc / STEP_PX);
          if (step !== 0) {
            state._wheelAcc -= step * STEP_PX;
            stepSlices(step,plane); // 仅改变当前视图的切片轴，联动时刷新其他视图的定位线
          }
        }
      }, { passive: false });
      let dragging = false, sx = 0, sy = 0, stx = 0, sty = 0;
      cv.addEventListener('mousedown', (e) => { if(e.button!==0)return; dragging = true; sx = e.clientX; sy = e.clientY; stx = state.view[plane].tx; sty = state.view[plane].ty; });
      window.addEventListener('mousemove', (e) => { if (!dragging) return; const rect=cv.getBoundingClientRect(); state.view[plane].tx = stx + (e.clientX - sx)*cv.width/rect.width; state.view[plane].ty = sty + (e.clientY - sy)*cv.height/rect.height; drawOnly(plane); });
      window.addEventListener('mouseup', (e) => { const click=dragging&&Math.hypot(e.clientX-sx,e.clientY-sy)<3;dragging=false;if(click)locateFromCanvas(plane,e.clientX,e.clientY); });
      cv.addEventListener('dblclick', () => { fitView(plane); drawOnly(plane); });
    }
    function drawOnly(plane) {
      const cv = canvases[plane]; const ctx = cv.getContext('2d');
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cv.width, cv.height);
      const off = state.off[plane]; if (!off) return;
      const v = state.view[plane];
      applyViewTransform(ctx, plane);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(off, 0, 0);
      // 平移/缩放时掩码层一并重合成（无需重算像素，只 drawImage）
      for (const m of state.masks) {
        if (!m.visible || !m.vol || m.dimsOk === false) continue;
        const layer = buildMaskLayer(m, plane);
        if (!layer) continue;
        ctx.globalAlpha = state.contourMode ? 1.0 : (m.alpha != null ? m.alpha : state.roiAlpha);
        ctx.drawImage(layer, 0, 0);
      }
      ctx.globalAlpha = 1;
      drawCrosshair(plane,ctx);
    }

