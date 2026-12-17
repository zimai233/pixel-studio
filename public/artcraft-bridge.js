(function () {
  var app = /figcraft/i.test(location.pathname) ? 'figcraft' : 'photocraft';
  var blobMap = new Map();
  var readySent = false;

  // Force zh-Hans / zh-CN locale so ArtCraft WASM apps boot with Chinese catalog
  try {
    Object.defineProperty(navigator, 'language', {
      configurable: true,
      get: function () { return 'zh-Hans'; },
    });
    Object.defineProperty(navigator, 'languages', {
      configurable: true,
      get: function () { return ['zh-Hans', 'zh-CN', 'zh']; },
    });
  } catch (_err) {
    // Ignore
  }

  // Sync prefers-color-scheme with host uiTheme (?theme=light|dark + postMessage)
  var params = new URLSearchParams(location.search);
  var currentTheme = params.get('theme') === 'dark' ? 'dark' : 'light';
  var darkListeners = [];
  var origMatchMedia = typeof window.matchMedia === 'function' ? window.matchMedia.bind(window) : null;

  function applyHtmlBg(theme) {
    var bg = theme === 'dark' ? '#1e1e1e' : '#f5f5f5';
    if (document.documentElement) {
      document.documentElement.style.background = bg;
      document.documentElement.style.colorScheme = theme;
    }
    if (document.body) {
      document.body.style.background = bg;
    }
  }
  applyHtmlBg(currentTheme);

  window.matchMedia = function (query) {
    if (typeof query === 'string' && query.indexOf('prefers-color-scheme') !== -1) {
      var wantsDark = query.indexOf('dark') !== -1;
      return {
        media: query,
        get matches() {
          return wantsDark ? currentTheme === 'dark' : currentTheme === 'light';
        },
        onchange: null,
        addListener: function (fn) {
          if (typeof fn === 'function') darkListeners.push({ fn: fn, wantsDark: wantsDark });
        },
        removeListener: function (fn) {
          darkListeners = darkListeners.filter(function (x) { return x.fn !== fn; });
        },
        addEventListener: function (type, fn) {
          if (type === 'change' && typeof fn === 'function') {
            darkListeners.push({ fn: fn, wantsDark: wantsDark });
          }
        },
        removeEventListener: function (type, fn) {
          if (type === 'change') {
            darkListeners = darkListeners.filter(function (x) { return x.fn !== fn; });
          }
        },
        dispatchEvent: function () { return true; },
      };
    }
    return origMatchMedia
      ? origMatchMedia(query)
      : { matches: false, media: query, addListener: function () {}, removeListener: function () {}, addEventListener: function () {}, removeEventListener: function () {} };
  };

  function setTheme(nextTheme) {
    if (nextTheme !== 'light' && nextTheme !== 'dark') return;
    currentTheme = nextTheme;
    applyHtmlBg(nextTheme);
    darkListeners.forEach(function (entry) {
      try {
        entry.fn({ matches: entry.wantsDark ? nextTheme === 'dark' : nextTheme === 'light', media: '(prefers-color-scheme: dark)' });
      } catch (_err) {
        // Ignore
      }
    });
  }

  function postToParent(payload) {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(payload, '*');
    }
  }

  // Preserve WebGL drawing buffer for clean canvas fallback snapshots
  var origGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, attrs) {
    if (type === 'webgl2' || type === 'webgl') {
      var nextAttrs = Object.assign({}, attrs || {}, { preserveDrawingBuffer: true });
      return origGetContext.call(this, type, nextAttrs);
    }
    return origGetContext.call(this, type, attrs);
  };

  // Track object URLs created for exports
  var origCreateObjectURL = URL.createObjectURL.bind(URL);
  URL.createObjectURL = function (obj) {
    var url = origCreateObjectURL(obj);
    if (obj instanceof Blob) {
      blobMap.set(url, obj);
      setTimeout(function () {
        blobMap.delete(url);
      }, 60000);
    }
    return url;
  };

  // Intercept <a download> clicks so exported files are bridged to host
  var origAnchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    try {
      var href = this.getAttribute('href') || this.href || '';
      var filename = this.getAttribute('download') || app + '-export.png';
      if (this.hasAttribute('download') && href.indexOf('blob:') === 0 && blobMap.has(href)) {
        var blob = blobMap.get(href);
        var file = new File([blob], filename, { type: blob.type || 'image/png' });
        postToParent({
          type: 'artcraft:exported',
          app: app,
          filename: filename,
          mimeType: file.type,
          file: file,
        });
      }
    } catch (_err) {
      // Allow normal download
    }
    return origAnchorClick.apply(this, arguments);
  };

  // Intercept clipboard writes (Ctrl+C inside FigCraft / PhotoCraft)
  if (navigator.clipboard) {
    if (typeof navigator.clipboard.write === 'function') {
      var origWrite = navigator.clipboard.write.bind(navigator.clipboard);
      navigator.clipboard.write = async function (items) {
        try {
          if (Array.isArray(items)) {
            for (var i = 0; i < items.length; i++) {
              var item = items[i];
              var types = item && item.types ? item.types : [];
              var matchType =
                types.indexOf('image/png') !== -1
                  ? 'image/png'
                  : types.indexOf('image/svg+xml') !== -1
                    ? 'image/svg+xml'
                    : types.indexOf('image/webp') !== -1
                      ? 'image/webp'
                      : null;
              if (matchType && typeof item.getType === 'function') {
                item.getType(matchType).then(function (blob) {
                  var ext = matchType === 'image/svg+xml' ? 'svg' : matchType === 'image/webp' ? 'webp' : 'png';
                  var fname = app + '-selection.' + ext;
                  var f = new File([blob], fname, { type: matchType });
                  postToParent({
                    type: 'artcraft:selection-captured',
                    app: app,
                    filename: fname,
                    mimeType: matchType,
                    file: f,
                  });
                }).catch(function () {});
                break;
              }
            }
          }
        } catch (_err) {
          // Ignore
        }
        return origWrite(items);
      };
    }

    if (typeof navigator.clipboard.writeText === 'function') {
      var origWriteText = navigator.clipboard.writeText.bind(navigator.clipboard);
      navigator.clipboard.writeText = async function (text) {
        try {
          if (typeof text === 'string' && /^\s*<svg[\s>]/i.test(text)) {
            var fname = app + '-selection.svg';
            var f = new File([text], fname, { type: 'image/svg+xml' });
            postToParent({
              type: 'artcraft:selection-captured',
              app: app,
              filename: fname,
              mimeType: 'image/svg+xml',
              file: f,
            });
          }
        } catch (_err) {
          // Ignore
        }
        return origWriteText(text);
      };
    }
  }

  function getCanvas() {
    return document.getElementById(app + '_canvas') || document.querySelector('canvas');
  }

  function notifyReady() {
    if (readySent) return;
    var canvas = getCanvas();
    var loading = document.getElementById(app + '_loading');
    var loadingGone = !loading || loading.style.display === 'none' || !document.body.contains(loading);
    if (canvas && canvas.width > 0 && canvas.height > 0 && loadingGone) {
      readySent = true;
      postToParent({ type: 'artcraft:ready', app: app });
    }
  }

  window.addEventListener('TrunkApplicationStarted', function () {
    var poll = setInterval(function () {
      notifyReady();
      if (readySent) clearInterval(poll);
    }, 80);
    setTimeout(function () {
      clearInterval(poll);
      if (!readySent) {
        readySent = true;
        postToParent({ type: 'artcraft:ready', app: app });
      }
    }, 15000);
  });

  function dispatchFileDrop(file) {
    var canvas = getCanvas() || document.body;
    var rect = canvas.getBoundingClientRect();
    var cx = rect.left + rect.width * 0.5;
    var cy = rect.top + rect.height * 0.5;
    var dt = new DataTransfer();
    dt.items.add(file);

    ['dragenter', 'dragover', 'drop'].forEach(function (evtName) {
      var evt = new DragEvent(evtName, {
        bubbles: true,
        cancelable: true,
        dataTransfer: dt,
        clientX: cx,
        clientY: cy,
      });
      canvas.dispatchEvent(evt);
    });
  }

  async function captureFigCraftSelectionOrCanvas(target) {
    try {
      var api = window.figcraft;
      if (api && typeof api.inspect === 'function') {
        var doc = await api.inspect();
        var sel = doc && (doc.selection || (doc.document && doc.document.selection));
        var nodeId = Array.isArray(sel) && sel.length > 0 ? (typeof sel[0] === 'object' ? sel[0].id : sel[0]) : null;
        if (nodeId && typeof api.captureDownloads === 'function' && typeof api.execute === 'function') {
          api.captureDownloads(true);
          try {
            await api.execute('export.png', { id: nodeId, scale: 2 });
            var saved = api.files();
            if (Array.isArray(saved) && saved.length > 0) {
              var last = saved[saved.length - 1];
              var bytes = api.readFile(last.path);
              var fname = (last.path || 'figcraft-node.png').split('/').pop() || 'figcraft-node.png';
              var file = new File([bytes], fname, { type: 'image/png' });
              api.captureDownloads(false);
              postToParent({
                type: 'artcraft:selection-captured',
                app: app,
                target: target || 'ps',
                filename: fname,
                mimeType: 'image/png',
                file: file,
              });
              return;
            }
          } catch (_expErr) {
            api.captureDownloads(false);
          }
        }
        if (typeof api.screenshot === 'function') {
          var shot = await api.screenshot();
          if (shot && shot.data) {
            var binStr = atob(shot.data);
            var arr = new Uint8Array(binStr.length);
            for (var i = 0; i < binStr.length; i++) arr[i] = binStr.charCodeAt(i);
            var f = new File([arr], 'figcraft-canvas.png', { type: 'image/png' });
            postToParent({
              type: 'artcraft:selection-captured',
              app: app,
              target: target || 'ps',
              filename: f.name,
              mimeType: 'image/png',
              file: f,
            });
            return;
          }
        }
      }
    } catch (_err) {
      // Fall through to WebGL canvas snapshot
    }
    var canvas = getCanvas();
    if (canvas && typeof canvas.toBlob === 'function') {
      canvas.toBlob(function (blob) {
        if (blob) {
          var fname = app + '-canvas.png';
          var f = new File([blob], fname, { type: 'image/png' });
          postToParent({
            type: 'artcraft:selection-captured',
            app: app,
            target: target || 'ps',
            filename: fname,
            mimeType: 'image/png',
            file: f,
          });
        }
      }, 'image/png');
    }
  }

  window.addEventListener('message', function (event) {
    var data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'artcraft:set-theme') {
      setTheme(data.theme);
    } else if (data.type === 'artcraft:load-file' && data.file) {
      try {
        var f =
          data.file instanceof File
            ? data.file
            : new File([data.file], data.filename || 'canvas-asset.png', {
                type: data.file.type || 'image/png',
              });
        dispatchFileDrop(f);
        postToParent({ type: 'artcraft:file-loaded', app: app, filename: f.name });
      } catch (err) {
        postToParent({
          type: 'artcraft:error',
          app: app,
          message: err && err.message ? err.message : '导入文件失败',
        });
      }
    } else if (data.type === 'artcraft:export-selection') {
      void captureFigCraftSelectionOrCanvas(data.target);
    }
  });
})();
