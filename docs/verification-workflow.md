# 按风险分级的内循环验证工作流

> **核心原则**：按改动风险匹配验证密度，拒绝一刀切重仪式感。参考 [`AGENTS.md`](../AGENTS.md) 与 [`docs/ts_ai_engineering_guide.md`](./ts_ai_engineering_guide.md)，现阶段采用**人工驱动 GitHub Issue → 内循环实现与验证 → 提交 PR 人工审核合并**的极简闭环。

---

## 1. 风险分级与验证档位

界面仅验收桌面浏览器，基准视口为 `1280×800` 和 `1920×1080`。手机视口不纳入适配、E2E 或 PR 截图要求。

| 风险档位               | 适用范围                                                                               | 必过验证                                                                                                                         | 按需补充                                              |
| :--------------------- | :------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------- |
| **Tier A：常规小改动** | 文案修正、局部样式/UI 调整、单点 Bug 修复、纯文档或单模块测试补充                      | `npm run check` + 受影响的单测 / 集成 / E2E 定点用例；**若涉 UI/布局/样式改动，必补受影响路由双视口截图与视觉巡检**              | 非 UI 改动免截图                                      |
| **Tier B：高风险改动** | 鉴权与权限、数据库迁移、工作项状态机/层级、只读 API/MCP 契约、写事务与锁、跨层结构重构 | 红灯测试 → 最小实现 + `npm run check` → 独立上下文 Adversarial Verifier → `npm run verify`；**若涉 UI 必补双视口截图与视觉巡检** | DB 全局不变量、状态机模糊测试、高危纯算法原生变异测试 |

---

## 2. 标准作业流程

### Tier A：常规小改动（快反馈闭环）

1. **对齐 Issue**：由人工指定 GitHub Issue，简短确认受影响范围与边界。
2. **实现与定点验证**：在特性分支完成改动并补充/运行对应定点测试，执行 `npm run check` 全绿。
3. **提 PR 审核**：同步 `origin/main` 后提交 PR，并确保 PR 标题符合约定式提交格式（远端 Squash and merge 自动以 `PR_TITLE` / `PR_BODY` 入主干）；**若改动触及 `src/ui/`、`src/components/ui/` 或页面布局/样式，必跑双视口截图、逐张视觉巡检并经 Gist 嵌入 PR 正文**。

### Tier B：高风险改动（完整对抗验证闭环）

1. **契约与红灯先行**：
   - 新增/修改 `'use server'` 动作：同步更新 `tests/support/action-permission-matrix.ts`；
   - 调整只读 REST 接口：同步更新 [`docs/api/openapi.yaml`](./api/openapi.yaml) 并严守脱敏底线；
   - 新增数据库迁移：在 `db/migrations/` 顺序追加 `NNN_*.sql` 并登记 SHA-256 至 `tests/arch/ratchet-baseline.json`；
   - 编写可复现红灯测试（覆盖权限负例、边界输入与 SQL 预算预期）。
2. **Builder 最小实现**：严守 6 层单向依赖、单文件 `<= 500` 行与零屏蔽注释，跑通 `npm run check`。
3. **独立上下文 Adversarial Verifier**：派发独立子代理（仅传入原始需求、`git diff` 与受影响目录，**不继承 Builder 推理假设**），重点攻防越权/防枚举、归档态拒写与白名单、最后管理员保护、乐观锁并发、防 N+1 SQL 预算与只读脱敏。
4. **全量门禁与提 PR**：停止本地 `npm run dev` 后执行 `npm run verify`；**若涉 UI 改动，必补双视口截图、逐张视觉巡检并经 Gist 嵌入 PR 正文**；同步 `origin/main` 后提交 PR（确保 PR 标题符合约定式提交格式），由人工审核合并。

---

## 3. PR 人类验收证据对照

按改动类型匹配验收证据（纯后端/文档改动免截图；**凡改动 `src/ui/`、`src/components/ui/` 或页面布局/样式，必须完成双视口截图与逐张视觉巡检并嵌入 PR**），便于人类 30 秒核对边界：

