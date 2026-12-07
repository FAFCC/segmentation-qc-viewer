# Segmentation QC Viewer

一个在本机浏览器中运行的医学影像分割审核工具。支持三视图浏览、多个掩码文件、单文件多标签、逐标签审核和报告对照。

An offline, single-file medical segmentation review viewer. No server, account, or runtime installation is required. The current interface and documentation are in Chinese.

## 直接使用

1. 下载发布包中的 `roi_qc_tool.html`，用桌面版 Edge 或 Chrome 打开。
2. 使用默认配置，或在加载数据前通过“项目配置”导入自己的配置 JSON。
3. 加载 Image、ROI 目录；需要对照报告时，再加载患者信息 XLSX。
4. 选择病例、掩码和标签，记录审核意见；结束时点击“备份 JSON”下载完整审核备份。

程序不需要联网，不修改影像、掩码或原表格。浏览器内自动保存不等于长期文件备份。请先使用合成数据核对显示方向与自己的数据组织。

## 功能

- NIfTI-1 单文件 `.nii` / `.nii.gz`，单个三维体积。
- 横断、冠状、矢状视图；方向标记、独立翻层和可切换交叉定位。
- 窗宽窗位、平移、缩放、透明度与轮廓显示。
- 多文件与多标签叠加，标签搜索、分组、筛选及每页 50 项。
- 每个审核对象独立记录判断、问题类型、文字和问题层。
- XLSX 检查号匹配、可配置报告分组、右侧摘要。
- 可读 CSV、完整 JSON 备份与历史记录导入，文件指纹核验。
- 无运行时第三方依赖、无遥测、无外部字体或 CDN。

不提供掩码绘制/修改、DICOM/RTSTRUCT/DICOM-SEG、4D、多用户协同或斜位重采样。空间网格不一致时不会自动配准。

## 开发者

使用 Node.js 24 或更高版本。核心构建与单元测试不需要安装 npm 依赖：

```sh
npm test
npm run build
```

结果为 `dist/roi_qc_tool.html`。不要直接修改生成文件，修改 `src` 后重新构建。

| 位置 | 内容 |
| --- | --- |
| `src/imaging` | NIfTI、几何及窗宽窗位 |
| `src/io` | 压缩读取、病例匹配 |
| `src/review` | 审核模型、存档迁移 |
| `src/reports` | XLSX、报告字段读取 |
| `src/labels` | 标签及掩码文件元信息 |
| `src/config` | 默认配置及校验 |
| `src/ui` | 界面、样式及交互 |
| `scripts` | 单文件构建及合成数据生成 |
| `tests` | 回归测试与可选浏览器验收 |

详细说明：[使用指南](docs/USER_GUIDE.md)、[配置指南](docs/CONFIGURATION.md)、[开发指南](docs/DEVELOPMENT.md)、[数据格式](docs/DATA_FORMAT.md)、[贡献指南](CONTRIBUTING.md)。

## 作者与许可证

作者：**Liang Jincong**  
单位：**Shenzhen University**

本项目采用 [MIT License](LICENSE.md)。单位为作者所属单位说明，许可证中的版权署名为 Liang Jincong。来源与第三方说明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

项目仓库：https://github.com/FAFCC/segmentation-qc-viewer

[下载离线使用包](https://github.com/FAFCC/segmentation-qc-viewer/releases/latest)。
