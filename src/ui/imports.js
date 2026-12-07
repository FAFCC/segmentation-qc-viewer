    // ---------------- 文件载入 ----------------
    // A+B 核心：数据源统一为“目录句柄 / File 引用”，患者列表只存轻量元数据（不读字节），
    // 点开某患者时才按需读取单个文件字节。按需读取，实际容量受当前病例与浏览器内存限制。
    const isVolumeFile = (name) => /\.nii(\.gz)?$/i.test(name);
    // 判断浏览器是否支持 File System Access API（Chrome/Edge）
    const hasFsAccess = () => (typeof window.showDirectoryPicker === 'function');

    // 给 File System Access 句柄做一个极简 polyfill（对 File 引用自动包装为“文件句柄”接口），
    // 这样下游 getEntryBytes() 只认统一接口 {name, getBytes()}，webkitdirectory 回退也能走同一条路。
    function toHandle(file) {
      return { name: file.name, file, size: file.size, modified: file.lastModified || 0 };
    }

    function addToTree(tree, patient, entry) {
      if (!patient || !isVolumeFile(entry.name)) return;
      tree[patient] = tree[patient] || {};
      if (tree[patient][entry.name]) throw new Error('重复文件冲突：'+patient+'/'+entry.name+'，请只选择一个数据版本');
      tree[patient][entry.name] = entry;
    }
    // 目录标记名（大小写不敏感）：image 侧与 roi 侧各自的可接受名单
    const IMAGE_MARKER_RE={test:name=>config.directories.image.some(x=>x.toLowerCase()===name.toLowerCase())};
    const ROI_MARKER_RE={test:name=>config.directories.roi.some(x=>x.toLowerCase()===name.toLowerCase())};

    // 给定路径分段与模式，找出患者 key。兼容三种数据布局：
    //  ① 经典：Image/<患者>/<文件>.nii.gz        （marker 下一级是患者文件夹）
    //  ② 扁平：image/<患者>.nii.gz               （marker 下一级直接是文件 → 文件名去扩展名即患者 key）
    //  ③ 手选：选中患者文件夹本身 / 选中扁平文件目录（无 marker 时按层级推断）
    function findPatientKey(parts, mode) {
      const low = parts.map((p) => p.toLowerCase());
      const markerRe = mode === 'image' ? IMAGE_MARKER_RE : ROI_MARKER_RE;
      const mi = low.findIndex((p) => markerRe.test(p));
      if (mi >= 0 && parts.length > mi + 1) {
        const next = parts[mi + 1];
        if (isVolumeFile(next)) return stripExt(next);   // marker 下直接是文件（扁平布局②）
        return next;                                       // marker 下是患者文件夹（经典布局①）
      }
      if (parts.length >= 2) {
        if (isVolumeFile(parts[1])) return parts[0];      // 直接选了患者文件夹
        return parts[1];
      }
      if (parts.length === 1 && isVolumeFile(parts[0])) return stripExt(parts[0]);  // 手选扁平文件目录
      return null;
    }

    // 统一按需读取：优先句柄 getFile()（File System Access，句柄长期有效），否则用 File.arrayBuffer()
    async function getEntryBytes(entry) {
      if (entry.ab) return entry.ab;
      if (entry.fileHandle) return (await entry.fileHandle.getFile()).arrayBuffer();
      return entry.file.arrayBuffer();
    }

    // 递归遍历目录句柄，把符合过滤的文件登记进 tree（只存句柄，不读字节）
    async function walkDir(dirHandle, tree, mode, relParts) {
      for await (const entry of dirHandle.values()) {
        const parts = relParts.concat(entry.name);
        if (entry.kind === 'directory') await walkDir(entry, tree, mode, parts);
        else if (isVolumeFile(entry.name)) {
          const meta = await entry.getFile();
          const key = findPatientKey(parts, mode);
          addToTree(tree, key, {name:entry.name, fileHandle:entry, size:meta.size, modified:meta.lastModified || 0, path:parts.join('/')});
        }
      }
    }

    // 载入一个目录句柄（Image / ROI / 根目录）
    async function ingestHandle(dirHandle, mode) {
      if (state.importing) return;
      state.importing=true; setImportBusy(true);
      try {
        const imageTree={}, roiTree={};
        if (mode==='root') {
          const dirs=[];
          for await(const e of dirHandle.values()) if(e.kind==='directory') dirs.push(e);
          const imgs=dirs.filter(e=>IMAGE_MARKER_RE.test(e.name.toLowerCase()));
          const rois=dirs.filter(e=>ROI_MARKER_RE.test(e.name.toLowerCase()));
          if(imgs.length!==1 || rois.length>1) throw Error('请选择直接包含一个 image/images 和至多一个 masks/ROI 的数据集目录；不要选择多个版本的上级目录');
          await walkDir(imgs[0],imageTree,'image',[imgs[0].name]);
          if(rois.length) await walkDir(rois[0],roiTree,'roi',[rois[0].name]);
        } else await walkDir(dirHandle,mode==='image'?imageTree:roiTree,mode,[]);
        activateTrees(imageTree,roiTree,mode,dirHandle.name);
        state.handleMode=true;
      } catch(e) { toast('导入失败：'+e.message); $('loadState').textContent='导入失败：'+e.message; }
      finally {state.importing=false;setImportBusy(false);}
    }

    // webkitdirectory 回退（Firefox/Safari 或用户强制）：导入时把字节读进内存，规避 File 引用失效
    async function cacheAllFileBytes() {
      // Keep File references only. Each volume is read on demand; never preload the whole dataset.
    }
    async function ingest(files, mode) {
      if(state.importing) return;
      state.importing=true;setImportBusy(true);
      try {
        const imageTree={},roiTree={};
        const list=Array.from(files || []), roots=new Set();
        for(const f of list) {
          const rel=f.webkitRelativePath || f.name;
          const parts=rel.split('/');
          if(f.webkitRelativePath) {roots.add(parts.shift());}
          if(!isVolumeFile(f.name)) continue;
          let tag=mode;
          if(mode==='root') {
            // Only direct image/masks children belong to this dataset. Ignore nested versions.
            tag=IMAGE_MARKER_RE.test((parts[0]||'').toLowerCase())?'image':ROI_MARKER_RE.test((parts[0]||'').toLowerCase())?'roi':null;
            if(!tag) continue;
          }
          const key=findPatientKey(parts,tag);
          addToTree(tag==='image'?imageTree:roiTree,key,{...toHandle(f),path:parts.join('/')});
        }
        if(mode==='root') {
          const imgDirs=new Set(list.map(f=>(f.webkitRelativePath||'').split('/')[1]).filter(x=>x&&IMAGE_MARKER_RE.test(x.toLowerCase())));
          const roiDirs=new Set(list.map(f=>(f.webkitRelativePath||'').split('/')[1]).filter(x=>x&&ROI_MARKER_RE.test(x.toLowerCase())));
          if(imgDirs.size!==1 || roiDirs.size>1) throw Error('请选择直接包含单个 image/images 与 masks/ROI 的数据集；不能合并多个版本');
        }
        if(roots.size>1) throw Error('一次只能加载一个目录');
        activateTrees(imageTree,roiTree,mode,[...roots][0]||'files');
        state.handleMode=false;
      }catch(e){toast('导入失败：'+e.message);$('loadState').textContent='导入失败：'+e.message;}
      finally{state.importing=false;setImportBusy(false);}
    }

    function allowClinicalSourceChange() {
      if(!commitDraft() || (state.storageFailed&&Object.keys(state.annot).length)){toast('当前审核尚未安全保存，请先导出JSON备份；原报告表格保持不变');return false;}return true;
    }
    async function loadXlsx(file) {
      try {
        const ab = await file.arrayBuffer();
        const parsed=await R.parseXlsx(ab);
        if(!allowClinicalSourceChange())return;
        state.xlsx=parsed;state.colMap=inferColMap(parsed.headers);
        toast('已载入 xlsx：' + state.xlsx.dataRows.length + ' 行');
        autoMatchIfReady();
      } catch (e) { toast('xlsx 解析失败：' + e.message); console.error(e); }
    }
    // 从目录句柄读 xlsx（根目录模式下递归扫到 .xlsx）
    async function loadXlsxHandle(fileHandle) {
      try {
        const f = await fileHandle.getFile();
        const ab = await f.arrayBuffer();
        const parsed=await R.parseXlsx(ab);
        if(!allowClinicalSourceChange())return;
        state.xlsx=parsed;state.colMap=inferColMap(parsed.headers);
        toast('已载入 xlsx：' + state.xlsx.dataRows.length + ' 行');
      } catch (e) { toast('xlsx 解析失败：' + e.message); console.error(e); }
    }