| 改动类型                    | 验收证据要求                                                                                                                                                                                                                                                                                          |
| :-------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **UI / 样式（涉 UI 必附）** | 运行 `npm run verify:evidence -- --screenshots-only --routes <slugs>`（或覆盖新增场景的等价采集），逐张视觉巡检 `1920×1080` / `1280×800` 双桌面视口截图（**涉交互态改动必须覆盖触发前/后真实状态，不能仅贴默认初始态**），经 `gh gist create` 上传后以 `<img>` 嵌入 PR 正文（禁提交 `test-results/`） |
| **状态机 / 生命周期**       | PR 正文贴 Mermaid `stateDiagram-v2` + 关键转移真值表（前置状态 × 动作/角色 → 结果/错误码/审计），附 `stateful-model` 与 `check-invariants` 摘要                                                                                                                                                       |
| **权限 / 鉴权**             | 贴 `tests/support/action-permission-matrix.ts` 变更摘要表（动作 × 角色 × 归档态策略）及 `permission-matrix` 负例结果                                                                                                                                                                                  |
| **只读 API / MCP**          | 贴 Before/After 脱敏响应 JSON 片段（突出不泄露邮箱/登录名/描述）与 `docs/api/openapi.yaml` 契约校验结果                                                                                                                                                                                               |
| **查询 / 性能**             | 贴 `tests/integration/query-budgets.test.ts` 的 SQL 次数前后对比表                                                                                                                                                                                                                                    |
| **CLI / 迁移 / 脚本**       | 贴 Before/After 真实终端输出片段与关键参数退出码表（如正常 `0`、参数错误 `2`、运行失败 `1`）                                                                                                                                                                                                          |

---

## 4. Adversarial Verifier Subagent 精简模板

