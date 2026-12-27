---
title: 项目统计、燃尽分析与变更记录
category: 分析与负荷
summary: 时区与自然周期口径、估分插值与父子防重算公式、迭代燃尽/燃起与实际交付回放、ECharts 图表封装及变更审计查询
---

# 项目统计、燃尽分析与变更记录

## 时区、周期边界与度量口径

- **统一业务时区**：通过可选环境变量 `APP_TIMEZONE`（默认 `Asia/Shanghai`，服务端经 `Intl.DateTimeFormat` 校验，见 `src/server/reporting/timezone.ts`）统一「今天」判定与 `work_item_events.occurred_at` 按日分桶；只读 API 与 `tb reports` 允许通过 `tz` 参数按请求覆盖（[2026-12-06 @d9bbd20]）。
- **三种统计周期**（`/projects/[projectId]/stats`）：
  - **自然周（`week`）**：ISO 周（周一至周日），URL 参数 `week=YYYY-MM-DD` 自动规范化为所在周周一；环比对比上一自然周；
  - **自然月（`month`）**：自然月 1 日至月末最后一日，参数 `month=YYYY-MM`；环比对比上一自然月；
  - **整迭代（`iteration`）**：`[iter.startsOn, iter.endsOn]`，无周期环比（`previousDeliveredDays = null`），改为展示迭代进度、剩余工作日与日均需完成速率（[2026-12-06 @d9bbd20]）。
- **排期与人天精度**：`db/migrations/009_schedule_estimates.sql` 新增 `work_items.start_date`（`date`）与 `estimate_days`（`numeric(6,2)`，约束 `0..999` 与 `due_date >= start_date`）；内存精确累加，API 保留最多 2 位小数（`round2`），UI 展示最多 1 位小数并去尾零（[2026-12-06 @d9bbd20]）。
- **智能默认度量单位（`unit=days|count`）**：URL 显式传入则严格遵守；未传时，若当前迭代匹配类型的活跃工作项中至少有 1 项填了 `estimate_days` 则默认 `days`，否则自动回退 `count` 并展示引导提示，避免老项目无估分时图表全空（[2026-12-06 @d9bbd20]）。

## 估分插值与父子防重算不变量

- **整迭代不做日期裁剪**：`period = iteration` 下全额计入本迭代全部未归档工作项的完整 `estimate_days`（含延期、跨期或未排日期项），保证与燃尽图及既有 `get_iteration_member_stats` 100% 一致（[2026-12-06 @d9bbd20]）。
- **自然周期估分插值**（`src/server/reporting/interpolation.ts`，适用于 `week`、`month` 及 [团队人力与容量管理](./workload-and-capacity.md) 的 W1–W5 热力格）：对工作项 $(E, S, D)$ 与闭区间窗口 $[W_{\text{start}}, W_{\text{end}}]$：
  - **起止齐全（$S, D$ 均非空）**：取交集 $[O_{\text{start}}, O_{\text{end}}]$；若区间含工作日（周一至周五），按工作日占比 $E \times O_{\text{wd}} / T_{\text{wd}}$ 分摊；若任务全程在周末（$T_{\text{wd}} = 0$），退化为自然日占比 $E \times O_{\text{cal}} / T_{\text{cal}}$；
  - **单边日期（仅 $S$ 或仅 $D$）**：该日期落在窗口内即全额计入 $E$，否则为 `0`；
  - **未排日期（$S, D$ 均空）**：不计入周/月分摊人天，统一汇总至顶部「未排日期」警示条并支持一键下钻补填，绝不静默隐藏；
  - **未填人天（$E = \text{null}$）**：折算人天为 `0`；在 `iteration` 视图统计迭代内全部未填项，在 `week|month` 视图仅统计排期与当期窗口重叠的未填项，避免远期任务干扰当前周期预警（[2026-12-06 @d9bbd20]）。
- **父子叶优先防重算（`computeSuppressedParentIds`）**：
  - 必须在按周期、周格、状态或交付事件切片**之前**，基于完整活跃范围数据集一次性计算抑制集合：凡在当前活跃范围存在至少 1 条未归档子项的父项即标记 `suppressedByChildren = true`；子项全部已归档或在其他迭代时保留父项自身人天；
  - 被抑制父项不参与人天汇总、燃尽/交付人天与「未填人天 / 未排日期」预警，确保 $\sum \text{W1..W5} \equiv \text{本月合计}$ 且切换筛选不会让父项人天跳变；成员完成表的件数列仍逐条计数，下钻中对被抑制父项显式标注按子任务统计（[2026-12-06 @d9bbd20]）。

## 迭代燃尽、燃起与实际交付回放

