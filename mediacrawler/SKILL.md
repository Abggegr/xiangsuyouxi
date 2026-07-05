---
name: "mediacrawler"
description: "多平台自媒体数据采集工具，支持小红书、抖音、快手、B站、微博、贴吧、知乎等平台的关键词搜索、帖子详情、评论、创作者主页数据爬取。Invoke when user asks to crawl/scrape social media data from Xiaohongshu, Douyin, Kuaishou, Bilibili, Weibo, Tieba, Zhihu."
---

# MediaCrawler - 自媒体平台爬虫技能

## 项目位置
工具代码位于：`tools/mediacrawler/`

## 支持平台
| 平台代码 | 平台名称 |
|---------|---------|
| xhs | 小红书 |
| dy | 抖音 |
| ks | 快手 |
| bili | B站 |
| wb | 微博 |
| tieba | 百度贴吧 |
| zhihu | 知乎 |

## 功能特性
- 关键词搜索帖子/视频
- 指定帖子ID爬取详情和评论
- 指定创作者主页数据采集
- 二级评论爬取
- 登录态缓存（Cookie/二维码登录）
- IP代理池支持
- 评论词云图生成
- 多种数据存储格式：CSV、JSON、JSONL、Excel、SQLite、MySQL、PostgreSQL、MongoDB
- WebUI 可视化操作界面

## 环境要求
- Python >= 3.10（推荐 3.11）
- Node.js >= 16.0.0
- Chrome 浏览器（推荐使用 CDP 模式）
- 推荐使用 uv 进行包管理

## 快速开始

### 1. 环境准备
首先检查并安装必要依赖：
```powershell
# 进入项目目录
cd tools\mediacrawler

# 使用 uv 安装依赖（推荐）
uv sync

# 或使用 pip 安装
pip install -r requirements.txt
```

### 2. Chrome CDP 模式配置（推荐）
项目默认使用 CDP 模式连接用户已有的 Chrome 浏览器，反检测效果最好：
1. 安装最新版 Chrome 浏览器（版本 >= 144）
2. 在 Chrome 地址栏输入 `chrome://inspect/#remote-debugging`
3. 勾选 "Allow remote debugging for this browser instance"
4. 显示 `Server running at: 127.0.0.1:9222` 表示就绪

### 3. 配置修改
编辑 `config/base_config.py` 配置主要参数：
- `PLATFORM`: 目标平台（xhs/dy/ks/bili/wb/tieba/zhihu）
- `KEYWORDS`: 搜索关键词，英文逗号分隔
- `LOGIN_TYPE`: 登录方式（qrcode/phone/cookie）
- `CRAWLER_TYPE`: 爬取类型（search/detail/creator）
- `CRAWLER_MAX_NOTES_COUNT`: 最大爬取数量
- `ENABLE_GET_COMMENTS`: 是否爬取评论
- `SAVE_DATA_OPTION`: 数据保存格式（csv/db/json/jsonl/sqlite/excel/postgres）

### 4. 运行爬虫
```powershell
# 关键词搜索爬取
uv run main.py --platform xhs --lt qrcode --type search

# 指定帖子详情爬取
uv run main.py --platform xhs --lt qrcode --type detail

# 创作者主页爬取
uv run main.py --platform xhs --lt qrcode --type creator

# 查看帮助
uv run main.py --help
```

### 5. WebUI 模式（可视化界面）
```powershell
# 终端1：启动后端 API 服务（端口 8080）
uv run uvicorn api.main:app --port 8080 --reload

# 终端2：启动前端开发服务器（端口 5173）
cd webui
npm install
npm run dev
```
访问 `http://localhost:5173/` 使用可视化界面。

## 命令行参数说明
| 参数 | 说明 | 可选值 |
|-----|-----|-------|
| `--platform` | 目标平台 | xhs, dy, ks, bili, wb, tieba, zhihu |
| `--lt` | 登录类型 | qrcode（二维码）, phone（手机号）, cookie |
| `--type` | 爬取类型 | search（搜索）, detail（详情）, creator（创作者） |
| `--help` | 查看帮助 | - |

## 数据存储
- 默认保存到 `data/` 目录
- 支持格式：csv, json, jsonl, excel, sqlite, mysql, postgres, mongodb
- 推荐使用 jsonl 或 db 格式，支持去重

## 注意事项
⚠️ **免责声明**：本工具仅供学习研究使用，禁止用于商业用途或非法行为。使用时请遵守：
1. 遵守目标平台的使用条款和 robots.txt 规则
2. 合理控制请求频率，避免对平台造成运营干扰
3. 不得进行大规模爬取
4. 不得侵犯他人合法权益
5. 使用者自行承担因使用本工具而引起的任何法律责任

## 常见问题
1. **登录失败**：关闭无头模式（HEADLESS = False），手动完成滑块验证
2. **抖音验证码**：扫码登录后如出现手机号验证，手动完成后重试
3. **CDP 连接失败**：确保 Chrome 已开启远程调试，端口 9222 未被占用
4. **依赖安装问题**：推荐使用 uv 替代 pip，速度更快且依赖解析更准确

## 相关文档
- 项目根目录 README.md：详细使用说明
- docs/ 目录：各类使用指南
- docs/data_storage_guide.md：数据存储详细配置
