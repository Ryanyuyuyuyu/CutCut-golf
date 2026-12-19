(function () {
  "use strict";

  var root = document.documentElement;
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var lang = function () { return root.getAttribute("data-lang") === "en" ? "en" : "zh"; };
  var langListeners = [];

  /* ---------- language ---------- */
  window.addEventListener("cutcut-language", function () {
    langListeners.forEach(function (fn) { fn(); });
  });

  /* ---------- nav ---------- */
  var nav = $("#nav");
  function onNav() { nav.classList.toggle("scrolled", window.scrollY > 20); }

  /* ---------- scroll progress helper ---------- */
  function progressOf(el) {
    var r = el.getBoundingClientRect();
    var total = r.height - (el.firstElementChild ? el.firstElementChild.offsetHeight : window.innerHeight);
    if (total <= 0) return 0;
    return clamp(-r.top / total, 0, 1);
  }

  /* ---------- HERO: scroll-scrubbed swing ---------- */
  var hero = $("#top");
  var canvas = $("#heroCanvas");
  var ctx = canvas.getContext("2d");
  var FRAMES = 48, IMPACT = 16; // zero-based frame index of impact
  var SWING_END = 0.90;
  var frames = [], loaded = 0, curFrame = -1, off = null, offCtx = null;
  var mobile = window.matchMedia("(max-width: 760px)").matches;
  var base = mobile ? "assets/frames/m/s" : "assets/frames/s";

  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  function loadFrames() {
    for (var i = 0; i < (reduceMotion ? 1 : FRAMES); i++) {
      (function (i) {
        var img = new Image();
        img.decoding = "async";
        img.onload = function () {
          loaded++;
          if (i === 0 || loaded === FRAMES) { hero.classList.add("ready"); draw(true); }
        };
        img.src = base + pad(i + 1) + ".jpg";
        frames[i] = img;
      })(i);
    }
  }
  function sizeCanvas() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
    draw(true);
  }
  function nearestLoaded(i) {
    for (var d = 0; d < FRAMES; d++) {
      if (frames[i - d] && frames[i - d].complete && frames[i - d].naturalWidth) return frames[i - d];
      if (frames[i + d] && frames[i + d].complete && frames[i + d].naturalWidth) return frames[i + d];
    }
    return null;
  }
  function draw(force) {
    var p = reduceMotion ? 0 : progressOf(hero);
    var f = Math.round(clamp(p / SWING_END, 0, 1) * (FRAMES - 1));
    if (f !== curFrame || force) {
      var img = nearestLoaded(f);
      if (img) {
        curFrame = f;
        var cw = canvas.width, ch = canvas.height, iw = img.naturalWidth, ih = img.naturalHeight;
        var wide = cw / ch > 0.9;
        ctx.fillStyle = "#1b1d1a";
        ctx.fillRect(0, 0, cw, ch);
        if (!wide) {
          var s = Math.max(cw / iw, ch / ih), dw = iw * s, dh = ih * s;
          ctx.drawImage(img, (cw - dw) / 2, (ch - dh) * 0.3, dw, dh);
        } else {
          // portrait footage on a landscape screen: blurred backdrop + feathered sharp frame on the right
          var bs = Math.max(cw / iw, ch / ih);
          ctx.save();
          ctx.filter = "blur(" + Math.round(cw / 40) + "px) brightness(.6) saturate(1.1)";
          ctx.drawImage(img, (cw - iw * bs) / 2, (ch - ih * bs) * 0.5, iw * bs, ih * bs);
          ctx.restore();
          var s2 = (ch / ih) * 1.12, w2 = iw * s2, h2 = ih * s2;
          var cx = Math.min(cw * 0.7, cw - w2 * 0.42);
          var x2 = cx - w2 / 2, y2 = ch - h2 + h2 * 0.04;
          if (!off) { off = document.createElement("canvas"); offCtx = off.getContext("2d"); }
          off.width = Math.ceil(w2); off.height = Math.ceil(h2);
          offCtx.globalCompositeOperation = "source-over";
          offCtx.drawImage(img, 0, 0, w2, h2);
          offCtx.globalCompositeOperation = "destination-in";
          var g = offCtx.createLinearGradient(0, 0, w2, 0);
          g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(0.22, "#000");
          g.addColorStop(0.78, "#000"); g.addColorStop(1, "rgba(0,0,0,0)");
          offCtx.fillStyle = g; offCtx.fillRect(0, 0, w2, h2);
          ctx.drawImage(off, x2, y2);
        }
      }
    }
    var impactP = (IMPACT / (FRAMES - 1)) * SWING_END;
    var t = (p - impactP + 0.02) / 0.07;
    hero.style.setProperty("--slash", clamp(t, 0, 1).toFixed(3));
    hero.style.setProperty("--slash-o", (t <= 0 ? 0 : t < 1 ? 1 : clamp(1 - (t - 1) * 0.8, 0, 1)).toFixed(3));
    $("#heroLine2").classList.toggle("lit", reduceMotion || f >= IMPACT);
    hero.style.setProperty("--cue-o", clamp(1 - p * 12, 0, 1).toFixed(3));
  }

  /* ---------- STORY: long recording timeline ---------- */
  var story = $("#problem");
  var bars = $("#tlBars"), clips = $("#tlClips");
  var highlights = [
    { time: "03:31", frame: 5 }, { time: "08:12", frame: 12 },
    { time: "16:44", frame: 17 }, { time: "28:20", frame: 29 },
    { time: "40:08", frame: 43 }
  ];
  (function buildTimeline() {
    var html = "", labels = "";
    highlights.forEach(function (clip, i) {
      html += '<i class="gap"></i><i class="hit"><img alt="" loading="lazy" src="' +
        base + pad(clip.frame) + '.jpg"></i>';
      labels += '<span style="--i:' + i + '">' + clip.time + '</span>';
    });
    bars.innerHTML = html + '<i class="gap"></i>';
    clips.innerHTML = labels;
  })();
  var stage = -1;
  function onStory() {
    var p = progressOf(story);
    var s = reduceMotion ? 2 : p < 0.3 ? 0 : p < 0.62 ? 1 : 2;
    if (s !== stage) {
      stage = s;
      story.setAttribute("data-stage", s);
      $$(".story .st").forEach(function (text) {
        text.setAttribute("aria-hidden", text.classList.contains("st-" + s) ? "false" : "true");
      });
    }
  }

  /* ---------- scroll loop ---------- */
  var ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      ticking = false;
      onNav(); draw(false); onStory(); onBall();
    });
  }

  /* ---------- reveal ---------- */
  var revealSel = ".sec-head, .card, .who-grid article, .plan, .priv-list li, .tips li, .faq details, .cta-inner";
  if ("IntersectionObserver" in window && !reduceMotion) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    $$(revealSel).forEach(function (el) {
      var sib = el.parentElement ? Array.prototype.indexOf.call(el.parentElement.children, el) : 0;
      el.classList.add("reveal");
      el.style.setProperty("--d", Math.min(sib, 6) * 70 + "ms");
      io.observe(el);
    });
  } else {
    $$(revealSel).forEach(function (el) { el.classList.add("in"); });
  }

  /* ---------- HOW: one illustration per step, shared across breakpoints ---------- */
  var steps = $$("#howSteps .step");
  if (steps.length) {
    var track = $("#howSteps"), howScreen = $("#howScreen");
    var prev = $("#stepPrev"), next = $("#stepNext"), count = $("#stepCount");
    var compact = window.matchMedia("(max-width: 900px)");
    var shown = -1, isCompact, queued = false;
    var views = steps.map(function (step, i) {
      var view = $(".wt-view", step);
      var header = $("#wtHeader").content.cloneNode(true);
      var guide = $(".wt-guide", header);
      var title = $("b", guide);
      var hint = $(".wt-hint", view);
      view.dataset.k = step.dataset.shot;
      $$("h3 span", step).forEach(function (name) {
        var label = name.cloneNode(true);
        if (view.dataset.k !== "review") {
          var number = (i + 1) + (name.dataset.l === "zh" ? " / " : " of ") + steps.length;
          var prefix = name.dataset.l === "zh" ? "第 " + number + " 步" : "Step " + number;
          label.textContent = prefix + " · " + name.textContent;
        }
        title.appendChild(label);
      });
      if (hint) title.after(hint);
      steps.forEach(function (_, j) {
        var bar = document.createElement("i");
        if (j <= i) bar.classList.add("lit");
        $(".wt-progress", guide).appendChild(bar);
      });
      $(".wt-stack", view).prepend(header);
      var output = $(".wt-output", view);
      if (output) output.prepend($("#wtSummary").content.cloneNode(true));
      return view;
    });

    function showStep(index) {
      if (shown === index) return;
      shown = index;
      steps.forEach(function (step, i) {
        step.classList.toggle("active", i === shown);
        views[i].classList.toggle("on", i === shown);
      });
      prev.disabled = shown === 0;
      next.disabled = shown === steps.length - 1;
      count.textContent = (shown + 1) + " / " + steps.length;
    }

    function updateSteps() {
      queued = false;
      if (isCompact !== compact.matches) {
        isCompact = compact.matches;
        views.forEach(function (view, i) {
          (isCompact ? steps[i] : howScreen).appendChild(view);
        });
      }
      if (isCompact) {
        var stride = steps.length > 1 ? steps[1].offsetLeft - steps[0].offsetLeft : 0;
        showStep(stride ? clamp(Math.round(track.scrollLeft / stride), 0, steps.length - 1) : 0);
        return;
      }
      var bounds = track.getBoundingClientRect();
      var center = window.innerHeight / 2;
      if (bounds.top > center) return showStep(0);
      if (bounds.bottom < center) return showStep(steps.length - 1);
      var index = steps.findIndex(function (step) { return step.getBoundingClientRect().bottom > center; });
      showStep(index === -1 ? steps.length - 1 : index);
    }

    function scheduleSteps() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(updateSteps);
    }
    function moveStep(delta) {
      var target = steps[clamp(shown + delta, 0, steps.length - 1)];
      track.scrollTo({ left: target.offsetLeft - steps[0].offsetLeft, behavior: reduceMotion ? "auto" : "smooth" });
    }
    prev.addEventListener("click", function () { moveStep(-1); });
    next.addEventListener("click", function () { moveStep(1); });
    track.addEventListener("scroll", scheduleSteps, { passive: true });
    window.addEventListener("scroll", function () { if (!isCompact) scheduleSteps(); }, { passive: true });
    window.addEventListener("resize", scheduleSteps);
    langListeners.push(scheduleSteps);
    updateSteps();
  }

  /* ---------- BENTO ---------- */
  $$(".card").forEach(function (card) {
    card.addEventListener("pointermove", function (e) {
      var r = card.getBoundingClientRect();
      card.style.setProperty("--mx", e.clientX - r.left + "px");
      card.style.setProperty("--my", e.clientY - r.top + "px");
    });
  });
  var outCard = $(".c-out");
  if (outCard && !reduceMotion) setInterval(function () {
    var r = outCard.getBoundingClientRect();
    if (r.bottom > 0 && r.top < window.innerHeight) outCard.classList.toggle("flip");
  }, 2400);

  /* ---------- CTA ball parallax ---------- */
  var cta = $("#download");
  function onBall() {
    if (reduceMotion) return;
    var r = cta.getBoundingClientRect();
    if (r.top > window.innerHeight || r.bottom < 0) return;
    var p = (window.innerHeight - r.top) / (window.innerHeight + r.height);
    cta.style.setProperty("--ball-y", ((0.5 - p) * 120).toFixed(1) + "px");
    cta.style.setProperty("--ball-r", ((p - 0.5) * 24).toFixed(1) + "deg");
  }

  /* =========================================================
     SIMULATOR — mirrors the app's review rules:
     · candidates start Pending; trimming keeps them Pending
     · Next / Prev / Replay never change a decision
     · only Kept clips go into the output
     · Finalize → Ready to Save (not saved yet) → Save
     ========================================================= */
  var T = {
    zh: {
      stage1: "1/3 · 选片和裁剪", stage2: "2/3 · 预览和生成", stage3: "3/3 · 保存演示",
      guide: { review: "拖动两端裁剪，点「保留」选中这一杆。", output: "点「…」预览成片，也可以返回修改。", ready: "网页只模拟保存，不会写入相册。", saved: "在 App 里，用自己的练习录像剪一条集锦。" },
      titles: { review: "逐段审批", output: "生成成片", ready: "保存与分享", home: "当前项目" },
      impact: "跳到击球点", hImpact: "已停在击球点。点「重播」查看整段。",
      play: "播放", pause: "暂停", preview: "成片预览", playResult: "播放成片",
      sensitivity: ["无关片段较多时，试试保守模式。", "第一次分析，建议先用标准模式。", "漏了几杆时，试试灵敏模式。"],
      hAnalyze: "已按新时长调整 3 个示例片段。",
      home: "试剪主页", newSample: "重新试剪", confirmNew: "清空本次选择并重新试剪",
      resume: "点「继续编辑」回到刚才的进度。",
      summary: function (n, p) { return "已保留 " + n + " 段 · " + p + " 段待审批"; },
      partial: "仅使用已保留片段", complete: "逐段审批完成", edit: "修改片段", continueReview: "继续审批",
      excluded: function (p) { return "还有 " + p + " 段待审批，不会加入本次成片。"; },
      hShare: "分享演示。App 会打开分享菜单，网页不会发送文件。",
      hPreview: "按原片顺序播放已保留的片段。",
      pending: "待审批", kept: "已保留", discarded: "不保留",
      start: "裁剪起点", end: "裁剪终点", prev: "上一段", next: "下一段",
      cont: function (n) { return "已保留 " + n + " 段" + (n ? " · 去成片 ›" : ""); },
      sec: "秒",
      hTrim: function (status) { return "已调整起止时间，这一段仍为「" + t(status) + "」。" + (status === "pending" ? "点「保留」加入成片。" : ""); },
      hReviewEnd: "这一杆已播完。请选择「保留」或「不保留」，也可以重播。",
      hNext: "切换片段不会改变你的选择。",
      hReplay: "重播只是再看一遍，你的选择不变。",
      hKeep: function (n) { return "已保留第 " + n + " 段。"; },
      hDiscard: function (n) { return "第 " + n + " 段不保留，原视频不受影响。"; },
      hUndo: function (n) { return "已撤回第 " + n + " 段的选择。"; },
      hDone: "三段都已选完，点「…」可预览成片。",
      hNone: "至少保留一段才能生成成片。你可以撤回上一步，或重新审批。",
      hCont: function (k, p) { return "已保留 " + k + " 段" + (p ? "，" + p + " 段待审批。" : "。") + "点「…」可预览成片。"; },
      hFinal: "成片已生成。在 App 里可保存到相册或分享。",
      hSave: "保存演示完成，网页没有写入任何文件。",
      descMerge: function (n, s) { return (n > 1 ? n + " 段合并成一条视频" : "生成一条视频") + "，共 " + s + " 秒。"; },
      descSep: function (n) { return "每段单独生成，共 " + n + " 个视频。"; },
      working: "模拟生成中…",
      ready: "成片待保存", readySubM: function (n) { return (n > 1 ? n + " 段合成一条视频，" : "") + "尚未保存到相册。"; },
      readySubS: function (n) { return n + " 个独立视频，尚未保存到相册。"; },
      save: "模拟保存到相册", saved: "✓ 已保存（演示）", savedTitle: "已保存（演示）", savedSub: "网页没有写入任何文件。",
      mediaManual: "点按播放，试剪示例视频。",
      mediaLoading: "正在加载演示视频…", mediaError: "演示视频未能加载，请检查网络后重试。",
      mediaBlocked: "演示视频已就绪，请点「播放视频」开始。", mediaRetry: "重试加载", mediaPlay: "播放视频"
    },
    en: {
      stage1: "1/3 · Review and trim", stage2: "2/3 · Preview and finalize", stage3: "3/3 · Save demo",
      guide: { review: "Drag the edges to trim. Tap Keep to pick this swing.", output: "Tap … to preview your edit or go back to review clips.", ready: "This demo saves no files to Photos.", saved: "Try editing your own practice video in the app." },
      titles: { review: "Review Clips", output: "Finalize Clips", ready: "Save & Share", home: "Current Project" },
      impact: "Jump to impact", hImpact: "Paused at impact. Tap Replay to see the whole clip.",
      play: "Play", pause: "Pause", preview: "Preview Edit", playResult: "Play result",
      sensitivity: ["Try Conservative if you see too many clips.", "Start with Standard for your first analysis.", "Try Sensitive if a swing is missing."],
      hAnalyze: "New timings applied to the three sample clips.",
      home: "Demo home", newSample: "Start a new demo", confirmNew: "Clear choices and start over",
      resume: "Tap Continue Editing to pick up where you left off.",
      summary: function (n, p) { return n + " kept · " + p + " pending"; },
      partial: "Kept clips only", complete: "Clip Review Complete", edit: "Edit Clips", continueReview: "Continue Review",
      excluded: function (p) { return p + " pending clip" + (p === 1 ? " is" : "s are") + " excluded."; },
      hShare: "The app opens the share sheet. This demo sends no files.",
      hPreview: "Playing your picks in their original order.",
      pending: "Pending", kept: "Kept", discarded: "Discarded",
      start: "Start", end: "End", prev: "Previous", next: "Next",
      cont: function (n) { return n + " kept" + (n ? " · Finish ›" : ""); },
      sec: "sec",
      hTrim: function (status) { return "Trim updated. This clip is still " + t(status) + "." + (status === "pending" ? " Tap Keep to include it." : ""); },
      hReviewEnd: "Clip finished. Choose Keep or Discard, or tap Replay.",
      hNext: "Switching clips leaves your choices unchanged.",
      hReplay: "Replay just plays it again. Your decision stays the same.",
      hKeep: function (n) { return "Kept clip " + n + "."; },
      hDiscard: function (n) { return "Discarded clip " + n + ". Your original stays intact."; },
      hUndo: function (n) { return "Undid the decision for clip " + n + "."; },
      hDone: "All three reviewed. Tap … for Preview Edit.",
      hNone: "Keep at least one clip to continue. Undo your last decision or review again.",
      hCont: function (k) { return k + " kept clip" + (k > 1 ? "s" : "") + ". Tap … for Preview Edit."; },
      hFinal: "Your edit is ready. In the app, save it to Photos or share it.",
      hSave: "Save demo complete. No files were written.",
      descMerge: function (n, s) { return (n > 1 ? n + " clips merged into one video" : "One video") + ", " + s + " s total."; },
      descSep: function (n) { return n > 1 ? "Export as " + n + " separate videos." : "Export one video."; },
      working: "Simulating export…",
      ready: "Ready to Save", readySubM: function (n) { return (n > 1 ? n + " clips merged into one video. " : "") + "Not yet saved to Photos."; },
      readySubS: function (n) { return (n > 1 ? n + " separate videos. " : "") + "Not yet saved to Photos."; },
      save: "Save to Photos (demo)", saved: "✓ Saved (demo)", savedTitle: "Saved (demo)", savedSub: "No files were written in this demo.",
      mediaManual: "Tap Play video to try the sample.",
      mediaLoading: "Loading the demo video…", mediaError: "The demo video could not load. Check your connection and retry.",
      mediaBlocked: "The demo video is ready. Tap Play video to start.", mediaRetry: "Retry loading", mediaPlay: "Play video"
    }
  };
  var t = function (k) { return T[lang()][k]; };

  var video = $("#simVideo");
  var DUR = 24, MIN_LEN = 0.1;
  var IMPACTS = [4.0, 12.0, 20.0];
  var S;
  function reset(before = 3, after = 3, preset = 1) {
    S = {
      before: before, after: after, preset: preset,
      cur: 0, phase: "review", home: false, confirmNew: false, menu: false, mode: "merge", saved: false, history: [],
      c: IMPACTS.map(function (x) {
        var clip = { t: x, start: Math.max(0, round1(x - before)), end: Math.min(DUR, round1(x + after)), s: "pending" };
        fitTrim(clip);
        return clip;
      }),
      playlist: null, pi: 0
    };
  }
  var fmt = function (x) {
    x = round1(Math.max(0, x));
    var m = Math.floor(x / 60), s = x - m * 60;
    return pad(m) + ":" + (s < 10 ? "0" : "") + s.toFixed(1);
  };
  var round1 = function (x) { return Math.round(x * 10) / 10; };

  reset();

  var el = {
    stage: $("#simStageLabel"), steps: $$("#simSteps i"), clock: $("#simClock"),
    review: $("#panelReview"), output: $("#panelOutput"), ready: $("#panelReady"),
    impact: $("#rvImpact"), count: $("#rvCount"), status: $("#rvStatus"),
    trim: $("#trim"), sel: $("#trimSel"), play: $("#trimPlay"), imp: $("#trimImpact"),
    hs: $("#hStart"), he: $("#hEnd"), rs: $("#rvStart"), rd: $("#rvDur"), re: $("#rvEnd"),
    home: $("#panelHome"), title: $("#simTitle"), playback: $("#simPlayback"), cont: $("#bContinue"), desc: $("#outDesc"), prog: $("#progress"),
    fin: $("#bFinalize"), ring: $("#readyRing"), rt: $("#readyTitle"), rsub: $("#readySub"),
    files: $("#readyFiles"), save: $("#bSave"), toast: $("#toast"),
    undo: $("#bUndo"), download: $("#simDownload")
  };

  var decisionTimer = null, generationTimer = null, generationToken = 0;
  function cancelReviewTimers() {
    clearTimeout(decisionTimer);
    decisionTimer = null;
    cancelDrag();
  }
  function cancelGeneration() {
    clearTimeout(generationTimer);
    generationTimer = null;
    generationToken++;
    el.fin.disabled = false;
    el.prog.hidden = true;
    el.prog.classList.remove("run");
    $$(".seg-b").forEach(function (b) { b.disabled = false; });
  }

  var toastTimer, currentHint;
  function renderHint() {
    if (!currentHint) return;
    var msg = t(currentHint.key);
    el.toast.textContent = typeof msg === "function" ? msg(currentHint.first, currentHint.second) : msg;
  }
  function clearHint() {
    clearTimeout(toastTimer);
    currentHint = null;
    el.toast.classList.remove("show");
    el.toast.textContent = "";
  }
  function hint(key, first, second) {
    clearTimeout(toastTimer);
    currentHint = { key: key, first: first, second: second };
    renderHint();
    el.toast.classList.add("show");
    toastTimer = setTimeout(clearHint, 3500);
  }
  langListeners.push(renderHint);
  function rule(name) {
    var li = $('#rules li[data-rule="' + name + '"]');
    if (li) li.classList.add("done");
  }
  function kept() { return S.c.filter(function (c) { return c.s === "kept"; }); }
  function pendingCount() { return S.c.filter(function (c) { return c.s === "pending"; }).length; }

  function renderPlayback() {
    var playing = !video.paused;
    var action = S.phase === "review" ? "play" : S.phase === "output" ? "preview" : "playResult";
    $("#rvPlaying").hidden = !playing;
    el.status.hidden = playing;
    el.playback.disabled = generationTimer !== null;
    el.playback.hidden = S.home || !!mediaStatus || (S.phase !== "review" && !kept().length);
    el.playback.setAttribute("aria-label", t(playing ? "pause" : action));
    el.playback.classList.toggle("playing", playing);
  }
  function render() {
    var c = S.c[S.cur], k = kept(), pending = pendingCount();
    var phase = S.home ? "home" : S.phase;
    var stepOn = S.phase === "review" ? 1 : S.phase === "output" ? 2 : 3;
    el.steps.forEach(function (s, i) { s.classList.toggle("on", i < stepOn); });
    el.stage.textContent = S.home ? t("home") : t("stage" + stepOn);
    el.title.textContent = t("titles")[phase];
    $("#guideDefault").textContent = S.home ? t("resume") :
      phase === "output" && !k.length ? t("hNone") : t("guide")[S.saved ? "saved" : S.phase];
    el.home.hidden = !S.home;
    $("#simHome").disabled = S.home;
    $("#homeHint").hidden = !S.saved || S.home;
    $("#simScreen").classList.toggle("at-home", S.home);
    $("#simHeading").hidden = S.home;
    $("#homeDuration").hidden = !S.home;
    el.clock.hidden = S.home;
    $("#bSettings").hidden = S.home || phase === "ready";
    $("#bSettings").disabled = generationTimer !== null;
    if (settings.open) selectPreset(preset);
    el.review.hidden = phase !== "review";
    el.count.hidden = el.review.hidden;
    el.output.hidden = phase !== "output";
    el.ready.hidden = phase !== "ready";
    el.download.hidden = phase !== "ready" || !S.saved;
    el.undo.disabled = el.review.hidden || !S.history.length;
    renderMediaNotice();

    if (S.home) {
      $("#homeSummary").textContent = S.phase === "ready" ? t(S.saved ? "savedTitle" : "ready") : t("summary")(k.length, pending);
      $("#bNewSample").textContent = t(S.confirmNew ? "confirmNew" : "newSample");
    } else if (phase === "review") {
      $("#bPrev").disabled = S.cur === 0;
      $("#bNext").disabled = S.cur === S.c.length - 1;
      $("#bPrev").setAttribute("aria-label", t("prev"));
      $("#bNext").setAttribute("aria-label", t("next"));
      $("#bKeep").setAttribute("aria-pressed", String(c.s === "kept"));
      $("#bDiscard").setAttribute("aria-pressed", String(c.s === "discarded"));
      $("#bImpact").setAttribute("aria-label", t("impact") + " " + fmt(c.t));
      el.hs.setAttribute("aria-label", t("start"));
      el.he.setAttribute("aria-label", t("end"));
      el.impact.textContent = fmt(c.t);
      el.count.textContent = S.cur + 1 + " / " + S.c.length;
      el.status.setAttribute("data-s", c.s);
      el.status.textContent = t(c.s);
      layoutTrim();
      el.cont.textContent = t("cont")(k.length);
      el.cont.disabled = !k.length;
    } else if (phase === "output") {
      var total = k.reduce(function (a, x) { return a + (x.end - x.start); }, 0);
      var busy = generationTimer !== null;
      $("#outTitle").textContent = t(pending ? "partial" : "complete");
      $("#bEdit").textContent = t(pending ? "continueReview" : "edit");
      $("#outEmpty").hidden = !!k.length;
      $("#outEmpty").textContent = t("hNone");
      $("#outPending").hidden = !pending;
      $("#outPending").textContent = pending ? t("excluded")(pending) : "";
      $("#outMore").hidden = !k.length;
      $("#outMore").disabled = busy;
      $("#outMore").setAttribute("aria-expanded", String(S.menu));
      $("#outMenu").hidden = !S.menu && !!k.length;
      $("#bPreview").hidden = !k.length;
      $("#bUndoOutput").disabled = !S.history.length;
      $("#outOptions").hidden = !k.length;
      el.fin.disabled = !k.length || busy;
      $$(".seg-b").forEach(function (b) {
        var selected = b.getAttribute("data-mode") === S.mode;
        b.setAttribute("aria-checked", String(selected));
        b.tabIndex = selected ? 0 : -1;
      });
      el.desc.textContent = busy ? t("working") : (S.mode === "merge" ? t("descMerge")(k.length, round1(total).toFixed(1)) : t("descSep")(k.length));
    } else if (phase === "ready") {
      el.rt.textContent = t(S.saved ? "savedTitle" : "ready");
      el.rsub.textContent = S.saved ? t("savedSub") : (S.mode === "merge" ? t("readySubM") : t("readySubS"))(k.length);
      el.ring.classList.toggle("full", S.saved);
      el.save.textContent = S.saved ? t("saved") : t("save");
      el.save.disabled = S.saved;
      if (S.mode === "merge") {
        var tt = k.reduce(function (a, x) { return a + (x.end - x.start); }, 0);
        el.files.innerHTML = "<span>CutCut-merged.mp4 · " + round1(tt).toFixed(1) + "s</span>";
      } else {
        el.files.innerHTML = k.map(function (x, i) { return "<span>Clip-0" + (i + 1) + ".mp4 · " + round1(x.end - x.start).toFixed(1) + "s</span>"; }).join("");
      }
    }
  }

  function pct(c, x) { return clamp((x - c.w0) / (c.w1 - c.w0), 0, 1) * 100; }

  // Reframe after a trim. The selection usually fills 3/4 of the track.
  function fitTrim(c) {
    var span = clamp(round1((c.end - c.start) / 0.75), 2, DUR);
    c.w0 = clamp((c.start + c.end - span) / 2, 0, DUR - span);
    c.w1 = c.w0 + span;
  }
  function trimOffset(seconds) {
    return (seconds >= 0 ? "+" : "") + seconds.toFixed(1) + "s";
  }
  function layoutTrim() {
    var c = S.c[S.cur], left = pct(c, c.start), right = pct(c, c.end);
    var width = Math.max(1, el.trim.getBoundingClientRect().width);
    el.sel.style.left = left + "%";
    el.sel.style.width = (right - left) + "%";
    // Separate the grips of very short selections without changing the times.
    var gap = Math.min(16, width);
    var separation = Math.max(right - left, gap / width * 100);
    var startGrip = clamp((left + right - separation) / 2, 0, 100 - separation);
    el.hs.style.left = startGrip + "%";
    el.he.style.left = (startGrip + separation) + "%";
    var gripDistance = separation / 100 * width;
    el.trim.style.setProperty("--trim-inner", Math.max(-16, 6 - gripDistance / 2) + "px");
    el.imp.hidden = c.t < c.w0 || c.t > c.w1;
    el.imp.style.left = pct(c, c.t) + "%";
    el.rs.textContent = fmt(c.start);
    el.re.textContent = fmt(c.end);
    el.rd.textContent = (c.end - c.start).toFixed(1) + " " + t("sec");
    $("#rvTrimTip").textContent = dragging
      ? trimOffset(c.start - c.t) + " / " + trimOffset(c.end - c.t)
      : lang() === "zh" ? "拖到边缘并停留，可继续延长" : "Hold at an edge to extend";
    [[el.hs, c.start, 0, c.end - MIN_LEN], [el.he, c.end, c.start + MIN_LEN, DUR]].forEach(function (a) {
      a[0].setAttribute("aria-valuenow", a[1].toFixed(1));
      a[0].setAttribute("aria-valuemin", a[2].toFixed(1));
      a[0].setAttribute("aria-valuemax", a[3].toFixed(1));
      a[0].setAttribute("aria-valuetext", fmt(a[1]));
    });
  }

  /* playback */
  var playEnd = null;
  // Load the small sample once as a Blob: static hosts may ignore HTTP Range.
  // Keep only the latest playback intent while fetch/metadata are pending.
  var mediaPromise = null, mediaReady = false, mediaURL = null, mediaStatus = "";
  var mediaIntent = null, mediaEpoch = 0, playAttempt = 0, mediaController = null;
  var mediaDisposed = false, simVisible = !("IntersectionObserver" in window);
  function renderMediaNotice() {
    renderPlayback();
    $("#simMediaNotice").hidden = S.home || !mediaStatus || (S.phase === "output" && !kept().length);
    $("#simMediaMessage").textContent = mediaStatus ? t(mediaStatus) : "";
    var retry = $("#simMediaRetry");
    retry.hidden = !mediaStatus || mediaStatus === "mediaLoading";
    retry.textContent = t(mediaStatus === "mediaError" ? "mediaRetry" : "mediaPlay");
  }
  function mediaNotice(status) { mediaStatus = status; renderMediaNotice(); }
  function releaseMedia() {
    mediaReady = false;
    playAttempt++;
    video.pause();
    video.removeAttribute("src");
    video.load();
    if (mediaURL) { URL.revokeObjectURL(mediaURL); mediaURL = null; }
  }
  function requestMediaPlay() {
    if (!mediaReady || !mediaIntent || !mediaIntent.play || !simVisible || dragging || S.home || guide.open || settings.open) return;
    var intent = mediaIntent, attempt = ++playAttempt;
    function failed(error) {
      if (attempt !== playAttempt || intent !== mediaIntent || !simVisible || mediaDisposed) return;
      if (error && error.name === "AbortError") return;
      if (error && error.name === "NotAllowedError") mediaNotice("mediaBlocked");
      else { releaseMedia(); mediaNotice("mediaError"); }
    }
    try {
      var pr = video.play();
      if (pr && pr.then) pr.then(function () {
        if (attempt === playAttempt && intent === mediaIntent) mediaNotice("");
      }, failed);
      else mediaNotice("");
    } catch (error) { failed(error); }
  }
  function applyMediaIntent() {
    if (!mediaReady || !mediaIntent || mediaDisposed) return;
    try { video.currentTime = mediaIntent.time; }
    catch (error) { releaseMedia(); mediaNotice("mediaError"); return; }
    if (mediaIntent.play && simVisible && !dragging) requestMediaPlay();
    else video.pause();
  }
  function ensureMedia(retry) {
    if (mediaReady || mediaPromise || mediaDisposed || (mediaStatus === "mediaError" && !retry)) return;
    var epoch = ++mediaEpoch, controller = new AbortController();
    mediaController = controller;
    mediaNotice("mediaLoading");
    var fetchTimer = setTimeout(function () { controller.abort(); }, 30000);
    mediaPromise = fetch(video.getAttribute("data-src"), { signal: controller.signal }).then(function (response) {
      if (!response.ok) throw new Error("Demo video HTTP " + response.status);
      return response.blob();
    }).then(function (blob) {
      clearTimeout(fetchTimer);
      if (epoch !== mediaEpoch || mediaDisposed) return;
      if (!blob.size) throw new Error("Empty demo video");
      mediaURL = URL.createObjectURL(blob);
      return new Promise(function (resolve, reject) {
        var metadataTimer;
        function cleanup() {
          clearTimeout(metadataTimer);
          video.removeEventListener("loadedmetadata", ready);
          video.removeEventListener("error", failed);
        }
        function ready() { cleanup(); resolve(); }
        function failed() { cleanup(); reject(new Error("Demo video metadata unavailable")); }
        video.addEventListener("loadedmetadata", ready);
        video.addEventListener("error", failed);
        metadataTimer = setTimeout(failed, 15000);
        video.src = mediaURL;
        video.load();
        if (video.readyState >= 1) ready();
      });
    }).then(function () {
      if (epoch !== mediaEpoch || mediaDisposed) return;
      mediaPromise = null; mediaController = null; mediaReady = true;
      mediaNotice("");
      applyMediaIntent();
    }).catch(function () {
      clearTimeout(fetchTimer);
      if (epoch !== mediaEpoch || mediaDisposed) return;
      mediaPromise = null; mediaController = null;
      releaseMedia(); mediaNotice("mediaError");
    });
  }
  function seekMedia(time, play) {
    if (mediaStatus === "mediaManual" || mediaStatus === "mediaBlocked") mediaNotice("");
    mediaIntent = { time: time, play: play };
    playAttempt++;
    video.pause();
    if (mediaReady) applyMediaIntent();
    else ensureMedia();
  }
  function pauseMedia() {
    if (mediaIntent) mediaIntent.play = false;
    playAttempt++; video.pause();
  }
  $("#simMediaRetry").addEventListener("click", function () {
    if (!mediaIntent) { playCurrent(); return; }
    if (mediaStatus === "mediaBlocked") mediaIntent.play = true;
    // Run play synchronously here to preserve Safari's user activation.
    if (mediaReady) requestMediaPlay();
    else ensureMedia(true);
  });
  video.addEventListener("error", function () {
    if (mediaReady) { releaseMedia(); mediaNotice("mediaError"); }
  });
  window.addEventListener("pagehide", function (event) {
    if (event.persisted) return;
    mediaDisposed = true; mediaEpoch++;
    if (mediaController) mediaController.abort();
    releaseMedia();
  });
  function playRange(a, b) {
    playEnd = b;
    seekMedia(a, true);
  }
  function playCurrent() { var c = S.c[S.cur]; S.playlist = null; playRange(c.start, c.end); }
  function updateClock() {
    var ct = video.currentTime || 0;
    var label = fmt(ct);
    if (el.clock.textContent !== label) el.clock.textContent = label;
    if (S.phase === "review" && !dragging) {
      var c = S.c[S.cur];
      el.play.style.left = clamp(pct(c, ct), 0, 100) + "%";
      el.play.style.opacity = ct >= c.start && ct <= c.end ? 0.6 : 0;
    }
  }
  // A pending frame can outlive pause, a seek or a switch to a different clip.
  var framePending = false;
  function queueTick() {
    if (framePending || video.paused || !simVisible || mediaDisposed) return;
    framePending = true;
    requestAnimationFrame(tick);
  }
  function tick() {
    framePending = false;
    if (!simVisible || mediaDisposed || (video.paused && !video.ended)) return;
    updateClock();
    checkBoundary();
    queueTick();
  }
  function checkBoundary() {
    if (playEnd === null || !mediaReady || !mediaIntent.play || video.seeking || video.currentTime < playEnd - 0.03) return;
    if (S.playlist && ++S.pi < S.playlist.length) {
      var next = S.playlist[S.pi];
      playRange(next.start, next.end);
      return;
    }
    var end = playEnd;
    playEnd = null;
    S.playlist = null;
    pauseMedia();
    // Hold a real frame inside the trim even when playback reached the end of the file.
    if (video.currentTime >= end) seekMedia(end - 1 / 30, false);
    if (S.phase === "review" && S.c[S.cur].s === "pending" && !currentHint) hint("hReviewEnd");
  }
  video.addEventListener("playing", queueTick);
  video.addEventListener("playing", renderPlayback);
  video.addEventListener("pause", renderPlayback);
  video.addEventListener("seeked", updateClock);
  // Browser painting may be throttled and the source may end before another frame.
  video.addEventListener("timeupdate", checkBoundary);
  video.addEventListener("ended", checkBoundary);

  /* trim dragging: the handle and visible time range move independently */
  var dragging = false, trimGrab = null;
  function setTrimEdge(c, side, time) {
    c[side] = side === "start" ? clamp(round1(time), 0, round1(c.end - MIN_LEN))
      : clamp(round1(time), round1(c.start + MIN_LEN), DUR);
  }
  function previewEdge(c, side) {
    playEnd = null;
    // The end is exclusive. Show the last frame inside the selection, even at EOF.
    seekMedia(side === "start" ? c.start : Math.max(c.start, c.end - 1 / 30), false);
  }
  function showTrimChange(c) {
    hint("hTrim", c.s); rule("trim"); bumpStatus();
  }
  function bumpStatus() { el.status.classList.remove("bump"); void el.status.offsetWidth; el.status.classList.add("bump"); }

  function updateDrag(g) {
    var c = g.clip, now = performance.now();
    setTrimEdge(c, g.side, c.w0 + g.span * clamp(g.x / g.width, 0, 1));
    layoutTrim();
    if (now - g.lastPreview >= 100) {
      previewEdge(c, g.side);
      g.lastPreview = now;
    }
    var edge = Math.min(32, g.width / 4);
    var depth = clamp((g.x - clamp(g.x, edge, g.width - edge)) / edge, -1, 1);
    var speed = depth * Math.abs(depth) * clamp(g.span * 0.4, 1.5, 4);
    var inward = (speed > 0) === (g.side === "start");
    g.speed = speed;
    if (!speed || (speed < 0 ? c.w0 <= 0 : c.w1 >= DUR) ||
        (inward && round1(c.end - c.start) <= MIN_LEN)) {
      clearTimeout(g.timer);
      g.timer = null;
      return;
    }
    if (g.timer != null) return;
    g.timer = setTimeout(function pan() {
      g.timer = null;
      if (trimGrab !== g) return;
      // Keep fractional motion between ticks. Only the selected times snap to tenths.
      var shift = g.speed * Math.min(0.08, (performance.now() - now) / 1000);
      c.w0 = clamp(c.w0 + shift, 0, DUR - g.span);
      c.w1 = c.w0 + g.span;
      updateDrag(g);
    }, 40);
  }
  function startDrag(side, e) {
    if (S.phase !== "review" || S.home || trimGrab || e.button > 0 || e.isPrimary === false) return;
    var rect = el.trim.getBoundingClientRect();
    if (!rect.width) return;
    e.preventDefault();
    cancelReviewTimers();
    var c = S.c[S.cur];
    // Overlapping touch targets should still let either grip be selected.
    var first = parseFloat(el.hs.style.left) / 100 * rect.width;
    var last = parseFloat(el.he.style.left) / 100 * rect.width;
    if (last - first < 44) {
      side = e.clientX - rect.left < (first + last) / 2 ? "start" : "end";
    }
    trimGrab = {
      clip: c, side: side, pointer: e.pointerId, target: e.target, width: rect.width,
      origin: e.clientX, initialX: pct(c, c[side]) * rect.width / 100,
      span: c.w1 - c.w0, initialTime: c[side], lastPreview: -Infinity
    };
    try { e.target.setPointerCapture(e.pointerId); }
    catch (error) { trimGrab = null; } // The pointer may have already been released.
  }
  function moveDrag(e) {
    var g = trimGrab;
    if (!g || g.pointer !== e.pointerId) return;
    var dx = e.clientX - g.origin;
    if (!dragging) {
      if (Math.abs(dx) < 6) return;
      dragging = true;
      el.play.style.opacity = 0;
      clearHint();
      (g.side === "start" ? el.hs : el.he).classList.add("drag");
    }
    g.x = g.initialX + dx;
    updateDrag(g);
  }
  function stopDrag(announce) {
    var g = trimGrab;
    if (!g) return;
    trimGrab = null;
    clearTimeout(g.timer);
    if (g.target.hasPointerCapture && g.target.hasPointerCapture(g.pointer)) g.target.releasePointerCapture(g.pointer);
    if (!dragging) return;
    dragging = false;
    el.hs.classList.remove("drag"); el.he.classList.remove("drag");
    fitTrim(g.clip);
    if (S.phase !== "review" || S.home || S.c[S.cur] !== g.clip) return;
    layoutTrim();
    previewEdge(g.clip, g.side);
    if (announce && g.initialTime !== g.clip[g.side]) showTrimChange(g.clip);
  }
  function endDrag(e) {
    if (!trimGrab || trimGrab.pointer !== e.pointerId) return;
    if (e.type === "pointerup" && Number.isFinite(e.clientX) &&
        trimGrab.x !== trimGrab.initialX + (e.clientX - trimGrab.origin)) moveDrag(e);
    stopDrag(e.type === "pointerup");
  }
  function cancelDrag() { stopDrag(false); }
  window.addEventListener("blur", cancelDrag);
  window.addEventListener("pagehide", cancelDrag);
  document.addEventListener("visibilitychange", function () { if (document.hidden) cancelDrag(); });
  window.addEventListener("resize", function () {
    if (S.phase === "review" && !S.home && !trimGrab) layoutTrim();
  });
  [["start", el.hs], ["end", el.he]].forEach(function (p) {
    var side = p[0], handle = p[1];
    handle.addEventListener("pointerdown", function (e) { startDrag(side, e); });
    handle.addEventListener("pointermove", moveDrag);
    handle.addEventListener("pointerup", endDrag);
    handle.addEventListener("pointercancel", endDrag);
    handle.addEventListener("lostpointercapture", endDrag);
    handle.addEventListener("keydown", function (e) {
      if (S.phase !== "review" || S.home || trimGrab) return;
      var c = S.c[S.cur], before = c[side], step = e.shiftKey ? 1 : 0.1;
      var keys = { ArrowLeft: -step, ArrowDown: -step, ArrowRight: step, ArrowUp: step,
        PageUp: 1, PageDown: -1, Home: -DUR, End: DUR };
      if (typeof keys[e.key] !== "number") return;
      e.preventDefault();
      cancelReviewTimers();
      setTrimEdge(c, side, before + keys[e.key]);
      if (before === c[side]) return;
      fitTrim(c);
      layoutTrim();
      previewEdge(c, side);
      showTrimChange(c);
    });
  });

  function goto(i) {
    cancelReviewTimers();
    if (S.phase !== "review" || i < 0 || i >= S.c.length) return;
    S.cur = i; render(); playCurrent();
  }
  function nextPending(from) {
    for (var d = 1; d <= S.c.length; d++) {
      var j = (from + d) % S.c.length;
      if (S.c[j].s === "pending") return j;
    }
    return -1;
  }
  function decide(s) {
    if (S.home || S.phase !== "review") return;
    cancelReviewTimers();
    var state = S, from = S.cur, c = S.c[from];
    if (c.s !== s) S.history.push({ index: from, previous: c.s });
    c.s = s;
    rule("next");
    var nxt = nextPending(from);
    if (nxt < 0) { showOutput(); return; }
    hint(s === "kept" ? "hKeep" : "hDiscard", from + 1);
    render(); bumpStatus();
    decisionTimer = setTimeout(function () {
      decisionTimer = null;
      if (S === state && !S.home && S.phase === "review" && S.cur === from && S.c[nxt].s === "pending") goto(nxt);
    }, 450);
  }

  function focusTitle() {
    var target = S.home ? $("#bResume") : el.title;
    target.focus({ preventScroll: true });
  }
  function editFrom(i) {
    var changingPhase = S.phase !== "review";
    cancelGeneration(); clearHint();
    S.menu = false; S.saved = false; S.phase = "review";
    goto(i);
    if (changingPhase) focusTitle();
  }
  function undo() {
    if (S.home || S.phase === "ready" || !S.history.length) return;
    var last = S.history.pop();
    S.c[last.index].s = last.previous;
    editFrom(last.index);
    hint("hUndo", last.index + 1);
  }
  $("#bKeep").addEventListener("click", function () { decide("kept"); });
  $("#bDiscard").addEventListener("click", function () { decide("discarded"); });
  el.undo.addEventListener("click", undo);
  $("#bUndoOutput").addEventListener("click", undo);
  $("#bReplay").addEventListener("click", function () {
    if (S.home || S.phase !== "review") return;
    cancelReviewTimers(); hint("hReplay"); playCurrent();
  });
  $("#bImpact").addEventListener("click", function () {
    if (S.home || S.phase !== "review") return;
    cancelReviewTimers();
    playEnd = null;
    seekMedia(S.c[S.cur].t, false);
    hint("hImpact"); rule("trim");
  });
  function navigateReview(target) {
    if (S.home || S.phase !== "review" || target < 0 || target >= S.c.length) return;
    clearHint();
    if (target !== S.cur && S.c[S.cur].s === "pending") { hint("hNext"); rule("next"); }
    goto(target);
  }
  $("#bNext").addEventListener("click", function () { navigateReview(S.cur + 1); });
  $("#bPrev").addEventListener("click", function () { navigateReview(S.cur - 1); });

  // Finalizing and previewing are independent. Never autoplay a discarded clip.
  function showOutput() {
    cancelReviewTimers(); pauseMedia();
    playEnd = null; S.playlist = null;
    S.menu = false; S.phase = "output"; S.saved = false;
    var k = kept(), pending = pendingCount();
    if (k.length) {
      rule("kept");
      seekMedia(k[0].start, false);
      hint(pending ? "hCont" : "hDone", k.length, pending);
    } else hint("hNone");
    render(); focusTitle();
  }
  el.cont.addEventListener("click", function () {
    if (!S.home && S.phase === "review" && kept().length) showOutput();
  });
  $("#outMore").addEventListener("click", function () {
    S.menu = !S.menu;
    render();
  });
  el.output.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && S.menu) {
      S.menu = false; render(); $("#outMore").focus();
    }
  });
  $("#bPreview").addEventListener("click", function () {
    S.menu = false; render(); $("#outMore").focus({ preventScroll: true });
    playResult(); hint("hPreview");
  });
  $("#bEdit").addEventListener("click", function () {
    if (S.home || S.phase !== "output") return;
    editFrom(Math.max(0, nextPending(-1)));
  });
  $("#bReviewAgain").addEventListener("click", function () {
    if (S.home || S.phase !== "output") return;
    S.c.forEach(function (c) { c.s = "pending"; });
    S.history = []; clearTips();
    editFrom(0);
  });
  $$(".seg-b").forEach(function (b, index, modes) {
    b.addEventListener("click", function () {
      if (S.home || S.phase !== "output" || generationTimer !== null) return;
      S.mode = b.getAttribute("data-mode"); S.menu = false; render();
    });
    b.addEventListener("keydown", function (e) {
      if (!/^Arrow(Left|Right|Up|Down)$/.test(e.key)) return;
      e.preventDefault();
      var other = modes[1 - index];
      other.click(); other.focus();
    });
  });
  el.fin.addEventListener("click", function () {
    if (S.home || S.phase !== "output" || generationTimer !== null) return;
    if (!kept().length) { S.phase = "review"; render(); hint("hNone"); return; }
    cancelReviewTimers(); pauseMedia();
    clearHint(); S.menu = false;
    var state = S, token = ++generationToken;
    el.fin.disabled = true;
    $$(".seg-b").forEach(function (b) { b.disabled = true; });
    el.prog.hidden = false;
    el.prog.classList.remove("run");
    void el.prog.offsetWidth;
    el.prog.classList.add("run");
    el.desc.textContent = t("working");
    generationTimer = setTimeout(function () {
      if (token !== generationToken || S !== state || S.phase !== "output") return;
      cancelGeneration();
      if (!kept().length) { S.phase = "review"; render(); hint("hNone"); return; }
      playEnd = null; S.playlist = null;
      S.phase = "ready"; S.saved = false;
      render(); focusTitle();
      hint("hFinal");
    }, reduceMotion ? 200 : 1500);
    render();
  });
  el.save.addEventListener("click", function () {
    if (S.home || S.phase !== "ready" || S.saved || !kept().length) return;
    S.saved = true;
    rule("save");
    render(); focusTitle();
    hint("hSave");
  });
  function playResult() {
    var k = kept();
    if (S.home || generationTimer !== null || !k.length) return;
    if (S.menu) { S.menu = false; render(); }
    S.playlist = k.map(function (x) { return { start: x.start, end: x.end }; });
    S.pi = 0;
    playRange(S.playlist[0].start, S.playlist[0].end);
  }
  $("#bPlayResult").addEventListener("click", playResult);
  $("#bAgain").addEventListener("click", function () {
    if (S.phase === "ready" && !S.home) showOutput();
  });
  $("#bShare").addEventListener("click", function () {
    if (S.phase === "ready" && !S.home) {
      rule("save"); hint("hShare");
    }
  });
  function clearTips() {
    $$("#rules li").forEach(function (li) { li.classList.remove("done"); });
  }
  function startOver() {
    cancelGeneration(); cancelReviewTimers(); clearHint();
    reset(); render(); playCurrent(); focusTitle();
    clearTips();
  }
  $("#bRestart").addEventListener("click", startOver);
  $("#simHome").addEventListener("click", function () {
    cancelGeneration(); cancelReviewTimers(); clearHint(); pauseMedia();
    S.home = true; S.menu = false; S.confirmNew = false;
    render(); focusTitle();
  });
  $("#bNewSample").addEventListener("click", function () {
    if (S.confirmNew) startOver();
    else { S.confirmNew = true; render(); }
  });
  $("#bResume").addEventListener("click", function () {
    S.home = false; S.confirmNew = false;
    render(); focusTitle();
    if (S.phase === "review" && !reduceMotion) playCurrent();
  });
  // Both dialogs pause the sample. Dismissing a dialog must not restart a
  // frozen impact frame or a video which finished before the dialog opened.
  var guide = $("#simGuide"), settings = $("#simSettings");
  function openDialog(dialog) {
    var intent = mediaIntent, shouldResume = !!(intent && intent.play);
    pauseMedia();
    dialog.addEventListener("close", function () {
      if (shouldResume && intent === mediaIntent && !S.home && !guide.open && !settings.open) {
        intent.play = true; requestMediaPlay();
      }
    }, { once: true });
    dialog.showModal();
  }
  function showGuide() { cancelReviewTimers(); openDialog(guide); }
  $("#simHelp").addEventListener("click", showGuide);
  $("#bHomeGuide").addEventListener("click", showGuide);
  $("#bCloseGuide").addEventListener("click", function () { guide.close(); });

  var before = $("#timeBefore"), after = $("#timeAfter"), preset = 1;
  var sensitivityButtons = [$("#presetLow"), $("#presetMid"), $("#presetHigh")];
  function selectPreset(index) {
    preset = index;
    sensitivityButtons.forEach(function (button, i) {
      button.setAttribute("aria-pressed", String(preset === i));
    });
    $("#sensitivityTip").textContent = t("sensitivity")[preset];
  }
  sensitivityButtons.forEach(function (button, i) {
    button.addEventListener("click", function () { selectPreset(i); });
  });
  function timingValid() {
    var valid = [before, after].every(function (input) {
      var n = Number(input.value);
      return input.value !== "" && n >= 0 && n <= 30 && n === round1(n);
    }) && Number(before.value) + Number(after.value) >= MIN_LEN;
    $("#timeError").hidden = valid;
    $("#bAnalyze").disabled = !valid;
    return valid;
  }
  [[before, "before"], [after, "after"]].forEach(function (pair) {
    var input = pair[0];
    input.addEventListener("input", timingValid);
    ["Less", "More"].forEach(function (action) {
      $("#" + pair[1] + action).addEventListener("click", function () {
        var n = Number(input.value) || 0;
        input.value = clamp(n + (action === "More" ? 0.1 : -0.1), 0, 30).toFixed(1);
        timingValid();
      });
    });
  });
  $("#bSettings").addEventListener("click", function () {
    cancelReviewTimers();
    before.value = S.before.toFixed(1);
    after.value = S.after.toFixed(1);
    selectPreset(S.preset); timingValid(); openDialog(settings);
  });
  $("#bCancelSettings").addEventListener("click", function () { settings.close(); });
  $("#bAnalyze").addEventListener("click", function () {
    if (!settings.open || !timingValid()) return;
    // The public guide has fixed markers. No footage is analyzed or uploaded.
    cancelGeneration(); cancelReviewTimers();
    reset(Number(before.value), Number(after.value), preset);
    settings.close();
    clearTips(); render(); playCurrent(); focusTitle();
    hint("hAnalyze");
  });
  el.playback.addEventListener("click", function () {
    if (S.home) return;
    if (!video.paused) { pauseMedia(); return; }
    if (playEnd !== null && video.currentTime < playEnd - 0.03 && mediaReady) {
      mediaIntent.play = true; requestMediaPlay();
    } else if (S.phase === "review") playCurrent();
    else playResult();
  });
  $("#simSound").addEventListener("click", function () {
    video.muted = !video.muted;
    this.setAttribute("aria-pressed", video.muted ? "false" : "true");
  });

  // start playing only while the simulator is on screen
  if (reduceMotion) mediaNotice("mediaManual");
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        simVisible = e.isIntersecting;
        if (e.isIntersecting && !S.home && !guide.open && !settings.open) {
          if (!mediaIntent && !reduceMotion) playCurrent();
          else if (mediaIntent && mediaIntent.play) {
            if (mediaReady) requestMediaPlay();
            else ensureMedia();
          }
        } else { playAttempt++; video.pause(); }
      });
    }, { threshold: 0.01 }).observe($(".sim-device"));
  }

  render();
  langListeners.push(render);

  /* ---------- init ---------- */
  loadFrames();
  sizeCanvas();
  onNav(); onStory();
  window.addEventListener("scroll", onScroll, { passive: true });
  var rz;
  window.addEventListener("resize", function () {
    clearTimeout(rz);
    rz = setTimeout(function () { sizeCanvas(); onScroll(); }, 120);
  });
})();
