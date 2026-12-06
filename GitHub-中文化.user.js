// ==UserScript==
// @name         GitHub 中文化 · 界面翻译
// @name:en      GitHub Chinese UI
// @namespace    https://github.com/cddd-yin/github-zh
// @version      1.6.2
// @homepageURL  https://github.com/cddd-yin/github-zh
// @supportURL   https://github.com/cddd-yin/github-zh/issues
// @updateURL    https://raw.githubusercontent.com/cddd-yin/github-zh/main/GitHub-%E4%B8%AD%E6%96%87%E5%8C%96.user.js
// @downloadURL  https://raw.githubusercontent.com/cddd-yin/github-zh/main/GitHub-%E4%B8%AD%E6%96%87%E5%8C%96.user.js
// @description  只翻译 GitHub 界面词汇与提示，不碰代码、文件名、议题正文和用户名，比浏览器整页机翻干净得多。
// @author       yang
// @match        https://github.com/*
// @match        https://gist.github.com/*
// @icon         https://github.githubassets.com/favicons/favicon.svg
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @noframes
// ==/UserScript==

/* =========================================================================
 * GitHub 中文化（界面翻译）
 * 设计原则：
 *   1. 只翻译「整个文本节点恰好是界面词汇」的情况，避免误伤用户内容；
 *   2. 代码、文件名、README、Issue 正文、用户名所在区域直接跳过；
 *   3. 支持 GitHub 的 Turbo/PJAX 无刷新导航（MutationObserver 增量翻译）；
 *   4. 油猴菜单可随时开关，关闭时还原成英文。
 *
 * 更新记录：
 *   v1.6.2  词库再扩 67 条覆盖 Actions 作业/日志/构建产物/部署环境、
 *           Discussions 问答与 Gist/Releases 界面；新增作业完成数、
 *           构建产物、回复/赞同/修订版本计数等动态句式。
 *   v1.6.1  新增 PR 合并说明（wants to merge / merged N commits into ... from ...）、
 *           检查项计数（checks passed / failed / failing, successful / in progress / skipped）、
 *           Released/Updated/Created/Merged/Closed on <日期> 与 Open/Closed/Draft/watching 动态句式。
 *   v1.6.0  词库再扩 108 条覆盖 2025-2026 新界面：Copilot / Models /
 *           Agent 会话、Sub-issues（子议题）与关联关系、PR 合并队列与
 *           自动合并、Rulesets / 供应链安全 / 代码质量、文件操作与仓库设置；
 *           新增子议题进度、审阅状态、开启/关闭统计等动态句式；
 *           新增 Alt+Shift+Z 快捷键随时切换中英文（编辑框内自动忽略）。
 *   v1.5.0  动态属性即时翻译；安全还原页面最新状态；修复节点移出跳过区域后
 *           漏翻、Shadow DOM 正文误翻；合并重叠增量扫描，避免重复遍历。
 *   v1.4.0  词库再扩 120+ 条并新增句法与属性规则：动作（Actions）页
 *           （Workflow / Event / Actor / 运行时长 / 工作流运行计数）、
 *           议题与 PR 列表（全部/搜索/各类「按…筛选」、排序、分页、
 *           Assigned to me 等）、发行版页（跳转、Assets、released this、
 *           Tag、签名校验）、全站页脚与站点地图（平台/功能/资源/公司/社交
 *           等栏目与社交媒体链接）；新增「on <日期>」「<月 日, 年, 时:分 时区>」
 *           日期句、运行时长（3m 40s → 3 分 40 秒）、评论计数与检查通过计数；
 *           同步扩充单元断言。
 *   v1.3.1  修复登录态空状态提示（You don't have any public repositories yet. /
 *           You don't have any activity yet for this period. 等）。
 *   v1.3.0  个人主页专项：补齐主页词汇（屏蔽 / 热门仓库 / 贡献图 / 活动概览 /
 *           页脚等）；月份、星期与中文日期（贡献图坐标、悬停提示、活动时间）；
 *           活动列表句式（在 N 个仓库中创建了 M 个提交 等）；支持 Shadow DOM，
 *           翻译 <relative-time> 组件内的「N 小时前 / 昨天」（仓库列表、动态
 *           时间等）；补仓库页词条（+ N releases、Sponsor this project 等）；
 *           修复「1 contribution in the last year」等单数形式不命中的问题。
 *   v1.2.0  补充词库（智能体 / 安全与质量 / 代码审查 等）与动态句式（相对时间、
 *           归档提示、关注 / 贡献计数等）；加载后分阶段补扫 + 聚焦 / 可见性补扫，
 *           减少个别标签偶发回退英文的情况。
 *   v1.1.0  修复输入框 placeholder 未翻译的问题（表单控件自身放行）；
 *           补充词库；新增 tests/ 自动化测试；接入 GitHub 仓库更新地址。
 * ========================================================================= */