```markdown
你现在担任本项目的 **Adversarial Verifier（对抗性验证专家）**。
你的唯一职责是：在不继承 Builder 任何推理假设的前提下，寻找漏洞、构造反例并补充强断言测试。

### 输入

- 变更目标/Issue：{{SPEC_OR_ISSUE_SUMMARY}}
- 变更差异：`git diff {{BASE_REF}}` / 文件清单：{{CHANGED_FILES}}

### 禁止事项

- 严禁放宽 `tests/arch/ratchet-baseline.json`、添加 `.only` 或屏蔽注释。
- 严禁连接或写入业务库 `kanban`；所有 DB 验证仅作用于隔离测试库 `kanban_test`。

### 对抗检查清单

1. **越权与业务底线**：跨项目 `not_found` 防枚举、角色鉴权 `forbidden`、归档态 `conflict` 拒写与白名单、最后管理员保护、两级层级闭环、只读脱敏。
2. **UI 交互反例（涉 `src/components/ui/`、`src/ui/` 或 `globals.css` 时必检）**：
   - 核对新封装/改动的三方原语（如 `@base-ui/react/*`）类型定义中的默认值（尤其是 `modal`、外部点击拦截与焦点归还；`Positioner` 默认 `positionMethod="fixed"` 已由 `architecture-guards.test.ts` 静态守卫强制）；
   - 对并排浮层/下拉/菜单构造**跨触发器连续点击**反例（打开 A 后直接用真实鼠标坐标点击 B），并抽检交互触发器的计算样式（`cursor`、`:disabled`、`:focus-visible`）；
   - **同屏并排一致性**：列表与并排详情/弹窗同时展示同一字段时，核对文案、控件能力与清除行为保持一致；
   - **交互态复拍与高保真单测**：调整控件宽度或增删行内按钮后须重跑对应路由截图（表格带值输入框截断已纳入 `evidence.capture.ts` 自动扫描）；涉及浏览器历史栈/状态机的单测须模拟真实栈数组而非只改 `location.href`，脏态编辑须覆盖与局部写操作（如调整父项）的交叉场景。
3. **补充反例测试**：对脆弱路径编写可复现测试并确认能稳定捕获缺陷。
4. **按需专项校验**：
   - DB 不变量：`npm run cli -- test check-invariants --json`
   - 状态机随机检验（涉写命令/状态机时）：`FUZZ_RUNS=12 npm run test:integration -- tests/integration/stateful-model.property.test.ts`
   - 核心纯算法变异测试（按需）：`npm run test:mutate -- -m <file>`
5. **最终门禁**：确认 `npm run verify` 全绿。

### 输出要求

- 发现缺陷：给出精确位置、复现命令与根因；
- 验证通过：简洁汇报实测通过的命令范围与关键指标，不逐文件复述实现细节。
```

---

## 5. 常用命令速查

| 用途                  | 命令                                                                                         | 说明                                                                                                                                                                                        |
| :-------------------- | :------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **内循环快检**        | `npm run check`                                                                              | `format:check` + `lint` + `typecheck` + `test:unit`（含架构与 CSS 守卫）                                                                                                                    |
| **PR 标题约定式校验** | `.github/workflows/pr-title.yml`（CI 自动）                                                  | 独立轻量 workflow 上报 `PR Title Conventional Check`（监听 `opened` / `edited` / `reopened` / `synchronize`），校验远端 Squash 合并使用的 PR 标题格式                                       |
| **全量门禁**          | `npm run verify`（支持 `--skip-build`）                                                      | 校验 Node 24 与 `.next/dev/lock`，启库并跑 `check` → `build` → 集成 → E2E                                                                                                                   |
| **测试库造数**        | `npm run cli -- test seed --scenario <name> --json`                                          | 仅作用于 `kanban_test`（`default` / `complex-workspace` / `archived-project`）                                                                                                              |
| **DB 不变量体检**     | `npm run cli -- test check-invariants [--json]`                                              | 在 `kanban_test` 上执行全库业务不变量巡检                                                                                                                                                   |
| **状态机模糊测试**    | `FUZZ_RUNS=12 npm run test:integration -- tests/integration/stateful-model.property.test.ts` | 有状态随机命令序列检验，失败输出 `FUZZ_SEED` 复现命令                                                                                                                                       |
| **原生变异测试**      | `npm run test:mutate -- -m <file>`                                                           | 对高危纯逻辑文件按需运行原生 StrykerJS（默认仅跑 `tests/unit`；若遇顶层静态变异体误报可按需加 `--ignoreStatic`）                                                                            |
| **汇总与双视口截图**  | `npm run verify:evidence -- [--skip-screenshots] [--screenshots-only] [--routes <slugs>]`    | 产出简明 `test-results/evidence/summary.md` 与 `1920×1080` / `1280×800` 双桌面视口截图（覆盖业务页面、批量选中态和新建工作项弹窗，涉 UI 必跑，`--routes` 不可与 `--skip-screenshots` 共用） |

## 6. 工厂定向 UI 取证 v1

### 独立验收

只在已批准的隔离环境执行。需要 Linux、可用的 `/proc/self/fd`、GNU `/usr/bin/ln -L -T`、支持硬链接的本地输出文件系统、Git、Bash、flock、fnm、Node 24、中文字体和与各锁文件匹配的 Playwright Chromium。预热工具和目标版本的 npm 缓存，停止开发服务，确认没有活跃的 `.next/dev/lock`，留足多轮生产构建和 PNG 的磁盘空间。仅选择已核对、可信、仍在本仓对象库的旧提交，须含原布局测试且无新入口。先同步 `origin/main`，从已装依赖的工具仓根目录执行。历史对象缺失时按阻塞记录，禁止换用主干。

```bash
set -euo pipefail
: "${TARGET_SHA:?请提供已核对的旧提交完整 SHA}"
docker compose --env-file .env.example -f compose.dev.yaml up -d --wait postgres-test
PROOF="$(mktemp -d)"
printf '本地证据目录 %s\n' "$PROOF"
(
  unset TEAM_KANBAN_TEST_LOCK_HELD TEAM_KANBAN_TEST_LOCK_FILE
  fnm exec --using=24 -- bash scripts/with-test-lock.sh node --import tsx \
    tests/e2e/factory-ui-rehearsal.ts --target-sha "$TARGET_SHA" --out "$PROOF"
)
```

每次使用新空目录。原仓公共锁覆盖整场，临时克隆中的生产入口另取该克隆的公共锁。子进程只取目标示例中的测试连接，以 `kanban_test` 角色串行使用 `127.0.0.1:55433/kanban_test` 和 `pg_advisory_lock(821445)`。不要在同一仓已持锁的测试里递归运行生产入口。演练只在临时克隆检出目标，另行复制工具，模拟请求、锁等待期间变更、中断、错误身份、未知要求、旧构建和 40 张无关截图。它不访问原任务现场，不写验证印章，不注册工厂检查点，不发布图片。

检查 `proof-*/report-*.json`、`cycle-*-a*/` 和 `manual/summary.md`。全量 41 项应对应 40 场景、78 图。混合补拍首轮 6 图，仅补 pending 小屏并追加 delayed 双屏，保留 5 图后共 8 图。另验单槽、仅追加和大屏单项。逐张对照报告的预期、原生尺寸和摘要，检查遮挡、挂起与放行、列序和交互结果，单独记录每图结论。场景断言与图片解码不能代替人工巡检。另一个旧版副本执行生产模式 `tests/e2e/table-layout.spec.ts` 与手动 `--screenshots-only --routes 03-project-table`，核查逐帧、水合、导航、存储、CSV 内容和行序以及手动双视口、axe 和溢出结果。禁止从 E2E 附件提图。遇到失败须记录未验步骤与缺陷，不能用变造图片或放松断言消除失败。

### 固定工具版本并接入旧工作树

合入后从已同步的 TraceBoard 主仓固定经审核的版本，核对完整 SHA 后执行。使用全新的持久目录，保留旧版供回退。示例仅安装工具并打印命令参数，不修改工厂配置。

```bash
set -euo pipefail
rev="$(git rev-parse 'origin/main^{commit}')"
git show "$rev:package.json" | fnm exec --using=24 -- node -e \
  'if (!JSON.parse(require("node:fs").readFileSync(0,"utf8")).scripts["evidence:factory"]) process.exit(1)'
