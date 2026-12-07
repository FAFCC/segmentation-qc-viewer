# 上传 GitHub

项目源码已上传至 https://github.com/FAFCC/segmentation-qc-viewer 。已按项目所有者指定采用 MIT License；作者 Liang Jincong，单位 Shenzhen University。上传时保留 LICENSE.md 及原有第三方声明。

1. 在 GitHub 创建自己的仓库，填写项目介绍；使用已整理的源码目录作为仓库内容。
2. 初次上传只包含 README、授权说明、package.json、.gitignore、src、scripts、tests、docs 和构建产物 dist。不要上传整个旧项目目录、个人工作目录、历史备份或 `.qa`。
3. 上传前查看待提交文件；影像、表格、审核备份和患者截图不能进入公开历史。测试目录的两个 XLSX 已确认为合成内容，可保留。
4. 执行 `npm test`、`npm run build`；需要时执行浏览器测试。
5. 初次提交、推送后创建版本发布，将单 HTML 与离线使用说明作为用户下载包；开发者通过仓库源码修改。

如果使用 Git，可以在整理后的独立源码目录初始化仓库；不要在包含患者资料的上级目录初始化。当前仓库为 FAFCC/segmentation-qc-viewer；本项目使用本地离线运行方式，未部署 GitHub Pages。

已有单 HTML 支持本地离线使用，不需要 Pages。若以后提供在线演示，应使用合成数据，重新检查网络请求和浏览器文件访问方式，不能直接放入患者数据。
