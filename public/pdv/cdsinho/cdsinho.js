/* ============================================================
   CDSinho — mascote 3D do CDS Sistemas
   ------------------------------------------------------------
   Módulo autossuficiente: sem framework, sem CDN, sem build.
   Funciona offline, em file:// e no renderer Chromium do
   Electron (Windows). O personagem é vídeo 3D de verdade
   (um clipe por estado, gravado em fundo verde); o fundo é
   removido quadro a quadro no canvas, então ele vive solto
   na tela, sem card nem moldura, e não bloqueia a venda
   (pointer-events só no corpo dele).

   Uso:
     <link rel="stylesheet" href="cdsinho/cdsinho.css">
     <script src="cdsinho/cdsinho.js"></script>
     <script>
       CDSinho.init({ assets: "cdsinho/assets/" });
       CDSinho.sucesso("Venda finalizada!");
       CDSinho.erro("SEFAZ fora do ar.", "NFC-e rejeitada");
       CDSinho.transmitindoNFCe();   // vai ao centro e aguarda
       CDSinho.nfceAutorizada();     // comemora e volta ao lugar
       CDSinho.acenar();
       CDSinho.destruir();
     </script>

   Se os vídeos não carregarem, o mascote se esconde sozinho
   e todas as chamadas viram no-op: o PDV nunca quebra por
   causa dele. Detalhes em README.md e ELECTRON.md.
   ============================================================ */