tool="$HOME/.local/share/traceboard-evidence/$rev"
mkdir -p "$(dirname "$tool")"
mkdir -m 700 "$tool"
git archive "$rev" -- package.json package-lock.json tsconfig.json \
  scripts/factory-ui.sh scripts/factory-ui scripts/with-test-lock.sh \
  tests/e2e/evidence-routes.ts tests/e2e/factory-ui | tar -x -C "$tool"
printf '%s\n' "$rev" > "$tool/TOOL_REVISION"
(cd "$tool" && fnm exec --using=24 -- npm ci --include=dev --ignore-scripts --no-audit --no-fund)
fnm exec --using=24 -- node -e \
  'console.log(JSON.stringify(["fnm","exec","--using=24","--","bash",process.argv[1]]))' \
  "$tool/scripts/factory-ui.sh"
```

工厂 PATH 须能找到 fnm。将打印的参数数组用于 `commands.ui_evidence`，运行时工作目录始终是待验的干净工作树根。隔离演练中的等效调用为 `FACTORY_UI_REQUEST="$request" fnm exec --using=24 -- bash "$tool/scripts/factory-ui.sh"`。已含入口的可信新树可用 `npm run evidence:factory`。工具提供场景，目标 HEAD 决定依赖、构建、迁移、测试数据和服务。执行前后核对 HEAD、tree、状态和验证印章。

工厂提供绝对路径 `.factory/runs/<run>/ui/<head>/<cycle>/a0/request.json`（位于目标 Git 主仓），预建同轮空 `out`。核对协议版本、运行 ID、HEAD、周期和尝试号；先写 `plan.json`，仅采集要求的场景与视口，最后原子发布 `capture.json`。未知或语义变化的要求进入 `uncovered` 并停止。一次补拍使用独立 `a1`，核验旧计划摘要、保留原场景字段和顺序，只拍缺口及新增项。无有效清单不得认定成功。手动 `npm run verify:evidence` 独立使用自己的摘要和截图目录，禁止传入工厂目录或将手动命令声明为 v1。

经授权后只合并命令和 `ui_evidence.protocol_version=1`，保留 `path_globs`、`embed_in_pr_body`、`upload_strategy=gist_git` 及其余配置。仅在独立实拍、补拍、隔离、手动兼容和逐图审核均通过后才可将 `ui_evidence.supports_retake` 设为真。接入不授予额外外发权限，只有工厂批准清单内的图可按既有流程发布。回退时恢复原命令与能力字段，或切回已验证的固定版本。

### 故障和恢复

遇到 `UI_CAPABILITY_MISSING`，先由前台复核工厂版本、命令、能力、目标工作树、HEAD/tree、基点、印章与检查点。旧审计若将 ac:2、ac:3、ac:4 同时列为可见和非视觉来源，现行范围校验会从 ac:2 起拒绝。出现 `INVALID_STAGE_OUTPUT / scope_audit` 时按提示用 `resume` 只读补审，保留可见项原文与分组，将重复来源的非视觉检查移入测试记录。禁止编辑原审计、state 或手工造请求恢复。版本或印章漂移、`reserved` 结果未知、补拍用尽时，按提示用 `resume --reverify` 开新周期；`captured` 交由工厂恢复登记，不重放命令。
