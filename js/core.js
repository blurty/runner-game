// ============================================================
//  Night Runner - 霓虹夜跑 (核心逻辑)
//  使用 Platform.* 适配层，同时支持微信小游戏和浏览器
//  v3 — 写实3D夜景城市 视觉大改造
// ============================================================

;(function () {
  var P = (typeof window !== 'undefined' && window.Platform) ||
          (typeof globalThis !== 'undefined' && globalThis.Platform) ||
          (typeof require === 'function' && require('./platform'))

  var canvas = P.canvas
  var ctx = P.ctx
  var W = P.W
  var H = P.H

  // ---------- 配置 ----------
  var CFG = {
    LANE_COUNT: 3,
    HORIZON_Y: 0.38,
    ROAD_TOP_W: 0.28,
    ROAD_BOT_W: 1.05,
    PLAYER_Y: 0.78,
    SPAWN_INTERVAL: 60,
    COIN_INTERVAL: 40,
    INITIAL_SPEED: 0.8,
    MAX_SPEED: 3.0,
    ACCEL: 0.0006,
    JUMP_FORCE: 14,
    GRAVITY: 0.55,
    SLIDE_DURATION: 35,
    SWIPE_THRESHOLD: 30,
  }

  // ---------- 颜色 ----------
  var C = {
    skyTop: '#0d0d1a',
    skyMid: '#1a1a2e',
    skyBot: '#16213e',
    stars: '#ffffff',
    bldgDark: '#0f3460',
    bldgMid: '#1a508b',
    bldgLit: '#255c99',
    winGlow: '#f5c542',
    road: '#2c2c3a',
    roadEdge: '#4a90d9',
    laneMk: '#4a4a5a',
    laneBright: '#7a7a9a',
    sideWalk: '#1e1e30',
    pBody: '#4fc3f7',
    pHead: '#fff176',
    pArm: '#e0e0e0',
    pShoe: '#ef5350',
    shadow: 'rgba(0,0,0,0.35)',
    coinGold: '#ffd700',
    coinShine: '#fff8dc',
    obsRed: '#e74c3c',
    obsBlue: '#3498db',
    obsGreen: '#2ecc71',
    obsPurple: '#9b59b6',
    obsOrange: '#e67e22',
    obsTop: 'rgba(255,255,255,0.2)',
    particleColors: ['#ffd700', '#ff6b6b', '#48dbfb', '#ff9ff3', '#feca57', '#54a0ff'],
  }

  // ---------- 工具 ----------
  function lerp(a, b, t) { return a + (b - a) * t }
  function rand(min, max) { return Math.random() * (max - min) + min }
  function randInt(min, max) { return Math.floor(rand(min, max + 1)) }

  function project(z) {
    var horizonY = H * CFG.HORIZON_Y
    var y = lerp(H, horizonY, z)
    var roadW = lerp(W * CFG.ROAD_BOT_W, W * CFG.ROAD_TOP_W, z)
    var scale = 1 - z * 0.85
    return { y: y, roadW: roadW, scale: scale, horizonY: horizonY }
  }

  function laneX(lane, z) {
    var info = project(z)
    var laneW = info.roadW / CFG.LANE_COUNT
    return W / 2 + (lane - 1) * laneW
  }

  function darken(hex, amount) {
    var num = parseInt(hex.slice(1), 16)
    var r = (num >> 16) & 0xff, g = (num >> 8) & 0xff, b = num & 0xff
    r = Math.floor(r * (1 - amount)); g = Math.floor(g * (1 - amount)); b = Math.floor(b * (1 - amount))
    return 'rgb(' + r + ',' + g + ',' + b + ')'
  }

  function lighten(hex, amount) {
    var num = parseInt(hex.slice(1), 16)
    var r = (num >> 16) & 0xff, g = (num >> 8) & 0xff, b = num & 0xff
    r = Math.min(255, Math.floor(r + (255 - r) * amount))
    g = Math.min(255, Math.floor(g + (255 - g) * amount))
    b = Math.min(255, Math.floor(b + (255 - b) * amount))
    return 'rgb(' + r + ',' + g + ',' + b + ')'
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath()
    c.moveTo(x + r, y)
    c.lineTo(x + w - r, y); c.arcTo(x + w, y, x + w, y + r, r)
    c.lineTo(x + w, y + h - r); c.arcTo(x + w, y + h, x + w - r, y + h, r)
    c.lineTo(x + r, y + h); c.arcTo(x, y + h, x, y + h - r, r)
    c.lineTo(x, y + r); c.arcTo(x, y, x + r, y, r)
    c.closePath()
  }

  // ============================================================
  //  Sprite 预渲染系统
  // ============================================================
  function createSprite(w, h, drawFn) {
    var c = typeof wx !== 'undefined' ? wx.createCanvas() : document.createElement('canvas')
    c.width = w; c.height = h
    var sctx = c.getContext('2d')
    drawFn(sctx, w, h)
    return c
  }

  // --- 人物 Sprite 尺寸 ---
  var SP_W = 80, SP_H = 100
  var SLIDE_SP_W = 100, SLIDE_SP_H = 80

  // --- 预渲染：8帧跑步 ---
  var runFrames = []
  for (var fi = 0; fi < 8; fi++) {
    (function(frameIdx) {
      runFrames.push(createSprite(SP_W, SP_H, function(sc, w, h) {
        var cx = w / 2, baseY = h - 10
        var phase = (frameIdx / 8) * Math.PI * 2
        var legSw = Math.sin(phase) * 14
        var armSw = Math.sin(phase) * 12
        var bob = Math.abs(Math.sin(phase * 2)) * 3

        sc.translate(cx, baseY - bob)

        // 腿
        sc.strokeStyle = '#263238'; sc.lineWidth = 5.5; sc.lineCap = 'round'
        sc.beginPath(); sc.moveTo(-6, 12); sc.lineTo(-7 + legSw * 0.4, 30); sc.stroke()
        sc.lineWidth = 6
        sc.beginPath(); sc.moveTo(6, 12); sc.lineTo(7 - legSw * 0.4, 30); sc.stroke()

        // 鞋（带纹路）
        sc.fillStyle = '#d32f2f'
        roundRect(sc, -12 + legSw * 0.4, 28, 11, 6, 2.5); sc.fill()
        sc.fillStyle = '#ef5350'
        roundRect(sc, 2 - legSw * 0.4, 28, 11, 6, 2.5); sc.fill()
        // 鞋底纹路
        sc.strokeStyle = 'rgba(0,0,0,0.3)'; sc.lineWidth = 0.8
        for (var si = 0; si < 3; si++) {
          sc.beginPath()
          sc.moveTo(-10 + legSw * 0.4 + si * 3, 33)
          sc.lineTo(-10 + legSw * 0.4 + si * 3 + 2, 33)
          sc.stroke()
        }
        // 品牌色块
        sc.fillStyle = '#ffeb3b'
        sc.fillRect(-9 + legSw * 0.4, 29, 3, 2)
        sc.fillRect(5 - legSw * 0.4, 29, 3, 2)

        // 裤子
        var pantsGrad = sc.createLinearGradient(0, 6, 0, 16)
        pantsGrad.addColorStop(0, '#1a237e'); pantsGrad.addColorStop(1, '#0d1642')
        sc.fillStyle = pantsGrad
        roundRect(sc, -11, 5, 22, 12, 3); sc.fill()

        // 身体（夹克）
        var bodyGrad = sc.createLinearGradient(-13, -18, 13, 8)
        bodyGrad.addColorStop(0, '#0288d1'); bodyGrad.addColorStop(0.4, '#0277bd'); bodyGrad.addColorStop(1, '#01579b')
        sc.fillStyle = bodyGrad
        roundRect(sc, -13, -18, 26, 26, 6); sc.fill()

        // 夹克缝合线
        sc.strokeStyle = 'rgba(0,0,0,0.15)'; sc.lineWidth = 1
        sc.beginPath(); sc.moveTo(0, -14); sc.lineTo(0, 6); sc.stroke()
        // 肩部缝合线
        sc.beginPath(); sc.moveTo(-13, -12); sc.lineTo(-8, -14); sc.stroke()
        sc.beginPath(); sc.moveTo(13, -12); sc.lineTo(8, -14); sc.stroke()

        // 背部口袋
        sc.strokeStyle = 'rgba(0,0,0,0.12)'; sc.lineWidth = 1
        roundRect(sc, -6, -2, 12, 7, 1.5); sc.stroke()

        // 衣摆飘动
        var hemWave = Math.sin(phase) * 2
        sc.strokeStyle = 'rgba(2,136,209,0.6)'; sc.lineWidth = 2
        sc.beginPath()
        sc.moveTo(-13, 6); sc.quadraticCurveTo(-7, 8 + hemWave, 0, 7)
        sc.quadraticCurveTo(7, 8 - hemWave, 13, 6)
        sc.stroke()

        // 领口
        sc.fillStyle = 'rgba(255,255,255,0.15)'
        sc.beginPath(); sc.ellipse(0, -15, 10, 3, 0, 0, Math.PI * 2); sc.fill()

        // 号码
        sc.fillStyle = 'rgba(255,255,255,0.18)'
        sc.font = 'bold 12px Arial'; sc.textAlign = 'center'; sc.textBaseline = 'middle'
        sc.fillText('7', 0, -3)

        // 背包
        sc.fillStyle = '#1565c0'
        roundRect(sc, -9, -14, 18, 18, 4); sc.fill()
        // 背包拉链
        sc.strokeStyle = '#90a4ae'; sc.lineWidth = 1.5
        sc.beginPath(); sc.moveTo(-4, -10); sc.lineTo(-4, 0); sc.stroke()
        sc.beginPath(); sc.moveTo(4, -10); sc.lineTo(4, 0); sc.stroke()
        // 背包反光条
        sc.fillStyle = 'rgba(255,255,0,0.6)'
        sc.fillRect(-7, -1, 14, 2)
        // 背包带
        sc.strokeStyle = '#0d47a1'; sc.lineWidth = 2
        sc.beginPath(); sc.moveTo(-7, -14); sc.lineTo(-12, -8); sc.stroke()
        sc.beginPath(); sc.moveTo(7, -14); sc.lineTo(12, -8); sc.stroke()

        // 手臂
        sc.strokeStyle = '#0277bd'; sc.lineWidth = 5; sc.lineCap = 'round'
        sc.beginPath(); sc.moveTo(-13, -10)
        sc.quadraticCurveTo(-18 - armSw * 0.6, 0, -15 - armSw * 0.4, 10 + Math.abs(armSw) * 0.3); sc.stroke()
        sc.fillStyle = '#ffcc80'
        sc.beginPath(); sc.arc(-15 - armSw * 0.4, 11 + Math.abs(armSw) * 0.3, 3.5, 0, Math.PI * 2); sc.fill()
        sc.strokeStyle = '#0288d1'; sc.lineWidth = 5.5
        sc.beginPath(); sc.moveTo(13, -10)
        sc.quadraticCurveTo(18 + armSw * 0.6, 0, 15 + armSw * 0.4, 10 + Math.abs(armSw) * 0.3); sc.stroke()
        sc.fillStyle = '#ffe0b2'
        sc.beginPath(); sc.arc(15 + armSw * 0.4, 11 + Math.abs(armSw) * 0.3, 3.8, 0, Math.PI * 2); sc.fill()

        // 脖子
        sc.fillStyle = '#ffcc80'; sc.fillRect(-3, -22, 6, 5)

        // 头（后脑勺）
        var headGrad = sc.createRadialGradient(0, -30, 2, 0, -28, 13)
        headGrad.addColorStop(0, '#5d4037'); headGrad.addColorStop(0.7, '#4e342e'); headGrad.addColorStop(1, '#3e2723')
        sc.fillStyle = headGrad
        sc.beginPath(); sc.arc(0, -30, 12, 0, Math.PI * 2); sc.fill()

        // 头发层次（多层弧线，随风飘动）
        sc.strokeStyle = 'rgba(62,39,35,0.7)'; sc.lineWidth = 1.2
        var hairWind = Math.sin(phase * 0.5) * 0.15
        for (var a = -2.5; a < 0.8; a += 0.25) {
          sc.beginPath(); sc.arc(0, -32, 10 + Math.sin(a + hairWind) * 1.5, a + hairWind, a + 0.18 + hairWind); sc.stroke()
        }
        // 头发高光
        sc.strokeStyle = 'rgba(100,70,55,0.5)'; sc.lineWidth = 1.5
        sc.beginPath(); sc.arc(0, -33, 8, -2.2 + hairWind, -1.2 + hairWind); sc.stroke()

        sc.fillStyle = 'rgba(255,255,255,0.1)'
        sc.beginPath(); sc.ellipse(0, -37, 6, 3, 0, 0, Math.PI * 2); sc.fill()

        // 耳机
        sc.strokeStyle = '#333'; sc.lineWidth = 2.5
        sc.beginPath(); sc.arc(0, -34, 14, -2.8, -0.34); sc.stroke()
        // 耳罩
        sc.fillStyle = '#444'
        sc.beginPath(); sc.ellipse(-13, -29, 4.5, 5.5, 0.1, 0, Math.PI * 2); sc.fill()
        sc.beginPath(); sc.ellipse(13, -29, 4.5, 5.5, -0.1, 0, Math.PI * 2); sc.fill()
        // 耳罩内部
        sc.fillStyle = '#222'
        sc.beginPath(); sc.ellipse(-13, -29, 3, 4, 0, 0, Math.PI * 2); sc.fill()
        sc.beginPath(); sc.ellipse(13, -29, 3, 4, 0, 0, Math.PI * 2); sc.fill()
        // 耳罩高光
        sc.fillStyle = 'rgba(255,255,255,0.15)'
        sc.beginPath(); sc.ellipse(-14, -31, 2, 2, 0, 0, Math.PI * 2); sc.fill()
        sc.beginPath(); sc.ellipse(12, -31, 2, 2, 0, 0, Math.PI * 2); sc.fill()

        // 头带 (on top of headphone)
        sc.strokeStyle = '#e53935'; sc.lineWidth = 2.5
        sc.beginPath(); sc.arc(0, -30, 12.5, -2.7, -0.44); sc.stroke()
      }))
    })(fi)
  }

  // --- 预渲染：2帧滑铲 ---
  var slideFrames = []
  for (var si = 0; si < 2; si++) {
    (function(slideIdx) {
      slideFrames.push(createSprite(SLIDE_SP_W, SLIDE_SP_H, function(sc, w, h) {
        var cx = w / 2, py = h / 2 + 5
        var phase = slideIdx * Math.PI

        sc.save()
        sc.translate(cx, py)
        sc.rotate(-1.2)

        // 腿
        sc.strokeStyle = '#263238'; sc.lineWidth = 5.5; sc.lineCap = 'round'
        sc.beginPath(); sc.moveTo(-4, 10); sc.lineTo(-8, 28); sc.stroke()
        sc.lineWidth = 6
        sc.beginPath(); sc.moveTo(4, 10); sc.lineTo(12, 24); sc.stroke()

        // 鞋
        sc.fillStyle = '#d32f2f'
        roundRect(sc, -13, 26, 11, 6, 2.5); sc.fill()
        sc.fillStyle = '#ef5350'
        roundRect(sc, 7, 22, 11, 6, 2.5); sc.fill()
        // 鞋底纹路
        sc.strokeStyle = 'rgba(0,0,0,0.3)'; sc.lineWidth = 0.8
        for (var ni = 0; ni < 3; ni++) {
          sc.beginPath(); sc.moveTo(-11 + ni * 3, 31); sc.lineTo(-11 + ni * 3 + 2, 31); sc.stroke()
        }

        // 裤子
        var pantsGrad = sc.createLinearGradient(0, 5, 0, 14)
        pantsGrad.addColorStop(0, '#1a237e'); pantsGrad.addColorStop(1, '#0d1642')
        sc.fillStyle = pantsGrad
        roundRect(sc, -10, 4, 20, 11, 3); sc.fill()

        // 身体
        var bodyGrad = sc.createLinearGradient(-14, -16, 14, 6)
        bodyGrad.addColorStop(0, '#0288d1'); bodyGrad.addColorStop(0.5, '#0277bd'); bodyGrad.addColorStop(1, '#01579b')
        sc.fillStyle = bodyGrad
        roundRect(sc, -14, -16, 28, 24, 6); sc.fill()

        // 缝合线
        sc.strokeStyle = 'rgba(0,0,0,0.12)'; sc.lineWidth = 1
        sc.beginPath(); sc.moveTo(0, -12); sc.lineTo(0, 6); sc.stroke()
        sc.beginPath(); sc.moveTo(-14, -10); sc.lineTo(-9, -12); sc.stroke()
        sc.beginPath(); sc.moveTo(14, -10); sc.lineTo(9, -12); sc.stroke()

        // 背包
        sc.fillStyle = '#1565c0'
        roundRect(sc, -8, -12, 16, 16, 3); sc.fill()
        sc.fillStyle = 'rgba(255,255,0,0.6)'
        sc.fillRect(-6, 0, 12, 2)

        // 号码
        sc.fillStyle = 'rgba(255,255,255,0.18)'
        sc.font = 'bold 12px Arial'; sc.textAlign = 'center'; sc.textBaseline = 'middle'
        sc.fillText('7', 0, -3)

        // 手臂
        sc.strokeStyle = '#0277bd'; sc.lineWidth = 5; sc.lineCap = 'round'
        sc.beginPath(); sc.moveTo(-14, -8)
        sc.quadraticCurveTo(-22, -14, -26, -6); sc.stroke()
        sc.fillStyle = '#ffcc80'
        sc.beginPath(); sc.arc(-26, -6, 3.5, 0, Math.PI * 2); sc.fill()
        sc.strokeStyle = '#0288d1'; sc.lineWidth = 5.5
        sc.beginPath(); sc.moveTo(14, -8)
        sc.quadraticCurveTo(22, -14, 26, -6); sc.stroke()
        sc.fillStyle = '#ffe0b2'
        sc.beginPath(); sc.arc(26, -6, 3.8, 0, Math.PI * 2); sc.fill()

        // 脖子
        sc.fillStyle = '#ffcc80'; sc.fillRect(-3, -20, 6, 4)

        // 头
        var headGrad = sc.createRadialGradient(0, -26, 2, 0, -24, 11)
        headGrad.addColorStop(0, '#5d4037'); headGrad.addColorStop(0.7, '#4e342e'); headGrad.addColorStop(1, '#3e2723')
        sc.fillStyle = headGrad
        sc.beginPath(); sc.arc(0, -26, 11, 0, Math.PI * 2); sc.fill()

        // 耳机
        sc.strokeStyle = '#333'; sc.lineWidth = 2.5
        sc.beginPath(); sc.arc(0, -30, 13, -2.8, -0.34); sc.stroke()
        sc.fillStyle = '#444'
        sc.beginPath(); sc.ellipse(-12, -26, 4, 5, 0.1, 0, Math.PI * 2); sc.fill()
        sc.beginPath(); sc.ellipse(12, -26, 4, 5, -0.1, 0, Math.PI * 2); sc.fill()
        sc.fillStyle = '#222'
        sc.beginPath(); sc.ellipse(-12, -26, 2.5, 3.5, 0, 0, Math.PI * 2); sc.fill()
        sc.beginPath(); sc.ellipse(12, -26, 2.5, 3.5, 0, 0, Math.PI * 2); sc.fill()

        // 头带
        sc.strokeStyle = '#e53935'; sc.lineWidth = 2.5
        sc.beginPath(); sc.arc(0, -26, 11.5, -2.7, -0.44); sc.stroke()

        sc.restore()
      }))
    })(si)
  }

  // --- 预渲染：5种障碍物 ---
  var OBS_SP_W = 70, OBS_SP_H = 90

  // 0: 交通锥
  var obsConeSprite = createSprite(OBS_SP_W, OBS_SP_H, function(sc, w, h) {
    var cx = w / 2, base = h - 5
    // 底座
    sc.fillStyle = '#222'
    roundRect(sc, cx - 18, base - 8, 36, 8, 2); sc.fill()
    // 锥体
    sc.beginPath()
    sc.moveTo(cx, 8)
    sc.lineTo(cx + 16, base - 8)
    sc.lineTo(cx - 16, base - 8)
    sc.closePath()
    var coneGrad = sc.createLinearGradient(cx - 16, 0, cx + 16, 0)
    coneGrad.addColorStop(0, '#cc4400'); coneGrad.addColorStop(0.5, '#ff6600'); coneGrad.addColorStop(1, '#cc4400')
    sc.fillStyle = coneGrad; sc.fill()
    // 白色条纹
    sc.fillStyle = 'rgba(255,255,255,0.9)'
    sc.beginPath()
    sc.moveTo(cx - 6, 30); sc.lineTo(cx + 6, 30)
    sc.lineTo(cx + 10, 40); sc.lineTo(cx - 10, 40)
    sc.closePath(); sc.fill()
    sc.beginPath()
    sc.moveTo(cx - 11, 50); sc.lineTo(cx + 11, 50)
    sc.lineTo(cx + 14, 60); sc.lineTo(cx - 14, 60)
    sc.closePath(); sc.fill()
    // 顶部反光
    sc.fillStyle = 'rgba(255,255,200,0.7)'
    sc.beginPath(); sc.arc(cx, 10, 4, 0, Math.PI * 2); sc.fill()
    sc.fillStyle = 'rgba(255,255,255,0.4)'
    sc.beginPath(); sc.arc(cx - 1, 9, 2, 0, Math.PI * 2); sc.fill()
  })

  // 1: 路障栅栏
  var obsBarrierSprite = createSprite(OBS_SP_W, OBS_SP_H, function(sc, w, h) {
    var cx = w / 2, base = h - 5
    // 支架腿
    sc.fillStyle = '#666'; sc.lineWidth = 3
    sc.fillRect(cx - 22, base - 35, 4, 35)
    sc.fillRect(cx + 18, base - 35, 4, 35)
    // 横杆
    for (var bi = 0; bi < 2; bi++) {
      var by = base - 55 + bi * 25
      sc.fillStyle = '#cc0000'
      sc.fillRect(cx - 28, by, 56, 10)
      // 白色条纹
      sc.fillStyle = '#fff'
      for (var si = 0; si < 4; si++) {
        sc.fillRect(cx - 26 + si * 14, by + 1, 7, 8)
      }
    }
    // 反光点
    sc.fillStyle = 'rgba(255,200,100,0.6)'
    sc.beginPath(); sc.arc(cx - 25, base - 52, 3, 0, Math.PI * 2); sc.fill()
    sc.beginPath(); sc.arc(cx + 25, base - 52, 3, 0, Math.PI * 2); sc.fill()
    // 支架底部
    sc.fillStyle = '#555'
    sc.fillRect(cx - 26, base - 3, 8, 3)
    sc.fillRect(cx + 18, base - 3, 8, 3)
  })

  // 2: 垃圾桶
  var obsTrashSprite = createSprite(OBS_SP_W, OBS_SP_H, function(sc, w, h) {
    var cx = w / 2, base = h - 5
    // 桶身
    var bodyGrad = sc.createLinearGradient(cx - 16, 0, cx + 16, 0)
    bodyGrad.addColorStop(0, '#555'); bodyGrad.addColorStop(0.3, '#888')
    bodyGrad.addColorStop(0.7, '#777'); bodyGrad.addColorStop(1, '#444')
    sc.fillStyle = bodyGrad
    sc.beginPath()
    sc.moveTo(cx - 14, base - 55)
    sc.lineTo(cx + 14, base - 55)
    sc.lineTo(cx + 17, base)
    sc.lineTo(cx - 17, base)
    sc.closePath(); sc.fill()
    // 环带
    sc.strokeStyle = '#999'; sc.lineWidth = 2
    sc.beginPath(); sc.moveTo(cx - 15, base - 40); sc.lineTo(cx + 15, base - 40); sc.stroke()
    sc.beginPath(); sc.moveTo(cx - 16, base - 20); sc.lineTo(cx + 16, base - 20); sc.stroke()
    // 盖子
    sc.fillStyle = '#999'
    sc.beginPath()
    sc.ellipse(cx, base - 55, 17, 5, 0, 0, Math.PI * 2)
    sc.fill()
    sc.fillStyle = '#aaa'
    sc.beginPath()
    sc.ellipse(cx, base - 57, 15, 4, 0, 0, Math.PI * 2)
    sc.fill()
    // 把手
    sc.strokeStyle = '#bbb'; sc.lineWidth = 2.5
    sc.beginPath(); sc.arc(cx, base - 62, 5, Math.PI, 0); sc.stroke()
    // 高光
    sc.fillStyle = 'rgba(255,255,255,0.15)'
    sc.fillRect(cx - 12, base - 50, 4, 40)
  })

  // 3: 快递箱堆
  var obsBoxSprite = createSprite(OBS_SP_W, OBS_SP_H, function(sc, w, h) {
    var cx = w / 2, base = h - 5
    // 底部大箱
    sc.fillStyle = '#8d6e40'
    roundRect(sc, cx - 20, base - 35, 40, 35, 3); sc.fill()
    sc.strokeStyle = '#6d4c2a'; sc.lineWidth = 1.5
    roundRect(sc, cx - 20, base - 35, 40, 35, 3); sc.stroke()
    // 胶带
    sc.fillStyle = '#c9a96e'
    sc.fillRect(cx - 2, base - 35, 4, 35)
    sc.fillRect(cx - 20, base - 20, 40, 3)
    // 标签
    sc.fillStyle = '#fff'
    sc.fillRect(cx + 6, base - 30, 12, 8)
    sc.fillStyle = '#333'; sc.font = '5px Arial'
    sc.fillText('FAST', cx + 7, base - 24)

    // 上方小箱
    sc.fillStyle = '#a07850'
    roundRect(sc, cx - 14, base - 58, 30, 23, 2); sc.fill()
    sc.strokeStyle = '#7d5c3a'; sc.lineWidth = 1.5
    roundRect(sc, cx - 14, base - 58, 30, 23, 2); sc.stroke()
    // 胶带
    sc.fillStyle = '#c9a96e'
    sc.fillRect(cx - 1, base - 58, 3, 23)
    // 标签
    sc.fillStyle = '#e74c3c'
    sc.fillRect(cx - 12, base - 53, 10, 6)
    sc.fillStyle = '#fff'; sc.font = 'bold 4px Arial'; sc.textAlign = 'center'
    sc.fillText('!', cx - 7, base - 48)

    // 顶部倾斜小箱
    sc.save()
    sc.translate(cx - 5, base - 60)
    sc.rotate(-0.15)
    sc.fillStyle = '#b8925a'
    roundRect(sc, -10, -18, 22, 18, 2); sc.fill()
    sc.strokeStyle = '#8d6e40'; sc.lineWidth = 1
    roundRect(sc, -10, -18, 22, 18, 2); sc.stroke()
    sc.fillStyle = '#c9a96e'
    sc.fillRect(-1, -18, 2, 18)
    sc.restore()
  })

  // 4: 施工警示牌
  var obsSignSprite = createSprite(OBS_SP_W, OBS_SP_H, function(sc, w, h) {
    var cx = w / 2, base = h - 5
    // 支撑架腿
    sc.strokeStyle = '#555'; sc.lineWidth = 3
    sc.beginPath(); sc.moveTo(cx - 12, base); sc.lineTo(cx, base - 40); sc.stroke()
    sc.beginPath(); sc.moveTo(cx + 12, base); sc.lineTo(cx, base - 40); sc.stroke()
    // 横撑
    sc.strokeStyle = '#444'; sc.lineWidth = 2
    sc.beginPath(); sc.moveTo(cx - 8, base - 15); sc.lineTo(cx + 8, base - 15); sc.stroke()

    // 三角形警示牌
    sc.beginPath()
    sc.moveTo(cx, 5)
    sc.lineTo(cx + 25, base - 38)
    sc.lineTo(cx - 25, base - 38)
    sc.closePath()
    // 黄色填充
    var signGrad = sc.createLinearGradient(0, 5, 0, base - 38)
    signGrad.addColorStop(0, '#ffd600'); signGrad.addColorStop(1, '#f9a825')
    sc.fillStyle = signGrad; sc.fill()
    // 黑色边框
    sc.strokeStyle = '#000'; sc.lineWidth = 3; sc.stroke()

    // 内三角
    sc.beginPath()
    sc.moveTo(cx, 18)
    sc.lineTo(cx + 18, base - 43)
    sc.lineTo(cx - 18, base - 43)
    sc.closePath()
    sc.strokeStyle = '#000'; sc.lineWidth = 2; sc.stroke()

    // 感叹号
    sc.fillStyle = '#000'; sc.font = 'bold 22px Arial'; sc.textAlign = 'center'; sc.textBaseline = 'middle'
    sc.fillText('!', cx, base - 55)
  })

  var obstacleSprites = [obsConeSprite, obsBarrierSprite, obsTrashSprite, obsBoxSprite, obsSignSprite]

  // --- 预渲染：3种收集品 ---
  var COLLECT_SP = 40

  // 金币 sprite
  var coinSprite = createSprite(COLLECT_SP, COLLECT_SP, function(sc, w, h) {
    var cx = w / 2, cy = h / 2, r = 16
    // 外圈
    sc.fillStyle = '#b8860b'
    sc.beginPath(); sc.arc(cx, cy, r + 2, 0, Math.PI * 2); sc.fill()
    // 主体
    var cg = sc.createRadialGradient(cx - r * 0.25, cy - r * 0.25, 0, cx, cy, r)
    cg.addColorStop(0, '#fffacd'); cg.addColorStop(0.3, '#fff8dc'); cg.addColorStop(0.7, '#ffd700'); cg.addColorStop(1, '#cd9b1d')
    sc.fillStyle = cg
    sc.beginPath(); sc.arc(cx, cy, r, 0, Math.PI * 2); sc.fill()
    // 内圈
    sc.strokeStyle = '#8b6914'; sc.lineWidth = 2.5
    sc.beginPath(); sc.arc(cx, cy, r * 0.6, 0, Math.PI * 2); sc.stroke()
    // $
    sc.fillStyle = '#8b6914'; sc.font = 'bold 18px Arial'
    sc.textAlign = 'center'; sc.textBaseline = 'middle'; sc.fillText('$', cx, cy + 1)
    // 高光弧
    sc.strokeStyle = 'rgba(255,255,255,0.5)'; sc.lineWidth = 2
    sc.beginPath(); sc.arc(cx, cy, r * 0.8, -2.2, -0.8); sc.stroke()
  })

  // 蓝宝石 sprite
  var gemSprite = createSprite(COLLECT_SP, COLLECT_SP, function(sc, w, h) {
    var cx = w / 2, cy = h / 2
    // 菱形宝石
    sc.beginPath()
    sc.moveTo(cx, cy - 16)        // 上
    sc.lineTo(cx + 12, cy - 4)    // 右上
    sc.lineTo(cx + 10, cy + 2)    // 右腰
    sc.lineTo(cx, cy + 16)        // 下
    sc.lineTo(cx - 10, cy + 2)    // 左腰
    sc.lineTo(cx - 12, cy - 4)    // 左上
    sc.closePath()
    var gemGrad = sc.createLinearGradient(cx, cy - 16, cx, cy + 16)
    gemGrad.addColorStop(0, '#8fd4ff'); gemGrad.addColorStop(0.3, '#2196f3')
    gemGrad.addColorStop(0.7, '#1565c0'); gemGrad.addColorStop(1, '#0d47a1')
    sc.fillStyle = gemGrad; sc.fill()
    sc.strokeStyle = '#90caf9'; sc.lineWidth = 1.5; sc.stroke()

    // 切面线
    sc.strokeStyle = 'rgba(255,255,255,0.35)'; sc.lineWidth = 1
    sc.beginPath(); sc.moveTo(cx - 12, cy - 4); sc.lineTo(cx, cy + 4); sc.lineTo(cx + 12, cy - 4); sc.stroke()
    sc.beginPath(); sc.moveTo(cx, cy - 16); sc.lineTo(cx - 4, cy - 2); sc.stroke()
    sc.beginPath(); sc.moveTo(cx, cy - 16); sc.lineTo(cx + 4, cy - 2); sc.stroke()

    // 高光
    sc.fillStyle = 'rgba(255,255,255,0.5)'
    sc.beginPath()
    sc.moveTo(cx - 3, cy - 12); sc.lineTo(cx + 3, cy - 12)
    sc.lineTo(cx + 1, cy - 6); sc.lineTo(cx - 5, cy - 4)
    sc.closePath(); sc.fill()
  })

  // 红星星 sprite
  var starSprite = createSprite(COLLECT_SP, COLLECT_SP, function(sc, w, h) {
    var cx = w / 2, cy = h / 2, outerR = 16, innerR = 7

    // 五角星
    sc.beginPath()
    for (var i = 0; i < 5; i++) {
      var outerAngle = -Math.PI / 2 + (i * 2 * Math.PI / 5)
      var innerAngle = outerAngle + Math.PI / 5
      if (i === 0) sc.moveTo(cx + outerR * Math.cos(outerAngle), cy + outerR * Math.sin(outerAngle))
      else sc.lineTo(cx + outerR * Math.cos(outerAngle), cy + outerR * Math.sin(outerAngle))
      sc.lineTo(cx + innerR * Math.cos(innerAngle), cy + innerR * Math.sin(innerAngle))
    }
    sc.closePath()

    var starGrad = sc.createRadialGradient(cx, cy, 0, cx, cy, outerR)
    starGrad.addColorStop(0, '#ff6b6b'); starGrad.addColorStop(0.5, '#e53935'); starGrad.addColorStop(1, '#b71c1c')
    sc.fillStyle = starGrad; sc.fill()
    sc.strokeStyle = '#ffcdd2'; sc.lineWidth = 1.5; sc.stroke()

    // 中心高光
    sc.fillStyle = 'rgba(255,255,255,0.4)'
    sc.beginPath(); sc.arc(cx - 2, cy - 2, 4, 0, Math.PI * 2); sc.fill()
  })

  var collectSprites = [coinSprite, gemSprite, starSprite]
  var collectScores = [50, 150, 300]
  var collectGlowColors = [
    'rgba(255,215,0,', // coin gold
    'rgba(33,150,243,', // gem blue
    'rgba(229,57,53,', // star red
  ]

  // --- 预渲染：路灯 ---
  var LAMP_SP_W = 30, LAMP_SP_H = 120
  var lampSprite = createSprite(LAMP_SP_W, LAMP_SP_H, function(sc, w, h) {
    var cx = w / 2
    // 灯柱
    var poleGrad = sc.createLinearGradient(cx - 2, 0, cx + 2, 0)
    poleGrad.addColorStop(0, '#555'); poleGrad.addColorStop(0.5, '#888'); poleGrad.addColorStop(1, '#555')
    sc.fillStyle = poleGrad
    sc.fillRect(cx - 2, 20, 4, h - 25)
    // 灯头
    sc.fillStyle = '#aaa'
    roundRect(sc, cx - 8, 10, 16, 12, 3); sc.fill()
    // 灯泡发光
    var bulbGrad = sc.createRadialGradient(cx, 16, 1, cx, 16, 10)
    bulbGrad.addColorStop(0, 'rgba(255,200,100,0.9)')
    bulbGrad.addColorStop(0.5, 'rgba(255,180,60,0.4)')
    bulbGrad.addColorStop(1, 'rgba(255,180,60,0)')
    sc.fillStyle = bulbGrad
    sc.beginPath(); sc.arc(cx, 16, 10, 0, Math.PI * 2); sc.fill()
    // 底座
    sc.fillStyle = '#666'
    sc.fillRect(cx - 5, h - 8, 10, 8)
  })

  // --- 预渲染：城市剪影 sprite (中景天际线) ---
  var SKYLINE_W = W * 2, SKYLINE_H = Math.floor(H * CFG.HORIZON_Y * 0.4)
  var skylineSprite = createSprite(SKYLINE_W, SKYLINE_H, function(sc, w, h) {
    // 深色城市轮廓
    sc.fillStyle = '#0a0a18'
    sc.fillRect(0, 0, w, h)
    // 生成随机天际线
    var x = 0
    while (x < w) {
      var bw = 10 + Math.random() * 30
      var bh = h * (0.2 + Math.random() * 0.7)
      var by = h - bh
      // 建筑主体
      var bGrad = sc.createLinearGradient(x, by, x + bw, by)
      bGrad.addColorStop(0, 'rgba(15,20,40,0.95)')
      bGrad.addColorStop(1, 'rgba(10,15,30,0.95)')
      sc.fillStyle = bGrad
      sc.fillRect(x, by, bw, bh)
      // 零星灯光窗户
      for (var wy = by + 3; wy < h - 3; wy += 5) {
        for (var wx = x + 2; wx < x + bw - 2; wx += 5) {
          if (Math.random() < 0.25) {
            sc.fillStyle = Math.random() > 0.5 ? 'rgba(255,200,100,0.6)' : 'rgba(100,180,255,0.3)'
            sc.fillRect(wx, wy, 2, 2)
          }
        }
      }
      // 顶部轮廓线
      sc.strokeStyle = 'rgba(50,70,120,0.4)'
      sc.lineWidth = 0.5
      sc.beginPath(); sc.moveTo(x, by); sc.lineTo(x + bw, by); sc.stroke()
      x += bw + Math.random() * 5
    }
    // 底部渐变消融
    var fadeGrad = sc.createLinearGradient(0, h * 0.7, 0, h)
    fadeGrad.addColorStop(0, 'rgba(10,10,26,0)')
    fadeGrad.addColorStop(1, 'rgba(10,10,26,1)')
    sc.fillStyle = fadeGrad
    sc.fillRect(0, h * 0.7, w, h * 0.3)
  })

  // --- 预渲染：薄云带 sprite (2条) ---
  var CLOUD_W = W * 2, CLOUD_H = 40
  var cloudSprites = []
  for (var ci = 0; ci < 2; ci++) {
    (function(idx) {
      cloudSprites.push(createSprite(CLOUD_W, CLOUD_H, function(sc, w, h) {
        var midY = h / 2
        sc.globalAlpha = 0.15 + idx * 0.05
        for (var seg = 0; seg < 12; seg++) {
          var sx = seg * (w / 12) + Math.random() * 30
          var sw = 60 + Math.random() * 100
          var sh = 8 + Math.random() * 14
          var cGrad = sc.createRadialGradient(sx + sw / 2, midY, 0, sx + sw / 2, midY, sw / 2)
          cGrad.addColorStop(0, 'rgba(120,130,160,0.4)')
          cGrad.addColorStop(1, 'rgba(120,130,160,0)')
          sc.fillStyle = cGrad
          sc.beginPath(); sc.ellipse(sx + sw / 2, midY + (Math.random() - 0.5) * 10, sw / 2, sh, 0, 0, Math.PI * 2); sc.fill()
        }
      }))
    })(ci)
  }

  // --- 预渲染：8种3D建筑正面 sprite (玻璃幕墙) ---
  var BLDG_FRONT_W = 80, BLDG_FRONT_H = 160
  var buildingFrontSprites = []
  var buildingColors = [
    {glass: '#1a3a5a', frame: '#0a2040', lit: '#ffd740'},
    {glass: '#1a2a4a', frame: '#0a1830', lit: '#ffab40'},
    {glass: '#0f2840', frame: '#081828', lit: '#80d8ff'},
    {glass: '#1a3050', frame: '#0a2038', lit: '#ffcc02'},
    {glass: '#142838', frame: '#081820', lit: '#64ffda'},
    {glass: '#1a2838', frame: '#0a1828', lit: '#ff8a65'},
    {glass: '#102838', frame: '#081420', lit: '#b388ff'},
    {glass: '#1a3048', frame: '#0a2030', lit: '#84ffff'},
  ]
  for (var bi = 0; bi < 8; bi++) {
    (function(idx) {
      var bc = buildingColors[idx]
      buildingFrontSprites.push(createSprite(BLDG_FRONT_W, BLDG_FRONT_H, function(sc, w, h) {
        // 整体玻璃幕墙背景
        var bgGrad = sc.createLinearGradient(0, 0, w, 0)
        bgGrad.addColorStop(0, bc.glass)
        bgGrad.addColorStop(0.5, lighten(bc.glass, 0.1))
        bgGrad.addColorStop(1, bc.glass)
        sc.fillStyle = bgGrad
        sc.fillRect(0, 0, w, h)
        // 窗格网格
        var cols = 4 + (idx % 3), rows = 10 + (idx % 4)
        var gapX = w / cols, gapY = h / rows
        for (var ry = 0; ry < rows; ry++) {
          for (var cx = 0; cx < cols; cx++) {
            var wx = cx * gapX + 2, wy = ry * gapY + 2
            var ww = gapX - 4, wh = gapY - 3
            // 窗户是否亮灯 (约30%亮)
            var isLit = ((idx * 7 + ry * 13 + cx * 17) % 10) < 3
            if (isLit) {
              sc.fillStyle = bc.lit
              sc.globalAlpha = 0.5 + ((ry + cx) % 5) * 0.1
            } else {
              sc.fillStyle = '#080c18'
              sc.globalAlpha = 0.7
            }
            sc.fillRect(wx, wy, ww, wh)
          }
        }
        sc.globalAlpha = 1
        // 窗框线
        sc.strokeStyle = bc.frame
        sc.lineWidth = 1.5
        for (var ry = 0; ry <= rows; ry++) {
          sc.beginPath(); sc.moveTo(0, ry * gapY); sc.lineTo(w, ry * gapY); sc.stroke()
        }
        for (var cx = 0; cx <= cols; cx++) {
          sc.beginPath(); sc.moveTo(cx * gapX, 0); sc.lineTo(cx * gapX, h); sc.stroke()
        }
        // 垂直反光条
        sc.fillStyle = 'rgba(100,160,220,0.08)'
        sc.fillRect(w * 0.3, 0, w * 0.08, h)
        sc.fillRect(w * 0.6, 0, w * 0.05, h)
      }))
    })(bi)
  }

  // --- 预渲染：8种3D建筑侧面 sprite ---
  var BLDG_SIDE_W = 30, BLDG_SIDE_H = 160
  var buildingSideSprites = []
  for (var bi = 0; bi < 8; bi++) {
    (function(idx) {
      var bc = buildingColors[idx]
      buildingSideSprites.push(createSprite(BLDG_SIDE_W, BLDG_SIDE_H, function(sc, w, h) {
        // 暗面主体 (比正面暗40%)
        sc.fillStyle = darken(bc.glass, 0.4)
        sc.fillRect(0, 0, w, h)
        // 少量窗户
        var rows = 10 + (idx % 4)
        var gapY = h / rows
        for (var ry = 0; ry < rows; ry++) {
          if ((idx * 3 + ry * 7) % 5 < 1) {
            sc.fillStyle = bc.lit
            sc.globalAlpha = 0.25
            sc.fillRect(4, ry * gapY + 3, w - 8, gapY - 5)
          }
        }
        sc.globalAlpha = 1
        // 竖线纹理
        sc.strokeStyle = 'rgba(0,0,0,0.2)'
        sc.lineWidth = 0.5
        for (var lx = 5; lx < w; lx += 7) {
          sc.beginPath(); sc.moveTo(lx, 0); sc.lineTo(lx, h); sc.stroke()
        }
      }))
    })(bi)
  }

  // --- 预渲染：路面沥青纹理条 ---
  var ROAD_TEX_W = W, ROAD_TEX_H = 4
  var roadTextureSprite = createSprite(ROAD_TEX_W, ROAD_TEX_H, function(sc, w, h) {
    sc.fillStyle = '#2a2a38'
    sc.fillRect(0, 0, w, h)
    // 细微颗粒噪点
    for (var px = 0; px < w; px += 2) {
      for (var py = 0; py < h; py++) {
        if (Math.random() < 0.3) {
          var v = 30 + Math.random() * 20
          sc.fillStyle = 'rgba(' + Math.floor(v) + ',' + Math.floor(v) + ',' + Math.floor(v + 8) + ',0.4)'
          sc.fillRect(px, py, 1, 1)
        }
      }
    }
  })

  // --- 预渲染：路灯光锥 sprite ---
  var CONE_SP_W = 60, CONE_SP_H = 120
  var lightConeSprite = createSprite(CONE_SP_W, CONE_SP_H, function(sc, w, h) {
    // 三角形径向渐变光锥（从顶部灯头向下扩散）
    var grad = sc.createRadialGradient(w / 2, 0, 2, w / 2, h * 0.6, w * 0.5)
    grad.addColorStop(0, 'rgba(255,200,100,0.35)')
    grad.addColorStop(0.4, 'rgba(255,180,80,0.15)')
    grad.addColorStop(1, 'rgba(255,180,80,0)')
    sc.fillStyle = grad
    // 三角形遮罩
    sc.beginPath()
    sc.moveTo(w / 2 - 3, 0)
    sc.lineTo(w / 2 + 3, 0)
    sc.lineTo(w, h)
    sc.lineTo(0, h)
    sc.closePath()
    sc.fill()
  })

  // --- 预渲染：路灯地面光池 sprite ---
  var POOL_SP_W = 120, POOL_SP_H = 40
  var lightPoolSprite = createSprite(POOL_SP_W, POOL_SP_H, function(sc, w, h) {
    var grad = sc.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2)
    grad.addColorStop(0, 'rgba(255,200,100,0.2)')
    grad.addColorStop(0.5, 'rgba(255,180,80,0.08)')
    grad.addColorStop(1, 'rgba(255,180,80,0)')
    sc.fillStyle = grad
    sc.beginPath(); sc.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); sc.fill()
  })

  // ---------- 3D建筑数据 ----------
  var buildings3D = []
  function generateBuildings3D() {
    buildings3D = []
    for (var side = 0; side < 2; side++) {
      for (var i = 0; i < 8; i++) {
        buildings3D.push({
          z: i * 0.12 + 0.05 + Math.random() * 0.04,
          side: side === 0 ? -1 : 1,
          type: randInt(0, 7),
          offsetX: rand(10, 40),
          heightScale: rand(0.7, 1.3),
        })
      }
    }
    buildings3D.sort(function(a, b) { return b.z - a.z })
  }
  generateBuildings3D()

  // ---------- 云层状态 ----------
  var cloudOffsets = [0, 0]
  var cloudSpeeds = [0.15, 0.25]

  // ---------- 环境状态 ----------
  var streetLamps = []
  for (var li = 0; li < 8; li++) {
    streetLamps.push({
      z: li * 0.13 + 0.05,
      side: li % 2 === 0 ? -1 : 1,
      flicker: rand(0, Math.PI * 2),
    })
  }

  var neonSigns = []
  for (var ni = 0; ni < 5; ni++) {
    var neonTexts = ['OPEN', 'CAFE', 'BAR', '24H', 'NEON']
    var neonColors = ['#ff4081', '#00e5ff', '#76ff03', '#ffd740', '#e040fb']
    neonSigns.push({
      x: rand(0, W * 0.35) + (ni % 2 === 0 ? 0 : W * 0.65),
      y: rand(H * 0.15, H * 0.32),
      text: neonTexts[ni],
      color: neonColors[ni],
      phase: rand(0, Math.PI * 2),
      speed: rand(0.03, 0.08),
    })
  }

  var shootingStar = { active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, trail: [] }

  // ---------- 背景元素（一次性生成） ----------
  var stars = []
  for (var i = 0; i < 100; i++) {
    stars.push({
      x: rand(0, W), y: rand(0, H * CFG.HORIZON_Y * 0.95),
      r: rand(0.4, 1.8), tw: rand(0, Math.PI * 2), spd: rand(0.01, 0.04),
    })
  }

  // ---------- 游戏状态 ----------
  var gameState = 'ready' // ready | playing | over

  var state = {}
  function resetState() {
    state = {
      lane: 1, targetLane: 1, laneX: W / 2,
      jumpVel: 0, jumpY: 0, isJumping: false, jumpCount: 0,
      isSliding: false, slideTimer: 0,
      speed: CFG.INITIAL_SPEED, roadOffset: 0,
      frame: 0, runAnim: 0,
      obstacles: [], coins: [], particles: [],
      score: 0, coinCount: 0, distance: 0,
      alive: true, shakeX: 0, shakeY: 0, flashAlpha: 0,
    }
  }
  resetState()

  var highScore = P.storageGet('runner_hs') || 0

  // ---------- 更新逻辑 ----------
  function update() {
    var s = state
    s.frame++

    if (gameState !== 'playing') {
      s.roadOffset = (s.roadOffset + 1.5) % 200
      return
    }
    if (!s.alive) return

    s.runAnim += 0.15 * s.speed
    s.distance += s.speed * 0.1
    s.roadOffset = (s.roadOffset + s.speed * 3) % 200

    if (s.speed < CFG.MAX_SPEED) s.speed += CFG.ACCEL

    // 车道切换
    var tx = laneX(s.targetLane, 0)
    s.laneX = lerp(s.laneX, tx, 0.15)
    if (Math.abs(s.laneX - tx) < 1) s.lane = s.targetLane

    // 跳跃
    if (s.isJumping) {
      s.isSliding = false; s.slideTimer = 0
      s.jumpY += s.jumpVel
      s.jumpVel -= CFG.GRAVITY
      if (s.jumpY <= 0) { s.jumpY = 0; s.jumpVel = 0; s.isJumping = false; s.jumpCount = 0 }
    }

    // 滑铲计时
    if (s.isSliding) {
      s.slideTimer--
      if (s.slideTimer <= 0) { s.isSliding = false; s.slideTimer = 0 }
    }

    // 生成障碍
    var spawnGap = Math.max(28, Math.floor(CFG.SPAWN_INTERVAL - s.speed * 3))
    if (s.frame % spawnGap === 0) spawnObstacle()

    // 生成收集品
    var coinGap = Math.max(18, Math.floor(CFG.COIN_INTERVAL - s.speed * 2))
    if (s.frame % coinGap === 0) spawnCoin()

    // 更新障碍
    for (var i = s.obstacles.length - 1; i >= 0; i--) {
      var ob = s.obstacles[i]
      ob.z -= s.speed * 0.008
      if (ob.z < -0.1) { s.obstacles.splice(i, 1); s.score += 10; continue }
      if (ob.z < 0.07 && ob.z > 0.02) {
        var obX = laneX(ob.lane, ob.z)
        var obHalfW = 15
        var playerHalfW = 6
        var dx = Math.abs(s.laneX - obX)
        var hitDist = obHalfW + playerHalfW

        if (dx < hitDist) {
          if (s.jumpY < ob.h * 0.3) {
            doGameOver(); return
          } else if (!ob.cleared) {
            ob.cleared = true
            s.score += 30
            for (var j = 0; j < 8; j++) {
              s.particles.push({
                x: s.laneX + rand(-15, 15), y: H * CFG.PLAYER_Y + rand(-5, 5),
                vx: rand(-3, 3), vy: rand(-4, -1),
                r: rand(2, 4), color: '#4fc3f7', life: 0.8,
              })
            }
          }
        }
      }
    }

    // 更新收集品
    for (var i = s.coins.length - 1; i >= 0; i--) {
      var c = s.coins[i]
      c.z -= s.speed * 0.008
      c.anim += 0.08
      if (c.z < -0.1) { s.coins.splice(i, 1); continue }
      if (c.z < 0.15 && c.z > -0.02 && !c.hit) {
        var coinX = laneX(c.lane, Math.max(0, c.z))
        if (Math.abs(s.laneX - coinX) < 30) {
          c.hit = true; s.coinCount++; s.score += collectScores[c.type]; emitParticles(c)
        }
      }
      if (c.hit) { c.alpha = Math.max(0, c.alpha - 0.1); if (c.alpha <= 0) s.coins.splice(i, 1) }
    }

    // 粒子
    for (var i = s.particles.length - 1; i >= 0; i--) {
      var p = s.particles[i]
      p.x += p.vx; p.y += p.vy; p.vy += 0.2; p.life -= 0.025
      if (p.life <= 0) s.particles.splice(i, 1)
    }

    // 流星更新
    updateShootingStar()

    s.shakeX *= 0.85; s.shakeY *= 0.85; s.flashAlpha *= 0.9
  }

  function spawnObstacle() {
    var s = state
    var lane = randInt(0, 2)
    var last = s.obstacles[s.obstacles.length - 1]
    if (last && last.z > 0.85 && last.lane === lane) lane = (lane + randInt(1, 2)) % 3
    var type = randInt(0, 4)
    s.obstacles.push({ lane: lane, z: 1.05, h: rand(55, 85), w: rand(0.9, 1.2), type: type })
  }

  function spawnCoin() {
    var s = state
    var count = Math.random() < 0.3 ? randInt(2, 4) : 1
    var lane = randInt(0, 2)
    for (var i = 0; i < count; i++) {
      // 0=coin(60%), 1=gem(25%), 2=star(15%)
      var roll = Math.random()
      var type = roll < 0.60 ? 0 : (roll < 0.85 ? 1 : 2)
      s.coins.push({ lane: lane, z: 1.05 + i * 0.06, anim: rand(0, Math.PI * 2), alpha: 1, hit: false, type: type })
    }
  }

  function emitParticles(coin) {
    var s = state
    var info = project(Math.max(0, coin.z))
    var cx = laneX(coin.lane, Math.max(0, coin.z))
    var colors = coin.type === 0 ? ['#ffd700', '#feca57'] : (coin.type === 1 ? ['#2196f3', '#90caf9'] : ['#e53935', '#ff6b6b'])
    for (var i = 0; i < 14; i++) {
      s.particles.push({
        x: cx + rand(-10, 10), y: info.y - 20 * info.scale + rand(-10, 10),
        vx: rand(-5, 5), vy: rand(-7, -1),
        r: rand(2, 6), color: colors[randInt(0, 1)], life: 1.0,
      })
    }
  }

  function updateShootingStar() {
    if (!shootingStar.active) {
      // ~0.3% chance per frame to spawn
      if (Math.random() < 0.003) {
        shootingStar.active = true
        shootingStar.x = rand(W * 0.1, W * 0.9)
        shootingStar.y = rand(0, H * 0.15)
        shootingStar.vx = rand(3, 7) * (Math.random() > 0.5 ? 1 : -1)
        shootingStar.vy = rand(1, 3)
        shootingStar.life = 1.0
        shootingStar.trail = []
      }
    } else {
      shootingStar.trail.push({ x: shootingStar.x, y: shootingStar.y })
      if (shootingStar.trail.length > 12) shootingStar.trail.shift()
      shootingStar.x += shootingStar.vx
      shootingStar.y += shootingStar.vy
      shootingStar.life -= 0.02
      if (shootingStar.life <= 0 || shootingStar.x < -20 || shootingStar.x > W + 20) {
        shootingStar.active = false
        shootingStar.trail = []
      }
    }
  }

  function doGameOver() {
    var s = state
    s.alive = false
    s.shakeX = rand(-10, 10); s.shakeY = rand(-6, 6); s.flashAlpha = 0.7
    gameState = 'over'
    if (s.score > highScore) {
      highScore = s.score
      P.storageSet('runner_hs', highScore)
    }
    P.vibrate()
  }

  // ---------- 渲染 ----------
  function draw() {
    var s = state
    ctx.save()
    ctx.translate(s.shakeX, s.shakeY)

    drawSky(); drawStars(); drawClouds(); drawShootingStar(); drawCitySkyline()
    drawRoad(); drawRoadTexture(); drawRoadReflections(); drawLaneMarkers()
    drawBuildings3D(); drawNeonSigns(); drawStreetLamps()
    drawDepthFog()
    drawCoins(); drawObstacles(); drawJumpTrail(); drawPlayer(); drawParticles()
    drawFlash()

    if (gameState === 'playing') drawHUD()
    if (gameState === 'ready') drawStartScreen()
    if (gameState === 'over') drawOverScreen()

    ctx.restore()
  }

  // --- 天空（多层视差 + 城市光晕 + 月亮环形山） ---
  function drawSky() {
    var hy = H * CFG.HORIZON_Y
    // 远景夜空渐变
    var grad = ctx.createLinearGradient(0, 0, 0, hy)
    grad.addColorStop(0, '#050510')
    grad.addColorStop(0.3, '#0d0d1a')
    grad.addColorStop(0.6, '#1a1a2e')
    grad.addColorStop(1, '#16213e')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, W, hy + 2)

    // 城市光污染 (地平线暖紫/橙色径向渐变)
    var pollGrad = ctx.createRadialGradient(W / 2, hy, 0, W / 2, hy, W * 0.7)
    pollGrad.addColorStop(0, 'rgba(120,60,30,0.25)')
    pollGrad.addColorStop(0.3, 'rgba(80,40,80,0.12)')
    pollGrad.addColorStop(0.7, 'rgba(40,20,60,0.05)')
    pollGrad.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = pollGrad
    ctx.fillRect(0, hy * 0.4, W, hy * 0.6 + 2)

    // 月亮
    var moonX = W * 0.8, moonY = H * 0.1, moonR = W * 0.04
    // 月亮外光晕
    var moonGrad = ctx.createRadialGradient(moonX, moonY, moonR * 0.2, moonX, moonY, moonR * 3.5)
    moonGrad.addColorStop(0, 'rgba(255,255,230,0.5)')
    moonGrad.addColorStop(0.2, 'rgba(255,255,230,0.15)')
    moonGrad.addColorStop(0.5, 'rgba(200,210,255,0.05)')
    moonGrad.addColorStop(1, 'rgba(200,210,255,0)')
    ctx.fillStyle = moonGrad
    ctx.beginPath(); ctx.arc(moonX, moonY, moonR * 3.5, 0, Math.PI * 2); ctx.fill()
    // 月球本体
    ctx.fillStyle = '#eeeee8'
    ctx.beginPath(); ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2); ctx.fill()
    // 月球环形山
    ctx.fillStyle = 'rgba(180,175,160,0.4)'
    ctx.beginPath(); ctx.arc(moonX - moonR * 0.3, moonY - moonR * 0.2, moonR * 0.2, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = 'rgba(160,155,140,0.3)'
    ctx.beginPath(); ctx.arc(moonX + moonR * 0.25, moonY + moonR * 0.3, moonR * 0.25, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = 'rgba(170,165,150,0.25)'
    ctx.beginPath(); ctx.arc(moonX + moonR * 0.1, moonY - moonR * 0.4, moonR * 0.15, 0, Math.PI * 2); ctx.fill()

    // 地面（人行道区域）
    ctx.fillStyle = C.sideWalk
    ctx.fillRect(0, hy, W, H - hy)
  }

  // --- 星星 ---
  function drawStars() {
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i]
      s.tw += s.spd
      ctx.globalAlpha = 0.3 + 0.7 * Math.abs(Math.sin(s.tw))
      ctx.fillStyle = C.stars
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  // --- 流星 ---
  function drawShootingStar() {
    if (!shootingStar.active) return
    var ss = shootingStar
    // 尾迹
    for (var i = 0; i < ss.trail.length; i++) {
      var t = ss.trail[i]
      var alpha = (i / ss.trail.length) * 0.6 * ss.life
      ctx.globalAlpha = alpha
      ctx.fillStyle = '#fff'
      var r = 1 + (i / ss.trail.length) * 2
      ctx.beginPath(); ctx.arc(t.x, t.y, r, 0, Math.PI * 2); ctx.fill()
    }
    // 头部
    ctx.globalAlpha = ss.life
    ctx.fillStyle = '#fff'
    ctx.shadowColor = '#fff'; ctx.shadowBlur = 8
    ctx.beginPath(); ctx.arc(ss.x, ss.y, 3, 0, Math.PI * 2); ctx.fill()
    ctx.shadowBlur = 0
    ctx.globalAlpha = 1
  }

  // --- 薄云层（视差滚动）---
  function drawClouds() {
    var hy = H * CFG.HORIZON_Y
    for (var i = 0; i < cloudSprites.length; i++) {
      cloudOffsets[i] = (cloudOffsets[i] + cloudSpeeds[i]) % CLOUD_W
      var drawY = hy * (0.25 + i * 0.2)
      ctx.globalAlpha = 0.4 + i * 0.1
      // sin波形缓慢飘移
      var waveX = Math.sin(state.frame * 0.002 + i * 1.5) * 20
      var ox = -cloudOffsets[i] + waveX
      ctx.drawImage(cloudSprites[i], ox, drawY, CLOUD_W, CLOUD_H)
      if (ox + CLOUD_W < W) {
        ctx.drawImage(cloudSprites[i], ox + CLOUD_W, drawY, CLOUD_W, CLOUD_H)
      }
    }
    ctx.globalAlpha = 1
  }

  // --- 中景城市剪影（视差滚动 0.3x）---
  function drawCitySkyline() {
    var hy = H * CFG.HORIZON_Y
    var scrollSpeed = state.roadOffset * 0.3
    var ox = -(scrollSpeed % SKYLINE_W)
    var drawY = hy - SKYLINE_H * 0.7
    ctx.globalAlpha = 0.85
    ctx.drawImage(skylineSprite, ox, drawY, SKYLINE_W, SKYLINE_H)
    if (ox + SKYLINE_W < W) {
      ctx.drawImage(skylineSprite, ox + SKYLINE_W, drawY, SKYLINE_W, SKYLINE_H)
    }
    ctx.globalAlpha = 1
  }

  // --- 3D透视建筑（正面+侧面+屋顶） ---
  function drawBuildings3D() {
    var s = state
    for (var i = 0; i < buildings3D.length; i++) {
      var b = buildings3D[i]
      // 建筑z随道路偏移循环
      var z = ((b.z + s.roadOffset * 0.001) % 1)
      if (z < 0.05 || z > 0.95) continue
      var info = project(z)
      var scale = info.scale
      if (scale < 0.05) continue

      // 应用雾化
      var fa = fogAlpha(z)
      if (fa < 0.05) continue

      // 建筑位置在道路边缘外侧
      var roadEdge = info.roadW / 2
      var lx = W / 2 + b.side * (roadEdge * 0.55 + b.offsetX * scale + 30 * scale)

      // 绘制尺寸
      var frontW = BLDG_FRONT_W * scale * 0.8
      var frontH = BLDG_FRONT_H * scale * b.heightScale
      var sideW = BLDG_SIDE_W * scale * 0.6
      var baseY = info.y

      ctx.globalAlpha = fa

      // 侧面（靠近道路的一侧）
      if (b.side === -1) {
        // 左侧建筑：侧面在右
        ctx.drawImage(buildingSideSprites[b.type], lx + frontW * 0.5, baseY - frontH, sideW, frontH)
        // 正面
        ctx.drawImage(buildingFrontSprites[b.type], lx - frontW * 0.5, baseY - frontH, frontW, frontH)
      } else {
        // 右侧建筑：侧面在左
        ctx.drawImage(buildingSideSprites[b.type], lx - frontW * 0.5 - sideW, baseY - frontH, sideW, frontH)
        // 正面
        ctx.drawImage(buildingFrontSprites[b.type], lx - frontW * 0.5, baseY - frontH, frontW, frontH)
      }

      // 屋顶轮廓线
      ctx.strokeStyle = 'rgba(80,120,180,0.3)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(lx - frontW * 0.5, baseY - frontH)
      ctx.lineTo(lx + frontW * 0.5, baseY - frontH)
      ctx.stroke()

      // 部分建筑有屋顶细节（天线/水塔）
      if (i % 3 === 0) {
        // 天线
        ctx.strokeStyle = 'rgba(100,100,120,0.6)'
        ctx.lineWidth = 1
        var antennaX = lx + (b.side * frontW * 0.2)
        ctx.beginPath()
        ctx.moveTo(antennaX, baseY - frontH)
        ctx.lineTo(antennaX, baseY - frontH - 12 * scale)
        ctx.stroke()
        // 红灯
        ctx.fillStyle = 'rgba(255,50,50,0.7)'
        ctx.beginPath(); ctx.arc(antennaX, baseY - frontH - 12 * scale, 2 * scale, 0, Math.PI * 2); ctx.fill()
      }
    }
    ctx.globalAlpha = 1
  }

  // --- 霓虹招牌 ---
  function drawNeonSigns() {
    for (var i = 0; i < neonSigns.length; i++) {
      var ns = neonSigns[i]
      ns.phase += ns.speed
      var flicker = Math.sin(ns.phase) * 0.3 + 0.7
      // 有时闪灭
      if (Math.sin(ns.phase * 3.7) > 0.92) flicker = 0.1

      ctx.globalAlpha = flicker
      ctx.fillStyle = ns.color
      ctx.shadowColor = ns.color; ctx.shadowBlur = 12
      ctx.font = 'bold 10px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      ctx.fillText(ns.text, ns.x, ns.y)

      // 边框
      var tw = ctx.measureText(ns.text).width
      ctx.strokeStyle = ns.color; ctx.lineWidth = 1
      ctx.globalAlpha = flicker * 0.4
      roundRect(ctx, ns.x - tw / 2 - 4, ns.y - 8, tw + 8, 16, 2); ctx.stroke()

      ctx.shadowBlur = 0
      ctx.globalAlpha = 1
    }
  }

  // --- 道路（3D路缘石增强）---
  function drawRoad() {
    var hy = H * CFG.HORIZON_Y, cx = W / 2
    var tl = cx - W * CFG.ROAD_TOP_W / 2, tr = cx + W * CFG.ROAD_TOP_W / 2
    var bl = cx - W * CFG.ROAD_BOT_W / 2, br = cx + W * CFG.ROAD_BOT_W / 2

    // 道路主体
    var rg = ctx.createLinearGradient(0, hy, 0, H)
    rg.addColorStop(0, '#1a1a28'); rg.addColorStop(0.5, '#222233'); rg.addColorStop(1, C.road)
    ctx.fillStyle = rg
    ctx.beginPath(); ctx.moveTo(tl, hy); ctx.lineTo(tr, hy)
    ctx.lineTo(br, H); ctx.lineTo(bl, H); ctx.closePath(); ctx.fill()

    // 3D路缘石（左侧）
    var curbW = 6 // 路缘石宽度参数
    // 路缘石顶面 (浅灰)
    ctx.fillStyle = '#555560'
    ctx.beginPath()
    ctx.moveTo(tl, hy); ctx.lineTo(tl - curbW * 0.3, hy)
    ctx.lineTo(bl - curbW * 2, H); ctx.lineTo(bl, H)
    ctx.closePath(); ctx.fill()
    // 路缘石侧面 (深灰)
    ctx.fillStyle = '#2a2a35'
    ctx.beginPath()
    ctx.moveTo(tl - curbW * 0.3, hy); ctx.lineTo(tl - curbW * 0.5, hy + 1)
    ctx.lineTo(bl - curbW * 2.5, H + 3); ctx.lineTo(bl - curbW * 2, H)
    ctx.closePath(); ctx.fill()

    // 路缘石（右侧）
    ctx.fillStyle = '#555560'
    ctx.beginPath()
    ctx.moveTo(tr, hy); ctx.lineTo(tr + curbW * 0.3, hy)
    ctx.lineTo(br + curbW * 2, H); ctx.lineTo(br, H)
    ctx.closePath(); ctx.fill()
    ctx.fillStyle = '#2a2a35'
    ctx.beginPath()
    ctx.moveTo(tr + curbW * 0.3, hy); ctx.lineTo(tr + curbW * 0.5, hy + 1)
    ctx.lineTo(br + curbW * 2.5, H + 3); ctx.lineTo(br + curbW * 2, H)
    ctx.closePath(); ctx.fill()

    // 发光边线
    ctx.strokeStyle = C.roadEdge; ctx.lineWidth = 2.5
    ctx.shadowColor = C.roadEdge; ctx.shadowBlur = 10
    ctx.beginPath(); ctx.moveTo(tl, hy); ctx.lineTo(bl, H); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(tr, hy); ctx.lineTo(br, H); ctx.stroke()

    // 中间发光线
    ctx.strokeStyle = 'rgba(74,144,217,0.3)'; ctx.lineWidth = 1.5; ctx.shadowBlur = 6
    ctx.beginPath(); ctx.moveTo(cx, hy); ctx.lineTo(cx, H); ctx.stroke()
    ctx.shadowBlur = 0
  }

  // --- 路面沥青纹理 ---
  function drawRoadTexture() {
    var hy = H * CFG.HORIZON_Y
    var totalH = H - hy
    // 以透视缩放平铺纹理条
    var steps = 12
    for (var i = 0; i < steps; i++) {
      var z = i / steps
      var info = project(z)
      var nextInfo = project(Math.min(1, (i + 1) / steps))
      var stripH = Math.abs(nextInfo.y - info.y)
      if (stripH < 1) continue
      var stripW = info.roadW
      var sx = W / 2 - stripW / 2
      ctx.globalAlpha = 0.15 * (1 - z * 0.6)
      ctx.drawImage(roadTextureSprite, sx, info.y - stripH, stripW, stripH)
    }
    ctx.globalAlpha = 1
  }

  // --- 湿地镜面反射（路灯光带+建筑光斑+波纹）---
  function drawRoadReflections() {
    var s = state, hy = H * CFG.HORIZON_Y, time = s.frame * 0.03

    // 路灯反射光带
    for (var i = 0; i < streetLamps.length; i++) {
      var lamp = streetLamps[i]
      var z = ((lamp.z + s.roadOffset * 0.001) % 1)
      if (z < 0.05 || z > 0.95) continue
      var info = project(z)
      var scale = info.scale
      if (scale < 0.1) continue

      var roadEdge = info.roadW / 2
      var lx = W / 2 + lamp.side * (roadEdge * 0.55 + 15 * scale)

      // 垂直模糊反射光带（在灯正下方路面）
      var refH = 20 * scale
      var refW = 8 * scale
      var refAlpha = 0.12 * (1 - z)
      // 波纹扰动
      var waveOff = Math.sin(info.y * 0.1 + time) * 3 * scale
      ctx.globalAlpha = refAlpha
      var refGrad = ctx.createLinearGradient(lx + waveOff, info.y, lx + waveOff, info.y + refH)
      refGrad.addColorStop(0, 'rgba(255,200,100,0.6)')
      refGrad.addColorStop(0.5, 'rgba(255,180,80,0.3)')
      refGrad.addColorStop(1, 'rgba(255,180,80,0)')
      ctx.fillStyle = refGrad
      ctx.fillRect(lx + waveOff - refW / 2, info.y, refW, refH)
    }

    // 建筑灯光反射（随机光斑）
    for (var i = 0; i < 18; i++) {
      var rz = ((i * 0.055 + s.roadOffset * 0.0015) % 1)
      if (rz < 0.05 || rz > 0.92) continue
      var info = project(rz)
      var refW = info.roadW * 0.5

      // 波纹扰动 X
      var waveX = Math.sin(info.y * 0.08 + time + i * 2.1) * 5

      // 交替冷暖色光斑
      var colors = ['rgba(255,200,100,', 'rgba(74,144,217,', 'rgba(255,64,129,', 'rgba(0,229,255,', 'rgba(118,255,3,']
      var ci = (i * 3 + Math.floor(s.frame * 0.003)) % colors.length
      var spotAlpha = 0.06 * (1 - rz)
      if (rz < 0.3) spotAlpha *= 1.5 // 近处反射更强

      ctx.globalAlpha = spotAlpha
      ctx.fillStyle = colors[ci] + '1)'
      var spotX = W / 2 - refW / 2 + (i % 5) * (refW / 5) + waveX
      var spotW = 12 + (1 - rz) * 20
      ctx.fillRect(spotX, info.y - 1, spotW, 2.5 * info.scale)
    }
    ctx.globalAlpha = 1
  }

  // --- 车道标记（发光增强）---
  function drawLaneMarkers() {
    var s = state, hy = H * CFG.HORIZON_Y, totalH = H - hy
    var segN = 22, off = (s.roadOffset % (totalH / segN * 2)) / (totalH / segN * 2)

    for (var lane = 0; lane < 2; lane++) {
      for (var i = 0; i < segN; i++) {
        var t1 = (i + off * 2) / segN, t2 = (i + off * 2 + 0.5) / segN
        if (t1 >= 1 || t2 <= 0 || i % 2 !== 0) continue
        var z1 = Math.min(1, Math.max(0, t1)), z2 = Math.min(1, Math.max(0, t2))
        var p1 = project(z1), p2 = project(z2)
        var lr = (lane + 1) / CFG.LANE_COUNT
        var x1 = W / 2 + (lr - 0.5) * p1.roadW, x2 = W / 2 + (lr - 0.5) * p2.roadW
        var brightness = Math.max(0.08, 1 - z1)

        // 发光模糊底层（近处更亮更宽）
        ctx.globalAlpha = brightness * 0.25
        ctx.strokeStyle = 'rgba(150,170,220,0.5)'
        ctx.lineWidth = Math.max(2, 5 * p1.scale)
        ctx.beginPath(); ctx.moveTo(x1, p1.y); ctx.lineTo(x2, p2.y); ctx.stroke()

        // 主标记线
        ctx.globalAlpha = brightness * 0.6
        ctx.strokeStyle = C.laneBright; ctx.lineWidth = Math.max(1, 2.5 * p1.scale)
        ctx.beginPath(); ctx.moveTo(x1, p1.y); ctx.lineTo(x2, p2.y); ctx.stroke()
      }
    }
    ctx.globalAlpha = 1
  }

  // --- 路灯（光锥+大地面光池）---
  function drawStreetLamps() {
    var s = state
    for (var i = 0; i < streetLamps.length; i++) {
      var lamp = streetLamps[i]
      var z = ((lamp.z + s.roadOffset * 0.001) % 1)
      if (z < 0.02 || z > 0.98) continue
      var info = project(z)
      var scale = info.scale
      if (scale < 0.1) continue

      // 应用雾化
      var fa = fogAlpha(z)

      // 路灯位置在道路边
      var roadEdge = info.roadW / 2
      var lx = W / 2 + lamp.side * (roadEdge * 0.55 + 15 * scale)
      var ly = info.y

      ctx.globalAlpha = Math.min(1, scale * 2) * fa

      // 绘制光锥 sprite（从灯头向下扩散）
      var coneW = CONE_SP_W * scale * 1.2
      var coneH = CONE_SP_H * scale * 0.8
      ctx.drawImage(lightConeSprite, lx - coneW / 2, ly - LAMP_SP_H * scale + 10 * scale, coneW, coneH)

      // 绘制地面光池 sprite
      var poolW = POOL_SP_W * scale * 1.5
      var poolH = POOL_SP_H * scale * 1.2
      ctx.drawImage(lightPoolSprite, lx - poolW / 2, ly - poolH * 0.3, poolW, poolH)

      // 绘制路灯 sprite
      var sw = LAMP_SP_W * scale, sh = LAMP_SP_H * scale
      ctx.drawImage(lampSprite, lx - sw / 2, ly - sh, sw, sh)

      // 灯光投射到路面（增强版）
      lamp.flicker += 0.05
      var lightAlpha = 0.1 + Math.sin(lamp.flicker) * 0.04
      var lightGrad = ctx.createRadialGradient(lx, ly, 0, lx, ly, 60 * scale)
      lightGrad.addColorStop(0, 'rgba(255,200,100,' + lightAlpha + ')')
      lightGrad.addColorStop(0.6, 'rgba(255,180,80,' + (lightAlpha * 0.3) + ')')
      lightGrad.addColorStop(1, 'rgba(255,180,80,0)')
      ctx.fillStyle = lightGrad
      ctx.beginPath(); ctx.arc(lx, ly, 60 * scale, 0, Math.PI * 2); ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  // --- 景深雾化工具函数 ---
  function fogAlpha(z) {
    if (z < 0.5) return 1.0
    return Math.max(0.2, 1.0 - (z - 0.5) * 1.6)
  }

  // --- 景深雾化层 ---
  function drawDepthFog() {
    var hy = H * CFG.HORIZON_Y
    // 全局雾层：从下到上半透明蓝灰渐变
    var fogGrad = ctx.createLinearGradient(0, H, 0, hy)
    fogGrad.addColorStop(0, 'rgba(20,30,60,0)')          // 底部（近）完全透明
    fogGrad.addColorStop(0.5, 'rgba(20,30,60,0.05)')
    fogGrad.addColorStop(0.8, 'rgba(20,30,60,0.15)')
    fogGrad.addColorStop(1, 'rgba(20,30,60,0.3)')         // 顶部（远/地平线）
    ctx.fillStyle = fogGrad
    ctx.fillRect(0, hy, W, H - hy)
  }

  // --- 障碍物（sprite-based） ---
  function drawObstacles() {
    var sorted = state.obstacles.slice().sort(function (a, b) { return b.z - a.z })
    for (var idx = 0; idx < sorted.length; idx++) {
      var ob = sorted[idx]
      if (ob.z < 0 || ob.z > 1) continue
      var info = project(ob.z)
      var cx = laneX(ob.lane, ob.z)
      var scale = info.scale * ob.w
      var sw = OBS_SP_W * scale, sh = OBS_SP_H * scale

      // 应用景深雾化
      var fa = fogAlpha(ob.z)
      ctx.globalAlpha = fa

      // 阴影
      ctx.fillStyle = 'rgba(0,0,0,0.5)'
      ctx.beginPath(); ctx.ellipse(cx, info.y + 3, sw * 0.5, 6 * info.scale, 0, 0, Math.PI * 2); ctx.fill()

      // 绘制对应类型的 sprite
      ctx.drawImage(obstacleSprites[ob.type], cx - sw / 2, info.y - sh, sw, sh)
    }
    ctx.globalAlpha = 1
  }

  // --- 收集品（sprite-based + fogAlpha） ---
  function drawCoins() {
    for (var idx = 0; idx < state.coins.length; idx++) {
      var c = state.coins[idx]
      if (c.z < 0 || c.z > 1 || c.hit) continue
      var info = project(c.z)
      var cx = laneX(c.lane, c.z)
      var scale = info.scale
      var r = 18 * scale
      var fy = info.y - 35 * scale + Math.sin(c.anim) * 6 * scale

      // 应用景深雾化
      var fa = fogAlpha(c.z)
      ctx.globalAlpha = c.alpha * fa

      // 外层光环
      var glowBase = collectGlowColors[c.type]
      var glow = ctx.createRadialGradient(cx, fy, r * 0.3, cx, fy, r * 3.5)
      glow.addColorStop(0, glowBase + '0.4)')
      glow.addColorStop(0.5, glowBase + '0.1)')
      glow.addColorStop(1, glowBase + '0)')
      ctx.fillStyle = glow
      ctx.beginPath(); ctx.arc(cx, fy, r * 3.5, 0, Math.PI * 2); ctx.fill()

      // 旋转/缩放
      var sq = Math.abs(Math.cos(c.anim))
      ctx.save()
      ctx.translate(cx, fy)
      ctx.scale(Math.max(0.3, sq) * scale, scale)

      var sp = collectSprites[c.type]
      ctx.drawImage(sp, -COLLECT_SP / 2, -COLLECT_SP / 2, COLLECT_SP, COLLECT_SP)

      ctx.restore()
      ctx.globalAlpha = 1
    }
  }

  // --- 跳跃拖尾 ---
  function drawJumpTrail() {
    var s = state
    if (s.jumpY < 8) return
    var cx = s.laneX
    var baseY = H * CFG.PLAYER_Y
    var py = baseY - s.jumpY

    var trailCount = Math.min(5, Math.floor(s.jumpY / 20))
    for (var i = 1; i <= trailCount; i++) {
      var t = i / (trailCount + 1)
      var ty = py + (baseY - py) * t
      var alpha = 0.12 * (1 - t)
      ctx.globalAlpha = alpha
      ctx.fillStyle = '#4fc3f7'
      roundRect(ctx, cx - 10, ty - 14, 20, 26, 6); ctx.fill()
    }

    ctx.globalAlpha = 0.4
    ctx.strokeStyle = '#4fc3f7'; ctx.lineWidth = 2; ctx.setLineDash([4, 4])
    ctx.beginPath(); ctx.moveTo(cx, baseY); ctx.quadraticCurveTo(cx, py - 10, cx, py + 10); ctx.stroke()
    ctx.setLineDash([])

    if (s.jumpY > 5 && s.jumpY < 40) {
      ctx.fillStyle = 'rgba(200,200,200,0.25)'
      for (var i = 0; i < 3; i++) {
        var dx = (i - 1) * 15
        var r = 6 - i * 1.5
        ctx.beginPath(); ctx.arc(cx + dx, baseY + 3, r, 0, Math.PI * 2); ctx.fill()
      }
    }

    ctx.globalAlpha = 1
  }

  // --- 玩家（sprite-based + 动态灯光阴影） ---
  function drawPlayer() {
    var s = state
    var cx = s.laneX
    var baseY = H * CFG.PLAYER_Y

    // 动态阴影：根据最近路灯方向投射
    var nearestLamp = null, minDist = Infinity
    for (var i = 0; i < streetLamps.length; i++) {
      var lamp = streetLamps[i]
      var z = ((lamp.z + s.roadOffset * 0.001) % 1)
      if (z < 0.01 || z > 0.2) continue // 只考虑近处路灯
      var info = project(z)
      var roadEdge = info.roadW / 2
      var lx = W / 2 + lamp.side * (roadEdge * 0.55 + 15 * info.scale)
      var dist = Math.abs(lx - cx) + Math.abs(info.y - baseY)
      if (dist < minDist) { minDist = dist; nearestLamp = {x: lx, y: info.y - LAMP_SP_H * info.scale * 0.3} }
    }

    // 绘制灯光投射阴影
    if (nearestLamp && minDist < 200) {
      var shadowDirX = (cx - nearestLamp.x) * 0.5
      var shadowAlpha = Math.max(0.1, 0.35 * (1 - minDist / 200))
      ctx.fillStyle = 'rgba(0,0,0,' + shadowAlpha + ')'
      ctx.beginPath()
      ctx.ellipse(cx + shadowDirX * 0.3, baseY + 6, 20 + Math.abs(shadowDirX) * 0.2, 6, 0, 0, Math.PI * 2)
      ctx.fill()
    }

    if (s.isSliding) {
      drawPlayerSlide(cx, baseY)
    } else {
      drawPlayerRun(cx, baseY)
    }
  }

  // --- 跑步姿态（sprite-based） ---
  function drawPlayerRun(cx, baseY) {
    var s = state
    var py = baseY - s.jumpY
    var bob = Math.abs(Math.sin(s.runAnim * 2)) * 3

    // 地面阴影
    var ss = Math.max(0.3, 1 - s.jumpY / 140)
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.globalAlpha = ss * 0.7
    ctx.beginPath(); ctx.ellipse(cx, baseY + 6, 24 * ss, 8 * ss, 0, 0, Math.PI * 2); ctx.fill()
    ctx.globalAlpha = 1

    // 计算帧索引
    var frameIdx = Math.floor(((s.runAnim / (Math.PI * 2)) * 8) % 8)
    if (frameIdx < 0) frameIdx += 8

    ctx.drawImage(runFrames[frameIdx], cx - SP_W / 2, py - bob - SP_H + 40, SP_W, SP_H)
  }

  // --- 滑铲姿态（sprite-based） ---
  function drawPlayerSlide(cx, baseY) {
    var s = state
    var py = baseY + 8

    // 地面阴影
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.globalAlpha = 0.7
    ctx.beginPath(); ctx.ellipse(cx, baseY + 8, 30, 10, 0, 0, Math.PI * 2); ctx.fill()
    ctx.globalAlpha = 1

    // 火花
    for (var i = 0; i < 4; i++) {
      var sparkX = cx + rand(-20, 20)
      var sparkY = baseY + rand(2, 8)
      var sparkR = rand(1, 3)
      ctx.fillStyle = rand(0, 1) > 0.5 ? '#ffd700' : '#ff8a65'
      ctx.globalAlpha = rand(0.3, 0.8)
      ctx.beginPath(); ctx.arc(sparkX, sparkY, sparkR, 0, Math.PI * 2); ctx.fill()
    }
    ctx.globalAlpha = 1

    // 滑行速度线
    ctx.strokeStyle = 'rgba(79,195,247,0.3)'; ctx.lineWidth = 2
    for (var i = 0; i < 3; i++) {
      var ly = py - 5 + i * 7
      var lx = cx + 20 + i * 5
      ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx + 15 + rand(5, 15), ly); ctx.stroke()
    }

    // 选择滑铲帧
    var slideIdx = (s.frame % 10) < 5 ? 0 : 1
    ctx.drawImage(slideFrames[slideIdx], cx - SLIDE_SP_W / 2, py - SLIDE_SP_H / 2, SLIDE_SP_W, SLIDE_SP_H)

    // 滑铲烟尘
    ctx.fillStyle = 'rgba(180,180,180,0.2)'
    for (var i = 0; i < 4; i++) {
      var dx = rand(-25, 25)
      var dy = rand(-3, 5)
      var dr = rand(3, 7)
      ctx.beginPath(); ctx.arc(cx + dx, baseY + dy + 5, dr, 0, Math.PI * 2); ctx.fill()
    }
  }

  // --- 粒子 ---
  function drawParticles() {
    for (var i = 0; i < state.particles.length; i++) {
      var p = state.particles[i]
      ctx.globalAlpha = p.life
      ctx.fillStyle = p.color; ctx.shadowColor = p.color; ctx.shadowBlur = 5
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * p.life, 0, Math.PI * 2); ctx.fill()
    }
    ctx.globalAlpha = 1; ctx.shadowBlur = 0
  }

  // --- 碰撞闪红 ---
  function drawFlash() {
    if (state.flashAlpha > 0.01) {
      ctx.fillStyle = 'rgba(255,60,60,' + state.flashAlpha + ')'
      ctx.fillRect(0, 0, W, H)
    }
  }

  // --- HUD ---
  function drawHUD() {
    var s = state
    var tg = ctx.createLinearGradient(0, 0, 0, 70)
    tg.addColorStop(0, 'rgba(0,0,0,0.55)'); tg.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = tg; ctx.fillRect(0, 0, W, 70)

    ctx.fillStyle = '#fff'; ctx.font = 'bold 20px Arial'
    ctx.textAlign = 'left'; ctx.textBaseline = 'top'
    ctx.fillText('' + s.score, 18, 18)
    ctx.fillStyle = '#aaa'; ctx.font = '11px Arial'
    ctx.fillText('SCORE', 18, 42)

    ctx.fillStyle = C.coinGold
    ctx.beginPath(); ctx.arc(W - 85, 28, 9, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#b8860b'; ctx.font = 'bold 10px Arial'
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.fillText('$', W - 85, 29)
    ctx.fillStyle = '#ffd700'; ctx.font = 'bold 18px Arial'
    ctx.textAlign = 'left'; ctx.fillText('' + s.coinCount, W - 70, 22)

    ctx.fillStyle = '#aaa'; ctx.font = '12px Arial'; ctx.textAlign = 'left'
    ctx.fillText(Math.floor(s.distance) + 'm', W - 80, 44)

    var sr = (s.speed - CFG.INITIAL_SPEED) / (CFG.MAX_SPEED - CFG.INITIAL_SPEED)
    var bw = 55, bh = 4, bx = W - bw - 18, by = 58
    ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fillRect(bx, by, bw, bh)
    var sg = ctx.createLinearGradient(bx, 0, bx + bw, 0)
    sg.addColorStop(0, '#4fc3f7'); sg.addColorStop(1, '#e74c3c')
    ctx.fillStyle = sg; ctx.fillRect(bx, by, bw * sr, bh)
  }

  // --- 开始画面 ---
  function drawStartScreen() {
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(0, 0, W, H)
    var cy = H * 0.40

    ctx.shadowColor = '#4fc3f7'; ctx.shadowBlur = 30
    ctx.fillStyle = '#4fc3f7'; ctx.font = 'bold ' + (W * 0.1) + 'px Arial'
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.fillText('NIGHT', W / 2, cy - W * 0.06)
    ctx.shadowColor = '#ffd700'; ctx.fillStyle = '#ffd700'
    ctx.fillText('RUNNER', W / 2, cy + W * 0.06)
    ctx.shadowBlur = 0

    ctx.fillStyle = '#bbb'; ctx.font = (W * 0.035) + 'px Arial'
    ctx.fillText('\u9713 \u8679 \u591c \u8dd1', W / 2, cy + W * 0.13)

    if (highScore > 0) {
      ctx.fillStyle = '#ffd700'; ctx.font = (W * 0.03) + 'px Arial'
      ctx.fillText('BEST: ' + highScore, W / 2, cy + W * 0.19)
    }

    var blink = Math.sin(state.frame * 0.06) * 0.4 + 0.6
    ctx.globalAlpha = blink; ctx.fillStyle = '#fff'
    ctx.font = 'bold ' + (W * 0.045) + 'px Arial'
    ctx.fillText('TAP TO START', W / 2, cy + W * 0.3)
    ctx.globalAlpha = 1

    ctx.fillStyle = '#777'; ctx.font = (W * 0.028) + 'px Arial'
    ctx.fillText('\u2190 \u5de6\u6ed1\u6362\u9053  |  \u53f3\u6ed1\u6362\u9053 \u2192', W / 2, cy + W * 0.36)
    ctx.fillText('\u2191 \u4e0a\u6ed1/\u70b9\u51fb\u8df3\u8dc3  |  \u2193 \u4e0b\u6ed1\u6ed1\u94f2', W / 2, cy + W * 0.40)
    ctx.fillText('\u7a7a\u4e2d\u518d\u70b9\u4e8c\u6bb5\u8df3', W / 2, cy + W * 0.44)
  }

  // --- Game Over ---
  function drawOverScreen() {
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(0, 0, W, H)
    var s = state, cy = H * 0.35

    ctx.fillStyle = '#e74c3c'; ctx.shadowColor = '#e74c3c'; ctx.shadowBlur = 20
    ctx.font = 'bold ' + (W * 0.085) + 'px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.fillText('GAME OVER', W / 2, cy); ctx.shadowBlur = 0

    var pw = W * 0.72, ph = H * 0.22, px = (W - pw) / 2, ppy = cy + W * 0.1
    ctx.fillStyle = 'rgba(20,20,40,0.88)'
    roundRect(ctx, px, ppy, pw, ph, 14); ctx.fill()
    ctx.strokeStyle = 'rgba(74,144,217,0.4)'; ctx.lineWidth = 1.5
    roundRect(ctx, px, ppy, pw, ph, 14); ctx.stroke()

    var dy = ppy + ph * 0.2
    ctx.fillStyle = '#aaa'; ctx.font = (W * 0.032) + 'px Arial'; ctx.fillText('SCORE', W / 2, dy)
    ctx.fillStyle = '#fff'; ctx.font = 'bold ' + (W * 0.065) + 'px Arial'; ctx.fillText('' + s.score, W / 2, dy + W * 0.07)

    ctx.font = (W * 0.028) + 'px Arial'
    ctx.fillStyle = '#aaa'; ctx.fillText('Distance: ' + Math.floor(s.distance) + 'm', W / 2 - W * 0.13, dy + W * 0.14)
    ctx.fillStyle = '#ffd700'; ctx.fillText('Coins: ' + s.coinCount, W / 2 + W * 0.13, dy + W * 0.14)

    if (s.score >= highScore && s.score > 0) {
      ctx.fillStyle = '#ffd700'; ctx.font = 'bold ' + (W * 0.035) + 'px Arial'
      ctx.fillText('NEW RECORD!', W / 2, dy + W * 0.2)
    } else {
      ctx.fillStyle = '#888'; ctx.font = (W * 0.028) + 'px Arial'
      ctx.fillText('Best: ' + highScore, W / 2, dy + W * 0.2)
    }

    // 重开按钮
    var bw = W * 0.42, bh = H * 0.06, bx = (W - bw) / 2, by = ppy + ph + W * 0.06
    var btg = ctx.createLinearGradient(bx, by, bx, by + bh)
    btg.addColorStop(0, '#4fc3f7'); btg.addColorStop(1, '#0288d1')
    ctx.fillStyle = btg; ctx.shadowColor = '#4fc3f7'; ctx.shadowBlur = 14
    roundRect(ctx, bx, by, bw, bh, bh / 2); ctx.fill(); ctx.shadowBlur = 0
    ctx.fillStyle = '#fff'; ctx.font = 'bold ' + (W * 0.04) + 'px Arial'
    ctx.fillText('RESTART', W / 2, by + bh / 2)
  }

  // ---------- 输入（使用 Platform 统一回调） ----------
  P.onSwipe(function (dir) {
    if (gameState === 'ready') { gameState = 'playing'; resetState(); return }
    if (gameState === 'over') { gameState = 'playing'; resetState(); return }

    if (gameState === 'playing') {
      if (dir === 'tap' || dir === 'up') {
        // 点击/上滑 — 跳跃（支持二段跳，最多2次）
        if (state.jumpCount < 2) {
          state.isJumping = true
          state.jumpVel = state.jumpCount === 0 ? CFG.JUMP_FORCE : CFG.JUMP_FORCE * 0.8
          state.jumpCount++
        }
      } else if (dir === 'left') {
        if (state.targetLane > 0) state.targetLane--
      } else if (dir === 'right') {
        if (state.targetLane < 2) state.targetLane++
      } else if (dir === 'down') {
        // 下滑 — 滑铲（仅地面可用）
        if (!state.isJumping && !state.isSliding) {
          state.isSliding = true
          state.slideTimer = CFG.SLIDE_DURATION
        }
      }
    }
  })

  // ---------- 主循环 ----------
  function loop() {
    update()
    draw()
    P.raf(loop)
  }

  P.raf(loop)
})()
