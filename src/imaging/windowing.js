/* Linear window display for scaled NIfTI intensity. No image mutation. */
(function(global){'use strict';
function valid(width,level){if(!Number.isFinite(width)||width<=0||!Number.isFinite(level))throw Error('窗宽必须大于0，窗位必须为有限数值');}
function auto(mm){const [min,max]=mm;if(!Number.isFinite(min)||!Number.isFinite(max)||max<min||!Number.isFinite(max-min))throw Error('灰度范围无效');const width=max>min?max-min:Math.max(1,Math.abs(min)*0.01);return {width,level:min+(max-min)/2};}
function gray(value,width,level){valid(width,level);if(!Number.isFinite(value))return 0;return Math.max(0,Math.min(255,((value-level)/width+0.5)*255));}
const api={auto,gray,valid};if(typeof module!=='undefined'&&module.exports)module.exports=api;else global.ROIQCWindow=api;
})(typeof window!=='undefined'?window:globalThis);
