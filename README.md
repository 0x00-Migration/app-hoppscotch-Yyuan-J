# Hoppscotch for Dopame OS

中文 | [English](README.en.md)

> 状态：迁移完成，待主办方验收。2026-12-09，代码提交 be7f820：用 acdev 1.2.3-ces.7 打包通过（`acdev check`、`acdev build`），15 个端到端测试在真实运行时里连续跑两遍，两遍都是 15 个通过、0 个失败（见「端到端测试」）。

把 [Hoppscotch](https://github.com/hoppscotch/hoppscotch)（开源的 Postman）做成 Dopame 应用：发 HTTP 和 GraphQL 请求，存进集合，用环境变量，建团队工作区，起 Mock 服务器，看历史。登录、数据库和后端都在应用自己里面，数据存在这台电脑上，不用联网，不用装 PostgreSQL、Docker 或别的服务。

## 原项目

| 项 | 内容 |
|---|---|
| 项目 | Hoppscotch（API 客户端），自托管版 `hoppscotch-selfhost-web` + 后端 `hoppscotch-backend` |
| 版本 | 标签 `2026.11.1`，提交 [`f690151`](https://github.com/hoppscotch/hoppscotch/commit/f690151) |
| 子模块 | `upstream/` 指向上面这个提交，没有改动；改动都在 `patches/` 里（0001 到 0007） |
| 许可证 | MIT（见 `LICENSE`，署名 Hoppscotch） |

## 怎么装、怎么用

```sh
git clone --recursive https://github.com/0x00-Migration/app-hoppscotch-Yyuan-J.git
cd app-hoppscotch-Yyuan-J
acdev build          # 打出 .acde/，不用联网
acdev install        # 装进 Dopame OS
```

打开应用，点右上角「登录」→「在这台电脑上登录」，就进入了。第一次启动后端要初始化数据库并重启一次，页面会等它准备好再显示，大约几秒。页面、后端和数据库迁移都已经构建好放在 `web/`、`backend/`、`migrations/` 里，所以 `acdev build` 不需要 Node.js 和 pnpm。

主要的用法：

- 左边「集合」里新建集合、保存请求；中间写地址点「发送」；右边看响应。
- 左上角工作区菜单可以建团队，团队有自己的集合和环境。
- 右下角「工具箱 Toolbox」里有四个本应用新加的功能（见下面「新功能」）。
- 对 Dopame 里的总管（系统 agent）说话也行，它能调用 14 个 action（见「总管能调用」）。

## 五个核心功能和验证步骤

1. **本机登录，所有窗口共用这个登录**
   - 点「登录」→「在这台电脑上登录」，账号是 `you@dopame.local`，没有邮箱、没有 OAuth。登录的 cookie 在应用里所有窗口共享。
   - 验证：再开一个 Hoppscotch 窗口，不用再登录，直接进入。
2. **新建集合、保存请求，另一个窗口不用刷新就出现**
   - 窗口 A：「新建」→ 集合名 `Shop API`，里面保存一个请求。
   - 验证：窗口 B 马上出现这个集合和请求（GraphQL 订阅走 WebSocket）。
3. **团队工作区有自己的集合**
   - 左上角工作区菜单 →「创建新工作区」→ `Backend team`，在里面建集合 `Team API`。
   - 验证：切回「个人工作区」看不到它；切回团队又看到。
4. **Mock 服务器按保存的示例回答，并记录每次调用**
   - 集合里的请求保存一个响应示例（200，JSON），给集合建 Mock 服务器，得到地址 `http://acde.local/backend/mock/<id>`。
   - 验证：在请求栏发送这个地址加路径，返回 `200 OK` 和示例的内容；Mock 服务器的日志里有这一次调用。
5. **退出再登录，历史和环境变量还在**
   - 发一个请求，建一个环境 `Staging`（变量 `baseUrl`），退出，再「在这台电脑上登录」。
   - 验证：「历史」里有刚才的请求，「环境」里有 `Staging` 和它的变量。

## 新功能（四个）

都在右下角「工具箱 Toolbox」面板里，中英文标签并排写，窗口用什么语言都一样。每个都有界面，也各有端到端测试（`e2e/features.e2e.ts`）。

怎么选的：Hoppscotch 原来的缺口，是在 Dopame 这种本机、离线、没有地址栏的环境里最用得上的：测试用的接口要联网（echo.hoppscotch.io），数据只能靠浏览器下载来备份，没有重复发送和定时检查。四个功能都只用本应用的后端和 `acde:fs`，一天内能做完，也不改上游界面代码（不增加跟着上游升级时的冲突）。

1. **本地回显 Local echo**：应用后端提供一个测试地址 `http://acde.local/backend/dopame/echo`，收到什么请求就把方法、路径、查询、请求头、请求体原样返回；`?status=404` 让它返回指定状态码，`?delay=500` 让它等一会儿再答。离线可用。返回里的 `method`、`path`、`url` 是调用者实际用的方法和完整地址（例如 `GET /backend/dopame/echo?status=404`）。面板里可以选方法（默认 GET）、状态码和延迟，「复制地址」、「填入请求栏」（直接写进 Hoppscotch 的地址栏）、「试一下」。
   - 验证：工具箱 →「本地回显」→ 状态码选 404 →「填入请求栏」→ 关掉面板 → 点「发送」→ 响应显示 `404 • Not Found`。
2. **导出/导入全部集合 Export / Import**：「导出全部集合」把所有集合（含子集合和请求）存成 `hoppscotch-collections-日期.json` 放进「下载」文件夹（用 `acde:fs`，配置里声明了 `fs` 能力的 `downloads`）；「导入所选文件」或「选择其他文件…」把文件导回来。用来备份、换电脑。
   - 验证：建几个集合 → 导出，面板显示「已导出 N 个集合」→ 删掉集合 → 导入，集合和请求都回来。
3. **重复运行 Repeat runner**：把一个请求连续发 N 次（1 到 200 次，间隔 0 到 5000 毫秒），显示完成数、成功和失败数、最短/平均/最长/P95 耗时、各状态码的次数。可以「载入已保存的请求」，用来做简单的稳定性或压力测试。
   - 验证：地址用本地回显，次数 6 →「开始运行」→ 显示 `完成 Done: 6/6`、`成功 OK: 6`、`200×6`；换成 `?status=503`，全部失败。
4. **定时监控 Monitors**：每隔 N 秒（最少 5 秒）由后端自己发一次请求，记录是否正常、状态码、耗时和可用率；面板关了也继续；存在应用数据目录的 `monitors.json`，应用重启后继续。可以「立即检查」和「删除」。
   - 验证：加一个监控，地址用本地回显，间隔 5 秒 → 不用点任何东西，几十秒后可用率后面的次数在增加；地址换成 `?status=500` 的显示 `异常 DOWN`。

## 截图

主界面（登录后）、集合和请求、发出请求后的响应，1280x800 和 800x600 两种窗口大小；下面是工具箱的四个功能（每个功能在 1280x800 和 800x600 下各一张）。图都是在 `acdev test` 的本地运行时里截的。

![登录后的主界面](docs/screenshots/main-signed-in-1280x800.png)

![集合和请求](docs/screenshots/main-collections-1280x800.png)

![发请求，看响应](docs/screenshots/main-request-response-1280x800.png)

![800x600 的小窗口](docs/screenshots/main-request-response-800x600.png)

| 工具箱 | 1280x800 | 800x600 |
|---|---|---|
| 本地回显 | ![本地回显](docs/screenshots/toolbox-echo-filled-1280x800-v3.png) | ![本地回显 800x600](docs/screenshots/toolbox-echo-filled-800x600-v3.png) |
| 导出和导入 | ![导出和导入](docs/screenshots/toolbox-export-filled-1280x800-v2.png) | ![导出和导入 800x600](docs/screenshots/toolbox-export-filled-800x600-v2.png) |
| 重复运行 | ![重复运行](docs/screenshots/toolbox-runner-filled-1280x800-v2.png) | ![重复运行 800x600](docs/screenshots/toolbox-runner-filled-800x600-v2.png) |
| 定时监控 | ![定时监控](docs/screenshots/toolbox-monitors-filled-1280x800-v2.png) | ![定时监控 800x600](docs/screenshots/toolbox-monitors-filled-800x600-v2.png) |

## 总管能调用（actions）

`acde.config.jsonc` 里声明了 14 个 action，页面用 `acde:actions` 回答（`src/page/actions.js`）。每个动作做的事和在窗口里做一样：通过窗口自己用的后端接口，所以窗口里立刻看到结果，不用刷新。还没登录时，action 会自己用本机账号登录。`team` 参数是团队工作区的名字或 id；不写就是个人工作区。

| action | 做什么 | 只读 | 会删改数据 | 参数 |
|---|---|---|---|---|
| `send_request` | 发一个 HTTP 请求（走应用的中转，不受 CORS 限制），返回状态码、响应头、响应体（JSON 会解析成 `json`）、耗时，并写进历史 | 否 | 否 | `url`（必填）、`method`、`headers`、`body`（文本或对象）、`contentType`、`saveToHistory` |
| `create_collection` | 新建集合，可以建在另一个集合里 | 否 | 否 | `name`（必填）、`parent`（名字、路径 `Shop/Orders` 或 id）、`team` |
| `save_request` | 把请求存进集合 | 否 | 否 | `collection`、`name`、`url`（必填）、`method`、`headers`、`body`、`contentType`、`team` |
| `list_collections` | 集合的树，每个集合带它的请求（名字、方法、地址、请求头、请求体），和集合、请求的数量 | 是 | 否 | `team` |
| `create_environment` | 新建环境和变量 | 否 | 否 | `name`、`variables`（对象 `{名字: 值}` 或 `[{key, value, secret}]`）、`team` |
| `list_environments` | 列出环境和变量 | 是 | 否 | `team` |
| `list_workspaces` | 个人工作区和团队，以及窗口现在显示哪个 | 是 | 否 | 无 |
| `create_team` | 新建团队工作区 | 否 | 否 | `name` |
| `switch_workspace` | 让窗口显示某个工作区（点工作区菜单） | 否 | 否 | `name`（`personal` 或团队名） |
| `create_mock_server` | 给集合建 Mock 服务器，返回它的地址 | 否 | 否 | `name`、`collection`（必填）、`delayInMs`、`isPublic`、`team` |
| `read_history` | 最近发出的请求：方法、地址、状态码、耗时、时间，新的在前 | 是 | 否 | `limit`（1 到 100，默认 20） |
| `delete_collection` | 删除集合，连同里面的子集合、请求和这些集合上的 Mock 服务器。**删了就找不回来** | 否 | **是** | `collection`（必填，名字、路径 `Shop/Orders` 或 id）、`team` |
| `delete_environment` | 删除环境和它的变量。**删了就找不回来** | 否 | **是** | `environment`（必填，名字或 id）、`team` |
| `open_new_window` | 打开应用的第二个窗口（同工具箱里的「新窗口」按钮） | 否 | 否 | 无 |

`delete_collection` 和 `delete_environment` 会删数据，在 `acde.config.jsonc` 里带 `"destructive": true`：Dopame 会先弹出系统确认框，用户确认后才执行（FAQ Q22）。其余 12 个都不会删改已有的数据：新建类的只新增（`save_request` 同名也是再存一份，不覆盖），`send_request` 只多写一条历史，`switch_workspace` 只换窗口显示的工作区，所以直接执行。名字对不上时，删除类动作和其他动作一样返回 `invalid_args` 并列出有哪些可选，不会删到别的东西。

名字对不上时返回 `invalid_args`，并列出有哪些可选（例如 `no collection Nope: must be one of ...`）。

### 每个动作怎么测（总管评测用）

在刚装好的应用上按顺序调用，不用先点「登录」，动作会自己用本机账号登录。端到端测试 `e2e/readme-actions.e2e.ts` 就是按这张表一步步调用、核对结果的。`ECHO` 是 `http://acde.local/backend/dopame/echo`（应用自带的本地回显，离线可用）。

| 顺序 | action | 对应核心功能 | 测试数据 | 预期结果 |
|---|---|---|---|---|
| 1 | `list_workspaces` | 3. 团队工作区 | `{}` | `workspaces` 是 `[{"name":"personal","type":"personal"}]` |
| 2 | `send_request` | 5. 历史；新功能：本地回显 | `{"method":"POST","url":"ECHO/orders?status=201","headers":{"x-agent":"dopame"},"body":{"item":"tea","qty":2}}` | `status` 是 `201`；`json.method` 是 `POST`，`json.path` 是 `/backend/dopame/echo/orders`，`json.headers["x-agent"]` 是 `dopame`，`json.json` 是 `{"item":"tea","qty":2}` |
| 3 | `read_history` | 5. 历史还在 | `{"limit":10}` | `history` 只有 1 条：`POST`、状态码 `201`、地址是第 2 步的地址 |
| 4 | `create_collection` | 2. 新建集合 | `{"name":"Shop API"}` | `collection.title` 是 `Shop API`；窗口左边「集合」里不用刷新就出现它 |
| 5 | `save_request` | 2. 保存请求 | `{"collection":"Shop API","name":"Create order","method":"POST","url":"ECHO/orders","body":{"item":"tea"}}` | `request` 里 `name` 是 `Create order`，`collection` 是 `Shop API`，`method` 是 `POST` |
| 6 | `list_collections` | 2. 集合和请求在 | `{}` | `workspace` 是 `personal`，`collectionCount` 是 `1`，`requestCount` 是 `1`；`Shop API` 里有请求 `Create order`（`POST`，地址同第 5 步） |
| 7 | `create_environment` | 5. 环境变量 | `{"name":"Staging","variables":{"baseUrl":"https://staging.example.com"}}` | `environment.variables` 的名字是 `["baseUrl"]` |
| 8 | `list_environments` | 5. 环境还在 | `{}` | `environments` 的名字是 `["Staging"]` |
| 9 | `create_mock_server` | 4. Mock 服务器 | `{"name":"Shop mock","collection":"Shop API"}` | `mockServer.url` 形如 `http://acde.local/backend/mock/<id>`，`mockServer.collection` 是 `Shop API` |
| 10 | `send_request` | 4. 调用 Mock | `{"url":"<第 9 步的 mockServer.url>/ping","saveToHistory":false}` | `status` 是 `200` 或 `404`；这次调用记进 Mock 服务器的日志，不写进历史 |
| 11 | `create_team` | 3. 团队工作区 | `{"name":"Backend team"}` | `team.name` 是 `Backend team` |
| 12 | `list_workspaces` | 3. 团队工作区 | `{}` | `workspaces` 的名字是 `["personal","Backend team"]`，第二项 `type` 是 `team`，`role` 是 `OWNER` |
| 13 | `create_collection` | 3. 团队有自己的集合 | `{"name":"Team API","team":"Backend team"}` | `collection.title` 是 `Team API` |
| 14 | `list_collections` | 3. 个人和团队分开 | `{"team":"Backend team"}`；再 `{}` | 团队的：`workspace` 是 `Backend team`，`collectionCount` 是 `1`；个人的 `collectionCount` 还是 `1`（只有 `Shop API`） |
| 15 | `switch_workspace` | 3. 切到团队 | `{"name":"Backend team"}` | `current` 是 `Backend team`；窗口的工作区按钮变成 `Backend team`，集合里能看到 `Team API` |
| 16 | `switch_workspace` | 3. 切回个人 | `{"name":"personal"}` | `current` 是个人工作区（界面上叫「个人工作区」）；窗口里看不到 `Team API` |
| 17 | `switch_workspace` | 出错时 | `{"name":"Nowhere"}` | 错误 `invalid_args`，说明里写 `must be one of personal, Backend team` |
| 18 | `delete_environment`（会删数据） | 5. 环境变量 | `{"environment":"Staging"}`；先试 `{"environment":"Nope"}` | `Nope` 返回 `invalid_args`，说明里写 `must be one of Staging`；`Staging` 的结果 `deleted.environment` 是 `Staging`；再 `list_environments`，`environments` 是 `[]` |
| 19 | `delete_collection`（会删数据） | 2. 集合和请求 | `{"collection":"Shop API"}` | `deleted.collection` 是 `Shop API`，`deleted.requests` 是 `1`；`list_collections` 的 `collectionCount` 是 `0`；窗口左边「集合」里 `Shop API` 不用刷新就消失 |
| 20 | `open_new_window` | 两个窗口（核心功能 1、2） | `{}` | 在 Dopame 里打开第二个窗口；`acdev test` 的单应用会话开不了，回答是带原因的错误（`apps.open is not supported in this session`），不是「forbidden」 |

核心功能 1（本机登录）和 5 里的「退出再登录」没有 action，要在界面里点；`e2e/app.e2e.ts` 覆盖了它们。

### 总管能操作

总管按页面语义树里的角色和名字操作界面，不用像素坐标（界面语言跟随系统，括号里是英文界面的名字）：

- 登录：右上角 **登录**（Login）是按钮，点开后 **在这台电脑上登录**（Continue on this computer）。补丁 0005 修好了按钮名字：`@hoppscotch/ui` 的链接按钮原来写死 `aria-label="button"`，现在名字取自它的文字。
- 控件名字：主界面上很多图标按钮原来只有提示文字，没有名字。`src/page/a11y.js` 把提示文字写成它的 `aria-label`（页面里每个有提示文字却没名字的按钮、链接、输入框），已有名字的不动，页面的样子和用法不变。`e2e/a11y.e2e.ts` 登录后扫一遍主界面，有看得见却没名字（或名字只是 `button`）的控件就失败。
- 工作区：左上角的工作区按钮名字是当前工作区（**个人工作区** Personal Workspace，或团队名）；点开后菜单项是 `menuitem`，有 **创建新工作区**（Create new workspace）、个人工作区、每个团队；新建对话框是 `dialog`，里面是文本框。
- 集合和请求：**新建**（New）按钮建集合，对话框里的文本框填名字；请求地址栏是名字为「输入 URL」（Enter a URL）的文本框，**发送**（Send）是按钮。
- 左边的 **历史**（History）、**环境**（Environments）等是按钮。
- 工具箱：右下角 **工具箱 Toolbox** 是按钮；打开后是名字为「工具箱 Toolbox panel」的 `region`，里面四个标签页是 `tab`；回显地址（「回显地址 Echo URL」）、回显结果、地址（「地址 URL」）、已保存的请求、统计、监控的名称和地址、要导入的文件，都是有名字的输入框、下拉框或结果区域；**新窗口 New window**（工具箱面板底部的按钮，在 Dopame 里打开第二个窗口）；按钮的名字是中英文并排的，如「导出全部集合 Export all collections」、「导入所选文件 Import the selected file」、「开始运行 Run」、「添加监控 Add monitor」、「试一下 Try it」、「填入请求栏 Use in request bar」；每个监控有「Check now 名称」和「Delete 名称」按钮；状态文字是 `aria-live="polite"` 的段落。

端到端测试（`e2e/`）按这些角色和名字找控件。

## 改了什么，为什么

### 应用的结构

| 部分 | 文件 | 做什么 |
|---|---|---|
| 页面 | `web/`（`scripts/build.mjs` 构建） | `hoppscotch-selfhost-web` 的 Vite 构建结果，加上 `patches/` 的补丁。配置里是 `"public": "web"`、`"entry": "web/index.html"`。`web/dopame-wait.js` 等后端准备好再启动页面 |
| 后端 | `src/server.js` + `backend/hoppscotch-backend.js` | 一个进程做原来 Docker 里三个东西的事：数据库（PGlite）、Hoppscotch 后端（NestJS，打成一个文件在 Bun 里跑）、Caddy 子路径的转发（`/backend/...` 去掉前缀交给后端） |
| 数据库 | `src/db.js` + `migrations/` | PGlite（WebAssembly 版 PostgreSQL，带 pg_trgm），数据在应用数据目录的 `pgdata/`；启动时执行 upstream 的 22 个 Prisma 迁移；用内存里的连接，不开端口 |
| 请求中转 | `src/proxy.js` | proxyscotch 协议的中转：页面把请求交给后端发，绕过 CORS；发给应用自己地址（Mock 服务器、本地回显）的请求走应用的套接字 |
| 工具箱后端 | `src/tools.js` | 本地回显、定时监控 |
| 总管 action | `src/page/actions.js` → `web/dopame-actions.js` | 14 个 action |
| 控件命名 | `src/page/a11y.js` → `web/dopame-a11y.js` | 给只有提示文字的图标按钮补 `aria-label`（见「总管能操作」） |
| 工具箱界面 | `src/page/toolbox.js` → `web/dopame-toolbox.js` | 四个新功能的面板 |

### 补丁（`patches/`，按顺序打在 `upstream/` 上，提交格式 conventional commits）

| 补丁 | 改了什么 | 为什么 |
|---|---|---|
| 0001 `feat(dopame): restart the backend through the app's launcher when its config changes` | 配置变化时（第一次启动、管理页保存设置）后端关闭自己并以 75 退出；`bootstrap()` 把应用的 promise 留给启动器 | Hoppscotch 后端第一次启动写完配置要重启一次才生效，原来靠 Docker 重启。Dopame 运行时会重新启动退出的后端，所以让它退出 |
| 0002 `feat(dopame): sign in as the app's local account, without e-mail or OAuth` | 后端加 `POST /v1/auth/local` 和登录方式 `DOPAME_LOCAL`（环境变量 `DOPAME_LOCAL_SIGN_IN=true` 才开）；前端登录页加「在这台电脑上登录」 | 原来登录要邮箱魔法链接或 OAuth，都要联网和邮件服务。后端只有这个应用的窗口能连上，所以本机账号就是使用的人 |
| 0003 `feat(dopame): connect to the database through a stream the app's launcher provides` | `PrismaService` 用启动器提供的内存连接 | Dopame 运行时接管了 `listen`，后端不能另开 PostgreSQL 的端口 |
| 0004 `fix(backend): read the user from the request on REST routes in GqlUser` | `GqlUser` 装饰器在 REST 路由上从请求里读用户 | `auth/refresh`、`auth/verify-token` 原来返回 500 或 404，前端把它当成已退出 |
| 0005 `fix(ui): let link buttons take their name from their label, not 'button'` | 用 pnpm `patchedDependencies` 修 `@hoppscotch/ui`：按钮不再写死 `aria-label="button"` | 界面上的按钮名字都是 `button`，总管和无障碍工具分不出来 |
| 0006 `feat(dopame): send requests through the app's backend relay by default` | 网页版默认用「Proxy」拦截器 | 浏览器直接发请求被 CORS 挡住，默认走 `src/proxy.js` 的中转 |
| 0007 `fix(backend): accept mockServerLogs pagination arguments so its logs can be read` | `mockServerLogs` 的分页改成单独的参数 | 全局 ValidationPipe 拒绝原来的参数形式，Mock 日志读不出来 |

另外：bcrypt 换成 bcryptjs，css-inline 用替身（`scripts/bundle-backend.mjs` 打包时处理）；argon2 和 PGlite 放在 `backend/node_modules/`。不带别的程序。

### 随包带的程序和通信方式

| 部分 | 怎么带 | 通信 |
|---|---|---|
| 后端（Bun 运行） | `backend.entry: "src/server.js"`，`backend.files: ["backend", "migrations"]` | 后端 `listen(3170)`，运行时改成应用自己的套接字。页面用 `fetch('/backend/...')` 和 WebSocket（`/backend/graphql`） |

随包带的：后端、PGlite 数据库、argon2 和页面，都在包里。现场安装的：没有（不用装 PostgreSQL、Caddy、Docker 或别的服务）。内存：应用在 `acde.config.jsonc` 里设了 `heapMb: 1024`，沙箱内存上限是 4 × heapMb，即 4 GiB（FAQ Q19；不设时是 1 GiB）。后端、数据库和页面之间的通信见上表和「应用的结构」。

## 怎么构建

`web/`、`backend/`、`migrations/` 已经提交，`acdev build` 直接用。想从源码重新构建（要 Node.js、Bun 和网络）：

```sh
git submodule update --init
bun scripts/build.mjs
```

它做的事：复制 `upstream/` 到 `.build/hoppscotch`，打 `patches/` 的补丁，写 `.env`（后端地址 `http://acde.local/backend/...`、`ENABLE_SUBPATH_BASED_ACCESS=true`），`pnpm install --frozen-lockfile`，`nest build` 后端，构建 `hoppscotch-selfhost-web`，用 `scripts/bundle-backend.mjs` 把后端打成一个文件，复制 argon2 和 PGlite，复制迁移，复制页面（去掉 source map 和 service worker），加上 `dopame-wait.js`、`dopame-actions.js`、`dopame-toolbox.js`。

## 端到端测试

`e2e/` 里 15 个测试，在真实运行时里跑（`acdev test`），每个测试都从空的数据目录开始，所以每个也覆盖了第一次启动：

| 文件 | 测试 |
|---|---|
| `app.e2e.ts` | 1 到 5：五个核心功能 |
| `actions.e2e.ts` | 还没登录就能调用并发请求；建集合、存请求、建环境、建 Mock、读历史，窗口里立刻看到；建团队、切换工作区、团队里的集合和环境 |
| `features.e2e.ts` | 本地回显；导出再导入；重复运行；定时监控 |
| `a11y.e2e.ts` | 登录后主界面上每个看得见的按钮、链接、输入框都有名字，没有叫 `button` 的 |
| `readme-actions.e2e.ts` | 动作表：按「每个动作怎么测」一步步调用 20 步，每步结果都和表里写的一样；另有一个测试点工具箱的「新窗口」按钮，不报 forbidden |

```sh
acdev test
```

**两个窗口**：`acdev test` 一次只能运行一个应用窗口，开不了第二个窗口。所以核心功能 1、2 里「另一个窗口」，用同一个后端的第二个客户端来演（页面自己发 GraphQL 请求，和第二个 Hoppscotch 窗口发的一样），页面必须不刷新就显示它的改动。在测试里 `app.reload()` 会清掉 cookie（测试环境只在内存里存），所以退出再登录那个测试不是用重载页面的方式做的登录保持。

## 和原项目的不同

- 登录只有「在这台电脑上登录」（本机账号，是管理员）；没有邮箱、OAuth 登录和邀请邮件。
- 数据库是应用里的 PGlite，不是 PostgreSQL；数据只在这台电脑上，不能和 hoppscotch.io 同步。
- 没有统计和更新检查；没有 PWA（service worker）。
- 发请求默认走应用自己的中转，不是浏览器直接发。

## 常见问题

- **第一次打开有几秒空白？** 后端第一次要初始化数据库、写配置并重启一次，页面等后端准备好才启动。以后很快。
- **请求发不出去，说连接失败？** 请求是后端发的，看地址是否能从这台电脑访问；本机上别的程序的 `localhost` 地址，后端能访问，但发给应用自己地址（`acde.local`）的请求会走应用的套接字，只有应用自己的接口（Mock、本地回显）。
- **导出的文件在哪？** 「下载」文件夹，名字是 `hoppscotch-collections-日期.json`；下载文件夹不存在时存在应用自己的目录里，面板上会写明。
- **监控没有按时发？** 后端只在应用运行时发；关掉应用后停止，下次打开会接着发。

## 已知问题

- **两个真实窗口没能验证，虚拟机里第二个窗口也打不开**：`acdev test` 一次只能运行一个应用窗口，开不了第二个窗口；在 `dopameos-20261205` 镜像的虚拟机里验证过，连已声明 `open` 能力的应用（trek、agar-io-clone）调用 `open` 也开不出第二个窗口，平台的做法是把唯一的窗口关掉再重开（平台问题，不是应用的问题）。本应用也声明了 `open`（配置里 `capabilities.open`），工具箱有 **新窗口** 按钮、总管有 `open_new_window`，在这个镜像上同样开不出第二个窗口。核心功能 1、2 里「另一个窗口」，是用同一个后端的第二个客户端验证的（页面自己发 GraphQL 请求，和第二个 Hoppscotch 窗口发的一样）。
- **发到外网的请求需要联网**：请求由应用的后端发出，发到公网地址要这台电脑能上网；本地回显、Mock 服务器、发到本机的地址不用联网。没有联网时，登录、集合、环境、历史、监控本机地址都照常用。
- **登录要点一下**：第一次打开不会自动登录，要点右上角「登录」→「在这台电脑上登录」（没有密码、不用邮箱）。第一次启动后端要初始化数据库并自己重启一次，页面空白几秒。
- **只有本机账号**：没有邮箱登录、OAuth 和邀请邮件，也不能和 hoppscotch.io 同步。
- **监控只在应用开着时发**：关掉应用后停止，下次打开会接着发。
- 数据：关掉应用再打开，数据还在（应用数据目录里的数据库和监控设置）。已在 Dopame 虚拟机里验证（镜像 dopameos-20261205：退出应用后、重启会话后数据都在）。内存：不设 heapMb 时上限是 1 GiB，设 heapMb: 1024 是 4 GiB（FAQ Q19）；本应用设了 `heapMb: 1024`，内存上限是 4 GiB。

## AI 工具

- Kiro（Claude）：读 Hoppscotch 源码、写补丁、后端、工具箱、总管动作、端到端测试和这份说明；人工检查界面和测试结果。
