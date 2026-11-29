(function(){var d;function show(m){if(!d){d=document.createElement('pre');d.style.cssText='position:fixed;left:0;top:0;right:0;max-height:60%;overflow:auto;background:rgba(0,0,0,.85);color:#f88;font:11px monospace;z-index:99999;margin:0;white-space:pre-wrap';document.body.appendChild(d);}d.textContent+=m+'\n';}
window.addEventListener('error',function(e){show('ERR '+e.message+' @'+e.lineno+':'+e.colno+' '+(e.error&&e.error.stack?e.error.stack.split('\n').slice(0,4).join(' | '):''));});})();
var HauntedHouse = pc.createScript('hauntedHouse');
HauntedHouse.prototype.initialize = function () {};
HauntedHouse.prototype.update = function (dt) {};

/* Lullaby house - PlayCanvas port, slice 1+: kitchen + living room.
 * Self-booting: finds the running pc app, clears the starter scene and builds the rooms with the PlayCanvas engine API.
 * Controls: WASD / arrows + mouse (click to lock) or touch joystick + drag to look. E or button: open/close. F: torch.
 * Geometry, colours, lights follow kitchen.js / livingroom.js of kakashi-market-dev/haunted-house-prototype (three.js original).
 * Textures: Poly Haven CC0 (damaged_plaster, long_white_tiles, dark_wood), loaded from dl.polyhaven.org; floors: #060806 / #8a7d6a squares of 0.25 m. */
(function () {
  'use strict';
  var app = null, T = 0;
  function rnd(seed) { var a = seed; return function () { a = (a * 16807) % 2147483647; return a / 2147483647; }; }
  function wait() {
    app = (pc.AppBase && pc.AppBase.getApplication && pc.AppBase.getApplication()) || pc.app || (pc.Application && pc.Application.getApplication && pc.Application.getApplication());
    if (app && app.root && app.graphicsDevice && app.frame >= 3 && app.root.children.length > 0) { try { boot(); } catch (e) { console.error('HH boot failed', e); window.HH_ERR = String(e && e.stack || e); document.title = 'HHERR ' + String(e && e.stack || e).replace(/\s+/g,' ').slice(0,600); } }
    else setTimeout(wait, 100);
  }
  wait();

  /* QA_CHECKLIST (recheck before every delivery; open ?qa=1&debug=1)
  d1 phase 2 death system DM: counter in localStorage hh_deaths (try/catch, ?nosave=1, memory fallback), DM.kill(reason)/setCount/reset, window.DM + DM_CFG at the module top
  d2 death sequence ~2.5 s, CSS opacity only: freeze, girl 0.8 m in front with face + red flash, thump+boom from the module audio ctx, fade to black 0.8 s, hold 0.5 s, exit hide first (leaveHide, DM.wasHide), respawn at HOUSE_SPAWN with torch on, end girl events + delay ambient 60 s, fade back 0.8 s
  d3 penalties: death 2 blood edge overlay (pointer-events none, edges only); death 3 +0.6 px backdrop blur + vignette (auto fps check, >15% drop -> haze fallback); death 4+ L=min(count-3,5): blur up to 2 px, slight hue/saturate, camera shake <=0.003 rad, faster heartbeat
  d4 gear panel: reset progress with confirm, zeroes counter, clears storage key, removes effects without reload, Arabic RTL, big touch buttons
  d5 ?qa=1 line: deaths=N level=L + every effect state + version; ?debug=1 Kill button; no new kill mechanic (DM.kill ready for a later chase)
  d6 jump scare: she sometimes appears close with her face shown when the player turns around fast (house and preview), plus instant face on the scare button
  d7 (Nov 29, dm-002) controls (mode select, fullscreen, act, torch, stick, lab, desktop hint) raised to z-index 17, above the dmFx blur layer (13) and blood overlay (14), so every button stays sharp and readable at all penalty levels. dm-001 QA (cloud browser, iPhone emulation): deaths 0-6 verified incl. graduated level 3 at 6 deaths, persistence across reload, reset panel clears storage, double-kill guard, preview scare button - dm-002 rechecks the control readability at level 3.
  */
  var HHV = window.HH_VERSION = 'dm-002';
  function boot() {
    document.title = 'HH boot';
    app.root.children.slice().forEach(function (c) { c.enabled = false; });
    var gd = app.graphicsDevice, Q = /[?&]q=(high|4k)/.test(location.search) ? '2k' : '1k';
    var CFG = window.HH_CFG = { kitchenLamp: 0.34, kitchenGain: 2, living: 0.9, torch: 3.2, ambient: 0.02, moon: 0.07, exposure: 0.8 };
    app.scene.ambientLight = new pc.Color(0.03, 0.033, 0.045);
    app.scene.fog.type = pc.FOG_NONE;
    app.scene.exposure = CFG.exposure * (window.__scareMul === undefined ? 1 : window.__scareMul);

    // ---------- textures ----------
    function mkTex(w, h, fmt, mips) { return new pc.Texture(gd, { width: w, height: h, format: fmt, mipmaps: mips !== false, addressU: pc.ADDRESS_REPEAT, addressV: pc.ADDRESS_REPEAT, minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR, anisotropy: 8 }); }
    function canvasTex(w, h, paint, srgb) {
      var c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h);
      var t = mkTex(w, h, (srgb !== false) ? pc.PIXELFORMAT_SRGBA8 : pc.PIXELFORMAT_RGBA8); t.setSource(c); return t;
    }
    var PH = 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/' + Q + '/', texCache = {};
    function phTex(id, kind, srgb, cb) {
      var url = PH + id + '/' + id + '_' + kind + '_' + Q + '.jpg', c = texCache[url];
      if (c) { if (c.tex) cb(c.tex); else c.cbs.push(cb); return; }
      c = texCache[url] = { cbs: [cb] };
      var img = new Image(); img.crossOrigin = 'anonymous';
      img.onload = function () { var t = mkTex(img.width, img.height, srgb ? pc.PIXELFORMAT_SRGBA8 : pc.PIXELFORMAT_RGBA8); t.setSource(img); c.tex = t; c.cbs.forEach(function (f) { f(t); }); c.cbs = []; };
      img.onerror = function () { console.warn('texture failed', url); };
      img.src = url;
    }
    function hex(h) { return new pc.Color(((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255); }
    function css(s) { var c = new pc.Color(); c.fromString(s); return c; }
    function mat(o) {
      var m = new pc.StandardMaterial(); o = o || {};
      m.diffuse = o.map ? new pc.Color(1, 1, 1) : hex(o.color === undefined ? 0x888888 : o.color);
      if (o.map) { m.diffuseMap = o.map; m.diffuseMapTiling = new pc.Vec2(o.tu || 1, o.tv || 1); }
      m.useMetalness = true; m.metalness = o.metal || 0; m.gloss = o.gloss === undefined ? 0.4 : o.gloss;
      if (o.alpha !== undefined) { m.opacity = o.alpha; m.blendType = pc.BLEND_NORMAL; m.depthWrite = false; }
      if (o.emissive) { m.emissive = hex(o.emissive); }
      if (o.double) { m.cull = pc.CULLFACE_NONE; m.twoSidedLighting = true; }
      m.update(); return m;
    }
    // Poly Haven PBR material: sw x sh = real size of the surface in metres, cfg.size = metres covered by one image
    var TEX = {
      wall:  { id: 'damaged_plaster', size: 1.4, tint: 0x8c877e, nor: 1.2 }, wallL: { id: 'damaged_plaster', size: 1.4, tint: 0xa09282, nor: 1.0 },
      tiles: { id: 'long_white_tiles', size: 0.6, tint: 0xd8d0bc, nor: 1 }, ceil: { id: 'damaged_plaster', size: 1.4, tint: 0x6d6a64, nor: 1 },
      wood:  { id: 'dark_wood', size: 1.0, tint: 0x9a8576, nor: 1 }, wain: { id: 'dark_wood', size: 1.0, tint: 0x5e4e42, nor: 1 }, wood2: { id: 'dark_wood', size: 1.0, tint: 0x7a665a, nor: 1 }
    };
    function phMat(cfg, sw, sh, fb, gl) {
      var m = mat({ color: fb, gloss: gl === undefined ? 0.2 : gl }), tl = new pc.Vec2(sw / cfg.size, sh / cfg.size);
      phTex(cfg.id, 'diff', true, function (t) { m.diffuseMap = t; m.diffuseMapTiling = tl; m.diffuse = hex(cfg.tint); m.update(); });
      phTex(cfg.id, 'nor_gl', false, function (t) { m.normalMap = t; m.normalMapTiling = tl; m.bumpiness = cfg.nor || 1; m.update(); });
      phTex(cfg.id, 'rough', false, function (t) { m.glossMap = t; m.glossMapTiling = tl; m.glossMapChannel = 'g'; m.glossInvert = true; m.gloss = 1; m.update(); });
      return m;
    }
    function aged(seed, base, o) {
      o = o || {};
      return canvasTex(512, 512, function (g, w, h) {
        var r = rnd(seed); g.fillStyle = base; g.fillRect(0, 0, w, h);
        for (var i = 0; i < 70; i++) { var x = r() * w, y = r() * h, rad = 20 + r() * 70, b = g.createRadialGradient(x, y, 0, x, y, rad), dk = r() < 0.6;
          b.addColorStop(0, dk ? 'rgba(40,28,10,' + (0.08 + r() * 0.16 * (1 + (o.dark || 0))) + ')' : 'rgba(255,240,200,' + (0.04 + r() * 0.07) + ')'); b.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = b; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
        var nr = Math.round(14 * (o.rust === undefined ? 0.5 : o.rust));
        for (var k = 0; k < nr; k++) { var rx = r() * w, len = 60 + r() * 360, ww = 3 + r() * 16, gr = g.createLinearGradient(0, 0, 0, len); gr.addColorStop(0, 'rgba(110,50,16,' + (0.35 + r() * 0.35) + ')'); gr.addColorStop(1, 'rgba(110,50,16,0)'); g.fillStyle = gr; g.save(); g.translate(rx, r() < 0.5 ? 0 : r() * h * 0.5); g.fillRect(-ww / 2, 0, ww, len); g.restore(); }
        for (var c = 0; c < 38; c++) { var cx = r() * w, cy = r() * h, cw = 3 + r() * 14, chh = 3 + r() * 10; g.fillStyle = 'rgba(60,34,18,0.9)'; g.fillRect(cx, cy, cw, chh); g.fillStyle = 'rgba(200,190,160,0.55)'; g.fillRect(cx - 1, cy - 1, cw + 2, 1.5); }
        g.strokeStyle = 'rgba(30,24,16,0.35)'; g.lineWidth = 1; for (var s = 0; s < 22; s++) { g.beginPath(); var sx = r() * w, sy = r() * h; g.moveTo(sx, sy); g.lineTo(sx + (r() - 0.5) * 140, sy + (r() - 0.5) * 140); g.stroke(); }
        var bg = g.createLinearGradient(0, h, 0, h * 0.55); bg.addColorStop(0, 'rgba(18,12,6,0.65)'); bg.addColorStop(1, 'rgba(18,12,6,0)'); g.fillStyle = bg; g.fillRect(0, h * 0.55, w, h * 0.45);
      });
    }
    function std(map, o) { o = o || {}; return mat({ map: map, gloss: 1 - (o.rough === undefined ? 0.6 : o.rough), metal: o.metal, color: o.color }); }

    // floor: near-black #060806 / dark brownish off-white #8a7d6a, one square = 0.25 m, matte
    var checker = canvasTex(512, 512, function (g) { g.fillStyle = '#060806'; g.fillRect(0, 0, 512, 512); g.fillStyle = '#8a7d6a'; g.fillRect(256, 0, 256, 256); g.fillRect(0, 256, 256, 256); });
    function floorMat(w, d) { return mat({ map: checker, tu: w / 0.5, tv: d / 0.5, gloss: 0.08 }); }

    var mTrim = mat({ color: 0x4a382a, gloss: 0.25 }), mHandle = mat({ color: 0x8c8479, metal: 0.8, gloss: 0.6 }), mBlack = mat({ color: 0x0c0c0d, gloss: 0.5, metal: 0.3 });
    var mFridge = std(aged(3, '#b5a678', { rust: 0.7, dark: 0.8 }), { rough: 0.55 }), mStove = std(aged(11, '#a89c74', { rust: 0.8, dark: 1 }), { rough: 0.55 });
    var mSteel = std(aged(17, '#7d7a72', { rust: 1, dark: 1.3 }), { rough: 0.5, metal: 0.55 }), mTop = std(aged(23, '#2c2926', { rust: 0.2, dark: 0.4 }), { rough: 0.38 });
    var mInner = std(aged(29, '#9a8d62', { rust: 0.4, dark: 1.2 }), { rough: 0.6 }), mCarc = std(aged(31, '#2a2017', { rust: 0, dark: 1.5 }), { rough: 0.85 });
    var mRed = std(aged(41, '#6e1a12', { rust: 1, dark: 1 }), { rough: 0.55, metal: 0.3 }), mPlate = std(aged(51, '#cfc7ad', { rust: 0.2, dark: 1 }), { rough: 0.35 });
    var mWoodDoor = phMat(TEX.wood, 0.6, 0.8, 0x4a3020, 0.35), mWood = phMat(TEX.wood, 1.0, 1.0, 0x4a3020, 0.35);
    var mGlass = mat({ color: 0x1a1812, gloss: 0.85, metal: 0.2, alpha: 0.82 });
    var mJar = mat({ color: 0x4a5a3a, gloss: 0.8, alpha: 0.75 }), mFood = mat({ color: 0x3a2a14, gloss: 0.1 }), mMold = mat({ color: 0x3e5a36, gloss: 0 });
    var mRag = mat({ color: 0x5a4a3a, gloss: 0 }), mPaper = mat({ color: 0x8a7e60, gloss: 0.1 });
    var palette = ['#6a2a22', '#3a4a30', '#8a7a3a', '#3a3a52', '#7a4a22', '#566052', '#8a8470', '#4a2a2a'];
    function labelTex(i) { return canvasTex(64, 64, function (g, w, h) { var r = rnd(i * 13 + 5); g.fillStyle = palette[i % palette.length]; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(230,220,190,0.8)'; g.fillRect(0, 18, w, 26); g.fillStyle = 'rgba(40,20,10,0.8)'; g.fillRect(6, 24, 40 + r() * 10, 5); g.fillRect(6, 33, 30, 4); g.fillStyle = 'rgba(70,40,10,0.35)'; for (var k = 0; k < 6; k++) g.fillRect(r() * w, r() * h, 6 + r() * 10, 12 + r() * 30); }); }
    var canMats = palette.map(function (c, i) { return std(labelTex(i), { rough: 0.5, metal: 0.4 }); });
    var mFabric = std(aged(61, '#5a4034', { rust: 0, dark: 1.2 }), { rough: 0.95 }), mCush = std(aged(63, '#6a4a3a', { rust: 0, dark: 1.2 }), { rough: 0.95 }), mArm = std(aged(65, '#3e4a40', { rust: 0, dark: 1.2 }), { rough: 0.95 });
    var mRug = std(aged(71, '#4a2a2a', { rust: 0, dark: 1.2 }), { rough: 0.98 }), mCurt = std(aged(73, '#4a2e30', { rust: 0, dark: 1.2 }), { rough: 0.95 });
    var mStone = std(aged(207, '#6a645a', { rust: 0, dark: 1.6 }), { rough: 0.9 }), mBrass = mat({ color: 0xb08a3a, metal: 0.9, gloss: 0.7, double: true });
    var mDoorM = std(aged(81, '#3a2c22', { rust: 0, dark: 1.3 }), { rough: 0.8 }), mDark = mat({ color: 0x120e0c, gloss: 0.05 });

    // ---------- helpers ----------
    var world = new pc.Entity('house'); app.root.addChild(world);
    var houseCol = [], mansionCol = [], colliders = houseCol, curCol = houseCol, curRoot = world, curWorld = 'house', mode = 'house', activeCol = houseCol;
    var MANSION_AMB = new pc.Color(0.1, 0.12, 0.17);
    var inter = [], flick = [], updaters = [];
    function prim(type, m, x, y, z, sx, sy, sz, parent, shadow) {
      var e = new pc.Entity(); e.addComponent('render', { type: type, material: m, castShadows: shadow !== false, receiveShadows: true });
      e.setLocalPosition(x, y, z); e.setLocalScale(sx, sy, sz); (parent || curRoot).addChild(e); return e;
    }
    function box(w, h, d, m, x, y, z, parent, shadow) { return prim('box', m, x, y, z, w, h, d, parent, shadow); }

    var RBC = {};
    function rbMesh(w, h, d, r) {
      var key = [w, h, d, r].map(function (v) { return Math.round(v * 1000); }).join('_'); if (RBC[key]) return RBC[key];
      var H = [w / 2, h / 2, d / 2], SM = [[-1, -1], [-1, -0.5], [-1, 0], [1, 0], [1, 0.5], [1, 1]], P = [], N = [], U = [], I = [], vi = 0;
      for (var a = 0; a < 3; a++) for (var sg = -1; sg <= 1; sg += 2) {
        var b = (a + 1) % 3, c = (a + 2) % 3, base = vi;
        for (var i = 0; i < 6; i++) for (var j = 0; j < 6; j++) {
          var inn = [0, 0, 0], dr = [0, 0, 0]; inn[a] = sg * (H[a] - r); dr[a] = sg; inn[b] = SM[i][0] * (H[b] - r); dr[b] = SM[i][1]; inn[c] = SM[j][0] * (H[c] - r); dr[c] = SM[j][1];
          var l = Math.hypot(dr[0], dr[1], dr[2]); var nx = dr[0] / l, ny = dr[1] / l, nz = dr[2] / l;
          var px = inn[0] + nx * r, py = inn[1] + ny * r, pz = inn[2] + nz * r; P.push(px, py, pz); N.push(nx, ny, nz); var pp = [px, py, pz]; U.push(pp[b], pp[c]); vi++;
        }
        var flip = false; (function () { var i0 = base, i1 = base + 6, i2 = base + 1; var ax = P[i1 * 3] - P[i0 * 3], ay = P[i1 * 3 + 1] - P[i0 * 3 + 1], az = P[i1 * 3 + 2] - P[i0 * 3 + 2], bx2 = P[i2 * 3] - P[i0 * 3], by2 = P[i2 * 3 + 1] - P[i0 * 3 + 1], bz2 = P[i2 * 3 + 2] - P[i0 * 3 + 2]; var cr = [ay * bz2 - az * by2, az * bx2 - ax * bz2, ax * by2 - ay * bx2]; flip = cr[a] * sg < 0; })();
        for (var i2 = 0; i2 < 5; i2++) for (var j2 = 0; j2 < 5; j2++) { var q0 = base + i2 * 6 + j2, q1 = q0 + 6, q2 = q0 + 1, q3 = q0 + 7; if (!flip) I.push(q0, q1, q2, q2, q1, q3); else I.push(q0, q2, q1, q2, q3, q1); }
      }
      var me = new pc.Mesh(app.graphicsDevice); me.setPositions(P); me.setNormals(N); me.setUvs(0, U); me.setIndices(I); me.update(); RBC[key] = me; return me;
    }
    function rbox(w, h, d, m, x, y, z, parent, shadow) {
      var r = Math.min(0.045, Math.min(w, h, d) * 0.4); var e = new pc.Entity(); e.addComponent('render', { meshInstances: [new pc.MeshInstance(rbMesh(w, h, d, r), m)], castShadows: shadow !== false, receiveShadows: true });
      e.setLocalPosition(x, y, z); (parent || curRoot).addChild(e); return e;
    }
    function cyl(r, h, m, x, y, z, parent) { return prim('cylinder', m, x, y, z, r * 2, h, r * 2, parent, true); }
    function ball(r, m, x, y, z, parent) { return prim('sphere', m, x, y, z, r * 2, r * 2, r * 2, parent, false); }
    function solid(x0, x1, z0, z1) { curCol.push({ x0: x0, x1: x1, z0: z0, z1: z1 }); }
    function pivotAt(x, y, z, parent, ry) { var p = new pc.Entity(); p.setLocalPosition(x, y, z); if (ry) p.setLocalEulerAngles(0, ry * 57.2958, 0); (parent || curRoot).addChild(p); return p; }
    function rotZ(e, a) { e.setLocalEulerAngles(0, 0, a * 57.2958); return e; }
    function light(x, y, z, range, intensity, color, shadow, flicker, parent) {
      var e = new pc.Entity(); e.addComponent('light', { type: 'omni', color: color, intensity: intensity, range: range, falloffMode: pc.LIGHTFALLOFF_INVERSESQUARED, castShadows: !!shadow, shadowResolution: 1024, shadowType: pc.SHADOW_PCF3_32F || undefined, shadowBias: 0.04, normalOffsetBias: 0.04 });
      e.setLocalPosition(x, y, z); (parent || curRoot).addChild(e); if (flicker) flick.push({ e: e, base: intensity, ph: Math.random() * 10, mode: flicker }); return e;
    }
    function bar(len, x, y, z, parent, vertical) { var o = box(vertical ? 0.022 : len, vertical ? len : 0.022, 0.022, mHandle, x, y, z, parent, false); return o; }
    function carcass(parent, w, h, d, mat_, x, y, z) {
      var g = pivotAt(x, y, z, parent), t = 0.02;
      box(t, h, d, mat_, -w / 2 + t / 2, 0, 0, g); box(t, h, d, mat_, w / 2 - t / 2, 0, 0, g); box(w, t, d, mat_, 0, h / 2 - t / 2, 0, g); box(w, t, d, mat_, 0, -h / 2 + t / 2, 0, g); box(w - 2 * t, h - 2 * t, t, mat_, 0, 0, -d / 2 + t / 2, g);
      return g;
    }
    function shelf(g, w, d, y, m) { return box(w - 0.04, 0.016, d - 0.03, m || mCarc, 0, y, 0, g); }
    // small props (base y = surface height)
    var seedI = 100;
    function can(p, x, y, z, i) { var o = cyl(0.033, 0.105, canMats[i % canMats.length], x, y + 0.0525, z, p); o.castShadows = false; o.setLocalEulerAngles(0, i * 57, 0); return o; }
    function jar(p, x, y, z) { cyl(0.04, 0.13, mJar, x, y + 0.065, z, p); cyl(0.034, 0.08, mFood, x, y + 0.045, z, p); cyl(0.042, 0.015, mSteel, x, y + 0.138, z, p); }
    function bottle(p, x, y, z, i) { var m = mat({ color: [0x3a4a2a, 0x4a3018, 0x2a3a4a][i % 3], gloss: 0.8, alpha: 0.85 }); cyl(0.032, 0.16, m, x, y + 0.08, z, p); cyl(0.014, 0.07, m, x, y + 0.195, z, p); }
    function plates(p, x, y, z, n, r) { for (var k = 0; k < n; k++) cyl(r || 0.1, 0.014, mPlate, x + (k % 2) * 0.004, y + 0.008 + k * 0.016, z, p); }
    function boxItem(p, x, y, z, w, h, d, i) { var o = box(w, h, d, canMats[i % canMats.length], x, y + h / 2, z, p, false); o.setLocalEulerAngles(0, ((i % 5) * 0.2 - 0.3) * 57.3, 0); return o; }
    function pot(p, x, y, z, rad) { cyl(rad, rad * 1.1, mSteel, x, y + rad * 0.55, z, p); cyl(rad * 0.85, 0.01, mBlack, x, y + rad * 1.1, z, p); }
    function rag(p, x, y, z) { var o = box(0.2, 0.025, 0.16, mRag, x, y + 0.012, z, p, false); o.setLocalEulerAngles(0, 28, 0); }
    function stock(g, w, d, ys, kind) {
      var r = rnd(seedI++);
      ys.forEach(function (y, si) {
        var n = 4 + Math.floor(r() * 3), x0 = -w / 2 + 0.07;
        for (var k = 0; k < n; k++) {
          var x = x0 + (w - 0.14) * (k + 0.5) / n, z = -d * 0.15 + (r() - 0.5) * d * 0.4, t = Math.floor(r() * 6);
          if (kind === 'plates' && si === 0) { plates(g, x, y, z, 3 + Math.floor(r() * 5)); continue; }
          if (t === 0) can(g, x, y, z, k + si); else if (t === 1) jar(g, x, y, z); else if (t === 2) bottle(g, x, y, z, k); else if (t === 3) boxItem(g, x, y, z, 0.1, 0.17, 0.07, k + si); else if (t === 4) pot(g, x, y, z, 0.08); else plates(g, x, y, z, 2 + Math.floor(r() * 4), 0.085);
        }
      });
    }
    // hinged door: pivot at the hinge. 'v' = vertical axis, 'h' = horizontal axis at the bottom (oven). o.ajar (rad): closed angle (hangs open)
    function door(name, label, w, h, t, m, x, y, z, hinge, kind, parent, handle, o) {
      o = o || {};
      o = o || {};
      var side = hinge === 'left' ? 1 : -1, p = pivotAt(x, y, z, parent);
      if (kind === 'h') box(w, h, t, m, 0, h / 2, 0, p); else box(w, h, t, m, side * w / 2, 0, 0, p);
      if (handle === 'bar-v') box(0.022, Math.min(0.3, h * 0.5), 0.022, mHandle, side * (w - 0.05), 0, t / 2 + 0.03, p, false);
      if (handle === 'bar-h') box(0.46, 0.022, 0.022, mHandle, 0, h - 0.05, t / 2 + 0.045, p, false);
      if (handle === 'knob-top' || handle === 'knob-bot') ball(0.019, mHandle, side * (w - 0.05), handle === 'knob-top' ? h / 2 - 0.07 : -h / 2 + 0.07, t / 2 + 0.02, p);
      var c = kind === 'h' ? 0 : (o.ajar ? -side * o.ajar * 57.3 : 0);
      var it = { w: curWorld, name: name, label: label, node: p, hw: kind === 'h' ? 0 : side * w / 2, open: false, t: 0, kind: kind, target: kind === 'h' ? 88 : side * -105, c: c, tilt: o.tilt ? o.tilt * 57.3 : 0 };
      inter.push(it); return it;
    }
    function drawer(name, label, w, h, dd, m, x, y, z, parent, kind) {
      var g = pivotAt(x, y, z, parent);
      box(w, h, 0.02, m, 0, 0, 0, g); bar(Math.min(0.3, w * 0.5), 0, h / 2 - 0.05, 0.04, g);
      var bw = w - 0.06, by = -h / 2 + 0.02;
      box(bw, 0.015, dd, mCarc, 0, by, -dd / 2 - 0.01, g); box(0.015, h - 0.06, dd, mCarc, -bw / 2, by + (h - 0.06) / 2, -dd / 2 - 0.01, g); box(0.015, h - 0.06, dd, mCarc, bw / 2, by + (h - 0.06) / 2, -dd / 2 - 0.01, g); box(bw, h - 0.06, 0.015, mCarc, 0, by + (h - 0.06) / 2, -dd - 0.01, g);
      var r = rnd(seedI++);
      for (var k = 0; k < 6; k++) { var u = box(0.018, 0.012, 0.16 + r() * 0.08, mSteel, -bw / 2 + 0.05 + k * (bw - 0.1) / 5, by + 0.015, -0.14 - r() * 0.16, g, false); u.setLocalEulerAngles(0, (r() - 0.5) * 23, 0); }
      if (kind === 'rags') rag(g, 0, by + 0.01, -0.3); else box(0.12, 0.04, 0.1, mPaper, 0.1, by + 0.03, -0.3, g, false);
      inter.push({ w: curWorld, name: name, label: label, node: g, open: false, t: 0, kind: 'slide', base: z, target: Math.min(0.38, dd * 0.75) });
    }
    // decals (grime, damp, webs): alpha-blended planes just off a surface, facing +Z after rotation ry about Y
    var qa = new pc.Quat(), qb = new pc.Quat();
    function decal(tex, w, h, x, y, z, ry, op, parent) {
      var m = mat({ map: tex, gloss: 0.2, double: true }); m.opacityMap = tex; m.opacityMapChannel = 'a'; m.opacity = op === undefined ? 1 : op; m.blendType = pc.BLEND_NORMAL; m.depthWrite = false; m.depthBias = -2; m.update();
      var e = prim('plane', m, x, y, z, w, 1, h, parent, false); e.render.castShadows = false; qa.setFromEulerAngles(0, (ry || 0) * 57.2958, 0); qb.setFromEulerAngles(90, 0, 0); e.setLocalRotation(qa.mul(qb)); return e;
    }
    var grime = canvasTex(1024, 256, function (g, w, h) {
      var r = rnd(7), gr = g.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, 'rgba(8,6,4,0.8)'); gr.addColorStop(0.35, 'rgba(14,10,6,0.45)'); gr.addColorStop(1, 'rgba(14,10,6,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      for (var i = 0; i < 90; i++) { var x = r() * w, y = h * (0.2 + r() * 0.6), rad = 10 + r() * 38, b = g.createRadialGradient(x, y, 0, x, y, rad); b.addColorStop(0, 'rgba(10,8,5,' + (0.12 + r() * 0.2) + ')'); b.addColorStop(1, 'rgba(10,8,5,0)'); g.fillStyle = b; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
    });
    var leak = canvasTex(256, 512, function (g, w, h) {
      var r = rnd(21); for (var k = 0; k < 4; k++) { var x = w * (0.2 + r() * 0.6), len = h * (0.5 + r() * 0.45), gr = g.createLinearGradient(0, 0, 0, len); gr.addColorStop(0, 'rgba(40,30,12,0.55)'); gr.addColorStop(1, 'rgba(40,30,12,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(x - 4 - r() * 20, 0); g.lineTo(x + 4 + r() * 20, 0); g.lineTo(x + 3, len); g.lineTo(x - 3, len); g.fill(); }
      var b = g.createRadialGradient(w / 2, 20, 0, w / 2, 20, 90); b.addColorStop(0, 'rgba(30,24,10,0.5)'); b.addColorStop(1, 'rgba(30,24,10,0)'); g.fillStyle = b; g.fillRect(0, 0, w, 140);
    });
    var web = canvasTex(256, 256, function (g) {
      g.strokeStyle = 'rgba(225,225,215,0.5)'; g.lineWidth = 1.2; for (var i = 0; i <= 6; i++) { var a = i / 6 * Math.PI / 2; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * 250, Math.sin(a) * 250); g.stroke(); }
      for (var r = 1; r <= 7; r++) { g.beginPath(); for (var k = 0; k <= 6; k++) { var a2 = k / 6 * Math.PI / 2, rr = r * 34 - (k % 2 ? 6 : 0), px = Math.cos(a2) * rr, py = Math.sin(a2) * rr; if (k === 0) g.moveTo(px, py); else g.lineTo(px, py); } g.stroke(); }
    });
    var blood = canvasTex(256, 256, function (g, w, h) {
      var r = rnd(99); g.fillStyle = 'rgba(0,0,0,0)'; g.clearRect(0, 0, w, h);
      for (var i = 0; i < 14; i++) { var x = w * (0.2 + r() * 0.6), y = h * (0.2 + r() * 0.5), rad = 8 + r() * 26, b = g.createRadialGradient(x, y, 0, x, y, rad); b.addColorStop(0, 'rgba(70,6,4,0.85)'); b.addColorStop(1, 'rgba(70,6,4,0)'); g.fillStyle = b; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
      for (var k = 0; k < 6; k++) { var x2 = w * (0.2 + r() * 0.6), len = h * (0.2 + r() * 0.5); g.fillStyle = 'rgba(70,6,4,0.7)'; g.fillRect(x2 - 2, h * 0.25, 4, len); }
    });

    // ---------- shell builder ----------
    var H = 2.8, WT = 0.1, DH = 2.1;
    function slab(x0, x1, z0, z1, y0, y1, cfg, lowCfg) {
      var w = x1 - x0, d = z1 - z0, hh = y1 - y0, len = Math.max(w, d);
      function one(ya, yb, c) { var m = phMat(c, len, yb - ya, 0x8d887e, 0.1), e = box(w, yb - ya, d, m, (x0 + x1) / 2, (ya + yb) / 2, (z0 + z1) / 2); return e; }
      if (lowCfg) { one(y0, 1.0, lowCfg); one(1.0, y1, cfg); } else one(y0, y1, cfg);
      if (y0 === 0) solid(x0, x1, z0, z1);
    }
    function frameDoorway(xc, w, z) {
      box(0.08, DH, 0.2, mTrim, xc - w / 2 - 0.04, DH / 2, z, null, false); box(0.08, DH, 0.2, mTrim, xc + w / 2 + 0.04, DH / 2, z, null, false); box(w + 0.16, 0.08, 0.2, mTrim, xc, DH + 0.04, z, null, false);
    }
    // interior W x D centred at (cx,cz); walls are built OUTSIDE the interior. doors: {north:{x,w}, south:{x,w}} (x relative to cx)
    function shell(cx, cz, W, D, doors, wcfg, wain) {
      doors = doors || {}; var x0 = cx - W / 2, x1 = cx + W / 2, zN = cz - D / 2, zS = cz + D / 2;
      box(W + 2 * WT, 0.1, D + 2 * WT, floorMat(W + 2 * WT, D + 2 * WT), cx, -0.05, cz, null, false);
      box(W + 2 * WT, 0.1, D + 2 * WT, phMat(TEX.ceil, W, D, 0x55524c, 0.05), cx, H + 0.05, cz, null, false);
      function side(za, zb, d) {
        if (!d) { slab(x0 - WT, x1 + WT, za, zb, 0, H, wcfg, wain); return; }
        var a = cx + d.x - d.w / 2, b = cx + d.x + d.w / 2;
        if (d.low) { slab(x0 - WT, a, za, zb, 0, d.low, wcfg, wain); slab(b, x1 + WT, za, zb, 0, d.low, wcfg, wain); box(a - (x0 - WT), 0.05, zb - za + 0.06, mTrim, (x0 - WT + a) / 2, d.low + 0.025, (za + zb) / 2, null, false); box(x1 + WT - b, 0.05, zb - za + 0.06, mTrim, (x1 + WT + b) / 2, d.low + 0.025, (za + zb) / 2, null, false); return; }
        slab(x0 - WT, a, za, zb, 0, H, wcfg, wain); slab(b, x1 + WT, za, zb, 0, H, wcfg, wain); if (!d.open) slab(a, b, za, zb, DH, H, wcfg);
      }
      side(zN - WT, zN, doors.north); side(zS, zS + WT, doors.south);
      slab(x0 - WT, x0, zN, zS, 0, H, wcfg, wain); slab(x1, x1 + WT, zN, zS, 0, H, wcfg, wain);
      if (doors.north && !doors.north.low && !doors.north.open) frameDoorway(cx + doors.north.x, doors.north.w, zN - WT / 2);
      if (doors.south && !doors.south.low && !doors.south.open) frameDoorway(cx + doors.south.x, doors.south.w, zS + WT / 2);
      [[W, 0, zN + 0.01, 0], [W, 0, zS - 0.01, 0], [D, x0 + 0.01, 0, 90], [D, x1 - 0.01, 0, 90]].forEach(function (s) { var sk = box(s[0], 0.1, 0.02, mTrim, s[1] || cx, 0.05, s[2] || cz, null, false); if (s[3]) sk.setLocalEulerAngles(0, 90, 0); });
      // grime band + damp stains + cobwebs
      var gh = 0.85;
      decal(grime, W - 0.02, gh, cx, gh / 2 + 0.1, zN + 0.006, 0); decal(grime, D - 0.02, gh, x0 + 0.006, gh / 2 + 0.1, cz, Math.PI / 2); decal(grime, D - 0.02, gh, x1 - 0.006, gh / 2 + 0.1, cz, -Math.PI / 2); decal(grime, W - 0.02, gh, cx, gh / 2 + 0.1, zS - 0.006, Math.PI);
      decal(leak, 0.9, 1.1, cx + W * 0.3, H - 0.55, zN + 0.007, 0, 0.9); decal(leak, 0.8, 1.0, x0 + 0.007, H - 0.5, cz - D * 0.2, Math.PI / 2, 0.85); decal(leak, 0.9, 1.1, x1 - 0.007, H - 0.55, cz + D * 0.2, -Math.PI / 2, 0.85);
      [[x0 + 0.45, zN + 0.012, 0, 1], [x1 - 0.45, zN + 0.012, 0, -1]].forEach(function (c) { var e = decal(web, 0.9, 0.9, c[0] + c[3] * 0.45 * 0, H - 0.45, c[1], 0, 0.85); e.setLocalScale(0.9 * c[3], 1, 0.9); });
    }

    // ======================= KITCHEN  (interior 5.2 x 4.2, centre 0,0) =======================
    var W = 5.2, D = 4.2, ddx = -0.9, ddw = 1.0, KDX = -6.3, KDZ = 5.1, kRoot = new pc.Entity(), kCol0 = houseCol.length;
    kRoot.setLocalPosition(KDX, 0, KDZ); world.addChild(kRoot); curRoot = kRoot;
    shell(0, 0, W, D, { south: { x: ddx, w: 1.2, low: 1.2 } }, TEX.wall);
    var bz = -D / 2, cd = 0.62, ch = 0.86, cz = bz + cd / 2;
    // tile splash
    (function () { var m = phMat(TEX.tiles, W, 0.62, 0xc8c4b6, 0.35); box(W - 0.02, 0.62, 0.02, m, 0, 1.21, bz + 0.012, null, false); })();
    function baseCab(x, w, i, kind, o) {
      o = o || {}; var g = carcass(null, w, 0.76, cd, mCarc, x, 0.48, cz);
      box(w + 0.01, 0.1, cd - 0.04, mBlack, x, 0.05, cz + 0.02, null, false); solid(x - w / 2, x + w / 2, bz, bz + cd);
      var fz = cz + cd / 2 + 0.01;
      if (kind === 'drawers') {
        drawer('drawer' + i + 'a', 'درج', w - 0.02, 0.2, 0.5, mWoodDoor, x, 0.78, fz, null, 'rags'); drawer('drawer' + i + 'b', 'درج', w - 0.02, 0.28, 0.5, mWoodDoor, x, 0.55, fz); drawer('drawer' + i + 'c', 'درج', w - 0.02, 0.28, 0.5, mWoodDoor, x, 0.28, fz, null, 'rags');
      } else {
        shelf(g, w, cd, -0.02); stock(g, w - 0.04, cd, [-0.37, -0.012], kind === 'plates' ? 'plates' : null);
        var hw = w / 2 - 0.01, dy = 0.1 + (ch - 0.14) / 2 + 0.03;
        if (w > 0.7) {
          door('base' + i + 'L', 'باب خزانة', hw, ch - 0.14, 0.022, mWoodDoor, x - w / 2 + 0.005, dy, fz, 'left', 'v', null, 'knob-top', o.ajarL ? { ajar: o.ajarL, tilt: o.tiltL } : null);
          door('base' + i + 'R', 'باب خزانة', hw, ch - 0.14, 0.022, mWoodDoor, x + w / 2 - 0.005, dy, fz, 'right', 'v', null, 'knob-top');
        } else door('base' + i, 'باب خزانة', w - 0.02, ch - 0.14, 0.022, mWoodDoor, x - w / 2 + 0.005, dy, fz, 'left', 'v', null, 'knob-top');
      }
      return g;
    }
    var kx = -W / 2;
    baseCab(kx + 0.4, 0.8, 0, 'plates', { ajarL: 0.25 }); kx += 0.8;
    baseCab(kx + 0.3, 0.6, 1, 'drawers'); kx += 0.6;
    var sx = kx + 0.3; kx += 0.6;
    (function () {   // stove with a real oven cavity
      var g = pivotAt(sx, 0, cz); solid(sx - 0.3, sx + 0.3, bz, bz + cd); var t = 0.02;
      box(t, 0.86, cd, mStove, -0.3 + t / 2, 0.43, 0, g); box(t, 0.86, cd, mStove, 0.3 - t / 2, 0.43, 0, g); box(0.56, 0.86, t, mStove, 0, 0.43, -cd / 2 + t / 2, g);
      box(0.56, 0.02, cd - 0.02, mStove, 0, 0.11, 0, g); box(0.6, 0.03, cd, mBlack, 0, 0.875, 0, g);
      box(0.6, 0.22, t, mStove, 0, 0.75, cd / 2 - t / 2, g); box(0.6, 0.1, t, mStove, 0, 0.055, cd / 2 - t / 2, g); [-1, 1].forEach(function (s) { box(0.02, 0.52, t, mStove, s * 0.29, 0.38, cd / 2 - t / 2, g); });
      box(0.6, 0.18, 0.04, mStove, 0, 1.0, -cd / 2 + 0.02, g);
      var cav = mat({ color: 0x1e1812, gloss: 0.1 });
      box(0.5, 0.45, 0.01, cav, 0, 0.38, -0.25, g, false); box(0.01, 0.45, 0.5, cav, -0.25, 0.38, 0, g, false); box(0.01, 0.45, 0.5, cav, 0.25, 0.38, 0, g, false); box(0.5, 0.01, 0.5, cav, 0, 0.605, 0, g, false); box(0.5, 0.01, 0.5, cav, 0, 0.155, 0, g, false);
      [0.28, 0.46].forEach(function (y) { box(0.48, 0.008, 0.46, mSteel, 0, y, 0, g, false); for (var k = 0; k < 6; k++) box(0.006, 0.01, 0.46, mSteel, -0.2 + k * 0.08, y + 0.008, 0, g, false); });
      box(0.4, 0.025, 0.34, mBlack, 0, 0.17, 0, g, false); cyl(0.08, 0.04, mFood, 0, 0.2, 0, g); cyl(0.05, 0.03, mBlack, -0.12, 0.485, 0, g);
      [[-0.14, 0.14], [0.14, 0.14], [-0.14, -0.12], [0.14, -0.12]].forEach(function (p, i) { var s = i === 0 ? 0.062 : 0.045; cyl(s, 0.02, mSteel, p[0], 0.9, p[1], g); cyl(s * 0.6, 0.012, mBlack, p[0], 0.915, p[1], g); });
      [-0.14, 0.14].forEach(function (x) { box(0.012, 0.012, 0.44, mBlack, x, 0.935, 0.01, g, false); }); [0.14, -0.12].forEach(function (z) { box(0.5, 0.012, 0.012, mBlack, 0, 0.935, z, g, false); });
      for (var i = 0; i < 5; i++) { var kn = cyl(0.022, 0.03, mBlack, -0.22 + i * 0.11, 0.76, cd / 2 + 0.015, g); kn.setLocalEulerAngles(90, 0, 0); }
      var o = door('oven', 'باب الفرن', 0.56, 0.52, 0.04, mStove, 0, 0.12, cd / 2 + 0.02, 'left', 'h', g, 'bar-h'); o.node.setLocalPosition(0, 0.12, cd / 2 + 0.02);
      var gp = pivotAt(0, 0.26, 0.025, o.node); box(0.38, 0.28, 0.01, mGlass, 0, 0, 0, gp, false);
      pot(g, -0.14, 0.89, 0.14, 0.09);
    })();
    (function () { var gx = kx + 0.22; cyl(0.15, 0.48, mRed, gx, 0.24, bz + 0.2); cyl(0.09, 0.05, mRed, gx, 0.5, bz + 0.2); cyl(0.03, 0.08, mHandle, gx, 0.56, bz + 0.2); solid(gx - 0.16, gx + 0.16, bz, bz + 0.4); kx += 0.5; })();
    baseCab(kx + 0.3, 0.6, 2); kx += 0.6;
    var skx = kx + 0.45; baseCab(skx, 0.9, 3, null, { ajarL: 0.5, tiltL: 0.04 }); kx += 0.9;
    baseCab(kx + 0.3, 0.6, 4, 'drawers'); kx += 0.6;
    var endX = kx, topY = 0.88;
    function counter(x1, x2) { if (x2 - x1 > 0.01) box(x2 - x1, 0.04, cd + 0.03, mTop, (x1 + x2) / 2, topY, cz + 0.015); }
    counter(-W / 2, sx - 0.3); counter(sx + 0.3, endX);
    box(0.6, 0.012, 0.4, mSteel, skx, topY + 0.022, cz + 0.02, null, false); box(0.54, 0.014, 0.34, mBlack, skx, topY + 0.03, cz + 0.02, null, false);   // sink basin
    cyl(0.018, 0.28, mHandle, skx + 0.28, topY + 0.16, bz + 0.1); box(0.2, 0.026, 0.026, mHandle, skx + 0.18, topY + 0.3, bz + 0.1); box(0.026, 0.12, 0.026, mHandle, skx + 0.08, topY + 0.25, bz + 0.1);   // tap
    plates(null, skx - 0.05, topY + 0.03, cz + 0.02, 5, 0.1); pot(null, skx + 0.12, topY + 0.03, cz + 0.05, 0.07); rag(null, -2.1, topY + 0.02, cz); bottle(null, -1.8, topY + 0.02, cz - 0.08, 1); can(null, -1.7, topY + 0.02, cz, 3); can(null, -1.64, topY + 0.02, cz - 0.05, 5); boxItem(null, 1.7, topY + 0.02, cz, 0.12, 0.2, 0.08, 1);
    function upperCab(x, w, i, o) {
      o = o || {}; var uy = 1.88, uh = 0.7, uz = bz + 0.18, g = carcass(null, w, uh, 0.36, mCarc, x, uy, uz); solid(x - w / 2, x + w / 2, bz, bz + 0.36);
      shelf(g, w, 0.36, 0.0); stock(g, w - 0.04, 0.36, [-uh / 2 + 0.02, 0.008], 'plates');
      var fz = uz + 0.19, hw = w / 2 - 0.005;
      door('up' + i + 'L', 'باب علوي', hw, uh - 0.04, 0.02, mWoodDoor, x - w / 2 + 0.005, uy, fz, 'left', 'v', null, 'knob-bot', o.ajarL ? { ajar: o.ajarL, tilt: o.tiltL } : null);
      door('up' + i + 'R', 'باب علوي', hw, uh - 0.04, 0.02, mWoodDoor, x + w / 2 - 0.005, uy, fz, 'right', 'v', null, 'knob-bot');
    }
    upperCab(-2.15, 0.8, 0); upperCab(-1.25, 0.8, 1, { ajarL: 0.5, tiltL: 0.08 }); upperCab(1.0, 0.9, 2);
    box(0.6, 0.1, 0.46, mSteel, sx, 2.05, bz + 0.25); box(0.28, 0.5, 0.2, mSteel, sx, 2.4, bz + 0.12); box(0.4, 0.03, 0.3, mBlack, sx, 1.99, bz + 0.26, null, false);   // hood
    (function () { var x = 1.78; box(0.55, 0.035, 0.26, mWood, x, 1.62, bz + 0.13); box(0.55, 0.035, 0.26, mWood, x, 2.05, bz + 0.13); jar(null, x - 0.15, 1.64, bz + 0.13); can(null, x, 1.64, bz + 0.13, 2); bottle(null, x + 0.17, 1.64, bz + 0.13, 0); plates(null, x, 2.07, bz + 0.13, 4); })();
    // left wall: open shelves with stock, hanging pans
    var lwx = -W / 2;
    (function () {
      var sg = pivotAt(lwx + 0.15, 0, 0.1, null, Math.PI / 2 * 0);
      [0.9, 1.4, 1.9].forEach(function (y) { box(0.3, 0.04, 1.7, mWood, lwx + 0.15, y, 0.1); [-0.6, 0.8].forEach(function (z) { box(0.04, 0.2, 0.02, mTrim, lwx + 0.03, y - 0.1, z, null, false); }); });
      [0.92, 1.42, 1.92].forEach(function (y, si) { for (var k = 0; k < 7; k++) { var z = -0.7 + k * 0.23, t = (k + si) % 5; if (t === 0) jar(sg, 0, y, z); else if (t === 1) can(sg, 0, y, z, k + si); else if (t === 2) bottle(sg, 0, y, z, k); else if (t === 3) boxItem(sg, 0, y, z, 0.1, 0.16, 0.08, k); else plates(sg, 0, y, z, 3, 0.09); } });
      solid(lwx, lwx + 0.32, -0.8, 0.9);
      var rail = cyl(0.01, 1.0, mHandle, lwx + 0.08, 1.62, -1.45); rail.setLocalEulerAngles(90, 0, 0);
      [-0.3, 0, 0.3].forEach(function (z, i) { var pan = cyl(0.1 + i * 0.01, 0.025, mBlack, lwx + 0.1, 1.44, -1.45 + z); pan.setLocalEulerAngles(0, 0, 90); box(0.01, 0.2, 0.02, mBlack, lwx + 0.09, 1.56, -1.45 + z, null, false); });
    })();
    // right wall: window with curtains, table, chairs (one toppled)
    (function () {
      var rx = W / 2;
      box(0.01, 0.9, 1.1, mat({ color: 0x0a1020, emissive: 0x050a14, gloss: 0 }), rx - 0.01, 1.55, -0.2, null, false);
      box(0.06, 0.05, 1.3, mTrim, rx - 0.05, 1.04, -0.2); box(0.04, 1.0, 0.05, mTrim, rx - 0.025, 1.55, -0.2); box(0.04, 0.05, 1.2, mTrim, rx - 0.025, 1.55, -0.2);
      box(0.05, 0.9, 0.05, mTrim, rx - 0.025, 1.55, -0.78); box(0.05, 0.9, 0.05, mTrim, rx - 0.025, 1.55, 0.38);
      var cur = mat({ color: 0x2e1414, gloss: 0, double: true }); box(0.04, 1.05, 0.28, cur, rx - 0.08, 1.55, -0.78); box(0.04, 0.7, 0.18, cur, rx - 0.08, 1.7, 0.3);
      var tg = pivotAt(1.0, 0, 0.5);
      box(1.0, 0.05, 0.7, mWood, 0, 0.76, 0, tg); [[-0.45, -0.3], [0.45, -0.3], [-0.45, 0.3], [0.45, 0.3]].forEach(function (p) { box(0.05, 0.74, 0.05, mWood, p[0], 0.37, p[1], tg); });
      solid(1.0 - 0.52, 1.0 + 0.52, 0.5 - 0.37, 0.5 + 0.37);
      plates(tg, 0.1, 0.785, 0.05, 2, 0.09); bottle(tg, -0.25, 0.785, -0.1, 1); rag(tg, 0.3, 0.785, 0.1);
      var c = pivotAt(-0.75, 0, 0.62, tg); c.setLocalEulerAngles(0, 34, 0); box(0.42, 0.04, 0.42, mWood, 0, 0.45, 0, c); box(0.42, 0.45, 0.04, mWood, 0, 0.7, -0.19, c);
      var c2 = pivotAt(-0.2, 0, -0.55, tg); c2.setLocalEulerAngles(0, 180, 0); box(0.42, 0.04, 0.42, mWood, 0, 0.45, 0, c2); box(0.42, 0.45, 0.04, mWood, 0, 0.7, -0.19, c2); [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]].forEach(function (p) { box(0.04, 0.45, 0.04, mWood, p[0], 0.22, p[1], c2); });
      solid(0.0, 0.5, 0.85, 1.35); solid(0.55, 1.05, -0.3, 0.1);
      var bl = decal(blood, 0.9, 0.9, 0.2, 0.008, 1.1, 0, 0.9); bl.setLocalEulerAngles(0, 0, 0);
    })();
    // fridge on the front wall, right of the doorway, facing in
    (function () {
      var FR = { x: 1.9, w: 0.8, d: 0.72 }, fz = D / 2 - FR.d / 2 - 0.02, fg = pivotAt(FR.x, 0, fz, null, Math.PI);
      solid(FR.x - FR.w / 2, FR.x + FR.w / 2, D / 2 - FR.d - 0.02, D / 2);
      carcass(fg, FR.w, 1.85, FR.d, mFridge, 0, 0.925, 0);
      box(FR.w - 0.05, 1.8, 0.008, mInner, 0, 0.925, -FR.d / 2 + 0.03, fg, false); box(0.008, 1.8, FR.d - 0.06, mInner, -FR.w / 2 + 0.03, 0.925, 0, fg, false); box(0.008, 1.8, FR.d - 0.06, mInner, FR.w / 2 - 0.03, 0.925, 0, fg, false); box(FR.w - 0.04, 0.03, FR.d - 0.05, mInner, 0, 0.62, 0, fg, false);
      var gl = mat({ color: 0x9aa59a, gloss: 0.8, alpha: 0.55 });
      [0.78, 1.04, 1.30, 1.56].forEach(function (y, i) { box(FR.w - 0.07, 0.012, FR.d - 0.08, gl, 0, y, 0, fg, false); var r = rnd(200 + i); for (var k = 0; k < 4; k++) { var x = -0.27 + k * 0.18, z = -0.12 + (r() - 0.5) * 0.14, t = (k + i) % 5; if (t === 0) jar(fg, x, y + 0.006, z); else if (t === 1) bottle(fg, x, y + 0.006, z, k); else if (t === 2) can(fg, x, y + 0.006, z, k + i); else if (t === 3) boxItem(fg, x, y + 0.006, z, 0.11, 0.14, 0.08, k + i); else cyl(0.07, 0.03, mMold, x, y + 0.02, z, fg); } });
      cyl(0.09, 0.05, mFood, 0.18, 0.66, 0, fg); cyl(0.07, 0.03, mMold, 0.18, 0.7, 0, fg);
      var fm = mat({ color: 0xc9d6dc, gloss: 0.1 }); [-0.2, 0.0, 0.2].forEach(function (x, i) { box(0.15, 0.1 + i * 0.03, 0.2, fm, x, 0.16 + i * 0.015, -0.05, fg, false); });
      var itT = door('fridge_top', 'باب الثلاجة', FR.w - 0.02, 1.18, 0.05, mFridge, FR.w / 2 - 0.01, 1.23, FR.d / 2 + 0.02, 'right', 'v', fg);
      door('freezer', 'باب الفريزر', FR.w - 0.02, 0.6, 0.05, mFridge, FR.w / 2 - 0.01, 0.31, FR.d / 2 + 0.02, 'right', 'v', fg, null, { ajar: 0.12 });
      box(0.025, 0.55, 0.03, mHandle, -FR.w + 0.06, 0, 0.04, itT.node, false);
    })();
    // ---- kitchen lights: fluorescent tube (shadow-casting light, flickers with blackouts), cold moon, under-cabinet glow ----
    var tubeMat = mat({ color: 0xe8f2ff, emissive: 0xe8f2ff, gloss: 0 });
    box(1.2, 0.05, 0.2, mat({ color: 0x555048, gloss: 0.3 }), 0, H - 0.03, 0.0, null, false); var tube = box(1.1, 0.025, 0.1, tubeMat, 0, H - 0.062, 0, null, false); tube.render.castShadows = false;
    var kLamp = light(0, H - 0.25, 0.1, 8, CFG.kitchenLamp * CFG.kitchenGain, css('#cfe0c4'), true);
    kLamp.light.shadowResolution = 1024; kLamp.light.shadowBias = 0.03;
    var moon = new pc.Entity(); moon.addComponent('light', { type: 'directional', color: css('#5a70b0'), intensity: CFG.moon, castShadows: false }); moon.setLocalEulerAngles(40, 90, 0); world.addChild(moon);
    var under = light(sx, 1.5, bz + 0.3, 2.5, 0.04, css('#ffe6c0'), false);
    var burst = 0, gap = 3, black = 0, kv = 1;
    updaters.push(function (dt) {
      var v = 1; gap -= dt;
      if (black > 0) { black -= dt; v = 0; if (black <= 0) gap = 3 + Math.random() * 6; }
      else if (burst > 0) { burst -= dt; v = Math.random() < 0.55 ? 0.03 : 0.8; if (burst <= 0) black = 0.5 + Math.random() * 1.6; }
      else if (gap <= 0) burst = 0.35 + Math.random() * 0.6;
      kv = v; kLamp.light.intensity = CFG.kitchenLamp * CFG.kitchenGain * v;
      var e = 0.04 + 0.5 * v; tubeMat.emissive = new pc.Color(e * 0.9, e * 0.95, e); tubeMat.diffuse = new pc.Color(e * 0.9, e * 0.95, e); tubeMat.update();
    });

    curRoot = world; for (var kci = kCol0; kci < houseCol.length; kci++) { var kc = houseCol[kci]; kc.x0 += KDX; kc.x1 += KDX; kc.z0 += KDZ; kc.z1 += KDZ; }
    // ======================= LIVING ROOM (interior 7.0 x 5.5, south of the kitchen, doorway aligned) =======================
    var LW = 7.0, LD = 5.5, WH = 1.0, lzN = D / 2 + 2 * WT, lz = lzN + LD / 2, lbz = lzN;
    shell(0, lz, LW, LD, { south: { x: 0, w: LW - 0.3, open: true } }, TEX.wallL, TEX.wain);
    // short corridor from the kitchen door into the living room
    function wallGroup(x, z, ry) { return pivotAt(x, 0, z, null, ry); }   // local +z points into the room
    function seat(x, z, ry, w, m) {
      var g = pivotAt(x, 0, z, null, ry), d = 0.9;
      box(w, 0.28, d, m, 0, 0.26, 0, g); box(w, 0.5, 0.2, m, 0, 0.6, -d / 2 + 0.1, g);
      [-1, 1].forEach(function (s) { box(0.18, 0.32, d, m, s * (w / 2 - 0.09), 0.5, 0, g); box(0.06, 0.12, 0.06, mWood, s * (w / 2 - 0.1), 0.06, d / 2 - 0.1, g); box(0.06, 0.12, 0.06, mWood, s * (w / 2 - 0.1), 0.06, -d / 2 + 0.1, g); });
      var n = Math.max(1, Math.round((w - 0.36) / 0.62)), cw = (w - 0.36) / n; for (var i = 0; i < n; i++) { var c = box(cw - 0.02, 0.14, d - 0.25, mCush, -((w - 0.36) / 2) + cw * (i + 0.5), 0.47, 0.1, g); c.setLocalEulerAngles(i === 1 ? 3.4 : 0, 0, (i - 1) * 1.1); }
      var tr = Math.abs(Math.sin(ry)) > 0.5; solid(x - (tr ? d : w) / 2 - 0.05, x + (tr ? d : w) / 2 + 0.05, z - (tr ? w : d) / 2 - 0.05, z + (tr ? w : d) / 2 + 0.05); return g;
    }
    // local origin helper: old livingroom is centred at (0,0); shift by lz
    var LZ = lz;
    seat(0.7, LZ - 0.3, Math.PI / 2, 2.0, mFabric); seat(-1.2, LZ - 1.5, Math.PI / 2 + 0.7, 0.95, mArm);
    box(3.0, 0.012, 2.2, mRug, 1.6, 0.008, LZ - 0.3, null, false).setLocalEulerAngles(0, 3, 0);
    box(1.1, 0.05, 0.6, mWood, 1.9, 0.43, LZ - 0.3); [[-0.5, -0.25], [0.5, -0.25], [-0.5, 0.25], [0.5, 0.25]].forEach(function (p) { box(0.06, 0.4, 0.06, mWood, 1.9 + p[0], 0.2, LZ - 0.3 + p[1]); }); solid(1.3, 2.5, LZ - 0.65, LZ + 0.05);
    cyl(0.03, 0.12, mPaper, 2.1, 0.52, LZ - 0.2); var flame = ball(0.014, mat({ color: 0xffb050, emissive: 0xffb050, gloss: 0 }), 2.1, 0.6, LZ - 0.2); flame.setLocalScale(0.028, 0.045, 0.028);
    box(0.16, 0.01, 0.12, mPaper, 1.7, 0.462, LZ - 0.35, null, false); cyl(0.04, 0.09, mJar, 1.8, 0.5, LZ - 0.1);
    // TV on a stand against the right wall
    (function () {
      var g = wallGroup(LW / 2, LZ - 0.3, -Math.PI / 2); carcass(g, 1.1, 0.5, 0.5, mCarc, 0, 0.27, 0.25); box(1.16, 0.03, 0.54, mWood, 0, 0.535, 0.26, g);
      door('tvDoor', 'باب حامل التلفاز', 0.52, 0.44, 0.02, mDoorM, -0.55, 0.27, 0.5, 'left', 'v', g, 'knob-top'); door('tvDoor2', 'باب حامل التلفاز', 0.52, 0.44, 0.02, mDoorM, 0.55, 0.27, 0.5, 'right', 'v', g, 'knob-top');
      boxItem(g, -0.3, 0.03, 0.2, 0.3, 0.05, 0.22, 2); boxItem(g, 0.3, 0.03, 0.2, 0.2, 0.18, 0.2, 1);
      var mTv = mat({ color: 0x1c1b19, gloss: 0.1 }), tv = pivotAt(0, 0.55, 0.26, g); box(0.72, 0.56, 0.5, mTv, 0, 0.28, -0.02, tv); box(0.5, 0.4, 0.16, mTv, 0, 0.3, -0.34, tv);
      var tvMat = mat({ color: 0x0a0c0c, gloss: 0.9 }); box(0.56, 0.42, 0.01, tvMat, -0.04, 0.3, 0.236, tv, false);
      var tvLight = light(LW / 2 - 1.0, 1.0, LZ - 0.3, 4.5, 0.0001, css('#7ab0ff'), false);
      window.__TV = { node: tv, on: false };
      updaters.push(function (dt) {
        var o = window.__TV; if (!o.on) { if (o.was) { o.was = false; tvMat.emissive = new pc.Color(0, 0, 0); tvMat.update(); tvLight.light.intensity = 0.0001; } return; }
        o.was = true; var v = 0.55 + 0.45 * Math.random(); if (Math.random() < 0.04) v = 0.1;
        tvMat.emissive = new pc.Color(0.5 * v, 0.62 * v, 0.8 * v); tvMat.update(); tvLight.light.intensity = 1.4 * v;
      });
      solid(LW / 2 - 0.65, LW / 2, LZ - 0.3 - 0.62, LZ - 0.3 + 0.62);
    })();
    // fireplace (back wall centre) with embers and fire glow
    var embers = [], fireL;
    (function () {
      var g = wallGroup(1.55, lbz, 0);
      box(0.3, 1.25, 0.4, mStone, -0.85, 0.625, 0.2, g); box(0.3, 1.25, 0.4, mStone, 0.85, 0.625, 0.2, g); box(2.0, 0.3, 0.4, mStone, 0, 1.15, 0.2, g); box(2.2, 0.06, 0.5, mWood, 0, 1.33, 0.25, g); box(1.4, 1.0, 0.04, mat({ color: 0x070504, gloss: 0 }), 0, 0.5, 0.03, g, false); box(1.4, 0.05, 0.35, mStone, 0, 0.025, 0.2, g);
      var em = mat({ color: 0xff5a14, emissive: 0xff5a14, gloss: 0 });
      for (var i = 0; i < 9; i++) { var e = ball(0.04 + (i % 3) * 0.012, em, -0.4 + i * 0.1, 0.07 + (i % 2) * 0.03, 0.12 + (i % 3) * 0.05, g); e.setLocalScale(0.09, 0.054, 0.09); embers.push(e); }
      box(0.7, 0.07, 0.07, mWood, 0, 0.1, 0.12, g, false); box(0.5, 0.07, 0.07, mDark, 0.1, 0.17, 0.15, g, false);
      fireL = light(0, 0.35, 0.5, 5, 0.55, css('#ff6a20'), false, 'fire', g);
      cyl(0.04, 0.12, mJar, 0.7, 1.42, 0.3, g); box(0.2, 0.14, 0.12, mCarc, 0.45, 1.43, 0.25, g, false);
      var pf = box(0.86, 1.06, 0.03, mTrim, 0, 1.95, 0.04, g, false); box(0.8, 1.0, 0.02, mat({ color: 0x1a1612, gloss: 0.1 }), 0, 1.95, 0.058, g, false);
      solid(0.45, 2.65, lbz, lbz + 0.5);
    })();
    // grandfather clock with a swinging pendulum behind a glass door
    var pend;
    (function () {
      var g = wallGroup(3.05, lbz, 0); box(0.5, 0.3, 0.32, mWood, 0, 0.15, 0.17, g); carcass(g, 0.42, 1.35, 0.3, mCarc, 0, 0.98, 0.17); box(0.5, 0.45, 0.34, mWood, 0, 1.88, 0.17, g); box(0.56, 0.06, 0.38, mWood, 0, 2.14, 0.17, g);
      var face = cyl(0.17, 0.01, mat({ color: 0xb8ae90, gloss: 0.2 }), 0, 1.88, 0.35, g); face.setLocalEulerAngles(90, 0, 0); box(0.01, 0.12, 0.01, mBlack, 0, 1.92, 0.365, g, false); box(0.08, 0.01, 0.01, mBlack, 0.03, 1.88, 0.365, g, false);
      pend = pivotAt(0, 1.55, 0.2, g); box(0.012, 0.7, 0.012, mBrass, 0, -0.35, 0, pend, false); cyl(0.085, 0.02, mBrass, 0, -0.72, 0, pend).setLocalEulerAngles(90, 0, 0);
      [-0.1, 0.1].forEach(function (x, i) { box(0.006, 0.5, 0.006, mBrass, x, 1.3, 0.12, g, false); cyl(0.03, 0.22 - i * 0.04, mBrass, x, 0.95 - i * 0.1, 0.12, g); });
      light(0, 1.2, 0.3, 1.6, 0.25, css('#ffc070'), false, 0, g);
      var cd2 = door('clockDoor', 'باب الساعة', 0.38, 1.25, 0.012, mat({ color: 0x2a3a30, gloss: 0.9, alpha: 0.28 }), -0.19, 0.98, 0.34, 'left', 'v', g, 'knob-top');
      solid(2.75, 3.35, lbz, lbz + 0.5);
    })();
    // bookshelf with books (back wall, left) and a cabinet below
    (function () {
      var g = wallGroup(-2.2, lbz, 0), lg = carcass(g, 1.3, 2.1, 0.32, mCarc, 0, 1.08, 0.16), r = rnd(55); [-0.5, -0.05, 0.4, 0.8].forEach(function (y) { shelf(lg, 1.3, 0.32, y); });
      [-0.1, 0.35, 0.78].forEach(function (y, si) { var x = -0.58; while (x < 0.55) { var bw = 0.03 + r() * 0.04, bh = 0.2 + r() * 0.12, b = box(bw, bh, 0.2, canMats[Math.floor(r() * 8)], x + bw / 2, y + 0.008 + bh / 2, 0, lg, false); if (r() < 0.12) b.setLocalEulerAngles(0, 0, 14); x += bw + 0.004; if (r() < 0.07) x += 0.15; } });
      door('cabL', 'باب الخزانة', 0.64, 0.56, 0.02, mDoorM, -0.65, 0.3, 0.33, 'left', 'v', g, 'knob-top'); door('cabR', 'باب الخزانة', 0.64, 0.56, 0.02, mDoorM, 0.65, 0.3, 0.33, 'right', 'v', g, 'knob-top');
      solid(-2.9, -1.5, lbz, lbz + 0.4);
    })();
    // sideboard on the left wall with the lamp + window with curtains
    var lampPos = new pc.Vec3(-LW / 2 + 0.25, 1.2, LZ + 0.3 - 0.4 - 1.3 + 1.3);
    (function () {
      var g = wallGroup(-LW / 2, LZ + 1.3, Math.PI / 2), lg = carcass(g, 1.5, 0.82, 0.45, mCarc, 0, 0.42, 0.225); box(1.56, 0.04, 0.5, mWood, 0, 0.85, 0.24, g);
      drawer('sbD1', 'درج الخزانة', 0.7, 0.24, 0.38, mDoorM, -0.36, 0.7, 0.46, g, 'rags'); drawer('sbD2', 'درج الخزانة', 0.7, 0.24, 0.38, mDoorM, 0.36, 0.7, 0.46, g, null);
      stock(lg, 1.4, 0.4, [-0.38], 'plates'); door('sbL', 'باب الخزانة', 0.74, 0.4, 0.02, mDoorM, -0.75, 0.27, 0.47, 'left', 'v', g, 'knob-top'); door('sbR', 'باب الخزانة', 0.74, 0.4, 0.02, mDoorM, 0.75, 0.27, 0.47, 'right', 'v', g, 'knob-top');
      cyl(0.08, 0.03, mBrass, 0.4, 0.88, 0.25, g); cyl(0.015, 0.28, mBrass, 0.4, 1.03, 0.25, g);
      var shade = cyl(0.16, 0.22, mat({ color: 0xe0c898, emissive: 0xb08040, gloss: 0.1, double: true }), 0.4, 1.2, 0.25, g); shade.render.castShadows = false;
      solid(-LW / 2, -LW / 2 + 0.55, LZ + 1.3 - 0.78, LZ + 1.3 + 0.78);
      var wg = wallGroup(-LW / 2, LZ, Math.PI / 2), wz = 0.5;
      box(0.9, 1.15, 0.01, mat({ color: 0x0c1428, emissive: 0x060a14, gloss: 0 }), wz, 1.6, 0.012, wg, false);
      box(1.0, 0.05, 0.08, mTrim, wz, 2.2, 0.05, wg); box(1.0, 0.05, 0.1, mTrim, wz, 1.0, 0.06, wg); box(0.05, 1.2, 0.08, mTrim, wz - 0.48, 1.6, 0.05, wg); box(0.05, 1.2, 0.08, mTrim, wz + 0.48, 1.6, 0.05, wg); box(0.03, 1.15, 0.04, mTrim, wz, 1.6, 0.04, wg); box(0.9, 0.03, 0.04, mTrim, wz, 1.6, 0.04, wg);
      [-0.42, 0.42].forEach(function (x) { box(0.38, 1.5, 0.05, mCurt, wz + x, 1.55, 0.14, wg, false); });
    })();
    // living-room lights: warm lamp (shadows), fire glow, cold moonlight, candle
    var lLamp = light(-LW / 2 + 0.45, 1.2, LZ + 0.9, 10, CFG.living, css('#ffb870'), true); lLamp.light.shadowResolution = 1024;
    var lMoon = new pc.Entity(); lMoon.addComponent('light', { type: 'spot', color: css('#6a86c8'), intensity: 0.9, range: 9, innerConeAngle: 20, outerConeAngle: 40, falloffMode: pc.LIGHTFALLOFF_INVERSESQUARED, castShadows: false });
    lMoon.setLocalPosition(-LW / 2 + 0.3, 2.3, LZ - 0.5); lMoon.lookAt(new pc.Vec3(-1.0, 0, LZ - 0.5)); lMoon.rotateLocal(90, 0, 0); world.addChild(lMoon);
    light(2.1, 0.9, LZ - 0.2, 2.6, 0.12, css('#ffa850'), false, 'lamp');
    light(0, 2.3, LZ, 6.5, 0.1, css('#9aa8c0'), false, 0);
    updaters.push(function (dt) {
      flame.setLocalScale(0.028 * (1 + 0.1 * Math.sin(T * 17)), 0.045 * (1 + 0.2 * Math.sin(T * 23)), 0.028);
      embers.forEach(function (e, i) { var k = 0.5 + 0.5 * Math.sin(T * 1.7 + i * 1.3); });
      pend.setLocalEulerAngles(0, 0, Math.sin(T * 3.1) * 14);
    });

    // ======================= MANSION (exterior, plan 1:1 with mansion.js; x east, z south, entrance on the +z side) =======================
    var mroot = new pc.Entity('mansion'); app.root.addChild(mroot); mroot.enabled = false;
    curRoot = mroot; curCol = mansionCol; curWorld = 'mansion';
    var MF = 3.0 * 0 + 3.2, MS = 6.0;
    var mWall = phMat({ id: 'damaged_plaster', size: 3.0, tint: 0x6a665e, nor: 1 }, 6, 3, 0x4a4640, 0.1), mWoodM = phMat({ id: 'dark_wood', size: 1.2, tint: 0x6a5648, nor: 1 }, 1.2, 1.2, 0x3a2c22, 0.3);
    var mTrimM = mat({ color: 0x2a2018, gloss: 0.15 }), mStoneM = mat({ color: 0x3a3834, gloss: 0.05 }), mBlackM = mat({ color: 0x050505, gloss: 0.1 }), mIron = mat({ color: 0x14130f, gloss: 0.4, metal: 0.5 });
    var roofTex = canvasTex(256, 256, function (g, w, h) { var r = rnd(5); g.fillStyle = '#1c1a1a'; g.fillRect(0, 0, w, h); for (var y = 0; y < 16; y++) for (var x = -1; x < 12; x++) { var v = 20 + r() * 26 | 0; g.fillStyle = 'rgb(' + v + ',' + (v - 3) + ',' + (v - 4) + ')'; g.fillRect(x * 23 + (y % 2) * 12, y * 16, 21, 14); } for (var i = 0; i < 260; i++) { g.fillStyle = 'rgba(' + (30 + r() * 20 | 0) + ',' + (40 + r() * 30 | 0) + ',25,0.18)'; g.fillRect(r() * w, r() * h, 3 + r() * 10, 2 + r() * 6); } });
    var mRoof = mat({ map: roofTex, gloss: 0.1 });
    function mass(x0, x1, z0, z1, y0, y1, m) {
      var w = x1 - x0, d = z1 - z0, hh = y1 - y0, mm = m || phMat({ id: 'damaged_plaster', size: 3.0, tint: 0x6a665e, nor: 1 }, Math.max(w, d), hh, 0x4a4640, 0.1);
      return box(w, hh, d, mm, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    }
    function meshFrom(pos, idx, uv, m, shadow) {
      var me = new pc.Mesh(gd); me.setPositions(pos); me.setNormals(pc.calculateNormals(pos, idx)); me.setUvs(0, uv); me.setIndices(idx); me.update(pc.PRIMITIVE_TRIANGLES);
      var e = new pc.Entity(); e.addComponent('render', { meshInstances: [new pc.MeshInstance(me, m)], castShadows: shadow !== false, receiveShadows: true }); curRoot.addChild(e); return e;
    }
    // unit box vertex data (24 verts) transformed per instance -> one merged mesh
    var UB = (function () { var P = [], N = [], I = [], U = [], f = [[0, 0, 1, 1, 0, 0, 0, 1, 0], [0, 0, -1, -1, 0, 0, 0, 1, 0], [1, 0, 0, 0, 0, -1, 0, 1, 0], [-1, 0, 0, 0, 0, 1, 0, 1, 0], [0, 1, 0, 1, 0, 0, 0, 0, -1], [0, -1, 0, 1, 0, 0, 0, 0, 1]];
      f.forEach(function (a, k) { var n = [a[0], a[1], a[2]], u = [a[3], a[4], a[5]], v = [a[6], a[7], a[8]], b = P.length / 3;
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (c, j) { P.push(0.5 * (n[0] + c[0] * u[0] + c[1] * v[0]), 0.5 * (n[1] + c[0] * u[1] + c[1] * v[1]), 0.5 * (n[2] + c[0] * u[2] + c[1] * v[2])); N.push(n[0], n[1], n[2]); U.push((c[0] + 1) / 2, (c[1] + 1) / 2); });
        I.push(b, b + 1, b + 2, b, b + 2, b + 3); }); return { P: P, N: N, I: I, U: U }; })();
    function boxBatch(list, m, shadow) { // list of pc.Mat4
      var pos = [], nor = [], uv = [], idx = [], v = new pc.Vec3(), o = new pc.Vec3();
      list.forEach(function (M, i) { var b = pos.length / 3;
        for (var k = 0; k < 24; k++) { v.set(UB.P[k * 3], UB.P[k * 3 + 1], UB.P[k * 3 + 2]); M.transformPoint(v, o); pos.push(o.x, o.y, o.z); v.set(UB.N[k * 3], UB.N[k * 3 + 1], UB.N[k * 3 + 2]); M.transformVector(v, o); o.normalize(); nor.push(o.x, o.y, o.z); uv.push(UB.U[k * 2], UB.U[k * 2 + 1]); }
        UB.I.forEach(function (j) { idx.push(b + j); }); });
      var me = new pc.Mesh(gd); me.setPositions(pos); me.setNormals(nor); me.setUvs(0, uv); me.setIndices(idx); me.update(pc.PRIMITIVE_TRIANGLES);
      var e = new pc.Entity(); e.addComponent('render', { meshInstances: [new pc.MeshInstance(me, m)], castShadows: shadow === true, receiveShadows: true }); curRoot.addChild(e); return e;
    }
    function trs(x, y, z, rx, ry, rz, sx, sy, sz) { return new pc.Mat4().setTRS(new pc.Vec3(x, y, z), new pc.Quat().setFromEulerAngles(rx || 0, ry || 0, rz || 0), new pc.Vec3(sx, sy, sz)); }
    // ground + path
    var gTex = canvasTex(256, 256, function (g, w, h) { var r = rnd(9); g.fillStyle = '#1a1e14'; g.fillRect(0, 0, w, h); for (var i = 0; i < 1800; i++) { var v = r(); g.fillStyle = v < 0.5 ? 'rgba(' + (20 + r() * 20 | 0) + ',' + (30 + r() * 26 | 0) + ',14,0.5)' : 'rgba(' + (40 + r() * 20 | 0) + ',' + (32 + r() * 14 | 0) + ',20,0.4)'; g.fillRect(r() * w, r() * h, 1 + r() * 5, 1 + r() * 9); } });
    prim('plane', mat({ map: gTex, tu: 60, tv: 60, gloss: 0 }), 5, 0, 5, 220, 1, 220, null, false);
    var pTex = canvasTex(128, 128, function (g, w, h) { var r = rnd(3); g.fillStyle = '#3a3630'; g.fillRect(0, 0, w, h); for (var i = 0; i < 400; i++) { var v = 50 + r() * 50 | 0; g.fillStyle = 'rgb(' + v + ',' + (v - 4) + ',' + (v - 8) + ')'; g.beginPath(); g.arc(r() * w, r() * h, 1 + r() * 3, 0, 6.3); g.fill(); } });
    prim('plane', mat({ map: pTex, tu: 2, tv: 14, gloss: 0 }), 6.0, 0.015, 37, 3.2, 1, 30, null, false);
    // masses
    var rects = [['front', 3.2, 8.8, 16.2, 20.6], ['spine', 4.4, 8.0, 3.4, 16.4], ['west', -5.6, 4.6, 8.4, 13.4], ['east', 7.8, 21.2, 7.9, 13.6], ['north', 2.4, 9.6, -1.9, 3.6]];
    rects.forEach(function (r) { mass(r[1], r[2], r[3], r[4], 0, MF); solid(r[1], r[2], r[3], r[4]); });
    var rects2 = [['front', 3.2, 8.8, 16.2, 20.6, MS], ['spine', 4.4, 8.0, 3.4, 16.4, MS + 0.6], ['west', -5.6, 4.6, 8.4, 13.4, MS - 0.2], ['east', 7.8, 21.2, 7.9, 13.6, MS - 0.4], ['north', 2.4, 9.6, -1.9, 3.6, MS - 0.4]];
    rects2.forEach(function (r) { mass(r[1] + 0.05, r[2] - 0.05, r[3] + 0.05, r[4] - 0.05, MF, r[5]); mass(r[1] - 0.12, r[2] + 0.12, r[3] - 0.12, r[4] + 0.12, MF - 0.12, MF + 0.1, mTrimM); mass(r[1] - 0.12, r[2] + 0.12, r[3] - 0.12, r[4] + 0.12, 0, 0.45, mStoneM); });
    // roofs: triangular prisms
    function prism(x0, x1, z0, z1, yBase, rise, alongX, m) {
      var w = alongX ? z1 - z0 : x1 - x0, len = alongX ? x1 - x0 : z1 - z0, hw = w / 2 + 0.55, hl = len / 2 + 0.3, Mx = new pc.Mat4().setTRS(new pc.Vec3((x0 + x1) / 2, yBase, (z0 + z1) / 2), new pc.Quat().setFromEulerAngles(0, alongX ? 90 : 0, 0), pc.Vec3.ONE);
      var L = [[-hw, 0, -hl], [hw, 0, -hl], [0, rise, -hl], [-hw, 0, hl], [hw, 0, hl], [0, rise, hl]], pos = [], uv = [], idx = [], o = new pc.Vec3(), sl = Math.hypot(hw, rise) * 0.4;
      function q(a, b, c, d, u0, u1) { var base = pos.length / 3;[a, b, c, d].forEach(function (i, k) { Mx.transformPoint(new pc.Vec3(L[i][0], L[i][1], L[i][2]), o); pos.push(o.x, o.y, o.z); }); uv.push(0, 0, 1 * len * 0.4, 0, len * 0.4, sl, 0, sl); idx.push(base, base + 1, base + 2, base, base + 2, base + 3); }
      q(0, 3, 5, 2); q(4, 1, 2, 5); // two slopes
      function tri(a, b, c) { var base = pos.length / 3;[a, b, c].forEach(function (i) { Mx.transformPoint(new pc.Vec3(L[i][0], L[i][1], L[i][2]), o); pos.push(o.x, o.y, o.z); }); uv.push(0, 0, 1, 0, 0.5, 1); idx.push(base, base + 1, base + 2); }
      tri(0, 1, 2); tri(3, 5, 4);
      return meshFrom(pos, idx, uv, m || mRoof);
    }
    var roofDouble = mat({ map: roofTex, gloss: 0.1, double: true });
    prism(3.2, 8.8, 16.2, 20.6, MS, 2.8, false, roofDouble); prism(4.4, 8.0, 3.4, 16.4, MS + 0.6, 2.4, false, roofDouble); prism(-5.6, 4.6, 8.4, 13.4, MS - 0.2, 2.6, true, roofDouble); prism(7.8, 21.2, 7.9, 13.6, MS - 0.4, 2.8, true, roofDouble); prism(2.4, 9.6, -1.9, 3.6, MS - 0.4, 2.6, true, roofDouble);
    // towers
    mass(5.0, 7.4, 13.4, 15.8, MS + 0.6, 12.0); mass(4.88, 7.52, 13.28, 15.92, 11.8, 12.1, mTrimM);
    (function () { var a = 1.556, cx = 6.2, cz = 14.6, y0 = 12.1, y1 = 15.4, P = [-a, y0, -a, a, y0, -a, a, y0, a, -a, y0, a, 0, y1, 0], I = [0, 4, 1, 1, 4, 2, 2, 4, 3, 3, 4, 0], p = []; for (var i = 0; i < 5; i++) p.push(P[i * 3] + cx, P[i * 3 + 1], P[i * 3 + 2] + cz); meshFrom(p, I, [0, 0, 1, 0, 1, 1, 0, 1, 0.5, 2], roofDouble); })();
    cyl(0.03, 1.4, mIron, 6.2, 16.1, 14.6);
    prim('cylinder', mWall, -4.6, 4.8, 9.8, 3.5, 9.6, 3.5, null, true); cyl(1.95, 0.25, mTrimM, -4.6, 9.6, 9.8); prim('cone', roofDouble, -4.6, 11.5, 9.8, 4.2, 3.6, 4.2, null, true); cyl(0.03, 1.4, mIron, -4.6, 13.9, 9.8); solid(-6.4, -2.8, 8.0, 11.6);
    [[18.0, 10.7, 6.0, 9.6], [-1.6, 10.9, 5.8, 9.2], [6.2, 5.0, 6.6, 9.4], [13.0, 12.2, 5.6, 9.0]].forEach(function (c) { box(0.9, c[3] - c[2], 0.9, mStoneM, c[0], (c[2] + c[3]) / 2, c[1]); box(1.15, 0.2, 1.15, mTrimM, c[0], c[3] + 0.1, c[1]); });
    // porch + entrance
    mass(3.9, 8.1, 20.6, 23.0, 0, 0.4, mStoneM); [0, 1, 2].forEach(function (k) { mass(4.3 + k * 0.3, 7.7 - k * 0.3, 23.0 + k * 0.45, 23.45 + k * 0.45, 0, 0.4 - k * 0.12, mStoneM); });
    [4.2, 7.8].forEach(function (x) { [20.9, 22.8].forEach(function (z) { cyl(0.19, 3.0, mWoodM, x, 1.9, z); cyl(0.26, 0.1, mTrimM, x, 3.45, z); solid(x - 0.25, x + 0.25, z - 0.25, z + 0.25); }); });
    mass(3.9, 8.1, 20.6, 23.0, 3.45, 3.6, mTrimM); prism(3.9, 8.1, 20.6, 23.0, 3.6, 1.4, false, roofDouble);
    box(1.7, 2.7, 0.2, mTrimM, 6.0, 1.75, 20.55); box(1.2, 2.3, 0.02, mBlackM, 6.0, 1.55, 20.64, null, false);
    door('frontDoor', 'الباب الأمامي', 1.2, 2.3, 0.07, mWoodM, 5.4, 1.55, 20.7, 'left', 'v', null, null).enter = 'living';
    var lanternMat = mat({ color: 0xffd8a0, emissive: 0xffa040, gloss: 0 }); box(0.2, 0.3, 0.2, lanternMat, 6.0, 3.0, 20.9, null, false);
    var lanternL = light(6.0, 2.9, 21.2, 9, 0.9, css('#ffa860'), false);
    // windows: dark / lit / boarded, as three merged quad meshes
    function winTex(kind) { return canvasTex(96, 144, function (g, w, h) { var r = rnd(kind * 11 + 3); g.fillStyle = kind === 1 ? '#c8883a' : (kind === 2 ? '#2a2018' : '#0a1018'); g.fillRect(0, 0, w, h);
      if (kind === 1) { var gr = g.createRadialGradient(w / 2, h / 2, 5, w / 2, h / 2, 80); gr.addColorStop(0, 'rgba(255,220,140,0.9)'); gr.addColorStop(1, 'rgba(120,60,20,0.2)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
      if (kind === 0) { g.strokeStyle = 'rgba(120,150,190,0.25)'; for (var i = 0; i < 5; i++) { g.beginPath(); var x = r() * w, y = r() * h; g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 50, y + (r() - 0.5) * 60); g.stroke(); } }
      if (kind === 2) { for (var p = 0; p < 5; p++) { g.fillStyle = 'rgb(' + (50 + r() * 30 | 0) + ',' + (38 + r() * 20 | 0) + ',24)'; g.save(); g.translate(w / 2, 14 + p * 28); g.rotate((r() - 0.5) * 0.16); g.fillRect(-w / 2 - 6, -9, w + 12, 18); g.restore(); } }
      g.strokeStyle = '#20180f'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6); if (kind !== 2) { g.beginPath(); g.moveTo(w / 2, 3); g.lineTo(w / 2, h - 3); g.moveTo(3, h * 0.38); g.lineTo(w - 3, h * 0.38); g.stroke(); } }); }
    function winMat(kind, c) { var m = new pc.StandardMaterial(); m.diffuse = new pc.Color(0, 0, 0); m.emissiveMap = winTex(kind); m.emissive = c; m.useLighting = false; m.update(); return m; }
    var winMats = [winMat(0, new pc.Color(0.67, 0.71, 0.78)), winMat(1, new pc.Color(1, 1, 1)), winMat(2, new pc.Color(0.53, 0.53, 0.53))];
    var winSpots = [[], [], []], wr = rnd(33);
    function inside(px, pz, y) { var list = y < MF ? rects : rects2; for (var i = 0; i < list.length; i++) { var r = list[i]; if (px > r[1] - 0.2 && px < r[2] + 0.2 && pz > r[3] - 0.2 && pz < r[4] + 0.2) return true; } return false; }
    function addWin(x, y, z, face, kind) { winSpots[kind].push([x, y, z, face]); }
    function wallWins(r, floorY, sp, skip) {
      var x0 = r[1], x1 = r[2], z0 = r[3], z1 = r[4], y = floorY, i, n, v;
      function put(px, pz, face, ox, oz) { if (inside(px + ox * 0.5, pz + oz * 0.5, floorY)) return; if (skip && skip(px, pz, face)) return; v = wr(); addWin(px + ox * 0.02, y, pz + oz * 0.02, face, v < 0.2 ? 1 : (v < 0.34 ? 2 : 0)); }
      n = Math.floor((x1 - x0 - 0.8) / sp); for (i = 0; i < n; i++) { var px = x0 + 0.4 + (x1 - x0 - 0.8) * (i + 0.5) / n; put(px, z1, 'z+', 0, 1); put(px, z0, 'z-', 0, -1); }
      n = Math.floor((z1 - z0 - 0.8) / sp); for (i = 0; i < n; i++) { var pz = z0 + 0.4 + (z1 - z0 - 0.8) * (i + 0.5) / n; put(x1, pz, 'x+', 1, 0); put(x0, pz, 'x-', -1, 0); }
    }
    var skipDoor = function (px, pz, face) { return face === 'z+' && pz > 20 && px > 4.7 && px < 7.3; };
    rects.forEach(function (r) { wallWins(r, 1.6, 2.6, skipDoor); }); rects2.forEach(function (r) { wallWins(r, MF + 1.4, 2.6); });
    addWin(4.0, 1.6, 20.62, 'z+', 0); addWin(8.0, 1.6, 20.62, 'z+', 1);
    [['z+', 6.2, 10.0, 15.94, 0], ['z-', 6.2, 10.0, 13.26, 1], ['x+', 7.54, 10.0, 14.6, 0], ['x-', 4.86, 10.0, 14.6, 1], ['z+', 6.2, 8.2, 15.94, 0]].forEach(function (a) { var o = { 'z+': [0, 1], 'z-': [0, -1], 'x+': [1, 0], 'x-': [-1, 0] }[a[0]]; addWin(a[1] + o[0] * 0.02, a[2], a[3] + o[1] * 0.02, a[0], a[4]); });
    [0.4, 1.4, 2.5, 3.6, 4.7, 5.8].forEach(function (a, k) { addWin(-4.6 + Math.sin(a) * 1.72, 6.0 + (k % 2) * 1.8, 9.8 + Math.cos(a) * 1.72, 'r' + a, k % 3 === 0 ? 1 : 0); });
    winSpots.forEach(function (list, kind) {
      var pos = [], uv = [], idx = [];
      list.forEach(function (s) { var f = s[3], ry = f === 'z+' ? 0 : f === 'z-' ? Math.PI : f === 'x+' ? Math.PI / 2 : f === 'x-' ? -Math.PI / 2 : Math.atan2(Math.sin(+f.slice(1)), Math.cos(+f.slice(1))), c = Math.cos(ry), sn = Math.sin(ry), b = pos.length / 3, hw = 0.475, hh = 0.725;
        [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].forEach(function (p, k) { pos.push(s[0] + p[0] * c, s[1] + p[1], s[2] - p[0] * sn); uv.push(k === 1 || k === 2 ? 1 : 0, k > 1 ? 1 : 0); }); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); });
      if (!list.length) return; var me = new pc.Mesh(gd); me.setPositions(pos); me.setNormals(pc.calculateNormals(pos, idx)); me.setUvs(0, uv); me.setIndices(idx); me.update(pc.PRIMITIVE_TRIANGLES);
      var e = new pc.Entity(); e.addComponent('render', { meshInstances: [new pc.MeshInstance(me, winMats[kind])], castShadows: false, receiveShadows: false }); mroot.addChild(e); });
    // fence, gate, trees, graves
    var rf = rnd(21), fp = [], fx0 = -14, fx1 = 26, fz0 = -9, fz1 = 32;
    function fenceLine(x0, z0, x1, z1) { var len = Math.hypot(x1 - x0, z1 - z0), n = Math.floor(len / 0.35), a = Math.atan2(x1 - x0, z1 - z0) * 57.2958; for (var i = 0; i < n; i++) { var t = i / n; fp.push(trs(x0 + (x1 - x0) * t, 0.75 + (rf() - 0.5) * 0.04, z0 + (z1 - z0) * t, (rf() - 0.5) * 3.4, 0, (rf() - 0.5) * 3.4, 0.04, 1.5, 0.04)); }
      [0.35, 1.2].forEach(function (y) { fp.push(trs((x0 + x1) / 2, y, (z0 + z1) / 2, 0, a, 0, 0.04, 0.04, len)); }); }
    fenceLine(fx0, fz0, fx1, fz0); fenceLine(fx0, fz0, fx0, fz1); fenceLine(fx1, fz0, fx1, fz1); fenceLine(fx0, fz1, 4.0, fz1); fenceLine(8.0, fz1, fx1, fz1);
    var gate1 = pivotAt(4.25, 0, fz1), gate2 = pivotAt(7.75, 0, fz1);
    for (var gi = 0; gi < 5; gi++) { box(0.04, 1.6, 0.04, mIron, 0.15 + gi * 0.3, 0.8, 0, gate1, false); box(0.04, 1.6, 0.04, mIron, -0.15 - gi * 0.3, 0.8, 0, gate2, false); }
    box(1.5, 0.05, 0.05, mIron, 0.75, 1.2, 0, gate1, false); box(1.5, 0.05, 0.05, mIron, -0.75, 1.2, 0, gate2, false);
    boxBatch(fp, mIron, false);
    [4.0, 8.0].forEach(function (x) { box(0.5, 2.2, 0.5, mStoneM, x, 1.1, fz1); ball(0.28, mStoneM, x, 2.35, fz1); });
    solid(fx0 - 1, fx0, fz0, fz1); solid(fx1, fx1 + 1, fz0, fz1); solid(fx0, fx1, fz0 - 1, fz0); solid(fx0, 3.9, fz1, fz1 + 1); solid(8.1, fx1, fz1, fz1 + 1);
    function tree(x, z, s, seed) { var r = rnd(seed), g = pivotAt(x, 0, z); cyl(0.16 * s, 3.2 * s, mTrimM, 0, 1.6 * s, 0, g).setLocalEulerAngles(0, 0, (r() - 0.5) * 7);
      for (var i = 0; i < 7; i++) { var L = (1.2 + r() * 1.6) * s, a = r() * 6.28, tl = 0.7 + r() * 0.7, b = cyl(0.045 * s, L, mTrimM, Math.sin(a) * L * 0.3, 2.0 * s + r() * 1.3 * s, Math.cos(a) * L * 0.3, g); b.setLocalEulerAngles(Math.cos(a) * tl * 57.3, 0, Math.sin(a) * tl * 57.3); }
      solid(x - 0.3, x + 0.3, z - 0.3, z + 0.3); }
    [[-10, 22, 1.5], [-8, 4, 1.7], [-11, -3, 1.4], [16, 24, 1.6], [22, 18, 1.3], [24, 2, 1.8], [12, -5, 1.5], [-3, -6, 1.6], [2, 27, 1.3], [11, 27, 1.2], [-12, 13, 1.7], [23, 28, 1.4]].forEach(function (t, k) { tree(t[0], t[1], t[2], 40 + k * 7); });
    for (var gk = 0; gk < 8; gk++) { var gx = -12 + (gk % 4) * 1.6, gz = 17 + Math.floor(gk / 4) * 2.2, st0 = box(0.7, 1.0, 0.18, mStoneM, gx, 0.5, gz); st0.setLocalEulerAngles((rf() - 0.5) * 11, (rf() - 0.5) * 23, (rf() - 0.5) * 8); cyl(0.35, 0.18, mStoneM, gx, 1.0, gz).setLocalEulerAngles(90, 0, 0); solid(gx - 0.4, gx + 0.4, gz - 0.2, gz + 0.2); }
    // sky: stars, moon, moonlight with shadows, flashes of lightning
    var sr = rnd(8), starL = []; for (var si = 0; si < 320; si++) { var a1 = sr() * 6.283, a2 = 0.12 + sr() * 1.3, R0 = 95, px = Math.cos(a1) * Math.cos(a2) * R0, py = Math.sin(a2) * R0, pz = Math.sin(a1) * Math.cos(a2) * R0; starL.push(trs(px, py, pz, 0, 0, 0, 0.25, 0.25, 0.25)); }
    var skyMat = mat({ color: 0, emissive: 0xcfd8ff, gloss: 0 }); skyMat.useLighting = false; skyMat.useFog = false; skyMat.update();
    boxBatch(starL, skyMat, false);
    var moonMat = mat({ color: 0, emissive: 0xdfe6f5, gloss: 0 }); moonMat.useLighting = false; moonMat.useFog = false; moonMat.update(); prim('sphere', moonMat, -40, 52, -70, 8, 8, 8, null, false);
    var sun = new pc.Entity(); sun.addComponent('light', { type: 'directional', color: css('#7f94cc'), intensity: 0.75, castShadows: true, shadowDistance: 70, shadowResolution: 2048, shadowBias: 0.15, normalOffsetBias: 0.05, shadowType: pc.SHADOW_PCF3_32F || undefined });
    sun.setPosition(-26, 36, -30); sun.lookAt(new pc.Vec3(6, 0, 8)); sun.rotateLocal(90, 0, 0); mroot.addChild(sun);
    var mT = { flash: 0, next: 25 + Math.random() * 20 };
    updaters.push(function (dt) {
      if (mode !== 'mansion') return;
      var lv = 1 + Math.sin(T * 9) * 0.06 + (Math.random() < 0.02 ? -0.4 : 0); lanternL.light.intensity = 0.9 * lv; lanternMat.emissive = new pc.Color(lv, 0.63 * lv, 0.25 * lv); lanternMat.update();
      mT.next -= dt; if (mT.next <= 0) { mT.next = 35 + Math.random() * 40; mT.flash = 0.5; }
      if (mT.flash > 0) { mT.flash -= dt; var k = Math.max(0, mT.flash) / 0.5, jag = Math.sin(mT.flash * 60) > 0 ? 1 : 0.4; sun.light.intensity = 0.75 + 3.0 * k * jag; app.scene.ambientLight = new pc.Color(0.1 + 0.4 * k * jag, 0.12 + 0.4 * k * jag, 0.17 + 0.45 * k * jag); } else { sun.light.intensity = 0.75; app.scene.ambientLight = MANSION_AMB; }
      gate1.setLocalEulerAngles(0, (0.5 + Math.sin(T * 0.4) * 0.06) * 57.3, 0); gate2.setLocalEulerAngles(0, (0.15 + Math.sin(T * 0.37 + 1) * 0.05) * 57.3, 0);
    });
    curRoot = world; curCol = houseCol; curWorld = 'house';

    // ======================= EXTRA ROOMS (each is its own scene root, reached from the room menu) =======================
    var ROOMS = {};
    var mTileG = { id: 'long_white_tiles', size: 0.6, tint: 0x46564c, nor: 1 };
    var hallL = [], rxCur = -12, HALL_Z0 = 7.9, ROOM_LIGHTS = [];
    var FAR = { bathroom: 0.3, bedroom: 2.0, library: 2.0, nursery: -1.6 };   // second doorway on the far wall, leads to the back corridor
    function beginRoom(name, RW, RD, RH, wcfg, wain, label) {
      var cx = rxCur + 0.1 + RW / 2, cz = 9.7 + RD / 2; rxCur = cx + RW / 2 + 0.1;
      var root = new pc.Entity(name); world.addChild(root); root.setLocalPosition(cx, 0, cz); root.setLocalEulerAngles(0, 180, 0);
      var col = []; curRoot = root; curCol = col; curWorld = 'house'; H = RH;
      shell(0, 0, RW, RD, FAR[name] !== undefined ? { south: { x: 0, w: 1.0 }, north: { x: FAR[name], w: 1.0 } } : { south: { x: 0, w: 1.0 } }, wcfg, wain);
      ROOMS[name] = { root: root, col: col, spawn: { x: cx, z: cz - (RD / 2 - 0.8), yaw: Math.PI }, label: label, W: RW, D: RD, cx: cx, cz: cz, lights: [] };
      return ROOMS[name];
    }
    function endRoom(name) {
      var r = ROOMS[name], cx = r.cx, cz = r.cz;
      r.col.forEach(function (c) { houseCol.push({ x0: cx - c.x1, x1: cx - c.x0, z0: cz - c.z1, z1: cz - c.z0 }); });
      var tmp = []; (function walk(e) { if (e.light) tmp.push(e); e.children.forEach(walk); })(r.root); r.lights = tmp;
      r.bx0 = cx - r.W / 2 - 0.1; r.bx1 = cx + r.W / 2 + 0.1; r.bz0 = 9.6; r.bz1 = cz + r.D / 2 + 0.1;
      curRoot = world; curCol = houseCol; curWorld = 'house'; H = 2.8;
    }
    function fixtureAt(x, z, RH, on) { var tm = mat({ color: 0xe8f2ff, emissive: 0xe8f2ff, gloss: 0 }); box(1.1, 0.05, 0.18, mat({ color: 0x555048, gloss: 0.3 }), x, RH - 0.03, z, null, false); var t = box(1.0, 0.025, 0.09, tm, x, RH - 0.062, z, null, false); t.render.castShadows = false; return tm; }
    function window3(x, y, z, ry, w, h, glow) { // window in a wall at (x,z) facing into the room by ry, with moonlit pane + frame + curtains
      var g = pivotAt(x, 0, z, null, ry); var pane = mat({ color: 0x1a2438, emissive: glow || 0x0a1226, gloss: 0.9 });
      box(w, h, 0.02, pane, 0, y, 0.02, g, false); [[0, h / 2 + 0.03, w + 0.12, 0.06], [0, -h / 2 - 0.03, w + 0.12, 0.06]].forEach(function (f) { box(f[2], f[3], 0.07, mTrim, f[0], y + f[1], 0.05, g, false); });
      [-w / 2 - 0.03, w / 2 + 0.03, 0].forEach(function (fx) { box(0.06, h + 0.12, 0.07, mTrim, fx, y, 0.05, g, false); }); box(w, 0.04, 0.07, mTrim, 0, y, 0.05, g, false);
      return g;
    }
    function curtains(g, w, y, h, m) { [-1, 1].forEach(function (s) { box(0.34, h, 0.05, m, s * (w / 2 + 0.05), y, 0.14, g, false); }); }

    // ---------- BATHROOM 7.0 x 5.5 ----------
    (function () {
      var RW = 7.0, RD = 5.5, RH = 2.7, r = beginRoom('bathroom', RW, RD, RH, TEX.wall, mTileG, 'الحمّام');
      var mEnamel = std(aged(61, '#c9c2ae', { rust: 0.5, dark: 0.7 }), { rough: 0.35 }), mWater = mat({ color: 0x1c2418, gloss: 0.95, alpha: 0.88 }), mCurt = mat({ color: 0x5a4a3a, gloss: 0.1, double: true });
      var z0 = -RD / 2;
      // tub along the back wall (left)
      var tx = -1.9, tz = z0 + 0.45; box(1.8, 0.55, 0.8, mEnamel, tx, 0.275, tz); solid(tx - 0.9, tx + 0.9, tz - 0.4, tz + 0.4);
      box(1.64, 0.02, 0.64, mWater, tx, 0.5, tz, null, false); cyl(0.06, 0.2, mSteel, tx - 0.8, 0.65, z0 + 0.12);
      var duck = ball(0.07, mat({ color: 0xc8a020, gloss: 0.5 }), tx + 0.3, 0.55, tz + 0.1); box(1.8, 0.02, 0.02, mSteel, tx, 1.95, tz + 0.45, null, false); box(1.75, 1.35, 0.03, mCurt, tx, 1.27, tz + 0.45, null, false); [-0.88, 0.88].forEach(function (o) { box(0.025, 0.75, 0.025, mSteel, tx + o, 2.33, tz + 0.45, null, false); box(0.025, 0.025, 0.4, mSteel, tx + o, 1.95, tz + 0.25, null, false); });
      // vanity + sink on the right wall, cracked mirror
      var vx = RW / 2 - 0.35; box(0.55, 0.82, 1.3, mCarc, vx, 0.41, -0.3); box(0.58, 0.04, 1.35, mTop, vx, 0.84, -0.3); box(0.4, 0.1, 0.5, mEnamel, vx, 0.82, -0.3); cyl(0.015, 0.2, mSteel, vx + 0.18, 0.96, -0.3); solid(vx - 0.28, vx + 0.28, -0.98, 0.38);
      var mir = mat({ color: 0x8a9a9a, gloss: 0.95, metal: 0.5 }); var mg = pivotAt(RW / 2 - 0.02, 0, -0.3, null, -Math.PI / 2); box(0.9, 0.9, 0.03, mir, 0, 1.55, 0, mg, false); box(1.0, 0.05, 0.05, mTrim, 0, 2.03, 0.01, mg, false); box(1.0, 0.05, 0.05, mTrim, 0, 1.07, 0.01, mg, false); [-0.475, 0.475].forEach(function (o) { box(0.05, 1.0, 0.05, mTrim, o, 1.55, 0.01, mg, false); });
      door('vanDoor', 'درج الحوض', 0.5, 0.62, 0.02, mWoodDoor, vx - 0.3, 0.12, -0.9, 'left', 'v', null, 'knob-top');
      // toilet on the left wall
      var wx = -RW / 2 + 0.4, wz = 0.4; box(0.4, 0.4, 0.55, mEnamel, wx, 0.2, wz); box(0.45, 0.04, 0.4, mEnamel, wx, 0.43, wz + 0.05); box(0.18, 0.5, 0.6, mEnamel, wx - 0.1, 0.55, wz); solid(wx - 0.3, wx + 0.28, wz - 0.3, wz + 0.3);
      // linen cabinet with real doors
      var lg = pivotAt(-RW / 2 + 0.2, 0, -1.2, null, Math.PI / 2); box(1.0, 2.0, 0.4, mCarc, 0, 1.0, 0, lg); solid(-RW / 2, -RW / 2 + 0.4, -1.75, -0.75);
      door('linenDoor', 'خزانة', 0.48, 1.8, 0.03, mWoodDoor, 0.5, 1.0, 0.2, 'right', 'v', lg, 'bar-v');
      // wall shelf + bottles, drain, puddle
      box(1.2, 0.04, 0.2, mWood, 2.0, 1.7, z0 + 0.1); for (var i = 0; i < 5; i++) bottle(null, 1.5 + i * 0.22, 1.72, z0 + 0.1, i);
      box(0.3, 0.005, 0.3, mat({ color: 0x151a14, gloss: 0.9 }), 0.4, 0.003, 0.5, null, false);
      // three fluorescent fixtures; blackouts with the shared timer
      var ts = [[-1.7, 0.3, 0.34, true], [1.8, -0.4, 0.3, false], [-0.2, 1.9, 0.22, false]], L = [], TM = [];
      ts.forEach(function (t) { TM.push(fixtureAt(t[0], t[1], RH)); var l = light(t[0], RH - 0.3, t[1], 9, t[2] * 2.0, css('#cfe0c4'), t[3]); L.push([l, t[2] * 2.0]); });
      var bk = 0, gp = 4, bs = 0; updaters.push(function (dt) { var v = 1; gp -= dt; if (bk > 0) { bk -= dt; v = 0; if (bk <= 0) gp = 3 + Math.random() * 6; } else if (bs > 0) { bs -= dt; v = Math.random() < 0.55 ? 0.03 : 0.8; if (bs <= 0) bk = 0.5 + Math.random() * 1.6; } else if (gp <= 0) bs = 0.35 + Math.random() * 0.6; L.forEach(function (a) { a[0].light.intensity = a[1] * v; }); TM.forEach(function (t) { var e = 0.04 + 0.5 * v; t.emissive = new pc.Color(e * 0.9, e * 0.95, e); t.update(); }); });
      endRoom('bathroom');
    })();

    // ---------- BEDROOM 5.5 x 4.5 ----------
    (function () {
      var RW = 5.5, RD = 5.5, RH = 2.7, r = beginRoom('bedroom', RW, RD, RH, TEX.wallL, TEX.wain, 'غرفة النوم');
      var z0 = -RD / 2, mBedC = std(aged(71, '#5a4a40', { rust: 0, dark: 1.3 }), { rough: 0.85 }), mPil = mat({ color: 0xb8aa90, gloss: 0.1 }), mRug = std(aged(73, '#4a2a26', { rust: 0, dark: 1.4 }), { rough: 0.95 });
      box(2.6, 0.01, 1.8, mRug, 0.2, 0.006, 0.5, null, false);
      // bed against the back wall, headboard
      box(1.6, 0.3, 2.05, mWood, 0.4, 0.3, z0 + 1.05); box(1.55, 0.2, 2.0, mBedC, 0.4, 0.55, z0 + 1.05); box(1.6, 1.2, 0.08, mWood, 0.4, 0.75, z0 + 0.04); box(0.6, 0.12, 0.35, mPil, 0.1, 0.72, z0 + 0.35); box(0.6, 0.12, 0.35, mPil, 0.7, 0.72, z0 + 0.35); solid(-0.4, 1.2, z0, z0 + 2.1);
      // nightstand with the warm lamp
      var nx = -0.75, nz = z0 + 0.3; box(0.45, 0.5, 0.4, mWood, nx, 0.25, nz); box(0.1, 0.02, 0.1, mSteel, nx, 0.51, nz); cyl(0.015, 0.26, mBrass2(), nx, 0.65, nz); var shade = mat({ color: 0xffd8a0, emissive: 0xc88a40, gloss: 0 }); cyl(0.11, 0.2, shade, nx, 0.87, nz).render.castShadows = false; solid(nx - 0.23, nx + 0.23, nz - 0.2, nz + 0.2);
      var lamp = light(nx, 0.95, nz + 0.1, 9, 0.62 * 1.0, css('#ffb870'), true); var candle = light(-1.9, 1.0, -0.2, 2.6, 0.16 * 2.0, css('#ffa850'), false, 'fire');
      // wardrobe on the left wall with doors
      var wg = pivotAt(-RW / 2 + 0.3, 0, -0.3, null, Math.PI / 2); box(1.2, 2.1, 0.6, mCarc, 0, 1.05, 0, wg); solid(-RW / 2, -RW / 2 + 0.6, -0.9, 0.3);
      door('wardL', 'الخزانة', 0.58, 2.0, 0.03, mWoodDoor, -0.6, 1.05, 0.31, 'left', 'v', wg, 'knob-top'); door('wardR', 'الخزانة', 0.58, 2.0, 0.03, mWoodDoor, 0.6, 1.05, 0.31, 'right', 'v', wg, 'knob-top');
      // dresser on the right wall + mirror
      var dg = pivotAt(RW / 2 - 0.25, 0, -0.5, null, -Math.PI / 2); box(1.1, 0.85, 0.5, mCarc, 0, 0.425, 0, dg); box(1.14, 0.04, 0.54, mWood, 0, 0.87, 0, dg); solid(RW / 2 - 0.5, RW / 2, -1.05, 0.05);
      [0.15, 0.4, 0.65].forEach(function (y, i) { drawer('dr' + i, 'درج', 1.0, 0.2, 0.4, mWoodDoor, 0, y, 0.25, dg, 'front'); });
      box(0.7, 0.8, 0.03, mat({ color: 0x8a9a9a, gloss: 0.95, metal: 0.5 }), RW / 2 - 0.03, 1.5, -0.5, null, false).setLocalEulerAngles(0, 90, 0);
      // small table with candle, rocking chair
      box(0.5, 0.04, 0.5, mWood, -1.9, 0.62, -0.2); [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]].forEach(function (p) { box(0.04, 0.6, 0.04, mWood, -1.9 + p[0], 0.3, -0.2 + p[1]); }); cyl(0.025, 0.12, mPlate, -1.9, 0.7, -0.2); solid(-2.15, -1.65, -0.45, 0.05);
      var cg = pivotAt(1.9, 0, 1.2, null, -2.4); box(0.5, 0.05, 0.5, mWood, 0, 0.45, 0, cg); box(0.5, 0.6, 0.04, mWood, 0, 0.75, -0.23, cg); [[-0.22, -0.2], [0.22, -0.2], [-0.22, 0.2], [0.22, 0.2]].forEach(function (p) { box(0.04, 0.45, 0.04, mWood, p[0], 0.22, p[1], cg); }); solid(1.55, 2.25, 0.85, 1.55);
      // window with moonlight on the back wall
      var wgp = window3(-1.9, 1.5, z0 + 0.01, 0, 0.9, 1.2); curtains(wgp, 0.9, 1.5, 1.4, mCurtB());
      var moonS = new pc.Entity(); moonS.addComponent('light', { type: 'spot', color: css('#6a86c8'), intensity: 0.9 * 1.6, range: 8, innerConeAngle: 25, outerConeAngle: 40, castShadows: true, shadowResolution: 1024, shadowBias: 0.05, normalOffsetBias: 0.05 }); moonS.setLocalPosition(-1.9, 2.0, z0 + 0.25); moonS.lookAt(new pc.Vec3(-1.5, 0, z0 + 2.2)); moonS.rotateLocal(90, 0, 0); r.root.addChild(moonS);
      light(0.8, 2.2, 1.0, 8, 0.12 * 1.0, css('#8a7a68'), false);
      endRoom('bedroom');
    })();

    var STAIR_X0 = rxCur; rxCur += 4.0;   // reserve the stair block between bedroom and library
    // ---------- LIBRARY 6.0 x 5.0 ----------
    (function () {
      var RW = 6.0, RD = 5.5, RH = 2.8, r = beginRoom('library', RW, RD, RH, TEX.wallL, TEX.wain, 'المكتبة');
      var z0 = -RD / 2, mRug = std(aged(81, '#3a2430', { rust: 0, dark: 1.4 }), { rough: 0.95 }), rnd1 = rnd(77);
      box(3.4, 0.01, 2.6, mRug, 0, 0.006, 0.2, null, false);
      var bm = [0x6a2a22, 0x3a4a30, 0x8a7a3a, 0x3a3a52, 0x7a4a22, 0x566052, 0x8a8470, 0x4a2a2a].map(function (c) { return mat({ color: c, gloss: 0.25 }); }), batches = bm.map(function () { return []; });
      function bookcase(cx, cz, ry, w, h, d) { // ry: 0 faces +z (back wall), PI/2 faces +x (left wall)
        var g = pivotAt(cx, 0, cz, null, ry); box(w, h, 0.12, mCarc, 0, h / 2, -d / 2 + 0.06, g); [-1, 1].forEach(function (sd) { box(0.05, h, d, mCarc, sd * (w / 2 - 0.025), h / 2, 0, g); }); box(w, 0.05, d, mCarc, 0, h - 0.025, 0, g); var depth = d - 0.12;
        var ys = []; for (var y = 0.06; y < h - 0.1; y += 0.34) ys.push(y);
        ys.forEach(function (y) { box(w - 0.06, 0.03, depth + 0.1, mWood, 0, y, 0.05, g, false); var x = -w / 2 + 0.06; while (x < w / 2 - 0.1) { var bw = 0.05 + rnd1() * 0.05, bh = 0.24 + rnd1() * 0.08, k = Math.floor(rnd1() * 8); var M = trs(x + bw / 2, y + 0.015 + bh / 2, 0.07, 0, 0, 0, bw, bh, 0.2); var gm = new pc.Mat4().setTRS(new pc.Vec3(cx, 0, cz), new pc.Quat().setFromEulerAngles(0, ry * 57.2958, 0), new pc.Vec3(1, 1, 1)); batches[k].push(new pc.Mat4().mul2(gm, M)); x += bw + 0.004; if (rnd1() < 0.06) x += 0.14; } });
        return g;
      }
      [-1.9, -0.65, 0.6].forEach(function (x) { bookcase(x, z0 + 0.22, 0, 1.2, 2.5, 0.44); }); solid(-RW / 2, 1.2, z0, z0 + 0.44); solid(2.5, RW / 2, z0, z0 + 0.44);
      [-0.9, 0.35].forEach(function (z) { bookcase(-RW / 2 + 0.22, z, Math.PI / 2, 1.2, 2.5, 0.44); }); solid(-RW / 2, -RW / 2 + 0.44, -1.5, 0.95);
      batches.forEach(function (b, i) { if (b.length) boxBatch(b, bm[i], false); });
      // desk with lamp and chair (right wall)
      var dx = RW / 2 - 0.5; box(0.8, 0.06, 1.6, mWood, dx, 0.75, 0.2); [[-0.35, -0.7], [0.35, -0.7], [-0.35, 0.7], [0.35, 0.7]].forEach(function (p) { box(0.06, 0.72, 0.06, mWood, dx + p[0], 0.36, 0.2 + p[1]); }); solid(dx - 0.42, dx + 0.42, -0.65, 1.05);
      cyl(0.06, 0.03, mBrass2(), dx, 0.79, 0.6); cyl(0.015, 0.3, mBrass2(), dx, 0.94, 0.6); var sh = mat({ color: 0x4a8a50, emissive: 0x2a5a30, gloss: 0.2 }); cyl(0.12, 0.14, sh, dx, 1.14, 0.6).render.castShadows = false; box(0.3, 0.02, 0.4, mPaper, dx, 0.79, -0.1, null, false);
      var cg = pivotAt(dx - 0.8, 0, 0.3, null, Math.PI / 2); box(0.45, 0.05, 0.45, mWood, 0, 0.45, 0, cg); box(0.45, 0.6, 0.05, mWood, 0, 0.8, -0.2, cg); [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]].forEach(function (p) { box(0.04, 0.45, 0.04, mWood, p[0], 0.22, p[1], cg); });
      // globe, armchair, window
      cyl(0.03, 0.75, mWood, 0, 0.38, z0 + 0.9); ball(0.25, std(aged(83, '#6a7a5a', { rust: 0, dark: 1 }), { rough: 0.6 }), 0, 1.05, z0 + 0.9); solid(-0.3, 0.3, z0 + 0.6, z0 + 1.2);
      var ac = pivotAt(-RW / 2 + 0.9, 0, 1.6, null, 0.8), mArm = std(aged(85, '#4a3028', { rust: 0, dark: 1.3 }), { rough: 0.9 }); box(0.8, 0.4, 0.8, mArm, 0, 0.3, 0, ac); box(0.8, 0.6, 0.15, mArm, 0, 0.7, -0.33, ac); [-1, 1].forEach(function (s) { box(0.14, 0.3, 0.8, mArm, s * 0.4, 0.55, 0, ac); }); solid(-RW / 2 + 0.4, -RW / 2 + 1.4, 1.1, 2.1);
      var wgp = window3(RW / 2 - 0.01, 1.6, -1.3, -Math.PI / 2, 0.9, 1.3); curtains(wgp, 0.9, 1.6, 1.5, mCurtB());
      var lamp = light(dx - 0.2, 1.9, 0.4, 10, 0.6 * 2.0, css('#ffc080'), true); light(-RW / 2 + 0.55, 0.85, -1.7, 2.6, 0.12 * 2.0, css('#ffa850'), false, 'fire');
      var moonS = new pc.Entity(); moonS.addComponent('light', { type: 'spot', color: css('#6a86c8'), intensity: 1.4, range: 9, innerConeAngle: 25, outerConeAngle: 40, castShadows: true, shadowResolution: 1024, shadowBias: 0.05, normalOffsetBias: 0.05 }); moonS.setLocalPosition(RW / 2 - 0.3, 2.2, -1.3); moonS.lookAt(new pc.Vec3(0.8, 0, -0.8)); moonS.rotateLocal(90, 0, 0); r.root.addChild(moonS);
      light(0, 2.4, 0.5, 9, 0.55, css('#d8b890'), false);
      endRoom('library');
    })();

    // ---------- NURSERY 5.0 x 4.5 ----------
    (function () {
      var RW = 5.0, RD = 5.5, RH = 2.7, r = beginRoom('nursery', RW, RD, RH, TEX.wallL, TEX.wain, 'الحضانة');
      var z0 = -RD / 2, mCream = std(aged(301, '#bdb2a0', { rust: 0, dark: 1.3 }), { rough: 0.8 }), mTed = std(aged(305, '#6a4a30', { rust: 0, dark: 1 }), { rough: 0.95 }), mRug = std(aged(91, '#6a5a70', { rust: 0, dark: 1.2 }), { rough: 0.95 });
      box(2.2, 0.01, 2.2, mRug, 0.2, 0.006, 0.4, null, false);
      // crib on the back wall with bars and a mobile
      var cx = 0.3, cz = z0 + 0.7; box(1.3, 0.05, 0.7, mCream, cx, 0.35, cz); box(1.24, 0.08, 0.64, mat({ color: 0x8a8070, gloss: 0.05 }), cx, 0.42, cz);
      [[-0.65, 0], [0.65, 0]].forEach(function (p) { box(0.05, 0.9, 0.7, mCream, cx + p[0], 0.55, cz); }); for (var i = 0; i < 12; i++) { var bx = cx - 0.6 + i * 0.109; box(0.014, 0.5, 0.014, mCream, bx, 0.7, cz + 0.33, null, false); }
      box(1.3, 0.04, 0.04, mCream, cx, 0.98, cz + 0.33, null, false); solid(cx - 0.7, cx + 0.7, cz - 0.38, cz + 0.38);
      var mob = pivotAt(cx, 1.55, cz); box(0.02, 0.5, 0.02, mCream, 0, -0.25 + 0.5, 0, mob, false); [0, 1, 2, 3].forEach(function (k) { var a = k * 1.5708; box(0.01, 0.2, 0.01, mCream, Math.cos(a) * 0.25, -0.1, Math.sin(a) * 0.25, mob, false); ball(0.045, mTed, Math.cos(a) * 0.25, -0.22, Math.sin(a) * 0.25, mob); });
      updaters.push(function (dt) { mob.rotateLocal(0, 24 * dt, 0); });
      // wardrobe (right wall) with doors
      var wg = pivotAt(RW / 2 - 0.3, 0, -0.9, null, -Math.PI / 2); box(1.1, 2.0, 0.6, mCarc, 0, 1.0, 0, wg); solid(RW / 2 - 0.6, RW / 2, -1.45, -0.35);
      door('nwL', 'الخزانة', 0.53, 1.9, 0.03, mWoodDoor, -0.55, 1.0, 0.31, 'left', 'v', wg, 'knob-top'); door('nwR', 'الخزانة', 0.53, 1.9, 0.03, mWoodDoor, 0.55, 1.0, 0.31, 'right', 'v', wg, 'knob-top');
      // changing table + music box + night light on the south-left wall
      var tg = pivotAt(-RW / 2 + 0.35, 0, 0.3, null, Math.PI / 2); box(1.1, 0.9, 0.5, mCarc, 0, 0.45, 0, tg); box(1.14, 0.05, 0.54, mWood, 0, 0.92, 0, tg); solid(-RW / 2, -RW / 2 + 0.6, -0.3, 0.9);
      [0.2, 0.5, 0.8].forEach(function (y, i) { drawer('nd' + i, 'درج', 1.0, 0.24, 0.45, mWoodDoor, 0, y - 0.05, 0.26, tg, 'front'); }); box(0.18, 0.12, 0.14, mWood, 0.3, 1.0, 0, tg, false);
      var nl = mat({ color: 0xffd8a0, emissive: 0xc88a40, gloss: 0 }); ball(0.05, nl, -0.3, 1.0, 0, tg).render.castShadows = false;
      // toy chest (left), blocks, teddy
      var ch = pivotAt(-1.0, 0, 1.4, null, 0.4); box(0.8, 0.45, 0.45, mWood, 0, 0.225, 0, ch); box(0.84, 0.05, 0.5, mTrim, 0, 0.47, 0, ch); solid(-1.45, -0.55, 1.0, 1.8);
      [[0.8, 0.02, 1.2], [1.0, 0.02, 1.0], [0.9, 0.02, 1.35]].forEach(function (p, i) { var b = box(0.12, 0.12, 0.12, mat({ color: [0x9a3a2a, 0x3a5a9a, 0x9a8a2a][i], gloss: 0.3 }), p[0], 0.06, p[2]); b.setLocalEulerAngles(0, i * 30, 0); });
      box(0.2, 0.22, 0.14, mTed, 1.4, 0.11, 0.9); ball(0.1, mTed, 1.4, 0.32, 0.9);
      // window with moonlight on the left of the back wall
      var wgp = window3(-RW / 2 + 0.01, 1.5, -0.8, Math.PI / 2, 0.9, 1.2); curtains(wgp, 0.9, 1.5, 1.4, mCurtB());
      var lamp = light(0, 2.1, 0.2, 9, 0.55 * 1.0, css('#ffb080'), true); light(-RW / 2 + 0.55, 1.1, 0.3, 2.6, 0.1 * 2.0, css('#ffa850'), false);
      var moonS = new pc.Entity(); moonS.addComponent('light', { type: 'spot', color: css('#6a86c8'), intensity: 1.4, range: 9, innerConeAngle: 25, outerConeAngle: 40, castShadows: true, shadowResolution: 1024, shadowBias: 0.05, normalOffsetBias: 0.05 }); moonS.setLocalPosition(-RW / 2 + 0.3, 2.2, -0.8); moonS.lookAt(new pc.Vec3(0.8, 0, -0.8)); moonS.rotateLocal(90, 0, 0); r.root.addChild(moonS);
      endRoom('nursery');
    })();
    var _mb2, _mcb; function mBrass2() { return _mb2 || (_mb2 = mat({ color: 0x8a6a2a, metal: 0.8, gloss: 0.6 })); } function mCurtB() { return _mcb || (_mcb = mat({ color: 0x5a2a30, gloss: 0.05 })); }
    // ---------- hall joining the living room to the four rooms ----------
    (function () {
      var xA = -12, xB = rxCur; H = 2.7; hallL = [];
      box(xB - xA, 0.1, 1.9, floorMat(xB - xA, 1.9), (xA + xB) / 2, -0.05, 8.8, null, false);
      box(xB - xA, 0.1, 1.9, phMat(TEX.ceil, xB - xA, 1.9, 0x55524c, 0.05), (xA + xB) / 2, H + 0.05, 8.8, null, false);
      var xL = -3.6, xR = 3.6, ex = 0.6, ezc = 7.9 - ex / 2;
      box(xL - xA, 0.1, ex, floorMat(xL - xA, ex), (xA + xL) / 2, -0.05, ezc, null, false); box(xB - xR, 0.1, ex, floorMat(xB - xR, ex), (xR + xB) / 2, -0.05, ezc, null, false);
      box(xL - xA, 0.1, ex, phMat(TEX.ceil, xL - xA, ex, 0x55524c, 0.05), (xA + xL) / 2, H + 0.05, ezc, null, false); box(xB - xR, 0.1, ex, phMat(TEX.ceil, xB - xR, ex, 0x55524c, 0.05), (xR + xB) / 2, H + 0.05, ezc, null, false);
      slab(xA, -9.0, 7.2, 7.3, 0, H, TEX.wallL, TEX.wain); slab(3.6, xB, 7.2, 7.3, 0, H, TEX.wallL, TEX.wain);
      slab(-3.7, -3.6, 7.2, 7.9, 0, H, TEX.wallL, TEX.wain); slab(3.6, 3.7, 7.2, 7.9, 0, H, TEX.wallL, TEX.wain);
      slab(xA - 0.1, xA, 7.2, 9.7, 0, H, TEX.wallL, TEX.wain); 
      box(xB - xA, 0.1, 0.02, mTrim, (xA + xB) / 2, 0.05, 7.31, null, false);
      for (var hx = -9; hx <= 9; hx += 6) { fixtureAt(hx, 8.8, H); hallL.push(light(hx, H - 0.3, 8.8, 8, 1.1, css('#cfd8c0'), false)); }
      light(0, 2.0, 8.8, 7, 0.0001, css('#000000'), false);
      decal(grime, xB - xA, 0.85, (xA + xB) / 2, 0.52, 7.31, 0);
    })();
    curRoot = world; curCol = houseCol; curWorld = 'house'; H = 2.8;

    // ---------- BACK CORRIDOR (south side of the rooms; every room has a second doorway onto it) ----------
    (function () {
      var xA = -12, xB = rxCur, zA = 15.3, zB = 16.8, zc = (zA + zB) / 2, wz = zB - zA; curRoot = world; curCol = houseCol; H = 2.7;
      box(xB - xA, 0.1, wz, floorMat(xB - xA, wz), (xA + xB) / 2, -0.05, zc, null, false);
      box(xB - xA, 0.1, wz, phMat(TEX.ceil, xB - xA, wz, 0x55524c, 0.05), (xA + xB) / 2, H + 0.05, zc, null, false);
      var sxa = STAIR_X0, sxb = STAIR_X0 + 4.1;
      slab(xA - 0.1, sxa, zB, zB + 0.1, 0, H, TEX.wallL, TEX.wain); slab(sxb, xB + 0.1, zB, zB + 0.1, 0, H, TEX.wallL, TEX.wain);
      slab(xA - 0.1, xA, zA - 0.1, zB + 0.1, 0, H, TEX.wallL, TEX.wain); slab(xB, xB + 0.1, zA - 0.1, zB + 0.1, 0, H, TEX.wallL, TEX.wain);
      box(xB - xA, 0.1, 0.02, mTrim, (xA + xB) / 2, 0.05, zA + 0.01, null, false);
      decal(grime, xB - xA, 0.85, (xA + xB) / 2, 0.52, zB - 0.006, Math.PI, 0.9);
      for (var hx = -10; hx <= xB - 2; hx += 6.5) { fixtureAt(hx, zc, H); hallL.push(light(hx, H - 0.3, zc, 7, 0.7, css('#c8b890'), false)); }
      // a few props so it does not read as an empty tube
      var crate = mat({ color: 0x4a3524, gloss: 0.1 }); box(0.7, 0.6, 0.6, crate, -10.2, 0.3, 16.35); solid(-10.55, -9.85, 16.05, 16.65); box(0.5, 0.4, 0.5, crate, -9.7, 0.2, 16.5); solid(-9.95, -9.45, 16.25, 16.75);
      box(0.45, 0.04, 0.45, mWood, -3.0, 0.45, 16.4); [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]].forEach(function (p) { box(0.04, 0.43, 0.04, mWood, -3.0 + p[0], 0.21, 16.4 + p[1]); }); solid(-3.25, -2.75, 16.15, 16.65);
      curRoot = world; curCol = houseCol; curWorld = 'house'; H = 2.8;
    })();

    // ---------- STAIRS + SECOND FLOOR ----------
    var STAIR = null, upL = [];
    (function () {
      var sx0 = STAIR_X0, xE = sx0 + 4.0, zS = 16.8, zF = 15.6, zT = 9.7, HS = 5.7, sxS = sx0 + 2.55;
      STAIR = { x0: sxS, x1: xE, zt: zT, zf: zF, zmax: zS };
      function tag(arr, lv) { arr.forEach(function (c) { c.lv = lv; houseCol.push(c); }); }
      // --- stair room (ground) ---
      var tmp = []; curRoot = world; curCol = tmp; H = HS;
      box(xE - sx0, 0.1, zS - 7.9, floorMat(xE - sx0, zS - 7.9), (sx0 + xE) / 2, -0.05, (7.9 + zS) / 2, null, false);
      box(xE - sx0, 0.1, zS - 7.9, phMat(TEX.ceil, xE - sx0, zS - 7.9, 0x55524c, 0.05), (sx0 + xE) / 2, HS + 0.05, (7.9 + zS) / 2, null, false);
      slab(sx0, xE, 7.8, 7.9, 0, HS, TEX.wallL, TEX.wain); slab(xE, xE + 0.1, 9.7, 15.3, 0, HS, TEX.wallL, TEX.wain); slab(xE, xE + 0.1, 15.3, zS + 0.1, 2.7, HS, TEX.wallL, TEX.wain); slab(sx0, sx0 + 0.1, 9.7, 15.3, 0, HS, TEX.wallL, TEX.wain); slab(sx0, sx0 + 0.1, 15.3, zS + 0.1, 2.7, HS, TEX.wallL, TEX.wain);
      tag(tmp, 2);
      var mSt = mat({ color: 0x4a3322, gloss: 0.15 }), mRail = mat({ color: 0x1a120c, gloss: 0.3 }), NS = 16, rise = 3.0 / NS, run = (zF - zT) / NS;
      for (var k = 0; k < NS; k++) { var top = (k + 1) * rise, zc = zF - (k + 0.5) * run; box(xE - sxS, top, run + 0.01, mSt, (sxS + xE) / 2, top / 2, zc, null, k % 3 === 0); }
      // railings on the lane side of the stairs, and at the foot
      for (var q = 0; q <= NS; q += 2) { var zp = zF - q * run, yp = q * rise; box(0.05, 0.9, 0.05, mRail, sxS + 0.03, yp + 0.45, zp, null, false); }
      var rl = box(0.06, 0.06, Math.hypot(zF - zT, 3.0), mRail, sxS + 0.03, 1.5 + 0.9, (zF + zT) / 2, null, false); rl.setLocalEulerAngles(Math.atan2(3.0, zF - zT) * 57.2958 * -1 * 1, 0, 0);
      var sc = []; sc.push({ x0: sxS - 0.06, x1: sxS + 0.06, z0: zT, z1: zF }); tag(sc, 2);
      tag([{ x0: sxS, x1: xE, z0: zT - 0.08, z1: zT + 0.02 }], 0);   // keep ground-floor players from walking up through the landing
      // --- upper level root ---
      var up = new pc.Entity('upper'); world.addChild(up); up.setLocalPosition(0, 3.0, 0);
      var xA = -12, xU = rxCur, uh = []; curRoot = up; H = 2.7; curCol = uh;
      box(xU - xA, 0.1, 1.9, floorMat(xU - xA, 1.9), (xA + xU) / 2, -0.05, 8.8, null, false);
      box(xU - xA, 0.1, 1.9, phMat(TEX.ceil, xU - xA, 1.9, 0x55524c, 0.05), (xA + xU) / 2, H + 0.05, 8.8, null, false);
      slab(xA, xU, 7.8, 7.9, -0.3, H, TEX.wallL, TEX.wain); uh.push({ x0: xA, x1: xU, z0: 7.8, z1: 7.9 });
      slab(xA - 0.1, xA, 7.8, 9.7, -0.3, H, TEX.wallL, TEX.wain); uh.push({ x0: xA - 0.1, x1: xA, z0: 7.8, z1: 9.7 });
      box(xU - xA, 0.1, 0.02, mTrim, (xA + xU) / 2, 0.05, 7.91, null, false);
      for (var hx = -10; hx <= 10; hx += 5) { fixtureAt(hx, 8.8, H); upL.push(light(hx, H - 0.3, 8.8, 7, 0.55, css('#c8b890'), false, 1)); }
      upL.push(light(sx0 + 1.5, H - 0.3, 8.8, 7, 0.5, css('#c8b890'), false, 1));
      decal(grime, xU - xA, 0.85, (xA + xU) / 2, 0.52, 7.91, 0);
      var blood = canvasTex(1024, 256, function (g, w, h) { g.fillStyle = 'rgba(0,0,0,0)'; g.clearRect(0, 0, w, h); g.fillStyle = '#6a0a0a'; g.font = 'bold 150px Tahoma, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl'; g.fillText('اخرج من هنا', w / 2, 100); var r = rnd(9); for (var i = 0; i < 26; i++) { var x = 120 + r() * 780, y = 120 + r() * 40, l = 20 + r() * 90; g.fillRect(x, y, 4 + r() * 4, l); } });
      decal(blood, 3.6, 0.9, -5.5, 1.5, 7.9, 0, 0.95); decal(blood, 3.0, 0.75, 4.0, 1.45, 7.9, 0, 0.9);
      // landing rail above the lane, stair-room lights
      box(sxS - sx0, 0.05, 0.05, mRail, (sx0 + sxS) / 2, 1.0, 9.7, null, false); box(sxS - sx0, 0.05, 0.05, mRail, (sx0 + sxS) / 2, 0.5, 9.7, null, false); [sx0 + 0.05, sx0 + 1.2, sxS].forEach(function (x) { box(0.05, 1.0, 0.05, mRail, x, 0.5, 9.7, null, false); });
      uh.push({ x0: sx0, x1: sxS + 0.05, z0: 9.64, z1: 9.76 });
      curRoot = world; curCol = houseCol;
      light(sx0 + 1.2, 2.6, 12.8, 9, 0.5, css('#e8a860'), false, 'fire'); light(xE - 0.7, 4.8, 12.5, 9, 0.45, css('#c0b090'), false); light(xE - 1, 1.2, 9.2, 6, 0.4, css('#e8a860'), false, 'fire'); var mArr = mat({ color: 0xffb040, emissive: 0xffa020, gloss: 0 }); hallL.push(light(sx0 - 1.0, 2.3, 8.8, 6, 0.7, css('#ffb860'), false)); [-3.0, -2.2, -1.4].forEach(function (o) { [-1, 1].forEach(function (sd) { var ch = box(0.7, 0.012, 0.08, mArr, sx0 + o - 0.2, 0.012, 8.8 + sd * 0.25, null, false); ch.setLocalEulerAngles(0, sd * 35, 0); }); }); box(0.04, 1.2, 0.04, mArr, sx0 + 0.05, 1.7, 8.2, null, false); box(0.04, 1.2, 0.04, mArr, sx0 + 0.05, 1.7, 9.3, null, false);
      // --- upper rooms ---
      var UR = [];
      function upRoom(key, base, label, RD, build) {
        var b = ROOMS[base], cx = b.cx, W = b.W, cz = 9.7 + RD / 2, rc = [], lights;
        curRoot = up; curCol = rc; H = 2.7;
        shell(cx, cz, W, RD, { north: { x: 0, w: 1.0 } }, TEX.wallL, TEX.wain);
        var before = rc.length, lstart = []; build(cx, cz, W, RD, up);
        var tmpL = []; (function walk(e) { if (e.light) tmpL.push(e); e.children.forEach(walk); })(up);
        rc.forEach(function (c) { c.lv = 1; houseCol.push(c); });
        var rm = { spawn: { x: cx, z: 9.7 + 0.9, yaw: Math.PI, lvl: 1 }, label: label, W: W, D: RD, cx: cx, cz: cz, lights: [], lv: 1, bx0: cx - W / 2 - 0.1, bx1: cx + W / 2 + 0.1, bz0: 9.6, bz1: cz + RD / 2 + 0.1, fired: false };
        ROOMS[key] = rm; UR.push(rm); return rm;
      }
      function mkLights(rm, list) { rm.lights = list; list.forEach(function (l) { l.enabled = false; }); }
      var mSkin = mat({ color: 0xbaa88e, gloss: 0.3 }), mDress = [mat({ color: 0x2a1a22, gloss: 0.2 }), mat({ color: 0x3a3a44, gloss: 0.2 }), mat({ color: 0x4a2a20, gloss: 0.2 })], mEye = mat({ color: 0xff2010, emissive: 0xff2010, gloss: 0 }), dolls = [];
      function doll(x, y, z, i) {
        var g = pivotAt(x, y, z, null, 0); box(0.13, 0.2, 0.08, mDress[i % 3], 0, 0.1, 0, g, false); var hd = pivotAt(0, 0.27, 0, g); ball(0.07, mSkin, 0, 0, 0, hd); ball(0.012, mEye, -0.027, 0.01, -0.062, hd); ball(0.012, mEye, 0.027, 0.01, -0.062, hd);
        box(0.04, 0.16, 0.04, mSkin, -0.09, 0.1, 0, g, false); box(0.04, 0.16, 0.04, mSkin, 0.09, 0.1, 0, g, false); dolls.push(hd);
      }
      function makeFig(x, z) {
        var fm = mat({ color: 0x020202, gloss: 0 }), f = pivotAt(x, 0, z, null, 0); box(0.46, 0.8, 0.24, fm, 0, 1.05, 0, f, false); box(0.11, 0.9, 0.11, fm, -0.3, 1.0, 0, f, false); box(0.11, 0.9, 0.11, fm, 0.3, 1.0, 0, f, false); box(0.16, 0.7, 0.16, fm, -0.12, 0.35, 0, f, false); box(0.16, 0.7, 0.16, fm, 0.12, 0.35, 0, f, false); ball(0.15, fm, 0, 1.62, 0, f); ball(0.02, mEye, -0.05, 1.64, -0.13, f); ball(0.02, mEye, 0.05, 1.64, -0.13, f); return f;
      }
      var rockers = [], swingers = [], figs = [];
      // 1. dolls room (over the bathroom)
      var r1 = upRoom('up_dolls', 'bathroom', 'غرفة الدمى', 4.6, function (cx, cz, W, RD) {
        var zb = cz + RD / 2 - 0.35;
        [0.55, 1.15, 1.75].forEach(function (y, si) { box(W - 1.0, 0.04, 0.4, mWood, cx, y, zb); for (var i = 0; i < 9; i++) doll(cx - (W - 1.6) / 2 + i * (W - 1.6) / 8, y + 0.02, zb - 0.03 + (i % 2) * 0.05, i + si); });
        box(W - 1.0, 2.1, 0.06, mCarc, cx, 1.05, zb + 0.22, null, false); curCol.push({ x0: cx - W / 2 + 0.5, x1: cx + W / 2 - 0.5, z0: zb - 0.25, z1: zb + 0.25 });
        for (var j = 0; j < 7; j++) { var a = j * 0.9 + 0.3; doll(cx + Math.cos(a) * 1.3, 0, cz - 0.2 + Math.sin(a) * 1.0, j); }
        var rc2 = pivotAt(cx - 1.9, 0, cz - 0.6, null, 0.6); box(0.5, 0.05, 0.5, mWood, 0, 0.45, 0, rc2); box(0.5, 0.7, 0.05, mWood, 0, 0.8, 0.22, rc2); box(0.04, 0.5, 0.04, mWood, -0.22, 0.2, -0.2, rc2); box(0.04, 0.5, 0.04, mWood, 0.22, 0.2, -0.2, rc2); box(0.04, 0.5, 0.04, mWood, -0.22, 0.2, 0.2, rc2); box(0.04, 0.5, 0.04, mWood, 0.22, 0.2, 0.2, rc2); box(0.04, 0.05, 0.7, mWood, -0.26, 0.03, 0, rc2); box(0.04, 0.05, 0.7, mWood, 0.26, 0.03, 0, rc2); rockers.push({ e: rc2, amp: 9, sp: 1.3, ph: 0 }); curCol.push({ x0: cx - 2.4, x1: cx - 1.4, z0: cz - 1.1, z1: cz - 0.1 });
        light(cx, 2.3, cz, 8, 0.6, css('#a82a18'), false, 'fire'); light(cx - 1, 2.4, cz + 0.4, 6, 0.3, css('#d8b080'), false, 'fire');
      });
      // 2. ring of chairs (over the bedroom)
      var r2 = upRoom('up_chairs', 'bedroom', 'غرفة الكراسي', 4.6, function (cx, cz, W, RD) {
        for (var i = 0; i < 9; i++) { var a = i * Math.PI * 2 / 9, p = pivotAt(cx + Math.cos(a) * 1.7, 0, cz + Math.sin(a) * 1.5, null, 0); p.lookAt(cx, 0, cz); p.rotateLocal(0, 180, 0); box(0.42, 0.04, 0.42, mWood, 0, 0.45, 0, p); box(0.42, 0.55, 0.04, mWood, 0, 0.75, 0.2, p); [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]].forEach(function (q) { box(0.04, 0.45, 0.04, mWood, q[0], 0.22, q[1], p, false); }); }
        cyl(0.2, 0.7, mWood, cx, 0.35, cz); box(0.05, 0.12, 0.05, mat({ color: 0xe8e0c0, emissive: 0x403820, gloss: 0.1 }), cx, 0.76, cz, null, false); ball(0.025, mat({ color: 0xffc060, emissive: 0xffa030, gloss: 0 }), cx, 0.86, cz); curCol.push({ x0: cx - 0.3, x1: cx + 0.3, z0: cz - 0.3, z1: cz + 0.3 });
        light(cx, 1.0, cz, 6, 0.5, css('#ffa850'), false, 'fire'); light(cx, 2.4, cz + 1, 7, 0.18, css('#8a98b8'), false);
        var f = makeFig(cx + W / 2 - 0.7, cz + RD / 2 - 0.6); f.setLocalEulerAngles(0, 180, 0);
      });
      // 3. mirror room (over the library): a figure that turns around
      var r3 = upRoom('up_mirrors', 'library', 'غرفة المرايا', 4.8, function (cx, cz, W, RD) {
        var mm = mat({ color: 0x07090c, gloss: 1, metal: 0.9 });
        [-1.6, 0, 1.6].forEach(function (dz) { [-1, 1].forEach(function (s) { var g = pivotAt(cx + s * (W / 2 - 0.02), 0, cz + dz, null, s > 0 ? -Math.PI / 2 : Math.PI / 2); box(1.0, 2.0, 0.04, mm, 0, 1.2, 0.02, g, false); box(1.1, 0.06, 0.06, mTrim, 0, 2.23, 0.04, g, false); box(1.1, 0.06, 0.06, mTrim, 0, 0.17, 0.04, g, false); box(0.06, 2.1, 0.06, mTrim, -0.53, 1.2, 0.04, g, false); box(0.06, 2.1, 0.06, mTrim, 0.53, 1.2, 0.04, g, false); }); });
        var f = makeFig(cx + 0.4, cz + RD / 2 - 0.8); f.setLocalEulerAngles(0, 180, 0); figs.push({ e: f, rm: null, done: false, x: cx + 0.4, z: cz + RD / 2 - 0.8 });
        light(cx, 2.4, cz, 9, 0.8, css('#8aa0c0'), false, 1); light(cx - 1.5, 0.5, cz + 1.2, 5, 0.5, css('#a82a18'), false, 'fire');
      });
      figs[0].rm = r3;
      // 4. nursery attic (over the nursery): swinging bulb + rocking horse
      var r4 = upRoom('up_attic', 'nursery', 'العلّية', 4.6, function (cx, cz, W, RD) {
        var sw = pivotAt(cx, 2.65, cz, null, 0); box(0.015, 1.0, 0.015, mRail, 0, -0.5, 0, sw, false); var bulb = ball(0.07, mat({ color: 0xffe0a0, emissive: 0xffd080, gloss: 0 }), 0, -1.02, 0, sw);
        var bl = light(0, -1.02, 0, 7, 0.7, css('#ffc878'), false, 0, sw); swingers.push({ e: sw, amp: 22, sp: 1.1 });
        var hs = pivotAt(cx + 1.2, 0, cz + 0.6, null, 1.2); box(0.7, 0.3, 0.2, mWood, 0, 0.55, 0, hs); box(0.12, 0.35, 0.16, mWood, 0.4, 0.8, 0, hs); box(0.2, 0.14, 0.14, mWood, 0.52, 0.95, 0, hs); [-1, 1].forEach(function (s) { box(0.04, 0.4, 0.04, mWood, s * 0.25, 0.3, 0.07, hs, false); box(0.04, 0.4, 0.04, mWood, s * 0.25, 0.3, -0.07, hs, false); }); box(1.0, 0.04, 0.05, mWood, 0, 0.08, 0.1, hs, false); box(1.0, 0.04, 0.05, mWood, 0, 0.08, -0.1, hs, false); rockers.push({ e: hs, amp: 11, sp: 1.6, ph: 1 }); curCol.push({ x0: cx + 0.6, x1: cx + 1.8, z0: cz, z1: cz + 1.2 });
        for (var i = 0; i < 6; i++) { var b = box(0.14, 0.14, 0.14, mat({ color: [0x9a3a2a, 0x3a5a9a, 0x9a8a2a][i % 3], gloss: 0.3 }), cx - 1.4 + i * 0.3, 0.07, cz - 0.9 + (i % 2) * 0.6, null, false); b.setLocalEulerAngles(0, i * 37, 0); }
        light(cx - 1.5, 1.0, cz - 1, 5, 0.25, css('#8a98d8'), false);
      });
      // light lists per room: walk children created after room (lights inside `up` within bounds)
      UR.forEach(function (rm) { var arr = []; (function walk(e) { if (e.light) { var p = e.getPosition(); if (p.x > rm.bx0 && p.x < rm.bx1 && p.z > rm.bz0 && p.z < rm.bz1) arr.push(e); } e.children.forEach(walk); })(up); rm.lights = arr; arr.forEach(function (l) { l.enabled = false; }); });
      upL.forEach(function (l) { l.enabled = false; });
      // animation + triggers
      var tt = 0;
      updaters.push(function (dt) {
        if (mode !== 'house') return; tt += dt;
        rockers.forEach(function (r) { if (r.y0 === undefined) r.y0 = r.e.getLocalEulerAngles().y; r.e.setLocalEulerAngles(0, r.y0, Math.sin(tt * r.sp + r.ph) * r.amp); });
        swingers.forEach(function (s) { s.e.setLocalEulerAngles(Math.sin(tt * s.sp) * s.amp, 0, Math.sin(tt * s.sp * 0.7) * s.amp * 0.5); });
        var lv = st.lvl || 0;
        if (lv === 1) {
          dolls.forEach(function (h) { var p = h.getPosition(), dx = st.x - p.x, dz = st.z - p.z; if (dx * dx + dz * dz < 36) { h.lookAt(st.x, 4.4, st.z); } });
          UR.forEach(function (rm) { if (!rm.fired && st.x > rm.bx0 + 0.3 && st.x < rm.bx1 - 0.3 && st.z > rm.bz0 + 0.8 && st.z < rm.bz1) { rm.fired = true; var n = rm === r1 ? 'whisper' : (rm === r2 ? 'thump' : (rm === r4 ? 'cry' : null)); if (n && window.HH_SFX) window.HH_SFX(n); if (n && window.HH_SCARE) window.HH_SCARE(); } });
          figs.forEach(function (f) { if (!f.done && Math.hypot(st.x - f.x, st.z - f.z) < 3.3 && st.z > 10) { f.done = true; var a = Math.atan2(st.x - f.x, st.z - f.z) * 57.2958; f.e.setLocalEulerAngles(0, a + 180, 0); if (window.HH_SCARE) window.HH_SCARE(); if (window.HH_SFX) window.HH_SFX('stinger'); setTimeout(function () { f.e.enabled = false; }, 2600); } });
        }
        var near = Math.abs(st.x - (sx0 + 2.5)) < 5 && st.z > 7 && st.z < 17;
        var upOn = lv === 1 || (near && (st.y || 0) > 0.8), lowOn = lv === 0 || (near && (st.y || 0) < 2.2);
        if (upL.length && upL[0].enabled !== upOn) upL.forEach(function (l) { l.enabled = upOn; });
        if (hallL.length && hallL[0].enabled !== lowOn) hallL.forEach(function (l) { l.enabled = lowOn; });
      });
    })();
    curRoot = world; curCol = houseCol; curWorld = 'house'; H = 2.8;
    updaters.push(function () {
      if (mode !== 'house') return;
      var x = st.x, z = st.z, M = 1.6;
      Object.keys(ROOMS).forEach(function (k) { var r = ROOMS[k], on = x > r.bx0 - M && x < r.bx1 + M && z > r.bz0 - M && z < r.bz1 + M && (st.lvl || 0) === (r.lv || 0); if (r.on !== on) { r.on = on; r.lights.forEach(function (e) { e.enabled = on; }); } });
      var kon = z < 3.8; if (kLamp.enabled !== kon) kLamp.enabled = kon;
    });
    document.title = 'HH newh1'; var NEWH_OPTS = '', NEWH_PUZ = {}, NEWH_INV = {};

    // ======================= NEW HOUSE v2: grid level builder, 5 levels around a central atrium =======================
    var STAIRS = [], NEWH = {};
    (function () {
      world.children.slice().forEach(function (c) { c.enabled = false; });
      houseCol.length = 0; inter.forEach(function (o) { if (o.w === 'house') o.w = 'old'; });
      Object.keys(ROOMS).forEach(function (k) { delete ROOMS[k]; });
      STAIR = null; hallL.length = 0; upL.length = 0;
      var CS = 2, NH = 2.9, DWD = 1.3, COLS = 14, ROWS = 14;
      var CONC={id:'damaged_plaster',size:1.4,tint:0x5c5c60,nor:1.3},RITC={id:'damaged_plaster',size:1.4,tint:0x6a3a3a,nor:1.3},ROOFC={id:'damaged_plaster',size:1.4,tint:0x77746c,nor:1.3},SMC={}; var smc={};
      function slab2(x0,x1,z0,z1,y0,y1,cfg){var w=x1-x0,d=z1-z0,len=Math.max(w,d),key=cfg.id+cfg.tint+'|'+Math.round(len*4)+'|'+Math.round((y1-y0)*10),m=smc[key]||(smc[key]=phMat(cfg,len,y1-y0,0x8d887e,0.1));box(w,y1-y0,d,m,(x0+x1)/2,(y0+y1)/2,(z0+z1)/2,null,false);if(y0===0)curCol.push({x0:x0,x1:x1,z0:z0,z1:z1});}
      var mRailM = mat({ color: 0x1a120c, gloss: 0.3 }), mStepM = mat({ color: 0x4a3322, gloss: 0.15 }), mIron2 = mat({ color: 0x15171a, metal: 0.6, gloss: 0.4 });
      var mRed = mat({ color: 0x300000, emissive: 0x8a0a0a, gloss: 0 }), mBone = mat({ color: 0xb8b09a, gloss: 0.2 }), mMirr = mat({ color: 0x8a9a9a, gloss: 0.95, metal: 0.6 }), mCandle = mat({ color: 0xd8d0b8, gloss: 0.1 });
      var fmC = {}, ceC = {};
      function fm(w) { return fmC[w] || (fmC[w] = floorMat(w, CS)); }
      function cm(w) { return ceC[w] || (ceC[w] = phMat(TEX.ceil, w, CS, 0x55524c, 0.05)); }
      function toast(msg) { var d = document.getElementById('hh_toast'); if (!d) { d = document.createElement('div'); d.id = 'hh_toast'; d.style.cssText = 'position:fixed;left:0;right:0;top:30%;text-align:center;font:600 20px Tahoma,Arial;color:#ffe9b0;text-shadow:0 1px 8px #000;z-index:20;pointer-events:none;transition:opacity .4s'; document.body.appendChild(d); } d.textContent = msg; d.style.opacity = 1; clearTimeout(d._t); d._t = setTimeout(function () { d.style.opacity = 0; }, 3200); }
      NEWH.toast = toast;
      // ---------------- plan ----------------
      function R(id, c0, r0, c1, r1, label, style) { return { id: id, c0: c0, r0: r0, c1: c1, r1: r1, label: label, style: style || 'room' }; }
      var PLAN = {
        '-1': { rooms: [R('b_sa', 0, 9, 1, 14, 'درج القبو'), R('b_sb', 13, 9, 14, 14, 'درج القبو'), R('b_tun', 1, 13, 13, 14, 'النفق', 'conc'), R('b_boil', 1, 9, 5, 13, 'غرفة الغلاية', 'conc'), R('b_stor', 5, 9, 9, 13, 'المخزن', 'conc'), R('b_rit', 9, 9, 13, 13, 'غرفة الطقوس', 'rit'), R('b_crypt', 4, 3, 10, 9, 'السرداب', 'rit'), R('b_wine', 1, 3, 4, 9, 'قبو النبيذ', 'conc'), R('b_ice', 10, 3, 13, 9, 'غرفة الثلج', 'conc')],
          doors: [['v', 1, 11], ['v', 1, 13], ['v', 13, 13], ['h', 2, 13], ['v', 5, 11], ['h', 6, 9], ['v', 9, 11], ['v', 4, 5], ['v', 10, 5], ['h', 7, 13]] },
        '0': { rooms: [R('K', 0, 0, 4, 3, 'المطبخ'), R('D', 4, 0, 9, 3, 'غرفة الطعام'), R('S', 9, 0, 14, 3, 'الصالون'), R('HALL', 4, 3, 10, 9, 'الردهة الكبرى', 'hall'), R('BE', 0, 3, 4, 6, 'غرفة النوم'), R('BA', 0, 6, 4, 9, 'الحمّام', 'tile'), R('LI', 10, 3, 14, 6, 'المكتبة'), R('ST', 10, 6, 14, 9, 'المكتب'), R('UT', 0, 9, 4, 13, 'غرفة الخدمة'), R('CK', 4, 9, 7, 13, 'غرفة الساعات', 'odd'), R('DR', 7, 9, 10, 13, 'غرفة الألعاب', 'odd'), R('WS', 10, 9, 14, 13, 'الورشة')],
          doors: [['v', 4, 1], ['h', 2, 3], ['h', 6, 3], ['v', 9, 1], ['h', 9, 3], ['h', 11, 3], ['v', 10, 4], ['h', 12, 6], ['v', 10, 7], ['v', 4, 3], ['h', 1, 6], ['v', 4, 8], ['h', 5, 9], ['h', 8, 9], ['v', 4, 11], ['v', 10, 11], ['h', 11, 9], ['h', 4, 12]] },
        '1': { rooms: [R('DO', 0, 0, 4, 3, 'غرفة الدمى', 'odd'), R('CH', 4, 0, 9, 3, 'غرفة الكراسي', 'odd'), R('MI', 9, 0, 14, 3, 'غرفة المرايا', 'odd'), R('HALL1', 4, 3, 10, 9, 'الشرفة الداخلية', 'hall'), R('NU', 0, 3, 4, 6, 'الحضانة'), R('GU', 0, 6, 4, 9, 'غرفة الضيوف'), R('AT', 10, 3, 14, 6, 'العلّية'), R('OB', 10, 6, 14, 9, 'غرفة الرصد'), R('DH', 0, 9, 5, 14, 'بيت الدمى الكبير', 'odd'), R('MH', 5, 9, 9, 14, 'ممر المرايا', 'odd'), R('HG', 9, 9, 14, 14, 'غرفة المشنوقين', 'odd')],
          doors: [['h', 2, 3], ['h', 6, 3], ['h', 11, 3], ['h', 9, 3], ['v', 4, 1], ['v', 9, 1], ['v', 4, 8], ['v', 10, 3], ['v', 10, 8], ['h', 1, 9], ['h', 1, 6], ['h', 12, 6], ['h', 4, 9], ['h', 6, 9], ['h', 9, 9], ['v', 5, 11], ['v', 9, 11]] },
        '2': { rooms: [R('UD', 2, 1, 7, 3, 'الغرفة المقلوبة', 'odd'), R('BT', 7, 1, 12, 3, 'برج الجرس'), R('HALL2', 4, 3, 10, 9, 'الشرفة العليا', 'hall'), R('SV', 2, 3, 4, 6, 'غرفة الخدم'), R('SG', 2, 6, 4, 9, 'مخزن الألعاب'), R('BR2', 10, 3, 12, 6, 'غرفة الأرشيف'), R('SE', 10, 6, 12, 9, 'غرفة السر', 'odd'), R('LD', 2, 9, 12, 11, 'ممر الأبواب', 'odd')],
          doors: [['h', 5, 3], ['h', 8, 3], ['v', 7, 1], ['v', 4, 3], ['v', 10, 3], ['v', 4, 8], ['v', 10, 8], ['h', 3, 9], ['h', 5, 9], ['h', 8, 9], ['h', 11, 9], ['h', 2, 6]] },
        '3': { rooms: [R('ROOF', 2, 1, 12, 11, 'السطح', 'roof')], doors: [] }
      };
      var WINS = [[0, 4, 0.1, 0], [0, 13, 0.1, 0], [0, 23, 0.1, 0], [0, 0.1, 7.5, 90], [0, 0.1, 15, 90], [0, 27.9, 7.5, -90], [0, 27.9, 15, -90], [1, 4, 0.1, 0], [1, 13, 0.1, 0], [1, 23, 0.1, 0], [1, 0.1, 7.5, 90], [1, 0.1, 15, 90], [1, 27.9, 7.5, -90], [1, 27.9, 15, -90], [2, 9, 2.1, 0], [2, 19, 2.1, 0], [2, 4.1, 9, 90], [2, 23.9, 9, -90]];
      var LANES = [{ n: 'L0', c: 4, rA: 4, rB: 7, lv: 0 }, { n: 'L1', c: 9, rA: 4, rB: 7, lv: 1 }, { n: 'L2', c: 4, rA: 4, rB: 7, lv: 2 }, { n: 'LA', c: 0, rA: 10, rB: 12, lv: -1 }, { n: 'LB', c: 13, rA: 10, rB: 12, lv: -1 }];
      var ATR = []; for (var ac = 5; ac < 9; ac++) for (var ar = 4; ar < 8; ar++) ATR.push([ac, ar]);
      var roots = {}, cols = {}, own = {};
      [-1, 0, 1, 2, 3].forEach(function (k) {
        var e = new pc.Entity('lv' + k); world.addChild(e); e.setLocalPosition(0, 3 * k, 0); roots[k] = e; cols[k] = [];
        var g = {}; PLAN[k].rooms.forEach(function (rm) { for (var c = rm.c0; c < rm.c1; c++) for (var r = rm.r0; r < rm.r1; r++) g[c + ',' + r] = rm; });
        var V = { v: 1, id: 'V' + k };
        if (k >= 1) ATR.forEach(function (a) { g[a[0] + ',' + a[1]] = V; });
        LANES.forEach(function (L) { if (L.lv + 1 === k) for (var r = L.rA; r <= L.rB; r++) g[L.c + ',' + r] = V; });
        own[k] = g;
      });
      function ownAt(k, c, r) { return own[k][c + ',' + r]; }
      function isDoor(k, o, c, r) { var d = PLAN[k].doors; for (var i = 0; i < d.length; i++) if (d[i][0] === o && d[i][1] === c && d[i][2] === r) return true; return false; }
      function laneTopEdge(k, o, c, r) { // open edge where a lane top meets the landing floor
        for (var i = 0; i < LANES.length; i++) { var L = LANES[i]; if (L.lv + 1 === k && o === 'h' && c === L.c && r === L.rA) return true; } return false;
      }
      function styleCfg(st) { return [st === 'conc' ? CONC : st === 'rit' ? RITC : st === 'roof' ? ROOFC : st === 'tile' ? TEX.tiles : st === 'hall' ? TEX.wall : TEX.wallL, null]; }
      function wallSeg(k, o, c, r, door, para, a) {
        var cfg = styleCfg(a ? a.style : 'room'), H = para ? 1.1 : NH, x0, x1, z0, z1; curRoot = roots[k]; curCol = cols[k];
        if (o === 'v') { x0 = c * CS - 0.1; x1 = c * CS + 0.1; z0 = r * CS - 0.1; z1 = (r + 1) * CS + 0.1; } else { x0 = c * CS - 0.1; x1 = (c + 1) * CS + 0.1; z0 = r * CS - 0.1; z1 = r * CS + 0.1; }
        if (!door) {
          var hl = [], ax0 = o === 'h' ? x0 : z0, ax1 = o === 'h' ? x1 : z1;
          if (!para) WINS.forEach(function (w) { if (w[0] !== k) return; var rv = Math.abs(Math.sin(w[3] * Math.PI / 180)) > 0.5; if (o === 'h' && !rv && Math.abs(w[2] - (z0 + 0.1)) < 0.3) hl.push([w[1] - 0.5, w[1] + 0.5]); if (o === 'v' && rv && Math.abs(w[1] - (x0 + 0.1)) < 0.3) hl.push([w[2] - 0.5, w[2] + 0.5]); });
          hl = hl.map(function (q) { return [Math.max(ax0, q[0]), Math.min(ax1, q[1])]; }).filter(function (q) { return q[1] - q[0] > 0.05; }).sort(function (a, b) { return a[0] - b[0]; });
          if (!hl.length) { slab2(x0, x1, z0, z1, 0, H, cfg[0], cfg[1]); return; }
          var cur = ax0; function piece(p, q, ya, yb) { if (o === 'h') slab2(p, q, z0, z1, ya, yb, cfg[0], cfg[1]); else slab2(x0, x1, p, q, ya, yb, cfg[0], cfg[1]); }
          hl.forEach(function (q) { if (q[0] > cur + 0.01) piece(cur, q[0], 0, H); piece(q[0], q[1], 0, 0.9); piece(q[0], q[1], 2.1, H); if (o === 'h') curCol.push({ x0: q[0], x1: q[1], z0: z0, z1: z1, win: 1 }); else curCol.push({ x0: x0, x1: x1, z0: q[0], z1: q[1], win: 1 }); cur = q[1]; });
          if (cur < ax1 - 0.01) piece(cur, ax1, 0, H); return;
        }
        if (o === 'v') {
          var m = (r + 0.5) * CS, g0 = m - DWD / 2, g1 = m + DWD / 2;
          slab2(x0, x1, z0, g0, 0, H, cfg[0], cfg[1]); slab2(x0, x1, g1, z1, 0, H, cfg[0], cfg[1]); slab2(x0, x1, g0, g1, 2.1, H, cfg[0], null);
          box(0.2, 2.1, 0.08, mTrim, c * CS, 1.05, g0 - 0.04, null, false); box(0.2, 2.1, 0.08, mTrim, c * CS, 1.05, g1 + 0.04, null, false); box(0.2, 0.08, DWD + 0.16, mTrim, c * CS, 2.14, m, null, false);
        } else {
          var mx = (c + 0.5) * CS, h0 = mx - DWD / 2, h1 = mx + DWD / 2;
          slab2(x0, h0, z0, z1, 0, H, cfg[0], cfg[1]); slab2(h1, x1, z0, z1, 0, H, cfg[0], cfg[1]); slab2(h0, h1, z0, z1, 2.1, H, cfg[0], null);
          box(0.08, 2.1, 0.2, mTrim, h0 - 0.04, 1.05, r * CS, null, false); box(0.08, 2.1, 0.2, mTrim, h1 + 0.04, 1.05, r * CS, null, false); box(DWD + 0.16, 0.08, 0.2, mTrim, mx, 2.14, r * CS, null, false);
        }
      }
      function railSeg(k, o, c, r) {
        curRoot = roots[k]; curCol = cols[k]; var n = 5, len = CS;
        if (o === 'v') { var x = c * CS, z = r * CS; for (var i = 0; i <= n; i++) box(0.05, 1.0, 0.05, mRailM, x, 0.5, z + i * len / n, null, false); box(0.06, 0.06, len, mRailM, x, 1.0, z + len / 2, null, false); box(0.04, 0.04, len, mRailM, x, 0.5, z + len / 2, null, false); solid(x - 0.08, x + 0.08, z - 0.05, z + len + 0.05); }
        else { var x2 = c * CS, z2 = r * CS; for (var j = 0; j <= n; j++) box(0.05, 1.0, 0.05, mRailM, x2 + j * len / n, 0.5, z2, null, false); box(len, 0.06, 0.06, mRailM, x2 + len / 2, 1.0, z2, null, false); box(len, 0.04, 0.04, mRailM, x2 + len / 2, 0.5, z2, null, false); solid(x2 - 0.05, x2 + len + 0.05, z2 - 0.08, z2 + 0.08); }
      }
      var floorCover = {};
      [-1, 0, 1, 2, 3].forEach(function (k) {
        var g = own[k], top = k === 3; curRoot = roots[k]; curCol = cols[k];
        // floors + ceilings (row runs)
        for (var r = 0; r < ROWS; r++) {
          var c = 0; while (c < COLS) {
            var o0 = ownAt(k, c, r); if (!o0 || o0.v) { c++; continue; }
            var s = c; while (c < COLS && ownAt(k, c, r) && !ownAt(k, c, r).v) c++; var w = (c - s) * CS;
            box(w, 0.1, CS, fm(w), s * CS + w / 2, -0.05, r * CS + CS / 2, null, false);
          }
          if (!top) { c = 0; while (c < COLS) { var oc = ownAt(k, c, r), up = ownAt(k + 1, c, r); if (!oc || oc.v || up) { c++; continue; } var s2 = c; while (c < COLS) { var o3 = ownAt(k, c, r), u3 = ownAt(k + 1, c, r); if (!o3 || o3.v || u3) break; c++; } var w2 = (c - s2) * CS; box(w2, 0.1, CS, cm(w2), s2 * CS + w2 / 2, NH + 0.05, r * CS + CS / 2, null, false); } }
        }
        // walls and rails
        for (var rr = 0; rr < ROWS; rr++) for (var cc = 0; cc <= COLS; cc++) {
          var a = ownAt(k, cc - 1, rr), b = ownAt(k, cc, rr); if (a === b) continue; if (!a && !b) continue;
          if (a && b) { if (a.v && b.v) continue; if (a.v || b.v) { var oo = a.v ? b : a; if (oo.style === 'hall' || oo.style === 'roof' || k === 0) railSeg(k, 'v', cc, rr); else wallSeg(k, 'v', cc, rr, isDoor(k, 'v', cc, rr), false, oo); } else wallSeg(k, 'v', cc, rr, isDoor(k, 'v', cc, rr), false, a); }
          else { var ex = a || b; wallSeg(k, 'v', cc, rr, false, top, ex); }
        }
        for (var r2 = 0; r2 <= ROWS; r2++) for (var c2 = 0; c2 < COLS; c2++) {
          var a2 = ownAt(k, c2, r2 - 1), b2 = ownAt(k, c2, r2); if (a2 === b2) continue; if (!a2 && !b2) continue;
          if (a2 && b2) { if (a2.v && b2.v) continue; if (a2.v || b2.v) { var o2 = a2.v ? b2 : a2; if (!laneTopEdge(k, 'h', c2, r2)) { if (o2.style === 'hall' || o2.style === 'roof' || k === 0) railSeg(k, 'h', c2, r2); else wallSeg(k, 'h', c2, r2, isDoor(k, 'h', c2, r2), false, o2); } } else wallSeg(k, 'h', c2, r2, isDoor(k, 'h', c2, r2), false, a2); }
          else { var ex2 = a2 || b2; wallSeg(k, 'h', c2, r2, false, top, ex2); }
        }
      });
      // ---------------- stairs ----------------
      LANES.forEach(function (L) {
        var k = L.lv, x0 = L.c * CS + 0.1, x1 = L.c * CS + 1.9, zt = L.rA * CS, zf = (L.rB + 1) * CS - 0.2, y0 = 3 * k, NS = 18, rise = 3 / NS, run = (zf - zt) / NS;
        curRoot = roots[k]; curCol = cols[k];
        for (var s = 0; s < NS; s++) { var topy = (s + 1) * rise; box(x1 - x0, topy, run + 0.01, mStepM, (x0 + x1) / 2, topy / 2, zf - (s + 0.5) * run, null, s % 3 === 0); }
        [x0 - 0.08, x1 + 0.08].forEach(function (px) { for (var q = 0; q <= NS; q += 3) box(0.05, 0.9, 0.05, mRailM, px, q * rise + 0.45, zf - q * run, null, false); var rl = box(0.06, 0.06, Math.hypot(zf - zt, 3), mRailM, px, 1.5 + 0.9, (zf + zt) / 2, null, false); rl.setLocalEulerAngles(Math.atan2(3, zf - zt) * 57.2958, 0, 0); });
        houseCol.push({ x0: L.c * CS - 0.12, x1: L.c * CS + 0.04, z0: zt, z1: zf + 0.3, lv: 'A' }); houseCol.push({ x0: L.c * CS + CS - 0.04, x1: L.c * CS + CS + 0.12, z0: zt, z1: zf + 0.3, lv: 'A' });
        houseCol.push({ x0: x0, x1: x1, z0: zt - 0.1, z1: zt + 0.05, lv: k });
        STAIRS.push({ x0: x0, x1: x1, zt: zt, zf: zf, zmax: zf + 0.5, y0: y0 });
      });
      NEWH.DZ = []; [-1, 0, 1, 2].forEach(function (k) { (PLAN[k].doors || []).forEach(function (d) { var o = d[0], c = d[1], r = d[2]; if (o === 'v') NEWH.DZ.push({ k: k, x0: c * CS - 1.2, x1: c * CS + 1.2, z0: (r + 0.5) * CS - 0.95, z1: (r + 0.5) * CS + 0.95 }); else NEWH.DZ.push({ k: k, x0: (c + 0.5) * CS - 0.95, x1: (c + 0.5) * CS + 0.95, z0: r * CS - 1.2, z1: r * CS + 1.2 }); }); });
      NEWH.STAIRS = STAIRS; NEWH.PLAN = PLAN; NEWH.LANES = LANES; NEWH.CS = CS; NEWH.WINS = WINS;
      // tag collider levels and push to the world list
      Object.keys(cols).forEach(function (k) { cols[k].forEach(function (c) { if (c.lv === undefined) c.lv = +k; c.wall = 1; houseCol.push(c); }); });
      // ---------------- rooms table ----------------
      Object.keys(PLAN).forEach(function (k) {
        PLAN[k].rooms.forEach(function (rm) {
          var W = (rm.c1 - rm.c0) * CS, D = (rm.r1 - rm.r0) * CS, cx = rm.c0 * CS + W / 2, cz = rm.r0 * CS + D / 2;
          ROOMS[rm.id] = { root: roots[k], col: [], spawn: { x: cx, z: (rm.style === 'hall' ? 17 : rm.style === 'roof' ? 19.5 : cz), yaw: 0, lvl: +k }, label: rm.label, W: W, D: D, cx: cx, cz: cz, lights: [], lv: +k, bx0: rm.c0 * CS, bx1: rm.c1 * CS, bz0: rm.r0 * CS, bz1: rm.r1 * CS, style: rm.style, k: +k, rm: rm };
        });
      });
      NEWH.ROOMS = ROOMS; NEWH.roots = roots; NEWH.cols = cols; NEWH.mats = { mRailM: mRailM, mIron2: mIron2, mRed: mRed, mBone: mBone, mMirr: mMirr, mCandle: mCandle };
    })();

    document.title = 'HH newh2';
    
    (function () {
      var ROOMS_ = NEWH.ROOMS, roots = NEWH.roots, M = NEWH.mats, toast = NEWH.toast; var SNAP = {}; [-1, 0, 1, 2, 3].forEach(function (k) { SNAP[k] = roots[k].children.length; }); NEWH.SNAP = SNAP;
      var mCl = mat({ color: 0x2a1a12, gloss: 0.2 }), mDark2 = mat({ color: 0x0c0a0a, gloss: 0.1 }), mFab2 = mat({ color: 0x4a2a2e, gloss: 0.1 }), mCan = mat({ color: 0xd0c8a8, gloss: 0.1 }), mStn = mat({ color: 0x4a4640, gloss: 0.1 }), mRustM = mat({ color: 0x5a3a24, gloss: 0.3, metal: 0.4 }), mBrassK = mat({ color: 0xc09a30, metal: 0.9, gloss: 0.7 });
      var rr = rnd(555), K, mIron2 = M.mIron2, mBone = M.mBone, mMirr = M.mMirr, mCandle = M.mCandle; function pvt(x,y,z,p,deg){return pivotAt(x,y,z,p,(deg||0)/57.2958);}
      function sol(k, x0, x1, z0, z1) { houseCol.push({ x0: x0, x1: x1, z0: z0, z1: z1, lv: k, dr: 1 }); }
      function bx(k, w, h, d, m, x, y, z, solidFlag, ry) { var e = (Math.min(w, h, d) >= 0.12 ? rbox(w, h, d, m, x, y, z, roots[k], false) : box(w, h, d, m, x, y, z, roots[k], false)); e.castShadows = false; if (ry) e.setLocalEulerAngles(0, ry, 0); if (solidFlag) sol(k, x - w / 2, x + w / 2, z - d / 2, z + d / 2); return e; }
      function lt(k, x, y, z, range, inten, col, fl) { return light(x, y, z, range, inten, css(col), false, fl, roots[k]); }
      function chair(k, x, z, ry) { var g = pvt(x, 0, z, roots[k], ry); rbox(0.44, 0.05, 0.44, mWood, 0, 0.46, 0, g, false); [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]].forEach(function (q) { cyl(0.022, 0.44, mWood, q[0], 0.22, q[1], g); ball(0.026, mWood, q[0], 0.02, q[1], g); }); [-0.18, 0.18].forEach(function (px) { cyl(0.018, 0.55, mWood, px, 0.74, 0.19, g); ball(0.024, mWood, px, 1.03, 0.19, g); }); rbox(0.4, 0.07, 0.03, mWood, 0, 0.98, 0.19, g, false); [-0.09, 0, 0.09].forEach(function (px) { cyl(0.012, 0.36, mWood, px, 0.76, 0.19, g); }); }
      function chair_old(k, x, z, ry) { var g = pvt(x, 0, z, roots[k], ry); box(0.42, 0.04, 0.42, mWood, 0, 0.45, 0, g, false); box(0.42, 0.5, 0.04, mWood, 0, 0.72, 0.19, g, false); [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]].forEach(function (q) { box(0.04, 0.45, 0.04, mWood, q[0], 0.22, q[1], g, false); }); }
      function table(k, x, z, w, d, h) { rbox(w, 0.07, d, mWood, x, h, z, roots[k], false); sol(k, x - w / 2, x + w / 2, z - d / 2, z + d / 2); [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) { var lx = x + q[0] * (w / 2 - 0.12), lz = z + q[1] * (d / 2 - 0.12); cyl(0.045, h - 0.07, mWood, lx, (h - 0.07) / 2, lz, roots[k]); ball(0.07, mWood, lx, h * 0.55, lz, roots[k]); ball(0.055, mWood, lx, 0.04, lz, roots[k]); }); rbox(w - 0.4, 0.08, 0.04, mWood, x, h - 0.1, z + d / 2 - 0.06, roots[k], false); rbox(w - 0.4, 0.08, 0.04, mWood, x, h - 0.1, z - d / 2 + 0.06, roots[k], false); }
      function table_old(k, x, z, w, d, h) { bx(k, w, 0.07, d, mWood, x, h, z, true); [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) { bx(k, 0.07, h, 0.07, mWood, x + q[0] * (w / 2 - 0.1), h / 2, z + q[1] * (d / 2 - 0.1), false); }); }
      function bookRow(k, x, z, len, ry, h) { var g = pvt(x, 0, z, roots[k], ry); box(len, h, 0.35, mCl, 0, h / 2, 0, g, false); for (var y = 0.3; y < h - 0.2; y += 0.38) { var xx = -len / 2 + 0.1; while (xx < len / 2 - 0.15) { var bw = 0.05 + rr() * 0.06; box(bw, 0.26 + rr() * 0.08, 0.2, mat({ color: [0x6a2a22, 0x3a4a30, 0x8a7a3a, 0x3a3a52, 0x7a4a22][Math.floor(rr() * 5)], gloss: 0.2 }), xx + bw / 2, y + 0.15, 0.1, g, false); xx += bw + 0.01; } } }
      function bed(k, x, z, w) { var g = pvt(x, 0, z, roots[k], 0), W = w || 1.5; rbox(W, 0.28, 2.0, mWood, 0, 0.3, 0, g, false); rbox(W - 0.08, 0.18, 1.92, mFab2, 0, 0.5, 0.02, g, false); var pl = ball(0.3, mCan, -W * 0.2, 0.64, -0.78, g); pl.setLocalScale(0.5, 0.16, 0.34); var pl2 = ball(0.3, mCan, W * 0.2, 0.64, -0.78, g); pl2.setLocalScale(0.5, 0.16, 0.34); var bl = rbox(W - 0.02, 0.07, 1.3, mFab2, 0, 0.62, 0.38, g, false); bl.setLocalEulerAngles(0, 0, 1.5); rbox(W + 0.08, 0.9, 0.08, mWood, 0, 0.55, -1.04, g, false); [-1, 1].forEach(function (sg) { cyl(0.04, 1.1, mWood, sg * (W / 2 + 0.02), 0.55, -1.04, g); ball(0.06, mWood, sg * (W / 2 + 0.02), 1.12, -1.04, g); cyl(0.035, 0.45, mWood, sg * (W / 2 + 0.02), 0.22, 1.0, g); }); sol(k, x - W / 2, x + W / 2, z - 1.05, z + 1.0); }
      var mFlame = mat({ color: 0xffffff, emissive: 0xffa030, gloss: 0 });
      function candle(par, x, y, z) { var hh = 0.22 + rr() * 0.12; cyl(0.075, 0.025, mStn, x, y + 0.012, z, par); cyl(0.032, hh, mCandle, x, y + 0.025 + hh / 2, z, par); var m1 = ball(0.04, mCandle, x, y + 0.04, z, par); m1.setLocalScale(0.1, 0.07, 0.1); var dr = ball(0.01, mCandle, x + 0.03, y + 0.025 + hh * 0.7, z, par); dr.setLocalScale(0.02, 0.07, 0.02); cyl(0.003, 0.025, mDark2, x, y + 0.04 + hh, z, par); var fl = ball(0.014, mFlame, x, y + 0.075 + hh, z, par); fl.setLocalScale(0.026, 0.06, 0.026); }
      function coffin(k, x, z) { var g = pvt(x, 0, z, roots[k], 0); var hx = 0.56;
        rbox(0.5, 0.5, 0.9, mCl, 0, 0.45, 0.45, g, false); rbox(0.78, 0.5, 0.95, mCl, 0, 0.45, -0.42, g, false); var ts = rbox(0.78, 0.5, 0.4, mCl, 0, 0.45, 0.05, g, false); ts.setLocalEulerAngles(0, 22, 0);
        rbox(0.64, 0.07, 1.0, mWood, 0, 0.73, -0.45, g, false); var ln = rbox(0.5, 0.07, 1.0, mWood, 0, 0.73, 0.45, g, false); rbox(0.1, 0.02, 0.8, mBone, 0, 0.78, 0, g, false); rbox(0.34, 0.02, 0.1, mBone, 0, 0.78, -0.3, g, false);
        [[-0.35, -0.85], [0.35, -0.85], [-0.22, 0.85], [0.22, 0.85]].forEach(function (q) { ball(0.045, mRustM, q[0], 0.7, q[1], g); }); [[-0.3, -0.3], [0.3, -0.3]].forEach(function (q) { cyl(0.02, 0.1, mRustM, q[0], 0.08, q[1], g); });
        sol(k, x - 0.4, x + 0.4, z - 1.0, z + 1.0); }
      function wallBox(k, x, z, len, ry, h) { var tr = Math.abs(Math.sin(ry * Math.PI / 180)) > 0.5; sol(k, x - (tr ? 0.2 : len / 2), x + (tr ? 0.2 : len / 2), z - (tr ? len / 2 : 0.2), z + (tr ? len / 2 : 0.2)); bookRow(k, x, z, len, ry, h); }
      var mHair = mat({ color: 0x120a06, gloss: 0.3 }), mPorc = mat({ color: 0xcfc4b0, gloss: 0.5 }), mLip = mat({ color: 0x5a0808, gloss: 0.3 }), mHole = mat({ color: 0x000000, gloss: 0 });
      function doll(k, x, y, z) { var g = pvt(x, y, z, roots[k], rr() * 360); g.setLocalEulerAngles((rr() - 0.5) * 24, rr() * 360, (rr() - 0.5) * 18);
        prim('cone', mFab2, 0, 0.1, 0, 0.17, 0.2, 0.17, g, false); cyl(0.035, 0.1, mFab2, 0, 0.24, 0, g); [-1, 1].forEach(function (sg) { var a = cyl(0.014, 0.15, mPorc, sg * 0.055, 0.24, 0.02, g); a.setLocalEulerAngles(30, 0, sg * 20); });
        ball(0.062, mPorc, 0, 0.33, 0, g); var hr = ball(0.066, mHair, 0, 0.345, -0.012, g); hr.setLocalScale(0.135, 0.12, 0.13); ball(0.011, mHole, -0.024, 0.335, 0.056, g); ball(0.011, mHole, 0.024, 0.335, 0.056, g); var mo = ball(0.01, mLip, 0, 0.305, 0.058, g); mo.setLocalScale(0.03, 0.012, 0.01); }
      function doll_old(k, x, y, z) { var g = pvt(x, y, z, roots[k], rr() * 360); box(0.12, 0.2, 0.08, mFab2, 0, 0.1, 0, g, false); ball(0.07, mBone, 0, 0.27, 0, g); ball(0.012, M.mRed, -0.027, 0.28, 0.06, g); ball(0.012, M.mRed, 0.027, 0.28, 0.06, g); }
      var clocks = [];
      function clock(k, x, y, z, ry, spd) { var g = pvt(x, y, z, roots[k], ry); box(0.5, 0.5, 0.05, mBone, 0, 0, 0, g, false); var hp = pvt(0, 0, 0.04, g); box(0.025, 0.2, 0.01, mDark2, 0, 0.1, 0, hp, false); var hp2 = pvt(0, 0, 0.045, g); box(0.02, 0.14, 0.01, mDark2, 0, 0.07, 0, hp2, false); clocks.push({ a: hp, b: hp2, s: spd, p: rr() * 6 }); }
      updaters.push(function (dt) { clocks.forEach(function (c) { c.p += dt * c.s; c.a.setLocalEulerAngles(0, 0, -c.p * 57.3); c.b.setLocalEulerAngles(0, 0, -c.p * 57.3 / 12); }); });
      function dress(id, f) { var r = ROOMS_[id]; K = r.k; document.title = 'D-' + id; try { f(r, r.bx0, r.bx1, r.bz0, r.bz1, r.cx, r.cz); } catch (e) { (window.__NERR = window.__NERR || []).push(id + ':' + e.message); } }
      function mirrorWall(k, x, z, len, ry) { var g = pvt(x, 0, z, roots[k], ry); box(len, 2.3, 0.05, M.mMirr, 0, 1.25, 0, g, false); box(len + 0.1, 0.06, 0.08, mTrim, 0, 2.43, 0, g, false); }
      // ---- ground floor ----
      dress('K', function (r, x0, x1, z0, z1, cx, cz) { bx(0, 7.4, 0.9, 0.6, mCarc, cx, 0.45, z0 + 0.4, true); bx(0, 1.6, 0.8, 1.0, mWood, cx, 0.4, cz + 0.6, true); bx(0, 1.0, 1.9, 0.7, mFridge, x1 - 0.5, 0.95, z0 + 0.5, true); bx(0, 1.0, 0.9, 0.65, mStove, cx - 1.5, 0.45, z0 + 0.35, false); lt(0, cx, 2.3, cz, 8, 0.5, '#d8c8a0'); });
      dress('D', function (r, x0, x1, z0, z1, cx, cz) { table(0, cx, cz, 5, 1.5, 0.8); for (var i = 0; i < 6; i++) chair(0, cx - 2 + (i % 3) * 2, cz + (i < 3 ? -1.1 : 1.1), i < 3 ? 180 : 0); bx(0, 0.06, 0.8, 0.06, mIron2, cx, 2.5, cz, false); bx(0, 0.9, 0.08, 0.9, mBrassK, cx, 2.05, cz, false); lt(0, cx, 2.1, cz, 9, 0.7, '#ffb870', 'fire'); });
      dress('S', function (r, x0, x1, z0, z1, cx, cz) { bx(0, 2.4, 0.8, 0.9, mFab2, cx - 1.5, 0.4, z1 - 0.6, true); bx(0, 0.9, 0.8, 2.0, mFab2, x0 + 0.6, 0.4, cz, true); bx(0, 2.2, 1.3, 0.6, mStn, cx, 0.65, z0 + 0.4, true); bx(0, 1.4, 0.7, 0.1, M.mRed, cx, 0.5, z0 + 0.72, false); lt(0, cx, 0.8, z0 + 1.2, 7, 0.8, '#ff7a30', 'fire'); bx(0, 3, 0.02, 2.4, mFab2, cx, 0.02, cz, false); });
      dress('BE', function (r, x0, x1, z0, z1, cx, cz) { bed(0, x0 + 1.4, cz, 1.6); bx(0, 0.08, 1.2, 1.6, mWood, x0 + 0.1, 0.75, cz, false); lt(0, cx, 2.3, cz, 8, 0.4, '#ffb070'); });
      dress('BA', function (r, x0, x1, z0, z1, cx, cz) { bx(0, 1.8, 0.6, 0.8, mCan, x0 + 1.2, 0.3, z1 - 0.6, true); bx(0, 0.5, 0.85, 0.5, mCan, x1 - 0.4, 0.42, cz, true); lt(0, cx, 2.4, cz, 8, 0.5, '#cfe0c4', 'fire'); });
      dress('LI', function (r, x0, x1, z0, z1, cx, cz) { wallBox(0, cx, z0 + 0.25, 3.6, 0, 2.4); wallBox(0, x1 - 0.25, cz, 2.8, 90, 2.4); table(0, cx - 0.5, cz + 0.6, 1.5, 0.8, 0.75); lt(0, cx, 2.3, cz, 8, 0.5, '#d8b890'); });
      dress('ST', function (r, x0, x1, z0, z1, cx, cz) { table(0, cx, z0 + 1.0, 1.8, 0.8, 0.78); chair(0, cx, z0 + 1.8, 0); bx(0, 0.8, 1.2, 0.8, mIron2, x1 - 0.6, 0.6, z1 - 0.6, true); wallBox(0, x0 + 0.25, cz, 2.4, 90, 2.2); lt(0, cx, 2.3, cz, 8, 0.5, '#c8b890'); });
      dress('UT', function (r, x0, x1, z0, z1, cx, cz) { bx(0, 2.0, 1.8, 0.5, mRustM, cx + 1.5, 0.9, z1 - 0.4, true); bx(0, 0.8, 0.9, 0.8, mStn, x1 - 0.5, 0.45, cz - 0.5, true); lt(0, cx + 0.5, 2.3, cz, 8, 0.45, '#b0c0a0', 'fire'); });
      dress('CK', function (r, x0, x1, z0, z1, cx, cz) { for (var i = 0; i < 6; i++) { clock(0, x0 + 0.06, 1.6 + (i % 2) * 0.55, z0 + 0.8 + i * 0.6, 90, 0.5 + i * 0.7 * (i === 3 ? -1 : 1)); clock(0, x1 - 0.06, 1.7 - (i % 2) * 0.5, z0 + 0.8 + i * 0.6, -90, 0.3 + i * 0.4); } for (var j = 0; j < 4; j++) clock(0, x0 + 0.8 + j * 1.0, 1.9, z1 - 0.06, 180, 1.2 + j); bx(0, 0.7, 2.3, 0.45, mCl, cx, 1.15, z0 + 0.3, true); lt(0, cx, 2.3, cz, 8, 0.45, '#9ab0ff', 'fire'); });
      dress('DR', function (r, x0, x1, z0, z1, cx, cz) { for (var i = 0; i < 24; i++) { var q = bx(0, 0.14, 0.14, 0.14, mat({ color: [0x9a3a2a, 0x3a5a9a, 0x9a8a2a][i % 3], gloss: 0.3 }), x0 + 0.5 + rr() * (x1 - x0 - 1), 0.07, z0 + 0.5 + rr() * (z1 - z0 - 1), false, rr() * 90); } for (var d = 0; d < 9; d++) doll(0, x0 + 0.5 + d * 0.38, 1.18, z1 - 0.3); bx(0, 3, 1.1, 0.4, mCl, cx, 0.55, z1 - 0.3, true); lt(0, cx, 2.3, cz, 8, 0.4, '#ffa080', 'fire'); });
      dress('WS', function (r, x0, x1, z0, z1, cx, cz) { bx(0, 2.6, 0.9, 0.8, mWood, cx - 0.5, 0.45, z0 + 0.5, true); bx(0, 0.8, 0.8, 0.8, mRustM, x1 - 0.6, 0.4, cz, true); lt(0, cx, 2.3, cz, 8, 0.45, '#c8b890', 'fire'); });
      dress('HALL', function (r, x0, x1, z0, z1, cx, cz) { bx(0, 0.7, 2.3, 0.45, mCl, x0 + 0.6, 1.15, z1 - 0.5, true); bx(0, 3.5, 0.02, 2.5, mFab2, cx, 0.02, z1 - 1.8, false); bx(0, 0.06, 6, 0.06, mIron2, cx, 6.2, cz, false); bx(0, 1.3, 0.1, 1.3, mBrassK, cx, 3.3, cz, false); lt(0, cx, 2.3, cz, 14, 0.9, '#9ab0e0'); lt(0, cx, 2.6, cz + 5.5, 10, 0.6, '#ffb870', 'fire'); });
      // ---- first floor ----
      dress('DO', function (r, x0, x1, z0, z1, cx, cz) { for (var s = 0; s < 3; s++) { bx(1, 3.4, 0.08, 0.4, mCl, cx - 1.5 + s * 1.5, 0.8 + s * 0.6, z0 + 0.3, false); for (var d = 0; d < 7; d++) doll(1, x0 + 0.5 + d * 0.5, 0.82 + s * 0.6, z0 + 0.3); } lt(1, cx, 2.3, cz, 8, 0.35, '#ff8060', 'fire'); });
      dress('CH', function (r, x0, x1, z0, z1, cx, cz) { for (var i = 0; i < 12; i++) { var a = i / 12 * Math.PI * 2; chair(1, cx + Math.cos(a) * 1.7, cz + Math.sin(a) * 1.7, -a * 57.3 - 90); } lt(1, cx, 2.3, cz, 8, 0.45, '#c8b8a0', 'fire'); });
      dress('MI', function (r, x0, x1, z0, z1, cx, cz) { mirrorWall(1, x0 + 0.1, cz, 4, 90); mirrorWall(1, x1 - 0.1, cz, 4, -90); mirrorWall(1, cx, z0 + 0.1, 3, 0); lt(1, cx, 2.3, cz, 8, 0.45, '#a0b0ff', 'fire'); });
      dress('NU', function (r, x0, x1, z0, z1, cx, cz) { bx(1, 1.3, 0.9, 0.7, mWood, cx, 0.45, z0 + 0.7, true); lt(1, cx, 2.3, cz, 8, 0.4, '#ffb080'); });
      dress('GU', function (r, x0, x1, z0, z1, cx, cz) { bed(1, x1 - 1.2, cz, 1.5); lt(1, cx, 2.3, cz, 8, 0.4, '#ffb070'); });
      dress('AT', function (r, x0, x1, z0, z1, cx, cz) { for (var i = 0; i < 6; i++) bx(1, 0.8, 0.6, 0.6, mCl, x0 + 0.7 + (i % 3) * 1.1, 0.3 + (i > 2 ? 0.6 : 0), z0 + 0.7 + (i > 2 ? 0.1 : 0), true); lt(1, cx, 2.3, cz, 8, 0.35, '#c8a870', 'fire'); });
      dress('OB', function (r, x0, x1, z0, z1, cx, cz) { bx(1, 0.15, 1.8, 0.15, mBrassK, cx, 0.9, cz, true, 20); bx(1, 0.08, 0.08, 2.0, mBrassK, cx, 1.8, cz, false, 20).setLocalEulerAngles(-35, 20, 0); lt(1, cx, 2.3, cz, 8, 0.35, '#8aa0e0'); });
      dress('DH', function (r, x0, x1, z0, z1, cx, cz) { var hx = cx, hz = z1 - 1.3; bx(1, 2.6, 1.9, 1.1, mStn, hx, 0.95, hz, true); [0, 1].forEach(function (f) { [0, 1].forEach(function (c) { bx(1, 1.1, 0.8, 0.05, mFab2, hx - 0.6 + c * 1.2, 0.35 + f * 0.9, hz + 0.57, false); lt(1, hx - 0.6 + c * 1.2, 0.5 + f * 0.9, hz + 0.3, 1.8, 0.35, '#ffb050', 'fire'); }); }); bx(1, 2.6, 0.3, 0.1, mCl, hx, 2.1, hz, false); lt(1, cx, 2.3, cz - 1, 8, 0.4, '#e0b080'); });
      dress('MH', function (r, x0, x1, z0, z1, cx, cz) { mirrorWall(1, x0 + 0.1, cz, 4, 90); mirrorWall(1, x1 - 0.1, cz, 4, -90); lt(1, cx, 2.3, cz, 8, 0.5, '#a0b0ff', 'fire'); });
      dress('HG', function (r, x0, x1, z0, z1, cx, cz) { for (var i = 0; i < 9; i++) { var hx = x0 + 0.8 + (i % 3) * 1.5, hz = z0 + 0.8 + Math.floor(i / 3) * 1.5; bx(1, 0.02, 1.6, 0.02, mDark2, hx, 2.1, hz, false); bx(1, 0.3, 0.7, 0.22, mDark2, hx, 1.0 + rr() * 0.3, hz, false); } lt(1, cx, 2.3, cz, 8, 0.4, '#a06060', 'fire'); });
      // ---- second floor ----
      dress('UD', function (r, x0, x1, z0, z1, cx, cz) { bx(2, 2.0, 0.07, 1.0, mWood, cx, 2.3, cz, false); [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) { bx(2, 0.07, 0.6, 0.07, mWood, cx + q[0] * 0.9, 2.6, cz + q[1] * 0.4, false); }); for (var i = 0; i < 4; i++) { var g = pvt(cx - 1.2 + i * 0.8, 2.45, cz + 1.0, roots[2], 0); g.setLocalEulerAngles(180, 0, 0); box(0.42, 0.04, 0.42, mWood, 0, 0, 0, g, false); box(0.42, 0.5, 0.04, mWood, 0, 0.27, 0.19, g, false); } bx(2, 0.15, 0.15, 0.15, mBrassK, cx, 0.12, cz, false); lt(2, cx, 0.5, cz, 7, 0.5, '#e0a060', 'fire'); lt(2, cx + 1.5, 2.3, cz, 7, 0.3, '#a0a0ff'); });
      dress('BT', function (r, x0, x1, z0, z1, cx, cz) { bx(2, 1.4, 1.4, 1.4, mBrassK, cx, 1.9, cz, false); bx(2, 0.06, 1.4, 0.06, mDark2, cx, 1.4, cz, false); lt(2, cx, 2.3, cz, 8, 0.4, '#d0b060', 'fire'); });
      dress('SV', function (r, x0, x1, z0, z1, cx, cz) { bx(2, 1.0, 0.4, 2.0, mFab2, x0 + 0.6, 0.2, cz, true); lt(2, cx, 2.3, cz, 6, 0.35, '#c0a080'); });
      dress('SG', function (r, x0, x1, z0, z1, cx, cz) { for (var i = 0; i < 4; i++) bx(2, 0.6, 0.6, 0.6, mCl, x0 + 0.5 + (i % 2) * 0.8, 0.3, z0 + 0.6 + Math.floor(i / 2) * 1.5, true); lt(2, cx, 2.3, cz, 6, 0.3, '#c0a080', 'fire'); });
      dress('BR2', function (r, x0, x1, z0, z1, cx, cz) { for (var i = 0; i < 3; i++) bx(2, 0.5, 1.6, 0.5, mIron2, x0 + 0.4 + i * 0.5, 0.8, z1 - 0.4, true); lt(2, cx, 2.3, cz, 6, 0.3, '#b0b8a0'); });
      dress('SE', function (r, x0, x1, z0, z1, cx, cz) { mirrorWall(2, x0 + 0.1, cz, 3, 90); bx(2, 1.6, 0.9, 0.9, mCl, cx + 0.3, 0.45, cz, true); lt(2, cx, 2.0, cz, 6, 0.5, '#ff4030', 'fire'); });
      dress('LD', function (r, x0, x1, z0, z1, cx, cz) { for (var i = 0; i < 8; i++) { var ex = x0 + 0.9 + i * 1.2; bx(2, 0.95, 2.1, 0.08, mDark2, ex, 1.05, z0 + 0.12, false); bx(2, 0.06, 0.06, 0.06, mBrassK, ex + 0.3, 1.0, z0 + 0.2, false); bx(2, 0.95, 2.1, 0.08, mDark2, ex + 0.5, 1.05, z1 - 0.12, false); } lt(2, cx - 3, 2.3, cz, 6, 0.4, '#c0a080', 'fire'); lt(2, cx + 3, 2.3, cz, 6, 0.4, '#c0a080', 'fire'); });
      // ---- roof ----
      dress('ROOF', function (r, x0, x1, z0, z1, cx, cz) { bx(3, 1.4, 4.2, 1.4, mStn, x1 - 1.5, 2.1, z0 + 1.5, true); bx(3, 0.1, 1.4, 0.1, mIron2, x0 + 1.4, 1.6, z1 - 1.4, false); bx(3, 0.06, 3.2, 0.06, mIron2, x0 + 1.4, 1.8, z1 - 1.4, false); lt(3, cx, 3.0, cz, 18, 1.1, '#7a98e0'); lt(3, cx + 3, 1.5, cz + 2, 8, 0.5, '#8aa0e8'); });
      // ---- basement ----
      dress('b_boil', function (r, x0, x1, z0, z1, cx, cz) { var g = cyl(0.8, 2.2, mRustM, cx, 1.1, cz - 0.5, roots[-1]); sol(-1, cx - 0.85, cx + 0.85, cz - 1.35, cz + 0.35); [[-0.7, 2.6], [0.7, 2.4]].forEach(function (p) { cyl(0.07, 3, M.mIron2 || mIron2, cx + p[0], 1.5, cz - 1.2, roots[-1]); }); lt(-1, cx, 2.3, cz, 8, 0.35, '#c0b090', 'fire'); });
      dress('b_stor', function (r, x0, x1, z0, z1, cx, cz) { for (var i = 0; i < 5; i++) { cyl(0.35, 0.9, mRustM, x0 + 0.7 + i * 0.7, 0.45, z1 - 0.6, roots[-1]); } sol(-1, x0 + 0.3, x0 + 4.0, z1 - 1.0, z1 - 0.2); bookRow(-1, x0 + 0.25, cz, 2.5, 90, 2.0); lt(-1, cx, 2.3, cz, 8, 0.35, '#b0b8a0', 'fire'); });
      dress('b_rit', function (r, x0, x1, z0, z1, cx, cz) { cyl(2.0, 0.02, M.mRed, cx, 0.015, cz, roots[-1]); for (var i = 0; i < 8; i++) { var a = i / 8 * 6.2832, qx = cx + Math.cos(a) * 2.3, qz = cz + Math.sin(a) * 2.3; candle(roots[-1], qx, 0, qz); lt(-1, qx, 0.5, qz, 3.2, 0.5, '#ff8a30', 'fire'); } bx(-1, 1.4, 0.9, 0.7, mStn, cx, 0.45, cz, true); NEWH_PUZ.altar = { x: cx, z: cz }; });
      dress('b_crypt', function (r, x0, x1, z0, z1, cx, cz) { for (var i = 0; i < 6; i++) coffin(-1, x0 + 1.0 + (i % 3) * 1.8, z0 + 1.4 + Math.floor(i / 3) * 2.8); lt(-1, cx, 2.3, cz, 9, 0.4, '#8090c0', 'fire'); });
      dress('b_wine', function (r, x0, x1, z0, z1, cx, cz) { bookRow(-1, x0 + 0.25, cz, 4, 90, 2.2); bookRow(-1, x1 - 0.25, cz, 4, -90, 2.2); sol(-1, x0, x0 + 0.5, cz - 2, cz + 2); sol(-1, x1 - 0.5, x1, cz - 2, cz + 2); lt(-1, cx, 2.3, cz, 8, 0.35, '#c09060', 'fire'); });
      dress('b_ice', function (r, x0, x1, z0, z1, cx, cz) { for (var i = 0; i < 6; i++) bx(-1, 0.9, 0.9, 0.9, mat({ color: 0x9ac0d8, gloss: 0.8, emissive: 0x203040 }), x0 + 0.7 + (i % 3) * 1.0, 0.45, z0 + 0.8 + Math.floor(i / 3) * 1.0, true); lt(-1, cx, 2.3, cz, 8, 0.45, '#9ac8ff', 'fire'); });
      dress('b_tun', function (r, x0, x1, z0, z1, cx, cz) { for (var h = x0 + 3; h < x1; h += 6) lt(-1, h, 2.3, cz, 6, 0.4, '#a0a890', 'fire'); });
      dress('b_sa', function (r, x0, x1, z0, z1, cx, cz) { lt(-1, cx + 0.5, 2.3, z1 - 1, 6, 0.4, '#a0a890', 'fire'); }); dress('b_sb', function (r, x0, x1, z0, z1, cx, cz) { lt(-1, cx, 2.3, z1 - 1, 6, 0.4, '#a0a890', 'fire'); });
      // atrium: dim shafts of light at every level so the void reads from top to bottom
      [0, 1, 2].forEach(function (k) { var e = lt(k, 14, 2.2, 12, 11, 0.55, '#7a96e0'); e.__always = true; });
      var e3 = lt(3, 14, 3.5, 12, 14, 0.9, '#7a96e0'); e3.__always = true;
      // ---- locks: real doors + gate + fuse box ----
      function lockDoor(name, label, k, hx, hz, w, rot, hingeSide, lock) {
        var g = pvt(hx, 0, hz, roots[k], rot);
        var it = door(name, label, w, 2.0, 0.07, mWoodDoor, 0, 1.05, 0, hingeSide, 'v', g, 'knob-top'); it.lv = k; it.lock = lock; return it;
      }
      // basement door at the service room (ground, v edge x=8,z=23) needs the cellar key
      var colC = { x0: 7.88, x1: 8.12, z0: 22.35, z1: 23.65, lv: 0 }; houseCol.push(colC);
      var dC = lockDoor('doorCellar', 'باب غرفة الساعات (مقفل)', 0, 8, 23.65, 1.3, 90, 'left', { need: 'key_cellar', msg: 'الباب مقفل. تحتاج مفتاحاً، ابحث في الطابق الأول', okMsg: 'انفتح الباب', fn: function () { var i = houseCol.indexOf(colC); if (i >= 0) houseCol.splice(i, 1); dC.label = 'باب غرفة الساعات'; } });
      var colC2 = { x0: 10.35, x1: 11.65, z0: 17.88, z1: 18.12, lv: 0 }; houseCol.push(colC2);
      var dC2 = lockDoor('doorClock', 'باب غرفة الساعات (مقفل)', 0, 10.35, 18, 1.3, 0, 'left', { need: 'key_cellar', msg: 'الباب مقفل. تحتاج مفتاحاً، ابحث في الطابق الأول', okMsg: 'انفتح الباب', fn: function () { var i = houseCol.indexOf(colC2); if (i >= 0) houseCol.splice(i, 1); dC2.label = 'باب غرفة الساعات'; } });
      // iron gate between storage and ritual chamber (basement, v edge x=18,z=23): opens with the fuse box
      var colG = { x0: 17.88, x1: 18.12, z0: 22.35, z1: 23.65, lv: -1 }; houseCol.push(colG);
      var dG = lockDoor('gate', 'بوابة حديدية مقفلة', -1, 18, 23.65, 1.3, 90, 'left', { need: '__power', msg: 'البوابة بلا تيار، ابحث عن صندوق الفيوزات', fn: null });
      // fuse box in the boiler room
      var fb = ROOMS_['b_boil'], fg = pvt(fb.bx0 + 0.08, 0, fb.cz + 0.4, roots[-1], 90);
      var dF = door('fuseBox', 'صندوق الفيوزات: فارغ', 0.5, 0.7, 0.05, mIron2, 0, 1.4, 0, 'left', 'v', fg, 'knob-top'); dF.lv = -1;
      dF.lock = { need: 'fuse', consume: 1, msg: 'صندوق الفيوزات فارغ. تحتاج فيوزاً', okMsg: 'عاد التيار، فُتحت البوابة الحديدية', fn: function () { NEWH_INV.fuse = 0; NEWH.hud(); dF.label = 'صندوق الفيوزات'; var i = houseCol.indexOf(colG); if (i >= 0) houseCol.splice(i, 1); dG.lock = null; dG.open = true; dG.label = 'البوابة الحديدية'; } };
      // roof gate at the foot of the last stair (level 2): needs the roof key
      var colR = { x0: 7.9, x1: 10.1, z0: 15.95, z1: 16.3, lv: 2 }; houseCol.push(colR);
      var dR = lockDoor('roofGate', 'بوابة السطح مقفلة', 2, 8.1, 16.12, 1.8, 0, 'left', { need: 'key_roof', msg: 'بوابة السطح مقفلة. المفتاح عند المذبح في القبو', okMsg: 'انفتحت بوابة السطح', fn: function () { var i = houseCol.indexOf(colR); if (i >= 0) houseCol.splice(i, 1); dR.label = 'بوابة السطح'; } });
      // lights per room (not the always-on atrium shafts)
      Object.keys(ROOMS_).forEach(function (id) { var r = ROOMS_[id], arr = []; (function walk(e) { if (e.light && !e.__always) { var p = e.getPosition(); if (p.x > r.bx0 && p.x < r.bx1 && p.z > r.bz0 && p.z < r.bz1 && Math.abs(p.y - 3 * r.k - 1.5) < 2.3) arr.push(e); } e.children.forEach(walk); })(roots[r.k]); r.lights = arr; arr.forEach(function (l) { l.enabled = false; }); });
      var order = ['HALL', 'K', 'D', 'S', 'BE', 'BA', 'LI', 'ST', 'UT', 'CK', 'DR', 'WS', 'DO', 'CH', 'MI', 'NU', 'GU', 'AT', 'OB', 'DH', 'MH', 'HG', 'UD', 'BT', 'SV', 'SG', 'BR2', 'SE', 'LD', 'ROOF', 'b_sa', 'b_boil', 'b_stor', 'b_rit', 'b_crypt', 'b_wine', 'b_ice', 'b_tun'];
      NEWH_OPTS = order.map(function (id) { return '<option value="' + id + '">' + ROOMS_[id].label + '</option>'; }).join('') + '<option value="mansion">القصر من الخارج</option>';
      // ---- puzzle items ----
      NEWH.hud = function(){ var d = document.getElementById('hh_inv'); if (!d) { d = document.createElement('div'); d.id = 'hh_inv'; d.style.cssText = 'position:fixed;left:10px;top:34px;font:600 14px Tahoma,Arial;color:#ffd890;text-shadow:0 1px 5px #000;z-index:20;pointer-events:none'; document.body.appendChild(d); } var L = { key_cellar: 'مفتاح القبو', fuse: 'فيوز', key_roof: 'مفتاح السطح' }; d.textContent = Object.keys(NEWH_INV).filter(function (k) { return NEWH_INV[k]; }).map(function (k) { return '🗝 ' + (L[k] || k); }).join('  '); };
      NEWH.place = function () {
        var rr2 = rnd(4242), p;
        function spot(id, r) { var q = ROOMS_[id]; return freeSpot(q.bx0 + 0.7, q.bx1 - 0.7, q.bz0 + 0.7, q.bz1 - 0.7, r || 0.14, q.k, rr2); }
        p = spot('DO'); mkItem('key', 'key_cellar', 'مفتاح القبو', p.x, p.z, 1);
        p = spot('CK'); mkItem('fuse', 'fuse', 'فيوز', p.x, p.z, 0);
        mkItem('key', 'key_roof', 'مفتاح السطح', NEWH_PUZ.altar.x + 1.3, NEWH_PUZ.altar.z, -1);
        [['DR', 'ball', 'الكرة الحمراء', 0], ['NU', 'ted', 'الدبدوب', 1], ['LI', 'book', 'كتاب', 0], ['HG', 'ball2', 'كرة صغيرة', 1], ['b_stor', 'bottle', 'زجاجة', -1], ['SG', 'block', 'مكعب', 2]].forEach(function (a) { var q = spot(a[0]); mkItem(a[1], a[1], a[2], q.x, q.z, a[3]); });
        placeWardrobe('BE', 0, 'خزانة غرفة النوم'); placeWardrobe('ST', 0, 'خزانة المكتب'); placeWardrobe('NU', 1, 'خزانة الحضانة'); placeWardrobe('GU', 1, 'خزانة الضيوف'); placeWardrobe('SV', 2, 'خزانة الخدم');
        [['WS', 0], ['b_stor', -1], ['AT', 1]].forEach(function (a) { var q = spot(a[0], 0.4); mkPush('crate', 'صندوق', q.x, q.z, 0.6, 0.6, 0.55, a[1], null); });
      };
    })();

    window.__TV.on = false; window.__TV.was = false; window.__TV.node = new pc.Entity(); window.__TV.node.setPosition(1000, 0, 1000);
    NEWH.gname = function (p) { var k = Math.max(-1, Math.min(3, Math.floor((p.y + 0.5) / 3))), best = 'atr' + k; Object.keys(ROOMS).forEach(function (id) { var r = ROOMS[id]; if (r.k === k && p.x > r.bx0 && p.x < r.bx1 && p.z > r.bz0 && p.z < r.bz1 && r.style !== 'hall') best = id; }); return best; };
    curRoot = world; curCol = houseCol; curWorld = 'house';

    // ---------- player ----------
    var cam = new pc.Entity('cam'); cam.addComponent('camera', { clearColor: new pc.Color(0.01, 0.01, 0.012), fov: 70, nearClip: 0.05, farClip: 40, toneMapping: pc.TONEMAP_ACES });
    app.root.addChild(cam);
    var torch = new pc.Entity(); torch.addComponent('light', { type: 'spot', color: css('#fff0d0'), intensity: CFG.torch, range: 14, innerConeAngle: 14, outerConeAngle: 36, falloffMode: pc.LIGHTFALLOFF_INVERSESQUARED, castShadows: true, shadowResolution: 1024, shadowBias: 0.03, normalOffsetBias: 0.03, shadowType: pc.SHADOW_PCF3_32F || undefined });
    torch.setLocalPosition(0.1, -0.1, 0); cam.addChild(torch); torch.setLocalEulerAngles(90, 0, 0); var torchFill = new pc.Entity(); torchFill.addComponent('light', { type: 'omni', color: css('#ffe2b0'), intensity: 0.9, range: 5, castShadows: false }); torchFill.setLocalPosition(0, 0.1, -0.5); torch.addChild(torchFill); torchFill.setLocalEulerAngles(-90, 0, 0);
    var st = { x: 14, z: 17, yaw: 0, pitch: -0.05, y: 0, lvl: 0 }, keys = {}, joy = { x: 0, y: 0 }, R = 0.22;
    function collide() {
      if (hidden) return;
      for (var i = 0; i < activeCol.length; i++) { var c = activeCol[i]; if (c.lv !== 'A' && (c.lv || 0) !== (st.lvl || 0)) continue;
        var nx = Math.max(c.x0, Math.min(st.x, c.x1)), nz = Math.max(c.z0, Math.min(st.z, c.z1)), dx = st.x - nx, dz = st.z - nz, d2 = dx * dx + dz * dz;
        if (d2 < R * R) { if (d2 > 1e-8) { var d = Math.sqrt(d2), k = (R - d) / d; st.x += dx * k; st.z += dz * k; } else { st.z = c.z0 - R; } } }
    }
    var HOUSE_SPAWN = { x: 14, z: 17, yaw: 0 }, MANSION_SPAWN = { x: 6.0, z: 31, yaw: 0 };
    var UP_SPAWN = { x: -6, z: 8.8, yaw: -Math.PI / 2, lvl: 1 }, LIVING_SPAWN = { x: 0.2, z: 6.9, yaw: 0 };
    function setMode(m) {
      var rm = ROOMS[m], real = m === 'mansion' ? 'mansion' : 'house'; if (m === 'upstairs') rm = { spawn: UP_SPAWN };
      mode = real; world.enabled = (real === 'house'); mroot.enabled = (real === 'mansion'); activeCol = real === 'mansion' ? mansionCol : houseCol;
      var sp = m === 'mansion' ? MANSION_SPAWN : (rm ? rm.spawn : (m === 'living' ? LIVING_SPAWN : HOUSE_SPAWN)); st.x = sp.x; st.z = sp.z; st.yaw = sp.yaw; st.pitch = -0.05; st.lvl = sp.lvl || 0; st.y = st.lvl * 3;
      if (real === 'mansion') { app.scene.ambientLight = MANSION_AMB; app.scene.fog.type = pc.FOG_EXP2; app.scene.fog.color = new pc.Color(0.039, 0.055, 0.094); app.scene.fog.density = 0.016; cam.camera.farClip = 300; cam.camera.clearColor = new pc.Color(0.02, 0.03, 0.055); }
      else { app.scene.ambientLight = new pc.Color(0.04, 0.043, 0.055); app.scene.fog.type = pc.FOG_NONE; cam.camera.farClip = 160; cam.camera.clearColor = new pc.Color(0.01, 0.01, 0.012); }
      var b = document.getElementById('hh_mode'); if (b) b.value = m;
    }
    window.HH_setMode = setMode;
    // ---------- input ----------
    var cv = app.graphicsDevice.canvas, ui = document.createElement('div');
    ui.style.cssText = 'position:fixed;inset:0;pointer-events:none;font-family:Tahoma,Arial,sans-serif;color:#ffe9b0;z-index:10;user-select:none;-webkit-user-select:none';
    ui.innerHTML = '<div id="hh_lab" style="position:absolute;left:0;right:0;top:55%;text-align:center;font-size:18px;text-shadow:0 1px 6px #000"></div>' +
      '<div style="position:absolute;left:0;right:0;top:8px;text-align:center;font-size:13px;opacity:.7;text-shadow:0 1px 4px #000">WASD + الفأرة (اضغط للتحكم) · E فتح · F الكشاف · أو عصا اللمس</div>' +
      '<div style="position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px;border-radius:50%;background:rgba(255,255,255,.5)"></div>' +
      '<div id="hh_stick" style="position:absolute;left:18px;bottom:20px;width:120px;height:120px;border-radius:50%;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.05);display:none;pointer-events:auto;touch-action:none"><i id="hh_knob" style="position:absolute;left:40px;top:40px;width:40px;height:40px;border-radius:50%;background:rgba(255,255,255,.3)"></i></div>' +
      ' <select id="hh_mode" style="position:absolute;right:12px;top:30px;padding:8px 10px;border-radius:8px;border:1px solid rgba(255,230,170,.5);background:rgba(0,0,0,.6);color:#ffe9b0;font-size:14px;pointer-events:auto"><option value="house">الردهة الكبرى</option>' + NEWH_OPTS + '</select><button id="hh_act" style="position:absolute;right:22px;bottom:36px;width:84px;height:84px;border-radius:50%;border:2px solid rgba(255,230,170,.7);background:rgba(120,30,20,.35);color:#fff;font-size:15px;display:none;pointer-events:auto">فتح</button>';
    document.body.appendChild(ui);
    var lab = ui.querySelector('#hh_lab'), stick = ui.querySelector('#hh_stick'), knob = ui.querySelector('#hh_knob'), act = ui.querySelector('#hh_act');
    ui.querySelector('#hh_mode').addEventListener('change', function (e) { setMode(e.target.value); e.target.blur(); }); var mm = /[?&]mode=(\w+)/.exec(location.search); if (mm && (mm[1] === 'mansion' || mm[1] === 'upstairs' || mm[1] === 'living' || mm[1] === 'house' || ROOMS[mm[1]])) setMode(mm[1]); if (/[?&]preview=1/.test(location.search)) { (function loop() { setTimeout(function () { if (window.HH_DIE && !(window.__DEATH && window.__DEATH.on)) { st.x = 14; st.z = 12; st.yaw = 0; st.pitch = 0; st.lvl = 0; st.y = 0; window.HH_DIE(true); } setTimeout(loop, 1000); }, 3000); })(); }
    var at = /[?&]at=(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)(?:,(-?\d+))?/.exec(location.search); if (at) { st.x = +at[1]; st.z = +at[2]; st.yaw = +at[3]; if (at[4] !== undefined) { st.lvl = +at[4]; st.y = st.lvl * 3; } }
    if (/[?&]lit=1/.test(location.search)) { app.on('update', function () { app.scene.ambientLight = new pc.Color(0.6, 0.6, 0.65); }); }
    var touch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || (window.matchMedia && matchMedia('(pointer:coarse)').matches) || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || /[?&]touch=1/.test(location.search);
    var tb = document.createElement('button'); tb.id = 'hh_torch'; tb.textContent = 'الكشاف'; tb.style.cssText = 'position:absolute;right:30px;bottom:136px;width:68px;height:68px;border-radius:50%;border:2px solid rgba(255,230,170,.7);background:rgba(60,60,20,.4);color:#fff;font-size:13px;display:none;pointer-events:auto;touch-action:none'; ui.appendChild(tb);
    tb.addEventListener('touchstart', function (e) { e.preventDefault(); torch.enabled = !torch.enabled; }, { passive: false }); tb.addEventListener('click', function () { torch.enabled = !torch.enabled; });
    if (touch) { stick.style.display = 'block'; act.style.display = 'block'; tb.style.display = 'block'; app.graphicsDevice.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 1.25); (function walk(e) { if (e.light && e.light.castShadows) e.light.shadowResolution = 512; e.children.forEach(walk); })(app.root); }


    function tpos(tg) { var lv3 = (st.lvl || 0) * 3, p, rt;
      if (tg.kind === 'door') { p = tg.it.node.getPosition(); rt = tg.it.node.right; var hw = tg.it.hw || 0; return new pc.Vec3(p.x + rt.x * hw, lv3 + 1.2, p.z + rt.z * hw); }
      if (tg.kind === 'hide') return new pc.Vec3(tg.it.cx, lv3 + 1.0, tg.it.cz);
      if (tg.kind === 'push') return new pc.Vec3(tg.it.x, lv3 + 0.7, tg.it.z);
      if (tg.kind === 'pick') { p = tg.it.node.getPosition(); return new pc.Vec3(p.x, p.y, p.z); }
      if (tg.kind === 'tv' && window.__TV) { p = window.__TV.node.getPosition(); return new pc.Vec3(p.x, p.y, p.z); }
      return null; }
    function tapHits(t) { try { return tapHits2(t); } catch (e) { window.__tapDbg = 'ERR ' + e.message; return false; } }
    function tapHits2(t) { var tg = target(); if (!tg || tg.kind === 'exit') { window.__tapDbg = 'notarget'; return false; } var wp = tpos(tg); if (!wp) return false; var inv = cam.getWorldTransform().clone().invert(), v = inv.transformPoint(wp), r = cv.getBoundingClientRect(), W2 = r.width || innerWidth, H = r.height || innerHeight; if (v.z >= -0.05) { window.__tapDbg = 'behind'; return false; } var tn = Math.tan(35 * Math.PI / 180), nx = v.x / (-v.z) / (tn * (W2 / H)), ny = v.y / (-v.z) / tn, sx = r.left + (nx * 0.5 + 0.5) * W2, sy = r.top + (0.5 - ny * 0.5) * H, dist = -v.z, f = (H / 2) / tn, rad = Math.min(260, Math.max(90, 0.7 / dist * f)); var dx = t.clientX - sx, dy = t.clientY - sy; window.__tapDbg = [Math.round(dx), Math.round(dy), Math.round(rad), tg.kind].join(','); return Math.hypot(dx, dy) <= rad; }
    function enableTouchUI() { if (touch && stick.style.display === 'block') return; touch = true; stick.style.display = 'block'; tb.style.display = 'block'; }
    window.addEventListener('touchstart', enableTouchUI, { passive: true });
    lab.style.pointerEvents = 'auto'; lab.addEventListener('touchstart', function (e) { e.preventDefault(); interact(); }, { passive: false }); lab.addEventListener('click', interact);
    (function () { var t0 = 0, sx = 0, sy = 0, mv = 0, tid = null;
      cv.addEventListener('touchstart', function (e) { var t = e.changedTouches[0]; tid = t.identifier; t0 = Date.now(); sx = t.clientX; sy = t.clientY; mv = 0; }, { passive: true });
      cv.addEventListener('touchmove', function (e) { var t = e.changedTouches[0]; mv = Math.max(mv, Math.hypot(t.clientX - sx, t.clientY - sy)); }, { passive: true });
      cv.addEventListener('touchend', function (e) { var t = e.changedTouches[0]; if (t.identifier === tid && Date.now() - t0 < 350 && mv < 12 && tapHits(t)) interact(); }, { passive: true }); })();

    // ---------- screen fit ----------
    (function () {
      var mt = document.querySelector('meta[name=viewport]') || document.head.appendChild(document.createElement('meta')); mt.name = 'viewport'; mt.content = 'width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover';
      var stl = document.createElement('style'); stl.textContent = 'html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;overscroll-behavior:none;background:#000;touch-action:none;-webkit-touch-callout:none}canvas{display:block;touch-action:none}'; document.head.appendChild(stl);
      app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW); app.setCanvasResolution(pc.RESOLUTION_AUTO);
      var hint = ui.children[1], modeSel = ui.querySelector('#hh_mode'), fsb = null;
      if (touch) { hint.style.display = 'none'; }
      if (touch) {
        fsb = document.createElement('button'); fsb.id = 'hh_fs'; fsb.textContent = 'ملء الشاشة'; fsb.style.cssText = 'position:absolute;pointer-events:auto;border-radius:8px;border:1px solid rgba(255,230,170,.5);background:rgba(0,0,0,.6);color:#ffe9b0;touch-action:none'; ui.appendChild(fsb);
        var fsOn = false, fsCss = null;
        function fsApply(on) {
          fsOn = on; fsb.textContent = on ? 'إنهاء الملء' : 'ملء الشاشة';
          if (on && !fsCss) { fsCss = document.createElement('style'); fsCss.textContent = 'html.hhfs,html.hhfs body{position:fixed!important;top:0;left:0;right:0;bottom:0;width:100%!important;height:100%!important;overflow:hidden!important}html.hhfs canvas{width:100%!important;height:100%!important}'; document.head.appendChild(fsCss); }
          document.documentElement.classList.toggle('hhfs', on);
          if (on) setTimeout(function () { try { window.scrollTo(0, 1); } catch (e) {} }, 300);
          setTimeout(fit, 60); setTimeout(fit, 400);
        }
        function fsToggle() {
          var d = document, el = d.documentElement, req = el.requestFullscreen || el.webkitRequestFullscreen;
          if (d.fullscreenElement || d.webkitFullscreenElement) { try { (d.exitFullscreen || d.webkitExitFullscreen).call(d); } catch (e) {} fsApply(false); return; }
          if (fsOn) { fsApply(false); return; }
          var ok = false;
          if (req) { try { var p = req.call(el); ok = true; if (p && p.then) { p.then(function () { fsApply(true); }, function () { fsApply(true); }); } else { fsApply(true); } } catch (e) { ok = false; } }
          if (!ok) fsApply(true);
        }
        var lastFs = 0;
        function fsFire(e) { if (e && e.cancelable) e.preventDefault(); var n = Date.now(); if (n - lastFs < 600) return; lastFs = n; fsToggle(); }
        fsb.addEventListener('touchend', fsFire, { passive: false });
        fsb.addEventListener('click', fsFire);
        document.addEventListener('fullscreenchange', fsCh); document.addEventListener('webkitfullscreenchange', fsCh);
        function fsCh() { var is = !!(document.fullscreenElement || document.webkitFullscreenElement); fsApply(is); }
      }
      function fit() {
        var w = window.innerWidth, h = window.innerHeight, asp = w / h, u = Math.max(0.8, Math.min(1.35, Math.min(w, h) / 390));
        var vf = asp >= 1 ? 72 : Math.min(100, 2 * Math.atan(Math.tan(35 * Math.PI / 180) / asp) * 180 / Math.PI);
        cam.camera.horizontalFov = false; cam.camera.fov = vf;
        var sa = 'env(safe-area-inset-', P = function (n, v) { return 'calc(' + v + 'px + ' + sa + n + ',0px))'; };
        var sz = Math.round(120 * u), ab = Math.round(84 * u), tbz = Math.round(68 * u), land = asp > 1;
        stick.style.width = stick.style.height = sz + 'px'; stick.style.left = P('left', 18 * u); stick.style.bottom = P('bottom', land ? 14 : 36 * u);
        knob.style.width = knob.style.height = Math.round(sz / 3) + 'px'; knob.style.left = knob.style.top = Math.round(sz / 3) + 'px';
        act.style.width = act.style.height = ab + 'px'; act.style.right = P('right', 20 * u); act.style.bottom = P('bottom', (land ? 14 : 36) * u); act.style.fontSize = Math.round(15 * u) + 'px';
        tb.style.width = tb.style.height = tbz + 'px'; tb.style.right = P('right', 28 * u); tb.style.bottom = 'calc(' + Math.round(((land ? 14 : 36) * u) + ab + 12) + 'px + env(safe-area-inset-bottom,0px))'; tb.style.fontSize = Math.round(13 * u) + 'px';
        modeSel.style.top = P('top', 10); modeSel.style.right = P('right', 10); modeSel.style.fontSize = Math.round(14 * u) + 'px'; modeSel.style.maxWidth = Math.round(w * 0.5) + 'px';
        if (fsb && fsb.style.position === 'absolute') { fsb.style.top = P('top', 10); fsb.style.left = P('left', 10); fsb.style.fontSize = Math.round(14 * u) + 'px'; fsb.style.padding = Math.round(10 * u) + 'px ' + Math.round(14 * u) + 'px'; }
        lab.style.fontSize = Math.round(18 * u) + 'px';
      }
      fit(); addEventListener('resize', fit); addEventListener('orientationchange', function () { setTimeout(fit, 200); }); setInterval(fit, 1500);
    })();

    // ---------- sound + scares ----------
    (function () {
      var ctx = null, master = null, noiseBuf = null, on = false;
      var banner = document.createElement('div'); banner.textContent = '🔊 المس الشاشة لتفعيل الصوت'; banner.style.cssText = 'position:absolute;left:50%;top:44%;transform:translateX(-50%);padding:10px 16px;border-radius:10px;background:rgba(0,0,0,.65);border:1px solid rgba(255,230,170,.5);font-size:16px;white-space:nowrap;pointer-events:none'; ui.appendChild(banner);
      function nz() { return noiseBuf; }
      function env(g, t, a, d, peak) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
      function pan() { var p = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (p) { p.pan.value = Math.random() * 1.6 - 0.8; p.connect(master); if (wet) p.connect(wet); return p; } return master; }
      function noise(dur, ftype, f1, f2, q, peak, a, dst) { var t = ctx.currentTime, src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true; var f = ctx.createBiquadFilter(); f.type = ftype; f.frequency.setValueAtTime(f1, t); if (f2) f.frequency.linearRampToValueAtTime(f2, t + dur); f.Q.value = q || 1; var g = ctx.createGain(); env(g, t, a || 0.01, dur, peak); src.connect(f); f.connect(g); g.connect(dst || master); src.start(t); src.stop(t + dur + a + 0.1); }
      function tone(type, f1, f2, dur, peak, a, dst, vib) { var t = ctx.currentTime, o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur); var g = ctx.createGain(); env(g, t, a || 0.01, dur, peak); o.connect(g); if (vib) { var l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = vib; lg.gain.value = f1 * 0.08; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + 0.2); } g.connect(dst || master); o.start(t); o.stop(t + dur + (a || 0.01) + 0.1); }
      var wet = null;
      function voice(f0, f1, dur, peak, F1, F2, dst, vibHz, a) { var t = ctx.currentTime, o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); var g = ctx.createGain(); env(g, t, a || 0.2, dur, peak);
        [F1, F2].forEach(function (F) { var bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = F; bp.Q.value = 7; o.connect(bp); bp.connect(g); });
        if (vibHz) { var l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = vibHz; lg.gain.value = f0 * 0.06; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + a + 0.3); }
        g.connect(dst || master); o.start(t); o.stop(t + dur + (a || 0.2) + 0.2); }
      var FX = {
        step: function () { tone('sine', 92, 46, 0.18, 0.3, 0.004, master); noise(0.05, 'lowpass', 240, 110, 0.7, 0.06, 0.003); if (Math.random() < 0.3) tone('sawtooth', 150 + Math.random() * 50, 100, 0.14, 0.01, 0.02, master, 14); },
        creak: function () { var d = pan(); var f = 55 + Math.random() * 40; tone('sawtooth', f, f * 1.5, 1.6, 0.07, 0.3, d, 6); tone('square', f * 2.01, f * 2.9, 1.4, 0.018, 0.3, d, 11); noise(1.5, 'bandpass', 380, 760, 22, 0.05, 0.3, d); },
        thump: function () { var d = pan(); tone('sine', 62, 24, 0.5, 0.8, 0.005, d); noise(0.25, 'lowpass', 180, 80, 1, 0.35, 0.005, d); },
        bang: function () { var d = pan(); noise(0.6, 'lowpass', 1200, 150, 0.8, 0.9, 0.003, d); tone('sine', 80, 24, 0.6, 0.7, 0.003, d); },
        whisper: function () { var d = pan(); for (var i = 0; i < 5; i++) (function (i) { setTimeout(function () { noise(0.7, 'bandpass', 800 + Math.random() * 500, 600, 9, 0.15, 0.25, d); noise(0.7, 'bandpass', 2000, 1500, 14, 0.05, 0.25, d); voice(120 + Math.random() * 20, 100, 0.6, 0.012, 600, 1100, d, 0, 0.25); }, i * (380 + Math.random() * 260)); })(i); },
        moan: function () { var d = pan(); voice(92, 58, 3.2, 0.11, 480, 880, d, 4.5, 0.8); voice(97, 61, 3.2, 0.07, 520, 960, d, 5.2, 0.9); },
        scream: function () { var d = pan(); voice(380, 1050, 1.3, 0.085, 850, 1650, d, 7.5, 0.05); voice(402, 1110, 1.3, 0.045, 900, 1750, d, 8.3, 0.05); noise(1.2, 'bandpass', 2400, 1800, 6, 0.03, 0.05, d); },
        cry: function () { var d = pan(); voice(560, 760, 0.8, 0.08, 900, 1900, d, 6.5, 0.1); setTimeout(function () { voice(520, 700, 0.9, 0.08, 900, 1900, d, 6.5, 0.1); }, 1100); setTimeout(function () { voice(500, 640, 1.1, 0.07, 900, 1900, d, 6, 0.1); }, 2300); },
        knock: function () { var d = pan(); [0, 340, 720].forEach(function (ms) { setTimeout(function () { tone('sine', 150, 55, 0.14, 0.65, 0.003, d); noise(0.08, 'lowpass', 500, 200, 1, 0.3, 0.002, d); }, ms); }); },
        scrape: function () { var d = pan(); noise(2.4, 'bandpass', 260, 1100, 7, 0.16, 0.6, d); tone('sawtooth', 48, 41, 2.4, 0.05, 0.6, d, 3); },
        stinger: function () { var d = pan(); voice(233, 233, 1.6, 0.1, 700, 1300, d, 9, 0.04); voice(247, 247, 1.6, 0.1, 700, 1300, d, 8, 0.04); voice(349, 330, 1.6, 0.06, 800, 1500, d, 10, 0.04); tone('sine', 44, 30, 1.8, 0.7, 0.02, master); noise(0.3, 'lowpass', 700, 120, 1, 0.4, 0.003, d); },
        heart: function () { tone('sine', 62, 38, 0.18, 0.55, 0.005, master); setTimeout(function () { tone('sine', 55, 34, 0.2, 0.45, 0.005, master); }, 230); }
      };
      window.HH_SFX = function (n) { if (on && FX[n]) try { FX[n](); } catch (e) {} };
      function start() {
        if (on) { if (ctx.state !== 'running') ctx.resume(); return; }
        var C = window.AudioContext || window.webkitAudioContext; if (!C) { banner.remove(); return; }
        ctx = new C(); if (ctx.state === 'suspended') ctx.resume();
        var comp = ctx.createDynamicsCompressor(); master = ctx.createGain(); master.gain.value = 0.9; master.connect(comp); comp.connect(ctx.destination); try { var cv2 = ctx.createConvolver(), RL = Math.floor(ctx.sampleRate * 2.8), ib = ctx.createBuffer(2, RL, ctx.sampleRate); for (var ch = 0; ch < 2; ch++) { var dd0 = ib.getChannelData(ch); for (var q = 0; q < RL; q++) dd0[q] = (Math.random() * 2 - 1) * Math.pow(1 - q / RL, 2.6); } cv2.buffer = ib; var wg0 = ctx.createGain(); wg0.gain.value = 0.55; cv2.connect(wg0); wg0.connect(comp); wet = cv2; var snd = ctx.createGain(); snd.gain.value = 0.2; master.connect(snd); snd.connect(cv2); } catch (e) {}
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); var d = noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        // drone
        var dg = ctx.createGain(); dg.gain.value = 0.16; var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160; dg.connect(lp); lp.connect(master);
        [[43, 'sine'], [43.7, 'sine'], [64.8, 'sawtooth'], [86.5, 'triangle']].forEach(function (p) { var o = ctx.createOscillator(); o.type = p[1]; o.frequency.value = p[0]; var g = ctx.createGain(); g.gain.value = p[1] === 'sawtooth' ? 0.25 : 0.6; o.connect(g); g.connect(dg); o.start(); });
        var lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 0.05; lfo.connect(lg); lg.connect(dg.gain); lfo.start();
        // wind
        var ws = ctx.createBufferSource(); ws.buffer = noiseBuf; ws.loop = true; var wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 380; wf.Q.value = 0.8; var wg = ctx.createGain(); wg.gain.value = 0.07; ws.connect(wf); wf.connect(wg); wg.connect(master); ws.start();
        var l2 = ctx.createOscillator(), l2g = ctx.createGain(); l2.frequency.value = 0.13; l2g.gain.value = 220; l2.connect(l2g); l2g.connect(wf.frequency); l2.start();
        var l3 = ctx.createOscillator(), l3g = ctx.createGain(); l3.frequency.value = 0.09; l3g.gain.value = 0.05; l3.connect(l3g); l3g.connect(wg.gain); l3.start();
        on = true; banner.remove(); FX.thump();
      }
      ['touchend', 'click', 'keydown', 'mousedown', 'pointerup'].forEach(function (ev) { addEventListener(ev, start, { passive: true }); });
      document.addEventListener('visibilitychange', function () { if (ctx && !document.hidden) ctx.resume(); });
      window.HH_AUDIO = function () { return { on: on, state: ctx && ctx.state }; };
      // figure that appears in the dark
      var fm = mat({ color: 0x020202, gloss: 0 }), em2 = mat({ color: 0xffffff, emissive: 0xffffff, gloss: 0 });
      var fig = pivotAt(0, 0, 0, world); prim('cylinder', fm, 0, 1.05, 0, 0.36, 0.8, 0.2, fig, false); [-1, 1].forEach(function (sg) { var a = cyl(0.035, 1.0, fm, sg * 0.25, 0.95, 0.05, fig); a.setLocalEulerAngles(0, 0, sg * -6); cyl(0.05, 0.62, fm, sg * 0.1, 0.31, 0, fig); }); var hd2 = ball(0.12, fm, 0, 1.6, 0, fig); hd2.setLocalScale(0.22, 0.32, 0.24); ball(0.018, em2, -0.05, 1.57, 0.12, fig); ball(0.018, em2, 0.05, 1.57, 0.12, fig); fig.enabled = false;
      // director
      var nextEv = 14, stepD = 0, lx = st.x, lz = st.z, flickT = 0, dark = 0, figT = 0, hb = 0;
      window.__scareMul = 1; window.HH_SCARE = function () { flickT = 1.2; };
      app.on('update', function (dt) {
        dt = Math.min(dt, 0.05);
        var dx = st.x - lx, dz = st.z - lz; lx = st.x; lz = st.z; var m = Math.hypot(dx, dz); if (m < 1) stepD += m; if (stepD > 0.75) { stepD = 0; if (window.HH_SFX) FX.step && window.HH_SFX('step'); }
        if (flickT > 0) { flickT -= dt; window.__scareMul = Math.random() < 0.5 ? 0.08 : 0.9; if (flickT <= 0) window.__scareMul = dark > 0 ? 0.04 : 1; }
        if (dark > 0) { dark -= dt; if (dark <= 0) { window.__scareMul = 1; window.HH_SFX('bang'); } }
        if (figT > 0) { figT -= dt; if (figT <= 0 || Math.hypot(fig.getPosition().x - st.x, fig.getPosition().z - st.z) < 2.2) { fig.enabled = false; figT = 0; } }
        if (!on || mode !== 'house' || window.__PV) return;
        if (window.__DM_EV_DELAY > 0) { window.__DM_EV_DELAY -= dt; nextEv = 2; return; }
        nextEv -= dt; if (nextEv > 0) return; nextEv = 9 + Math.random() * 16;
        var r = Math.random(), inHall = st.z > 7.9 && st.z < 9.7;
        if (r < 0.14) { window.HH_SFX('whisper'); }
        else if (r < 0.26) { window.HH_SFX('moan'); flickT = 0.8; }
        else if (r < 0.38) { window.HH_SFX('knock'); }
        else if (r < 0.48) { window.HH_SFX('scrape'); }
        else if (r < 0.58) { window.HH_SFX('creak'); }
        else if (r < 0.68) { window.HH_SFX('cry'); }
        else if (r < 0.78) { window.HH_SFX('scream'); flickT = 0.7; }
        else if (r < 0.9) { dark = 3 + Math.random() * 2; flickT = 0.9; window.HH_SFX('thump'); setTimeout(function () { window.HH_SFX('whisper'); }, 1800); }
        else { window.HH_SFX('stinger'); flickT = 1.4; if (inHall) { var fx = Math.max(-11, Math.min(11, st.x + (Math.random() < 0.5 ? -8 : 8))); fig.setPosition(fx, 0, 8.8); fig.lookAt(st.x, 0, st.z); fig.rotateLocal(0, 180, 0); fig.enabled = true; figT = 2.6; } }
      });
    })();
    var fpsN = 0, fpsT = 0; window.HH_FPS = 0; app.on('update', function (dt) { fpsN++; fpsT += dt; if (fpsT >= 1) { window.HH_FPS = fpsN / fpsT; fpsN = 0; fpsT = 0; } });
    addEventListener('keydown', function (e) { keys[e.code] = 1; if (e.code === 'KeyE') interact(); if (e.code === 'KeyF') torch.enabled = !torch.enabled; });
    addEventListener('keyup', function (e) { keys[e.code] = 0; });
    cv.addEventListener('click', function () { if (!touch && !window.__PV && cv.requestPointerLock) cv.requestPointerLock(); });
    addEventListener('mousemove', function (e) { if (document.pointerLockElement === cv) { st.yaw -= e.movementX * 0.0022; st.pitch = Math.max(-1.3, Math.min(1.3, st.pitch - e.movementY * 0.0022)); } });
    var stickId = null, lookId = null, lx0 = 0, ly0 = 0;
    stick.addEventListener('touchstart', function (e) { var t = e.changedTouches[0]; stickId = t.identifier; e.preventDefault(); }, { passive: false });
    cv.addEventListener('touchstart', function (e) { var t = e.changedTouches[0]; if (lookId === null) { lookId = t.identifier; lx0 = t.clientX; ly0 = t.clientY; } e.preventDefault(); }, { passive: false });
    addEventListener('touchmove', function (e) {
      for (var i = 0; i < e.changedTouches.length; i++) { var t = e.changedTouches[i];
        if (t.identifier === stickId) { var r = stick.getBoundingClientRect(), dx = (t.clientX - r.left - 60) / 50, dy = (t.clientY - r.top - 60) / 50, m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; } joy.x = dx; joy.y = dy; knob.style.left = 40 + dx * 40 + 'px'; knob.style.top = 40 + dy * 40 + 'px'; }
        else if (t.identifier === lookId) { st.yaw -= (t.clientX - lx0) * 0.005; st.pitch = Math.max(-1.3, Math.min(1.3, st.pitch - (t.clientY - ly0) * 0.005)); lx0 = t.clientX; ly0 = t.clientY; } }
    }, { passive: false });
    addEventListener('touchend', function (e) { for (var i = 0; i < e.changedTouches.length; i++) { var id = e.changedTouches[i].identifier; if (id === stickId) { stickId = null; joy.x = joy.y = 0; knob.style.left = knob.style.top = '40px'; } if (id === lookId) lookId = null; } });
    act.addEventListener('touchstart', function (e) { e.preventDefault(); interact(); }, { passive: false }); act.addEventListener('click', interact);
    // ---------- INTERACTIONS: contextual prompts, pick up / throw, push, hide ----------
    var items = [], hides = [], pushes = [], held = null, hidden = null, hideT = 0, stalker = null, stalkT = 0, hitCool = 0;
    var tgtNow = null;
    function lvAt(x, z, y) { return Math.round(y / 3); }
    function floorAt(x, z, lv) {
      for (var si = 0; si < STAIRS.length; si++) { var S = STAIRS[si], sl = S.y0 / 3; if (x > S.x0 && x < S.x1 && z > S.zt && z < S.zmax && (lv === sl || (lv === sl + 1 && z < S.zf))) return S.y0 + Math.max(0, Math.min(3, 3 * (S.zf - z) / (S.zf - S.zt))); }
      return lv * 3;
    }
    function hitsCol(x, z, r, lv, skip) {
      for (var i = 0; i < houseCol.length; i++) { var c = houseCol[i]; if (c === skip) continue; if (c.lv !== 'A' && (c.lv || 0) !== lv) continue;
        var nx = Math.max(c.x0, Math.min(x, c.x1)), nz = Math.max(c.z0, Math.min(z, c.z1)); if ((x - nx) * (x - nx) + (z - nz) * (z - nz) < r * r) return true; }
      return false;
    }
    function freeSpot(rx0, rx1, rz0, rz1, r, lv, rr) {
      for (var i = 0; i < 600; i++) { var x = rx0 + rr() * (rx1 - rx0), z = rz0 + rr() * (rz1 - rz0); if (!hitsCol(x, z, r + 0.25, lv)) return { x: x, z: z }; }
      return { x: (rx0 + rx1) / 2, z: (rz0 + rz1) / 2 };
    }
    var mBallR = mat({ color: 0xb01c14, gloss: 0.6 }), mBallS = mat({ color: 0xe8e0d0, gloss: 0.4 }), mTedI = mat({ color: 0x7a5a3a, gloss: 0.05 }), mBookI = [mat({ color: 0x6a2a22, gloss: 0.2 }), mat({ color: 0x2a4a3a, gloss: 0.2 }), mat({ color: 0x3a3a62, gloss: 0.2 })], mCrate = std(aged(91, '#6a5036', { rust: 0, dark: 1.1 }), { rough: 0.9 }), mGlass = mat({ color: 0x3a5a3a, gloss: 0.8, alpha: 0.9 });
    function mkItem(kind, name, label, x, z, lv) {
      var y0 = lv * 3, g = pivotAt(x, y0 + 0.2, z, world), r = 0.12, bounce = 0.5, it;
      if (kind === 'ball') { r = 0.14; bounce = 0.78; ball(0.14, mBallR, 0, 0, 0, g); box(0.285, 0.03, 0.285, mBallS, 0, 0, 0, g, false).setLocalScale(0.286, 0.03, 0.286); }
      else if (kind === 'ball2') { r = 0.11; bounce = 0.7; ball(0.11, mBallS, 0, 0, 0, g); }
      else if (kind === 'bottle') { r = 0.07; bounce = 0.25; cyl(0.035, 0.2, mGlass, 0, 0, 0, g); cyl(0.014, 0.08, mGlass, 0, 0.14, 0, g); }
      else if (kind === 'book') { r = 0.12; bounce = 0.1; box(0.19, 0.04, 0.26, mBookI[Math.floor(Math.random() * 3)], 0, 0, 0, g, false); }
      else if (kind === 'ted') { r = 0.14; bounce = 0.2; box(0.2, 0.22, 0.14, mTedI, 0, 0, 0, g, false); ball(0.1, mTedI, 0, 0.2, 0, g); ball(0.04, mTedI, -0.08, 0.28, 0, g); ball(0.04, mTedI, 0.08, 0.28, 0, g); }
      else if (kind === 'key') { r = 0.08; bounce = 0.2; box(0.05, 0.02, 0.2, mat({ color: 0xc8a030, metal: 0.9, gloss: 0.7, emissive: 0x302000 }), 0, 0, 0, g, false); ball(0.05, mat({ color: 0xc8a030, metal: 0.9, gloss: 0.7, emissive: 0x302000 }), 0, 0, 0.12, g); }
      else if (kind === 'fuse') { r = 0.08; bounce = 0.2; cyl(0.03, 0.14, mat({ color: 0xd8d8d0, gloss: 0.5, emissive: 0x202020 }), 0, 0, 0, g); }
      else if (kind === 'block') { r = 0.1; bounce = 0.3; box(0.14, 0.14, 0.14, mBookI[Math.floor(Math.random() * 3)], 0, 0, 0, g, false); }
      it = { kind: kind, name: name, label: label, node: g, r: r, bounce: bounce, v: new pc.Vec3(), lv: lv, held: false, rest: false, y: y0 + r };
      g.setPosition(x, it.y, z); items.push(it); return it;
    }
    function pickUp(it) { held = it; it.held = true; it.rest = false; if (window.HH_SFX) window.HH_SFX('step'); }
    function release(it, speed, up) {
      var fx = -Math.sin(st.yaw) * Math.cos(st.pitch), fy = Math.sin(st.pitch), fz = -Math.cos(st.yaw) * Math.cos(st.pitch);
      it.v.set(fx * speed, fy * speed + up, fz * speed); it.held = false; it.rest = false; held = null; it.lv = lvAt(0, 0, st.y); if (window.HH_SFX) window.HH_SFX('step');
    }
    function stepItem(it, dt) {
      if (it.held) {
        var fx = -Math.sin(st.yaw), fz = -Math.cos(st.yaw), cp = cam.getPosition();
        it.node.setPosition(st.x + fx * 0.65 + Math.cos(st.yaw) * 0.22, cp.y - 0.38, st.z + fz * 0.65 - Math.sin(st.yaw) * 0.22); it.y = it.node.getPosition().y; it.lv = lvAt(0, 0, st.y); return;
      }
      if (it.rest) return;
      var p = it.node.getPosition(), x = p.x, y = p.y, z = p.z, v = it.v, hit = 0;
      v.y -= 9.8 * dt; x += v.x * dt; y += v.y * dt; z += v.z * dt;
      var fl = floorAt(x, z, it.lv) + it.r; if (y < fl) { y = fl; if (v.y < -1.2) hit = Math.max(hit, -v.y); v.y = -v.y * it.bounce; if (Math.abs(v.y) < 0.6) v.y = 0; var k = Math.max(0, 1 - 3.2 * dt); v.x *= k; v.z *= k; }
      for (var i = 0; i < houseCol.length; i++) {
        var c = houseCol[i]; if (c.lv !== 'A' && (c.lv || 0) !== it.lv) continue; if (c.item === it) continue;
        var nx = Math.max(c.x0, Math.min(x, c.x1)), nz = Math.max(c.z0, Math.min(z, c.z1)), dx = x - nx, dz = z - nz, d2 = dx * dx + dz * dz;
        if (d2 < it.r * it.r) { var d = Math.sqrt(d2) || 1e-4; if (d2 < 1e-8) { dx = 0; dz = -1; d = 1; } var ux = dx / d, uz = dz / d; x += ux * (it.r - d); z += uz * (it.r - d); var vn = v.x * ux + v.z * uz; if (vn < 0) { v.x -= (1 + it.bounce) * vn * ux; v.z -= (1 + it.bounce) * vn * uz; hit = Math.max(hit, -vn); } }
      }
      it.node.setPosition(x, y, z); it.y = y; it.lv = lvAt(x, z, y - it.r);
      if (it.kind === 'ball' || it.kind === 'ball2') { var sp = Math.hypot(v.x, v.z); if (sp > 0.05) it.node.rotate(v.z * dt * 160, 0, -v.x * dt * 160); }
      if (hit > 2 && hitCool <= 0 && window.HH_SFX) { window.HH_SFX(hit > 5 ? 'thump' : 'step'); hitCool = 0.25; }
      if (Math.abs(v.x) < 0.04 && Math.abs(v.z) < 0.04 && Math.abs(v.y) < 0.05 && y <= fl + 0.01) { v.set(0, 0, 0); it.rest = true; }
    }
    // pushable objects (crates, chairs): hold a collider that moves with them
    function mkPush(name, label, x, z, w, d, h, lv, m, kind) {
      var g = pivotAt(x, lv * 3, z, world);
      if (kind === 'chair') { box(0.42, 0.04, 0.42, mWood, 0, 0.45, 0, g); box(0.42, 0.5, 0.04, mWood, 0, 0.72, 0.19, g); [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]].forEach(function (q) { box(0.04, 0.45, 0.04, mWood, q[0], 0.22, q[1], g, false); }); w = d = 0.46; h = 0.95; }
      else box(w, h, d, m || mCrate, 0, h / 2, 0, g);
      var col = { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, lv: lv };
      houseCol.push(col); var o = { name: name, label: label, node: g, w: w, d: d, h: h, lv: lv, col: col, x: x, z: z, tx: x, tz: z, moving: 0 }; pushes.push(o); return o;
    }
    function tryPush(o) {
      var dx = o.x - st.x, dz = o.z - st.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
      if (Math.abs(ux) > Math.abs(uz)) { ux = ux > 0 ? 1 : -1; uz = 0; } else { uz = uz > 0 ? 1 : -1; ux = 0; }
      var nx = o.x + ux * 0.7, nz = o.z + uz * 0.7, hw = o.w / 2, hd = o.d / 2, ok = true;
      for (var i = 0; i < houseCol.length; i++) { var c = houseCol[i]; if (c === o.col) continue; if (c.lv !== 'A' && (c.lv || 0) !== o.lv) continue;
        if (nx + hw > c.x0 && nx - hw < c.x1 && nz + hd > c.z0 && nz - hd < c.z1) { ok = false; break; } }
      if (ok) { o.tx = nx; o.tz = nz; o.moving = 0.35; if (window.HH_SFX) window.HH_SFX('creak'); }
      else { o.shake = 0.25; if (window.HH_SFX) window.HH_SFX('thump'); }
    }
    // hiding places
    var mWard = std(aged(93, '#3a2a20', { rust: 0, dark: 1.3 }), { rough: 0.8 });
    function mkWardrobe(name, x, z, face, lv) {
      var fvx = face === 'E' ? 1 : face === 'W' ? -1 : 0, fvz = face === 'S' ? 1 : face === 'N' ? -1 : 0, ry = face === 'S' ? 0 : face === 'N' ? 180 : face === 'E' ? 90 : -90;
      var g = pivotAt(x, lv * 3, z, world); g.setLocalEulerAngles(0, ry, 0); var w = 1.2, d = 0.6, h = 2.1;
      box(w, 0.05, d, mWard, 0, 0.025, 0, g, false); box(w, 0.05, d, mWard, 0, h - 0.025, 0, g); box(0.05, h, d, mWard, -w / 2 + 0.025, h / 2, 0, g); box(0.05, h, d, mWard, w / 2 - 0.025, h / 2, 0, g); box(w, h, 0.04, mWard, 0, h / 2, -d / 2 + 0.02, g);
      var dl = pivotAt(-w / 2, 0, d / 2 - 0.02, g), dr = pivotAt(w / 2, 0, d / 2 - 0.02, g);
      box(w / 2 - 0.01, h - 0.08, 0.035, mWard, w / 4, h / 2, 0, dl); box(w / 2 - 0.01, h - 0.08, 0.035, mWard, -w / 4, h / 2, 0, dr);
      box(0.03, 0.25, 0.03, mHandle, w / 2 - 0.06, 1.05, 0.04, dl, false); box(0.03, 0.25, 0.03, mHandle, -w / 2 + 0.06, 1.05, 0.04, dr, false);
      rbox(w + 0.12, 0.1, d + 0.1, mWard, 0, h + 0.05, 0, g, false); rbox(w + 0.04, 0.05, d + 0.04, mWard, 0, h - 0.02, 0, g, false); [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) { cyl(0.035, 0.1, mWard, q[0] * (w / 2 - 0.05), -0.04, q[1] * (d / 2 - 0.05), g); }); [-1, 1].forEach(function (sg) { rbox(w / 2 - 0.18, h - 0.4, 0.02, mWard, sg * w / 4, h / 2, d / 2 + 0.02, g, false); ball(0.022, mHandle, sg * 0.07, 1.05, d / 2 + 0.05, g); });
      var hw = (face === 'E' || face === 'W') ? d / 2 : w / 2, hd = (face === 'E' || face === 'W') ? w / 2 : d / 2;
      houseCol.push({ x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd, lv: lv });
      var yaw = Math.atan2(-fvx, -fvz);
      var hs = { name: name, label: 'الخزانة', x: x + fvx * 0.9, z: z + fvz * 0.9, r: 1.25, lv: lv, inX: x, inZ: z, camY: 1.4, yaw: yaw, outX: x + fvx * 0.95, outZ: z + fvz * 0.95, doors: [dl, dr], slit: [0.42, 0.58], cx: x, cz: z };
      hides.push(hs); return hs;
    }
    function mkHideSpot(name, label, x, z, inX, inZ, camY, yaw, outX, outZ, lv, slit) {
      var hs = { name: name, label: label, x: x, z: z, r: 1.1, lv: lv, inX: inX, inZ: inZ, camY: camY, yaw: yaw, outX: outX, outZ: outZ, doors: null, slit: slit || [0.52, 0.58], cx: inX, cz: inZ }; hides.push(hs); return hs;
    }
    // overlay shown while hiding
    var hov = document.createElement('div'); hov.style.cssText = 'position:absolute;inset:0;display:none;pointer-events:none;background:linear-gradient(#000 0%,#000 42%,rgba(0,0,0,.0) 42%,rgba(0,0,0,.0) 58%,#000 58%,#000 100%)'; ui.insertBefore(hov, ui.firstChild);
    var stalk = (function () { var fm = mat({ color: 0x020202, gloss: 0 }), em = mat({ color: 0xffffff, emissive: 0xffffff, gloss: 0 }), f = pivotAt(0, 0, 0, world); box(0.46, 0.8, 0.24, fm, 0, 1.05, 0, f, false); box(0.11, 0.9, 0.11, fm, -0.3, 1.0, 0, f, false); box(0.11, 0.9, 0.11, fm, 0.3, 1.0, 0, f, false); box(0.16, 0.7, 0.16, fm, -0.12, 0.35, 0, f, false); box(0.16, 0.7, 0.16, fm, 0.12, 0.35, 0, f, false); ball(0.15, fm, 0, 1.62, 0, f); ball(0.022, em, -0.06, 1.65, 0.13, f); ball(0.022, em, 0.06, 1.65, 0.13, f); f.enabled = false; return f; })();
    function enterHide(hs) {
      hidden = hs; hideT = 0; stalkT = 0; held && release(held, 0.6, 0); st.x = hs.inX; st.z = hs.inZ; st.yaw = hs.yaw; st.pitch = 0; hov.style.display = 'block';
      hov.style.background = 'linear-gradient(#000 0%,#000 ' + hs.slit[0] * 100 + '%,rgba(0,0,0,0) ' + hs.slit[0] * 100 + '%,rgba(0,0,0,0) ' + hs.slit[1] * 100 + '%,#000 ' + hs.slit[1] * 100 + '%,#000 100%)';
      if (window.HH_SFX) window.HH_SFX('creak');
    }
    function leaveHide() { var hs = hidden; hidden = null; hov.style.display = 'none'; st.x = hs.outX; st.z = hs.outZ; stalk.enabled = false; if (window.HH_SFX) window.HH_SFX('creak'); }
    // choose what the player is aimed at
    function doorNearest() {
      var best = null, bd = 1.7, fx = -Math.sin(st.yaw), fz = -Math.cos(st.yaw);
      inter.forEach(function (it) { if (it.w !== mode || (it.lv || 0) !== (st.lvl || 0)) return; var p = it.node.getPosition(); var dx = p.x - st.x, dz = p.z - st.z, d = Math.hypot(dx, dz); if (d < bd && (dx * fx + dz * fz) / (d || 1) > 0.45) { bd = d; best = it; } });
      return best ? { it: best, d: bd } : null;
    }
    function losClear(x0, z0, x1, z1, lv) {
      var dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz); if (L < 0.4) return true; var k = (L - 0.2) / L; x1 = x0 + dx * k; z1 = z0 + dz * k; dx = x1 - x0; dz = z1 - z0;
      for (var i = 0; i < houseCol.length; i++) {
        var c = houseCol[i]; if (c.lv !== 'A' && (c.lv || 0) !== lv) continue; if (Math.min(c.x1 - c.x0, c.z1 - c.z0) >= 0.3) continue;
        var t0 = 0, t1 = 1, ok = true;
        [[-dx, x0 - c.x0], [dx, c.x1 - x0], [-dz, z0 - c.z0], [dz, c.z1 - z0]].forEach(function (e) { if (!ok) return; var p = e[0], q = e[1]; if (Math.abs(p) < 1e-9) { if (q < 0) ok = false; } else { var r = q / p; if (p < 0) { if (r > t1) ok = false; else if (r > t0) t0 = r; } else { if (r < t0) ok = false; else if (r < t1) t1 = r; } } });
        if (ok && t0 <= t1) return false;
      }
      return true;
    }
    function target() {
      if (mode !== 'house' && mode !== 'mansion') return null;
      if (hidden) return { kind: 'exit', verb: 'خروج', label: 'الخروج من ' + hidden.label };
      var best = null, bs = 1e9, fx = -Math.sin(st.yaw), fz = -Math.cos(st.yaw), cy = 1.6 + st.y, lvl = st.lvl || 0;
      function cand(score, t, px, pz) { if (score < bs && (px === undefined || losClear(st.x, st.z, px, pz, lvl))) { bs = score; best = t; } }
      // doors: nearest only, tight range, must be roughly in front
      var tv0 = window.__TV, tvNear = false; if (mode === 'house' && tv0 && lvl === 0) { var q = tv0.node.getPosition(); tvNear = Math.hypot(q.x - st.x, q.z - st.z) < 1.9 && st.pitch > -0.3; }
      inter.forEach(function (it) {
        if (it.w !== mode || (it.lv || 0) !== lvl) return; var p = it.node.getPosition(); if (tvNear && p.y < 0.9) return; var rt = it.node.right, hw = it.hw || 0, dx = p.x + rt.x * hw - st.x, dz = p.z + rt.z * hw - st.z, d = Math.hypot(dx, dz), c = (dx * fx + dz * fz) / (d || 1);
        if (d < 1.5 && c > 0.6) cand(d + (1 - c) * 0.8, { kind: 'door', it: it, verb: it.open ? 'إغلاق' : 'فتح', label: (it.open ? 'إغلاق: ' : 'فتح: ') + it.label }, p.x + rt.x * hw, p.z + rt.z * hw);
      });
      if (mode !== 'house') return best;
      var tv = window.__TV; if (tv && lvl === 0) { var tp = tv.node.getPosition(), tdx = tp.x - st.x, tdz = tp.z - st.z, td = Math.hypot(tdx, tdz), tc = (tdx * fx + tdz * fz) / (td || 1); if (td < 1.9 && tc > 0.5) cand(td - 0.8 + (1 - tc) * 0.8, { kind: 'tv', verb: tv.on ? 'إطفاء' : 'تشغيل', label: (tv.on ? 'إطفاء' : 'تشغيل') + ': التلفاز' }, tp.x, tp.z); }
      if (!held) items.forEach(function (it) {
        if (it.held || (it.lv || 0) !== lvl) return; var p = it.node.getPosition(), dx = p.x - st.x, dz = p.z - st.z, d = Math.hypot(dx, dz), c = (dx * fx + dz * fz) / (d || 1);
        if (d < 1.2 && d > 0.01 && c > 0.6 && p.y < cy + 0.4) cand(d - 0.25 + (1 - c) * 0.8, { kind: 'pick', it: it, verb: 'التقاط', label: 'التقاط: ' + it.label }, p.x, p.z); });
      pushes.forEach(function (o) {
        if (o.lv !== lvl) return; var dx = o.x - st.x, dz = o.z - st.z, dl = Math.hypot(dx, dz), d = dl - Math.max(o.w, o.d) / 2, c = (dx * fx + dz * fz) / (dl || 1);
        if (d < 0.8 && c > 0.7) cand(d + (1 - c) * 0.8, { kind: 'push', it: o, verb: 'تحريك', label: 'تحريك: ' + o.label }, o.x, o.z); });
      hides.forEach(function (h) {
        if (h.lv !== lvl) return; var dx = h.cx - st.x, dz = h.cz - st.z, d = Math.hypot(h.x - st.x, h.z - st.z), dc = Math.hypot(dx, dz), c = (dx * fx + dz * fz) / (dc || 1);
        if (d < Math.min(h.r, 1.2) && c > 0.45) cand(d + (1 - c) * 0.8, { kind: 'hide', it: h, verb: 'اختباء', label: 'الاختباء: ' + h.label }, h.cx, h.cz); });
      return best;
    }
    function interact() {
      if (window.__DEATH && window.__DEATH.on) return;
      var t = shownT || target(); if (!t) return; if (t.kind !== 'exit' && !hidden) { var fresh = target(); if (!fresh || tkey(fresh) !== tkey(t)) { t = fresh; if (!t) return; } }
      if (t.kind === 'door') { var it = t.it; if (it.lock) { var LK = it.lock; if (!NEWH_INV[LK.need]) { NEWH.toast(LK.msg); if (window.HH_SFX) window.HH_SFX('thump'); return; } it.lock = null; if (LK.fn) LK.fn(); if (LK.okMsg) NEWH.toast(LK.okMsg); } if (window.HH_SFX) window.HH_SFX('creak'); it.open = !it.open; if (it.col) { var ci = houseCol.indexOf(it.col); if (it.open) { if (ci >= 0) houseCol.splice(ci, 1); } else if (Math.hypot(st.x - it.cc.x, st.z - it.cc.z) < 1.0) { it.open = true; NEWH.toast('ابتعد عن الباب'); } else if (ci < 0) houseCol.push(it.col); } if (it.open && it.enter) setTimeout(function () { it.open = false; it.t = 0; setMode(it.enter); }, 900); }
      else if (t.kind === 'pick') { if (t.it.kind === 'key' || t.it.kind === 'fuse') { NEWH_INV[t.it.name] = 1; t.it.node.enabled = false; var ix = items.indexOf(t.it); if (ix >= 0) items.splice(ix, 1); NEWH.hud(); NEWH.toast('حصلت على: ' + t.it.label); } else pickUp(t.it); } else if (t.kind === 'tv') { window.__TV.on = !window.__TV.on; } else if (t.kind === 'push') tryPush(t.it); else if (t.kind === 'hide') enterHide(t.it); else if (t.kind === 'exit') leaveHide();
    }
    function throwHeld() { if (held) release(held, 7.5, 1.4); }
    function dropHeld() { if (held) release(held, 1.0, 0); }
    // extra on-screen buttons (touch) next to the main one
    var tbtn = document.createElement('button'), dbtn = document.createElement('button');
    [[tbtn, 'رمي', 'hh_throw'], [dbtn, 'وضع', 'hh_drop']].forEach(function (a) { a[0].id = a[2]; a[0].textContent = a[1]; a[0].style.cssText = 'position:absolute;border-radius:50%;border:2px solid rgba(255,230,170,.7);background:rgba(20,60,90,.45);color:#fff;display:none;pointer-events:auto;touch-action:none'; ui.appendChild(a[0]); });
    tbtn.addEventListener('touchstart', function (e) { e.preventDefault(); throwHeld(); }, { passive: false }); tbtn.addEventListener('click', throwHeld);
    dbtn.addEventListener('touchstart', function (e) { e.preventDefault(); dropHeld(); }, { passive: false }); dbtn.addEventListener('click', dropHeld);
    addEventListener('keydown', function (e) { if (e.code === 'KeyG') throwHeld(); if (e.code === 'KeyQ') dropHeld(); });
    cv.addEventListener('mousedown', function () { if (document.pointerLockElement === cv && held) throwHeld(); });
    function fit2() {
      var w = window.innerWidth, h = window.innerHeight, u = Math.max(0.8, Math.min(1.35, Math.min(w, h) / 390)), land = w > h, ab = Math.round(84 * u), sm = Math.round(62 * u), bt = (land ? 14 : 36) * u, sa = 'env(safe-area-inset-';
      tbtn.style.width = tbtn.style.height = dbtn.style.width = dbtn.style.height = sm + 'px'; tbtn.style.fontSize = dbtn.style.fontSize = Math.round(13 * u) + 'px';
      tbtn.style.right = 'calc(' + Math.round(20 * u + ab + 12) + 'px + ' + sa + 'right,0px))'; tbtn.style.bottom = 'calc(' + Math.round(bt + (ab - sm) / 2) + 'px + ' + sa + 'bottom,0px))';
      dbtn.style.right = 'calc(' + Math.round(20 * u + ab + 12) + 'px + ' + sa + 'right,0px))'; dbtn.style.bottom = 'calc(' + Math.round(bt + ab / 2 + sm + 14) + 'px + ' + sa + 'bottom,0px))';
    }
    fit2(); addEventListener('resize', fit2); setInterval(fit2, 1500);
    var shownT = null, pendT = null, pendTime = 0;
    function tkey(t) { return t ? t.kind + ':' + (t.it && (t.it.name || t.it.label) || '') : ''; }
    function stableTarget(dt) {
      var raw = target();
      if (tkey(raw) === tkey(shownT)) { shownT = raw; pendT = null; pendTime = 0; return shownT; }
      if (!shownT) { shownT = raw; pendT = null; return shownT; }
      if (tkey(raw) !== tkey(pendT)) { pendT = raw; pendTime = 0; } else pendTime += dt;
      if (pendTime >= 0.25) { shownT = raw; pendT = null; pendTime = 0; }
      return shownT;
    }
    function updatePrompt(dt) {
      var t = stableTarget(dt); tgtNow = t;
      lab.textContent = t ? (touch ? t.label : '[E] ' + t.label) : (held ? (touch ? '' : '[G] رمي  ·  [Q] وضع') : '');
      if (touch) { act.style.display = t ? 'block' : 'none'; if (t) act.textContent = t.verb; tbtn.style.display = dbtn.style.display = held ? 'block' : 'none'; }
    }
    // physics + hide logic each frame
    app.on('update', function (dt) {
      dt = Math.min(dt, 0.05); hitCool -= dt; if (mode !== 'house') return;
      items.forEach(function (it) { stepItem(it, dt); });
      pushes.forEach(function (o) {
        if (o.moving > 0) { o.moving -= dt; var k = Math.min(1, dt * 9); o.x += (o.tx - o.x) * k; o.z += (o.tz - o.z) * k; if (o.moving <= 0) { o.x = o.tx; o.z = o.tz; } }
        var sh = o.shake > 0 ? (o.shake -= dt, Math.sin(o.shake * 90) * 0.02) : 0; o.node.setPosition(o.x + sh, o.lv * 3, o.z);
        o.col.x0 = o.x - o.w / 2; o.col.x1 = o.x + o.w / 2; o.col.z0 = o.z - o.d / 2; o.col.z1 = o.z + o.d / 2;
      });
      hides.forEach(function (h) { if (h.doors) { var a = (hidden === h ? 14 : 0), cur = h.doors[0].getLocalEulerAngles().y; h.doors[0].setLocalEulerAngles(0, cur + (a - cur) * Math.min(1, dt * 6), 0); h.doors[1].setLocalEulerAngles(0, -(cur + (a - cur) * Math.min(1, dt * 6)), 0); } });
      if (hidden) {
        hideT += dt; st.x = hidden.inX; st.z = hidden.inZ;
        if (Math.floor(hideT * 1.1) !== Math.floor((hideT - dt) * 1.1) && window.HH_SFX) window.HH_SFX('heart');
        if (hideT > 6 && !stalkT) { stalkT = 0.001; stalk.enabled = true; }
        if (stalkT > 0) {
          stalkT += dt; var fx = -Math.sin(hidden.yaw), fz = -Math.cos(hidden.yaw), sx = Math.cos(hidden.yaw), sz = -Math.sin(hidden.yaw), s = (stalkT / 7) * 2 - 1;
          stalk.setPosition(hidden.inX + fx * 2.4 + sx * s * 1.8, hidden.lv * 3, hidden.inZ + fz * 2.4 + sz * s * 1.8); stalk.lookAt(hidden.inX, hidden.lv * 3, hidden.inZ); stalk.rotateLocal(0, 180, 0);
          if (stalkT > 7) { stalkT = 0; stalk.enabled = false; hideT = -1000; if (/[?&]autodie=1/.test(location.search) && Math.random() < 0.5 && window.HH_DIE) window.HH_DIE(); else if (window.HH_SFX) window.HH_SFX('whisper'); }
        }
      }
    });
    function rectHits(x0, x1, z0, z1, lv) {
      for (var i = 0; i < houseCol.length; i++) { var c = houseCol[i]; if (c.lv !== 'A' && (c.lv || 0) !== lv) continue; if (x1 > c.x0 && x0 < c.x1 && z1 > c.z0 && z0 < c.z1) return true; }
      var dz = (NEWH && NEWH.DZ) || []; for (var j = 0; j < dz.length; j++) { var q = dz[j]; if (q.k === lv && x1 > q.x0 && x0 < q.x1 && z1 > q.z0 && z0 < q.z1) return true; }
      var LN = (NEWH && NEWH.LANES) || []; for (var m = 0; m < LN.length; m++) { var L = LN[m], cs = NEWH.CS; if ((L.lv === lv || L.lv + 1 === lv) && x1 > L.c * cs - 0.3 && x0 < L.c * cs + cs + 0.3 && z1 > L.rA * cs - 2 && z0 < (L.rB + 1) * cs + 2) return true; }
      return false;
    }
    function placeWardrobe(key, lv, name) {
      var r = ROOMS[key]; if (!r) return null; var hw = r.W / 2, hd = r.D / 2, cands = [];
      for (var t = -hw + 0.9; t <= hw - 0.9; t += 0.3) { cands.push([r.cx + t, r.cz + hd - 0.32, 'N', 1.25, 0.64]); cands.push([r.cx + t, r.cz - hd + 0.32, 'S', 1.25, 0.64]); }
      for (var u = -hd + 0.9; u <= hd - 0.9; u += 0.3) { cands.push([r.cx + hw - 0.32, r.cz + u, 'W', 0.64, 1.25]); cands.push([r.cx - hw + 0.32, r.cz + u, 'E', 0.64, 1.25]); }
      for (var i = 0; i < cands.length; i++) { var c = cands[i]; var fv = c[2] === 'N' ? [0, -1] : c[2] === 'S' ? [0, 1] : c[2] === 'W' ? [-1, 0] : [1, 0];
        if (rectHits(c[0] - c[3] / 2, c[0] + c[3] / 2, c[1] - c[4] / 2, c[1] + c[4] / 2, lv)) continue;
        if (rectHits(c[0] + fv[0] * 0.9 - 0.35, c[0] + fv[0] * 0.9 + 0.35, c[1] + fv[1] * 0.9 - 0.35, c[1] + fv[1] * 0.9 + 0.35, lv)) continue;
        return mkWardrobe(name, c[0], c[1], c[2], lv); }
      return null;
    }
    document.title = 'HH newh3'; NEWH.place(); NEWH.hud(); document.title = 'HH placed';
    var WALK1 = null;
    function inWalk1(x, z) {
      if (!WALK1) { WALK1 = [{ x0: -12, x1: STAIR.x1, z0: 7.9, z1: 9.7 }, { x0: STAIR.x0, x1: STAIR.x1, z0: 9.6, z1: STAIR.zmax }]; Object.keys(ROOMS).forEach(function (k) { if (k.indexOf('up_') === 0) { var r = ROOMS[k]; WALK1.push({ x0: r.cx - r.W / 2, x1: r.cx + r.W / 2, z0: 9.6, z1: r.cz + r.D / 2 }); } }); }
      for (var i = 0; i < WALK1.length; i++) { var w = WALK1[i]; if (x > w.x0 && x < w.x1 && z > w.z0 && z < w.z1) return true; } return false;
    }
    function clampUp(px, pz) {
      if (inWalk1(st.x, st.z)) return;
      if (inWalk1(st.x, pz)) st.z = pz; else if (inWalk1(px, st.z)) st.x = px; else if (inWalk1(px, pz)) { st.x = px; st.z = pz; }
    }
    // ---------- loop ----------
    app.on('update', function (dt) {
      dt = Math.min(dt, 0.05); T += dt;
      var fwd = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joy.y, str = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + joy.x;
      if ((window.__DEATH && window.__DEATH.on) || window.__PV || (window.DM && window.DM.dead)) { fwd = 0; str = 0; }
      if (keys.ArrowLeft) st.yaw += 1.8 * dt; if (keys.ArrowRight) st.yaw -= 1.8 * dt;
      var px0 = st.x, pz0 = st.z; if (hidden) { fwd = 0; str = 0; var dyw = st.yaw - hidden.yaw; dyw = Math.atan2(Math.sin(dyw), Math.cos(dyw)); st.yaw = hidden.yaw + Math.max(-0.7, Math.min(0.7, dyw)); st.pitch = Math.max(-0.5, Math.min(0.5, st.pitch)); }
      var sp = 1.9 * dt, sy = Math.sin(st.yaw), cy = Math.cos(st.yaw);
      st.x += (-sy * fwd + cy * str) * sp; st.z += (-cy * fwd - sy * str) * sp;
      if (mode === 'house') { var inL = null; for (var si = 0; si < STAIRS.length; si++) { var S = STAIRS[si]; if (st.x > S.x0 && st.x < S.x1 && st.z > S.zt && st.z < S.zmax && st.y >= S.y0 - 0.3 && st.y <= S.y0 + 3.3 && (st.z <= S.zf || st.y < S.y0 + 0.8)) { inL = S; break; } } if (inL) { st.y = inL.y0 + Math.max(0, Math.min(3, 3 * (inL.zf - st.z) / (inL.zf - inL.zt))); st.lvl = (st.y >= inL.y0 + 2.7) ? inL.y0 / 3 + 1 : inL.y0 / 3; } else st.y = (st.lvl || 0) * 3; } else st.y = 0;
      collide();
      cam.setPosition(st.x, (hidden ? hidden.camY : 1.6) + (st.y || 0) + Math.sin(T * 7) * 0.012 * (Math.abs(fwd) + Math.abs(str) > 0.1 ? 1 : 0), st.z);
      cam.setEulerAngles(st.pitch * 57.2958 + (window.DM ? DM._sp : 0), st.yaw * 57.2958 + (window.DM ? DM._sy : 0), 0); if (window.__DEATH && window.__DEATH.on) window.__DEATH.tick(dt); else if (window.__PV) window.__PV.tick(dt);
      inter.forEach(function (it) {
        it.t += ((it.open ? 1 : 0) - it.t) * Math.min(1, dt * 6);
        if (it.kind === 'slide') { var p = it.node.getLocalPosition(); it.node.setLocalPosition(p.x, p.y, it.base + it.target * it.t); return; }
        var a = it.c + (it.target - it.c) * it.t;
        if (it.kind === 'h') it.node.setLocalEulerAngles(a, 0, 0); else it.node.setLocalEulerAngles(0, a, it.tilt * (1 - it.t));
      });
      updaters.forEach(function (u) { u(dt); });
      flick.forEach(function (f) { var n = f.mode === 'fire' ? 0.8 + 0.2 * Math.sin(T * 9 + f.ph) * Math.sin(T * 3.3) : 0.92 + 0.08 * Math.sin(T * 3 + f.ph); f.e.light.intensity = f.base * n; });
      lLamp.light.intensity = CFG.living; torch.light.intensity = CFG.torch; app.scene.exposure = CFG.exposure * (window.__scareMul === undefined ? 1 : window.__scareMul); moon.light.intensity = CFG.moon;
      updatePrompt(dt);
    });
    // ---------- broken lights: every area flickers and dies on its own random schedule ----------
    (function () {
      var groups = {}, fireSet = flick.filter(function (f) { return f.mode === 'fire'; }).map(function (f) { return f.e; });
      function gname(p) {
        if (NEWH.gname) return NEWH.gname(p);
        var x = p.x, y = p.y, z = p.z;
        if (STAIR && x > STAIR.x0 - 2.6 && x < STAIR.x1 + 0.1 && z > 7.8) return 'stair';
        if (y > 3.2) { if (z < 9.7) return 'uphall'; var best = null, bd = 1e9; Object.keys(ROOMS).forEach(function (k) { if (k.indexOf('up_') === 0) { var d = Math.abs(ROOMS[k].cx - x); if (d < bd) { bd = d; best = k; } } }); return best || 'uphall'; }
        if (x < -3.7 && z > 2.8 && z < 7.3) return 'kitchen'; if (z < 7.9) return 'living'; if (z < 9.7) return 'hall';
        var b2 = null, bd2 = 1e9; Object.keys(ROOMS).forEach(function (k) { if (k.indexOf('up_') !== 0) { var d = Math.abs(ROOMS[k].cx - x); if (d < bd2) { bd2 = d; b2 = k; } } }); return b2 || 'hall';
      }
      (function walk(e) {
        if (e.light && e.light.type === 'omni' && fireSet.indexOf(e) < 0 && e !== kLamp) { var g = gname(e.getPosition()); if (g !== 'kitchen') (groups[g] = groups[g] || { name: g, ls: [], mode: 0, t: 1 + Math.random() * 6, rate: 0.6 + Math.random() * 1.2, on: true, sub: 0 }).ls.push({ e: e, r: e.light.range }); }
        e.children.forEach(walk);
      })(world);
      var list = Object.keys(groups).map(function (k) { return groups[k]; });
      app.on('update', function (dt) {
        dt = Math.min(dt, 0.1); if (mode !== 'house') return;
        list.forEach(function (g) {
          g.t -= dt;
          if (g.mode === 0) { g.on = true; if (g.t <= 0) { var r = Math.random(); if (r < 0.45) { g.mode = 1; g.t = 0.5 + Math.random() * 1.6; g.sub = 0; } else if (r < 0.8) { g.mode = 2; g.t = 0.7 + Math.random() * 3.2; } else { g.mode = 3; g.t = 0.3 + Math.random() * 0.8; g.sub = 0; } } }
          else if (g.mode === 1) { g.sub -= dt; if (g.sub <= 0) { g.on = Math.random() < 0.5; g.sub = 0.03 + Math.random() * 0.18; } if (g.t <= 0) { g.mode = 0; g.t = (3 + Math.random() * 11) / g.rate; g.on = true; } }
          else if (g.mode === 2) { g.on = false; if (g.t <= 0) { g.mode = 1; g.t = 0.3 + Math.random() * 0.7; g.sub = 0; } }
          else { g.sub -= dt; if (g.sub <= 0) { g.on = !g.on; g.sub = 0.05 + Math.random() * 0.12; } if (g.t <= 0) { g.mode = 0; g.t = (4 + Math.random() * 10) / g.rate; g.on = true; } }
          g.ls.forEach(function (o) { var want = g.on ? o.r : 0.02; if (o.e.light.range !== want) o.e.light.range = want; });
        });
      });
    })();

    (function () {
      var NR = NEWH.roots, mPane = mat({ color: 0x050608, emissive: 0x24344c, gloss: 0.3 }), mShut = mat({ color: 0x33241a, gloss: 0.2 });
      function win(k, x, z, ry, label) {
        var g = pivotAt(x, 0, z, NR[k], ry); curRoot = NR[k]; curWorld = 'house';
        box(1.0, 0.06, 0.08, mTrim, 0, 2.13, 0.04, g, false); box(1.0, 0.06, 0.08, mTrim, 0, 0.87, 0.04, g, false); box(0.06, 1.32, 0.08, mTrim, -0.5, 1.5, 0.04, g, false); box(0.06, 1.32, 0.08, mTrim, 0.5, 1.5, 0.04, g, false); box(0.04, 1.2, 0.05, mTrim, 0, 1.5, 0.05, g, false);
        var it = door('win_' + k + '_' + Math.round(x) + '_' + Math.round(z), label || 'النافذة', 0.9, 1.2, 0.05, mShut, -0.45, 1.5, 0.1, 'left', 'l', g, 'knob-top', {});
        it.lv = k; it.w = 'house'; return it;
      }
      var W = NEWH.WINS;
      W.forEach(function (w) { win(w[0], w[1], w[2], w[3] / 57.2958); });
      mkWardrobe('wr_be', 0.45, 11.0, 'E', 0); mkWardrobe('wr_li', 27.55, 10.8, 'W', 0); mkWardrobe('wr_nu', 0.45, 11.0, 'E', 1); mkWardrobe('wr_gu', 0.45, 12.9, 'E', 1);
      mkWardrobe('wr_sv', 4.45, 7.0, 'E', 2); mkWardrobe('wr_ud', 6.0, 2.45, 'S', 2);

      // ---------- exterior: lawn, fence, street, neighbours, moon ----------
      (function () {
        var mG = mat({ color: 0x1a2418, emissive: 0x0b150c, gloss: 0.05 }), mS = mat({ color: 0x4a4a4c, emissive: 0x16161a, gloss: 0.1 }), mA = mat({ color: 0x1a1b1e, emissive: 0x101116, gloss: 0.2 }), mL = mat({ color: 0x8a7a30, emissive: 0x5a4c14, gloss: 0 });
        var mH = mat({ color: 0x242a36, emissive: 0x111620, gloss: 0.1 }), mRf = mat({ color: 0x1a1a22, emissive: 0x0a0a10, gloss: 0.2 }), mWl = mat({ color: 0xffd890, emissive: 0xe0a850, gloss: 0 }), mWd = mat({ color: 0x050608, emissive: 0x06080c, gloss: 0 });
        var mFe = mat({ color: 0x0e0e10, emissive: 0x08080a, gloss: 0.3, metal: 0.5 }), mTr = mat({ color: 0x1a120c, emissive: 0x0c0806, gloss: 0 }), mMoon = mat({ color: 0xffffff, emissive: 0xe8eeff, gloss: 0 }), mStar = mat({ color: 0xffffff, emissive: 0xc8d0e8, gloss: 0 });
        var er = rnd(9091); curWorld = 'house';
        [0, 90, 180, 270].forEach(function (ang) {
          var g = pivotAt(14, 0, 14, world, ang / 57.2958); curRoot = g;
          box(110, 0.2, 6, mG, 0, -0.1, -17, g, false); box(110, 0.2, 2, mS, 0, -0.07, -21, g, false); box(110, 0.2, 6, mA, 0, -0.1, -25, g, false); box(110, 0.2, 2, mS, 0, -0.07, -29, g, false); box(110, 0.2, 14, mG, 0, -0.1, -38, g, false);
          for (var q = -52; q < 52; q += 3) box(1.6, 0.02, 0.14, mL, q, 0.01, -25, g, false);
          for (var f = -23; f <= 23; f += 0.7) box(0.04, 1.4, 0.04, mFe, f, 0.7, -20, g, false); box(48, 0.05, 0.05, mFe, 0, 1.3, -20, g, false); box(48, 0.05, 0.05, mFe, 0, 0.3, -20, g, false);
          [-9, 3, 16].forEach(function (lx, i) { cyl(0.07, 4.6, mFe, lx, 2.3, -22, g); box(0.5, 0.14, 0.3, mL, lx, 4.6, -22, g, false); });
          [-7, 9].forEach(function (tx) { cyl(0.22, 5.5, mTr, tx, 2.75, -16.5, g); for (var b = 0; b < 5; b++) { var br = cyl(0.07, 2.4, mTr, tx + (er() - 0.5) * 1.2, 5 + er() * 1.5, -16.5 + (er() - 0.5) * 1.2, g); br.setLocalEulerAngles((er() - 0.5) * 80, er() * 360, (er() - 0.5) * 80); } });
          for (var hx = -48; hx < 52; hx += 17) {
            var hz = -38 - er() * 3, hw = 11 + er() * 3, hh2 = 6 + er() * 2.5;
            box(hw, hh2, 8, mH, hx, hh2 / 2, hz, g, false);
            var r1 = box(hw + 1, 0.4, 5.6, mRf, hx, hh2 + 1.5, hz + 2.0, g, false); r1.setLocalEulerAngles(-32, 0, 0); var r2 = box(hw + 1, 0.4, 5.6, mRf, hx, hh2 + 1.5, hz - 2.0, g, false); r2.setLocalEulerAngles(32, 0, 0);
            for (var wy = 0; wy < 2; wy++) for (var wx = 0; wx < 3; wx++) box(1.1, 1.5, 0.1, er() < 0.3 ? mWl : mWd, hx - hw / 3 + wx * hw / 3, 1.8 + wy * 3, hz + 4.05, g, false);
          }
        });
        var mn = prim('sphere', mMoon, 70, 62, -45, 9, 9, 9, world, false);
        for (var sI = 0; sI < 70; sI++) { var th = er() * 6.283, ph = 0.15 + er() * 1.2; prim('box', mStar, 14 + Math.cos(th) * Math.cos(ph) * 120, Math.sin(ph) * 120, 14 + Math.sin(th) * Math.cos(ph) * 120, 0.5, 0.5, 0.5, world, false); }
      })();
      // ---------- door audit, blockage clearing, hinged doors ----------
      var AUD = { cleared: [], keep: [], doors: 0 };
      (function () {
        var P = NEWH.PLAN, CS = NEWH.CS, SN = NEWH.SNAP;
        function clearPts(k, pts, r, tag) {
          pts.forEach(function (pt) { for (var i = houseCol.length - 1; i >= 0; i--) { var c = houseCol[i]; if (c.lv !== k || c.wall || c.win || c.dc) continue; var nx = Math.max(c.x0, Math.min(pt[0], c.x1)), nz = Math.max(c.z0, Math.min(pt[1], c.z1)); if ((pt[0] - nx) * (pt[0] - nx) + (pt[1] - nz) * (pt[1] - nz) >= r * r) continue;
            var thin = Math.min(c.x1 - c.x0, c.z1 - c.z0) <= 0.26 && Math.max(c.x1 - c.x0, c.z1 - c.z0) >= 1.2; if (thin || !c.dr) { AUD.keep.push(tag + ':' + [c.x0, c.x1, c.z0, c.z1, c.lv].map(function (v) { return +v.toFixed(2); }).join(',')); continue; }
            houseCol.splice(i, 1); AUD.cleared.push(tag + ':' + [c.x0, c.x1, c.z0, c.z1].map(function (v) { return +v.toFixed(2); }).join(','));
            var kids = NEWH.roots[k].children; for (var q = SN[k]; q < kids.length; q++) { var e = kids[q]; if (!e.enabled || e.light) continue; var p = e.getPosition(), ly = p.y - 3 * k; if (p.x >= c.x0 - 0.05 && p.x <= c.x1 + 0.05 && p.z >= c.z0 - 0.05 && p.z <= c.z1 + 0.05 && ly < 2.2) { var hasI = false; inter.forEach(function (it) { var n = it.node; while (n) { if (n === e) hasI = true; n = n.parent; } }); if (!hasI) e.enabled = false; } } } });
        }
        var SKIP = { '0v411': 1, '0h59': 1, '-1v911': 1 };
        [-1, 0, 1, 2].forEach(function (k) { (P[k].doors || []).forEach(function (d) {
          var o = d[0], c = d[1], r = d[2], cx, cz, nx, nz; if (o === 'v') { cx = c * CS; cz = (r + 0.5) * CS; nx = 1; nz = 0; } else { cx = (c + 0.5) * CS; cz = r * CS; nx = 0; nz = 1; }
          var pts = []; [-1.6, -1.2, -0.8, 0.8, 1.2, 1.6].forEach(function (t) { pts.push([cx + nx * t, cz + nz * t]); }); [-0.25, 0, 0.25].forEach(function (u) { [-0.45, 0.45].forEach(function (t) { pts.push([cx + nx * t + nz * u, cz + nz * t + nx * u]); }); });
          clearPts(k, pts, 0.3, 'door' + k + o + c + r);
        }); });
        NEWH.LANES.forEach(function (L) { var x0 = L.c * CS + 0.1, x1 = L.c * CS + 1.9, zt = L.rA * CS, zf = (L.rB + 1) * CS - 0.2, pts = [], xm = (x0 + x1) / 2;
          for (var z = zf + 2.0; z >= zt - 2.0; z -= 0.4) { pts.push([xm, z]); } clearPts(L.lv, pts, 0.45, 'lane' + L.n); clearPts(L.lv + 1, [[xm, zt - 0.5], [xm, zt - 1.0], [xm, zt - 1.5], [xm, zt - 2.0]], 0.45, 'laneTop' + L.n); });
        // hinged doors in every doorway
        var mD = mWoodDoor;
        [-1, 0, 1, 2].forEach(function (k) { (P[k].doors || []).forEach(function (d) {
          var o = d[0], c = d[1], r = d[2]; if (SKIP['' + k + o + c + r]) return; var m, hx, hz, rot, cc, col;
          if (o === 'v') { m = (r + 0.5) * CS; hx = c * CS; hz = m + 0.65; rot = Math.PI / 2; cc = { x: hx, z: m }; col = { x0: hx - 0.1, x1: hx + 0.1, z0: m - 0.65, z1: m + 0.65, lv: k, dc: 1 }; }
          else { m = (c + 0.5) * CS; hx = m - 0.65; hz = r * CS; rot = 0; cc = { x: m, z: hz }; col = { x0: m - 0.65, x1: m + 0.65, z0: hz - 0.1, z1: hz + 0.1, lv: k, dc: 1 }; }
          var g = pivotAt(hx, 0, hz, NR[k], rot); curRoot = NR[k]; curWorld = 'house';
          var it = door('dr_' + k + o + c + r, 'الباب', 1.3, 2.08, 0.07, mD, 0, 1.04, 0, 'left', 'v', g, 'knob-top', {}); it.lv = k; it.w = 'house'; it.col = col; it.cc = cc; houseCol.push(col); AUD.doors++;
        }); });
        window.__AUD = AUD; setInterval(function () { var cmd = document.documentElement.getAttribute('data-cmd'); if (cmd) { document.documentElement.removeAttribute('data-cmd'); if (cmd === 'die') window.HH_DIE(); if (cmd === 'show') window.HH_DIE(true); } document.documentElement.setAttribute('data-hh', JSON.stringify({ aud: AUD, x: +st.x.toFixed(2), z: +st.z.toFixed(2), y: +st.y.toFixed(2), lvl: st.lvl })); }, 500);
      })();
    })();

    (function () {
      document.title = 'S-gore'; try {
      var NR = NEWH.roots, RM = NEWH.ROOMS, rg = rnd(4242), cache = {};
      function mdec(tex, op) { var key = tex.__id + '|' + op; if (cache[key]) return cache[key]; var m = mat({ map: tex, gloss: 0.15, double: true }); m.opacityMap = tex; m.opacityMapChannel = 'a'; m.opacity = op; m.blendType = pc.BLEND_NORMAL; m.depthWrite = false; m.depthBias = -2; m.update(); return (cache[key] = m); }
      var TID = 1; function T(w, h, f) { var t = canvasTex(w, h, f); t.__id = TID++; return t; }
      function wdec(tex, w, h, x, y, z, ry, op, par) { var e = prim('plane', mdec(tex, op), x, y, z, w, 1, h, par, false); e.render.castShadows = false; qa.setFromEulerAngles(0, ry * 57.2958, 0); qb.setFromEulerAngles(90, 0, 0); e.setLocalRotation(qa.mul(qb)); return e; }
      function fdec(tex, w, h, x, y, z, yaw, op, par) { var e = prim('plane', mdec(tex, op), x, y, z, w, 1, h, par, false); e.render.castShadows = false; e.setLocalEulerAngles(0, yaw * 57.2958, 0); return e; }
      function drip(g, x, y, len, wd, col) { g.fillStyle = col; g.beginPath(); g.moveTo(x - wd / 2, y); g.lineTo(x + wd / 2, y); g.lineTo(x + wd * 0.2, y + len); g.arc(x, y + len, wd * 0.35, 0, 6.3); g.fill(); }
      function msgTex(txt, col, font, scratch) { return T(1024, 256, function (g, w, h) { g.clearRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl'; var fs = font || 130; g.font = 'bold ' + fs + 'px Tahoma, Arial'; while (g.measureText(txt).width > w - 60 && fs > 40) { fs -= 6; g.font = 'bold ' + fs + 'px Tahoma, Arial'; }
        var r = rnd(txt.length * 7 + 3); if (scratch) { g.strokeStyle = col; g.lineWidth = 4; g.font = fs + 'px Tahoma, Arial'; g.strokeText(txt, w / 2, 110); for (var i = 0; i < 12; i++) { g.beginPath(); g.moveTo(r() * w, 60 + r() * 100); g.lineTo(r() * w, 60 + r() * 100); g.globalAlpha = 0.25; g.stroke(); g.globalAlpha = 1; } return; }
        g.shadowColor = 'rgba(60,0,0,0.8)'; g.shadowBlur = 8; g.fillStyle = col; g.fillText(txt, w / 2, 100); g.shadowBlur = 0; var n = 5 + Math.floor(r() * 5); for (var i2 = 0; i2 < n; i2++) drip(g, 70 + r() * (w - 140), 120 + r() * 20, 20 + r() * 90, 5 + r() * 6, col); }); }
      var hand = T(256, 256, function (g, w, h) { g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(90,6,6,0.9)'; g.beginPath(); g.ellipse(128, 170, 52, 58, 0, 0, 6.3); g.fill(); [[-46, 98, -0.25], [-20, 70, -0.08], [8, 62, 0.02], [36, 74, 0.12], [58, 118, 0.7]].forEach(function (f) { g.save(); g.translate(128 + f[0], 150); g.rotate(f[2]); g.beginPath(); g.ellipse(0, f[1] > 100 ? -20 : -f[1] + 20, 13, f[1] > 100 ? 34 : 50, 0, 0, 6.3); g.fill(); g.restore(); }); for (var i = 0; i < 4; i++) drip(g, 90 + i * 25, 210, 25 + i * 8, 7, 'rgba(90,6,6,0.85)'); });
      var splat = T(256, 256, function (g, w, h) { g.clearRect(0, 0, w, h); var r = rnd(77); g.fillStyle = 'rgba(100,6,6,0.9)'; g.beginPath(); g.arc(128, 120, 46, 0, 6.3); g.fill(); for (var i = 0; i < 18; i++) { var a = r() * 6.3, d = 40 + r() * 80, rr2 = 3 + r() * 14; g.beginPath(); g.arc(128 + Math.cos(a) * d, 120 + Math.sin(a) * d, rr2, 0, 6.3); g.fill(); g.beginPath(); g.moveTo(128, 120); g.lineTo(128 + Math.cos(a) * d, 120 + Math.sin(a) * d); g.lineWidth = rr2 * 0.8; g.strokeStyle = 'rgba(100,6,6,0.9)'; g.stroke(); } for (var j = 0; j < 7; j++) drip(g, 100 + r() * 60, 150, 20 + r() * 80, 6 + r() * 7, 'rgba(100,6,6,0.9)'); });
      var smear = T(256, 1024, function (g, w, h) { g.clearRect(0, 0, w, h); var r = rnd(99); for (var y = 0; y < h; y += 4) { var wd = 40 + Math.sin(y * 0.02) * 14 + r() * 8; g.fillStyle = 'rgba(' + (80 + Math.floor(r() * 25)) + ',5,5,' + (0.55 + 0.35 * (1 - y / h)) + ')'; g.fillRect(128 - wd / 2 + Math.sin(y * 0.01) * 20, y, wd, 5); } for (var i = 0; i < 20; i++) { g.fillStyle = 'rgba(90,5,5,0.7)'; g.beginPath(); g.arc(128 + (r() - 0.5) * 90, r() * 300 + 700, 3 + r() * 6, 0, 6.3); g.fill(); } });
      var pool = T(256, 256, function (g, w, h) { g.clearRect(0, 0, w, h); var gr = g.createRadialGradient(128, 128, 10, 128, 128, 120); gr.addColorStop(0, 'rgba(90,4,4,0.95)'); gr.addColorStop(0.7, 'rgba(80,4,4,0.85)'); gr.addColorStop(1, 'rgba(70,4,4,0)'); g.fillStyle = gr; g.beginPath(); var r = rnd(55); for (var a = 0; a < 6.3; a += 0.3) { var rad = 90 + r() * 38; g.lineTo(128 + Math.cos(a) * rad, 128 + Math.sin(a) * rad); } g.closePath(); g.fill(); });
      var MSG = [['لا تنم', '#5a0606'], ['هي خلفك', '#5a0606'], ['اخرج', '#5a0606'], ['أسمع خطواتك', '#6a0a0a'], ['نامي يا لولا', '#5a0606', 0, 0], ['GET OUT', '#5a0606'], ['SHE WATCHES', '#5a0606'], ['HELP ME', '#6a0a0a'], ['نحن ما زلنا هنا', '#b8b0a0', 120, 1], ['IT HURTS', '#b8b0a0', 120, 1], ['وجدتك', '#5a0606'], ['DON\'T WAKE HER', '#5a0606'], ['لا تفتح الباب', '#b8b0a0', 120, 1], ['SLEEP SLEEP SLEEP', '#6a0a0a'], ['كانت هنا قبلك', '#5a0606'], ['THE KEY IS BELOW', '#b8b0a0', 110, 1], ['ساعدني', '#6a0a0a'], ['I SEE YOU', '#5a0606']];
      var MT = MSG.map(function (m) { return msgTex(m[0], m[1], m[2], m[3]); });
      var ids = Object.keys(RM), mi = 0;
      ids.forEach(function (id) {
        var r = RM[id]; if (!r || r.style === 'hall' || r.style === 'roof') return; var k = r.k, par = NR[k], W = r.bx1 - r.bx0, D = r.bz1 - r.bz0;
        function wall(side) { // returns function(t, y) -> [x,z,ry]
          if (side === 0) return function (t) { return [r.bx0 + 0.6 + t * (W - 1.2), r.bz0 + 0.112, 0]; };
          if (side === 1) return function (t) { return [r.bx0 + 0.112, r.bz0 + 0.6 + t * (D - 1.2), Math.PI / 2]; };
          if (side === 2) return function (t) { return [r.bx1 - 0.112, r.bz0 + 0.6 + t * (D - 1.2), -Math.PI / 2]; };
          return function (t) { return [r.bx0 + 0.6 + t * (W - 1.2), r.bz1 - 0.112, Math.PI]; }; }
        var s1 = Math.floor(rg() * 4), w1 = wall(s1)(0.3 + rg() * 0.4), m1 = MT[mi++ % MT.length], big = (s1 % 2 === 0 ? Math.min(W - 1.2, 2.4) : Math.min(D - 1.2, 2.4));
        wdec(m1, big, big / 4, w1[0], 1.5 + rg() * 0.4, w1[1], w1[2], 0.95, par);
        var s2 = (s1 + 1 + Math.floor(rg() * 3)) % 4, w2 = wall(s2)(0.2 + rg() * 0.6); wdec(splat, 1.4 + rg() * 0.6, 1.4 + rg() * 0.6, w2[0], 1.2 + rg() * 0.5, w2[1], w2[2], 0.92, par);
        for (var h = 0; h < 3; h++) { var s3 = Math.floor(rg() * 4), w3 = wall(s3)(0.1 + rg() * 0.8); var hd = wdec(hand, 0.36, 0.36, w3[0], 1.0 + rg() * 0.7, w3[1], w3[2], 0.9, par); hd.rotateLocal(0, (rg() - 0.5) * 50, 0); }
        if (rg() < 0.6) { var fx = r.bx0 + 1.0 + rg() * (W - 2), fz = r.bz0 + 1.0 + rg() * (D - 2); fdec(pool, 1.1 + rg() * 0.8, 1.1 + rg() * 0.8, fx, 0.012, fz, rg() * 6, 0.95, par); if (rg() < 0.7) fdec(smear, 0.7, 2.6, fx + 0.3, 0.013, fz, rg() * 6, 0.9, par); }
      });
      } catch (e) { (window.__NERR = window.__NERR || []).push('gore:' + e.message); } document.title = 'S-goredone';
    })();
    // ---------- player character + death scene ----------
    (function () {
      var D = { on: false }; window.__DEATH = D; document.title = 'S-death';
      var mSkin = mat({ color: 0x8e9893, emissive: 0x1d2220, gloss: 0.3 }), mGown = mat({ color: 0x6d6a60, emissive: 0x0e0d0a, gloss: 0.02 }), mGownD = mat({ color: 0x2c2923, emissive: 0x050504, gloss: 0.02 }), mHairG = mat({ color: 0x030303, emissive: 0x010101, gloss: 0.35 }), mBlood = mat({ color: 0x3c0000, emissive: 0x280000, gloss: 0.5 }), mHole2 = mat({ color: 0x000000, gloss: 0 });
      var mBlk = mat({ color: 0x010101, emissive: 0x020202, gloss: 0.15 }), mEye = mat({ color: 0xffffff, emissive: 0xfff2d0, gloss: 0 }), mFing = mat({ color: 0x0a0a0a, emissive: 0x030303, gloss: 0.1 }), mRib = mat({ color: 0x15130f, emissive: 0x060504, gloss: 0.2 }), mTeeth = mat({ color: 0xcfc8b0, emissive: 0x403d30, gloss: 0.2 }), mFace = mat({ color: 0xb4bdb8, emissive: 0x2a302d, gloss: 0.25 });
      function mkGirl() {
        var g = pivotAt(0, 0, 0, world), i;
        var bd = pivotAt(0, 0, 0, g); // body sway pivot
        prim('cone', mGown, 0, 0.62, 0, 0.64, 0.8, 0.64, bd, false);
        for (i = 0; i < 16; i++) { var a = i / 16 * 6.2832, h = 0.22 + (i * 37 % 10) / 10 * 0.3, s = box(0.07, h, 0.012, mGownD, Math.sin(a) * 0.3, 0.25 - h / 2 + 0.03, Math.cos(a) * 0.3, bd, false); s.setLocalEulerAngles(-(i % 3) * 3 - 5, a * 57.3, (i % 2 ? 4 : -4)); }
        var tor = ball(0.1, mGown, 0, 1.17, 0, bd); tor.setLocalScale(0.30, 0.56, 0.2);
        for (i = 0; i < 4; i++) { var dr = box(0.022 + (i % 2) * 0.012, 0.16 + i * 0.07, 0.008, mBlood, -0.08 + i * 0.055, 1.12 - (i % 2) * 0.07, 0.099, bd, false); dr.setLocalEulerAngles(0, 0, (i - 1.5) * 4); }
        var pat = box(0.16, 0.14, 0.008, mBlood, 0.02, 0.92, 0.215, bd, false); pat.setLocalEulerAngles(18, 0, 8);
        cyl(0.03, 0.2, mSkin, 0, 1.46, 0.0, bd);
        var hp = pivotAt(0, 1.57, 0.03, bd); hp.setLocalEulerAngles(8, 0, 17);
        var hd = ball(0.1, mSkin, 0, 0.02, 0, hp); hd.setLocalScale(0.19, 0.25, 0.2);
        var face = pivotAt(0, 0, 0, hp);
        var fc = ball(0.1, mFace, 0, 0.0, 0.07, face); fc.setLocalScale(0.15, 0.2, 0.08);
        var e1 = ball(0.05, mHole2, -0.043, 0.035, 0.105, face); e1.setLocalScale(0.055, 0.085, 0.03); var e2 = ball(0.05, mHole2, 0.043, 0.035, 0.105, face); e2.setLocalScale(0.055, 0.085, 0.03);
        ball(0.008, mEye, -0.043, 0.03, 0.12, face); ball(0.008, mEye, 0.043, 0.03, 0.12, face);
        var mo = ball(0.05, mHole2, 0, -0.07, 0.108, face); mo.setLocalScale(0.065, 0.11, 0.03);
        for (i = -3; i <= 3; i++) { box(0.007, 0.02, 0.006, mTeeth, i * 0.0085, -0.02, 0.122, face, false); box(0.007, 0.02, 0.006, mTeeth, i * 0.0085, -0.12, 0.122, face, false); }
        // hair: cap, curtains over the face, long sheet behind, locks over shoulders
        var cap = ball(0.1, mHairG, 0, 0.045, -0.025, hp); cap.setLocalScale(0.225, 0.27, 0.235);
        var cL = pivotAt(0, 0, 0, hp), cR = pivotAt(0, 0, 0, hp);
        var hl = ball(0.1, mHairG, -0.05, -0.06, 0.125, cL); hl.setLocalScale(0.11, 0.42, 0.05); hl.setLocalEulerAngles(0, 0, -3);
        var hr2 = ball(0.1, mHairG, 0.05, -0.06, 0.125, cR); hr2.setLocalScale(0.11, 0.42, 0.05); hr2.setLocalEulerAngles(0, 0, 3);
        var bk = ball(0.1, mHairG, 0, 1.0, -0.115, bd); bk.setLocalScale(0.28, 1.15, 0.08);
        [-1, 1].forEach(function (sg) { var l = ball(0.1, mHairG, sg * 0.14, 1.2, 0.075, bd); l.setLocalScale(0.07, 0.72, 0.07); l.setLocalEulerAngles(0, 0, sg * -3); var l2 = ball(0.1, mHairG, sg * 0.1, 0.95, 0.09, bd); l2.setLocalScale(0.035, 0.4, 0.035); });
        var legs = [-1, 1].map(function (sg) { var lp = pivotAt(sg * 0.08, 0.5, 0, g); cyl(0.032, 0.52, mSkin, 0, -0.26, 0, lp); var ft = ball(0.05, mSkin, 0, -0.52, 0.04, lp); ft.setLocalScale(0.075, 0.05, 0.17); return lp; });
        var arms = [-1, 1].map(function (sg) { var ap = pivotAt(sg * 0.17, 1.38, 0, bd); cyl(0.024, 0.78, mSkin, 0, -0.39, 0, ap); ball(0.03, mSkin, 0, -0.79, 0, ap); for (var f = 0; f < 5; f++) { var fg = cyl(0.006, 0.17, mSkin, (f - 2) * 0.013, -0.88, 0.0, ap); fg.setLocalEulerAngles(-8 - (f % 2) * 10, 0, (f - 2) * 9); } ap.setLocalEulerAngles(0, 0, sg * 5); return ap; });
        g.enabled = false;
        var R = { g: g, bd: bd, hp: hp, arms: arms, legs: legs, face: 0 };
        R.setFace = function (k) { R.face = k; cL.setLocalPosition(-0.1 * k, 0, 0); cR.setLocalPosition(0.1 * k, 0, 0); cL.setLocalEulerAngles(0, 0, 25 * k); cR.setLocalEulerAngles(0, 0, -25 * k); };
        R.setFace(0); return R;
      }
      function mkMonster() {
        var f = pivotAt(0, 0, 0, world), i;
        var lean = pivotAt(0, 1.0, 0, f); lean.setLocalEulerAngles(10, 0, 0);
        var tor = cyl(0.17, 1.3, mBlk, 0, 0.55, 0, lean); tor.setLocalScale(0.3, 1.3, 0.2);
        for (i = 0; i < 6; i++) box(0.24, 0.018, 0.02, mRib, 0, 0.2 + i * 0.1, 0.1, lean, false);
        var legs = [-1, 1].map(function (sg) { return cyl(0.06, 1.05, mBlk, sg * 0.12, 0.52, 0, f); });
        var nk = cyl(0.05, 0.4, mBlk, 0, 1.2, 0.06, lean); nk.setLocalEulerAngles(25, 0, 0);
        var hd = ball(0.16, mBlk, 0, 1.5, 0.2, lean); hd.setLocalScale(0.26, 0.5, 0.3);
        ball(0.034, mEye, -0.07, 1.58, 0.33, lean); ball(0.034, mEye, 0.07, 1.58, 0.33, lean);
        box(0.18, 0.05, 0.02, mHole2, 0, 1.42, 0.345, lean, false);
        for (i = -5; i <= 5; i++) { box(0.011, 0.06, 0.012, mEye, i * 0.016, 1.42, 0.356, lean, false); }
        var arms = [-1, 1].map(function (sg) { var ap = pivotAt(sg * 0.27, 1.1, 0, lean); cyl(0.035, 1.7, mFing, 0, -0.85, 0, ap); for (var q = 0; q < 5; q++) { var fg = cyl(0.008, 0.5, mFing, (q - 2) * 0.017, -1.95, (q - 2) * 0.01, ap); fg.setLocalEulerAngles((q - 2) * 6, 0, (q - 2) * 10); } return ap; });
        f.enabled = false; return { g: f, arms: arms };
      }
      var girl = mkGirl(), mon = mkMonster();
      var red = document.createElement('div'); red.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;background:radial-gradient(ellipse at center,rgba(120,0,0,.0) 20%,rgba(150,0,0,.85) 100%);z-index:15'; ui.appendChild(red);
      var blk = document.createElement('div'); blk.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;background:#000;z-index:16;display:flex;align-items:center;justify-content:center;flex-direction:column;font-family:Tahoma,Arial;color:#a00;text-align:center'; blk.innerHTML = '<div style="font-size:64px;text-shadow:0 0 20px #500">ماتت</div><div style="font-size:18px;color:#755;margin-top:14px">هي لن تخرج من هذا البيت</div>'; ui.appendChild(blk);
      // ---------- DM: phase 2 death system (counter, sequence, penalties, reset) ----------
      var DM_CFG = window.DM_CFG = { key: 'hh_deaths', close: 0.8, seq: { face: 0.4, fade: 0.8, black: 0.5, back: 0.8 }, bloodAt: 2, blurAt: 3, blurMax: 2, hueMax: 12, satMax: 0.12, shakeMax: 0.003, hbBase: 1.7, hbMin: 0.85, evDelay: 60, fpsDrop: 0.15 };
      var DM = window.DM = { count: 0, mem: 0, store: 'ls', dead: false, L: 0, fog: false, shakeAmp: 0, nosave: /[?&]nosave=1/.test(location.search), _sp: 0, _sy: 0, _hb: 0, _fc: 0, _fps0: 0, wasHide: false, lastReason: '' };
      var dmBlood = document.createElement('div'); dmBlood.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:14;display:none;background:radial-gradient(ellipse 34% 26% at -6% -4%,rgba(88,4,4,.6),transparent 70%),radial-gradient(ellipse 40% 30% at 106% 108%,rgba(88,4,4,.55),transparent 70%),radial-gradient(ellipse 26% 20% at 104% 2%,rgba(70,2,2,.4),transparent 70%),radial-gradient(ellipse 30% 22% at 4% 102%,rgba(70,2,2,.4),transparent 70%)'; ui.appendChild(dmBlood);
      var dmFx = document.createElement('div'); dmFx.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:13;display:none'; ui.appendChild(dmFx);
      var dmCtl = document.createElement('style'); dmCtl.textContent = '#hh_mode,#hh_fs,#hh_act,#hh_torch,#hh_stick,#hh_lab{z-index:17!important}'; document.head.appendChild(dmCtl); if (ui.children[1]) ui.children[1].style.zIndex = 17;
      DM.level = function () { return DM.count >= 4 ? Math.min(DM.count - 3, 5) : 0; };
      DM.load = function () { if (DM.nosave) { DM.count = DM.mem; return; } try { var v = localStorage.getItem(DM_CFG.key); DM.count = v ? Math.max(0, +v | 0) : 0; DM.mem = DM.count; } catch (e) { DM.store = 'mem'; DM.count = DM.mem; } };
      DM.save = function () { if (DM.nosave) return; try { localStorage.setItem(DM_CFG.key, String(DM.count)); } catch (e) { DM.store = 'mem'; DM.mem = DM.count; } };
      DM.applyFx = function () {
        DM.L = DM.level();
        dmBlood.style.display = DM.count >= DM_CFG.bloodAt ? 'block' : 'none';
        if (DM.count >= DM_CFG.blurAt) {
          var bl = DM.count === 3 ? 0.6 : Math.min(DM_CFG.blurMax, 0.6 + DM.L * 0.28), hue = Math.min(DM_CFG.hueMax, DM.L * 2.4), sat = 1 - Math.min(DM_CFG.satMax, DM.L * 0.024);
          dmFx.style.display = 'block';
          if (DM.fog) { dmFx.style.backdropFilter = dmFx.style.webkitBackdropFilter = 'none'; dmFx.style.background = 'radial-gradient(ellipse at center,rgba(210,205,200,.07) 30%,rgba(210,205,200,.02) 60%,rgba(0,0,0,.34) 100%)'; }
          else { dmFx.style.backdropFilter = dmFx.style.webkitBackdropFilter = 'blur(' + bl.toFixed(1) + 'px) saturate(' + sat.toFixed(2) + ') hue-rotate(' + hue.toFixed(0) + 'deg)'; dmFx.style.background = 'radial-gradient(ellipse at center,transparent 52%,rgba(0,0,0,.34) 100%)'; }
          if (!DM._fc && window.HH_FPS) { DM._fps0 = window.HH_FPS; DM._fc = 3; }
        } else { dmFx.style.display = 'none'; }
        DM.shakeAmp = Math.min(DM_CFG.shakeMax, DM.L * 0.0006);
        if (DM.qa) DM.qa();
      };
      DM.setCount = function (n) { DM.count = Math.max(0, n | 0); DM.mem = DM.count; DM.save(); DM.applyFx(); return DM.count; };
      DM.reset = function () { DM.count = 0; DM.mem = 0; if (!DM.nosave) { try { localStorage.removeItem(DM_CFG.key); } catch (e) { DM.store = 'mem'; } } DM.fog = false; DM.applyFx(); };
      DM.kill = function (reason) {
        if (DM.dead) return; DM.dead = true; DM.lastReason = reason || '';
        DM.setCount(DM.count + 1);
        DM.wasHide = !!hidden; if (hidden) leaveHide(); if (held) release(held, 0.6, 0);
        if (window.__DEATH && window.__DEATH.on) window.__DEATH.on = false;
        dmJs.t = -1; dmJs.cd = 30; dmJs.acc = 0;
        var fx = -Math.sin(st.yaw), fz = -Math.cos(st.yaw), gy = (st.lvl || 0) * 3, gx2 = st.x + fx * DM_CFG.close, gz2 = st.z + fz * DM_CFG.close;
        girl.g.enabled = true; mon.g.enabled = false; girl.setFace(1);
        setXZ(girl.g, gx2, gy, gz2, Math.atan2(st.x - gx2, st.z - gz2) * 57.2958);
        red.style.opacity = 0.85; if (window.HH_SFX) { window.HH_SFX('thump'); window.HH_SFX('bang'); }
        var kids = blk.children, ki;
        for (ki = 0; ki < kids.length; ki++) kids[ki].style.visibility = 'hidden';
        blk.style.transition = 'opacity ' + DM_CFG.seq.fade + 's linear';
        setTimeout(function () { blk.style.opacity = 1; }, DM_CFG.seq.face * 1000);
        setTimeout(function () {
          var sp = HOUSE_SPAWN; st.x = sp.x; st.z = sp.z; st.yaw = sp.yaw; st.pitch = -0.05; st.lvl = sp.lvl || 0; st.y = st.lvl * 3;
          torch.enabled = true; girl.g.enabled = false; girl.setFace(0); red.style.opacity = 0;
          window.__DM_EV_DELAY = DM_CFG.evDelay;
        }, (DM_CFG.seq.face + DM_CFG.seq.fade) * 1000);
        setTimeout(function () { blk.style.transition = 'opacity ' + DM_CFG.seq.back + 's linear'; blk.style.opacity = 0; }, (DM_CFG.seq.face + DM_CFG.seq.fade + DM_CFG.seq.black) * 1000);
        setTimeout(function () { for (ki = 0; ki < kids.length; ki++) kids[ki].style.visibility = ''; DM.dead = false; }, (DM_CFG.seq.face + DM_CFG.seq.fade + DM_CFG.seq.black + DM_CFG.seq.back) * 1000);
      };
      var dmJs = { t: -1, cd: 25, acc: 0, accT: 0, lastYaw: 0 };
      app.on('update', function (dt) {
        if (DM.L > 0 && !DM.dead && !window.__PV) {
          DM._hb -= dt; if (DM._hb <= 0) { DM._hb = Math.max(DM_CFG.hbMin, DM_CFG.hbBase - 0.17 * DM.L); if (window.HH_SFX) window.HH_SFX('heart'); }
          DM._sp = (Math.random() - 0.5) * 2 * DM.shakeAmp * 57.2958; DM._sy = (Math.random() - 0.5) * 2 * DM.shakeAmp * 57.2958;
        } else { DM._sp = 0; DM._sy = 0; }
        if (DM._fc > 0) { DM._fc -= dt; if (DM._fc <= 0 && DM._fps0 > 0 && window.HH_FPS > 0 && window.HH_FPS < DM._fps0 * (1 - DM_CFG.fpsDrop)) { DM.fog = true; DM.applyFx(); } }
        var dyy = Math.abs(Math.atan2(Math.sin(st.yaw - dmJs.lastYaw), Math.cos(st.yaw - dmJs.lastYaw))); dmJs.lastYaw = st.yaw;
        dmJs.accT += dt; if (dmJs.accT > 1.2) { dmJs.acc = 0; dmJs.accT = 0; }
        if (!window.__PV && !hidden) dmJs.acc += dyy;
        if (dmJs.cd > 0) dmJs.cd -= dt;
        if (dmJs.t >= 0) {
          dmJs.t += dt; red.style.opacity = Math.max(0, 0.55 * (1 - dmJs.t / 1.5));
          if (dmJs.t > 1.5) { dmJs.t = -1; girl.g.enabled = false; girl.setFace(0); red.style.opacity = 0; }
          return;
        }
        if (mode === 'house' && !window.__PV && !DM.dead && !(window.__DEATH && window.__DEATH.on) && !hidden && dmJs.cd <= 0 && dmJs.acc > 2.1 && Math.random() < 0.35) {
          dmJs.acc = 0; dmJs.cd = 45; dmJs.t = 0;
          var fx2 = -Math.sin(st.yaw), fz2 = -Math.cos(st.yaw), jy = (st.lvl || 0) * 3, jx = st.x + fx2 * 1.0, jz = st.z + fz2 * 1.0;
          girl.g.enabled = true; girl.setFace(1);
          setXZ(girl.g, jx, jy, jz, Math.atan2(st.x - jx, st.z - jz) * 57.2958);
          red.style.opacity = 0.55; if (window.HH_SFX) { window.HH_SFX('stinger'); window.HH_SFX('scream'); }
        }
      });
      if (/[?&]qa=1/.test(location.search)) {
        var dmQa = document.createElement('div'); dmQa.style.cssText = 'position:absolute;left:0;right:0;top:0;text-align:center;font:11px monospace;color:#7f8;z-index:40;pointer-events:none;text-shadow:0 1px 2px #000;direction:ltr'; ui.appendChild(dmQa);
        DM.qa = function () { dmQa.textContent = 'v=' + HHV + ' deaths=' + DM.count + ' level=' + DM.L + ' blood=' + (DM.count >= DM_CFG.bloodAt ? 'on' : 'off') + ' blur=' + (DM.count >= DM_CFG.blurAt ? (DM.fog ? 'fog' : 'on') : 'off') + ' shake=' + (DM.shakeAmp || 0).toFixed(4) + ' hb=' + (DM.L > 0 ? 'on' : 'off') + ' store=' + DM.store + (DM.nosave ? ' nosave' : ''); };
        setInterval(DM.qa, 500); DM.qa();
      }
      if (/[?&]debug=1/.test(location.search)) {
        var kbtn = document.createElement('button'); kbtn.textContent = '☠ Kill'; kbtn.style.cssText = 'position:absolute;left:10px;top:52px;z-index:40;pointer-events:auto;padding:8px 12px;border-radius:8px;border:1px solid #a33;background:rgba(40,0,0,.7);color:#faa;font:bold 13px Tahoma;touch-action:manipulation'; ui.appendChild(kbtn);
        var kl = 0, kf = function (e) { e.preventDefault(); var n = Date.now(); if (n - kl < 500) return; kl = n; DM.kill('debug'); };
        kbtn.addEventListener('touchend', kf, { passive: false }); kbtn.addEventListener('click', kf);
      }
      (function () {
        var gear = document.createElement('button'); gear.textContent = '⚙'; gear.style.cssText = 'position:absolute;right:10px;top:52px;z-index:40;pointer-events:auto;width:36px;height:36px;border-radius:18px;border:1px solid rgba(255,230,170,.5);background:rgba(0,0,0,.6);color:#ffe9b0;font-size:17px;touch-action:manipulation'; ui.appendChild(gear);
        var pan = document.createElement('div'); pan.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:50;display:none;background:rgba(8,6,8,.95);border:1px solid #544;border-radius:12px;padding:18px 20px;text-align:center;pointer-events:auto;direction:rtl;font-family:Tahoma,Arial;color:#ddd;min-width:230px';
        pan.innerHTML = '<div style="font-size:17px;margin-bottom:4px">الإعدادات</div><div class="dm_d" style="font-size:13px;color:#a98;margin-bottom:12px"></div><button class="dm_r" style="width:100%;padding:13px 10px;font:bold 15px Tahoma,Arial;border-radius:10px;border:1px solid #a33;background:#3a0d0d;color:#fdd">إعادة تعيين التقدم</button><button class="dm_c" style="width:100%;margin-top:8px;padding:11px 10px;font:14px Tahoma,Arial;border-radius:10px;border:1px solid #554;background:#181818;color:#bbb">إغلاق</button>';
        ui.appendChild(pan);
        var rbtn = pan.querySelector('.dm_r'), arm = 0;
        function open() { pan.querySelector('.dm_d').textContent = 'عدد مرات الموت: ' + DM.count + ' — النسخة ' + HHV; rbtn.textContent = 'إعادة تعيين التقدم'; arm = 0; pan.style.display = 'block'; }
        function closeP() { pan.style.display = 'none'; }
        var gl = 0, gf = function (e) { if (e) e.preventDefault(); var n = Date.now(); if (n - gl < 500) return; gl = n; open(); };
        gear.addEventListener('touchend', gf, { passive: false }); gear.addEventListener('click', gf);
        pan.querySelector('.dm_c').addEventListener('click', closeP);
        rbtn.addEventListener('click', function () { var n = Date.now(); if (!arm || n - arm > 4000) { arm = n; rbtn.textContent = 'تأكيد إعادة التعيين؟'; return; } DM.reset(); closeP(); });
      })();
      DM.load(); DM.applyFx();
      var t = 0, ph = 0, P = { x: 0, z: 0, y: 0, yaw: 0, fx: 0, fz: 0 }, did = false;
      function setXZ(e, x, y, z, ry) { e.setPosition(x, y, z); e.setEulerAngles(0, ry, 0); }
      D.start = function (sc, skip) {
        if (D.on) return; D.sc = sc === true; D.scDone = 0; if (hidden) leaveHide(); held && release(held, 0.6, 0);
        D.on = true; t = skip ? 1.2 : 0; ph = 0; did = false; P.x = st.x; P.z = st.z; P.y = st.y || 0; P.yaw = st.yaw; P.fx = -Math.sin(st.yaw); P.fz = -Math.cos(st.yaw);
        D.m1 = D.m2 = D.m3 = D.m4 = D.m5 = 0; girl.setFace(0);
        if (window.HH_SFX) { window.HH_SFX('heart'); window.HH_SFX('stinger'); }
      };
      D.tick = function (dt) {
        if (!D.on) return; t += dt; var ry = P.yaw * 57.2958 + 180, fx = P.fx, fz = P.fz, gy = P.y;
        if (D.sc && !D.scDone) { if (t >= 6.5) { D.scDone = 1; t = 1.2; return; }
          var ang = (ry * Math.PI / 180) + Math.min(1, t / 6.5) * 4.2; girl.g.enabled = true; setXZ(girl.g, P.x, gy, P.z, ry); girl.arms[0].setLocalEulerAngles(-8, 0, 6 + Math.sin(t * 1.3) * 2); girl.arms[1].setLocalEulerAngles(-8, 0, -6 - Math.sin(t * 1.3) * 2); torch.enabled = true; red.style.opacity = 0;
          cam.setPosition(P.x + Math.sin(ang) * 2.3, gy + 1.35, P.z + Math.cos(ang) * 2.3); cam.lookAt(P.x, gy + 1.0, P.z); return; }
        if (t < 1.2) { torch.enabled = (Math.floor(t * 14) % 3) !== 0; red.style.opacity = Math.min(0.5, t * 0.45); if (t > 0.7 && !did) { did = true; if (window.HH_SFX) window.HH_SFX('knock'); } cam.setEulerAngles(st.pitch * 57.2958, st.yaw * 57.2958 + Math.sin(t * 30) * 1.2, 0); return; }
        torch.enabled = true;
        var cx = P.x + fx * 2.6, cz = P.z + fz * 2.6; var shake = (t > 3.0 && t < 4.4) ? 0.04 : 0.006;
        cam.setPosition(cx + (Math.random() - 0.5) * shake, gy + 1.25 + (Math.random() - 0.5) * shake, cz + (Math.random() - 0.5) * shake); cam.lookAt(P.x, gy + 1.1, P.z);
        girl.g.enabled = true; var u = t - 1.2; girl.bd.setLocalEulerAngles(0, 0, 0); girl.hp.setLocalEulerAngles(8, 0, 17);
        if (u < 1.2) {
          setXZ(girl.g, P.x + Math.sin(t * 40) * 0.006, gy, P.z, ry); girl.arms[0].setLocalEulerAngles(-35, 0, 12); girl.arms[1].setLocalEulerAngles(-35, 0, -12); mon.g.enabled = false;
          if (u > 0.4) girl.setFace(Math.min(1, (u - 0.4) * 1.5));
          if (u > 0.6 && !D.m1) { D.m1 = 1; if (window.HH_SFX) window.HH_SFX('scrape'); }
        } else if (u < 2.0) {
          if (!D.m2) { D.m2 = 1; if (window.HH_SFX) { window.HH_SFX('bang'); window.HH_SFX('moan'); } }
          var k = (u - 1.2) / 0.8, d = 2.6 - k * 1.4; mon.g.enabled = true; setXZ(mon.g, P.x - fx * d, gy, P.z - fz * d, ry); mon.arms[0].setLocalEulerAngles(-8 - k * 40, 0, 4); mon.arms[1].setLocalEulerAngles(-8 - k * 40, 0, -4);
          setXZ(girl.g, P.x + Math.sin(t * 50) * 0.01, gy, P.z, ry); girl.arms[0].setLocalEulerAngles(-60, 0, 25); girl.arms[1].setLocalEulerAngles(-60, 0, -25);
        } else if (u < 2.5) {
          if (!D.m3) { D.m3 = 1; if (window.HH_SFX) window.HH_SFX('scream'); }
          var k2 = (u - 2.0) / 0.5; setXZ(mon.g, P.x - fx * (1.2 - k2 * 0.1), gy, P.z - fz * (1.2 - k2 * 0.1), ry); mon.arms[0].setLocalEulerAngles(-52 - k2 * 8, 0, 2); mon.arms[1].setLocalEulerAngles(-52 - k2 * 8, 0, -2);
          setXZ(girl.g, P.x + Math.sin(t * 60) * 0.03, gy + k2 * 0.15, P.z, ry); girl.g.rotateLocal(-k2 * 10, 0, 0); girl.arms[0].setLocalEulerAngles(-150, 0, 20); girl.arms[1].setLocalEulerAngles(-150, 0, -20);
          red.style.opacity = 0.5 + k2 * 0.4;
        } else if (u < 3.6) {
          var s = u - 2.5, back = 0.1 + s * s * 5.5, rise = 0.15 + Math.min(0.5, s * 0.6);
          setXZ(mon.g, P.x - fx * (1.1 + back), gy, P.z - fz * (1.1 + back), ry); mon.arms[0].setLocalEulerAngles(-60, 0, 2); mon.arms[1].setLocalEulerAngles(-60, 0, -2);
          setXZ(girl.g, P.x - fx * back + Math.sin(t * 60) * 0.03, gy + rise, P.z - fz * back, ry); girl.g.rotateLocal(-12 - s * 20, 0, 0); girl.arms[0].setLocalEulerAngles(-170 + Math.sin(t * 25) * 20, 0, 30); girl.arms[1].setLocalEulerAngles(-170 - Math.sin(t * 25) * 20, 0, -30);
          girl.legs[0].setLocalEulerAngles(Math.sin(t * 20) * 40, 0, 0); girl.legs[1].setLocalEulerAngles(-Math.sin(t * 20) * 40, 0, 0);
          if (s > 0.6 && !D.m4) { D.m4 = 1; if (window.HH_SFX) window.HH_SFX('thump'); }
        } else if (u < 4.6) { red.style.opacity = 0.9; blk.style.opacity = Math.min(1, (u - 3.6) * 1.2); girl.g.enabled = false; mon.g.enabled = false; }
        else if (u < 8.0) { red.style.opacity = 0; blk.style.opacity = 1; if (!D.m5) { D.m5 = 1; if (window.HH_SFX) window.HH_SFX('whisper'); } }
        else { D.on = false; D.m1 = D.m2 = D.m3 = D.m4 = D.m5 = 0; blk.style.opacity = 0; red.style.opacity = 0; girl.g.enabled = false; mon.g.enabled = false; girl.setFace(0); torch.enabled = true; girl.legs[0].setLocalEulerAngles(0, 0, 0); girl.legs[1].setLocalEulerAngles(0, 0, 0); if (D.onEnd) D.onEnd(); else setMode('house'); }
      };
      window.HH_DIE = D.start;
      var fa = [-1, 1].map(function (sg) { var p = pivotAt(sg * 0.2, -0.3, -0.5, cam); p.setLocalEulerAngles(-72, 0, sg * -10); cyl(0.012, 0.24, mSkin, 0, 0.12, 0, p); for (var f = 0; f < 4; f++) { var fg = cyl(0.004, 0.1, mSkin, (f - 1.5) * 0.009, 0.28, 0, p); fg.setLocalEulerAngles(-10, 0, (f - 1.5) * 7); } return p; });
      updaters.push(function () { var b = Math.sin(T * 1.6) * 2; fa[0].setLocalEulerAngles(-72 + b, 0, 10); fa[1].setLocalEulerAngles(-72 - b, 0, -10); fa.forEach(function (p) { p.enabled = !(D.on) && !hidden && !window.__PV; }); });

      // ---------- interactive preview (?preview=2) ----------
      if (/[?&]preview=2/.test(location.search)) {
        var PV = { cx: 14, cz: 12 }; window.__PV = PV;
        var gx = PV.cx, gz = PV.cz, hd = 180, walking = false, turn = 0, orbit = true, camA = 0.6, camP = 0.18, camD = 3.0, camDT = 3.0, scareT = -1, status = 'وقوف', wt = 0, idleT = 0;
        function say(s) { status = s; stEl.textContent = s; }
        var bar = document.createElement('div'); bar.style.cssText = 'position:absolute;left:0;right:0;bottom:0;z-index:30;pointer-events:auto;display:flex;flex-wrap:wrap;justify-content:center;gap:6px;padding:8px 6px 10px;background:linear-gradient(transparent,rgba(0,0,0,.85) 40%);font-family:Tahoma,Arial;touch-action:manipulation;direction:rtl';
        var stEl = document.createElement('div'); stEl.style.cssText = 'position:absolute;left:0;right:0;top:34px;text-align:center;color:#c88;font:bold 16px Tahoma,Arial;z-index:30;pointer-events:none;text-shadow:0 0 6px #000'; ui.appendChild(stEl);
        function btn(label, fn, hold) { var b = document.createElement('button'); b.textContent = label; b.style.cssText = 'pointer-events:auto;flex:1 1 22%;min-width:78px;max-width:150px;height:50px;font:bold 15px Tahoma,Arial;color:#eee;background:#2a1414;border:1px solid #733;border-radius:10px;touch-action:manipulation;user-select:none;-webkit-user-select:none'; if (hold) { var on_ = 0, go = function (e) { e.preventDefault(); if (!on_) { on_ = 1; fn(1); } }, no = function () { if (on_) { on_ = 0; fn(0); } }; b.addEventListener('touchstart', go, { passive: false }); b.addEventListener('mousedown', go); ['touchend', 'touchcancel', 'mouseup', 'mouseleave'].forEach(function (n) { b.addEventListener(n, no); }); } else { var last_ = 0, hit = function (e) { e.preventDefault(); var n = Date.now(); if (n - last_ < 350) return; last_ = n; fn(); }; b.addEventListener('touchend', hit, { passive: false }); b.addEventListener('click', hit); } bar.appendChild(b); return b; }
        btn('🚶 مشي', function () { if (D.on) return; walking = true; scareT = -1; say('تمشي'); });
        btn('✋ وقوف', function () { if (D.on) return; walking = false; turn = 0; say('واقفة'); });
        btn('↶ يمين', function (d) { turn = d ? -1 : 0; }, true);
        btn('↷ يسار', function (d) { turn = d ? 1 : 0; }, true);
        btn('😱 رعب', function () { if (D.on || scareT >= 0) return; walking = false; turn = 0; scareT = 0; say('وجهها يظهر'); if (window.HH_SFX) { window.HH_SFX('stinger'); } });
        btn('☠ مشهد الموت', function () { if (D.on) return; walking = false; turn = 0; scareT = -1; say('مشهد الموت'); st.x = gx; st.z = gz; st.y = 0; st.yaw = (hd - 180) / 57.2958; st.pitch = 0; D.onEnd = function () { st.x = 14; st.z = 12; st.lvl = 0; st.y = 0; gx = 14; gz = 12; say('واقفة'); }; D.start(false, true); });
        btn('🔄 دوران الكاميرا', function () { orbit = !orbit; say(orbit ? 'الكاميرا تدور' : 'الكاميرا ثابتة (اسحب بإصبعك للتحريك)'); });
        btn('🔍 قريب', function () { camDT = Math.max(1.3, camDT - 0.8); });
        btn('🔭 بعيد', function () { camDT = Math.min(7, camDT + 0.8); });
        btn('👤 الوجه', function () { camDT = 1.2; camP = 0.0; camA = 0; orbit = false; hd = 0; say('الوجه'); });
        var jsT2 = -1, jsCd2 = 8, jsAcc = 0, jsAccT = 0, lastA = camA;
        function jumpscare2() {
          if (D.on || jsT2 >= 0) return;
          walking = false; turn = 0; scareT = -1; orbit = false;
          var cp = cam.getPosition(), f = cam.forward;
          gx = cp.x + f.x * 1.1; gz = cp.z + f.z * 1.1;
          var dxr = gx - PV.cx, dzr = gz - PV.cz, dr = Math.hypot(dxr, dzr); if (dr > 3) { gx = PV.cx + dxr / dr * 3; gz = PV.cz + dzr / dr * 3; }
          hd = Math.atan2(cp.x - gx, cp.z - gz) * 57.2958;
          camDT = 1.0; jsT2 = 0; say('ظهرت فجأة!');
          if (window.HH_SFX) { window.HH_SFX('stinger'); window.HH_SFX('scream'); }
        }
        btn('⚡ تخلع', jumpscare2);
        ui.appendChild(bar); say('واقفة');
        var fsb0 = document.getElementById('hh_fs');
        if (fsb0) { fsb0.style.cssText = 'pointer-events:auto;flex:1 1 22%;min-width:78px;max-width:150px;height:50px;font:bold 15px Tahoma,Arial;color:#ffe9b0;background:#141a2a;border:1px solid #467;border-radius:10px;touch-action:manipulation;user-select:none;-webkit-user-select:none'; bar.appendChild(fsb0); }
        var dragging = false, lx0 = 0, ly0 = 0;
        var stl = document.createElement('style'); stl.textContent = '#hh_stick,#hh_act{display:none !important}'; document.head.appendChild(stl); cv.style.touchAction = 'none';
        cv.addEventListener('touchstart', function (e) { var t = e.touches[0]; dragging = true; lx0 = t.clientX; ly0 = t.clientY; orbit = false; }, { passive: true });
        cv.addEventListener('touchmove', function (e) { if (!dragging) return; var t = e.touches[0]; camA -= (t.clientX - lx0) * 0.008; camP = Math.max(-0.1, Math.min(1.0, camP + (t.clientY - ly0) * 0.006)); lx0 = t.clientX; ly0 = t.clientY; }, { passive: true });
        window.addEventListener('touchend', function () { dragging = false; });
        cv.addEventListener('mousedown', function (e) { dragging = true; lx0 = e.clientX; ly0 = e.clientY; orbit = false; });
        window.addEventListener('mouseup', function () { dragging = false; });
        window.addEventListener('mousemove', function (e) { if (!dragging) return; camA -= (e.clientX - lx0) * 0.008; camP = Math.max(-0.1, Math.min(1.0, camP + (e.clientY - ly0) * 0.006)); lx0 = e.clientX; ly0 = e.clientY; });
        PV.tick = function (dt) {
          idleT += dt; torch.enabled = true; st.x = gx; st.z = gz; st.y = 0; st.lvl = 0; red.style.opacity = scareT >= 0 ? 0.5 * Math.max(0, 1 - Math.abs(scareT - 1.0)) : 0; blk.style.opacity = 0;
          var g = girl; g.g.enabled = true; mon.g.enabled = false;
          if (scareT >= 0) { scareT += dt; var q = scareT; g.setFace(q > 0.08 ? Math.min(1, (q - 0.08) * 8) : 0); if (q > 2.6) { g.setFace(Math.max(0, 1 - (q - 2.6) * 3)); } if (q > 3.2) { scareT = -1; g.setFace(0); say('واقفة'); } }
          var dA2 = camA - lastA; lastA = camA; jsAccT += dt; if (jsAccT > 1.2) { jsAcc = 0; jsAccT = 0; } if (!orbit) jsAcc += Math.abs(dA2);
          if (jsCd2 > 0) jsCd2 -= dt;
          if (jsT2 >= 0) {
            jsT2 += dt; g.setFace(1); red.style.opacity = Math.max(0, 0.6 * (1 - jsT2 / 1.6));
            g.hp.setLocalEulerAngles(-10, 0, 0); g.arms[0].setLocalEulerAngles(-70, 0, 25); g.arms[1].setLocalEulerAngles(-70, 0, -25);
            if (jsT2 > 1.6) { jsT2 = -1; g.setFace(0); red.style.opacity = 0; say('واقفة'); }
          } else if (!orbit && jsCd2 <= 0 && jsAcc > 2.1 && Math.random() < 0.35) { jsAcc = 0; jsCd2 = 30; jumpscare2(); }
          if (turn) hd += turn * 90 * dt;
          if (walking) {
            wt += dt * 2.6; var dxc = gx - PV.cx, dzc = gz - PV.cz; if (Math.hypot(dxc, dzc) > 2.3) { var want = Math.atan2(-dxc, -dzc) * 57.2958; var df = ((want - hd + 540) % 360) - 180; hd += Math.max(-120 * dt, Math.min(120 * dt, df)); }
            var sp = 0.85 * dt; gx += Math.sin(hd / 57.2958) * sp; gz += Math.cos(hd / 57.2958) * sp;
          } else wt *= 0.9;
          var sw = Math.sin(wt) * 28 * (walking ? 1 : 0.0);
          g.legs[0].setLocalEulerAngles(sw, 0, 0); g.legs[1].setLocalEulerAngles(-sw, 0, 0);
          var jit = (Math.sin(idleT * 3.1) > 0.97 ? 6 : 0);
          if (scareT < 0) { g.arms[0].setLocalEulerAngles(-sw * 0.5, 0, 5 + Math.sin(idleT * 1.1) * 2); g.arms[1].setLocalEulerAngles(sw * 0.5, 0, -5 - Math.sin(idleT * 1.1) * 2); g.hp.setLocalEulerAngles(8 + Math.sin(idleT * 0.7) * 4, Math.sin(idleT * 0.45) * 12 + jit, 17 + Math.sin(idleT * 0.9) * 5); g.bd.setLocalEulerAngles(5 + Math.abs(Math.sin(wt)) * 2, 0, Math.sin(wt) * (walking ? 4 : 0.5)); }
          else { var q2 = scareT, lung = q2 > 0.6 && q2 < 2.6 ? 1 : 0; g.hp.setLocalEulerAngles(-10 * lung, 0, lung ? 0 : 17); g.bd.setLocalEulerAngles(lung ? 14 : 5, 0, 0); g.arms[0].setLocalEulerAngles(-70 * lung, 0, 20 * lung + 5); g.arms[1].setLocalEulerAngles(-70 * lung, 0, -20 * lung - 5); }
          setXZ(g.g, gx, 0 + (walking ? Math.abs(Math.sin(wt)) * 0.02 : 0), gz, hd);
          if (orbit) camA += dt * 0.35;
          var lungeK = (scareT > 0.6 && scareT < 2.6) ? 1 : 0; if (lungeK) camDT = 1.0; else if (scareT < 0 && camDT < 1.1) camDT = 1.2;
          camD += (camDT - camD) * Math.min(1, dt * 5);
          var ca = camA + hd / 57.2958, shk = (lungeK || (jsT2 >= 0 && jsT2 < 1.2)) ? 0.035 : 0;
          if (lungeK) ca = hd / 57.2958;
          var hy = lungeK ? 1.55 : 1.05, cyy = lungeK ? 1.5 : 0.35 + camD * Math.sin(camP) + 0.9;
          cam.setPosition(gx + Math.sin(ca) * camD * Math.cos(camP) + (Math.random() - 0.5) * shk, cyy + (Math.random() - 0.5) * shk, gz + Math.cos(ca) * camD * Math.cos(camP));
          cam.lookAt(gx, hy, gz);
        };
      }
    })();
    window.HH = { die: function () { window.HH_DIE(); }, items: items, hides: hides, pushes: pushes, target: target, use: interact, ROOMS: ROOMS, setMode: setMode, st: st, cam: cam, inter: inter, colliders: colliders, torch: torch, kLamp: kLamp, lLamp: lLamp };
    setInterval(function () { document.title = 'P ' + st.x.toFixed(1) + ',' + st.z.toFixed(1) + ' y' + st.y.toFixed(1) + ' L' + st.lvl + ' inv:' + Object.keys(NEWH_INV).filter(function (k) { return NEWH_INV[k]; }).join('+') + ' ' + (tgtNow ? tgtNow.label : '') + ' E:' + (window.__NERR || []).join(';') + ' T:' + (window.__tapDbg || ''); }, 300); document.title = 'HH built'; console.log('HH built: whole house, colliders ' + colliders.length + ', interactives ' + inter.length);
  }
})();
