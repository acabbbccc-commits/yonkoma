window.Yonkoma = window.Yonkoma || {};

((Yonkoma) => {
  const { stickSrc, manpuSrc, DEFAULT_CAPTION_COLOR, PANEL_COUNT } = Yonkoma.Constants;
  const { getState, getSelectedPanel, setSelectedPanel, getSelectedObj, getObjZIndex, normalizePanelFields, getStripStart, panelLabel } = Yonkoma.State;
  const { makeDraggable, makeResizable, makeTailDraggable, setupModel3DInteractions } = Yonkoma.Interactions;

  function getPanelsElements() {
    return [...document.querySelectorAll(".panel")];
  }

  function syncStages(panelCount) {
    const container = document.getElementById("stage");
    const stripCount = panelCount / PANEL_COUNT;
    if (container.childElementCount === stripCount) return;

    getPanelsElements().forEach(clearPanelNodes);
    container.replaceChildren();
    const select = document.getElementById("stripSelect");
    select.replaceChildren();
    const template = document.getElementById("panelTemplate");
    for (let strip = 0; strip < stripCount; strip++) {
      const start = strip * PANEL_COUNT;
      select.add(new Option(`${strip + 1}枠目 / ${stripCount}`, start));
      const stage = document.createElement("div");
      stage.className = "stage";
      for (let row = 0; row < PANEL_COUNT; row++) {
        const panel = template.content.firstElementChild.cloneNode(true);
        panel.dataset.idx = start + row;
        const label = panel.querySelector(".panel-label");
        label.textContent = stripCount === 1 ? row + 1 : `${strip + 1}-${row + 1}`;
        label.title = `${panelLabel(start + row)}のキャプションを編集`;
        if (row === 0) panel.querySelector(".panel-clone-btn").remove();
        stage.appendChild(panel);
      }
      container.appendChild(stage);
    }
  }

  function selectPanel(idx) {
    setSelectedPanel(idx);
    getPanelsElements().forEach((panelEl, i) => {
      panelEl.classList.toggle("selected", i === idx);
    });
    const start = getStripStart(idx);
    document.getElementById("btnClonePrevPanel").disabled = idx === start;
    document.getElementById("stripSelect").value = start;
    document.getElementById("btnRemoveStrip").disabled = start === 0;
  }

  function revealSelectedPanel() {
    getPanelsElements()[getSelectedPanel()]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  function updateSelectionUI() {
    document.querySelectorAll(".stickman, .manpu, .custom-img, .model-3d, .bubble").forEach(el => {
      el.classList.remove("selected");
    });

    const selectedObj = getSelectedObj();
    if (!selectedObj) return;

    const panelEl = getPanelsElements()[selectedObj.panel];
    if (!panelEl) return;
    const target = panelEl.querySelector(`[data-id="${selectedObj.id}"]`);
    if (target) target.classList.add("selected");
  }

  function clearPanelNodes(panelEl) {
    const oldNodes = panelEl.querySelectorAll(".stickman, .manpu, .custom-img, .model-3d, .bubble, .panel-caption");
    oldNodes.forEach(node => {
      if (node.classList.contains("model-3d")) {
        const canvas = node.querySelector("canvas");
        if (canvas) Yonkoma.Model3D.disposeCanvasRenderer(canvas);
      }
      node.remove();
    });
  }

  function isObjectSelected(selectedObj, type, id) {
    return Boolean(selectedObj && selectedObj.type === type && selectedObj.id === id);
  }

  function renderCaptionElement(panelEl, panelIdx, position, text, color) {
    if (!text) return;
    const cap = document.createElement("div");
    cap.className = `panel-caption ${position}`;
    cap.textContent = text;
    cap.style.color = color || DEFAULT_CAPTION_COLOR;
    cap.title = position === "top" ? "クリックして上部キャプションを編集" : "クリックして下部キャプションを編集";
    cap.addEventListener("click", (e) => {
      e.stopPropagation();
      Yonkoma.Props.showActivePanelCaption(panelIdx, position);
    });
    panelEl.appendChild(cap);
  }

  function renderPanelModels(panelEl, panel, panelIdx, selectedObj) {
    (panel.models || []).forEach(model => {
      const div = document.createElement("div");
      div.className = "model-3d" + (isObjectSelected(selectedObj, "model", model.id) ? " selected" : "");
      div.dataset.id = model.id;

      const width = Math.round((model.baseW || 160) * (model.scale || 1));
      const height = Math.round((model.baseH || 160) * (model.scale || 1));
      div.style.left = model.x + "px";
      div.style.top = model.y + "px";
      div.style.width = width + "px";
      div.style.height = height + "px";
      div.style.zIndex = getObjZIndex(model, "model");

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      div.appendChild(canvas);

      const badge = document.createElement("div");
      badge.className = "model-3d-badge";
      badge.textContent = "3D";
      div.appendChild(badge);

      const resizeHandle = document.createElement("div");
      resizeHandle.className = "resize-handle";
      div.appendChild(resizeHandle);

      panelEl.appendChild(div);

      Yonkoma.Model3D.renderModel3DCanvas(model, canvas, width, height);
      setupModel3DInteractions(div, resizeHandle, model, panelIdx);
    });
  }

  function renderMediaLayerItem(panelEl, item, type, className, srcUrl, panelIdx, selectedObj) {
    const div = document.createElement("div");
    div.className = className + (isObjectSelected(selectedObj, type, item.id) ? " selected" : "");
    div.dataset.id = item.id;
    div.style.left = item.x + "px";
    div.style.top = item.y + "px";
    div.style.width = (item.baseW * item.scale) + "px";
    div.style.height = (item.baseH * item.scale) + "px";
    div.style.zIndex = getObjZIndex(item, type);

    const img = document.createElement("img");
    img.src = srcUrl;
    img.draggable = false;
    if (item.flipX) {
      img.style.transform = "scaleX(-1)";
    }
    div.appendChild(img);

    panelEl.appendChild(div);
    makeDraggable(div, item, type, panelIdx);
  }

  function renderPanelBubbles(panelEl, panel, panelIdx, selectedObj) {
    panel.bubbles.forEach(bubble => {
      if (bubble.fontSize == null) bubble.fontSize = 14;
      if (!bubble.tailSide || bubble.tailSide.includes("-")) bubble.tailSide = "bottom";
      if (bubble.tailPos == null) bubble.tailPos = 0.5;

      const div = document.createElement("div");
      div.className = "bubble" + (isObjectSelected(selectedObj, "bubble", bubble.id) ? " selected" : "");
      div.dataset.id = bubble.id;
      div.style.left = bubble.x + "px";
      div.style.top = bubble.y + "px";
      div.style.width = bubble.w + "px";
      div.style.height = bubble.h + "px";
      div.style.zIndex = getObjZIndex(bubble, "bubble");
      div.style.setProperty("--tail-pos", (bubble.tailPos * 100) + "%");
      div.style.setProperty("--font-size", bubble.fontSize + "px");

      const textEl = document.createElement("div");
      textEl.className = "bubble-text";
      textEl.textContent = bubble.text || "…";
      div.appendChild(textEl);

      const tail = document.createElement("div");
      tail.className = "tail tail-" + bubble.tailSide;
      div.appendChild(tail);

      const tailHandle = document.createElement("div");
      tailHandle.className = "tail-handle handle-" + bubble.tailSide;
      div.appendChild(tailHandle);

      const resizeHandle = document.createElement("div");
      resizeHandle.className = "resize-handle";
      div.appendChild(resizeHandle);

      panelEl.appendChild(div);
      makeDraggable(div, bubble, "bubble", panelIdx);
      makeResizable(resizeHandle, div, bubble, panelIdx);
      makeTailDraggable(tailHandle, div, bubble, panelIdx);
    });
  }

  function renderPanelCaptions(panelEl, panelIdx, panel) {
    renderCaptionElement(panelEl, panelIdx, "top", panel.topCaption, panel.topCaptionColor);
    renderCaptionElement(panelEl, panelIdx, "bottom", panel.bottomCaption, panel.bottomCaptionColor);
  }

  function updateSelectedCaptions() {
    const idx = getSelectedPanel();
    const panelEl = getPanelsElements()[idx];
    panelEl.querySelectorAll(".panel-caption").forEach(el => el.remove());
    renderPanelCaptions(panelEl, idx, getState().panels[idx]);
  }

  function renderPanel(panelEl, panelIdx) {
    const panel = getState().panels[panelIdx];
    const selectedObj = getSelectedObj();
    clearPanelNodes(panelEl);
    normalizePanelFields(panel);

    renderPanelCaptions(panelEl, panelIdx, panel);
    renderPanelModels(panelEl, panel, panelIdx, selectedObj);
    panel.stickmen.forEach(s => {
      renderMediaLayerItem(panelEl, s, "stickman", "stickman", stickSrc(s.src), panelIdx, selectedObj);
    });
    panel.manpu.forEach(m => {
      renderMediaLayerItem(panelEl, m, "manpu", "manpu", manpuSrc(m.src), panelIdx, selectedObj);
    });
    panel.images.forEach(im => {
      renderMediaLayerItem(panelEl, im, "image", "custom-img", im.dataUrl, panelIdx, selectedObj);
    });
    renderPanelBubbles(panelEl, panel, panelIdx, selectedObj);
  }

  function renderSelectedPanel() {
    const idx = getSelectedPanel();
    renderPanel(getPanelsElements()[idx], idx);
  }

  function renderAll() {
    syncStages(getState().panels.length);
    selectPanel(getSelectedPanel());
    getPanelsElements().forEach(renderPanel);
  }

  Yonkoma.Render = {
    getPanelsElements,
    selectPanel,
    revealSelectedPanel,
    updateSelectionUI,
    updateSelectedCaptions,
    renderSelectedPanel,
    renderAll
  };
})(window.Yonkoma);
