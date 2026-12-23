# 美式英语

[打开学习首页](https://daniel-open.github.io/english/)

- [KK 音标](https://daniel-open.github.io/english/kk/)  ·  48 个音标，403 个例词，138 段整句示范，144 组发音对比。可以录下自己的发音，和原声交替听。
- [美式英语 3000 词](https://daniel-open.github.io/english/words/)  ·  300 组常用词，7679 个例句。单词和例句可分别调速，支持动词变形、分项遮挡、语境提示和连读标记。

音频在播放时加载。学习记录保存在当前浏览器里。要从原来的词汇页迁移进度，请先在原页面点「学习设置 → 导出进度」，再打开[网页版学习设置](https://daniel-open.github.io/english/words/#progress)，点「导入进度」并选择 JSON 备份。导入会替换网页版已有的词汇进度。

## 维护

GitHub Pages 从 `main` 分支的 `docs/` 目录发布。音频文件名取自内容摘要，重复录音共用同一个文件。更新练习时，可在仓库根目录用 Python 3 运行以下命令，输入文件放在仓库外。

```sh
python3 tools/prepare.py --kk /path/to/kk.html --words /path/to/words.html
python3 -m http.server 8000 --bind 127.0.0.1 --directory docs
```

可单独指定 `--kk` 或 `--words`。脚本适用于这两个练习页当前的数据格式。KK 发音选段出自《新版赖世雄美语音标》，各页保留了原有的来源说明。
