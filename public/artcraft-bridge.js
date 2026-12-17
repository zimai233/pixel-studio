(function () {
  var app = /figcraft/i.test(location.pathname) ? 'figcraft' : 'photocraft';
  var blobMap = new Map();
  var readySent = false;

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

  // Intercept <a download> clicks so exported files are bridged to Pixel Studio
  var origAnchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    try {
      var href = this.getAttribute('href') || this.href || '';
      var filename = this.getAttribute('download') || (app + '-export.png');
      if (this.hasAttribute('download') && href.indexOf('blob:') === 0 && blobMap.has(href)) {
        var blob = blobMap.get(href);
        var file = new File([blob], filename, { type: blob.type || 'image/png' });
        if (window.parent && window.parent !== window) {
          window.parent.postMessage(
            {
              type: 'artcraft:exported',
              app: app,
              filename: filename,
              mimeType: file.type,
              file: file,
            },
            '*'
          );
        }
      }
    } catch (_err) {
      // Ignore bridge errors and allow normal download
    }
    return origAnchorClick.apply(this, arguments);
  };

  function getCanvas() {
    return (
      document.getElementById(app + '_canvas') ||
      document.querySelector('canvas')
    );
  }

  function notifyReady() {
    if (readySent) return;
    var canvas = getCanvas();
    var loading = document.getElementById(app + '_loading');
    var loadingGone = !loading || loading.style.display === 'none' || !document.body.contains(loading);
    if (canvas && canvas.width > 0 && canvas.height > 0 && loadingGone) {
      readySent = true;
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'artcraft:ready', app: app }, '*');
      }
    }
  }

  window.addEventListener('TrunkApplicationStarted', function () {
    var poll = setInterval(function () {
      notifyReady();
      if (readySent) clearInterval(poll);
    }, 120);
    setTimeout(function () {
      clearInterval(poll);
      if (!readySent) {
        readySent = true;
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({ type: 'artcraft:ready', app: app }, '*');
        }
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

  window.addEventListener('message', function (event) {
    var data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'artcraft:load-file' && data.file) {
      try {
        var f =
          data.file instanceof File
            ? data.file
            : new File([data.file], data.filename || 'canvas-asset.png', {
                type: data.file.type || 'image/png',
              });
        dispatchFileDrop(f);
        if (window.parent && window.parent !== window) {
          window.parent.postMessage(
            { type: 'artcraft:file-loaded', app: app, filename: f.name },
            '*'
          );
        }
      } catch (err) {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage(
            {
              type: 'artcraft:error',
              app: app,
              message: err && err.message ? err.message : '导入文件失败',
            },
            '*'
          );
        }
      }
    }
  });
})();
