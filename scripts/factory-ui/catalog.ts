const catalog = {
  applied: { title: '应用列顺序', region: '项目表格', expected: '应用后表头和数据行的「项目」均紧跟「标题」。' },
  hidden: { title: '隐藏编号', region: '项目表格', expected: '隐藏「编号」后表格不显示编号列。' },
  pinned: { title: '冻结标题', region: '项目表格', expected: '水平滚动后标题表头和标题单元格仍固定在左侧。' },
  columns: {
    title: '重开列设置',
    region: '列设置',
    expected: '重开列设置，列清单顺序与表格一致，编号可恢复显示，冻结标题已勾选。',
  },
  'board-return': {
    title: '看板往返',
    region: '项目表格',
    expected: '看板往返后「项目」仍紧跟冻结的「标题」，编号仍隐藏。',
  },
  'library-return': {
    title: '项目库返回',
    region: '项目表格',
    expected: '项目库标题重进后「项目」仍紧跟冻结的「标题」，编号仍隐藏。',
  },
  'shortcut-return': {
    title: '快捷入口返回',
    region: '项目表格',
    expected: '项目库表格快捷入口重进后「项目」仍紧跟冻结的「标题」，编号仍隐藏。',
  },
  'project-return': {
    title: '跨项目返回',
    region: '项目表格',
    expected: '跨项目返回后「项目」仍紧跟冻结的「标题」，编号仍隐藏。',
  },
  'bare-refresh': {
    title: '裸地址刷新',
    region: '项目表格',
    expected: '无配置地址刷新后「项目」仍紧跟冻结的「标题」，编号仍隐藏。',
  },
  discard: { title: '放弃草稿', region: '列设置', expected: '关闭未应用草稿再打开，面板仍显示上次应用的设置。' },
  'width-only': {
    title: '仅恢复列宽',
    region: '项目表格',
    expected: '仅有旧列宽时，默认顺序下标题、状态和自定义列保留手调宽度。',
  },
  'layout-only': {
    title: '仅恢复布局',
    region: '项目表格',
    expected: '仅有新布局时，按保存顺序显示各列，标题宽度自适应。',
  },
  combined: {
    title: '同时恢复布局与列宽',
    region: '项目表格',
    expected: '普通硬刷新后，恢复的标题、项目和状态列按手调宽度与数据行逐列对齐。',
  },
  pending: {
    title: '脚本挂起',
    region: '项目表格',
    expected: '客户端脚本挂起时，项目页头和工具栏可见，表格区域没有默认列或整页遮罩。',
  },
  delayed: {
    title: '放行脚本',
    region: '项目表格',
    expected: '脚本恢复后，手调列宽与保存列序同时呈现，表头和数据行列线对齐。',
  },
  reset: { title: '重置列宽', region: '项目表格', expected: '重置后各列回到默认宽度，原列序、显隐和冻结状态保留。' },
  'shared-width': {
    title: '跨项目复用列宽',
    region: '项目表格',
    expected: '其他项目复用内置列宽，同名不同 ID 的自定义列使用自身宽度。',
  },
  'user-b': { title: '切换账号', region: '项目表格', expected: '同一浏览器换账号后，同一项目展示该账号自己的列序。' },
  'user-a': { title: '切回原账号', region: '项目表格', expected: '切回原账号后恢复原账号的列序和冻结状态。' },
  'project-b': { title: '切换项目', region: '项目表格', expected: '同一用户进入另一项目时展示该项目独立保存的布局。' },
  override: {
    title: '显式配置优先',
    region: '项目表格',
    expected: '有效显式配置覆盖本地偏好和选中视图，表格只显示指定列。',
  },
  personal: { title: '个人视图', region: '项目表格', expected: '打开个人视图后展示个人视图保存的列。' },
  team: { title: '团队视图', region: '项目表格', expected: '打开团队视图后展示团队视图保存的列。' },
  'missing-view': { title: '视图不可用', region: '项目表格', expected: '不可用视图显示提示并回到项目默认列。' },
  'bad-config': { title: '配置无效', region: '项目表格', expected: '无效配置显示提示并恢复本地默认布局。' },
  filtered: { title: '筛选', region: '项目表格', expected: '筛选后仅显示匹配行，列布局保持不变。' },
  grouped: {
    title: '分组',
    region: '项目表格',
    expected: '各展开分组的表头和组内数据行沿用恢复后的列顺序和手调列宽。',
  },
  sorted: { title: '多列排序', region: '项目表格', expected: '排序方向和多列排序序号与行顺序一致，列布局不变。' },
  renamed: { title: '字段改名', region: '项目表格', expected: '字段改名后新名称出现在原列位置。' },
  removed: { title: '停用字段', region: '项目表格', expected: '停用或删除字段后不再显示对应列。' },
  added: { title: '新增字段', region: '项目表格', expected: '新增默认展示字段追加到末尾，已隐藏字段不重新出现。' },
  empty: { title: '默认布局', region: '项目表格', expected: '无存储偏好时显示项目默认列及自适应标题。' },
  'bad-layout': { title: '布局损坏', region: '项目表格', expected: '布局损坏时回到默认列序，仍采用有效手调列宽。' },
  'bad-width': { title: '宽度损坏', region: '项目表格', expected: '宽度损坏时仍按保存列序显示，宽度回退。' },
  denied: { title: '存储受限', region: '项目表格', expected: '存储不可访问时默认表格仍能正常显示和操作。' },
  quota: { title: '存储写满', region: '项目表格', expected: '存储写满时仍可在当前页面应用新布局。' },
  'desktop-small': {
    title: '小屏桌面',
    region: '项目表格',
    expected: '1280×800 下工具栏和表格无遮挡，横向滚动限于表格区域。',
  },
  'desktop-large': {
    title: '大屏桌面',
    region: '项目表格',
    expected: '1920×1080 下工具栏和表格完整可见，列线对齐且页面无横向溢出。',
  },
  'board-filter': { title: '看板筛选', region: '项目看板', expected: '看板应用共享筛选后显示对应卡片及筛选标记。' },
  'timeline-filter': {
    title: '时间线筛选',
    region: '项目时间线',
    expected: '时间线应用共享筛选后显示对应工作项及筛选标记。',
  },
  bulk: { title: '批量选中', region: '项目表格', expected: '选中多行后显示批量操作栏，已恢复的表头和数据行仍对齐。' },
} as const;

type ItemId = keyof typeof catalog;
export type ScenarioId = ItemId | 'applied-hidden';

export function matchItem({ id, expected }: { id: string; expected: string }): ItemId | undefined {
  if (!Object.hasOwn(catalog, id)) return;
  const key = id as ItemId;
  return catalog[key].expected === expected ? key : undefined;
}

export function scenarioId(id: string): ScenarioId {
  if (id === 'applied-hidden' || Object.hasOwn(catalog, id)) return id as ScenarioId;
  throw Error('未知场景');
}

export function describeScene(id: ScenarioId) {
  if (id === 'applied-hidden') return { title: '应用列顺序并隐藏编号', region: '项目表格' };
  return catalog[id];
}
