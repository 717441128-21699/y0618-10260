# 在线代码评测平台

一个功能完整的在线代码评测（Online Judge）平台，支持多语言代码提交、实时评测进度、排行榜等功能。

## 功能特性

- **题目管理**: 支持配置多组测试用例（输入/期望输出），每道题可设置时间和内存使用限制
- **多语言支持**: JavaScript (Node.js)、Python、C++、Java
- **消息队列**: 评测任务通过 Bull (Redis) 队列异步处理
- **隔离沙箱**: 独立 Worker 进程在隔离环境中编译和执行代码
- **实时进度**: 前端通过 WebSocket 实时接收评测进度
- **评测状态**: 每个测试用例显示（通过/超时/内存超限/运行错误/答案错误/编译错误）
- **提交历史**: 记录每次提交的代码、结果和执行耗时
- **排行榜**: 同一题目多次提交仅记录最优结果用于排行

## 系统架构

```
┌─────────────┐     HTTP/WS     ┌──────────────────┐
│   Frontend  │◄───────────────►│  Backend Server  │
│  (React)    │                 │  (Express + WS)  │
└─────────────┘                  └────────┬─────────┘
                                           │
                                           ▼
                                  ┌────────────────┐
                                  │   Redis Queue  │
                                  │    (Bull)      │
                                  └────────┬───────┘
                                           │
                                           ▼
                                  ┌────────────────┐
                                  │  Judge Worker  │
                                  │  (Sandbox)     │
                                  └────────┬───────┘
                                           │
                                           ▼
                                  ┌────────────────┐
                                  │   SQLite DB    │
                                  └────────────────┘
```

## 环境要求

- Node.js >= 16
- Redis (用于消息队列)
- Python 3 (如需评测 Python 代码)
- g++ (如需评测 C++ 代码)
- JDK (如需评测 Java 代码)

## 快速开始

### 1. 安装 Redis

**Windows**:
- 下载 Redis for Windows: https://github.com/microsoftarchive/redis/releases
- 或使用 Chocolatey: `choco install redis-64`
- 或使用 WSL2

**启动 Redis**:
```bash
# 默认端口 6379
redis-server
```

### 2. 安装依赖

```bash
# 安装后端依赖
cd backend
npm install

# 安装前端依赖
cd ../frontend
npm install
```

或在项目根目录：
```bash
npm run install:all
```

### 3. 初始化数据库和示例数据

```bash
cd backend
npm run seed
```

这将创建示例用户 (Alice, Bob, Charlie) 和 5 道示例题目。

### 4. 启动服务

需要启动三个终端/进程：

**终端 1 - 启动后端 API 服务**:
```bash
cd backend
npm run dev
# 服务运行在 http://localhost:3001
```

**终端 2 - 启动评测 Worker**:
```bash
cd backend
npm run worker
```

**终端 3 - 启动前端开发服务器**:
```bash
cd frontend
npm run dev
# 访问 http://localhost:5173
```

## 项目结构

```
.
├── backend/                    # 后端服务
│   ├── src/
│   │   ├── database/          # 数据库层 (SQLite)
│   │   ├── queue/             # 消息队列 (Bull/Redis)
│   │   ├── routes/            # API 路由
│   │   ├── sandbox/           # 代码执行沙箱
│   │   ├── websocket/         # WebSocket 服务
│   │   ├── worker/            # 评测 Worker 进程
│   │   ├── server.ts          # 后端服务入口
│   │   └── types.ts           # 类型定义
│   └── data/                  # SQLite 数据库文件
├── frontend/                   # 前端应用
│   └── src/
│       ├── components/        # 公共组件
│       ├── context/           # React Context
│       ├── pages/             # 页面组件
│       ├── services/          # API 和 WebSocket 服务
│       ├── App.tsx
│       └── main.tsx
└── package.json                # 根目录配置
```

## API 接口

### 用户
- `POST /api/users/login` - 登录/注册
- `GET /api/users/:id` - 获取用户信息

### 题目
- `GET /api/problems` - 获取题目列表
- `GET /api/problems/:id` - 获取题目详情（不含答案）
- `GET /api/problems/:id/detail` - 获取完整题目（含测试用例）

### 提交
- `POST /api/submissions` - 创建代码提交
- `GET /api/submissions/:id` - 获取提交详情
- `GET /api/submissions/user/:userId` - 获取用户提交列表

### 排行榜
- `GET /api/leaderboard` - 获取排行榜

## WebSocket 事件

### 客户端发送
- `subscribe: submissionId` - 订阅提交的评测进度
- `unsubscribe: submissionId` - 取消订阅

### 服务端推送
- `judge_progress` - 评测进度消息
  - `type: 'started'` - 评测开始
  - `type: 'test_case'` - 单个测试用例完成
  - `type: 'completed'` - 全部评测完成

## 支持的编程语言

| 语言 | 运行环境 | 文件 |
|------|---------|------|
| JavaScript | Node.js | solution.js |
| Python | Python 3 | solution.py |
| C++ | g++ | solution.cpp |
| Java | JDK | Main.java |

### 输入输出规范

所有语言均使用标准输入 (stdin) 和标准输出 (stdout)。

**JavaScript 特殊说明**:
- `readline()` - 读取一行输入
- `print(...)` - 输出并换行

## 配置

### 环境变量

- `PORT` - 后端服务端口 (默认: 3001)
- `REDIS_URL` - Redis 连接地址 (默认: redis://127.0.0.1:6379)

## 注意事项

1. **沙箱隔离**: 当前实现在 Windows 环境下使用子进程隔离，生产环境建议使用 Docker 容器或更完善的沙箱方案
2. **Redis 依赖**: 必须启动 Redis 才能正常工作，否则消息队列无法运行
3. **编译器**: C++ 和 Java 需要系统安装对应编译器
4. **安全**: 代码执行存在风险，生产环境务必加强隔离措施
