(function () {
  var BRIDGE_KEY = '__PIXEL_STUDIO_PS_BRIDGE__';
  var stateTimer = null;
  var lastSnapshot = '';

  function getGui() {
    return window.FileOpen && window.FileOpen.Base_gui ? window.FileOpen.Base_gui : null;
  }

  function isReady() {
    var gui = getGui();
    return Boolean(
      window.Layers &&
      window.FileOpen &&
      window.FileSave &&
      window.AppConfig &&
      gui &&
      gui.modules &&
      gui.modules['file/new']
    );
  }

  function getInfo() {
    var cfg = window.AppConfig || {};
    var layers = Array.isArray(cfg.layers) ? cfg.layers : [];
    var nonEmptyLayers = layers.filter(function (l) {
      return l && l.type != null;
    });
    var theme = 'dark';
    if (document.body.classList.contains('theme-light')) theme = 'light';
    else if (document.body.classList.contains('theme-green')) theme = 'green';
    return {
      width: Number(cfg.WIDTH) || 0,
      height: Number(cfg.HEIGHT) || 0,
      layerCount: nonEmptyLayers.length || layers.length,
      transparent: Boolean(cfg.TRANSPARENCY),
      theme: theme,
      lang: String(cfg.LANG || 'en'),
    };
  }

  function emitState(force) {
    if (!isReady() || !window.parent || window.parent === window) return;
    var info = getInfo();
    var snap = JSON.stringify(info);
    if (!force && snap === lastSnapshot) return;
    lastSnapshot = snap;
    window.parent.postMessage({ type: 'ps-editor:state', info: info }, '*');
  }

  function scheduleEmit() {
    if (stateTimer) clearTimeout(stateTimer);
    stateTimer = setTimeout(function () {
      emitState(false);
    }, 150);
  }

  function setTheme(theme) {
    var gui = getGui();
    if (!gui) return;
    var normalized = theme === 'light' ? 'light' : 'dark';
    gui.change_theme(normalized);
    if (gui.Helper && typeof gui.Helper.setCookie === 'function') {
      gui.Helper.setCookie('theme', normalized);
    }
    emitState(true);
  }

  async function newCanvas(width, height, transparent) {
    var gui = getGui();
    if (!gui || !gui.modules || !gui.modules['file/new']) {
      throw new Error('PS 引擎尚未初始化完成');
    }
    var w = Math.max(1, Math.round(Number(width) || 800));
    var h = Math.max(1, Math.round(Number(height) || 600));
    await gui.modules['file/new'].new_handler({
      width: String(w),
      height: String(h),
      resolution_type: 'Custom',
      layout: 'Custom',
      transparency: transparent !== false,
    });
    emitState(true);
  }

  function openNewDialog() {
    var gui = getGui();
    if (gui && gui.modules && gui.modules['file/new']) {
      gui.modules['file/new'].new();
    }
  }

  function triggerSaveDialog() {
    var gui = getGui();
    if (gui && gui.modules && gui.modules['file/save']) {
      gui.modules['file/save'].save();
      return;
    }
    if (window.FileSave && typeof window.FileSave.save === 'function') {
      window.FileSave.save();
    }
  }

  function readImageSize(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        resolve({ width: img.naturalWidth || img.width, height: img.naturalHeight || img.height });
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('无法解码图片文件'));
      };
      img.src = url;
    });
  }

  function hasOnlyEmptyLayer() {
    var cfg = window.AppConfig;
    if (!cfg || !Array.isArray(cfg.layers) || cfg.layers.length === 0) return true;
    if (cfg.layers.length > 1) return false;
    var only = cfg.layers[0];
    if (!only) return true;
    return window.Layers && typeof window.Layers.is_layer_empty === 'function'
      ? Boolean(window.Layers.is_layer_empty(only.id))
      : only.type == null;
  }

  async function loadImageFile(file, mode) {
    if (!isReady()) throw new Error('PS 引擎尚未初始化完成');
    var loadMode = mode === 'layer' ? 'layer' : 'replace';

    if (file.name && /\.json$/i.test(file.name)) {
      await window.FileOpen.open_handler({ target: { files: [file] } });
      await new Promise(function (r) { setTimeout(r, 80); });
      var guiJson = getGui();
      if (guiJson && guiJson.GUI_preview) guiJson.GUI_preview.zoom_auto(true);
      emitState(true);
      return { width: window.AppConfig.WIDTH, height: window.AppConfig.HEIGHT };
    }

    var size = await readImageSize(file);
    var prevCount = Array.isArray(window.AppConfig.layers) ? window.AppConfig.layers.length : 0;

    if (loadMode === 'replace' || hasOnlyEmptyLayer()) {
      await newCanvas(size.width, size.height, true);
      prevCount = Array.isArray(window.AppConfig.layers) ? window.AppConfig.layers.length : 0;
    }

    await window.FileOpen.open_handler({ target: { files: [file] } });

    // Wait briefly for FileReader + Insert_layer_action to complete
    var deadline = Date.now() + 2500;
    while (Date.now() < deadline) {
      var curLayers = window.AppConfig.layers || [];
      var latest = curLayers[curLayers.length - 1];
      if (curLayers.length > prevCount && latest && latest.type != null) break;
      if (loadMode === 'replace' && curLayers.some(function(l){return l && l.type==='image' && l.link;})) break;
      await new Promise(function (r) { setTimeout(r, 30); });
    }

    var gui = getGui();
    if (loadMode === 'replace' && gui && gui.GUI_preview) {
      gui.GUI_preview.zoom_auto(true);
    }
    window.AppConfig.need_render = true;
    emitState(true);
    return size;
  }

  function exportPngBlob() {
    if (!isReady()) {
      return Promise.reject(new Error('PS 引擎尚未初始化完成'));
    }
    var w = Math.max(1, Number(window.AppConfig.WIDTH) || 800);
    var h = Math.max(1, Number(window.AppConfig.HEIGHT) || 600);
    var canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    var ctx = canvas.getContext('2d');
    if (!ctx) {
      return Promise.reject(new Error('无法创建导出画布'));
    }

    if (window.FileSave && typeof window.FileSave.disable_canvas_smooth === 'function') {
      window.FileSave.disable_canvas_smooth(ctx);
    }

    if (!window.AppConfig.TRANSPARENCY) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
    }

    window.Layers.convert_layers_to_canvas(ctx, null, false);

    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (!blob) reject(new Error('导出 PNG 失败'));
        else resolve(blob);
      }, 'image/png');
    });
  }

  function applyQueryDefaults() {
    var params = new URLSearchParams(window.location.search);
    var theme = params.get('theme');
    if (theme === 'light' || theme === 'dark' || theme === 'green') {
      setTheme(theme);
    }
    var lang = params.get('lang');
    var gui = getGui();
    if (lang && gui && gui.Tools_translate && window.AppConfig.LANG !== lang) {
      window.AppConfig.LANG = lang;
      gui.Tools_translate.translate(lang);
    }
  }

  var bridge = {
    command: function (key) {
      var modules=getGui().modules;
      var actions={undo:'edit/undo',redo:'edit/redo',resize:'image/resize',rotate:'image/rotate',
        brightness:'effects/common/brightness',sharpen:'effects/sharpen'};
      if (key === 'fit') document.getElementById('zoom_fit').click();
      else if (key === 'project') return window.FileSave.export_as_json();
      else if (actions[key]) modules[actions[key]][key]();
      scheduleEmit();
    },
    isReady: isReady,
    getInfo: getInfo,
    setTheme: setTheme,
    newCanvas: newCanvas,
    openNewDialog: openNewDialog,
    triggerSaveDialog: triggerSaveDialog,
    loadImageFile: loadImageFile,
    exportPngBlob: exportPngBlob,
  };

  window[BRIDGE_KEY] = bridge;

  function boot() {
    var logo = document.querySelector('.submenu .logo');
    if (logo) {
      logo.addEventListener('click', function (e) {
        e.preventDefault();
      });
    }

    var startedAt = Date.now();
    var timer = setInterval(function () {
      if (isReady()) {
        clearInterval(timer);
        applyQueryDefaults();
        var pressure=document.getElementById('pressure');
        if(pressure && pressure.nextSibling && pressure.nextSibling.nodeType===3) pressure.nextSibling.textContent=' 压感';
        // Give layers priority on laptop displays.
        var layerList=document.querySelector('.sidebar_right .layers.block');
        if(layerList && layerList.querySelector('[id*=layer]')) layerList.parentNode.prepend(layerList);
        var info=document.querySelector('#info_base h2.toggle-full');
        if(info) info.click();
        document.querySelectorAll('#tools_container .item').forEach(function(item){
          item.setAttribute('aria-label',item.title || item.id);
        });
        // Watch state changes from menu/layer/canvas actions
        document.addEventListener('mouseup', scheduleEmit, true);
        document.addEventListener('keyup', scheduleEmit, true);
        emitState(true);
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({ type: 'ps-editor:ready', info: getInfo() }, '*');
        }
      } else if (Date.now() - startedAt > 15000) {
        clearInterval(timer);
      }
    }, 50);
  }

  if (document.readyState === 'complete') {
    boot();
  } else {
    window.addEventListener('load', boot);
  }
})();