(function (global) {
  "use strict";

  var VERSAO = "1.0.0";

  /* Clipes por estado (pasta "assets"). Andando tem um clipe por
     direção: o logo CDS no peito nunca fica espelhado. */
  var CLIPS = {
    "parado": "parado.mp4",
    "acenando": "acenando.mp4",
    "andando-direita": "andando-direita.mp4",
    "andando-esquerda": "andando-esquerda.mp4",
    "feliz": "feliz.mp4",
    "triste": "triste.mp4",
    "sentado": "sentado.mp4",
    "dormindo": "dormindo.mp4"
  };
  var POSTER = "poster-parado.webp";
  var POSE_CLIP = {
    parado: "parado", acenando: "acenando", arrastado: "acenando",
    comemorando: "feliz", triste: "triste",
    sentado: "sentado", dormindo: "dormindo"
  };

  /* Quadro aprovado: canvas 480x980 para o clipe 360x874, aqui
     desenhado em metade da resolução (240x490), com respiro nas
     laterais, no topo e embaixo dos pés. Dormindo: 828x300
     para o clipe 744x252, desenhado em 414x150. */
  var CLIP_W = 180, CLIP_H = 437, PAD_X = 30, PAD_Y = 14;
  var SLEEP_W = 372, SLEEP_H = 126, SLEEP_PAD_X = 21, SLEEP_PAD_Y = 12;

  var FRASES_PADRAO = [
    "Tô aqui de olho no caixa! 👀 Precisou, é só chamar.",
    "Fiscal e gerencial num sistema só — é o CDS! 💪",
    "Bora vender! O Cariri inteiro tá esperando. 🚀",
    "Suporte de verdade, de gente daqui. Isso é CDS Sistemas! ❤️",
    "Me arrasta pra onde quiser na tela, eu fico quietinho lá! 📍"
  ];

  /* Pasta do próprio script: o padrão dos assets é "<pasta do
     cdsinho.js>/assets/", então basta copiar a pasta cdsinho/
     inteira e chamar CDSinho.init() sem caminho nenhum. */
  var scriptBase = "";
  try {
    var cs = document.currentScript;
    if (cs && cs.src) scriptBase = cs.src.replace(/[^/]*$/, "");
  } catch (e) { /* sem currentScript: usa o caminho relativo padrão */ }

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  /* Remove o fundo verde de um quadro desenhado no canvas auxiliar.
     Fundo: verde dominante. Personagem: amarelo, pele, jeans,
     branco e preto têm o verde abaixo do vermelho ou do azul. */
  function keyFrame(ctx, x, y, w, h) {
    var img = ctx.getImageData(x, y, w, h), d = img.data;
    for (var i = 0; i < d.length; i += 4) {
      var r = d[i], g = d[i + 1], b = d[i + 2];
      var m = r > b ? r : b;
      var key = g - m;
      if (key > 16) {
        var a = 1 - (key - 16) / 42;
        d[i + 3] = a <= 0 ? 0 : (a * 255) | 0;
        if (g > m + 16) d[i + 1] = m + 16; /* tira o reflexo verde da borda */
      }
    }
    ctx.putImageData(img, x, y);
  }

  function el(tag, cls, parent) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (parent) parent.appendChild(n);
    return n;
  }

  /* ================= Instância ================= */

  function CDSinho(opcoes) {
    opcoes = opcoes || {};
    this.op = {
      assets: opcoes.assets || opcoes.assetsPath ||
        (scriptBase ? scriptBase + "assets/" : "cdsinho/assets/"),
      altura: opcoes.altura || opcoes.tamanho || opcoes.height || 188,
      alturaFixa: !!opcoes.alturaFixa,
      posicaoInicial: opcoes.posicaoInicial || {},
      sentadoAposMs: opcoes.sentadoAposMs != null ? opcoes.sentadoAposMs : 20000,
      dormindoAposMs: opcoes.dormindoAposMs != null ? opcoes.dormindoAposMs : 40000,
      saudacao: opcoes.saudacao !== undefined
        ? opcoes.saudacao
        : "Oi! 👋 Sou o CDSinho. Bora vender?",
      frases: (opcoes.frases && opcoes.frases.length) ? opcoes.frases : FRASES_PADRAO,
      zIndex: opcoes.zIndex || 9990,
      overlayNFCe: opcoes.overlayNFCe !== false,
      estaOcupado: typeof opcoes.estaOcupado === "function" ? opcoes.estaOcupado : null,
      aoClicar: typeof opcoes.aoClicar === "function" ? opcoes.aoClicar : null
    };
    if (this.op.assets.slice(-1) !== "/") this.op.assets += "/";

    this.reducedMotion = opcoes.reduzirMovimento != null
      ? !!opcoes.reduzirMovimento
      : !!(global.matchMedia &&
           global.matchMedia("(prefers-reduced-motion: reduce)").matches);

    /* Estado do personagem */
    this.cx = 48;                 /* centro horizontal (px da esquerda) */
    this.ground = 16;             /* distância do chão (px de baixo) */
    this.facing = 1;              /* 1 = direita, -1 = esquerda */
    this.pose = "parado";
    this.state = "pause";         /* pause | walk | look */
    this.stateUntil = 0;
    this.lookFlipAt = 0;
    this.tx = 0; this.tGround = 16; this.speed = 86;
    this.walkPurpose = "auto"; this.onArrive = null;
    this.reactUntil = 0;
    this.dragging = false;
    this.nfc = false;
    this.nfcHome = null;
    this.idleStage = 0;           /* 0 ativo, 1 sentado, 2 dormindo */
    this.falhou = false;
    this.destruido = false;
    this.phraseIdx = 0;
    this.justDragged = false;
    this.lastTs = 0;
    this.currentClip = null;
    this.lastVideoTime = -1;
    this.lastDrawnTime = -1;
    this.fadeUntil = 0;
    this.fadeDur = 280;
    this._timers = [];
    this._listeners = [];

    this._buildDom();
    this._buildClips();
    this._bind();

    /* Posição inicial: canto inferior (esquerdo por padrão), acenando */
    var pi = this.op.posicaoInicial;
    if (pi.x === "direita") this.cx = global.innerWidth - 48;
    else if (typeof pi.x === "number") this.cx = pi.x;
    this.ground = typeof pi.chao === "number" ? pi.chao : this._laneGround();
    /* Sem clamp aqui: nasce encostado no canto, como no protótipo aprovado */
    this.stateUntil = performance.now() + 4200;
    this._applyHeight();
    this._render();
    this._setPose("acenando");
    this._drawFrame(performance.now(), true);
    this.wrap.classList.add("cdsinho-ready");

    var self = this;
    this._raf = requestAnimationFrame(function (ts) { self._tick(ts); });
    this._scheduleIdle();

    if (this.op.saudacao) {
      this._later(function () {
        if (!self.nfc && self.idleStage === 0)
          self._say(self.op.saudacao, "happy", 5200);
      }, 350);
    }
    /* Se nenhum clipe ficar pronto, esconde sem quebrar o PDV */
    this._later(function () {
      var algumPronto = false;
      for (var nome in self.clips)
        if (self.clips[nome].readyState >= 2) { algumPronto = true; break; }
      if (!algumPronto) self._fail("nenhum clipe carregou");
    }, 9000);
  }

  /* ---------- DOM ---------- */

  CDSinho.prototype._buildDom = function () {
    var wrap = el("div", "cdsinho-wrap");
    wrap.style.setProperty("--cdsinho-z", String(this.op.zIndex));
    wrap.setAttribute("aria-hidden", "false");

    this.speech = el("div", "cdsinho-speech cdsinho-hidden", wrap);
    this.speech.setAttribute("role", "status");
    this.speech.setAttribute("aria-live", "polite");

    var frame = el("span", "cdsinho-frame", wrap);
    this.canvas = el("canvas", "cdsinho-canvas", frame);
    this.canvas.width = 240; this.canvas.height = 490;
    this.canvas.setAttribute("role", "img");
    this.canvas.setAttribute("aria-label",
      "CDSinho em 3D: menininho de cabelo preto penteado de lado, camisa polo " +
      "amarela com logo CDS, gravata borboleta preta, suspensórios, bermuda " +
      "jeans e tênis branco");
    this.sleepCanvas = el("canvas", "cdsinho-sleep", frame);
    this.sleepCanvas.width = 414; this.sleepCanvas.height = 150;
    this.sleepCanvas.setAttribute("aria-hidden", "true");

    el("span", "cdsinho-shadow", wrap).setAttribute("aria-hidden", "true");

    var alertBadge = el("span", "cdsinho-alert-badge", wrap);
    alertBadge.textContent = "!";
    alertBadge.setAttribute("aria-hidden", "true");
    var okBadge = el("span", "cdsinho-ok-badge", wrap);
    okBadge.innerHTML =
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" ' +
      'stroke="currentColor" stroke-width="3.2" stroke-linecap="round" ' +
      'stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M4 12.5 9.5 18 20 6.5"/></svg>';
    okBadge.setAttribute("aria-hidden", "true");

    var zzz = el("span", "cdsinho-zzz", wrap);
    zzz.setAttribute("aria-hidden", "true");
    ["cdsinho-z1", "cdsinho-z2", "cdsinho-z3"].forEach(function (c, i) {
      var s = el("span", c, zzz);
      s.textContent = i === 2 ? "Z" : "z";
    });
    ["cdsinho-s1", "cdsinho-s2", "cdsinho-s3"].forEach(function (c) {
      el("span", "cdsinho-spark " + c, wrap).setAttribute("aria-hidden", "true");
    });

    this.btn = el("button", "cdsinho-btn", wrap);
    this.btn.type = "button";
    this.btn.setAttribute("aria-label",
      "CDSinho, mascote do CDS Sistemas — toque para interagir ou arraste para mover");

    this.pill = el("div", "cdsinho-nfc-pill", wrap);
    this.pill.setAttribute("role", "status");
    this.pill.setAttribute("aria-live", "polite");
    this.pillTitle = el("div", "cdsinho-nfc-pill-title", this.pill);
    this.pillTitle.textContent = "Transmitindo NFC-e...";
    var bar = el("div", "cdsinho-nfc-bar", this.pill);
    bar.setAttribute("aria-hidden", "true");
    el("i", "", bar);

    this.overlay = el("div", "cdsinho-nfc-overlay");
    this.overlay.style.zIndex = String(this.op.zIndex - 1);
    this.overlay.setAttribute("aria-hidden", "true");

    this.videosBox = el("div", "cdsinho-videos");
    this.videosBox.setAttribute("aria-hidden", "true");

    document.body.appendChild(this.overlay);
    document.body.appendChild(wrap);
    document.body.appendChild(this.videosBox);
    this.wrap = wrap;

    this.ctx = this.canvas.getContext("2d");
    this.sleepCtx = this.sleepCanvas.getContext("2d");
    this.off = document.createElement("canvas");
    this.off.width = 240; this.off.height = 490;
    this.offCtx = this.off.getContext("2d", { willReadFrequently: true });
    this.snap = document.createElement("canvas");
    this.snap.width = 240; this.snap.height = 490;
    this.snapCtx = this.snap.getContext("2d");
    this.sleepOff = document.createElement("canvas");
    this.sleepOff.width = 414; this.sleepOff.height = 150;
    this.sleepOffCtx = this.sleepOff.getContext("2d", { willReadFrequently: true });
  };

  CDSinho.prototype._buildClips = function () {
    var self = this;
    this.clips = {};
    Object.keys(CLIPS).forEach(function (nome) {
      var v = document.createElement("video");
      v.src = self.op.assets + CLIPS[nome];
      v.muted = true;
      v.loop = true;
      v.playsInline = true;
      v.setAttribute("playsinline", "");
      v.setAttribute("muted", "");
      v.preload = (nome === "sentado" || nome === "dormindo") ? "metadata" : "auto";
      v.addEventListener("error", function () {
        v.dataset.cdsinhoFailed = "1";
        if (nome === "parado" || nome === "acenando") {
          var outro = self.clips[nome === "parado" ? "acenando" : "parado"];
          if (!outro || outro.dataset.cdsinhoFailed)
            self._fail("clipes principais não carregaram");
        }
      });
      self.videosBox.appendChild(v);
      self.clips[nome] = v;
    });

    /* Poster imediato enquanto o primeiro clipe carrega */
    var poster = new Image();
    poster.onload = function () {
      if (!self.currentClip || self.currentClip.readyState < 2) {
        self.ctx.clearRect(0, 0, 240, 490);
        self.ctx.drawImage(poster, PAD_X, PAD_Y, CLIP_W, CLIP_H);
      }
    };
    poster.src = this.op.assets + POSTER;
  };

  CDSinho.prototype._fail = function (motivo) {
    if (this.falhou || this.destruido) return;
    this.falhou = true;
    this.wrap.classList.add("cdsinho-failed");
    if (global.console && console.warn)
      console.warn("[CDSinho] mascote oculto (" + motivo + "). " +
        "Confira o caminho dos assets: " + this.op.assets);
  };

  /* ---------- Utilidades internas ---------- */

  CDSinho.prototype._later = function (fn, ms) {
    var id = setTimeout(fn, ms);
    this._timers.push(id);
    return id;
  };
  CDSinho.prototype._clearLater = function (id) {
    if (id != null) clearTimeout(id);
  };
  CDSinho.prototype._on = function (target, ev, fn, opts) {
    target.addEventListener(ev, fn, opts);
    this._listeners.push([target, ev, fn, opts]);
  };
  CDSinho.prototype._busy = function () {
    if (!this.op.estaOcupado) return false;
    try { return !!this.op.estaOcupado(); } catch (e) { return false; }
  };
  CDSinho.prototype._laneGround = function () { return 14; };
  CDSinho.prototype._walkBounds = function () {
    var m = global.innerWidth < 760 ? 54 : 66;
    return [m, Math.max(m, global.innerWidth - m)];
  };
  CDSinho.prototype._clampCx = function (x) {
    var b = this._walkBounds();
    return clamp(x, b[0], b[1]);
  };
  CDSinho.prototype._applyHeight = function () {
    var h = this.op.altura;
    if (!this.op.alturaFixa && global.innerWidth < 760) h = Math.min(h, 148);
    this.wrap.style.setProperty("--cdsinho-h", h + "px");
  };

  CDSinho.prototype._render = function () {
    var w = this.wrap.offsetWidth, h = this.wrap.offsetHeight;
    var x = this.cx - w / 2;
    var y = global.innerHeight - this.ground - h;
    this.wrap.style.transform = "translate3d(" + x + "px," + y + "px,0)";
    /* Dormindo perto da borda, o quadro largo desliza pra dentro:
       cabeça e tênis nunca cortam */
    var shift = 0;
    if (this.pose === "dormindo") {
      var half = this.sleepCanvas.offsetWidth / 2;
      if (this.cx - half < 6) shift = 6 - (this.cx - half);
      else if (this.cx + half > global.innerWidth - 6)
        shift = (global.innerWidth - 6) - (this.cx + half);
    }
    this.wrap.style.setProperty("--cdsinho-sleep-shift", shift + "px");
    /* Balão sempre pro lado de dentro da tela */
    this.wrap.classList.toggle("cdsinho-flip", this.cx < global.innerWidth / 2);
    this.wrap.classList.toggle("cdsinho-bubble-below", y < 150);
  };

  /* ---------- Vídeo: fundo verde removido quadro a quadro ---------- */

  CDSinho.prototype._clipForPose = function (pose) {
    var nome = pose === "andando"
      ? (this.facing < 0 ? "andando-esquerda" : "andando-direita")
      : (POSE_CLIP[pose] || "parado");
    var v = this.clips[nome];
    if (v && v.dataset.cdsinhoFailed && nome !== "parado") nome = "parado";
    return nome;
  };

  CDSinho.prototype._snapshot = function (dur) {
    this.snapCtx.clearRect(0, 0, 240, 490);
    this.snapCtx.drawImage(this.off, 0, 0);
    this.fadeDur = dur || 280;
    this.fadeUntil = performance.now() + this.fadeDur;
  };

  CDSinho.prototype._drawFrame = function (ts, force) {
    var v = this.currentClip;
    if (!v || v.readyState < 2 || document.hidden) return;
    if (this.pose === "dormindo") {
      if (!force && v.currentTime === this.lastDrawnTime) return;
      this.lastDrawnTime = v.currentTime;
      this.sleepOffCtx.clearRect(0, 0, 414, 150);
      this.sleepOffCtx.drawImage(v, SLEEP_PAD_X, SLEEP_PAD_Y, SLEEP_W, SLEEP_H);
      keyFrame(this.sleepOffCtx, SLEEP_PAD_X, SLEEP_PAD_Y, SLEEP_W, SLEEP_H);
      this.sleepCtx.clearRect(0, 0, 414, 150);
      this.sleepCtx.drawImage(this.sleepOff, 0, 0);
      return;
    }
    /* Volta do loop: cruza os quadros pra não dar tranco */
    if (v.currentTime < this.lastVideoTime - 0.5) this._snapshot(170);
    this.lastVideoTime = v.currentTime;
    if (!force && v.currentTime === this.lastDrawnTime && ts >= this.fadeUntil) return;
    this.lastDrawnTime = v.currentTime;
    this.offCtx.clearRect(0, 0, 240, 490);
    this.offCtx.drawImage(v, PAD_X, PAD_Y, CLIP_W, CLIP_H);
    keyFrame(this.offCtx, PAD_X, PAD_Y, CLIP_W, CLIP_H);
    this.ctx.clearRect(0, 0, 240, 490);
    this.ctx.drawImage(this.off, 0, 0);
    if (ts < this.fadeUntil) {
      this.ctx.globalAlpha = Math.max(0, (this.fadeUntil - ts) / this.fadeDur);
      this.ctx.drawImage(this.snap, 0, 0);
      this.ctx.globalAlpha = 1;
    }
  };

  CDSinho.prototype._playClip = function (nome) {
    var next = this.clips[nome];
    if (!next) return;
    if (next !== this.currentClip) {
      if (this.pose !== "dormindo") this._snapshot(280);
      if (this.currentClip) this.currentClip.pause();
      this.currentClip = next;
      this.lastVideoTime = -1;
      this.lastDrawnTime = -1;
    }
    var self = this;
    if (this.reducedMotion) {
      var seek = function () {
        try { next.currentTime = (next.duration || 2) * 0.4; } catch (e) {}
        self._drawFrame(performance.now(), true);
      };
      if (next.readyState >= 1) seek();
      else next.addEventListener("loadedmetadata", seek, { once: true });
    } else if (!document.hidden) {
      var p = next.play();
      if (p && p.catch) p.catch(function () { /* autoplay segurado: retoma no 1º toque */ });
    }
  };

  CDSinho.prototype._setPose = function (p) {
    this.pose = p;
    this.wrap.classList.toggle("cdsinho-sleeping", p === "dormindo");
    this.wrap.classList.toggle("cdsinho-sitting", p === "sentado");
    this._playClip(this._clipForPose(p));
    this._drawFrame(performance.now());
    this._render();
  };

  CDSinho.prototype._setFacing = function (dir) {
    if (!dir) return;
    var f = dir < 0 ? -1 : 1;
    if (f === this.facing) return;
    this.facing = f;
    if (this.pose === "andando") this._playClip(this._clipForPose("andando"));
  };
  CDSinho.prototype._faceCenter = function () {
    this._setFacing(this.cx < global.innerWidth / 2 ? 1 : -1);
  };

  /* ---------- Vida própria: passeia, olha, acena ---------- */

  CDSinho.prototype._walkTo = function (x, ground, speed, purpose, cb) {
    this.tx = this._clampCx(x);
    this.tGround = ground;
    this.speed = speed || 86;
    this.walkPurpose = purpose || "auto";
    this.onArrive = cb || null;
    this.state = "walk";
    if (Math.abs(this.tx - this.cx) > 4)
      this._setFacing(this.tx > this.cx ? 1 : -1);
    this._setPose("andando");
    this.wrap.classList.add("cdsinho-walking");
    if (this.reducedMotion) {
      this.cx = this.tx;
      this.ground = this.tGround;
      this._render();
      this._arrive();
    }
  };

  CDSinho.prototype._arrive = function () {
    this.wrap.classList.remove("cdsinho-walking");
    this.state = "pause";
    this.stateUntil = performance.now() + 1600 + Math.random() * 1600;
    var cb = this.onArrive;
    this.onArrive = null;
    if (cb) cb();
    else this._setPose("parado");
  };

  CDSinho.prototype._stopWalking = function () {
    if (this.state === "walk" && this.walkPurpose === "auto") {
      this.state = "pause";
      this.onArrive = null;
      this.wrap.classList.remove("cdsinho-walking");
    }
  };

  CDSinho.prototype._canLive = function (now) {
    return !this.reducedMotion && !this.dragging && !this.nfc &&
      this.idleStage === 0 && now >= this.reactUntil && !this._busy();
  };

  CDSinho.prototype._decideNext = function (now) {
    /* Se foi solto longe do chão, volta andando pra faixa inferior */
    if (Math.abs(this.ground - this._laneGround()) > 8) {
      this._walkTo(this._clampCx(this.cx + this.facing * 150),
        this._laneGround(), 128, "auto");
      return;
    }
    var r = Math.random();
    if (r < 0.52) {
      var b = this._walkBounds(), target = this.cx, tries = 0;
      var minDist = Math.min(240, global.innerWidth * 0.45);
      while (Math.abs(target - this.cx) < minDist && tries++ < 12)
        target = b[0] + Math.random() * (b[1] - b[0]);
      this._walkTo(target, this._laneGround(), 70 + Math.random() * 24, "auto");
    } else if (r < 0.74) {
      this.state = "look";
      this.stateUntil = now + 2400 + Math.random() * 1800;
      this.lookFlipAt = now + 700;
      this._setPose("parado");
    } else if (r < 0.88) {
      this.state = "pause";
      this.stateUntil = now + 1850;
      this._faceCenter();
      this._setPose("acenando");
    } else {
      this.state = "pause";
      this.stateUntil = now + 1650;
      this._faceCenter();
      this._setPose("parado");
    }
  };

  CDSinho.prototype._tick = function (ts) {
    if (this.destruido) return;
    var self = this;
    this._raf = requestAnimationFrame(function (t) { self._tick(t); });
    this._drawFrame(ts);
    var dt = Math.min(0.05, this.lastTs ? (ts - this.lastTs) / 1000 : 0.016);
    this.lastTs = ts;
    if (this.state === "walk") {
      if (this.walkPurpose === "auto" && !this._canLive(ts)) {
        this._stopWalking();
        this._setPose("parado");
        return;
      }
      var dx = this.tx - this.cx, dg = this.tGround - this.ground;
      var dist = Math.hypot(dx, dg), step = this.speed * dt;
      if (dist <= Math.max(step, 1.5)) {
        this.cx = this.tx;
        this.ground = this.tGround;
        this._render();
        this._arrive();
      } else {
        this.cx += dx / dist * step;
        this.ground += dg / dist * step;
        this._render();
      }
      return;
    }
    if (this.state === "look" && ts >= this.lookFlipAt && ts < this.stateUntil) {
      this._setFacing(-this.facing);
      this.lookFlipAt = ts + 850 + Math.random() * 500;
    }
    if (this._canLive(ts) && ts >= this.stateUntil) this._decideNext(ts);
  };

  /* ---------- Fala e reações ---------- */

  /* mood: "celebrate" (feliz + faíscas), "happy" (acena),
     "alert" (triste + balão de pensamento), null (só fala).
     O texto é sempre tratado como texto puro (sem HTML). */
  CDSinho.prototype._say = function (texto, mood, holdMs, opts) {
    opts = opts || {};
    if (this.falhou || this.destruido) return;
    if (this.nfc && !opts.nfc) return;
    var now = performance.now();
    this._stopWalking();
    if (mood === "alert") {
      this.speech.textContent = "";
      if (opts.titulo) {
        var t = el("span", "cdsinho-t-title", this.speech);
        t.textContent = opts.titulo;
      }
      this.speech.appendChild(document.createTextNode(texto || ""));
      this.speech.classList.add("cdsinho-thought");
      this._setFacing(1);
      this._setPose("triste");
      this.reactUntil = now + 2400;
    } else {
      this.speech.textContent = texto || "";
      this.speech.classList.remove("cdsinho-thought");
      if (mood || opts.pose) {
        if (mood === "celebrate" || mood === "happy") this._faceCenter();
        this._setPose(opts.pose ||
          (mood === "celebrate" ? "comemorando" : "acenando"));
      } else if (this.idleStage === 0 && !this.nfc) {
        this._setPose("parado");
      }
      this.reactUntil = now +
        (mood === "celebrate" ? 2100 : mood ? 1250 : 650);
    }
    this.speech.classList.remove("cdsinho-hidden", "cdsinho-pop");
    void this.speech.offsetWidth;
    this.speech.classList.add("cdsinho-pop");
    this.wrap.classList.remove("cdsinho-celebrate", "cdsinho-alert", "cdsinho-happy");
    this._clearLater(this._moodTimer);
    var self = this;
    if (mood) {
      void this.wrap.offsetWidth;
      this.wrap.classList.add("cdsinho-" + mood);
      this._moodTimer = this._later(function () {
        self.wrap.classList.remove("cdsinho-" + mood);
        if (mood !== "alert" && !self.nfc && !self.dragging &&
            self.idleStage === 0 && self.state !== "walk")
          self._setPose("parado");
      }, mood === "celebrate" ? 1900 : 1200);
    }
    this._clearLater(this._speechTimer);
    this._speechTimer = this._later(function () {
      self.speech.classList.add("cdsinho-hidden");
      if (self.pose === "triste" && self.idleStage === 0 && !self.nfc)
        self._setPose("parado");
    }, holdMs || 4200);
    if (this.state !== "walk") this.state = "pause";
    this.stateUntil = Math.max(this.stateUntil, this.reactUntil);
    this._render();
  };

  /* ---------- Ociosidade: senta (~20s) e dorme (~40s) ---------- */

  CDSinho.prototype._scheduleIdle = function () {
    var self = this;
    this._clearLater(this._sitTimer);
    this._clearLater(this._sleepTimer);
    if (this.op.sentadoAposMs > 0) {
      var sentar = function () {
        if (self.destruido) return;
        if (self._busy() || self.dragging || self.nfc) {
          self._sitTimer = self._later(sentar, 3000);
          return;
        }
        if (self.idleStage !== 0) return;
        self.idleStage = 1;
        self._stopWalking();
        self._setPose("sentado");
        self._say("Tô aqui esperando... 🥱 Sentado, só de olho no caixa. " +
          "Quando tiver cliente, me chama!", null, 5600, { pose: "sentado" });
      };
      this._sitTimer = this._later(sentar, this.op.sentadoAposMs);
    }
    if (this.op.dormindoAposMs > 0) {
      var dormir = function () {
        if (self.destruido) return;
        if (self._busy() || self.dragging || self.nfc) {
          self._sleepTimer = self._later(dormir, 3000);
          return;
        }
        self.idleStage = 2;
        self._stopWalking();
        self._setPose("dormindo");
        self._say("Zzz... 😴", null, 3600, { pose: "dormindo" });
      };
      this._sleepTimer = this._later(dormir, this.op.dormindoAposMs);
    }
  };

  CDSinho.prototype._userActivity = function () {
    if (this.destruido || this.falhou) return;
    if (this.nfc) { this._scheduleIdle(); return; }
    if (this.idleStage === 2) {
      this.idleStage = 0;
      this._say("Acordei! 😄 Bora vender?", "happy", 3200);
    } else if (this.idleStage === 1) {
      this.idleStage = 0;
      this._setPose("parado");
      this.stateUntil = performance.now() + 900;
    }
    this._scheduleIdle();
  };

  /* ---------- Eventos ---------- */

  CDSinho.prototype._bind = function () {
    var self = this;

    this._on(this.btn, "click", function () {
      if (self.justDragged || self.nfc || self.falhou) return;
      if (self.op.aoClicar && self.op.aoClicar() === false) return;
      self._say(self.op.frases[self.phraseIdx % self.op.frases.length],
        "happy", 3800);
      self.phraseIdx++;
    });

    /* Arrastar pra qualquer lugar da tela (mouse e toque) */
    var drag = null;
    this._on(this.btn, "pointerdown", function (e) {
      if (self.nfc || self.falhou) return;
      drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY,
               cx: self.cx, ground: self.ground, moved: false };
      try { self.btn.setPointerCapture(e.pointerId); } catch (err) {}
    });
    this._on(this.btn, "pointermove", function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
      if (!drag.moved && Math.hypot(dx, dy) > 7) {
        drag.moved = true;
        self.dragging = true;
        self._stopWalking();
        self.idleStage = 0;
        self.wrap.classList.add("cdsinho-dragging");
        self._setPose("arrastado");
      }
      if (drag.moved) {
        self.cx = clamp(drag.cx + dx, 40, global.innerWidth - 40);
        self.ground = clamp(drag.ground - dy, 8,
          Math.max(8, global.innerHeight - self.wrap.offsetHeight - 8));
        if (Math.abs(dx) > 24) self._setFacing(dx > 0 ? 1 : -1);
        self._render();
      }
    });
    var endDrag = function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var moved = drag.moved;
      drag = null;
      if (moved) {
        self.dragging = false;
        self.wrap.classList.remove("cdsinho-dragging");
        self.justDragged = true;
        self._later(function () { self.justDragged = false; }, 80);
        /* Retoma a vida dali: acena e volta andando pra faixa inferior */
        self._say("Pronto, fico aqui! 📍 Me arrasta de novo quando quiser.",
          "happy", 3200);
        self._scheduleIdle();
      }
    };
    this._on(this.btn, "pointerup", endDrag);
    this._on(this.btn, "pointercancel", endDrag);

    ["pointerdown", "keydown", "touchstart", "wheel"].forEach(function (ev) {
      self._on(document, ev, function () {
        self._userActivity();
        /* Se o navegador/Electron segurou o autoplay, retoma no 1º toque */
        if (!self.reducedMotion && self.currentClip &&
            self.currentClip.paused && !document.hidden) {
          var p = self.currentClip.play();
          if (p && p.catch) p.catch(function () {});
        }
      }, { capture: true, passive: true });
    });

    /* Janela oculta/minimizada: pausa o vídeo (economiza CPU no caixa) */
    this._on(document, "visibilitychange", function () {
      if (document.hidden) {
        if (self.currentClip) self.currentClip.pause();
      } else if (!self.reducedMotion && self.currentClip) {
        var p = self.currentClip.play();
        if (p && p.catch) p.catch(function () {});
      }
    });

    this._on(global, "resize", function () {
      self._applyHeight();
      self.cx = self._clampCx(self.cx);
      self.ground = clamp(self.ground, 8,
        Math.max(8, global.innerHeight - self.wrap.offsetHeight - 8));
      self._render();
    });
  };

  /* ---------- API pública (instância) ---------- */

  CDSinho.prototype.sucesso = function (mensagem) {
    if (this.nfc) { this.nfceAutorizada(mensagem); return; }
    this.idleStage = 0;
    this.wrap.classList.add("cdsinho-show-ok");
    var self = this;
    this._later(function () {
      self.wrap.classList.remove("cdsinho-show-ok");
    }, 2100);
    this._say(mensagem || "Deu tudo certo! 🎉", "celebrate", 4600);
    this._scheduleIdle();
  };

  CDSinho.prototype.erro = function (mensagem, titulo) {
    var self = this;
    var mostrar = function () {
      self.idleStage = 0;
      self._say(mensagem || "Algo não saiu como esperado.",
        "alert", 6000, { titulo: titulo || "Ops!" });
      self._scheduleIdle();
    };
    if (this.nfc) {
      /* Erro na transmissão: sai do modo NFC-e, mostra o pensamento
         onde está e depois volta andando pro lugar dele */
      this.state = "pause";
      this.onArrive = null;
      this.wrap.classList.remove("cdsinho-walking");
      this._endNfcVisual();
      mostrar();
      var home = this.nfcHome;
      this.nfcHome = null;
      this._later(function () {
        if (!self.nfc && !self.dragging && home)
          self._walkTo(home.cx, home.ground, 340, "nfc", function () {
            self._setPose("parado");
            self.stateUntil = performance.now() + 2600;
          });
      }, 2600);
      return;
    }
    mostrar();
  };

  CDSinho.prototype.acenar = function (mensagem) {
    if (this.nfc) return;
    this.idleStage = 0;
    this._faceCenter();
    this._say(mensagem || "Oi! 👋", "happy", 3400, { pose: "acenando" });
    this._scheduleIdle();
  };

  CDSinho.prototype.falar = function (mensagem, holdMs) {
    if (this.nfc) return;
    this._say(mensagem || "", null, holdMs || 4200);
  };

  /* Transmissão da NFC-e: vai ao centro, escurece o fundo e aguarda
     a chamada de nfceAutorizada() (ou erro()) — sem tempo fingido:
     quem manda é a resposta real da SEFAZ no PDV. */
  CDSinho.prototype.transmitindoNFCe = function (mensagem) {
    if (this.falhou || this.destruido) return;
    if (this.nfc) {
      if (mensagem) this.speech.textContent = mensagem;
      return;
    }
    this.nfc = true;
    this.nfcDone = false;
    this.nfcHome = { cx: this.cx, ground: this.ground };
    this.idleStage = 0;
    this._stopWalking();
    if (this.op.overlayNFCe) this.overlay.classList.add("cdsinho-open");
    this.wrap.classList.add("cdsinho-nfc-mode");
    this.pill.classList.remove("cdsinho-done", "cdsinho-run");
    void this.pill.offsetWidth;
    this.pill.classList.add("cdsinho-run");
    this.pillTitle.textContent = "Transmitindo NFC-e...";
    this._say(mensagem || "Transmitindo a NFC-e pra SEFAZ... 📡 Só um instante!",
      null, 120000, { nfc: true, pose: "andando" });
    var centerX = global.innerWidth / 2;
    var centerGround = Math.round(global.innerHeight * 0.30);
    var dist = Math.hypot(centerX - this.cx, centerGround - this.ground);
    var speed = clamp(dist / 0.85, 320, 560);
    var self = this;
    this._walkTo(centerX, centerGround, speed, "nfc", function () {
      if (!self.nfc || self.nfcDone) return;
      self._setFacing(1);
      self._setPose("acenando");
      if (!mensagem)
        self.speech.textContent = "Enviando a nota pra SEFAZ... 📡";
    });
  };

  CDSinho.prototype._endNfcVisual = function () {
    this.nfc = false;
    this.overlay.classList.remove("cdsinho-open");
    this.wrap.classList.remove("cdsinho-nfc-mode", "cdsinho-celebrate",
      "cdsinho-show-ok");
    this.pill.classList.remove("cdsinho-run", "cdsinho-done");
  };

  CDSinho.prototype.nfceAutorizada = function (mensagem) {
    if (this.falhou || this.destruido) return;
    if (!this.nfc) { this.sucesso(mensagem); return; }
    this.nfcDone = true;
    var self = this;
    this.pill.classList.remove("cdsinho-run");
    this.pill.classList.add("cdsinho-done");
    this.pillTitle.textContent = "NFC-e autorizada!";
    this.wrap.classList.add("cdsinho-show-ok", "cdsinho-celebrate");
    this._setFacing(1);
    this._setPose("acenando");
    this.speech.classList.remove("cdsinho-thought", "cdsinho-hidden");
    this.speech.textContent = mensagem || "NFC-e autorizada! ✅ Deu tudo certo!";
    this._clearLater(this._speechTimer);
    this._later(function () {
      var home = self.nfcHome || { cx: 48, ground: self._laneGround() };
      self.nfcHome = null;
      self._endNfcVisual();
      self.speech.classList.add("cdsinho-hidden");
      var dist = Math.hypot(home.cx - self.cx, home.ground - self.ground);
      self._walkTo(home.cx, home.ground, clamp(dist / 0.85, 320, 560),
        "nfc", function () {
          self._setPose("parado");
          self.stateUntil = performance.now() + 2600;
          self._scheduleIdle();
        });
    }, 1100);
  };

  CDSinho.prototype.destruir = function () {
    if (this.destruido) return;
    this.destruido = true;
    cancelAnimationFrame(this._raf);
    this._timers.forEach(clearTimeout);
    this._timers = [];
    this._listeners.forEach(function (l) {
      l[0].removeEventListener(l[1], l[2], l[3]);
    });
    this._listeners = [];
    for (var nome in this.clips) {
      try { this.clips[nome].pause(); this.clips[nome].removeAttribute("src"); }
      catch (e) {}
    }
    [this.wrap, this.overlay, this.videosBox].forEach(function (n) {
      if (n && n.parentNode) n.parentNode.removeChild(n);
    });
  };

  /* ================= Fachada global ================= */

  var instancia = null;
  function guard(nome) {
    if (!instancia && global.console && console.warn)
      console.warn("[CDSinho] " + nome + "() chamado antes de CDSinho.init().");
    return !!instancia;
  }

  global.CDSinho = {
    versao: VERSAO,

    /* Inicia o mascote. Chamar de novo substitui a instância anterior.
       Opções: assets, altura, alturaFixa, posicaoInicial {x, chao},
       sentadoAposMs, dormindoAposMs, saudacao (null = silêncio),
       frases, zIndex, overlayNFCe, estaOcupado(), aoClicar(),
       reduzirMovimento. Retorna a instância. */
    init: function (opcoes) {
      if (instancia) instancia.destruir();
      instancia = new CDSinho(opcoes);
      return instancia;
    },
    sucesso: function (mensagem) {
      if (guard("sucesso")) instancia.sucesso(mensagem);
    },
    erro: function (mensagem, titulo) {
      if (guard("erro")) instancia.erro(mensagem, titulo);
    },
    transmitindoNFCe: function (mensagem) {
      if (guard("transmitindoNFCe")) instancia.transmitindoNFCe(mensagem);
    },
    nfceAutorizada: function (mensagem) {
      if (guard("nfceAutorizada")) instancia.nfceAutorizada(mensagem);
    },
    acenar: function (mensagem) {
      if (guard("acenar")) instancia.acenar(mensagem);
    },
    falar: function (mensagem, holdMs) {
      if (guard("falar")) instancia.falar(mensagem, holdMs);
    },
    destruir: function () {
      if (instancia) { instancia.destruir(); instancia = null; }
    }
  };
})(window);
