// ============================================================
//  Platform Adapter - 跨平台适配层
//  自动检测微信小游戏 / 浏览器环境
// ============================================================

;(function () {
  var isWx = typeof wx !== 'undefined' && typeof wx.createCanvas === 'function'
  var canvas, ctx, W, H

  // ========== Canvas ==========
  if (isWx) {
    canvas = wx.createCanvas()
    ctx = canvas.getContext('2d')
    W = canvas.width
    H = canvas.height
  } else {
    canvas = document.getElementById('gameCanvas')
    var dpr = window.devicePixelRatio || 1
    W = window.innerWidth
    H = window.innerHeight
    canvas.style.width = W + 'px'
    canvas.style.height = H + 'px'
    canvas.width = W * dpr
    canvas.height = H * dpr
    ctx = canvas.getContext('2d')
    ctx.scale(dpr, dpr)
  }

  // ========== Storage ==========
  function storageGet(key) {
    try {
      if (isWx) return wx.getStorageSync(key) || 0
      var v = localStorage.getItem(key)
      return v ? JSON.parse(v) : 0
    } catch (e) { return 0 }
  }

  function storageSet(key, value) {
    try {
      if (isWx) wx.setStorageSync(key, value)
      else localStorage.setItem(key, JSON.stringify(value))
    } catch (e) {}
  }

  // ========== Vibrate ==========
  function vibrate() {
    try {
      if (isWx) wx.vibrateShort({ type: 'heavy' })
      else if (navigator.vibrate) navigator.vibrate(50)
    } catch (e) {}
  }

  // ========== requestAnimationFrame ==========
  function raf(fn) {
    if (typeof requestAnimationFrame !== 'undefined') {
      requestAnimationFrame(fn)
    } else {
      setTimeout(fn, 16)
    }
  }

  // ========== Input ==========
  // 统一回调：onSwipe(direction)  direction: 'left'|'right'|'up'|'down'|'tap'
  var inputCallbacks = { onSwipe: null }

  var touchSX = 0, touchSY = 0
  var SWIPE_THRESHOLD = 30

  function handleTouchStart(x, y) {
    touchSX = x; touchSY = y
  }

  function handleTouchEnd(x, y) {
    var dx = x - touchSX, dy = y - touchSY
    var ax = Math.abs(dx), ay = Math.abs(dy)
    var dir = 'tap'
    if (ax >= SWIPE_THRESHOLD || ay >= SWIPE_THRESHOLD) {
      if (ax > ay) {
        dir = dx > 0 ? 'right' : 'left'
      } else {
        dir = dy > 0 ? 'down' : 'up'
      }
    }
    if (inputCallbacks.onSwipe) inputCallbacks.onSwipe(dir)
  }

  if (isWx) {
    wx.onTouchStart(function (e) {
      handleTouchStart(e.touches[0].clientX, e.touches[0].clientY)
    })
    wx.onTouchEnd(function (e) {
      var t = e.changedTouches[0]
      handleTouchEnd(t.clientX, t.clientY)
    })
  } else {
    // 触屏
    canvas.addEventListener('touchstart', function (e) {
      e.preventDefault()
      handleTouchStart(e.touches[0].clientX, e.touches[0].clientY)
    }, { passive: false })
    canvas.addEventListener('touchend', function (e) {
      e.preventDefault()
      var t = e.changedTouches[0]
      handleTouchEnd(t.clientX, t.clientY)
    }, { passive: false })

    // 鼠标（PC 端兼容）
    var mouseDown = false
    canvas.addEventListener('mousedown', function (e) {
      mouseDown = true
      handleTouchStart(e.clientX, e.clientY)
    })
    canvas.addEventListener('mouseup', function (e) {
      if (mouseDown) {
        mouseDown = false
        handleTouchEnd(e.clientX, e.clientY)
      }
    })

    // 键盘（PC 端操控）
    document.addEventListener('keydown', function (e) {
      if (!inputCallbacks.onSwipe) return
      switch (e.key) {
        case 'ArrowLeft': case 'a': case 'A':
          inputCallbacks.onSwipe('left'); break
        case 'ArrowRight': case 'd': case 'D':
          inputCallbacks.onSwipe('right'); break
        case 'ArrowUp': case 'w': case 'W': case ' ':
          e.preventDefault()
          inputCallbacks.onSwipe('up'); break
        case 'ArrowDown': case 's': case 'S':
          inputCallbacks.onSwipe('down'); break
        case 'Enter':
          inputCallbacks.onSwipe('tap'); break
      }
    })
  }

  // ========== 导出 ==========
  var platform = {
    isWx: isWx,
    canvas: canvas,
    ctx: ctx,
    W: W,
    H: H,
    storageGet: storageGet,
    storageSet: storageSet,
    vibrate: vibrate,
    raf: raf,
    onSwipe: function (fn) { inputCallbacks.onSwipe = fn },
  }

  // 兼容 CommonJS (微信) 和全局变量 (浏览器)
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = platform
  }
  if (typeof window !== 'undefined') {
    window.Platform = platform
  }
  if (typeof globalThis !== 'undefined') {
    globalThis.Platform = platform
  }
})()