- **零审计污染事件回放**（`src/server/reporting/burndown.ts`）：复用现有 `work_item_events`（不新增 `kind` 枚举，不污染 `/changes`）结合工作项当前 `estimate_days`，按 `(item_id, occurred_at ASC, id ASC)` 推进得到每日 `23:59:59.999` 快照，筛选当日位于目标迭代且未归档的工作项（`days` 口径同步应用当日活跃集合的父子抑制）（[2026-12-06 @d9bbd20]）。
- **曲线边界与理想燃尽线**：时间轴覆盖 `[iter.startsOn, iter.endsOn]`，实际剩余/累计完成/总范围仅绘至 `min(today, iter.endsOn)`；理想燃尽线仅在工作日（周一至周五）等步长递减至 `0`（周末持平；纯周末区间退化为自然日线性递减）（[2026-12-06 @d9bbd20]）。
- **当期实际交付（`deliveredDays` / `deliveredCount`）**：
  - 取工作项完整 `estimate_days`（不做插值，确保延期或未排期任务完成时正常计入产出）并沿用活跃范围父子去重；
  - 要求 `[periodStart, periodEnd + 1 day)` 内至少发生一次流转完成或新建即完成，且按 `item_id` 去重后核验其在周期结束时刻 `min(today, periodEnd) 23:59:59.999` 仍处于 `completed`、未归档且归属目标范围，过滤误点完成又重开的噪点（[2026-12-06 @d9bbd20]）。

## 项目统计看板、图表封装与变更记录

- **统计看板布局与口径**（`src/server/reporting/analytics.ts`、`src/ui/reporting/project-stats-dashboard.tsx`、`src/ui/reporting/stats-detail-panel.tsx`）：
  - 完整保留 URL 参数向后兼容（`scope`、`type`、`period`、`month`、`week`、`unit`、`a`、`filter`、`cursor`）；`scope=backlog` 保持「待办池不提供成员统计」提示卡并提供跳转 `/workload?projects=<projectId>` 的次要入口；
  - 计划、已完成和未完成反映排期范围内的当前状态。第四项为当期交付，逾期是未完成的子集。状态比例条的四个分段互斥，`started-normal`、`unstarted-normal` 排除逾期，原 `open` 仍含全部未完成。侧栏合计覆盖整组明细，切页不改变合计。1280 宽覆盖，1920 宽并排，Esc 先关闭任务再返回原页面。[2026-12-27] [项目统计](../../src/ui/reporting/project-stats-dashboard.tsx)
  - 按完成事件时的负责人归属交付，后续改派不改归属。交付人天按当前预估全额折算，估分变动会影响历史。跨月任务当月排 2 天、整项预估 6 天并在当月完成，则当月计划计 2，交付计 6。该数字衡量工作规模，不能推算实际工时或个人效率。[2026-12-27] [事件回放](../../src/server/reporting/burndown.ts)
  - 成员表支持 Shift 追加排序。查看跨项目负载时保留已选周或月及成员，整迭代默认跳转当月。单列投入分析默认收起，人天或件数模式下省略与单列重复的合计列。投入矩阵可按类型、优先级、当前项目启用的单选字段分列，未填写归入未分类。多选标签只能筛选，命中工作项只算一次。标签仅过滤矩阵，按当前值回看，修改会改变历史分布。占比以本行为分母，汇总行以全表为分母，无分母显示「—」。[2026-12-27] [投入矩阵](../../src/server/reporting/investment.ts)

> 演进：[2026-12-27] 用状态比例条、成员表内负载条和交叉矩阵替代重复的环形图与成员柱图。

- **按需 ECharts 封装**（`src/ui/charts/echarts-setup.ts`、`src/ui/charts/echart.tsx`、`src/ui/charts/chart-options.ts`）：仅注册 `LineChart` / `BarChart` / `PieChart` 与必要组件 + `SVGRenderer`，经 `loadEcharts` 懒加载、`ResizeObserver` 自适应，外层具 `role="img"` 与 `aria-label`（`@axe-core/playwright` 排除 `.chart-canvas`），支持 2× PNG 本地导出，色板统一对齐 `--ws-*` 令牌与 [网页配色规范](../../DESIGN.md)（[2026-12-06 @d9bbd20]、[2026-12-07 @a588fc8]）。
- **变更记录（`/projects/[projectId]/changes`）**：由 `src/server/reporting/changes.ts`、`src/server/reporting/queries.ts` 与 `src/ui/reporting/changes-filter-bar.tsx` 驱动，同时支持迭代与待办池，按本地时区筛选日期区间、工作项类型与变更类别（`created | completed | reopened | moved_in | moved_out | created_completed`），展示条件内汇总与游标分页事件明细（精确时间 `mode="exact"`，见 `src/ui/reporting/local-time.tsx`）（[2026-12-01 @f5c33e3]、[2026-12-07 @a588fc8]、[2026-12-13 @34d1193]）。
- **只读接口与查询性能**：单项目分析端点 `GET /api/v1/projects/:projectId/iterations/:iterationId/analytics` 与 `member-stats` 严格遵循 [领域模型、权限边界与只读契约](./domain-and-permissions.md) 脱敏白名单；`getIterationAnalytics` 通过 `src/server/reporting/workload-cache.ts` 的 `buildIterationWaveQueryPlan` 与 `loadProjectCapacityResolver` 将 Wave 1 事件与容量扫描收紧至目标周期边界，受 SQL 次数预算 `<= 10` 保护（[2026-12-06 @d9bbd20]、[2026-12-08 @d7d9ca4]）。

> 演进：[2026-12-07 @a588fc8] 统计页与变更页重复的 URL 拼接和日期步进已收敛到 `nuqs`（`src/ui/workspace/query-parsers.ts`）与 `date-fns`（`src/ui/date/date-utils.ts`）；[2026-12-13 @34d1193] V2 桌面改版接入统一窄侧栏导航并 100% 保留原有统计、导出与变更能力，不再维护 `390×844` 手机视口。
