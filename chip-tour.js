/* Scroll tour of the op amp chip. The model is extruded from the submitted GDS;
   each step on the right sets how far the layers are pulled apart, which layers
   are lit, where the camera looks, and which labels show. */
(function () {
  'use strict';

  var host = document.getElementById('tourView');
  if (!host) return;
  var steps = Array.prototype.slice.call(document.querySelectorAll('.tour-step'));
  var legend = Array.prototype.slice.call(document.querySelectorAll('#tourLegend li[data-g]'));
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* model geometry, from the GLB build: layer -> [top surface, offset when fully apart] (m) */
  var LAYER = {
    substrate: [0.0, -1.14], comp: [0.0035, -0.76], nwell: [0.0003, -0.76], poly: [0.0095, -0.38],
    cont: [0.0215, 0], metal1: [0.0315, 0], via1: [0.0445, 0.38], metal2: [0.0545, 0.38],
    via2: [0.0675, 0.76], metal3: [0.0785, 0.76], via3: [0.0915, 1.14], metal4: [0.1075, 1.14]
  };
  var GROUP = {
    m4: ['metal4', 'via3'], m3: ['metal3', 'via2'], m2: ['metal2', 'via1'], m1: ['metal1', 'cont'],
    poly: ['poly'], active: ['comp', 'nwell'], sub: ['substrate']
  };
  var ALL = ['m4', 'm3', 'm2', 'm1', 'poly', 'active', 'sub'];
  var CX = 173.32, CY = 162.68, SC = 0.01;   // GDS um -> model m, about the tile centre

  // layout point (um) on a layer -> model position at explode amount e
  function P(x, y, layer, e) {
    var L = LAYER[layer];
    return [(x - CX) * SC, L[0] + L[1] * e + 0.004, -(y - CY) * SC];
  }

  /* labels: GDS coordinates of the real blocks */
  var HS = [
    { id: 'vgnd',  s: [3], x: 196.4, y: 250, l: 'metal4', t: 'VGND strap', left: true },
    { id: 'vdpwr', s: [3], x: 262,   y: 250, l: 'metal4', t: 'VDPWR, M4 mesh' },
    { id: 'm3m',   s: [3], x: 60,    y: 40,  l: 'metal3', t: 'M3 mesh' },
    { id: 'ua0', s: [4], x: 327.3, y: 2, l: 'metal4', t: 'ua[0] vin_p' },
    { id: 'ua1', s: [4], x: 283.6, y: 2, l: 'metal4', t: 'ua[1] vin_n', low: true },
    { id: 'ua2', s: [4], x: 240.0, y: 2, l: 'metal4', t: 'ua[2] vout' },
    { id: 'ua3', s: [4], x: 196.3, y: 2, l: 'metal4', t: 'ua[3] vbias_in', low: true },
    { id: 'mos', s: [5], x: 188, y: 112, l: 'poly',   t: 'MOS decap, 3 × NMOS' },
    { id: 'mom', s: [5], x: 188, y: 167, l: 'metal2', t: 'MOM decap, M1 to M4' },
    { id: 'bias', s: [6], x: 262,   y: 56, l: 'poly', t: 'Bias generator', left: true },
    { id: 'core', s: [6], x: 321.7, y: 69, l: 'poly', t: 'Amplifier core' },
    { id: 'r1', s: [7], left: true, x: 289.4, y: 91, l: 'comp', t: 'PMOS mirror', xm: 'XM9 / XM10' },
    { id: 'r2', s: [7], left: true, x: 289.4, y: 80, l: 'comp', t: 'PMOS cascodes', xm: 'XM2 / XM8' },
    { id: 'r3', s: [7], left: true, x: 289.4, y: 69, l: 'comp', t: 'NMOS cascodes', xm: 'XM5 / XM4' },
    { id: 'r4', s: [7], left: true, x: 289.4, y: 59, l: 'comp', t: 'Input pair', xm: 'XM7 / XM1' },
    { id: 'r5', s: [7], left: true, x: 289.4, y: 47, l: 'comp', t: 'Tail', xm: 'XM3' }
  ];

  /* per step (00 title, 01 numbers, then the layers): explode amount, lit groups, camera (theta, phi, radius m), target (GDS x, y, layer) */
  var STEP = [
    { e: 0,    on: ALL,                              th: -40, ph: 62, r: 8.2, spin: true },
    { e: 0.35, on: ALL,                              th: -36, ph: 63, r: 9.4, spin: true },
    { e: 1,    on: ALL,                              th: -32, ph: 64, r: 10.5, spin: true },
    { e: 0.55, on: ['m4', 'm3'],                     th: -20, ph: 54, r: 8.4, tg: [173, 170, 'metal3'] },
    { e: 0.35, on: ['m4', 'm3', 'm2'],               th: 6,   ph: 56, r: 4.0, tg: [262, 12, 'metal3'] },
    { e: 0.8,  dim: 0, on: ['m2', 'm1', 'poly', 'active'],   th: -30, ph: 50, r: 3.6, tg: [160, 130, 'metal1'] },
    { e: 0.8,  dim: 0, on: ['m1', 'poly', 'active'],         th: -14, ph: 46, r: 2.5, tg: [291, 68, 'poly'] },
    { e: 0.8,  dim: 0, on: ['poly', 'active'],               th: -8,  ph: 40, r: 1.7, tg: [296, 69, 'comp'] },
    { e: 0,    on: ALL,                              th: 30,  ph: 62, r: 9.6, spin: true }
  ];

  var mv = null, mats = {}, base = {}, alpha = {}, hsEl = {};
  var cur = 0, shown = 0, started = false, t0 = 0;
  var explode = 0;

  function load() {
    var ready = customElements.get('model-viewer') ? Promise.resolve() : import('./model-viewer.min.js');
    ready.then(function () {
      mv = document.createElement('model-viewer');
      mv.setAttribute('src', host.getAttribute('data-glb'));
      mv.setAttribute('animation-name', 'explode');
      mv.setAttribute('interaction-prompt', 'none');
      mv.setAttribute('environment-image', 'neutral');
      mv.setAttribute('exposure', '1.1');
      mv.setAttribute('shadow-intensity', '0');
      mv.setAttribute('interpolation-decay', '160');
      mv.setAttribute('min-camera-orbit', 'auto 0deg 0.3m');
      mv.setAttribute('max-camera-orbit', 'auto 180deg 30m');
      mv.setAttribute('camera-orbit', '-70deg 72deg 8m');
      mv.setAttribute('field-of-view', '30deg');
      mv.setAttribute('disable-zoom', '');
      mv.style.pointerEvents = 'none';
      HS.forEach(function (h) {
        var b = document.createElement('div');
        b.className = 'tour-hs' + (h.left ? ' left' : '') + (h.low ? ' low' : '');
        b.slot = 'hotspot-' + h.id;
        var p = P(h.x, h.y, h.l, 0);
        b.setAttribute('data-position', p[0] + 'm ' + p[1] + 'm ' + p[2] + 'm');
        var sp = document.createElement('span'); sp.textContent = h.t;
        if (h.xm) { var x = document.createElement('em'); x.textContent = '  ' + h.xm; sp.appendChild(x); }
        b.appendChild(sp);
        mv.appendChild(b); hsEl[h.id] = b;
      });
      mv.addEventListener('load', function () {
        mv.model.materials.forEach(function (m) {
          mats[m.name] = m;
          base[m.name] = m.pbrMetallicRoughness.baseColorFactor.slice();
          alpha[m.name] = 1;
        });
        host.classList.add('ready');
        started = true; t0 = performance.now();
      });
      host.appendChild(mv);
    });
  }

  // start loading a little before the tour is on screen
  new IntersectionObserver(function (es, obs) {
    if (!es[0].isIntersecting) return;
    obs.disconnect(); load();
  }, { rootMargin: '400px 0px' }).observe(host);

  var stage = document.querySelector('.tour-stage');
  var narrow = window.matchMedia('(max-width: 860px)');
  // keep the sticky chip just under the site header, whatever height it wraps to
  var header = document.querySelector('.site-header');
  function placeStage() {
    if (!stage || !header) return;
    var h = header.getBoundingClientRect().height;
    stage.style.top = (narrow.matches ? h : h + 12) + 'px';
    if (!narrow.matches) stage.style.height = 'calc(100vh - ' + Math.round(h + 40) + 'px)';
    else stage.style.height = '';
  }
  placeStage();
  window.addEventListener('resize', placeStage);
  function pickStep() {
    // narrow screens: the chip sits on top, so read the step in the space below it
    var mid = window.innerHeight * 0.5, best = 0, bd = 1e9;
    if (narrow.matches && stage) mid = (stage.getBoundingClientRect().bottom + window.innerHeight) / 2;
    for (var i = 0; i < steps.length; i++) {
      var r = steps[i].getBoundingClientRect();
      var d = Math.abs((r.top + r.bottom) / 2 - mid);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  function setStep(i) {
    if (i === shown) return;
    shown = i;
    steps.forEach(function (s, k) { s.classList.toggle('on', k === i); });
    var on = STEP[i].on;
    legend.forEach(function (li) { li.classList.toggle('on', on.indexOf(li.getAttribute('data-g')) >= 0); });
    HS.forEach(function (h) { hsEl[h.id] && hsEl[h.id].classList.toggle('on', h.s.indexOf(i) >= 0); });
  }
  steps.length && (shown = -1, setStep(0));

  function frame(now) {
    cur = pickStep();
    setStep(cur);
    if (mv && started) {
      var st = STEP[cur];
      var secs = (now - t0) / 1000;

      // layers ease toward the step's explode amount
      var k = reduce ? 1 : 0.06;
      explode += (st.e - explode) * k;
      if (Math.abs(st.e - explode) < 0.0005) explode = st.e;
      mv.currentTime = Math.min(0.999, Math.max(0, explode));

      // camera
      var th = st.th + (st.spin && !reduce ? secs * 3 : 0);
      mv.cameraOrbit = th.toFixed(2) + 'deg ' + st.ph + 'deg ' + st.r + 'm';
      if (st.tg) {
        var tp = P(st.tg[0], st.tg[1], st.tg[2], st.e);
        mv.cameraTarget = tp[0].toFixed(3) + 'm ' + tp[1].toFixed(3) + 'm ' + tp[2].toFixed(3) + 'm';
      } else mv.cameraTarget = '0m 0m 0m';

      // lit vs dimmed layers
      var lit = {};
      st.on.forEach(function (g) { GROUP[g].forEach(function (n) { lit[n] = 1; }); });
      Object.keys(mats).forEach(function (n) {
        var want = lit[n] ? 1 : (st.dim === undefined ? 0.045 : st.dim);
        var a = alpha[n] + (want - alpha[n]) * (reduce ? 1 : 0.12);
        if (Math.abs(want - a) < 0.004) a = want;
        if (a !== alpha[n]) {
          alpha[n] = a;
          var m = mats[n], c = base[n];
          m.setAlphaMode(a > 0.995 ? 'OPAQUE' : 'BLEND');
          m.pbrMetallicRoughness.setBaseColorFactor([c[0], c[1], c[2], a]);
        }
      });

      // labels ride on their layer
      HS.forEach(function (h) {
        if (h.s.indexOf(cur) < 0) return;
        var p = P(h.x, h.y, h.l, explode);
        mv.updateHotspot({ name: 'hotspot-' + h.id, position: p[0].toFixed(4) + 'm ' + p[1].toFixed(4) + 'm ' + p[2].toFixed(4) + 'm' });
      });
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
