/* =========================================================
 * AI 文生图工作台 · 纯静态演示（A 方案）
 * ---------------------------------------------------------
 * 真实逻辑：xlsx 词库校验、场景联动、4 组抽词、提示词拼接、
 *           换一批 / 单张重绘、历史记录、弹层与键盘交互。
 * 模拟部分：扩散模型 / LLM 调用（只改状态与措辞）、图片生成
 *           （只从本地样张抽图或生成程序化占位 SVG）。
 * 没有 fetch / XHR / WebSocket，没有外部脚本、字体或图片。
 * ========================================================= */
(function () {
  'use strict';

  var data = window.DEMO_DATA;

  var EXPECTED_L1_ORDER = [
    '电商商品主图',
    '电商详情页素材',
    '电商信息流广告',
    '电商直播视觉物料',
    '电商大促活动物料',
    '社媒品牌官方海报',
    '社媒种草笔记配图',
    '社媒短视频封面',
    '私域社群运营素材',
    '商品包装与周边物料'
  ];

  var STORAGE_KEY = 'ai-image-workbench.history.v1';
  var HISTORY_LIMIT = 30;
  var CARDS_PER_BATCH = 4;
  var BATCH_DELAY_MIN = 950;
  var BATCH_DELAY_MAX = 1350;
  var SINGLE_DELAY_MIN = 650;
  var SINGLE_DELAY_MAX = 1000;
  var TOAST_DURATION = 2000;
  var SVG_NS = 'http://www.w3.org/2000/svg';

  var ICONS = {
    check: [
      ['path', { d: 'm5 12.6 4.2 4.2L19 7' }]
    ],
    eye: [
      ['path', { d: 'M2.8 12s3.4-6 9.2-6 9.2 6 9.2 6-3.4 6-9.2 6-9.2-6-9.2-6Z' }],
      ['circle', { cx: '12', cy: '12', r: '2.6' }]
    ],
    restore: [
      ['path', { d: 'M4.2 12a7.8 7.8 0 1 0 2.3-5.5' }],
      ['path', { d: 'M4.2 4.2v4.3h4.3' }]
    ],
    trash: [
      ['path', { d: 'M4 7h16' }],
      ['path', { d: 'M9 7V4.5h6V7' }],
      ['path', { d: 'm6.5 7 .8 12.5h9.4L17.5 7' }],
      ['path', { d: 'M10 11v5M14 11v5' }]
    ],
    image: [
      ['rect', { x: '3.5', y: '4.5', width: '17', height: '15', rx: '2.2' }],
      ['circle', { cx: '8.6', cy: '9.5', r: '1.4' }],
      ['path', { d: 'm4.2 17 4.4-4 3.2 2.8 2.3-1.9 5.7 4.9' }]
    ],
    alert: [
      ['path', { d: 'M12 3.5 21 19.5H3L12 3.5Z' }],
      ['path', { d: 'M12 9.5v4.8' }],
      ['path', { d: 'M12 17.2h.01' }]
    ],
    clock: [
      ['path', { d: 'M3.6 12a8.4 8.4 0 1 0 2.5-6' }],
      ['path', { d: 'M3.5 5.2V9h3.8' }],
      ['path', { d: 'M12 7.9V12l2.8 1.7' }]
    ],
    chevron: [
      ['path', { d: 'm6.5 9.3 5.5 5.5 5.5-5.5' }]
    ]
  };

  /* LLM 不产生真实调用；这四个档案只决定本地提示词的措辞与语气。 */
  var LLM_PROMPT_PROFILES = {
    claude35: {
      opener: function (scene) { return '为' + scene + '创作一张商品视觉图。'; },
      frame: '主体占画面约七成，光线柔和，背景干净，留白克制',
      compactOpener: function (scene) { return '为' + scene + '创作商品图。'; },
      compactFrame: '主体占画面约七成，光线柔和，留白'
    },
    gpt4o: {
      opener: function (scene) { return '请为' + scene + '设计一张商业商品图。'; },
      frame: '主体居中偏下，层次清晰，光影真实，商业摄影构图',
      compactOpener: function (scene) { return '请为' + scene + '设计商业商品图。'; },
      compactFrame: '主体居中，层次清晰，光影真实'
    },
    ernie: {
      opener: function (scene) { return '围绕' + scene + '，生成一张中文电商风格的商品图。'; },
      frame: '主体醒目，色调统一，画面干净，细节真实耐看',
      compactOpener: function (scene) { return '围绕' + scene + '生成商品图。'; },
      compactFrame: '主体醒目，色调统一'
    },
    qwen: {
      opener: function (scene) { return '面向本土消费场景，制作一张' + scene + '商品图。'; },
      frame: '主体自然摆放，暖调光影，留白舒适，适合移动端展示',
      compactOpener: function (scene) { return '为' + scene + '制作商品图。'; },
      compactFrame: '主体自然摆放，暖调光影，留白舒适'
    }
  };
  var FALLBACK_LLM = 'claude35';

  var PLACEHOLDER_PALETTES = [
    { bg1: '#f1e7db', bg2: '#e8d7c5', shape: '#cf9b6d', dark: '#895738', accent: '#f8f0e6', ink: '#574233', halo: '#f5e5d3' },
    { bg1: '#eae6de', bg2: '#d7cfc2', shape: '#889589', dark: '#445149', accent: '#f5f1e9', ink: '#3f473f', halo: '#eeebe3' },
    { bg1: '#eee4dc', bg2: '#e2cfc1', shape: '#b9664d', dark: '#7a3d2c', accent: '#fbf3ec', ink: '#543125', halo: '#f4e2d8' },
    { bg1: '#ede8df', bg2: '#dcd3c5', shape: '#c79c5c', dark: '#846536', accent: '#fcf8f1', ink: '#55452b', halo: '#f1e8d7' },
    { bg1: '#e7e8e4', bg2: '#d1d6d1', shape: '#6f8c8c', dark: '#3d5656', accent: '#f5f6f3', ink: '#344646', halo: '#dfe5e2' },
    { bg1: '#efe5e1', bg2: '#dfcec6', shape: '#b08279', dark: '#79524b', accent: '#fcf5f1', ink: '#563f3a', halo: '#f2e4df' },
    { bg1: '#f0eadf', bg2: '#e3d8c8', shape: '#aa9069', dark: '#6c5b42', accent: '#fdf9f1', ink: '#4d4232', halo: '#f2e9d9' },
    { bg1: '#eae8e3', bg2: '#d7d2c8', shape: '#768271', dark: '#4c5847', accent: '#f8f6f1', ink: '#3f463b', halo: '#e6e5dd' }
  ];

  var dom = {};
  var state = {
    dataValid: false,
    dataError: '',
    scenes: [],
    l1Order: [],
    diffusionModels: [],
    llmModels: [],
    samples: [],
    prompt: '马克杯',
    autoPromptBase: '马克杯',
    referenceObjectUrl: '',
    diffusionId: 'sdxl',
    llmId: 'claude35',
    l1: '',
    l2: '',
    cards: [],
    isBatchLoading: false,
    batchTimer: null,
    batchToken: 0,
    resultsEpoch: 0,
    singleTimers: new Map(),
    pendingImages: new Set(),
    lastUsedByScene: new Map(),
    editingCardId: null,
    drawSerial: 0,
    history: [],
    historyStorageAvailable: true,
    historyStorageIssue: false,
    historyNoticeTimer: null,
    clearConfirm: false,
    clearConfirmTimer: null,
    toastTimer: null
  };

  var selects = {};
  var uidCounter = 0;

  /* ---------------------------------------------------------
   * 小工具
   * ------------------------------------------------------- */
  function byId(id) {
    return document.getElementById(id);
  }

  function createElement(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function createIcon(name) {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    var parts = ICONS[name] || [];
    parts.forEach(function (part) {
      var node = document.createElementNS(SVG_NS, part[0]);
      Object.keys(part[1]).forEach(function (key) {
        node.setAttribute(key, part[1][key]);
      });
      svg.appendChild(node);
    });
    return svg;
  }

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function randomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function shuffle(list) {
    var copy = list.slice();
    for (var i = copy.length - 1; i > 0; i -= 1) {
      var j = Math.floor(Math.random() * (i + 1));
      var temp = copy[i];
      copy[i] = copy[j];
      copy[j] = temp;
    }
    return copy;
  }

  function makeId(prefix) {
    uidCounter += 1;
    return prefix + '-' + Date.now().toString(36) + '-' + uidCounter.toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }

  function countCharacters(value) {
    return Array.from(String(value).trim().replace(/\s+/g, '')).length;
  }

  function escapeXml(value) {
    return String(value).replace(/[<>&"']/g, function (character) {
      if (character === '<') return '&lt;';
      if (character === '>') return '&gt;';
      if (character === '&') return '&amp;';
      if (character === '"') return '&quot;';
      return '&apos;';
    });
  }

  function hashString(value) {
    var hash = 2166136261;
    for (var i = 0; i < value.length; i += 1) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function makeRandom(seed) {
    var value = seed >>> 0;
    return function () {
      value = (value + 0x6d2b79f5) | 0;
      var t = Math.imul(value ^ (value >>> 15), 1 | value);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------------------------------------------------------
   * 数据校验
   * ------------------------------------------------------- */
  function validateDemoData() {
    var issues = [];
    var assert = function (condition, message) {
      if (!condition) issues.push(message);
      console.assert(condition, message);
    };

    var raw = data;
    assert(raw && typeof raw === 'object', 'window.DEMO_DATA 必须存在');
    var scenes = raw && Array.isArray(raw.scenes) ? raw.scenes : [];
    var diffusion = raw && Array.isArray(raw.diffusionModels) ? raw.diffusionModels : [];
    var llms = raw && Array.isArray(raw.llmModels) ? raw.llmModels : [];
    var samples = raw && Array.isArray(raw.samples) ? raw.samples : [];

    assert(scenes.length === 35, 'DEMO_DATA.scenes 应为 35 行，实际 ' + scenes.length + ' 行');
    assert(diffusion.length >= 3, '扩散模型选项至少需要 3 个');
    assert(llms.length >= 4, 'LLM 模型选项至少需要 4 个');

    var seenIds = new Set();
    var seenL2 = new Set();
    var l1Order = [];

    scenes.forEach(function (scene, index) {
      var rowLabel = '场景第 ' + (index + 1) + ' 行';
      var isValidScene = scene && typeof scene === 'object';
      assert(isValidScene, rowLabel + '不是对象');
      var id = isValidScene ? scene.id : '';
      var l1 = isValidScene ? scene.l1 : '';
      var l2 = isValidScene ? scene.l2 : '';

      assert(typeof id === 'string' && id.length > 0, rowLabel + '缺少 id');
      assert(!seenIds.has(id), rowLabel + ' id 重复：' + id);
      seenIds.add(id);

      assert(typeof l1 === 'string' && l1.length > 0, rowLabel + '缺少一级场景');
      assert(typeof l2 === 'string' && l2.length > 0, rowLabel + '缺少二级场景');
      if (l1 && l1Order.indexOf(l1) === -1) l1Order.push(l1);
      seenL2.add(l2);

      var styles = isValidScene && Array.isArray(scene.styles) ? scene.styles : null;
      var qualities = isValidScene && Array.isArray(scene.qualities) ? scene.qualities : null;
      assert(styles !== null && styles.length === 20, rowLabel + '（' + (l2 || '未命名') + '）应有 20 个风格词');
      assert(qualities !== null && qualities.length === 10, rowLabel + '（' + (l2 || '未命名') + '）应有 10 个质量词');
      if (styles) assert(styles.every(function (token) { return typeof token === 'string' && token.length > 0; }), rowLabel + '存在空风格词');
      if (qualities) assert(qualities.every(function (token) { return typeof token === 'string' && token.length > 0; }), rowLabel + '存在空质量词');
    });

    assert(l1Order.length === 10, '一级场景应为 10 个，实际 ' + l1Order.length + ' 个');
    assert(JSON.stringify(l1Order) === JSON.stringify(EXPECTED_L1_ORDER), '一级场景顺序必须与 xlsx 完全一致');
    assert(seenL2.size === 35, '二级场景应有 35 个且互不重复，实际 ' + seenL2.size + ' 个');
    assert(seenIds.size === scenes.length, '场景 id 必须唯一');
    assert(samples.every(function (src) { return typeof src === 'string' && src.indexOf('assets/') === 0; }), 'samples 只能包含 assets/ 下的本地路径');

    return {
      ok: issues.length === 0,
      issues: issues,
      scenes: scenes,
      diffusionModels: diffusion,
      llmModels: llms,
      samples: samples,
      l1Order: l1Order
    };
  }

  /* ---------------------------------------------------------
   * 初始化
   * ------------------------------------------------------- */
  function cacheDom() {
    var ids = [
      'promptField', 'promptInput', 'charCount', 'promptError',
      'generateBtn', 'generateSpinner', 'generateIcon', 'generateBtnLabel',
      'resultsPanel', 'resultCount', 'resultStatus', 'resultStatusText',
      'refreshBtn', 'refreshBtnLabel', 'resultsGrid', 'toast',
      'demoBadge', 'historyTrigger', 'historyBadge',
      'sidebarToggle', 'sidebarScroll',
      'referenceInput', 'referenceBtn', 'referencePreview', 'referenceBox',
      'autoPromptBtn',
      'aboutDialog', 'editDialog', 'editForm', 'editEyebrow', 'editTitle', 'editCloseBtn',
      'editCardIndex', 'editModelTag', 'editSceneTag', 'editPromptInput', 'editCharCount',
      'editError', 'editHint', 'editSaveBtn', 'editCancelBtn',
      'historyDialog', 'historyCloseBtn', 'historyBody', 'historyCount',
      'historyNotice', 'historyStorageNote', 'clearHistoryBtn',
      'cardTemplate'
    ];
    ids.forEach(function (id) {
      dom[id] = byId(id);
    });
    dom.dialogs = Array.prototype.slice.call(document.querySelectorAll('dialog'));
    dom.promptField = byId('promptField');
    dom.toast = byId('toast');
  }

  function init() {
    cacheDom();
    bindStaticEvents();

    var checked = validateDemoData();
    if (!checked.ok) {
      initDataError(checked.issues);
      return;
    }

    state.dataValid = true;
    state.scenes = checked.scenes;
    state.diffusionModels = checked.diffusionModels;
    state.llmModels = checked.llmModels;
    state.l1Order = checked.l1Order;
    state.samples = checked.samples.filter(function (src, index, list) {
      return list.indexOf(src) === index;
    });

    initModelDefaults();
    initSceneDefaults();
    dom.promptInput.value = state.prompt;
    state.autoPromptBase = state.prompt;
    updateWordCount();
    initHistoryStorage();
    initSelectControls();
    initSampleResults();
    renderResults();
    console.info('DEMO_DATA 校验通过：35 行 / 10 个一级 / 每行 20+10 个词 / 一级顺序一致。');
  }

  function initDataError(issues) {
    state.dataValid = false;
    state.dataError = issues[0] || '数据校验失败';
    state.prompt = dom.promptInput.value || '';

    dom.generateBtn.disabled = true;
    dom.generateBtn.classList.remove('is-loading');
    dom.generateSpinner.hidden = true;
    dom.generateIcon.hidden = false;
    dom.generateBtnLabel.textContent = '生成商品图';
    dom.refreshBtn.disabled = true;
    dom.resultCount.textContent = '共 0 张';
    dom.resultsGrid.setAttribute('aria-busy', 'false');
    dom.resultStatus.hidden = true;
    Array.prototype.forEach.call(document.querySelectorAll('.select__trigger, .history-trigger'), function (button) {
      button.disabled = true;
    });
    dom.promptInput.disabled = true;
    dom.resultsGrid.replaceChildren(buildEmptyState({
      kind: 'error',
      icon: 'alert',
      title: '演示数据加载失败',
      copy: 'data.js 未通过内置校验（需要 35 行场景、10 个一级场景、每行 20 个风格词 + 10 个质量词）。请重新运行 scripts/extract_xlsx.py 生成 data.js 后刷新页面。',
      actionLabel: '重新加载页面',
      action: function () { window.location.reload(); }
    }));
    console.error('DEMO_DATA 校验失败：' + state.dataError);
  }

  function initModelDefaults() {
    var diffusion = state.diffusionModels.find(function (model) { return model.id === 'sdxl'; }) || state.diffusionModels[0];
    var llm = state.llmModels.find(function (model) { return model.id === 'claude35'; }) || state.llmModels[0];
    state.diffusionId = diffusion.id;
    state.llmId = llm.id;
  }

  function initSceneDefaults() {
    state.l1 = state.l1Order[0];
    var firstScene = getScenesByL1(state.l1)[0];
    state.l2 = firstScene ? firstScene.l2 : '';
  }

  function initHistoryStorage() {
    state.historyStorageAvailable = detectLocalStorage();
    state.historyStorageIssue = !state.historyStorageAvailable;
    loadHistory();
    updateHistoryNote();
  }

  /* ---------------------------------------------------------
   * 自定义下拉
   * ------------------------------------------------------- */
  function registerSelect(key) {
    var selectEl = document.querySelector('.select[data-select="' + key + '"]');
    var trigger = selectEl.querySelector('.select__trigger');
    var menu = selectEl.querySelector('.select__menu');
    var valueEl = selectEl.querySelector('.select__value');
    var tagEl = selectEl.querySelector('.select__tag');

    var registry = {
      key: key,
      selectEl: selectEl,
      trigger: trigger,
      menu: menu,
      valueEl: valueEl,
      tagEl: tagEl,
      options: [],
      selectedIndex: 0,
      activeIndex: -1,
      open: false,
      onSelect: null
    };

    trigger.addEventListener('click', function () {
      if (registry.open) {
        closeSelect(key);
      } else {
        openSelect(key);
      }
    });

    trigger.addEventListener('keydown', function (event) {
      handleSelectKeydown(key, event);
    });

    menu.addEventListener('click', function (event) {
      var option = event.target.closest('.select__option');
      if (!option || !registry.menu.contains(option)) return;
      chooseOption(key, Number(option.dataset.index));
    });

    // 鼠标点选时也把焦点留在触发器上，关闭菜单后键盘位置不会丢失。
    menu.addEventListener('mousedown', function (event) {
      if (event.target.closest('.select__option')) event.preventDefault();
    });

    selects[key] = registry;
  }

  function fillSelect(key, options, selectedValue) {
    var registry = selects[key];
    if (!registry) return;
    if (registry.open) closeSelect(key);
    registry.options = options.slice();
    var nextIndex = registry.options.findIndex(function (option) { return option.value === selectedValue; });
    registry.selectedIndex = nextIndex >= 0 ? nextIndex : 0;
    registry.activeIndex = -1;
    registry.menu.replaceChildren();

    registry.options.forEach(function (option, index) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'select__option';
      button.id = key + '-option-' + index;
      button.setAttribute('role', 'option');
      button.setAttribute('tabindex', '-1');
      button.dataset.index = String(index);

      var label = createElement('span', 'select__option-label', option.label);
      var tag = createElement('span', 'select__option-tag', option.tag || '');
      var check = createIcon('check');
      check.classList.add('select__check');
      button.appendChild(label);
      button.appendChild(tag);
      button.appendChild(check);
      registry.menu.appendChild(button);
    });

    syncSelect(key);
  }

  function syncSelect(key) {
    var registry = selects[key];
    if (!registry) return;
    var option = registry.options[registry.selectedIndex];
    registry.valueEl.textContent = option ? option.label : '暂无选项';
    if (registry.tagEl) {
      registry.tagEl.textContent = option && option.tag ? option.tag : '';
    }
    Array.prototype.forEach.call(registry.menu.children, function (node, index) {
      var selected = index === registry.selectedIndex;
      node.classList.toggle('is-selected', selected);
      node.setAttribute('aria-selected', selected ? 'true' : 'false');
      node.classList.remove('is-active');
    });
    registry.trigger.removeAttribute('aria-activedescendant');
  }

  function setSelectValue(key, value) {
    var registry = selects[key];
    if (!registry) return;
    var index = registry.options.findIndex(function (option) { return option.value === value; });
    if (index < 0) return;
    if (registry.open) closeSelect(key);
    registry.selectedIndex = index;
    syncSelect(key);
  }

  function openSelect(key) {
    var registry = selects[key];
    if (!registry || !registry.options.length || registry.trigger.disabled) return;
    closeAllSelects(key);

    registry.open = true;
    registry.activeIndex = registry.selectedIndex;
    registry.selectEl.classList.add('is-open');
    registry.trigger.setAttribute('aria-expanded', 'true');
    registry.menu.hidden = false;
    updateActiveOption(key);
    positionSelectMenu(key);

    // 下一帧再校正一次，避免字体 / 布局尚未稳定造成误判。
    window.requestAnimationFrame(function () {
      if (registry.open) positionSelectMenu(key);
    });
  }

  function positionSelectMenu(key) {
    var registry = selects[key];
    if (!registry || !registry.open) return;
    var triggerRect = registry.trigger.getBoundingClientRect();
    var menuHeight = registry.menu.getBoundingClientRect().height;
    var boundTop = 8;
    var boundBottom = window.innerHeight - 8;

    if (window.matchMedia('(min-width: 1024px)').matches && dom.sidebarScroll) {
      var scrollRect = dom.sidebarScroll.getBoundingClientRect();
      boundTop = Math.max(boundTop, scrollRect.top + 4);
      boundBottom = Math.min(boundBottom, scrollRect.bottom - 4);
    }

    var spaceBelow = boundBottom - triggerRect.bottom;
    var spaceAbove = triggerRect.top - boundTop;
    var shouldOpenUp = spaceBelow < menuHeight + 8 && spaceAbove > spaceBelow;
    registry.menu.classList.toggle('select__menu--up', shouldOpenUp);

    if (!shouldOpenUp && spaceBelow >= 8) {
      registry.menu.style.maxHeight = Math.max(132, Math.min(280, Math.floor(spaceBelow - 8))) + 'px';
    } else if (shouldOpenUp && spaceAbove >= 8) {
      registry.menu.style.maxHeight = Math.max(132, Math.min(280, Math.floor(spaceAbove - 8))) + 'px';
    } else {
      registry.menu.style.maxHeight = '280px';
    }
    ensureActiveOptionVisible(key);
  }

  function closeSelect(key) {
    var registry = selects[key];
    if (!registry || !registry.open) return;
    registry.open = false;
    registry.activeIndex = -1;
    registry.selectEl.classList.remove('is-open');
    registry.trigger.setAttribute('aria-expanded', 'false');
    registry.trigger.removeAttribute('aria-activedescendant');
    registry.menu.hidden = true;
    registry.menu.classList.remove('select__menu--up');
    registry.menu.style.maxHeight = '';
    Array.prototype.forEach.call(registry.menu.children, function (node) {
      node.classList.remove('is-active');
    });
  }

  function closeAllSelects(exceptKey) {
    Object.keys(selects).forEach(function (key) {
      if (key !== exceptKey) closeSelect(key);
    });
  }

  function updateActiveOption(key) {
    var registry = selects[key];
    if (!registry || !registry.open) return;
    Array.prototype.forEach.call(registry.menu.children, function (node, index) {
      node.classList.toggle('is-active', index === registry.activeIndex);
    });
    if (registry.activeIndex >= 0 && registry.activeIndex < registry.options.length) {
      registry.trigger.setAttribute('aria-activedescendant', key + '-option-' + registry.activeIndex);
    }
    ensureActiveOptionVisible(key);
  }

  function ensureActiveOptionVisible(key) {
    var registry = selects[key];
    if (!registry || !registry.open || registry.activeIndex < 0) return;
    var optionEl = registry.menu.children[registry.activeIndex];
    if (!optionEl) return;
    var top = optionEl.offsetTop;
    var bottom = top + optionEl.offsetHeight;
    var viewTop = registry.menu.scrollTop;
    var viewBottom = viewTop + registry.menu.clientHeight;
    if (top < viewTop) {
      registry.menu.scrollTop = top;
    } else if (bottom > viewBottom) {
      registry.menu.scrollTop = bottom - registry.menu.clientHeight;
    }
  }

  function chooseOption(key, index) {
    var registry = selects[key];
    if (!registry || index < 0 || index >= registry.options.length) return;

    if (index === registry.selectedIndex) {
      closeSelect(key);
      registry.trigger.focus();
      return;
    }

    closeSelect(key);
    registry.selectedIndex = index;
    syncSelect(key);
    if (typeof registry.onSelect === 'function') {
      registry.onSelect(registry.options[index].value);
    }
    registry.trigger.focus();
  }

  function handleSelectKeydown(key, event) {
    var registry = selects[key];
    if (!registry) return;

    if (!registry.open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openSelect(key);
      }
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      registry.activeIndex = (registry.activeIndex + 1) % registry.options.length;
      updateActiveOption(key);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      registry.activeIndex = (registry.activeIndex - 1 + registry.options.length) % registry.options.length;
      updateActiveOption(key);
    } else if (event.key === 'Home') {
      event.preventDefault();
      registry.activeIndex = 0;
      updateActiveOption(key);
    } else if (event.key === 'End') {
      event.preventDefault();
      registry.activeIndex = registry.options.length - 1;
      updateActiveOption(key);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      chooseOption(key, registry.activeIndex < 0 ? registry.selectedIndex : registry.activeIndex);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeSelect(key);
      registry.trigger.focus();
    } else if (event.key === 'Tab') {
      closeSelect(key);
    }
  }

  function initSelectControls() {
    ['diffusion', 'llm', 'l1', 'l2'].forEach(registerSelect);

    var diffusionOptions = state.diffusionModels.map(function (model) {
      return { value: model.id, label: model.name, tag: model.tag || '' };
    });
    var llmOptions = state.llmModels.map(function (model) {
      return { value: model.id, label: model.name, tag: model.tag || '' };
    });
    var l1Options = state.l1Order.map(function (l1) {
      return { value: l1, label: l1, tag: '' };
    });
    var l2Options = getScenesByL1(state.l1).map(function (scene) {
      return { value: scene.l2, label: scene.l2, tag: '' };
    });

    fillSelect('diffusion', diffusionOptions, state.diffusionId);
    fillSelect('llm', llmOptions, state.llmId);
    fillSelect('l1', l1Options, state.l1);
    fillSelect('l2', l2Options, state.l2);

    selects.diffusion.onSelect = function (value) {
      state.diffusionId = value;
      handleConfigChangedDuringBatch();
    };

    selects.llm.onSelect = function (value) {
      state.llmId = value;
      handleConfigChangedDuringBatch();
    };

    selects.l1.onSelect = function (value) {
      state.l1 = value;
      var children = getScenesByL1(value);
      var first = children[0];
      state.l2 = first ? first.l2 : '';
      var nextL2Options = children.map(function (scene) {
        return { value: scene.l2, label: scene.l2, tag: '' };
      });
      fillSelect('l2', nextL2Options, state.l2);
      handleConfigChangedDuringBatch();
    };

    selects.l2.onSelect = function (value) {
      state.l2 = value;
      handleConfigChangedDuringBatch();
    };
  }

  /* ---------------------------------------------------------
   * 事件绑定（与数据无关的静态事件）
   * ------------------------------------------------------- */
  function bindStaticEvents() {
    dom.promptInput.addEventListener('input', handlePromptInput);
    dom.generateBtn.addEventListener('click', function () { startBatchFromControls('generate'); });
    dom.refreshBtn.addEventListener('click', function () { startBatchFromControls('refresh'); });
    dom.sidebarToggle.addEventListener('click', toggleSidebar);
    dom.referenceBtn.addEventListener('click', function () { dom.referenceInput.click(); });
    dom.referenceInput.addEventListener('change', handleReferenceFile);
    dom.autoPromptBtn.addEventListener('click', handleAutoPrompt);

    dom.editForm.addEventListener('submit', handleEditSubmit);
    dom.editPromptInput.addEventListener('input', handleEditInput);
    dom.editCancelBtn.addEventListener('click', function () { closeDialog(dom.editDialog, 'cancel'); });
    dom.editCloseBtn.addEventListener('click', function () { closeDialog(dom.editDialog, 'cancel'); });

    dom.historyTrigger.addEventListener('click', openHistoryDialog);
    dom.historyCloseBtn.addEventListener('click', function () { closeDialog(dom.historyDialog, 'close'); });
    dom.historyBody.addEventListener('click', handleHistoryBodyClick);
    dom.clearHistoryBtn.addEventListener('click', handleClearHistoryClick);

    dom.demoBadge.addEventListener('click', openAboutDialog);

    Array.prototype.forEach.call(document.querySelectorAll('[data-close-dialog]'), function (button) {
      button.addEventListener('click', function () {
        var dialog = button.closest('dialog');
        if (dialog) closeDialog(dialog, 'dismiss');
      });
    });

    document.addEventListener('pointerdown', function (event) {
      var openSelectEl = document.querySelector('.select.is-open');
      if (openSelectEl && !openSelectEl.contains(event.target)) {
        closeAllSelects();
      }
    });

    document.addEventListener('focusin', function (event) {
      var openSelectEl = document.querySelector('.select.is-open');
      if (openSelectEl && !openSelectEl.contains(event.target)) {
        closeAllSelects();
      }
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') closeAllSelects();
    });

    window.addEventListener('resize', function () { closeAllSelects(); });
    window.addEventListener('scroll', function () { closeAllSelects(); }, { passive: true });
    if (dom.sidebarScroll) {
      dom.sidebarScroll.addEventListener('scroll', function () { closeAllSelects(); }, { passive: true });
    }

    dom.editPromptInput.addEventListener('keydown', function (event) {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        dom.editForm.requestSubmit();
      }
    });

    dom.dialogs.forEach(setupDialog);
  }

  function getDialogFocusables(dialog) {
    var selector = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
    return Array.prototype.slice.call(dialog.querySelectorAll(selector)).filter(function (node) {
      return !node.hidden && node.getClientRects().length > 0;
    });
  }

  function setupDialog(dialog) {
    dialog.addEventListener('click', function (event) {
      if (event.target === dialog) {
        closeDialog(dialog, 'backdrop');
      }
    });

    // 原生 showModal 已让背景 inert，这里补上 Tab 循环的边界处理，
    // 避免焦点在最后一个控件后跳到浏览器工具栏。
    dialog.addEventListener('keydown', function (event) {
      if (event.key !== 'Tab') return;
      var focusables = getDialogFocusables(dialog);
      if (!focusables.length) {
        event.preventDefault();
        return;
      }
      var first = focusables[0];
      var last = focusables[focusables.length - 1];
      var active = document.activeElement;
      var inside = dialog.contains(active);

      if (event.shiftKey) {
        if (!inside || active === first) {
          event.preventDefault();
          last.focus();
        }
      } else if (!inside || active === last) {
        event.preventDefault();
        first.focus();
      }
    });

    dialog.addEventListener('close', function () {
      if (dialog === dom.editDialog) {
        state.editingCardId = null;
      }
      if (dialog === dom.historyDialog) {
        resetClearConfirm();
        hideHistoryNotice();
      }
      if (!document.querySelector('dialog[open]')) {
        document.documentElement.classList.remove('has-modal');
      }
    });
  }

  /* ---------------------------------------------------------
   * 场景 / 上下文
   * ------------------------------------------------------- */
  function getScenesByL1(l1) {
    return state.scenes.filter(function (scene) { return scene.l1 === l1; });
  }

  function getCurrentScene() {
    return state.scenes.find(function (scene) {
      return scene.l1 === state.l1 && scene.l2 === state.l2;
    }) || null;
  }

  function getCurrentContext() {
    var scene = getCurrentScene();
    var diffusion = state.diffusionModels.find(function (model) { return model.id === state.diffusionId; }) || state.diffusionModels[0];
    var llm = state.llmModels.find(function (model) { return model.id === state.llmId; }) || state.llmModels[0];
    if (!scene || !diffusion || !llm) return null;
    return {
      prompt: state.prompt,
      diffusion: diffusion,
      llm: llm,
      scene: scene
    };
  }

  function handleConfigChangedDuringBatch() {
    if (state.isBatchLoading) {
      abortBatch({ notify: true });
    }
  }

  /* ---------------------------------------------------------
   * 输入与字数
   * ------------------------------------------------------- */
  function handlePromptInput() {
    state.prompt = dom.promptInput.value;
    state.autoPromptBase = dom.promptInput.value;
    updateWordCount();
    if (dom.promptInput.value.trim()) {
      setPromptError(false);
    }
    handleConfigChangedDuringBatch();
  }

  function toggleSidebar() {
    var shell = byId('appShell');
    if (!shell || !dom.sidebarToggle) return;
    var collapsed = shell.classList.toggle('is-sidebar-collapsed');
    dom.sidebarToggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    dom.sidebarToggle.setAttribute('aria-label', collapsed ? '展开生成设置' : '折叠生成设置');
    dom.sidebarToggle.setAttribute('title', collapsed ? '展开生成设置' : '折叠生成设置');
    closeAllSelects();
  }

  function handleReferenceFile() {
    var file = dom.referenceInput.files && dom.referenceInput.files[0];
    if (!file) return;
    if (file.type && file.type.indexOf('image/') !== 0) {
      showToast('请选择图片文件');
      dom.referenceInput.value = '';
      return;
    }
    if (state.referenceObjectUrl) {
      URL.revokeObjectURL(state.referenceObjectUrl);
    }
    state.referenceObjectUrl = URL.createObjectURL(file);
    dom.referencePreview.src = state.referenceObjectUrl;
    dom.referencePreview.hidden = false;
    dom.referenceBox.classList.add('has-image');
    var label = dom.referenceBtn.querySelector('span');
    if (label) label.textContent = '更换参考图';
    // 允许用户再次选择同一个文件。
    dom.referenceInput.value = '';
  }

  function handleAutoPrompt() {
    if (!state.dataValid) return;
    var scene = getCurrentScene();
    if (!scene) return;

    var base = String(state.autoPromptBase == null ? '' : state.autoPromptBase).trim();
    if (!base) {
      base = '马克杯';
      state.autoPromptBase = base;
    }

    var parts = [base];
    if (scene.l2) parts.push(scene.l2 + '场景');
    if (scene.styles && scene.styles[0]) parts.push(scene.styles[0]);
    if (scene.qualities && scene.qualities[0]) parts.push(scene.qualities[0]);
    parts.push('主体清晰', '光线柔和');

    var suggestion = parts.join('，');
    dom.promptInput.value = suggestion;
    state.prompt = suggestion;
    updateWordCount();
    setPromptError(false);
    handleConfigChangedDuringBatch();
    dom.promptInput.focus();
    try {
      var length = suggestion.length;
      dom.promptInput.setSelectionRange(length, length);
    } catch (error) {
      // 极少数环境不支持 setSelectionRange，不影响输入。
    }
  }

  function updateWordCount() {
    dom.charCount.textContent = countCharacters(dom.promptInput.value) + ' 字';
  }

  function setPromptError(show) {
    dom.promptError.hidden = !show;
    dom.promptField.classList.toggle('is-invalid', show);
    dom.promptInput.setAttribute('aria-invalid', show ? 'true' : 'false');
  }

  /* ---------------------------------------------------------
   * 抽词 / 提示词 / 抽图
   * ------------------------------------------------------- */
  function drawCombinationsForScene(scene, count) {
    var lastUsed = state.lastUsedByScene.get(scene.id) || { styles: [], qualities: [] };
    var stylePool = scene.styles.filter(function (style) { return lastUsed.styles.indexOf(style) === -1; });
    var qualityPool = scene.qualities.filter(function (quality) { return lastUsed.qualities.indexOf(quality) === -1; });

    if (stylePool.length < count) stylePool = scene.styles.slice();
    if (qualityPool.length < count) qualityPool = scene.qualities.slice();

    var styles = shuffle(stylePool).slice(0, count);
    var qualities = shuffle(qualityPool).slice(0, count);

    return styles.map(function (style, index) {
      return { style: style, quality: qualities[index] };
    });
  }

  function buildPrompt(input) {
    var profile = LLM_PROMPT_PROFILES[input.llmId] || LLM_PROMPT_PROFILES[FALLBACK_LLM];
    var sceneText = input.l1 + '·' + input.l2;
    var subject = String(input.prompt).trim().replace(/\r?\n/g, ' ');
    var qualityHasWatermark = input.quality.indexOf('无水印') !== -1;
    var limit = qualityHasWatermark
      ? '不出现文字、logo 及多余装饰'
      : '不出现文字、水印、logo 及多余装饰';

    var compose = function (opener, frame) {
      return opener(sceneText) +
        '【场景】' + sceneText + '；' +
        '【主体】' + subject + '；' +
        '【风格】' + input.style + '；' +
        '【质量要求】' + input.quality + '；' +
        '【画面】' + frame + '；' +
        '【限制】' + limit + '。';
    };

    var full = compose(profile.opener, profile.frame);
    if (full.length > 160) {
      var compact = compose(profile.compactOpener, profile.compactFrame);
      if (compact.length < full.length) return compact;
    }
    return full;
  }

  function isSafeImageSrc(src) {
    return typeof src === 'string' && (
      src.indexOf('assets/samples/') === 0 ||
      src.indexOf('data:image/svg+xml;base64,') === 0 ||
      src.indexOf('data:image/jpeg;base64,') === 0 ||
      src.indexOf('data:image/png;base64,') === 0 ||
      src.indexOf('data:image/webp;base64,') === 0
    );
  }

  function pickBatchImages(exclude) {
    var all = state.samples.slice();
    if (!all.length) return [];
    var excluded = new Set(exclude || []);
    var pool = all.filter(function (src) { return !excluded.has(src); });
    if (pool.length < CARDS_PER_BATCH) {
      pool = pool.concat(shuffle(all.filter(function (src) { return excluded.has(src); })));
    }
    return shuffle(pool).slice(0, CARDS_PER_BATCH);
  }

  function pickSingleImage(card) {
    var excluded = new Set();
    state.cards.forEach(function (item) { excluded.add(item.image); });
    state.pendingImages.forEach(function (src) { excluded.add(src); });

    var pool = state.samples.filter(function (src) { return !excluded.has(src); });
    if (!pool.length) {
      pool = state.samples.filter(function (src) { return src !== card.image; });
    }
    if (!pool.length) return '';
    return shuffle(pool)[0];
  }

  /* ---------------------------------------------------------
   * 程序化占位 SVG（无样张 / 加载失败时使用）
   * ------------------------------------------------------- */
  function buildPlaceholderSvg(cardLike, variant) {
    var seedText = [cardLike.l1, cardLike.l2, cardLike.style, cardLike.quality, variant, cardLike.id || ''].join('|');
    var seed = hashString(seedText);
    var rnd = makeRandom(seed);
    var palette = PLACEHOLDER_PALETTES[seed % PLACEHOLDER_PALETTES.length];
    var shapeKind = seed % 3;
    var tilt = (rnd() * 5 - 2.5).toFixed(2);
    var centerX = 500 + Math.round(rnd() * 46 - 23);
    var baseY = 786;
    var haloX = 300 + Math.round(rnd() * 420);
    var haloY = 210 + Math.round(rnd() * 110);
    var haloR = 230 + Math.round(rnd() * 70);
    var ringX = 700 + Math.round(rnd() * 90 - 45);
    var ringY = 360 + Math.round(rnd() * 60 - 30);
    var accentX = 120 + Math.round(rnd() * 140);
    var accentY = 610 + Math.round(rnd() * 80);

    var styleText = escapeXml(cardLike.style);
    var sceneText = escapeXml(cardLike.l1 + ' · ' + cardLike.l2);
    var qualityText = escapeXml(cardLike.quality);
    var styleSize = cardLike.style.length > 9 ? 44 : 54;

    var shape = '';
    if (shapeKind === 0) {
      shape =
        '<ellipse cx="0" cy="18" rx="250" ry="36" fill="' + palette.dark + '" opacity=".16"/>' +
        '<path d="M-118 -258 H118 L106 -46 Q102 0 74 0 H-74 Q-102 0 -106 -46 Z" fill="url(#obj)"/>' +
        '<path d="M122 -212 C222 -218 236 -104 118 -66" fill="none" stroke="' + palette.shape + '" stroke-width="30" stroke-linecap="round"/>' +
        '<ellipse cx="0" cy="-258" rx="118" ry="28" fill="' + palette.dark + '"/>' +
        '<ellipse cx="0" cy="-254" rx="100" ry="21" fill="' + palette.accent + '"/>' +
        '<path d="M-74 -56 Q-70 -22 -44 -18" fill="none" stroke="' + palette.accent + '" stroke-width="14" stroke-linecap="round" opacity=".38"/>' +
        '<path d="M-26 -312 C-50 -338 -4 -356 -26 -386" fill="none" stroke="' + palette.accent + '" stroke-width="10" stroke-linecap="round" opacity=".5"/>' +
        '<path d="M24 -326 C2 -350 46 -368 22 -398" fill="none" stroke="' + palette.accent + '" stroke-width="9" stroke-linecap="round" opacity=".38"/>';
    } else if (shapeKind === 1) {
      shape =
        '<ellipse cx="0" cy="18" rx="180" ry="30" fill="' + palette.dark + '" opacity=".16"/>' +
        '<rect x="-88" y="-356" width="176" height="356" rx="46" fill="url(#obj)"/>' +
        '<rect x="-44" y="-432" width="88" height="92" rx="18" fill="' + palette.shape + '"/>' +
        '<rect x="-42" y="-462" width="84" height="34" rx="11" fill="' + palette.dark + '"/>' +
        '<rect x="-58" y="-238" width="116" height="102" rx="13" fill="' + palette.accent + '" opacity=".82"/>' +
        '<path d="M-32 -198 H32 M-32 -170 H14" fill="none" stroke="' + palette.dark + '" stroke-width="9" stroke-linecap="round" opacity=".42"/>' +
        '<path d="M-56 -296 V-108" fill="none" stroke="' + palette.accent + '" stroke-width="12" stroke-linecap="round" opacity=".34"/>';
    } else {
      shape =
        '<ellipse cx="0" cy="18" rx="230" ry="34" fill="' + palette.dark + '" opacity=".16"/>' +
        '<rect x="-152" y="-318" width="304" height="318" rx="22" fill="url(#obj)"/>' +
        '<path d="M-152 -246 H152" fill="none" stroke="' + palette.accent + '" stroke-width="6" opacity=".32"/>' +
        '<rect x="-116" y="-214" width="232" height="126" rx="13" fill="' + palette.accent + '" opacity=".86"/>' +
        '<path d="M-70 -164 H70 M-70 -134 H26" fill="none" stroke="' + palette.dark + '" stroke-width="11" stroke-linecap="round" opacity=".42"/>' +
        '<circle cx="88" cy="-54" r="20" fill="' + palette.accent + '" opacity=".58"/>';
    }

    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000">' +
        '<defs>' +
          '<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">' +
            '<stop offset="0" stop-color="' + palette.bg1 + '"/>' +
            '<stop offset="1" stop-color="' + palette.bg2 + '"/>' +
          '</linearGradient>' +
          '<linearGradient id="obj" x1="0" y1="0" x2="1" y2="1">' +
            '<stop offset="0" stop-color="' + palette.shape + '"/>' +
            '<stop offset="1" stop-color="' + palette.dark + '"/>' +
          '</linearGradient>' +
        '</defs>' +
        '<rect width="1000" height="1000" fill="url(#bg)"/>' +
        '<circle cx="' + haloX + '" cy="' + haloY + '" r="' + haloR + '" fill="' + palette.halo + '" opacity=".78"/>' +
        '<rect x="' + accentX + '" y="' + accentY + '" width="190" height="190" rx="48" fill="' + palette.accent + '" opacity=".32" transform="rotate(' + Math.round(seed % 31 - 15) + ' ' + accentX + ' ' + accentY + ')"/>' +
        '<g fill="none" stroke="' + palette.dark + '" stroke-width="2.5" opacity=".22">' +
          '<circle cx="' + ringX + '" cy="' + ringY + '" r="132"/>' +
          '<circle cx="' + ringX + '" cy="' + ringY + '" r="170"/>' +
          '<circle cx="' + ringX + '" cy="' + ringY + '" r="208"/>' +
        '</g>' +
        '<g fill="' + palette.accent + '" opacity=".78">' +
          '<circle cx="' + (880 - Math.round(rnd() * 30)) + '" cy="' + (110 + Math.round(rnd() * 30)) + '" r="7"/>' +
          '<circle cx="' + (120 + Math.round(rnd() * 20)) + '" cy="' + (720 + Math.round(rnd() * 20)) + '" r="5"/>' +
          '<circle cx="' + (330 + Math.round(rnd() * 30)) + '" cy="' + (170 + Math.round(rnd() * 25)) + '" r="4"/>' +
        '</g>' +
        '<g transform="translate(' + centerX + ' ' + baseY + ') rotate(' + tilt + ')">' + shape + '</g>' +
        '<g>' +
          '<rect x="382" y="40" width="136" height="48" rx="24" fill="#ffffff" opacity=".82"/>' +
          '<circle cx="409" cy="64" r="6" fill="' + palette.shape + '"/>' +
          '<text x="426" y="72" font-family="PingFang SC, Microsoft YaHei, Noto Sans SC, sans-serif" font-size="24" font-weight="600" fill="' + palette.ink + '">示例图</text>' +
        '</g>' +
        '<path d="M72 832 H928" fill="none" stroke="' + palette.dark + '" stroke-width="2" opacity=".18"/>' +
        '<text x="500" y="894" text-anchor="middle" font-family="PingFang SC, Microsoft YaHei, Noto Sans SC, sans-serif" font-size="' + styleSize + '" font-weight="700" letter-spacing="2" fill="' + palette.ink + '">' + styleText + '</text>' +
        '<text x="500" y="936" text-anchor="middle" font-family="PingFang SC, Microsoft YaHei, Noto Sans SC, sans-serif" font-size="23" font-weight="500" fill="' + palette.ink + '" opacity=".8">' + sceneText + '</text>' +
        '<text x="500" y="970" text-anchor="middle" font-family="PingFang SC, Microsoft YaHei, Noto Sans SC, sans-serif" font-size="20" font-weight="500" fill="' + palette.ink + '" opacity=".6">' + qualityText + '</text>' +
      '</svg>';

    return svgToDataUri(svg);
  }

  function svgToDataUri(svg) {
    var bytes = new TextEncoder().encode(svg);
    var binary = '';
    var chunkSize = 0x8000;
    for (var i = 0; i < bytes.length; i += chunkSize) {
      var chunk = bytes.subarray(i, i + chunkSize);
      binary += String.fromCharCode.apply(null, chunk);
    }
    return 'data:image/svg+xml;base64,' + window.btoa(binary);
  }

  function buildPlaceholderSrc(cardLike, variant) {
    return buildPlaceholderSvg(cardLike, variant);
  }

  /* ---------------------------------------------------------
   * 卡片数据 / 渲染
   * ------------------------------------------------------- */
  function createCardData(context, combo, image, isSample, variant) {
    var card = {
      id: makeId('card'),
      l1: context.scene.l1,
      l2: context.scene.l2,
      sceneId: context.scene.id,
      style: combo.style,
      quality: combo.quality,
      modelId: context.diffusion.id,
      modelName: context.diffusion.name,
      llmId: context.llm.id,
      llmName: context.llm.name,
      prompt: '',
      image: isSafeImageSrc(image) ? image : '',
      sourcePrompt: context.prompt,
      isSample: Boolean(isSample),
      loading: false,
      regenVariant: typeof variant === 'number' ? variant : 0,
      imageFallback: false
    };

    card.prompt = buildPrompt({
      prompt: context.prompt,
      l1: card.l1,
      l2: card.l2,
      style: card.style,
      quality: card.quality,
      llmId: card.llmId
    });

    if (!card.image) {
      card.image = buildPlaceholderSrc(card, card.regenVariant);
      card.imageFallback = true;
    }
    return card;
  }

  function initSampleResults() {
    var context = getCurrentContext();
    if (!context) return;
    var scene = context.scene;
    var combos = [0, 1, 2, 3].map(function (index) {
      return { style: scene.styles[index], quality: scene.qualities[index] };
    });
    state.lastUsedByScene.set(scene.id, {
      styles: combos.map(function (combo) { return combo.style; }),
      qualities: combos.map(function (combo) { return combo.quality; })
    });

    var initialImages = state.samples.slice(0, CARDS_PER_BATCH);
    state.drawSerial = 1;
    state.cards = combos.map(function (combo, index) {
      return createCardData(context, combo, initialImages[index] || '', true, state.drawSerial + index);
    });
    state.resultsEpoch += 1;
  }

  function buildImageAlt(card, number) {
    return (card.isSample ? '示例图' : '生成图') + '：' + card.l1 + '·' + card.l2 +
      '，风格' + card.style + '，质量' + card.quality + '，第 ' + number + ' 张';
  }

  function ensureCardImage(card) {
    if (!isSafeImageSrc(card.image)) {
      card.image = buildPlaceholderSrc(card, (card.regenVariant || 0) + 1);
      card.imageFallback = true;
    }
  }

  function bindImageFallback(img, card) {
    img.addEventListener('error', function () {
      if (img.dataset.fallbackApplied === '1') return;
      img.dataset.fallbackApplied = '1';
      var fallback = buildPlaceholderSrc(card, (card.regenVariant || 0) + 17 + (state.drawSerial % 7));
      card.image = fallback;
      card.imageFallback = true;
      img.src = fallback;
    }, { once: true });
  }

  function createCardElement(card, index) {
    ensureCardImage(card);
    var fragment = dom.cardTemplate.content.cloneNode(true);
    var article = fragment.querySelector('.card');
    var media = fragment.querySelector('.card__media');
    var img = fragment.querySelector('.card__img');
    var indexBadge = fragment.querySelector('.card__index');
    var sampleBadge = fragment.querySelector('.card__sample');
    var mediaState = fragment.querySelector('.card__media-state');
    var modelTag = fragment.querySelector('.tag--model');
    var sceneTag = fragment.querySelector('.tag--scene');
    var promptEl = fragment.querySelector('.card__prompt');
    var editBtn = fragment.querySelector('.card__edit');
    var downloadBtn = fragment.querySelector('[data-card-action="download"]');
    var redrawBtn = fragment.querySelector('[data-card-action="redraw"]');
    var modifierForm = fragment.querySelector('.card__modifier-form');
    var modifierInput = fragment.querySelector('.card__modifier-input');
    var applyBtn = fragment.querySelector('.card__apply-btn');

    article.dataset.cardId = card.id;
    if (card.image) {
      article.style.setProperty('--card-image', 'url("' + card.image.replace(/"/g, '%22') + '")');
    }
    article.style.setProperty('--i', String(index % 4));
    article.classList.toggle('is-loading', Boolean(card.loading));
    article.setAttribute('aria-busy', card.loading ? 'true' : 'false');
    article.setAttribute('aria-label', '第 ' + (index + 1) + ' 张' + (card.isSample ? '示例' : '生成') + '结果');

    indexBadge.textContent = '#' + (index + 1);
    indexBadge.hidden = true;
    sampleBadge.hidden = false;
    sampleBadge.textContent = card.isSample ? '示例' : '生成';

    img.alt = buildImageAlt(card, index + 1);
    img.dataset.fallbackApplied = card.imageFallback ? '1' : '0';
    bindImageFallback(img, card);
    img.src = card.image;
    if (media) media.dataset.state = card.loading ? 'loading' : 'idle';

    mediaState.hidden = !card.loading;
    modelTag.textContent = card.modelName;
    sceneTag.textContent = card.l2;
    promptEl.textContent = card.prompt;

    editBtn.disabled = Boolean(card.loading);
    editBtn.setAttribute('aria-label', '编辑第 ' + (index + 1) + ' 张图的提示词');
    editBtn.addEventListener('click', function () {
      openEditDialog(card.id);
    });

    if (redrawBtn) {
      redrawBtn.disabled = Boolean(card.loading);
      redrawBtn.setAttribute('aria-label', '重绘第 ' + (index + 1) + ' 张商品图');
      redrawBtn.setAttribute('title', '重绘');
      redrawBtn.addEventListener('click', function () {
        openEditDialog(card.id);
      });
    }

    if (downloadBtn) {
      downloadBtn.disabled = Boolean(card.loading);
      downloadBtn.setAttribute('aria-label', '下载第 ' + (index + 1) + ' 张商品图');
      downloadBtn.setAttribute('title', '下载');
      downloadBtn.addEventListener('click', function () {
        downloadCardImage(card.id, index);
      });
    }

    if (modifierInput) modifierInput.disabled = Boolean(card.loading);
    if (applyBtn) applyBtn.disabled = Boolean(card.loading);
    if (modifierForm) {
      modifierForm.addEventListener('submit', function (event) {
        event.preventDefault();
        applyCardModifier(card.id);
      });
    }

    return article;
  }

  function downloadCardImage(cardId, index) {
    var card = state.cards.find(function (item) { return item.id === cardId; });
    if (!card || !card.image) return;
    var src = card.image;
    var extension = 'jpg';
    if (src.indexOf('data:image/svg+xml') === 0 || /\.svg(\?|$)/i.test(src)) {
      extension = 'svg';
    } else if (src.indexOf('data:image/png') === 0 || /\.png(\?|$)/i.test(src)) {
      extension = 'png';
    } else if (src.indexOf('data:image/webp') === 0 || /\.webp(\?|$)/i.test(src)) {
      extension = 'webp';
    }
    var anchor = document.createElement('a');
    anchor.href = src;
    anchor.download = '商品图-' + (index + 1) + '.' + extension;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  function applyCardModifier(cardId) {
    if (!state.dataValid || state.isBatchLoading) return;
    var cardIndex = state.cards.findIndex(function (item) { return item.id === cardId; });
    if (cardIndex < 0) return;
    var card = state.cards[cardIndex];
    if (card.loading) return;

    var cardEl = findCardElement(cardId);
    var input = cardEl ? cardEl.querySelector('.card__modifier-input') : null;
    if (!input) return;
    var modifier = input.value.trim();
    if (!modifier) {
      input.focus();
      return;
    }
    var basePrompt = card.prompt.replace(/[。\s]+$/, '');
    var newPrompt = basePrompt + '；追加修改：' + modifier + '。';
    beginSingleRegeneration(card, newPrompt);
  }

  function makeSkeletonCard() {
    var card = createElement('div', 'skeleton-card');
    card.setAttribute('aria-hidden', 'true');
    var media = createElement('div', 'skeleton-media');
    var body = createElement('div', 'skeleton-body');
    var row = createElement('div', 'skeleton-row');
    row.appendChild(createElement('span', 'skeleton-chip'));
    row.appendChild(createElement('span', 'skeleton-chip skeleton-chip--short'));
    body.appendChild(row);
    body.appendChild(createElement('div', 'skeleton-line skeleton-line--long'));
    body.appendChild(createElement('div', 'skeleton-line skeleton-line--mid'));
    body.appendChild(createElement('div', 'skeleton-line skeleton-line--short'));
    var foot = createElement('div', 'skeleton-foot');
    foot.appendChild(createElement('span', 'skeleton-action'));
    body.appendChild(foot);
    card.appendChild(media);
    card.appendChild(body);
    return card;
  }

  function buildEmptyState(options) {
    var wrap = createElement('div', 'empty-state' + (options.kind === 'error' ? ' empty-state--error' : ''));
    var iconWrap = createElement('span', 'empty-state__icon');
    iconWrap.appendChild(createIcon(options.icon || 'image'));
    wrap.appendChild(iconWrap);
    wrap.appendChild(createElement('h3', 'empty-state__title', options.title));
    wrap.appendChild(createElement('p', 'empty-state__copy', options.copy));
    if (options.actionLabel && typeof options.action === 'function') {
      var actionWrap = createElement('div', 'empty-state__action');
      var button = createElement('button', 'btn btn--quiet', options.actionLabel);
      button.type = 'button';
      button.addEventListener('click', options.action);
      actionWrap.appendChild(button);
      wrap.appendChild(actionWrap);
    }
    return wrap;
  }

  function renderResults() {
    dom.resultsGrid.replaceChildren();

    if (!state.dataValid) return;

    if (state.isBatchLoading) {
      dom.resultCount.textContent = '共 4 张';
      for (var i = 0; i < CARDS_PER_BATCH; i += 1) {
        dom.resultsGrid.appendChild(makeSkeletonCard());
      }
      dom.resultsGrid.setAttribute('aria-busy', 'true');
    } else {
      var count = state.cards.length;
      dom.resultCount.textContent = '共 ' + count + ' 张';
      dom.resultsGrid.setAttribute('aria-busy', 'false');
      if (!count) {
        dom.resultsGrid.appendChild(buildEmptyState({
          kind: 'empty',
          icon: 'image',
          title: '还没有生成结果',
          copy: '在左侧写下商品词，选择模型与场景，点击「生成商品图」开始。'
        }));
      } else {
        state.cards.forEach(function (card, index) {
          dom.resultsGrid.appendChild(createCardElement(card, index));
        });
      }
    }
    updateBusyUi();
  }

  function setResultStatus(text) {
    dom.resultStatusText.textContent = text;
    dom.resultStatus.hidden = false;
  }

  function hideResultStatus() {
    dom.resultStatus.hidden = true;
  }

  function updateBusyUi() {
    var loadingCards = state.cards.filter(function (card) { return card.loading; });
    var hasSingleLoading = loadingCards.length > 0;
    var busy = state.isBatchLoading || hasSingleLoading;

    dom.generateBtn.disabled = !state.dataValid || busy;
    dom.generateBtn.classList.toggle('is-loading', state.isBatchLoading);
    dom.generateSpinner.hidden = !state.isBatchLoading;
    dom.generateIcon.hidden = state.isBatchLoading;
    dom.generateBtnLabel.textContent = state.isBatchLoading ? '正在生成…' : '生成商品图';
    dom.generateBtn.setAttribute('aria-busy', state.isBatchLoading ? 'true' : 'false');

    dom.refreshBtn.disabled = !state.dataValid || busy || state.cards.length === 0;

    if (!state.dataValid) {
      hideResultStatus();
      return;
    }

    if (state.isBatchLoading) {
      setResultStatus('正在生成');
      return;
    }

    if (hasSingleLoading) {
      if (loadingCards.length === 1) {
        var index = state.cards.findIndex(function (card) { return card.loading; });
        setResultStatus('正在重绘 #' + (index + 1));
      } else {
        setResultStatus('正在重绘 ' + loadingCards.length + ' 张');
      }
    } else {
      hideResultStatus();
    }
  }

  /* ---------------------------------------------------------
   * 批量生成 / 换一批
   * ------------------------------------------------------- */
  function isBusy() {
    return state.isBatchLoading || state.cards.some(function (card) { return card.loading; });
  }

  function startBatchFromControls(kind) {
    if (!state.dataValid || isBusy()) return;

    var rawPrompt = dom.promptInput.value;
    if (!rawPrompt.trim()) {
      setPromptError(true);
      dom.promptInput.focus();
      return;
    }

    state.prompt = rawPrompt.trim();
    setPromptError(false);
    if (kind === 'refresh' && !state.cards.length) return;
    startBatchGeneration();
  }

  function startBatchGeneration() {
    if (!state.dataValid || isBusy()) return;
    var context = getCurrentContext();
    if (!context) {
      showToast('当前场景不可用，请重新选择。');
      return;
    }

    var scene = context.scene;
    var combos = drawCombinationsForScene(scene, CARDS_PER_BATCH);
    var exclude = state.cards.map(function (card) { return card.image; });
    state.pendingImages.forEach(function (src) { exclude.push(src); });
    var images = pickBatchImages(exclude);

    var token = state.batchToken + 1;
    state.batchToken = token;
    state.isBatchLoading = true;
    state.resultsEpoch += 1; // 使任何旧的单张重绘回调失效
    state.drawSerial += 1;
    var drawSerial = state.drawSerial;

    renderResults(); // 4 张骨架屏
    var delay = randomInt(BATCH_DELAY_MIN, BATCH_DELAY_MAX);

    state.batchTimer = window.setTimeout(function () {
      state.batchTimer = null;
      if (token !== state.batchToken || !state.isBatchLoading) return;

      var cards = combos.map(function (combo, index) {
        return createCardData(context, combo, images[index] || '', false, drawSerial * 10 + index);
      });

      state.lastUsedByScene.set(scene.id, {
        styles: combos.map(function (combo) { return combo.style; }),
        qualities: combos.map(function (combo) { return combo.quality; })
      });

      state.cards = cards;
      state.isBatchLoading = false;
      state.resultsEpoch += 1;
      renderResults();

      var saved = recordHistory(context, cards);
      if (dom.historyDialog.open) {
        renderHistory();
        showHistoryNotice('已新增一条生成记录');
      } else if (saved) {
        showToast('已生成 4 张不同风格的图片');
      } else {
        showToast('已生成 4 张；本地存储不可用，历史仅保留在本次会话');
      }
    }, delay);
  }

  function abortBatch(options) {
    var opts = options || {};
    if (!state.isBatchLoading) return;

    state.batchToken += 1;
    if (state.batchTimer !== null) {
      window.clearTimeout(state.batchTimer);
      state.batchTimer = null;
    }
    state.isBatchLoading = false;

    if (opts.rerender !== false) renderResults();
    if (opts.notify) showToast('配置已变更，本次生成已取消');
  }

  function stopBatchSilently() {
    if (!state.isBatchLoading) return;
    state.batchToken += 1;
    if (state.batchTimer !== null) {
      window.clearTimeout(state.batchTimer);
      state.batchTimer = null;
    }
    state.isBatchLoading = false;
  }

  /* ---------------------------------------------------------
   * 单张编辑与局部重绘
   * ------------------------------------------------------- */
  function openEditDialog(cardId) {
    if (!state.dataValid || state.isBatchLoading) return;
    var cardIndex = state.cards.findIndex(function (card) { return card.id === cardId; });
    if (cardIndex < 0) return;
    var card = state.cards[cardIndex];
    if (card.loading) return;

    closeAllSelects();
    state.editingCardId = cardId;

    dom.editEyebrow.textContent = '单张重绘 · 第 ' + (cardIndex + 1) + ' 张';
    dom.editCardIndex.textContent = '#' + (cardIndex + 1);
    dom.editModelTag.textContent = card.modelName;
    dom.editSceneTag.textContent = card.l2;
    dom.editPromptInput.value = card.prompt;
    dom.editPromptInput.setAttribute('aria-invalid', 'false');
    dom.editError.hidden = true;
    dom.editPromptInput.classList.remove('is-invalid');
    updateEditCharCount();

    openDialog(dom.editDialog);
    window.requestAnimationFrame(function () {
      if (!dom.editDialog.open) return;
      dom.editPromptInput.focus();
      var length = dom.editPromptInput.value.length;
      try {
        dom.editPromptInput.setSelectionRange(length, length);
      } catch (error) {
        // 极少数环境不支持 setSelectionRange，不影响编辑。
      }
    });
  }

  function handleEditInput() {
    updateEditCharCount();
    if (dom.editPromptInput.value.trim()) {
      setEditError(false);
    }
  }

  function updateEditCharCount() {
    dom.editCharCount.textContent = countCharacters(dom.editPromptInput.value) + ' 字';
  }

  function setEditError(show) {
    dom.editError.hidden = !show;
    dom.editPromptInput.classList.toggle('is-invalid', show);
    dom.editPromptInput.setAttribute('aria-invalid', show ? 'true' : 'false');
  }

  function handleEditSubmit(event) {
    event.preventDefault();
    var cardId = state.editingCardId;
    if (!cardId) return;
    var card = state.cards.find(function (item) { return item.id === cardId; });
    if (!card) {
      closeDialog(dom.editDialog, 'cancel');
      return;
    }

    var newPrompt = dom.editPromptInput.value.trim();
    if (!newPrompt) {
      setEditError(true);
      dom.editPromptInput.focus();
      return;
    }

    setEditError(false);
    closeDialog(dom.editDialog, 'save');
    beginSingleRegeneration(card, newPrompt);
  }

  function beginSingleRegeneration(card, newPrompt) {
    if (!state.dataValid || state.isBatchLoading) return;

    var epoch = state.resultsEpoch;
    var cardId = card.id;
    var chosenImage = pickSingleImage(card);
    if (chosenImage) state.pendingImages.add(chosenImage);

    state.drawSerial += 1;
    var variant = state.drawSerial;
    var delay = randomInt(SINGLE_DELAY_MIN, SINGLE_DELAY_MAX);

    card.loading = true;
    setCardLoadingUi(cardId, true);
    updateBusyUi();

    var timer = window.setTimeout(function () {
      state.singleTimers.delete(cardId);
      if (chosenImage) state.pendingImages.delete(chosenImage);
      if (epoch !== state.resultsEpoch) return;

      var currentIndex = state.cards.findIndex(function (item) { return item.id === cardId; });
      if (currentIndex < 0) return;
      var currentCard = state.cards[currentIndex];
      currentCard.prompt = newPrompt;
      currentCard.image = chosenImage || buildPlaceholderSrc(currentCard, variant);
      currentCard.imageFallback = !chosenImage;
      currentCard.isSample = false;
      currentCard.loading = false;
      currentCard.regenVariant = (currentCard.regenVariant || 0) + 1;

      var oldEl = findCardElement(cardId);
      var newEl = createCardElement(currentCard, currentIndex);
      if (oldEl && oldEl.parentNode === dom.resultsGrid) {
        oldEl.replaceWith(newEl);
      } else {
        renderResults();
      }
      updateBusyUi();
      showToast('已重新生成这张');
    }, delay);

    state.singleTimers.set(cardId, timer);
  }

  function cancelAllSingleRegens() {
    state.singleTimers.forEach(function (timer) {
      window.clearTimeout(timer);
    });
    state.singleTimers.clear();
    state.pendingImages.clear();
    state.cards.forEach(function (card) { card.loading = false; });
  }

  function findCardElement(cardId) {
    var nodes = dom.resultsGrid.querySelectorAll('.card');
    for (var i = 0; i < nodes.length; i += 1) {
      if (nodes[i].dataset.cardId === cardId) return nodes[i];
    }
    return null;
  }

  function setCardLoadingUi(cardId, loading) {
    var cardEl = findCardElement(cardId);
    if (!cardEl) return;
    cardEl.classList.toggle('is-loading', loading);
    cardEl.setAttribute('aria-busy', loading ? 'true' : 'false');
    var overlay = cardEl.querySelector('.card__media-state');
    if (overlay) overlay.hidden = !loading;
    var editButton = cardEl.querySelector('.card__edit');
    if (editButton) editButton.disabled = loading || state.isBatchLoading;
    var controls = cardEl.querySelectorAll('.card__action, .card__modifier-input, .card__apply-btn');
    Array.prototype.forEach.call(controls, function (control) {
      control.disabled = loading || state.isBatchLoading;
    });
  }

  /* ---------------------------------------------------------
   * 通用弹层
   * ------------------------------------------------------- */
  function openDialog(dialog) {
    closeAllSelects();
    hideToast();
    if (dialog.open) return;
    dom.dialogs.forEach(function (other) {
      if (other !== dialog && other.open) other.close('replaced');
    });
    dialog.showModal();
    document.documentElement.classList.add('has-modal');
  }

  function hideToast() {
    if (state.toastTimer) {
      window.clearTimeout(state.toastTimer);
      state.toastTimer = null;
    }
    if (dom.toast) dom.toast.classList.remove('is-visible');
  }

  function closeDialog(dialog, returnValue) {
    if (dialog && dialog.open) dialog.close(returnValue || '');
  }

  function openAboutDialog() {
    closeAllSelects();
    openDialog(dom.aboutDialog);
  }

  /* ---------------------------------------------------------
   * Toast
   * ------------------------------------------------------- */
  function showToast(message) {
    if (!message) return;
    dom.toast.textContent = message;
    dom.toast.classList.add('is-visible');
    if (state.toastTimer) window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(function () {
      dom.toast.classList.remove('is-visible');
      state.toastTimer = null;
    }, TOAST_DURATION);
  }

  /* ---------------------------------------------------------
   * 历史记录
   * ------------------------------------------------------- */
  function detectLocalStorage() {
    try {
      var probe = '__ai_workbench_probe__';
      window.localStorage.setItem(probe, '1');
      window.localStorage.removeItem(probe);
      return true;
    } catch (error) {
      return false;
    }
  }

  function loadHistory() {
    state.history = [];
    if (!state.historyStorageAvailable) return;

    var raw;
    try {
      raw = window.localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      state.historyStorageAvailable = false;
      state.historyStorageIssue = true;
      return;
    }
    if (!raw) return;

    try {
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) throw new Error('history is not an array');
      var seen = new Set();
      var records = parsed.map(sanitizeHistoryRecord).filter(Boolean);
      records.forEach(function (record) {
        if (seen.has(record.id)) record.id = makeId('h');
        seen.add(record.id);
      });
      records.sort(function (a, b) { return b.createdAt - a.createdAt; });
      state.history = records.slice(0, HISTORY_LIMIT);
    } catch (error) {
      state.history = [];
      try { window.localStorage.removeItem(STORAGE_KEY); } catch (ignored) { /* 忽略清理失败 */ }
    }
  }

  function sanitizeHistoryRecord(rawRecord) {
    if (!rawRecord || typeof rawRecord !== 'object') return null;
    var rawCards = Array.isArray(rawRecord.cards) ? rawRecord.cards : [];
    if (rawCards.length !== CARDS_PER_BATCH) return null;

    var cards = [];
    for (var i = 0; i < rawCards.length; i += 1) {
      var item = rawCards[i];
      if (!item || typeof item !== 'object') return null;
      var prompt = typeof item.prompt === 'string' ? item.prompt.trim() : '';
      if (!prompt) return null;
      cards.push({
        image: isSafeImageSrc(item.image) ? item.image : '',
        prompt: prompt,
        style: typeof item.style === 'string' && item.style ? item.style : '',
        quality: typeof item.quality === 'string' && item.quality ? item.quality : ''
      });
    }
    if (cards.some(function (card) { return !card.style || !card.quality; })) return null;

    var promptSource = typeof rawRecord.prompt === 'string' ? rawRecord.prompt.trim() : '';
    if (!promptSource) return null;
    var createdAt = typeof rawRecord.createdAt === 'number' ? rawRecord.createdAt : Date.parse(rawRecord.createdAt);
    if (!Number.isFinite(createdAt)) return null;

    var l1 = typeof rawRecord.l1 === 'string' && rawRecord.l1 ? rawRecord.l1 : '';
    var l2 = typeof rawRecord.l2 === 'string' && rawRecord.l2 ? rawRecord.l2 : '';
    if (!l1 || !l2) return null;

    var llmName = typeof rawRecord.llmModel === 'string' && rawRecord.llmModel ? rawRecord.llmModel : '';
    var diffusionName = typeof rawRecord.diffusionModel === 'string' && rawRecord.diffusionModel ? rawRecord.diffusionModel : '';
    if (!llmName || !diffusionName) return null;

    var styles = Array.isArray(rawRecord.styles) && rawRecord.styles.length === CARDS_PER_BATCH
      ? rawRecord.styles.filter(function (style) { return typeof style === 'string'; })
      : cards.map(function (card) { return card.style; });
    var qualities = Array.isArray(rawRecord.qualities) && rawRecord.qualities.length === CARDS_PER_BATCH
      ? rawRecord.qualities.filter(function (quality) { return typeof quality === 'string'; })
      : cards.map(function (card) { return card.quality; });
    if (styles.length !== CARDS_PER_BATCH) styles = cards.map(function (card) { return card.style; });
    if (qualities.length !== CARDS_PER_BATCH) qualities = cards.map(function (card) { return card.quality; });

    return {
      id: typeof rawRecord.id === 'string' && rawRecord.id ? rawRecord.id : makeId('h'),
      createdAt: createdAt,
      prompt: promptSource,
      diffusionId: typeof rawRecord.diffusionId === 'string' ? rawRecord.diffusionId : '',
      diffusionModel: diffusionName,
      llmId: typeof rawRecord.llmId === 'string' ? rawRecord.llmId : '',
      llmModel: llmName,
      l1: l1,
      l2: l2,
      styles: styles,
      qualities: qualities,
      cards: cards
    };
  }

  function persistHistory() {
    if (!state.historyStorageAvailable) {
      state.historyStorageIssue = true;
      updateHistoryNote();
      return false;
    }

    var candidate = state.history.slice(0, HISTORY_LIMIT);
    for (var attempt = 0; attempt < 4; attempt += 1) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(candidate));
        state.history = candidate;
        state.historyStorageIssue = false;
        updateHistoryNote();
        return true;
      } catch (error) {
        if (candidate.length > 1) {
          candidate = candidate.slice(0, -1);
          continue;
        }
        break;
      }
    }

    state.historyStorageAvailable = false;
    state.historyStorageIssue = true;
    updateHistoryNote();
    return false;
  }

  function recordHistory(context, cards) {
    var record = {
      id: makeId('h'),
      createdAt: Date.now(),
      prompt: context.prompt,
      diffusionId: context.diffusion.id,
      diffusionModel: context.diffusion.name,
      llmId: context.llm.id,
      llmModel: context.llm.name,
      l1: context.scene.l1,
      l2: context.scene.l2,
      styles: cards.map(function (card) { return card.style; }),
      qualities: cards.map(function (card) { return card.quality; }),
      cards: cards.map(function (card) {
        return {
          image: card.image,
          prompt: card.prompt,
          style: card.style,
          quality: card.quality
        };
      })
    };

    state.history = [record].concat(state.history).slice(0, HISTORY_LIMIT);
    updateHistoryNote();
    return persistHistory();
  }

  function updateHistoryNote() {
    if (!dom.historyStorageNote) return;
    var show = !state.historyStorageAvailable || state.historyStorageIssue;
    dom.historyStorageNote.hidden = !show;
    dom.historyStorageNote.textContent = show
      ? '当前浏览器无法使用本地存储（localStorage），历史记录只在本次会话中保留，关闭页面后会丢失。'
      : '';
    updateHistoryBadge();
  }

  function updateHistoryBadge() {
    if (!dom.historyBadge) return;
    var count = state.history.length;
    dom.historyBadge.hidden = count === 0;
    dom.historyBadge.textContent = count > 99 ? '99+' : String(count);
    if (dom.historyTrigger) {
      dom.historyTrigger.setAttribute(
        'aria-label',
        count > 0 ? '历史记录，共 ' + count + ' 条' : '历史记录'
      );
    }
  }

  function formatHistoryTime(timestamp) {
    var date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return '';
    var now = new Date();
    var sameDay = date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate();
    var time = pad2(date.getHours()) + ':' + pad2(date.getMinutes());
    if (sameDay) return '今天 ' + time;
    if (date.getFullYear() === now.getFullYear()) {
      return pad2(date.getMonth() + 1) + '月' + pad2(date.getDate()) + '日 ' + time;
    }
    return date.getFullYear() + '年' + pad2(date.getMonth() + 1) + '月' + pad2(date.getDate()) + '日 ' + time;
  }

  function openHistoryDialog() {
    if (!state.dataValid) return;
    closeAllSelects();
    if (dom.historyDialog.open) return;
    resetClearConfirm();
    hideHistoryNotice();
    updateHistoryNote();
    renderHistory();
    openDialog(dom.historyDialog);
  }

  function renderHistory() {
    resetClearConfirm();
    hideHistoryNotice();
    updateHistoryNote();
    dom.historyCount.textContent = '共 ' + state.history.length + ' 条';
    dom.clearHistoryBtn.disabled = state.history.length === 0;
    dom.historyBody.replaceChildren();

    if (!state.history.length) {
      dom.historyBody.appendChild(buildHistoryEmptyState());
      return;
    }

    var list = createElement('ul', 'history-list');
    state.history.forEach(function (record) {
      list.appendChild(buildHistoryItem(record));
    });
    dom.historyBody.appendChild(list);
  }

  function buildHistoryEmptyState() {
    var wrap = createElement('div', 'history-empty');
    var iconWrap = createElement('span', 'history-empty__icon');
    iconWrap.appendChild(createIcon('clock'));
    wrap.appendChild(iconWrap);
    wrap.appendChild(createElement('p', 'history-empty__title', '还没有历史记录'));
    wrap.appendChild(createElement('p', 'history-empty__copy', '每次生成或换一批后，会自动保存在当前浏览器，最多 30 条。'));
    return wrap;
  }

  function buildHistoryItem(record) {
    var item = createElement('li', 'history-item');
    item.dataset.historyId = record.id;

    var top = createElement('div', 'history-item__top');
    var when = createElement('p', 'history-item__when');
    var strong = createElement('strong', '', record.l2);
    when.appendChild(strong);
    when.appendChild(createElement('span', '', formatHistoryTime(record.createdAt)));
    top.appendChild(when);

    var deleteButton = createElement('button', 'icon-btn history-item__delete');
    deleteButton.type = 'button';
    deleteButton.dataset.historyAction = 'delete';
    deleteButton.setAttribute('aria-label', '删除这条历史记录');
    deleteButton.appendChild(createIcon('trash'));
    top.appendChild(deleteButton);
    item.appendChild(top);

    item.appendChild(createElement('p', 'history-item__prompt', record.prompt));

    var meta = createElement('div', 'history-item__meta');
    meta.appendChild(createElement('span', 'tag', record.l1 + ' · ' + record.l2));
    meta.appendChild(createElement('span', 'tag', record.diffusionModel));
    meta.appendChild(createElement('span', 'tag', record.llmModel));
    item.appendChild(meta);

    var thumbs = createElement('div', 'history-thumbs');
    record.cards.forEach(function (card, index) {
      var thumb = createElement('div', 'history-thumb');
      var img = document.createElement('img');
      img.alt = '历史图片：' + record.l2 + '，' + card.style + '，' + card.quality + '，第 ' + (index + 1) + ' 张';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.draggable = false;
      var src = isSafeImageSrc(card.image) ? card.image : '';
      if (!src) {
        src = buildPlaceholderSrc(card, index + 1);
      }
      img.src = src;
      img.addEventListener('error', function () {
        img.dataset.fallbackApplied = '1';
        img.src = buildPlaceholderSrc(card, index + 21);
      }, { once: true });
      thumb.appendChild(img);
      thumbs.appendChild(thumb);
    });
    item.appendChild(thumbs);

    var actions = createElement('div', 'history-item__actions');
    var viewButton = createElement('button', 'history-action');
    viewButton.type = 'button';
    viewButton.dataset.historyAction = 'toggle-detail';
    viewButton.setAttribute('aria-expanded', 'false');
    viewButton.appendChild(createIcon('eye'));
    viewButton.appendChild(createElement('span', '', '查看'));
    actions.appendChild(viewButton);

    var restoreButton = createElement('button', 'history-action history-action--restore');
    restoreButton.type = 'button';
    restoreButton.dataset.historyAction = 'restore';
    restoreButton.appendChild(createIcon('restore'));
    restoreButton.appendChild(createElement('span', '', '恢复'));
    actions.appendChild(restoreButton);
    item.appendChild(actions);

    var detail = createElement('div', 'history-detail');
    detail.hidden = true;
    detail.appendChild(buildHistoryDetailRow('原始提示词', record.prompt, true));
    detail.appendChild(buildHistoryDetailRow('风格词', record.styles.join('、')));
    detail.appendChild(buildHistoryDetailRow('质量词', record.qualities.join('、')));
    detail.appendChild(buildHistoryDetailRow('模型', record.diffusionModel + ' · ' + record.llmModel));
    detail.appendChild(buildHistoryDetailRow('场景', record.l1 + ' · ' + record.l2));
    item.appendChild(detail);

    return item;
  }

  function buildHistoryDetailRow(label, value, isPrompt) {
    var row = createElement('div', 'history-detail__row');
    row.appendChild(createElement('span', 'history-detail__label', label));
    row.appendChild(createElement('span', 'history-detail__value' + (isPrompt ? ' history-detail__value--prompt' : ''), value));
    return row;
  }

  function handleHistoryBodyClick(event) {
    var actionEl = event.target.closest('[data-history-action]');
    if (!actionEl || !dom.historyBody.contains(actionEl)) return;
    var itemEl = actionEl.closest('[data-history-id]');
    if (!itemEl) return;
    var id = itemEl.dataset.historyId;
    var action = actionEl.dataset.historyAction;

    if (action === 'toggle-detail') {
      toggleHistoryDetail(itemEl, actionEl);
    } else if (action === 'delete') {
      removeHistoryRecord(id);
    } else if (action === 'restore') {
      restoreHistoryRecord(id);
    }
  }

  function toggleHistoryDetail(itemEl, buttonEl) {
    var detail = itemEl.querySelector('.history-detail');
    if (!detail) return;
    var willOpen = detail.hidden;
    detail.hidden = !willOpen;
    buttonEl.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    var label = buttonEl.querySelector('span');
    if (label) label.textContent = willOpen ? '收起' : '查看';
  }

  function removeHistoryRecord(id) {
    var before = state.history.length;
    state.history = state.history.filter(function (record) { return record.id !== id; });
    if (state.history.length === before) return;
    persistHistory();
    renderHistory();
    showHistoryNotice('已删除这条记录');
  }

  function handleClearHistoryClick() {
    if (!state.history.length) return;
    if (!state.clearConfirm) {
      state.clearConfirm = true;
      dom.clearHistoryBtn.classList.add('is-confirming');
      dom.clearHistoryBtn.textContent = '再点一次确认清空';
      if (state.clearConfirmTimer) window.clearTimeout(state.clearConfirmTimer);
      state.clearConfirmTimer = window.setTimeout(function () {
        resetClearConfirm();
      }, 3500);
      return;
    }

    resetClearConfirm();
    state.history = [];
    persistHistory();
    renderHistory();
    showHistoryNotice('历史记录已清空');
  }

  function resetClearConfirm() {
    state.clearConfirm = false;
    if (state.clearConfirmTimer) {
      window.clearTimeout(state.clearConfirmTimer);
      state.clearConfirmTimer = null;
    }
    if (dom.clearHistoryBtn) {
      dom.clearHistoryBtn.classList.remove('is-confirming');
      dom.clearHistoryBtn.textContent = '清空历史记录';
    }
  }

  function showHistoryNotice(message) {
    if (!dom.historyNotice) return;
    dom.historyNotice.textContent = message;
    dom.historyNotice.classList.add('is-visible');
    if (state.historyNoticeTimer) window.clearTimeout(state.historyNoticeTimer);
    state.historyNoticeTimer = window.setTimeout(function () {
      dom.historyNotice.classList.remove('is-visible');
      state.historyNoticeTimer = null;
    }, TOAST_DURATION);
  }

  function hideHistoryNotice() {
    if (state.historyNoticeTimer) {
      window.clearTimeout(state.historyNoticeTimer);
      state.historyNoticeTimer = null;
    }
    if (dom.historyNotice) {
      dom.historyNotice.classList.remove('is-visible');
      dom.historyNotice.textContent = '';
    }
  }

  function restoreHistoryRecord(id) {
    var record = state.history.find(function (item) { return item.id === id; });
    if (!record) return;

    var scene = state.scenes.find(function (item) {
      return item.l1 === record.l1 && item.l2 === record.l2;
    });
    if (!scene) {
      showHistoryNotice('这条记录的场景已不在当前词库中，无法恢复。');
      return;
    }
    if (!Array.isArray(record.cards) || record.cards.length !== CARDS_PER_BATCH) {
      showHistoryNotice('这条记录的数据不完整，无法恢复。');
      return;
    }

    var diffusion = state.diffusionModels.find(function (model) { return model.id === record.diffusionId; }) ||
      state.diffusionModels.find(function (model) { return model.name === record.diffusionModel; });
    var llm = state.llmModels.find(function (model) { return model.id === record.llmId; }) ||
      state.llmModels.find(function (model) { return model.name === record.llmModel; });
    if (!diffusion || !llm) {
      showHistoryNotice('这条记录使用的模型已不在当前列表中，无法恢复。');
      return;
    }

    stopBatchSilently();
    cancelAllSingleRegens();
    state.resultsEpoch += 1;
    state.drawSerial += 1;

    state.prompt = record.prompt;
    state.diffusionId = diffusion.id;
    state.llmId = llm.id;
    state.l1 = scene.l1;
    state.l2 = scene.l2;

    dom.promptInput.value = record.prompt;
    state.autoPromptBase = record.prompt;
    updateWordCount();
    setPromptError(false);

    setSelectValue('diffusion', state.diffusionId);
    setSelectValue('llm', state.llmId);
    setSelectValue('l1', state.l1);
    var l2Options = getScenesByL1(state.l1).map(function (item) {
      return { value: item.l2, label: item.l2, tag: '' };
    });
    fillSelect('l2', l2Options, state.l2);

    state.cards = record.cards.map(function (item, index) {
      var card = {
        id: makeId('card'),
        l1: scene.l1,
        l2: scene.l2,
        sceneId: scene.id,
        style: item.style || record.styles[index] || '',
        quality: item.quality || record.qualities[index] || '',
        modelId: diffusion.id,
        modelName: record.diffusionModel || diffusion.name,
        llmId: llm.id,
        llmName: record.llmModel || llm.name,
        prompt: item.prompt,
        image: isSafeImageSrc(item.image) ? item.image : '',
        sourcePrompt: record.prompt,
        isSample: false,
        loading: false,
        regenVariant: state.drawSerial * 10 + index,
        imageFallback: false
      };
      if (!card.image) {
        card.image = buildPlaceholderSrc(card, card.regenVariant);
        card.imageFallback = true;
      }
      return card;
    });

    state.lastUsedByScene.set(scene.id, {
      styles: state.cards.map(function (card) { return card.style; }),
      qualities: state.cards.map(function (card) { return card.quality; })
    });

    state.isBatchLoading = false;
    renderResults();
    closeDialog(dom.historyDialog, 'restore');
    showToast('已恢复这条历史记录');

    if (window.innerWidth < 1024) {
      var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.setTimeout(function () {
        dom.resultsPanel.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      }, 30);
    }
  }

  /* 启动 */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