(function () {
  'use strict';

  const SCRIPT_NAME = 'GitHub 中文化';

  /* ==================== 0. 状态存储 ==================== */

  const store = {
    get(key, fallback) {
      try {
        if (typeof GM_getValue === 'function') return GM_getValue(key, fallback);
        const raw = localStorage.getItem('ghzh:' + key);
        return raw == null ? fallback : JSON.parse(raw);
      } catch (_) {
        return fallback;
      }
    },
    set(key, value) {
      try {
        if (typeof GM_setValue === 'function') GM_setValue(key, value);
        else localStorage.setItem('ghzh:' + key, JSON.stringify(value));
      } catch (_) {
        /* 忽略存储失败 */
      }
    },
  };

  let enabled = store.get('enabled', true) !== false;

  /* ==================== 1. 词库 ====================
   * 键为英文界面文字，值为中文翻译。
   * 匹配为「整段文本忽略大小写、忽略首尾空白」的精确匹配，不做句中替换，
   * 因此可以放心写在界面词汇上，不会像整页机翻一样命中代码和正文。
   * --------------------------------------------------------- */

  const DICT = {
    /* ---------- 顶部导航 ---------- */
    'skip to content': '跳到内容',
    'skip to main content': '跳到主要内容',
    'search or jump to...': '搜索或跳转…',
    'type / to search': '输入 / 搜索',
    'search github': '搜索 GitHub',
    'pull requests': '拉取请求',
    'issues': '议题',
    'marketplace': '市场',
    'explore': '探索',
    'notifications': '通知',
    'discussions': '讨论',
    'sponsors': '赞助者',
    'settings': '设置',
    'home': '首页',
    'dashboard': '仪表板',
    'trending': '热门',
    'collections': '集合',
    'topics': '主题',
    'events': '事件',
    'gists': 'Gist',
    'search': '搜索',
    'help': '帮助',
    'upgrade': '升级',
    'feature preview': '功能预览',
    'keyboard shortcuts': '键盘快捷键',
    'command palette': '命令面板',
    'overview': '概览',
    'repositories': '仓库',

    /* ---------- 账户菜单 / 登录 ---------- */
    'signed in as': '已登录为',
    'set status': '设置状态',
    'your profile': '你的个人资料',
    'your repositories': '你的仓库',
    'your projects': '你的项目',
    'your stars': '你的星标',
    'your gists': '你的 Gist',
    'your organizations': '你的组织',
    'your enterprises': '你的企业',
    'your account': '你的账户',
    'new repository': '新建仓库',
    'import repository': '导入仓库',
    'new organization': '新建组织',
    'new project': '新建项目',
    'new gist': '新建 Gist',
    'create new...': '新建…',
    'sign in': '登录',
    'sign up': '注册',
    'sign out': '退出登录',
    'sign in to github': '登录 GitHub',
    'sign in to your account': '登录你的账户',
    'create an account': '创建账户',
    'username or email address': '用户名或邮箱地址',
    'password': '密码',
    'forgot password?': '忘记密码？',
    'new to github?': '初次使用 GitHub？',
    'already have an account?': '已有账户？',

    /* ---------- 仓库页签 / 侧栏 ---------- */
    'code': '代码',
    'projects': '项目',
    'wiki': '维基',
    'security': '安全性',
    'insights': '洞察',
    'actions': '操作',
    'about': '关于',
    'license': '许可证',
    'view license': '查看许可证',
    'activity': '动态',
    'custom properties': '自定义属性',
    'report repository': '举报仓库',
    'releases': '发行版',
    'packages': '软件包',
    'used by': '使用者',
    'contributors': '贡献者',
    'languages': '语言',
    'stars': '星标',
    'forks': '复刻',
    'watchers': '关注者',
    'public': '公开',
    'private': '私有',
    'template': '模板',
    'archived': '已归档',
    'public archive': '公开归档',
    'fork': '复刻',
    'star': '星标',
    'starred': '已星标',
    'unstar': '取消星标',
    'watch': '关注',
    'unwatch': '取消关注',
    'sponsor': '赞助',
    'pin': '置顶',
    'unpin': '取消置顶',
    'pinned': '置顶',
    'edit pinned repository': '编辑置顶仓库',
    'customize your pins': '自定义置顶项',
    'no releases published': '尚未发布任何发行版',
    'create a new release': '创建新发行版',
    'new release': '新建发行版',
    'draft a new release': '起草新发行版',
    'publish release': '发布发行版',
    'generate release notes': '生成发行说明',
    'no packages published': '尚未发布任何软件包',
    'publish your first package': '发布你的第一个软件包',
    'report abuse': '举报滥用',

    /* ---------- 仓库按钮的悬停提示 ---------- */
    'star this repository': '星标本仓库',
    'unstar this repository': '取消星标本仓库',
    'watch this repository': '关注此仓库',
    'unwatch this repository': '取消关注此仓库',
    'fork your own copy of this repository': '复刻此仓库到你自己的账户',
    'toggle navigation': '切换导航',
    'open global navigation menu': '打开全局导航菜单',
    'open user navigation menu': '打开用户导航菜单',
    'browse the repository at this point in the history': '浏览此时间点的仓库',
    'open commit details': '打开提交详情',

    /* ---------- 文件浏览 / 提交 ---------- */
    'go to file': '转到文件',
    'add file': '添加文件',
    'create new file': '新建文件',
    'upload files': '上传文件',
    'find file': '查找文件',
    'latest commit': '最新提交',
    'commit history': '提交历史',
    'history': '历史',
    'commits': '提交',
    'commit': '提交',
    'raw': '原始文件',
    'blame': '追溯',
    'copy path': '复制路径',
    'copy permalink': '复制永久链接',
    'copy link': '复制链接',
    'edit this file': '编辑此文件',
    'delete this file': '删除此文件',
    'download zip': '下载 ZIP',
    'set up in desktop': '在桌面端设置',
    'open with github desktop': '使用 GitHub Desktop 打开',
    'open in github.dev': '在 github.dev 中打开',
    'browse files': '浏览文件',
    'parent': '父级',
    'parents': '父级',
    'author': '作者',
    'committer': '提交者',
    'verified': '已验证',
    'branches': '分支',
    'tags': '标签',
    'switch branches/tags': '切换分支/标签',
    'find or create a branch...': '查找或创建分支…',
    'view all branches': '查看所有分支',
    'view all tags': '查看所有标签',
    'active branches': '活跃分支',
    'stale branches': '陈旧分支',
    'all branches': '所有分支',
    'your branches': '你的分支',
    'yours': '你的',
    'default branch': '默认分支',
    'default': '默认',
    'compare': '比较',
    'clone': '克隆',

    /* ---------- 议题 / 拉取请求 ---------- */
    'new issue': '新建议题',
    'new pull request': '新建拉取请求',
    'new discussion': '新建讨论',
    'issue': '议题',
    'pull request': '拉取请求',
    'discussion': '讨论',
    'labels': '标签',
    'milestones': '里程碑',
    'assignees': '受理人',
    'reviewers': '审查者',
    'assignee': '受理人',
    'reviewer': '审查者',
    'label': '标签',
    'milestone': '里程碑',
    'participants': '参与者',
    'no one assigned': '未分配',
    'no description provided': '未提供说明',
    'no reviews': '暂无审查',
    'no labels': '暂无标签',
    'no milestone': '暂无里程碑',
    'no projects': '暂无项目',
    'review required': '需要审查',
    'approved': '已批准',
    'changes requested': '请求更改',
    'commented': '已评论',
    'dismissed': '已忽略',
    'pending': '待处理',
    'viewed': '已查看',
    'add your review': '添加你的审查',
    'submit review': '提交审查',
    'review changes': '审查更改',
    'approve': '批准',
    'request changes': '请求更改',
    'comment': '评论',
    'comments': '评论',
    'conversation': '对话',
    'files changed': '文件变更',
    'checks': '检查',
    'merged': '已合并',
    'closed': '已关闭',
    'draft': '草稿',
    'merge': '合并',
    'merge pull request': '合并拉取请求',
    'squash and merge': '压缩合并',
    'rebase and merge': '变基并合并',
    'confirm merge': '确认合并',
    'delete branch': '删除分支',
    'restore branch': '恢复分支',
    'revert': '还原',
    'close issue': '关闭议题',
    'close with comment': '评论并关闭',
    'reopen issue': '重新打开议题',
    'reopen pull request': '重新打开拉取请求',
    'reopen': '重新打开',
    'comment on this issue': '在此议题上评论',
    'add a comment': '添加评论',
    'leave a comment': '发表评论',
    'subscribe': '订阅',
    'unsubscribe': '取消订阅',
    'lock conversation': '锁定对话',
    'unlock conversation': '解锁对话',
    'delete issue': '删除议题',
    'transfer issue': '转移议题',
    'edit comment': '编辑评论',
    'delete comment': '删除评论',
    'pin comment': '置顶评论',
    'unpin comment': '取消置顶评论',
    'quote reply': '引用回复',
    'reply': '回复',
    'report content': '举报内容',
    'show resolved': '显示已解决',
    'hide resolved': '隐藏已解决',
    'resolve conversation': '解决对话',
    'unresolve conversation': '取消解决对话',
    'resolved': '已解决',
    'outdated': '已过时',
    'expand all': '全部展开',
    'collapse all': '全部折叠',
    'hide whitespace': '隐藏空白',
    'split': '拆分',
    'unified': '统一',
    'welcome to issues!': '欢迎使用议题！',
    'welcome to pull requests!': '欢迎使用拉取请求！',
    'welcome to discussions!': '欢迎使用讨论！',
    'issues are used to track todos, bugs, feature requests, and more.': '议题用于跟踪待办事项、缺陷、功能请求等。',
    'search all issues': '搜索所有议题',
    'search all pull requests': '搜索所有拉取请求',
    'no results matched your search.': '没有匹配的搜索结果。',
    'create your first issue': '创建你的第一个议题',
    'create pull request': '创建拉取请求',
    'compare & pull request': '比较并创建拉取请求',
    'update branch': '更新分支',
    'this branch has conflicts that must be resolved': '此分支存在必须解决的冲突',
    'merging can be performed automatically.': '可以自动完成合并。',

    /* ---------- 通知 ---------- */
    'all': '全部',
    'unread': '未读',
    'participating': '参与中',
    'done': '已完成',
    'saved': '已保存',
    'inbox': '收件箱',
    'mark as read': '标记为已读',
    'mark as done': '标记为已完成',
    'mark all as read': '全部标记为已读',
    'filter notifications': '筛选通知',
    'clear filters': '清除筛选',
    'you have no unread notifications': '你没有未读通知',

    /* ---------- 设置 / 个人资料 ---------- */
    'account': '账户',
    'appearance': '外观',
    'accessibility': '无障碍',
    'billing and plans': '账单和套餐',
    'emails': '电子邮件',
    'password and authentication': '密码和身份验证',
    'sessions': '会话',
    'ssh and gpg keys': 'SSH 和 GPG 密钥',
    'developer settings': '开发者设置',
    'personal access tokens': '个人访问令牌',
    'danger zone': '危险区域',
    'delete this repository': '删除此仓库',
    'change repository visibility': '更改仓库可见性',
    'change visibility': '更改可见性',
    'transfer ownership': '转移所有权',
    'archive this repository': '归档此仓库',
    'theme': '主题',
    'light': '浅色',
    'dark': '深色',
    'system': '跟随系统',
    'language': '语言',
    'profile': '个人资料',
    'public profile': '公开个人资料',
    'avatar': '头像',
    'bio': '个人简介',
    'website': '网站',
    'location': '位置',
    'company': '公司',
    'social accounts': '社交账户',
    'contributions': '贡献',
    'contribution activity': '贡献活动',
    'follow': '关注',
    'unfollow': '取消关注',
    'followers': '关注者',
    'following': '正在关注',
    'block or report': '屏蔽或举报',
    'achievements': '成就',
    'highlights': '亮点',
    'organizations': '组织',
    'people': '用户',
    'users': '用户',
    'teams': '团队',
    'enterprises': '企业',
    'collaborators': '协作者',
    'manage access': '管理访问权限',
    'webhooks': 'Webhook',
    'deploy keys': '部署密钥',
    'secrets and variables': '机密和变量',
    'environments': '环境',
    'deployments': '部署',

    /* ---------- Actions ---------- */
    'workflows': '工作流',
    'all workflows': '所有工作流',
    'runs': '运行',
    'jobs': '作业',
    'steps': '步骤',
    'summary': '摘要',
    'artifacts': '构件',
    'logs': '日志',
    'duration': '持续时间',
    'status': '状态',
    'success': '成功',
    'failed': '失败',
    'failure': '失败',
    'skipped': '已跳过',
    'cancelled': '已取消',
    'canceled': '已取消',
    'queued': '排队中',
    'in progress': '进行中',
    'started': '已开始',
    'completed': '已完成',
    'run workflow': '运行工作流',
    're-run all jobs': '重新运行所有作业',
    're-run failed jobs': '重新运行失败的作业',
    'cancel workflow': '取消工作流',

    /* ---------- 搜索 ---------- */
    'advanced search': '高级搜索',
    'search syntax tips': '搜索语法提示',
    'sort by': '排序方式',
    'newest': '最新',
    'oldest': '最早',
    'recently updated': '最近更新',
    'least recently updated': '最久未更新',
    'most stars': '星标最多',
    'most forks': '复刻最多',
    'best match': '最佳匹配',
    'most commented': '评论最多',
    'fewest comments': '评论最少',
    'most reactions': '反应最多',
    'last updated': '最近更新',

    /* ---------- 通用按钮 / 提示 ---------- */
    'loading': '加载中…',
    'processing': '处理中',
    'retry': '重试',
    'reload': '重新加载',
    'refresh': '刷新',
    'close': '关闭',
    'open': '打开',
    'cancel': '取消',
    'save': '保存',
    'save changes': '保存更改',
    'update': '更新',
    'create': '创建',
    'add': '添加',
    'remove': '移除',
    'edit': '编辑',
    'delete': '删除',
    'rename': '重命名',
    'copy': '复制',
    'copied!': '已复制！',
    'download': '下载',
    'upload': '上传',
    'import': '导入',
    'export': '导出',
    'confirm': '确认',
    'submit': '提交',
    'apply': '应用',
    'reset': '重置',
    'clear': '清除',
    'filter': '筛选',
    'filters': '筛选器',
    'sort': '排序',
    'ascending': '升序',
    'descending': '降序',
    'more': '更多',
    'options': '选项',
    'enable': '启用',
    'disable': '禁用',
    'enabled': '已启用',
    'disabled': '已禁用',
    'dismiss': '忽略',
    'got it': '知道了',
    'learn more': '了解更多',
    'read more': '阅读更多',
    'see more': '查看更多',
    'see all': '查看全部',
    'view all': '查看全部',
    'show more': '显示更多',
    'show less': '显示更少',
    'load more': '加载更多',
    'preview': '预览',
    'write': '编写',
    'title': '标题',
    'description': '描述',
    'name': '名称',
    'email': '电子邮件',
    'yes': '是',
    'no': '否',
    'ok': '确定',
    'okay': '好的',
    'back': '返回',
    'next': '下一页',
    'previous': '上一页',
    'or': '或',
    'select': '选择',
    'choose': '选择',
    'something went wrong.': '出错了。',
    'page not found': '页面未找到',

    /* ---------- 页脚 ---------- */
    'terms': '条款',
    'privacy': '隐私',
    'privacy policy': '隐私政策',
    'docs': '文档',
    'documentation': '文档',
    'support': '支持',
    'pricing': '价格',
    'blog': '博客',
    'contact github': '联系 GitHub',
    'manage cookies': '管理 Cookie',

    /* ---------- v1.2.0 补充 ---------- */
    'agents': '智能体',
    'security and quality': '安全与质量',
    'branch': '分支',
    'contributor': '贡献者',
    'watching': '关注',
    'codespaces': '代码空间',
    'code review': '代码审查',
    'code scanning': '代码扫描',
    'applications': '应用',
    'authentication': '身份验证',
    'billing': '账单',
    'copy raw file': '复制原始文件',
    'download raw file': '下载原始文件',
    'outline': '大纲',
    'edit file': '编辑文件',
    'view commit details': '查看提交详情',
    'ready for review': '可审查',
    'convert to draft': '转为草稿',
    'linked pull requests': '关联的拉取请求',
    'development': '开发',
    'get started': '开始使用',
    'quick setup': '快速设置',
    'yesterday': '昨天',
    'last week': '上周',
    'last month': '上个月',

    /* ---------- v1.3.0：个人主页 ---------- */
    'navigation menu': '导航菜单',
    'open navigation menu': '打开导航菜单',
    'close navigation menu': '关闭导航菜单',
    'search or jump to, type / to search': '搜索或跳转，输入 / 搜索',
    'user profile': '用户资料',
    'global': '全局',
    'homepage': '主页',
    'github homepage': 'GitHub 主页',
    'external link': '外部链接',
    'edit profile': '编辑个人资料',
    'block or report user': '屏蔽或举报用户',
    'block user': '屏蔽用户',
    'follows you': '关注了你',
    'popular repositories': '热门仓库',
    'readme': '自述文件',
    'contribution graph': '贡献图',
    'day of week': '星期',
    'learn how we count contributions': '了解贡献的统计方式',
    'contribution settings': '贡献设置',
    'activity overview': '动态概览',
    'contributed to': '贡献于',
    'show more activity': '显示更多动态',
    'less': '少',
    'no contributions.': '无贡献。',
    'no contributions': '无贡献',
    'low contributions.': '较少贡献。',
    'medium-low contributions.': '中低贡献。',
    'medium-high contributions.': '中高贡献。',
    'high contributions.': '高贡献。',
    'collapse': '折叠',
    'expand': '展开',
    'profile picture': '头像',
    'public email': '公开邮箱',
    'url': '网址',
    'available for hire': '可雇佣',
    'update profile': '更新个人资料',
    'delete account': '删除账户',
    'contributions & activity': '贡献与动态',

    /* ---------- v1.3.0：月份 / 星期 ---------- */
    'january': '1月',
    'february': '2月',
    'march': '3月',
    'april': '4月',
    'may': '5月',
    'june': '6月',
    'july': '7月',
    'august': '8月',
    'september': '9月',
    'october': '10月',
    'november': '11月',
    'december': '12月',
    'jan': '1月',
    'feb': '2月',
    'mar': '3月',
    'apr': '4月',
    'jun': '6月',
    'jul': '7月',
    'aug': '8月',
    'sep': '9月',
    'sept': '9月',
    'oct': '10月',
    'nov': '11月',
    'dec': '12月',
    'sunday': '周日',
    'monday': '周一',
    'tuesday': '周二',
    'wednesday': '周三',
    'thursday': '周四',
    'friday': '周五',
    'saturday': '周六',
    'sun': '周日',
    'mon': '周一',
    'tue': '周二',
    'tues': '周二',
    'wed': '周三',
    'thu': '周四',
    'thur': '周四',
    'thurs': '周四',
    'fri': '周五',
    'sat': '周六',

    /* ---------- v1.3.0：屏蔽 / 举报对话框 ---------- */
    'prevent this user from interacting with your repositories and sending you notifications.': '阻止此用户与你的仓库互动并向你发送通知。',
    'learn more about': '了解更多关于',
    'blocking users': '屏蔽用户',
    'you must be logged in to block users.': '你必须登录后才能屏蔽用户。',
    'close all issues, pull requests, and discussions opened by this user': '关闭此用户发起的所有议题、拉取请求和讨论',
    'content in all repositories owned by your account will be closed.': '你账户拥有的所有仓库中的相关内容都将被关闭。',
    'add an optional note': '添加可选备注',
    'contact github support about this user\'s behavior.': '就此用户的行为联系 GitHub 支持。',
    'reporting abuse': '举报滥用行为',

    /* ---------- v1.3.0：页脚 / 错误 / 会话提示 ---------- */
    'footer': '页脚',
    'footer navigation': '页脚导航',
    'community': '社区',
    'contact': '联系',
    'do not share my personal information': '请勿共享我的个人信息',
    'uh oh!': '哎呀！',
    'there was an error while loading.': '加载时出错了。',
    'please reload this page': '请重新加载此页面',
    'dismiss error': '关闭错误提示',
    'dismiss alert': '忽略此提示',
    'something went wrong, please refresh the page to try again.': '出错了，请刷新页面重试。',
    'if the problem persists, check the': '如果问题持续存在，请查看',
    'github status page': 'GitHub 状态页',
    'contact support': '联系支持',
    'you signed in with another tab or window.': '你在另一个标签页或窗口中登录了。',
    'to refresh your session.': '请刷新你的会话。',
    'you signed out in another tab or window.': '你在另一个标签页或窗口中退出了登录。',
    'you switched accounts on another tab or window.': '你在另一个标签页或窗口中切换了账户。',
    'you can\'t perform that action at this time.': '你目前无法执行此操作。',

    /* ---------- v1.3.0：仓库页 / 文件列表补充 ---------- */
    'folders and files': '文件夹与文件',
    'last commit message': '最近提交信息',
    'last commit date': '最近提交日期',
    'view all files': '查看所有文件',
    'repository files navigation': '仓库文件导航',
    'repository files': '仓库文件',
    'repository': '仓库',
    'code of conduct': '行为准则',
    'contributing': '贡献指南',
    'latest': '最新',
    'sponsor this project': '赞助此项目',
    'learn more about github sponsors': '了解 GitHub 赞助者',
    'view commit history for this file.': '查看此文件的提交历史。',
    'this path skips through empty directories': '此路径会跳过空目录',
    'you must be signed in to change notification settings': '你必须登录才能更改通知设置',
    'you must be signed in to star a repository': '你必须登录才能星标仓库',

    /* ---------- v1.4.0：仓库 / 文件 / 操作 ---------- */
    'go to branches page': '转到分支页面',
    'go to tags page': '转到标签页面',
    'not available': '不可用',
    'loading content...': '正在加载内容…',
    'commit message': '提交信息',
    'workflow': '工作流',
    'event': '事件',
    'actor': '执行者',
    'showing runs from all workflows': '显示所有工作流的运行',
    'show options': '显示选项',
    'run duration': '运行时长',
    'actions workflows': '操作工作流',
    'bot': '机器人',
    'scheduled': '定时',
    'synchronize by': '由以下用户同步',
    'labeled by': '由以下用户添加标签',
    'change the type filter': '更改类型筛选',
    'state': '状态',
    'pagination': '分页',
    'previous page': '上一页',
    'next page': '下一页',

    /* ---------- v1.4.0：议题 / 拉取请求列表 ---------- */
    'all issues': '所有议题',
    'all pull requests': '所有拉取请求',
    'search issues': '搜索议题',
    'search pull requests': '搜索拉取请求',
    'filter by author': '按作者筛选',
    'filter by label': '按标签筛选',
    'filter by labels': '按标签筛选',
    'filter by projects': '按项目筛选',
    'filter by milestone': '按里程碑筛选',
    'filter by milestones': '按里程碑筛选',
    'filter by assignee': '按受理人筛选',
    'filter by review': '按审查筛选',
    'filter by reviews': '按审查筛选',
    'assigned to me': '分配给我',
    'created by me': '由我创建',
    'mentioned': '提及我的',
    'recent activity': '最近动态',
    'opened': '已开启',
    'issue filters': '议题筛选',
    'pull request filters': '拉取请求筛选',
    'issue list controls': '议题列表控件',
    'issues display density': '议题显示密度',
    'pull requests display density': '拉取请求显示密度',
    'issues sidebar navigation': '议题侧边栏导航',
    'pinned views': '固定视图',
    'suggestions': '建议',
    'feedback': '反馈',
    'open pull request': '打开的拉取请求',
    'draft pull request': '草稿拉取请求',
    'member': '成员',

    /* ---------- v1.4.0：发行版 ---------- */
    'jump to release': '跳转到发行版',
    'released this': '发布了此版本',
    'assets': '资源',
    'tag': '标签',
    'verified commit signature': '已验证的提交签名',
    'releases and tags': '发行版与标签',
    'release list navigation': '发行版列表导航',
    'release list pagination': '发行版列表分页',

    /* ---------- v1.4.0：页脚 / 站点地图 ---------- */
    'find code, projects, and people on github:': '在 GitHub 上查找代码、项目和用户：',
    'github status': 'GitHub 状态',
    'the developer newsletter': '开发者通讯',
    'get tips, technical guides, and best practices. twice a month. right in your inbox.': '每月两期，直接在收件箱中获取技巧、技术指南与最佳实践。',
    'site-wide links': '站点链接',
    'legal and resource links': '法律与资源链接',
    "github's social media links": 'GitHub 社交媒体链接',
    'go to github homepage': '转到 GitHub 主页',
    'english': '英语',
    'english - select language': '英语 - 选择语言',
    'platform': '平台',
    'features': '功能',
    'enterprise': '企业',
    'team': '团队',
    'resources': '资源',
    'roadmap': '路线图',
    'compare github': '对比 GitHub',
    'ecosystem': '生态',
    'developer api': '开发者 API',
    'partners': '合作伙伴',
    'education': '教育',
    'github mobile': 'GitHub 移动版',
    'github marketplace': 'GitHub 市场',
    'mcp registry': 'MCP 注册表',
    'community forum': '社区论坛',
    'professional services': '专业服务',
    'premium support': '高级支持',
    'skills': '技能',
    'what is git?': '什么是 Git？',
    'sitemap': '网站地图',
    'why github': '为什么选择 GitHub',
    'customer stories': '客户案例',
    'the readme project': 'ReadME 项目',
    'careers': '招聘',
    'inclusion': '包容性',
    'social impact': '社会影响',
    'shop': '商店',

    /* ---------- v1.6.0：Copilot / Models / Agent ---------- */
    'ask copilot': '询问 Copilot',
    'copilot chat': 'Copilot 对话',
    'copilot workspace': 'Copilot 工作区',
    'copilot spaces': 'Copilot 空间',
    'open with copilot': '用 Copilot 打开',
    'explain this code': '解释这段代码',
    'copilot code review': 'Copilot 代码审查',
    'request copilot review': '请求 Copilot 审查',
    'summarize changes': '总结变更',
    'generate summary': '生成摘要',
    'copilot instructions': 'Copilot 指令',
    'models': '模型',
    'github models': 'GitHub 模型',
    'extensions': '扩展',
    'agent sessions': '代理会话',
    'mission control': '任务控制台',

    /* ---------- v1.6.0：子议题 / 关联关系 / 议题类型 ---------- */
    'sub-issues': '子议题',
    'create sub-issue': '创建子议题',
    'add existing issue': '添加已有议题',
    'add sub-issue': '添加子议题',
    'relationships': '关联关系',
    'parent issue': '父议题',
    'add parent': '添加父议题',
    'remove parent': '移除父议题',
    'blocked by': '被阻塞于',
    'blocking': '正在阻塞',
    'mark as blocked by': '标记为被阻塞于',
    'mark as blocking': '标记为正在阻塞',
    'tracked by': '被追踪于',
    'tracks': '追踪',
    'issue type': '议题类型',
    'add issue type': '添加议题类型',
    'no issue type': '无议题类型',
    'change issue type': '更改议题类型',

    /* ---------- v1.6.0：PR 合并队列 / 自动合并 / 审阅 / 差异 ---------- */
    'merge queue': '合并队列',
    'add to merge queue': '加入合并队列',
    'remove from merge queue': '移出合并队列',
    'enable auto-merge': '启用自动合并',
    'disable auto-merge': '停用自动合并',
    'auto-merge enabled': '已启用自动合并',
    'create a merge commit': '创建合并提交',
    'confirm squash and merge': '确认压缩并合并',
    'confirm rebase and merge': '确认变基并合并',
    'update with merge commit': '通过合并提交更新',
    'update with rebase': '通过变基更新',
    're-request review': '重新请求审查',
    'add single comment': '添加单条评论',
    'start a review': '开始审查',
    'finish your review': '完成审查',
    'hide comment': '隐藏评论',
    'reference in new issue': '在新议题中引用',
    'mark as viewed': '标记为已查看',
    'load diff': '加载差异',
    'large diffs are not rendered by default.': '默认不渲染大型差异。',
    'merge without waiting for requirements to be met': '不等待满足要求直接合并',
    'all checks have passed': '所有检查已通过',
    'some checks were not successful': '部分检查未通过',
    'merging is blocked': '合并已受阻',
    'this branch has no conflicts with the base branch': '此分支与基础分支没有冲突',

    /* ---------- v1.6.0：安全 / 规则集 / 供应链 / 操作与计费 ---------- */
    'rulesets': '规则集',
    'rules': '规则',
    'branch protection rules': '分支保护规则',
    'code security': '代码安全',
    'secret scanning': '密钥扫描',
    'dependabot alerts': 'Dependabot 警报',
    'supply chain': '供应链',
    'dependency graph': '依赖关系图',
    'software bill of materials': '软件物料清单',
    'security advisories': '安全公告',
    'attestations': '证明',
    'runners': '运行器',
    'caches': '缓存',
    'usage metrics': '用量指标',
    'billing and licensing': '账单与许可',
    'advanced security': '高级安全',
    'security policy': '安全策略',
    'security overview': '安全概览',
    'code quality': '代码质量',
    'push protection': '推送保护',

    /* ---------- v1.6.0：文件 / 仓库 / 议题与通知操作 ---------- */
    'view raw': '查看原始内容',
    'symbols': '符号',
    'jump to line': '跳转到行',
    'copy full sha': '复制完整 SHA',
    'copy link to issue': '复制议题链接',
    'copy link to comment': '复制评论链接',
    'use this template': '使用此模板',
    'open in a codespace': '在 Codespace 中打开',
    'create codespace on main': '在 main 上创建 Codespace',
    'sync fork': '同步复刻',
    'discard commits': '丢弃提交',
    'contribute': '贡献',
    'close as completed': '作为已完成关闭',
    'close as not planned': '作为不计划处理关闭',
    'reopen with comment': '评论并重新开启',
    'duplicate': '重复',
    'pin issue': '置顶议题',
    'unpin issue': '取消置顶议题',
    'customize': '自定义',
    'mark as unread': '标记为未读',
    'unsave': '取消保存',
    'move to': '移动到',
    'group by': '分组依据',
    'view options': '视图选项',
    'add to project': '添加到项目',
    'remove from project': '从项目移除',
    'moderation options': '审核选项',
    'interaction limits': '互动限制',
    'code review limits': '代码审查限制',
    'autolink references': '自动链接引用',
    'general': '常规',
    'community standards': '社区规范',
    'code frequency': '代码频率',
    'traffic': '流量',
    'pulse': '动态脉搏',
    'network': '网络图',

    /* ---------- v1.6.2：Actions 作业 / 日志 / 部署 / Discussions / Gist / Releases ---------- */
    're-run jobs': '重新运行作业',
    'workflow file': '工作流文件',
    'view workflow file': '查看工作流文件',
    'download log archive': '下载日志压缩包',
    'delete all logs': '删除全部日志',
    'view raw logs': '查看原始日志',
    'search logs': '搜索日志',
    'show timestamps': '显示时间戳',
    'hide timestamps': '隐藏时间戳',
    'annotations': '批注',
    'usage': '用量',
    'total duration': '总时长',
    'billable time': '计费时长',
    'triggered via': '触发方式',
    'neutral': '中性',
    'timed out': '已超时',
    'action required': '需要操作',
    'waiting': '等待中',
    'stale': '已过时',
    'active deployments': '活跃部署',
    'deployment history': '部署历史',
    'view deployment': '查看部署',
    're-deploy': '重新部署',
    'workflow runs': '工作流运行',
    'disable workflow': '停用工作流',
    'enable workflow': '启用工作流',
    'create status badge': '创建状态徽章',
    'set up a workflow yourself': '自行编写工作流',
    'configure': '配置',
    'start discussion': '发起讨论',
    'mark as answer': '标记为答案',
    'unmark as answer': '取消标记答案',
    'answered': '已解答',
    'unanswered': '未解答',
    'upvote': '赞同',
    'upvotes': '赞同数',
    'polls': '投票',
    'announcements': '公告',
    'ideas': '想法',
    'q&a': '问答',
    'show and tell': '展示与分享',
    'categories': '分类',
    'most helpful': '最有帮助',
    'top': '热门',
    'latest activity': '最新动态',
    'date created': '创建日期',
    'transfer discussion': '转移讨论',
    'delete discussion': '删除讨论',
    'pin discussion': '置顶讨论',
    'unpin discussion': '取消置顶讨论',
    'all gists': '全部 Gist',
    'starred gists': '已星标 Gist',
    'create secret gist': '创建私密 Gist',
    'create public gist': '创建公开 Gist',
    'secret': '私密',
    'revisions': '修订版本',
    'embed': '嵌入',
    'share': '分享',
    'clone via https': '通过 HTTPS 克隆',
    'clone via ssh': '通过 SSH 克隆',
    'gist description...': 'Gist 描述…',
    'filename including extension...': '文件名（含扩展名）…',
    'delete gist': '删除 Gist',
    'pre-release': '预发行版',
    'unverified': '未验证',
    'source code (zip)': '源代码 (zip)',
    'source code (tar.gz)': '源代码 (tar.gz)',
  };

  /* ==================== 2. 动态句式（正则） ====================
   * 处理带数字 / 分支名的整句提示，例如：
   *   This branch is 3 commits ahead of main.
   *   1,234 Commits
   * 仅在「整个文本节点」匹配时生效。
   * --------------------------------------------------------- */

  /* ---------- v1.3.0：日期 / 活动句辅助 ---------- */

  const MONTH_NUM = {
    january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7,
    august: 8, september: 9, october: 10, november: 11, december: 12,
    jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8,
    sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
  };

  const WEEKDAY_ZH = {
    sunday: '周日', monday: '周一', tuesday: '周二', wednesday: '周三',
    thursday: '周四', friday: '周五', saturday: '周六',
    sun: '周日', mon: '周一', tue: '周二', tues: '周二',
    wed: '周三', thu: '周四', thur: '周四', thurs: '周四',
    fri: '周五', sat: '周六',
  };

  const REL_UNITS = { minute: '分钟', hour: '小时', day: '天', month: '个月', year: '年' };

  function zhMonth(name) {
    const n = MONTH_NUM[String(name).toLowerCase().replace(/\.$/, '')];
    return n ? n + '月' : null;
  }

  /* 绝对日期："October 5, 2026" / "Sunday, October 5, 2026" / "Oct 3" / "October 2026" */
  function zhDate(s) {
    if (!s) return null;
    const t = String(s).trim().replace(/\.$/, '');
    let m = /^([A-Za-z]+), ([A-Za-z]+) (\d{1,2}), (\d{4})$/.exec(t);
    if (m) {
      const mo = zhMonth(m[2]);
      if (!mo) return null;
      const wd = WEEKDAY_ZH[m[1].toLowerCase()];
      return m[4] + '年' + mo + parseInt(m[3], 10) + '日' + (wd ? '（' + wd + '）' : '');
    }
    m = /^([A-Za-z]+) (\d{1,2}), (\d{4})$/.exec(t);
    if (m) {
      const mo = zhMonth(m[1]);
      return mo ? m[3] + '年' + mo + parseInt(m[2], 10) + '日' : null;
    }
    m = /^([A-Za-z]+\.?) (\d{1,2})$/.exec(t);
    if (m) {
      const mo = zhMonth(m[1]);
      return mo ? mo + parseInt(m[2], 10) + '日' : null;
    }
    m = /^([A-Za-z]+\.?) (\d{4})$/.exec(t);
    if (m) {
      const mo = zhMonth(m[1]);
      return mo ? m[2] + '年' + mo : null;
    }
    return null;
  }

  /* 绝对日期或相对时间（"2 days ago"），供 "Updated ..." 等句式使用 */
  function zhDateTime(s) {
    const abs = zhDate(s);
    if (abs) return abs;
    const t = String(s).trim().replace(/\.$/, '');
    let m = /^(?:an?|one) (minute|hour|day|month|year)s? ago$/i.exec(t);
    if (m) return '1 ' + REL_UNITS[m[1].toLowerCase()] + '前';
    m = /^(\d[\d,]*) (minutes|hours|days|months|years) ago$/i.exec(t);
    if (m) return m[1] + ' ' + REL_UNITS[m[2].toLowerCase().replace(/s$/, '')] + '前';
    return null;
  }

  const ACTIVITY_VERBS = {
    created: '创建', opened: '开启', started: '发起', reviewed: '审查',
    published: '发布', closed: '关闭', merged: '合并', reported: '报告',
  };

  const ACTIVITY_NOUNS = {
    commit: '个提交', commits: '个提交',
    repository: '个仓库', repositories: '个仓库',
    issue: '个议题', issues: '个议题',
    'pull request': '个拉取请求', 'pull requests': '个拉取请求',
    discussion: '个讨论', discussions: '个讨论',
    branch: '个分支', branches: '个分支',
    tag: '个标签', tags: '个标签',
    release: '个发行版', releases: '个发行版',
    'wiki page': '个 Wiki 页面', 'wiki pages': '个 Wiki 页面',
    gist: '个 Gist', gists: '个 Gist',
  };

  function activityParts(verb, noun) {
    const v = ACTIVITY_VERBS[String(verb).toLowerCase()];
    const u = ACTIVITY_NOUNS[String(noun).toLowerCase()];
    return v && u ? { v: v, u: u } : null;
  }

  const RULES = [
    /* 分支状态提示 */
    [/^This branch is up to date with (.+)\.$/, '此分支已与 $1 同步。'],
    [/^This branch is out-of-date with the base branch\.?$/, '此分支与基础分支不同步。'],
    [/^This branch is (\d[\d,]*) commits? ahead of and (\d[\d,]*) commits? behind (.+)\.$/, '此分支领先 $3 $1 个提交，落后 $2 个提交。'],
    [/^This branch is (\d[\d,]*) commits? ahead of (.+)\.$/, '此分支领先 $2 $1 个提交。'],
    [/^This branch is (\d[\d,]*) commits? behind (.+)\.$/, '此分支落后 $2 $1 个提交。'],
    [/^This branch is even with (.+)\.$/, '此分支与 $1 一致。'],
    [/^(\d[\d,]*) commits? ahead$/i, '领先 $1 个提交'],
    [/^(\d[\d,]*) commits? behind$/i, '落后 $1 个提交'],
    [/^forked from (.+)$/i, '复刻自 $1'],
    [/^Fork your own copy of (.+)$/i, '复刻 $1 到你自己的账户'],

    /* 计数与日期动作类（更具体的 on / PR 合并句式置于通用规则之前） */
    [/^wants to merge (\d[\d,]*) commits? into (.+) from (.+)$/i, '希望将 $1 个提交从 $3 合并至 $2'],
    [/^merged (\d[\d,]*) commits? into (.+) from (.+)$/i, '已将 $1 个提交从 $3 合并至 $2'],
    [/^Released on (.+)$/i, function (m, d) { return '发布于 ' + (zhDateTime(d) || d); }],
    [/^Updated on (.+)$/i, function (m, d) { return '更新于 ' + (zhDateTime(d) || d); }],
    [/^Created on (.+)$/i, function (m, d) { return '创建于 ' + (zhDateTime(d) || d); }],
    [/^Merged on (.+)$/i, function (m, d) { return '合并于 ' + (zhDateTime(d) || d); }],
    [/^Closed on (.+)$/i, function (m, d) { return '关闭于 ' + (zhDateTime(d) || d); }],
    [/^Commits on (.+)$/i, function (m, d) { return '提交于 ' + (zhDateTime(d) || d); }],
    [/^Updated (.+)$/i, function (m, d) { return '更新于 ' + (zhDateTime(d) || d); }],
    [/^Last updated (.+)$/i, function (m, d) { return '最近更新于 ' + (zhDateTime(d) || d); }],
    [/^(\d[\d,]*) files? changed$/i, '$1 个文件已变更'],
    [/^(\d[\d,]*) additions?$/i, '$1 处新增'],
    [/^(\d[\d,]*) deletions?$/i, '$1 处删除'],
    [/^(\d[\d,]*[kKmM]?) Commits?$/i, '$1 个提交'],
    [/^(\d[\d,]*[kKmM]?) Branches?$/i, '$1 个分支'],
    [/^(\d[\d,]*[kKmM]?) Tags?$/i, '$1 个标签'],
    [/^(\d[\d,]*[kKmM]?) Stars?$/i, '$1 个星标'],
    [/^(\d[\d,]*[kKmM]?) Forks?$/i, '$1 次复刻'],
    [/^(\d[\d,]*[kKmM]?) watchers?$/i, '$1 个关注'],
    [/^(\d[\d,]*[kKmM]?) contributors?$/i, '$1 位贡献者'],
    [/^(\d[\d,]*[kKmM]?) releases?$/i, '$1 个发行版'],

    /* 加载占位 */
    [/^Loading\.{0,3}$/i, '加载中…'],

    /* ---------- v1.2.0 补充：相对时间与计数 ---------- */
    [/^just now$/i, '刚刚'],
    [/^an? minute ago$/i, '1 分钟前'],
    [/^an? hour ago$/i, '1 小时前'],
    [/^an? day ago$/i, '1 天前'],
    [/^an? month ago$/i, '1 个月前'],
    [/^an? year ago$/i, '1 年前'],
    [/^(\d[\d,]*) minutes? ago$/i, '$1 分钟前'],
    [/^(\d[\d,]*) hours? ago$/i, '$1 小时前'],
    [/^(\d[\d,]*) days? ago$/i, '$1 天前'],
    [/^(\d[\d,]*) months? ago$/i, '$1 个月前'],
    [/^(\d[\d,]*) years? ago$/i, '$1 年前'],
    [/^(\d[\d,]*[kKmM]*) followers?$/i, '$1 位关注者'],
    [/^(\d[\d,]*[kKmM]*) following$/i, '$1 个正在关注'],
    [/^(\d[\d,]*[kKmM]*) contributions? in the last year$/i, '$1 次贡献（过去一年）'],
    [/^(\d[\d,]*[kKmM]*) contributions?$/i, '$1 次贡献'],
    [/^(\d[\d,]*) files$/i, '$1 个文件'],
    [/^This repository has been archived by the owner on (.+)\.\s*It is now read-only\.?$/i, function (m, d) { return '此仓库已被所有者于 ' + (zhDateTime(d) || d) + ' 归档，现在是只读状态。'; }],

    /* ---------- v1.3.0：个人主页 / 活动列表 ---------- */
    [/^You don't have any public repositories yet\.$/i, '你还没有公开仓库。'],
    [/^You don't have any activity yet for this period\.$/i, '你在此时间段内还没有动态。'],
    [/^You don't have any activity yet\.$/i, '你还没有动态。'],
    [/^(.+) doesn't have any public repositories yet\.$/i, '$1 还没有公开仓库。'],
    [/^(.+) has no activity yet for this period\.$/i, '$1 在此时间段内还没有动态。'],
    [/^and (\d[\d,]*) (?:other|more) repositories?$/i, '以及其他 $1 个仓库'],
    [/^Contribution activity in (\d{4}), (\d+) of (\d+)$/, '$1年贡献动态（$2/$3）'],
    [/^(\d+)% of commits in ([A-Za-z]+) were made to (.+)$/, function (m, pct, mon, repo) {
      const zh = zhMonth(mon);
      return zh ? zh + '有 ' + pct + '% 的提交提交至 ' + repo : m;
    }],
    [/^(Created|Opened|Started|Reviewed|Published|Closed|Merged|Reported) (\d[\d,]*) ([A-Za-z][A-Za-z ]*?) (?:in|to) (\d[\d,]*) (repositories|repository|repos|repo)$/i, function (m, verb, n, noun, cnt) {
      const p = activityParts(verb, noun);
      return p ? '在 ' + cnt + ' 个仓库中' + p.v + '了 ' + n + ' ' + p.u : m;
    }],
    [/^(Created|Opened|Started|Reviewed|Published|Closed|Merged|Reported) (\d[\d,]*) ([A-Za-z][A-Za-z ]*?) in$/i, function (m, verb, n, noun) {
      const p = activityParts(verb, noun);
      return p ? p.v + '了 ' + n + ' ' + p.u + '：' : m;
    }],
    [/^(Created|Opened|Started|Reviewed|Published|Closed|Merged|Reported) (\d[\d,]*) ([A-Za-z][A-Za-z ]*)$/i, function (m, verb, n, noun) {
      const p = activityParts(verb, noun);
      return p ? p.v + '了 ' + n + ' ' + p.u : m;
    }],
    [/^Block or report (.+)$/, '屏蔽或举报 $1'],
    [/^View (.+)'s full-sized avatar$/i, '查看 $1 的完整头像'],
    [/^Achievement: (.+)$/, '成就：$1'],
    [/^No contributions on (.+)$/i, function (m, d) { return '无贡献：' + (zhDateTime(d) || d); }],
    [/^(\d[\d,]*) contributions? on (.+)$/i, function (m, n, d) { return (zhDateTime(d) || d) + '：' + n + ' 次贡献'; }],
    [/^This contribution was made on (.+)$/i, function (m, d) { return '此贡献发生于 ' + (zhDateTime(d) || d); }],
    [/^(\d[\d,]*) contributions?\.$/i, '$1 次贡献。'],
    [/^([A-Za-z]+) (\d{1,2}), (\d{4})$/, function (m) { return zhDate(m) || m; }],
    [/^([A-Za-z]+), ([A-Za-z]+) (\d{1,2}), (\d{4})$/, function (m) { return zhDate(m) || m; }],
    [/^([A-Za-z]+\.?) (\d{1,2})$/, function (m) { return zhDate(m) || m; }],
    [/^([A-Za-z]+\.?) (\d{4})$/, function (m) { return zhDate(m) || m; }],

    /* ---------- v1.3.0：仓库侧栏 / 文件列表补充 ---------- */
    [/^\+ (\d[\d,]*) releases?$/i, '+ $1 个发行版'],
    [/^\+ (\d[\d,]*) contributors?$/i, '+ $1 位贡献者'],
    [/^([\d,]+) users? starred this repository$/i, '$1 位用户星标了此仓库'],
    [/^Sponsor (.+)$/, '赞助 $1'],
    [/^commits by (.+)$/i, '$1 的提交'],
    [/^Commit ([0-9a-f]{7,40})$/i, '提交 $1'],
    [/^([\w][\w./-]*) branch$/i, '$1 分支'],

    /* ---------- v1.4.0：计数 / 时长 / 日期时间 ---------- */
    [/^([\d,]+)\+? workflow runs?$/i, '$1 次工作流运行'],
    [/^([\d,]+) people reacted$/i, '$1 人作出了反应'],
    [/^([\d,]+) comments?$/i, '$1 条评论'],
    [/^([\d,]+)\/([\d,]+) checks? passing$/i, '$1/$2 项检查通过'],
    [/^(\d+)h (\d+)m(?: (\d+)s)?$/i, function (m, h, mi, s) { return h + ' 小时 ' + mi + ' 分' + (s ? ' ' + s + ' 秒' : ''); }],
    [/^(\d+)m (\d+)s$/i, '$1 分 $2 秒'],
    [/^(\d+)h$/i, '$1 小时'],
    [/^(\d+)m$/i, '$1 分'],
    [/^(\d+)s$/i, '$1 秒'],
    [/^([A-Za-z]+) (\d{1,2}), (\d{4}), (\d{1,2}:\d{2}) (GMT[+-]\d+)$/, function (m, mon, d, y, hm, tz) {
      const zh = zhMonth(mon);
      return zh ? y + '年' + zh + parseInt(d, 10) + '日 ' + hm + ' ' + tz : m;
    }],
    [/^on (.+)$/, function (m, rest) { const d = zhDateTime(rest); return d ? '于 ' + d : m; }],

    /* ---------- v1.4.0：筛选 / 排序 / 分页 ---------- */
    [/^Filter by author (.+)$/, '按作者筛选：$1'],
    [/^Filter by labels? (.+)$/, '按标签筛选：$1'],
    [/^Filter by assignee (.+)$/, '按受理人筛选：$1'],
    [/^Filter by review: (.+)$/, '按审查筛选：$1'],
    [/^Sort by (.+?) (ascending|descending)$/i, function (m, key, dir) {
      const zh = DICT[key.toLowerCase()] || key;
      return '按' + zh + (dir.toLowerCase() === 'descending' ? '降序' : '升序') + '排序';
    }],
    [/^Page (\d+)\.*$/, '第 $1 页'],

    /* ---------- v1.4.0：带仓库 / 组织名的标题 ---------- */
    [/^Actions: (.+)$/, '操作：$1'],
    [/^Releases: (.+)$/, '发行版：$1'],
    [/^Issues: (.+)$/, '议题：$1'],
    [/^Pull requests: (.+)$/i, '拉取请求：$1'],
    [/^This user has previously committed to the (.+) repository\.$/, '此用户此前曾向 $1 仓库提交过。'],
    [/^This user is a member of the (.+) organization\.$/, '此用户是 $1 组织的成员。'],
    [/^GitHub on (.+)$/, 'GitHub 在 $1'],

    /* ---------- v1.6.0：子议题 / 审阅 / Copilot / 列表汇总 ---------- */
    [/^Sub-issues \((\d[\d,]*)\/(\d[\d,]*)\)$/i, '子议题（$1/$2）'],
    [/^(\d[\d,]*) of (\d[\d,]*) sub-issues?( completed)?$/i, function (m, done, total, completed) {
      return completed ? '已完成 ' + done + '/' + total + ' 个子议题' : done + '/' + total + ' 个子议题';
    }],
    [/^(\d[\d,]*) open, (\d[\d,]*) closed$/i, '$1 个开启，$2 个已关闭'],
    [/^(\d[\d,]*) pending$/i, '$1 项待处理'],
    [/^(\d[\d,]*) approved$/i, '$1 项已批准'],
    [/^(\d[\d,]*) requested changes$/i, '$1 项请求修改'],
    [/^Approved by (.+)$/, '已由 $1 批准'],
    [/^Changes requested by (.+)$/, '$1 请求修改'],
    [/^Ask Copilot about (.+)$/, '向 Copilot 询问 $1'],
    [/^View all (\d[\d,]*) (comments|commits|files|branches|tags|checks|issues|pull requests|sub-issues|workflows|notifications)$/i, function (m, n, noun) {
      const map = {
        comments: '条评论', commits: '个提交', files: '个文件',
        branches: '个分支', tags: '个标签', checks: '项检查',
        issues: '个议题', 'pull requests': '个拉取请求', 'sub-issues': '个子议题',
        workflows: '个工作流', notifications: '条通知',
      };
      const unit = map[noun.toLowerCase()];
      return unit ? '查看全部 ' + n + ' ' + unit : m;
    }],

    /* ---------- v1.6.1：检查汇总 / 计数 ---------- */
    [/^(\d[\d,]*) checks? passed$/i, '$1 项检查已通过'],
    [/^(\d[\d,]*) checks? failed$/i, '$1 项检查未通过'],
    [/^(\d[\d,]*) failing, (\d[\d,]*) successful checks?$/i, '$1 项失败，$2 项通过'],
    [/^(\d[\d,]*) in progress$/i, '$1 项进行中'],
    [/^(\d[\d,]*) skipped$/i, '$1 项已跳过'],
    [/^(\d[\d.,]*[kKmM]?) watching$/i, '$1 人正在关注'],
    [/^(\d[\d,]*) Open$/, '$1 个开启'],
    [/^(\d[\d,]*) Closed$/, '$1 个已关闭'],
    [/^(\d[\d,]*) Draft$/, '$1 个草稿'],

    /* ---------- v1.6.2：Actions 作业 / 构建产物 / 讨论回复与赞同 / Gist 修订 ---------- */
    [/^(\d[\d,]*) jobs? completed$/i, '$1 个作业已完成'],
    [/^(\d[\d,]*) artifacts?$/i, '$1 个构建产物'],
    [/^(\d[\d,]*) replies$/i, '$1 条回复'],
    [/^1 reply$/i, '1 条回复'],
    [/^(\d[\d,]*) upvotes?$/i, '$1 次赞同'],
    [/^(\d[\d,]*) revisions?$/i, '$1 个修订版本'],
  ];

  /* ==================== 3. 不翻译区域 ====================
   * 命中这些选择器的元素（含后代）一律跳过：
   * 代码、行内代码、编辑框、Markdown 正文（README / 评论 / 议题描述）、
   * 文件名与目录名、议题与 PR 标题、提交信息、用户名等。
   * 想手动排除某个区域，给它加 data-ghzh-skip 属性即可。
   * --------------------------------------------------------- */

  const SKIP_SELECTOR = [
    /* 非文本 / 代码 */
    'script', 'style', 'noscript', 'template',
    'code', 'pre', 'kbd', 'samp', 'var', 'tt',
    /* 输入控件 */
    'textarea', 'input', 'select', 'option', '[contenteditable]:not([contenteditable="false"])',
    /* 正文区域：README、议题/评论/讨论的 Markdown 渲染结果 */
    '.markdown-body', '.comment-body',
    /* 代码查看 / 编辑 */
    '.blob-code', '.highlight', '.js-file-line-container', '.react-code-lines',
    '.cm-editor', '.CodeMirror', '.monaco-editor',
    /* 用户内容：标题、提交信息、用户名 */
    '.js-issue-title', '.js-issue-title-input', 'a[href*="/commit/"]',
    '[data-testid="issue-listitem-title-link"]', '[data-testid="issue-pr-title-link"]',
    '.user-mention', '.commit-author',
    /* 搜索筛选框：避免把查询语法（如 is:open）和用户输入翻掉 */
    '[class*="FilterInputWrapper"]', '[class*="valid-filter-value"]',
    '[class*="StyledInput-module"]',
    /* 文件名 / 目录名 */
    '[data-testid="tree-view-item"]', '.PRIVATE_TreeView-item-content',
    '.react-directory-filename-column', '[class*="Breadcrumb-module"]',
    'a[href*="/blob/"]', 'a[href*="/tree/"]',
    '[aria-label="Breadcrumb"]', '[aria-label="Breadcrumbs"]',
    /* 新版代码视图容器 */
    '[data-testid="code-view"]', '[class*="CodeLine-module"]',
    /* 用户手动排除 */
    '[data-ghzh-skip]',
  ].join(',');

  /* ==================== 4. 翻译核心 ==================== */

  /* 归一化：统一弯引号、破折号、省略号与空白，提升查表命中率 */
  function normalize(text) {
    return String(text)
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/\u2026/g, '...')
      .replace(/[\u2013\u2014]/g, '-')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /* 构建小写查询表 */
  const LOOKUP = new Map();
  for (const [en, zh] of Object.entries(DICT)) {
    LOOKUP.set(normalize(en).toLowerCase(), zh);
  }

  /* 翻译一段「完整文本」，命中返回中文，否则返回 null */
  function translateCore(core) {
    const norm = normalize(core);
    if (!norm || !/[A-Za-z]/.test(norm)) return null;

    const hit = LOOKUP.get(norm.toLowerCase());
    if (hit !== undefined) return hit;

    for (let i = 0; i < RULES.length; i++) {
      const re = RULES[i][0];
      if (!re.test(norm)) continue;
      const out = norm.replace(re, RULES[i][1]);
      if (typeof out === 'string' && out !== norm) return out;
    }
    return null;
  }

  /* 已翻译记录，供关闭时还原 */
  const touched = new Set();
  let touchedIndex = new WeakMap();

  function remember(entry) {
    const target = entry.node || entry.el;
    let entries = touchedIndex.get(target);
    if (!entries) touchedIndex.set(target, entries = new Map());
    const key = entry.kind === 'text' ? 'text' : entry.name;
    const previous = entries.get(key);
    if (previous) touched.delete(previous);
    entries.set(key, entry);
    touched.add(entry);
    /* 清掉已脱离页面的节点；不再丢弃仍可见节点的还原记录。 */
    if (touched.size % 256 === 0) {
      for (const t of touched) {
        if (!(t.node || t.el).isConnected) touched.delete(t);
      }
    }
  }

  /* 翻译文本节点（保留首尾空白） */
  function translateTextNode(node) {
    const raw = node.nodeValue;
    if (!raw || raw.length > 500 || !/[A-Za-z]/.test(raw)) return;

    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(raw);
    if (!m) return;
    const core = m[2];
    const out = translateCore(core);
    if (out == null || out === core) return;

    const next = m[1] + out + m[3];
    remember({ kind: 'text', node, old: raw, translated: next });
    node.nodeValue = next;
  }

  /* 翻译元素属性（悬停提示 / 占位符 / 无障碍标签） */
  const ATTRS = ['title', 'placeholder', 'aria-label', 'alt'];

  function translateElementAttrs(el) {
    for (let i = 0; i < ATTRS.length; i++) {
      const name = ATTRS[i];
      const raw = el.getAttribute(name);
      if (!raw || raw.length > 500 || !/[A-Za-z]/.test(raw)) continue;

      const out = translateCore(raw);
      if (out == null || out === raw) continue;

      remember({ kind: 'attr', el, name, old: raw, translated: out });
      el.setAttribute(name, out);
    }
  }

  /* 不永久缓存：React 可能复用节点、移动节点或移除跳过标记。 */
  function isSkipped(el) {
    if (!el) return true;
    if (el.closest(SKIP_SELECTOR)) return true;
    const root = el.getRootNode();
    return !!(root.host && isSkipped(root.host));
  }

  /* 文本节点的跳过判断：影子根 / 文档片段里的顶层文本没有元素父级，不应因此跳过 */
  function isSkippedNode(node) {
    const el = node.parentElement;
    if (el) return isSkipped(el);
    const p = node.parentNode;
    if (p && p.host) return isSkipped(p.host);
    return !(p && (p.nodeType === Node.DOCUMENT_FRAGMENT_NODE || p.nodeType === Node.DOCUMENT_NODE));
  }

  /* 属性翻译的跳过判断：表单控件自身放行（输入框的 placeholder 需要翻译），
   * 但位于跳过区域内部的控件（如筛选框、正文）仍然跳过。 */
  function isAttrSkipped(el) {
    if (!el || !el.matches) return true;
    if (el.matches('input, textarea, select')) {
      const parent = el.parentElement;
      return parent ? isSkipped(parent) : !!(el.getRootNode().host && isSkipped(el.getRootNode().host));
    }
    return isSkipped(el);
  }

  /* Shadow DOM：GitHub 的时间组件（<relative-time> 等）把可见文本渲染在
   * 影子根里，普通 DOM 遍历够不到；这里按已知宿主选择器补翻并监听其变化。 */
  const SHADOW_HOSTS = 'relative-time, time-ago, time-until';
  const watchedShadow = new WeakSet();

  function watchShadowRoot(sr) {
    if (watchedShadow.has(sr)) return;
    watchedShadow.add(sr);
    try {
      observer.observe(sr, observerOptions);
    } catch (_) {
      /* 忽略 */
    }
  }

  function translateShadowHost(host) {
    if (!host || !host.shadowRoot || isSkipped(host)) return;
    watchShadowRoot(host.shadowRoot);
    translateRoot(host.shadowRoot);
  }

  /* 翻译一棵子树（增量入口，也可传 document / shadow root） */
  function translateRoot(root) {
    if (!enabled || !root) return;
    try {
      /* 单个文本节点 */
      if (root.nodeType === Node.TEXT_NODE) {
        if (!isSkippedNode(root)) translateTextNode(root);
        return;
      }

      const elRoot = root.nodeType === Node.DOCUMENT_NODE ? root.documentElement : root;
      if (!elRoot || (elRoot.nodeType !== Node.ELEMENT_NODE && elRoot.nodeType !== Node.DOCUMENT_FRAGMENT_NODE)) return;

      /* 属性（表单控件自身放行，便于翻译 placeholder） */
      if (!isAttrSkipped(elRoot)) translateElementAttrs(elRoot);
      const attrEls = elRoot.querySelectorAll('[title],[placeholder],[aria-label],[alt]');
      for (let i = 0; i < attrEls.length; i++) {
        const el = attrEls[i];
        if (!isAttrSkipped(el)) translateElementAttrs(el);
      }

      /* 文本 */
      const walker = document.createTreeWalker(elRoot, NodeFilter.SHOW_TEXT, {
        acceptNode(n) {
          if (isSkippedNode(n)) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        },
      });
      let n;
      while ((n = walker.nextNode())) translateTextNode(n);

      /* Shadow DOM 宿主（含 elRoot 自身） */
      if (elRoot.nodeType === Node.ELEMENT_NODE && elRoot.shadowRoot) translateShadowHost(elRoot);
      const hosts = elRoot.querySelectorAll(SHADOW_HOSTS);
      for (let i = 0; i < hosts.length; i++) translateShadowHost(hosts[i]);
    } catch (err) {
      console.debug('[' + SCRIPT_NAME + ']', err);
    }
  }

  /* 浏览器标签页标题 */
  function translateTitle() {
    if (!enabled || !document.title) return;
    const parts = document.title.split(' · ');
    let changed = false;
    const out = parts.map((part) => {
      if (part.indexOf('/') !== -1 || part.indexOf(':') !== -1) return part;
      const zh = translateCore(part);
      if (zh != null) {
        changed = true;
        return zh;
      }
      return part;
    });
    if (changed) document.title = out.join(' · ');
  }

  /* 关闭时还原 */
  function revertAll() {
    for (const t of touched) {
      try {
        if (t.kind === 'text') {
          if (t.node.isConnected && t.node.nodeValue === t.translated) t.node.nodeValue = t.old;
        } else if (t.el.isConnected && t.el.getAttribute(t.name) === t.translated) {
          t.el.setAttribute(t.name, t.old);
        }
      } catch (_) {
        /* 节点可能已被移除 */
      }
    }
    touched.clear();
    touchedIndex = new WeakMap();
  }

  /* ==================== 5. 动态内容监听 ==================== */

  const pending = new Set();
  let scheduled = false;

  function schedule(root) {
    if (!enabled || !root) return;
    if (root.nodeType === Node.TEXT_NODE && !/[A-Za-z]/.test(root.nodeValue || '')) return;

    pending.add(root);
    if (scheduled) return;
    scheduled = true;

    const flush = () => {
      scheduled = false;
      const roots = Array.from(pending);
      const queued = new Set(roots);
      pending.clear();
      for (const r of roots) {
        /* 父树已在队列中时不重复扫描子树。 */
        let parent = r.parentNode || r.host;
        while (parent && !queued.has(parent)) parent = parent.parentNode || parent.host;
        if (parent) continue;
        if (r === document || r.isConnected) translateRoot(r);
      }
      translateTitle();
    };

    if (typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(flush);
    } else {
      setTimeout(flush, 30);
    }
  }

  const observerOptions = {
    childList: true, subtree: true, characterData: true,
    attributes: true, attributeFilter: ATTRS,
  };

  const observer = new MutationObserver((mutations) => {
    if (!enabled) return;
    for (const m of mutations) {
      if (m.type === 'attributes') {
        /* 只补翻当前属性，不为属性变化重扫整棵子树；自身中文写入不会循环。 */
        if (!isAttrSkipped(m.target)) translateElementAttrs(m.target);
      } else if (m.type === 'characterData') {
        schedule(m.target);
      } else if (m.type === 'childList') {
        for (const node of m.addedNodes) {
          if (node.nodeType === Node.TEXT_NODE || node.nodeType === Node.ELEMENT_NODE) {
            schedule(node);
          }
        }
      }
    }
  });

  /* ==================== 6. 开关与菜单 ==================== */

  let toastEl = null;

  function toast(message) {
    try {
      if (!toastEl) {
        toastEl = document.createElement('div');
        toastEl.setAttribute('data-ghzh-skip', '');
        Object.assign(toastEl.style, {
          position: 'fixed',
          right: '16px',
          bottom: '16px',
          zIndex: '2147483647',
          background: 'rgba(31, 111, 235, .95)',
          color: '#fff',
          padding: '8px 14px',
          borderRadius: '8px',
          fontSize: '13px',
          lineHeight: '1.4',
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", sans-serif',
          boxShadow: '0 4px 14px rgba(0, 0, 0, .25)',
          transition: 'opacity .2s',
          opacity: '0',
          pointerEvents: 'none',
        });
        document.body.appendChild(toastEl);
      }
      toastEl.textContent = message;
      toastEl.style.opacity = '1';
      clearTimeout(toast._timer);
      toast._timer = setTimeout(() => {
        if (toastEl) toastEl.style.opacity = '0';
      }, 1600);
    } catch (_) {
      /* 忽略 */
    }
  }

  function setEnabled(next, silent) {
    enabled = !!next;
    store.set('enabled', enabled);

    if (enabled) {
      translateRoot(document);
      translateTitle();
    } else {
      revertAll();
    }
    if (!silent) toast(SCRIPT_NAME + (enabled ? '：已开启' : '：已关闭'));
  }

  let refreshToggleMenu = null;

  function isEditableTarget(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (el.isContentEditable) return true;
    try {
      return Boolean(el.closest && el.closest('[contenteditable]:not([contenteditable="false"])'));
    } catch (_) {
      return false;
    }
  }

  function onKeydown(e) {
    if (!e || e.repeat || e.ctrlKey || e.metaKey) return;
    if (!e.altKey || !e.shiftKey) return;
    const key = String(e.key || '').toLowerCase();
    if (key !== 'z' && e.code !== 'KeyZ') return;
    if (isEditableTarget(e.target) || isEditableTarget(document.activeElement)) return;
    e.preventDefault();
    setEnabled(!enabled);
    if (typeof refreshToggleMenu === 'function') refreshToggleMenu();
  }

  function registerMenus() {
    if (typeof GM_registerMenuCommand !== 'function') return;

    const canUnregister = typeof GM_unregisterMenuCommand === 'function';
    let menuId = null;

    const updateToggleMenu = () => {
      if (canUnregister && menuId != null) {
        try {
          GM_unregisterMenuCommand(menuId);
        } catch (_) {
          /* 忽略 */
        }
      }
      menuId = GM_registerMenuCommand(
        (enabled ? '✅' : '⛔') + ' ' + SCRIPT_NAME + '（点击' + (enabled ? '关闭' : '开启') + ' · Alt+Shift+Z）',
        () => {
          setEnabled(!enabled);
          if (canUnregister) updateToggleMenu();
        }
      );
    };

    refreshToggleMenu = canUnregister ? updateToggleMenu : null;
    updateToggleMenu();

    GM_registerMenuCommand('🔄 重新翻译当前页面', () => {
      if (!enabled) setEnabled(true, true);
      else {
        translateRoot(document);
        translateTitle();
      }
      toast(SCRIPT_NAME + '：已重新翻译');
    });
  }

  /* ==================== 7. 初始化 ==================== */

  function onNavigate() {
    if (!enabled) return;
    /* Turbo / PJAX 无刷新跳转后整页补一遍 */
    translateRoot(document);
    translateTitle();
  }

  function init() {
    /* 增量监听（React 动态渲染、无刷新跳转、局部刷新都靠它兜底） */
    observer.observe(document.documentElement, observerOptions);

    document.addEventListener('turbo:load', onNavigate, true);
    document.addEventListener('turbo:render', onNavigate, true);
    document.addEventListener('pjax:end', onNavigate, true);
    document.addEventListener('soft-nav:end', onNavigate, true);

    /* 加载后分阶段补扫：GitHub 分阶段渲染，个别节点首扫时还没出现、
     * 或被框架重新渲染回英文，这里做几次轻量补扫让最终状态稳定。 */
    [1200, 3500, 8000, 16000].forEach((ms) => setTimeout(() => schedule(document), ms));
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) schedule(document);
    });
    window.addEventListener('focus', () => schedule(document));
    window.addEventListener('keydown', onKeydown, true);

    if (enabled) {
      translateRoot(document);
      translateTitle();
    }

    registerMenus();

    /* 调试入口：控制台可用 window.__ghzh.setEnabled(false) 等 */
    try {
      window.__ghzh = {
        version: '1.6.1',
        isEnabled: () => enabled,
        setEnabled,
        translateRoot,
        translateTitle,
        translateCore,
        dict: DICT,
        rules: RULES,
      };
    } catch (_) {
      /* 忽略 */
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
