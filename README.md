# 美式英语

[打开学习首页](https://daniel-open.github.io/english/)

- [KK 音标](https://daniel-open.github.io/english/kk/)  ·  48 个音标，403 个例词，138 段整句示范，144 组发音对比。可以录下自己的发音，和原声交替听。
- [美式英语 3000 词](https://daniel-open.github.io/english/words/)  ·  300 组常用词，7679 个例句。单词和例句可分别调速，支持动词变形、分项遮挡、语境提示和连读标记。辨析栏跟随当前词义切换，区分近义表达和易混词。点喇叭听已有录音，不影响学习进度。

## 登录与同步

在原来学习的浏览器里点右上角的 GitHub 图标。首次登录后，核对账号和本机的学习数量，确认是自己的记录再点「合并到当前账号」。也可以选「暂不合并」，之后从账号菜单点「合并本机进度」。合并前会在本机备份，原有浏览器记录会保留。合并完成后，退出会进入新的本机学习空间。

手机和电脑用同一个 GitHub 账号登录即可接着学。KK 音标同步已掌握、收藏、错题、学习位置和语速。3000 词同步评分、复习日期、收藏、学习位置、每日目标、语速和遮挡设置。音频按需加载，跟读录音只在当前窗口临时回听。

- 账号旁的绿点表示已同步。离线时修改会先保存在本机，联网后自动重试。换设备前也可以点「立即同步」。
- 未登录的记录属于当前浏览器。多人共用设备时请使用不同浏览器配置文件并在学完后退出。退出时会保留本机备份和按账号分开的缓存。
- 独立 HTML 文件的存储与网站分开。要迁移词汇记录，请在原词汇页点「学习设置 → 导出进度」，再到[网页版学习设置](https://daniel-open.github.io/english/words/#progress)导入 JSON 文件。已学词和收藏会合并，同一个词采用较新的学习日期，学习位置和设置取自备份。

## 维护

GitHub Pages 从 `main` 分支的 `docs/` 目录发布。音频文件名取自内容摘要，重复录音共用同一个文件。更新练习时，可在仓库根目录用 Python 3 运行以下命令，输入文件放在仓库外。

```sh
python3 tools/prepare.py --kk /path/to/kk.html --words /path/to/words.html
python3 -m http.server 8000 --bind 127.0.0.1 --directory docs
```

可单独指定 `--kk` 或 `--words`。脚本适用于这两个练习页当前的数据格式。KK 发音选段出自《新版赖世雄美语音标》，各页保留了原有的来源说明。

### 词语辨析

在 `docs/words/contrasts.js` 中按单词和页面显示的「词性 释义」维护。每个对比词的 `usage` 解释用法差异，`related: true` 表示易混词，`phrase` 用于展示搭配。运行 `node tests/comparison-browser.cjs` 检查词库覆盖、遮挡、发音和响应式布局。命令后可加独立 HTML 文件路径验证离线版。

### 同步服务

前端使用 Supabase Auth 的 GitHub 登录，采用 PKCE。数据库初始化脚本见 [supabase/progress.sql](supabase/progress.sql)，按登录用户 ID 和课程区分记录。数据库的行级安全策略限制读写权限。前端只使用公开的 publishable key。GitHub OAuth 密钥仅在 Supabase 后台配置。

每个词、音标、收藏项和设置分别记录修改时间。不同设备操作不同条目时合并，修改同一条目时采用时间较晚的修改。写入时会校验版本，遇到冲突先重新读取再合并。网页只在登录后同步进度。

修改同步逻辑后，使用 Node.js 22 运行以下命令，连同生成的 `docs/study.js` 一起提交。浏览器测试使用模拟账号和独立浏览器环境，不连接线上数据库。

```sh
npm ci
npm run build
npm test
npx playwright install chromium
npm run test:browser
```
