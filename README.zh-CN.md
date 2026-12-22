[English](README.md)

# 手边（At Hand）

完全在浏览器中运行的文本对比工具。粘贴两份文本，合在一起通读或并排查看，逐处选 A 或 B，再复制合并后的文本。

正式网址：[diff.hoshinoshion.com](https://diff.hoshinoshion.com)

## 功能

- 两种视图：合成一篇通读，或左右并排
- 每处差异选文本 A 或文本 B，也可以一次选完其余各处，再复制合并文本
- 列出所有差异，可用键盘跳转（`J`/`K`）和选择（`1`/`2`）
- 可靠对齐不同的行和仅一侧有的行
- 行内差异高亮：英文等以空格分词的语言按单词比较，中文和日文按字符比较
- 支持长文档、重复行、空白行、末尾换行和 Unicode 文本
- 大文本在 Web Worker 中计算差异，输入时不会卡顿
- 折叠相同的行，只保留每处差异前后的几行（结果较长时自动开启，也可手动切换）
- 两种空白选项：忽略空白数量变化（相当于 `git diff -b`）或忽略所有空白（相当于 `git diff -w`）
- 可忽略大小写
- 可打开或拖入文本文件（支持 UTF-8、UTF-16，中文界面下还支持 GBK/GB18030）；同时拖入两个文件会分别填入两侧
- 可复制或下载 unified patch
- 清空文本或打开文件后可以撤销
- 可选择在浏览器本地保留文本，刷新后仍在（默认关闭）
- 可开启或关闭自动换行
- 窄屏上并排视图自动变为单栏
- 浅色和深色主题，默认跟随系统，也可手动切换
- 两侧编辑框同步滚动，并排视图同步水平滚动
- 支持英语和简体中文
- 根据浏览器语言自动选择界面语言，也可手动切换并记住选择
- 文本完全在浏览器本地处理，粘贴的内容不会上传；内容安全策略（CSP）也会阻止页面连接除 Cloudflare Web Analytics 以外的任何其他域名

## 环境要求

- Node.js 22.13 或更高版本
- npm

## 本地运行

```bash
npm ci
npm run dev
```

## 检查和测试

```bash
npm run lint
npm run typecheck
npm test
```

测试包含确定性随机模糊测试，覆盖随机插入、删除、替换、重复内容、Unicode 文本及长字符串。随机种子固定，因此失败可以稳定复现。

## 部署到 Cloudflare Workers

项目基于 [vinext](https://github.com/cloudflare/vinext)，可以直接部署到 Cloudflare Workers。

```bash
npx wrangler login
npm run deploy -- --name text-diff-tool
```

自动化部署也可以通过 `CLOUDFLARE_API_TOKEN` 和 `CLOUDFLARE_ACCOUNT_ID` 提供 Cloudflare 身份与账户信息。

应用不需要数据库、服务端密钥或应用环境变量。如果 Worker 已通过 Workers Builds 连接到本仓库，每次推送到 `main` 都会自动部署。

Worker 部署完成后，在设置中把 `diff.hoshinoshion.com` 添加为自定义域名。如果该域名由同一 Cloudflare 账户管理，Cloudflare 会自动创建所需的 DNS 记录并签发 TLS 证书。

## 开源协议

[MIT](LICENSE)。标题字体是思源宋体（Noto Serif SC）的子集，采用 [SIL Open Font License](app/fonts/OFL.txt)。
