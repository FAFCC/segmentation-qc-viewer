    function showReport() {
      if (!state.matches) { toast('请先加载并完成匹配'); return; }
      const m = state.matches;
      let html = '<p>配对成功：<b>' + m.matched.length + '</b> 例 ｜ xlsx 患者行：' + m.totalRows + '</p>';
      html += '<p>使用列映射：' + escapeHtml(JSON.stringify(colNameMap())) + '</p>';
      if (m.unmatchedImage.length) {
        html += '<h4>未匹配 Image 文件夹（' + m.unmatchedImage.length + '）</h4><table><tr><th>文件夹名</th></tr>' + m.unmatchedImage.map((u) => '<tr><td>' + escapeHtml(u.folder) + '</td></tr>').join('') + '</table>';
      }
      if (m.unmatchedRoi.length) {
        html += '<h4>未匹配 ROI 文件夹（' + m.unmatchedRoi.length + '）</h4><table><tr><th>文件夹名</th></tr>' + m.unmatchedRoi.map((u) => '<tr><td>' + escapeHtml(u.folder) + '</td></tr>').join('') + '</table>';
      }
      if (m.conflicts.length) {
        html += '<h4>匹配冲突（需人工核对，' + m.conflicts.length + '）</h4><table><tr><th>文件夹</th><th>类型</th><th>候选数量</th></tr>' + m.conflicts.map((c) => '<tr><td>' + escapeHtml(c.folder) + '</td><td>' + c.type + '</td><td>' + (c.candidates ? c.candidates.length : 0) + '</td></tr>').join('') + '</table>';
      }
      if (!m.unmatchedImage.length && !m.unmatchedRoi.length && !m.conflicts.length) html += '<p style="color:#1a7f37">所有文件夹均已成功匹配 ✓</p>';
      $('reportContent').innerHTML = html;
      $('reportModal').classList.remove('hidden');
    }

    // ---------------- 列映射模态 ----------------
    function showColMap() {
      if (!state.xlsx) { toast('请先加载 xlsx'); return; }
      const grid = $('colMapGrid'); grid.innerHTML = '';
      const fields = config.fields.map(f=>[f.id,f.label]);
      for (const [key, label] of fields) {
        const lab = document.createElement('label'); lab.textContent = label;
        const sel = document.createElement('select'); sel.dataset.key = key;
        const optNone = document.createElement('option'); optNone.value = '-1'; optNone.textContent = '（未设置）'; sel.appendChild(optNone);
        state.xlsx.headers.forEach((h, i) => { const o = document.createElement('option'); o.value = i; o.textContent = h; if (state.colMap && state.colMap[key] === i) o.selected = true; sel.appendChild(o); });
        grid.appendChild(lab); grid.appendChild(sel);
      }
      $('colMapModal').classList.remove('hidden');
    }
    function saveColMap() {
      if(!allowClinicalSourceChange())return;
      const grid = $('colMapGrid');
      const cm = {};
      grid.querySelectorAll('select').forEach((sel) => { cm[sel.dataset.key] = parseInt(sel.value, 10); });
      state.colMap = cm;
      $('colMapModal').classList.add('hidden');
      if (state.matches) doMatch(); else autoMatchIfReady();
      toast('列映射已保存');
    }

    // ---------------- 交互绑定 ----------------
    function fillSelect(sel, names) { sel.innerHTML = ''; for (const n of names) { const o = document.createElement('option'); o.value = n; o.textContent = n; sel.appendChild(o); } }

