/* Pure module; explicit Node dependencies, shared browser API. */
(function(global){'use strict';
const node=typeof module!=='undefined'&&module.exports;
  function readGeometry(dv, le, pixdim) {
    const qformCode = dv.getInt16(252, le), sformCode = dv.getInt16(254, le);
    const units = dv.getUint8(123) & 7;
    const unitScale = {1:1000, 2:1, 3:0.001}[units];
    let affine = null, source = '', geometryError = '';
    if (sformCode > 0) {
      affine = [280,296,312].map((o) => [0,4,8,12].map((i) => dv.getFloat32(o+i, le)));
      source = 'sform';
    } else if (qformCode > 0) {
      let b = dv.getFloat32(256,le), c = dv.getFloat32(260,le), d = dv.getFloat32(264,le);
      const norm = b*b+c*c+d*d;
      let a;
      if (norm > 1-1e-7) { const scale = Math.sqrt(norm); b/=scale;c/=scale;d/=scale;a=0; }
      else a = Math.sqrt(1-norm);
      const rotation = [[a*a+b*b-c*c-d*d,2*(b*c-a*d),2*(b*d+a*c)],
        [2*(b*c+a*d),a*a+c*c-b*b-d*d,2*(c*d-a*b)],
        [2*(b*d-a*c),2*(c*d+a*b),a*a+d*d-c*c-b*b]];
      const scale = [Math.abs(pixdim[1]),Math.abs(pixdim[2]),Math.abs(pixdim[3])*(pixdim[0]<0?-1:1)];
      affine = rotation.map((row,i)=>row.map((v,j)=>v*scale[j]).concat(dv.getFloat32(268+4*i,le)));
      source = 'qform';
    }
    const rawAffine=affine?affine.map(row=>row.slice()):null;
    if (!affine) geometryError = '缺少有效 qform/sform，空间方向未知';
    else if (!unitScale) geometryError = '空间单位未知，无法验证 mm 几何';
    if (affine && unitScale) affine = affine.map(row=>row.map(v=>v*unitScale));
    const spacing = affine ? [0,1,2].map(j=>Math.hypot(...affine.map(row=>row[j]))) : pixdim.slice(1,4).map(v=>Math.abs(v));
    if (affine) {
      const [r,s,t]=affine;
      const det=r[0]*(s[1]*t[2]-s[2]*t[1])-r[1]*(s[0]*t[2]-s[2]*t[0])+r[2]*(s[0]*t[1]-s[1]*t[0]);
      if (!affine.flat().every(Number.isFinite) || !spacing.every(v=>v>0) || !Number.isFinite(det) || Math.abs(det)<1e-12) geometryError='无效或退化的空间变换';
      // A rectangular canvas cannot represent a sheared sampling grid correctly.
      for(let i=0;i<3;i++) for(let j=i+1;j<3;j++) {
        const dot=affine.reduce((sum,row)=>sum+row[i]*row[j],0)/(spacing[i]*spacing[j]);
        if (Math.abs(dot)>1e-4) geometryError='空间变换含剪切，本工具不支持直接显示';
      }
    }
    return {affine, rawAffine, spacing, qformCode, sformCode, geometrySource:source, geometryError, units, unitScale};
  }
  function compareGeometry(image, mask, toleranceMm = 0.01, allowMissingMaskUnits = false) {
    if (image.dims.join() !== mask.dims.join()) return {ok:false, reason:'维度不符：掩码 '+mask.dims.join('×')+' ≠ 影像 '+image.dims.join('×')};
    const missingUnits=mask.units===0 && mask.geometryError==='空间单位未知，无法验证 mm 几何' && !!image.unitScale;
    if (image.geometryError || (mask.geometryError && !missingUnits) || !image.affine || !mask.affine) return {ok:false,reason:'空间几何无法确认：'+(image.geometryError || mask.geometryError || '无 affine')};
    const maskAffine=missingUnits?mask.rawAffine.map(row=>row.map(v=>v*image.unitScale)):mask.affine;
    const imageCode=image.geometrySource==='sform'?image.sformCode:image.qformCode;
    const maskCode=mask.geometrySource==='sform'?mask.sformCode:mask.qformCode;
    const codeWarning=imageCode!==maskCode
      ? '空间参考代码不同（影像'+image.geometrySource+'='+imageCode+'，掩码'+mask.geometrySource+'='+maskCode+'）；'+(missingUnits?'数值网格一致，仍需确认单位':'实际几何一致，已允许叠加')
      : '';
    // Form codes describe reference-space semantics. Validate the actual physical mapping before
    // treating a code difference as a warning. Unit basis probes also cover singleton dimensions.
    for(let axis=0;axis<3;axis++) {
      const delta=image.affine.map((row,i)=>row[axis]-maskAffine[i][axis]);
      if(Math.hypot(...delta)>toleranceMm)return {ok:false,reason:'空间几何不一致（方向/间距）'};
    }
    for(const x of [0,image.dims[0]-1]) for(const y of [0,image.dims[1]-1]) for(const z of [0,image.dims[2]-1]) {
      const v=[x,y,z,1];
      const delta=image.affine.map((row,i)=>row.reduce((s,a,j)=>s+(a-maskAffine[i][j])*v[j],0));
      if(Math.hypot(...delta)>toleranceMm) return {ok:false,reason:'空间几何不一致（原点/方向/间距，容差 '+toleranceMm+' mm）'};
    }
    if(missingUnits && !allowMissingMaskUnits)return {ok:false,requiresUnitConfirmation:true,reason:'掩码未声明单位；数值网格与影像一致，需确认沿用影像单位',warning:codeWarning};
    return {ok:true,reason:'',inheritedUnits:missingUnits,warning:codeWarning};
  }

  // Display-only voxel permutation/flips. NIfTI affine is RAS; Canvas rows increase downwards.
  // Matches the user's ITK-SNAP preferences: right shown left, anterior shown left.
  // ITK-SNAP uses the closest anatomical voxel axes for its native slice views:
  // https://github.com/pyushkevich/itksnap/blob/master/Logic/Common/ImageCoordinateGeometry.cxx
  function makeDisplayGeometry(vol, plane, slice) {
    if(!vol.affine || vol.affine.length!==3 || !vol.affine.flat().every(Number.isFinite))throw Error('缺少有效空间方向，不能显示为解剖视图');
    const worldToSource=[],sourceSign=[],spacing=[];
    let oblique=false;
    for(let src=0;src<3;src++) {
      const vector=vol.affine.map(row=>row[src]),length=Math.hypot(...vector);
      const max=Math.max(...vector.map(Math.abs));
      // Tie breaking visits the diagonal first, matching the reference viewer.
      let world=-1;
      for(let off=0;off<3;off++){const k=(src+off)%3;if(Math.abs(vector[k])===max){world=k;break;}}
      if(!(length>0) || worldToSource[world]!=null)throw Error('空间方向轴不明确，不能可靠显示解剖视图');
      worldToSource[world]=src;sourceSign[world]=Math.sign(vector[world]);spacing[src]=length;
      if(max/length<1-1e-6)oblique=true;
    }
    const def={axial:{horizontal:0,vertical:1,normal:2,left:'R',right:'L',top:'A',bottom:'P'},
      coronal:{horizontal:0,vertical:2,normal:1,left:'R',right:'L',top:'S',bottom:'I'},
      sagittal:{horizontal:1,vertical:2,normal:0,left:'A',right:'P',top:'S',bottom:'I'}}[plane];
    if(!def)throw Error('未知视图');
    const h=worldToSource[def.horizontal],v=worldToSource[def.vertical],n=worldToSource[def.normal];
    const W=vol.dims[h],H=vol.dims[v],N=vol.dims[n];
    const hStep=-sourceSign[def.horizontal],vStep=-sourceSign[def.vertical];
    const hStart=hStep>0?0:W-1,vStart=vStep>0?0:H-1;
    const fixed=Math.max(0,Math.min(N-1,Math.trunc(slice)||0));
    const stride=[1,vol.dims[0],vol.dims[0]*vol.dims[1]];
    const base=hStart*stride[h]+vStart*stride[v]+fixed*stride[n];
    const dx=hStep*stride[h],dy=vStep*stride[v];
    return {W,H,N,sliceAxis:n,spacing:[spacing[h],spacing[v]],oblique,
      edgeLabels:{left:def.left,right:def.right,top:def.top,bottom:def.bottom},
      getIdx:(x,y)=>base+x*dx+y*dy,
      getVoxel:(x,y)=>{const ijk=[0,0,0];ijk[h]=hStart+x*hStep;ijk[v]=vStart+y*vStep;ijk[n]=fixed;return ijk;}};
  }


const api={readGeometry,compareGeometry,makeDisplayGeometry};if(node)module.exports=api;else global.ROIQC=Object.assign(global.ROIQC||{},api);
})(typeof window!=='undefined'?window:globalThis);
