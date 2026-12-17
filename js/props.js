window.Yonkoma = window.Yonkoma || {};

((Yonkoma) => {
  const { PRESET_COLORS, DEFAULT_CAPTION_COLOR, PANEL_COUNT } = Yonkoma.Constants;
  const { setStatus, clamp } = Yonkoma.Utils;
  const {
    getState,
    getStripStart,
    panelLabel,
    getSelectedPanel,
    getSelectedObj,
    setSelectedObj,
    getObjZIndex,
    getPanelObjects,
    findObjectListInPanel,
    normalizePanelFields
  } = Yonkoma.State;

  const MAX_Z_INDEX = 99;
  const SLIDER_MAX_Z_INDEX = 30;
  const BUBBLE_SIDES = ["top", "bottom", "left", "right"];
  const BUBBLE_SIDE_LABELS = { top: "上", bottom: "下", left: "左", right: "右" };

  function renderZIndexHtml(curZ) {
    return `
      <div class="z-index-control" style="margin:10px 0;padding:10px 0;border-top:1px solid #e2e8f0;border-bottom:1px solid #e2e8f0">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
          <span style="font-size:12px;font-weight:700;color:#1e293b">重なり順 (z-index)</span>
          <span id="valZIndex" style="font-size:11px;font-weight:bold;color:#2563eb;background:#eff6ff;padding:1px 6px;border-radius:4px;border:1px solid #bfdbfe">${curZ}</span>
        </div>
        <div style="display:flex;gap:4px;margin-bottom:8px">
          <button type="button" id="btnBringToFront" style="flex:1;padding:5px 2px;font-size:11px;font-weight:600;background:#f8fafc;border:1px solid #cbd5e1;border-radius:4px;cursor:pointer" title="最前面へ移動">最前面</button>
          <button type="button" id="btnBringForward" style="flex:1;padding:5px 2px;font-size:11px;font-weight:600;background:#f8fafc;border:1px solid #cbd5e1;border-radius:4px;cursor:pointer" title="1つ前面へ移動">前面へ</button>
          <button type="button" id="btnSendBackward" style="flex:1;padding:5px 2px;font-size:11px;font-weight:600;background:#f8fafc;border:1px solid #cbd5e1;border-radius:4px;cursor:pointer" title="1つ後面へ移動">後面へ</button>
          <button type="button" id="btnSendToBack" style="flex:1;padding:5px 2px;font-size:11px;font-weight:600;background:#f8fafc;border:1px solid #cbd5e1;border-radius:4px;cursor:pointer" title="最背面へ移動">最背面</button>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <input type="range" id="zIndexRange" min="0" max="${SLIDER_MAX_Z_INDEX}" step="1" value="${clamp(curZ, 0, SLIDER_MAX_Z_INDEX)}" style="flex:1;cursor:pointer">
          <input type="number" id="zIndexInput" min="0" max="${MAX_Z_INDEX}" step="1" value="${curZ}" style="width:50px;padding:3px 4px;font-size:12px;font-weight:600;border:1px solid #cbd5e1;border-radius:4px;text-align:center">
        </div>
      </div>
    `;
  }

  function computeNextZIndex(panel, obj, type, direction) {
    const allObjs = getPanelObjects(panel);
    const curZ = getObjZIndex(obj, type);
    const otherZs = allObjs.filter(o => o.obj !== obj).map(o => o.z);

    if (direction === "front") {
      const maxZ = otherZs.length ? Math.max(...otherZs) : 0;
      return Math.max(curZ, maxZ) + 1;
    }
    if (direction === "forward") {
      const higher = otherZs.filter(z => z >= curZ).sort((a, b) => a - b);
      return higher.length > 0 ? higher[0] + 1 : curZ + 1;
    }
    if (direction === "backward") {
      const lower = otherZs.filter(z => z <= curZ).sort((a, b) => b - a);
      return lower.length > 0 ? Math.max(0, lower[0] - 1) : Math.max(0, curZ - 1);
    }
    if (direction === "back") {
      const minZ = otherZs.length ? Math.min(...otherZs) : 0;
      if (minZ <= 0) {
        const shift = 1 - minZ;
        allObjs.forEach(o => {
          if (o.obj !== obj) o.obj.zIndex = o.z + shift;
        });
        return 0;
      }
      return Math.max(0, minZ - 1);
    }
    return curZ;
  }

  function bindZIndexEvents(obj, type, panel) {
    const rangeEl = document.getElementById("zIndexRange");
    const numEl = document.getElementById("zIndexInput");
    const valEl = document.getElementById("valZIndex");

    const applyZ = (rawValue) => {
      const nextZ = clamp(parseInt(rawValue, 10) || 0, 0, MAX_Z_INDEX);
      obj.zIndex = nextZ;
      if (rangeEl) rangeEl.value = clamp(nextZ, 0, SLIDER_MAX_Z_INDEX);
      if (numEl) numEl.value = nextZ;
      if (valEl) valEl.textContent = nextZ;
      Yonkoma.Render.renderSelectedPanel();
      Yonkoma.Storage.autoSave();
    };

    if (rangeEl) rangeEl.addEventListener("input", (e) => applyZ(e.target.value));
    if (numEl) {
      numEl.addEventListener("input", (e) => applyZ(e.target.value));
      numEl.addEventListener("change", (e) => applyZ(e.target.value));
    }

    const buttonDirections = [
      ["btnBringToFront", "front"],
      ["btnBringForward", "forward"],
      ["btnSendBackward", "backward"],
      ["btnSendToBack", "back"]
    ];
    buttonDirections.forEach(([buttonId, direction]) => {
      const btn = document.getElementById(buttonId);
      if (btn) {
        btn.addEventListener("click", () => applyZ(computeNextZIndex(panel, obj, type, direction)));
      }
    });
  }

  function isFormElement(el) {
    return Boolean(el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA"));
  }

  function handleLayerShortcut(e) {
    const selectedObj = getSelectedObj();
    if (!selectedObj || isFormElement(e.target)) return;

    const panel = getState().panels[selectedObj.panel];
    if (!panel) return;

    const list = findObjectListInPanel(panel, selectedObj.type);
    if (!list) return;
    const obj = list.find(x => x.id === selectedObj.id);
    if (!obj) return;

    let direction = null;
    if (e.key === "]" || e.key === "}") {
      direction = e.shiftKey ? "front" : "forward";
    } else if (e.key === "[" || e.key === "{") {
      direction = e.shiftKey ? "back" : "backward";
    }
    if (!direction) return;

    e.preventDefault();
    obj.zIndex = clamp(computeNextZIndex(panel, obj, selectedObj.type, direction), 0, MAX_Z_INDEX);
    Yonkoma.Render.renderSelectedPanel();
    renderProps();
    Yonkoma.Storage.autoSave();
    setStatus(`重なり順 (z-index): ${obj.zIndex}`);
  }

  function showActivePanelCaption(panelIdx, targetFocus) {
    const state = getState();
    if (typeof panelIdx === "number" && panelIdx >= 0 && panelIdx < state.panels.length) {
      Yonkoma.Render.selectPanel(panelIdx);
    }
    setSelectedObj(null);
    Yonkoma.Render.updateSelectionUI();
    renderProps(targetFocus);
    setStatus(`${panelLabel(getSelectedPanel())}のキャプション編集を表示しました`);
  }

  function renderColorPaletteHtml(targetKey, currentColor) {
    return PRESET_COLORS.map(preset => {
      const isSelected = (currentColor || "").toLowerCase() === preset.color.toLowerCase();
      const borderColor = preset.color === "#ffffff" ? "#cbd5e1" : "rgba(0,0,0,0.2)";
      const outline = isSelected ? "2px solid #2563eb" : "none";
      return `<button type="button" class="caption-color-btn" data-target="${targetKey}" data-color="${preset.color}" title="${preset.name}" style="width:20px;height:20px;padding:0;border-radius:4px;background:${preset.color};border:1px solid ${borderColor};cursor:pointer;outline:${outline};outline-offset:1px"></button>`;
    }).join("");
  }

  function renderCaptionFieldHtml(title, colorInputId, textareaId, placeholder, textValue, colorValue) {
    const color = colorValue || DEFAULT_CAPTION_COLOR;
    return `
      <div style="border:1px solid #e2e8f0;border-radius:6px;padding:8px;margin-bottom:10px;background:#f8fafc">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
          <span style="font-size:12px;font-weight:700;color:#1e293b">${title}</span>
          <div style="display:flex;align-items:center;gap:5px">
            <span style="font-size:11px;color:#64748b">文字色:</span>
            <input type="color" id="${colorInputId}" value="${color}" style="width:28px;height:22px;padding:0;border:1px solid #cbd5e1;border-radius:3px;cursor:pointer;background:#fff;vertical-align:middle">
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:4px;margin-bottom:6px;flex-wrap:wrap">
          <span style="font-size:10px;color:#94a3b8">パレット:</span>
          ${renderColorPaletteHtml(colorInputId, color)}
        </div>
        <textarea id="${textareaId}" placeholder="${placeholder}" style="writing-mode:horizontal-tb;text-orientation:mixed;height:52px;width:100%;box-sizing:border-box;margin:0;color:${color};font-weight:bold">${textValue || ""}</textarea>
      </div>
    `;
  }

  function renderCaptionEditor(propsContent, panel, selectedPanel, targetFocus) {
    normalizePanelFields(panel);

    const start = getStripStart(selectedPanel);
    const panelTabsHtml = Array.from({ length: PANEL_COUNT }, (_, row) => {
      const idx = start + row;
      const active = selectedPanel === idx;
      return `<button type="button" class="btn-panel-tab" data-idx="${idx}" style="flex:1;padding:5px 0;font-size:11px;font-weight:600;border:1px solid ${active ? "#2563eb" : "#cbd5e1"};background:${active ? "#2563eb" : "#f8fafc"};color:${active ? "#fff" : "#334155"};border-radius:4px;cursor:pointer">コマ${row + 1}</button>`;
    }).join("");

    propsContent.innerHTML = `
      <div class="section">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
          <strong style="font-size:0.9rem">キャプション</strong>
          <span style="font-size:11px;color:#64748b">${panelLabel(selectedPanel)}</span>
        </div>
        <div style="display:flex;gap:4px;margin-bottom:8px">${panelTabsHtml}</div>
        <div class="panel-action-row">
          <button type="button" id="btnClonePrevPanelSide" class="btn-clone-panel"${selectedPanel === start ? " disabled" : ""} title="1つ上のコマをこのコマにクローン">↑ 上をクローン</button>
          <button type="button" id="btnSaveActivePanelSide" class="btn-save-panel-side" title="このコマをテンプレートとして保存">このコマを保存</button>
        </div>
        ${renderCaptionFieldHtml("上部キャプション", "topCaptionColor", "topCaption", "上部に表示するテキスト", panel.topCaption, panel.topCaptionColor)}
        ${renderCaptionFieldHtml("下部キャプション", "bottomCaptionColor", "bottomCaption", "下部に表示するテキスト", panel.bottomCaption, panel.bottomCaptionColor)}
      </div>
      <div class="empty-state" style="margin-top:12px">オブジェクトを選択すると詳細を編集できます</div>
    `;

    const topEl = document.getElementById("topCaption");
    const botEl = document.getElementById("bottomCaption");
    const topColorEl = document.getElementById("topCaptionColor");
    const botColorEl = document.getElementById("bottomCaptionColor");

    propsContent.querySelectorAll(".btn-panel-tab").forEach(btn => {
      btn.addEventListener("click", () => {
        Yonkoma.Render.selectPanel(parseInt(btn.dataset.idx, 10));
        Yonkoma.Render.revealSelectedPanel();
        renderProps();
      });
    });

    const cloneSideBtn = document.getElementById("btnClonePrevPanelSide");
    if (cloneSideBtn) {
      cloneSideBtn.addEventListener("click", () => {
        if (typeof Yonkoma.clonePreviousPanel === "function") {
          Yonkoma.clonePreviousPanel(selectedPanel);
        }
      });
    }

    const savePanelSideBtn = document.getElementById("btnSaveActivePanelSide");
    if (savePanelSideBtn) {
      savePanelSideBtn.addEventListener("click", () => {
        const nameInput = document.getElementById("panelSaveName");
        const customName = nameInput ? nameInput.value : "";
        Yonkoma.Storage.savePanelTemplate(selectedPanel, customName);
        if (nameInput) nameInput.value = "";
      });
    }

    propsContent.querySelectorAll(".caption-color-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.target;
        const color = btn.dataset.color;
        if (target === "topCaptionColor") {
          panel.topCaptionColor = color;
          topColorEl.value = color;
          topEl.style.color = color;
        } else if (target === "bottomCaptionColor") {
          panel.bottomCaptionColor = color;
          botColorEl.value = color;
          botEl.style.color = color;
        }
        Yonkoma.Render.updateSelectedCaptions();
        renderProps();
        Yonkoma.Storage.autoSave();
      });
    });

    const bindCaptionTextAndColor = (textEl, colorEl, textProp, colorProp) => {
      textEl.addEventListener("input", () => {
        panel[textProp] = textEl.value;
        Yonkoma.Render.updateSelectedCaptions();
      });
      textEl.addEventListener("change", Yonkoma.Storage.autoSave);

      colorEl.addEventListener("input", (e) => {
        panel[colorProp] = e.target.value;
        textEl.style.color = e.target.value;
        Yonkoma.Render.updateSelectedCaptions();
      });
      colorEl.addEventListener("change", () => {
        Yonkoma.Storage.autoSave();
        renderProps();
      });
    };

    bindCaptionTextAndColor(topEl, topColorEl, "topCaption", "topCaptionColor");
    bindCaptionTextAndColor(botEl, botColorEl, "bottomCaption", "bottomCaptionColor");

    if (targetFocus === "bottom" && botEl) botEl.focus();
    else if (targetFocus === "top" && topEl) topEl.focus();
  }

  function renderModel3DProps(propsContent, objPanel, selectedObj) {
    const list = objPanel.models || [];
    const model = list.find(x => x.id === selectedObj.id);
    if (!model) { propsContent.innerHTML = ""; return; }
    if (!model.interactionMode) model.interactionMode = "rotate";

    propsContent.innerHTML = `
      <div class="section">
        <strong>3Dモデル</strong>
        <div style="font-size:11px;color:#64748b;margin-bottom:8px;word-break:break-all">${model.name || "GLB"}</div>

        <label style="margin-top:4px">ドラッグ操作モード</label>
        <div style="display:flex;gap:4px;margin-bottom:6px">
          <button id="btnModeRotate" style="flex:1;padding:6px;border-radius:4px;font-size:11px;cursor:pointer;border:1px solid #cbd5e1;background:${model.interactionMode === "rotate" ? "#2563eb;color:#fff" : "#f8fafc"}">🔄 3D向き変更</button>
          <button id="btnModeMove" style="flex:1;padding:6px;border-radius:4px;font-size:11px;cursor:pointer;border:1px solid #cbd5e1;background:${model.interactionMode === "move" ? "#2563eb;color:#fff" : "#f8fafc"}">✥ コマ内移動</button>
        </div>
        <small style="color:#64748b;font-size:11px;line-height:1.4;display:block;margin-bottom:8px">※画面上のモデルをドラッグで向き変更、ホイールで拡大縮小、Shift+ドラッグで3D位置移動が可能です。</small>

        <label>水平向き (左右回転): <span id="valRotY">${Math.round(model.rotY || 0)}°</span></label>
        <input type="range" id="rotYRange" min="-180" max="180" step="1" value="${model.rotY || 0}">

        <label>上下向き (上下回転): <span id="valRotX">${Math.round(model.rotX || 0)}°</span></label>
        <input type="range" id="rotXRange" min="-90" max="90" step="1" value="${model.rotX || 0}">

        <label>傾き (ロール回転): <span id="valRotZ">${Math.round(model.rotZ || 0)}°</span></label>
        <input type="range" id="rotZRange" min="-180" max="180" step="1" value="${model.rotZ || 0}">

        <div style="display:flex;gap:4px;margin:6px 0 10px 0;flex-wrap:wrap">
          <button id="btnPresetFront" style="flex:1;min-width:45px;font-size:11px;padding:4px;background:#f1f5f9;border:1px solid #cbd5e1;border-radius:4px;cursor:pointer">正面</button>
          <button id="btnPresetRight" style="flex:1;min-width:45px;font-size:11px;padding:4px;background:#f1f5f9;border:1px solid #cbd5e1;border-radius:4px;cursor:pointer">右</button>
          <button id="btnPresetBack" style="flex:1;min-width:45px;font-size:11px;padding:4px;background:#f1f5f9;border:1px solid #cbd5e1;border-radius:4px;cursor:pointer">背面</button>
          <button id="btnPresetLeft" style="flex:1;min-width:45px;font-size:11px;padding:4px;background:#f1f5f9;border:1px solid #cbd5e1;border-radius:4px;cursor:pointer">左</button>
          <button id="btnPresetIso" style="flex:1;min-width:45px;font-size:11px;padding:4px;background:#f1f5f9;border:1px solid #cbd5e1;border-radius:4px;cursor:pointer">斜め</button>
        </div>

        <label>3D拡大 (ズーム): <span id="valZoom">${Math.round((model.zoom || 1) * 100)}%</span></label>
        <input type="range" id="zoomRange" min="0.2" max="4" step="0.05" value="${model.zoom || 1}">

        <label>3D位置 左右 (X): <span id="valPanX">${(model.panX || 0).toFixed(2)}</span></label>
        <input type="range" id="panXRange" min="-3" max="3" step="0.05" value="${model.panX || 0}">

        <label>3D位置 上下 (Y): <span id="valPanY">${(model.panY || 0).toFixed(2)}</span></label>
        <input type="range" id="panYRange" min="-3" max="3" step="0.05" value="${model.panY || 0}">

        <label>3D位置 前後 (Z): <span id="valPanZ">${(model.panZ || 0).toFixed(2)}</span></label>
        <input type="range" id="panZRange" min="-3" max="3" step="0.05" value="${model.panZ || 0}">

        <button id="btnReset3D" style="width:100%;margin:4px 0 10px 0;padding:5px;font-size:11px;background:#e2e8f0;border:none;border-radius:4px;cursor:pointer">3D姿勢・位置を初期化</button>

        <hr style="margin:10px 0;border:0;border-top:1px solid #e2e8f0">

        <label>枠サイズ (拡大縮小): <span id="valScale">${Math.round((model.scale || 1) * 100)}%</span></label>
        <input type="range" id="scaleRange" min="0.2" max="3" step="0.05" value="${model.scale || 1}">

        ${renderZIndexHtml(getObjZIndex(model, "model"))}

        <button id="btnDelete" style="width:100%;background:#ef4444;color:white;border:none;padding:8px;border-radius:6px;cursor:pointer;margin-top:10px;font-weight:600">3Dモデルを削除</button>
      </div>
    `;

    document.getElementById("btnModeRotate").addEventListener("click", () => {
      model.interactionMode = "rotate";
      renderProps();
    });
    document.getElementById("btnModeMove").addEventListener("click", () => {
      model.interactionMode = "move";
      renderProps();
    });

    const bindTransformRange = (id, prop, isFloat, scaleFactor, valId, unit) => {
      const el = document.getElementById(id);
      const valEl = document.getElementById(valId);
      if (!el) return;
      el.addEventListener("input", (e) => {
        const val = isFloat ? parseFloat(e.target.value) : parseInt(e.target.value, 10);
        model[prop] = val;
        if (valEl) {
          valEl.textContent = (scaleFactor ? Math.round(val * scaleFactor) : (isFloat ? val.toFixed(2) : val)) + (unit || "");
        }
        Yonkoma.Model3D.updateModel3DTransform(model);
      });
      el.addEventListener("change", Yonkoma.Storage.autoSave);
    };

    bindTransformRange("rotYRange", "rotY", false, 0, "valRotY", "°");
    bindTransformRange("rotXRange", "rotX", false, 0, "valRotX", "°");
    bindTransformRange("rotZRange", "rotZ", false, 0, "valRotZ", "°");
    bindTransformRange("zoomRange", "zoom", true, 100, "valZoom", "%");
    bindTransformRange("panXRange", "panX", true, 0, "valPanX", "");
    bindTransformRange("panYRange", "panY", true, 0, "valPanY", "");
    bindTransformRange("panZRange", "panZ", true, 0, "valPanZ", "");

    const applyRotationPreset = (rx, ry, rz) => {
      model.rotX = rx;
      model.rotY = ry;
      model.rotZ = rz;
      Yonkoma.Model3D.updateModel3DTransform(model);
      Yonkoma.Model3D.syncPropsUI(model);
      Yonkoma.Storage.autoSave();
    };

    document.getElementById("btnPresetFront").addEventListener("click", () => applyRotationPreset(0, 0, 0));
    document.getElementById("btnPresetRight").addEventListener("click", () => applyRotationPreset(0, 90, 0));
    document.getElementById("btnPresetBack").addEventListener("click", () => applyRotationPreset(0, 180, 0));
    document.getElementById("btnPresetLeft").addEventListener("click", () => applyRotationPreset(0, -90, 0));
    document.getElementById("btnPresetIso").addEventListener("click", () => applyRotationPreset(15, -30, 0));

    document.getElementById("btnReset3D").addEventListener("click", () => {
      model.rotX = 15;
      model.rotY = -30;
      model.rotZ = 0;
      model.zoom = 1;
      model.panX = 0;
      model.panY = 0;
      model.panZ = 0;
      Yonkoma.Model3D.updateModel3DTransform(model);
      Yonkoma.Model3D.syncPropsUI(model);
      Yonkoma.Storage.autoSave();
    });

    document.getElementById("scaleRange").addEventListener("input", (e) => {
      model.scale = parseFloat(e.target.value);
      document.getElementById("valScale").textContent = Math.round(model.scale * 100) + "%";
      Yonkoma.Render.renderSelectedPanel();
    });
    document.getElementById("scaleRange").addEventListener("change", Yonkoma.Storage.autoSave);
    bindZIndexEvents(model, "model", objPanel);

    document.getElementById("btnDelete").addEventListener("click", () => {
      const idx = list.findIndex(x => x.id === model.id);
      if (idx >= 0) {
        list.splice(idx, 1);
        Yonkoma.Model3D.disposeModelResources(model.id);
        setSelectedObj(null);
        Yonkoma.Render.renderSelectedPanel();
        renderProps();
        Yonkoma.Storage.autoSave();
        setStatus("3Dモデルを削除しました");
      }
    });
  }

  function renderMediaObjectProps(propsContent, objPanel, selectedObj) {
    const labelByType = { stickman: "棒人間", manpu: "漫符", image: "画像" };
    const list = findObjectListInPanel(objPanel, selectedObj.type) || [];
    const item = list.find(x => x.id === selectedObj.id);
    if (!item) { propsContent.innerHTML = ""; return; }

    const isImage = selectedObj.type === "image";
    propsContent.innerHTML = `
      <div class="section">
        <strong>${labelByType[selectedObj.type]}</strong>
        <label id="scaleLabel">拡大縮小 (${Math.round(item.scale * 100)}%)</label>
        <input type="range" id="scaleRange" min="0.1" max="4" step="0.05" value="${item.scale}">
        ${isImage ? `<button id="btnFlipX" type="button" class="btn-flip${item.flipX ? " active" : ""}">左右反転</button>` : ""}
        ${renderZIndexHtml(getObjZIndex(item, selectedObj.type))}
        <button id="btnDelete">削除</button>
      </div>
    `;

    document.getElementById("scaleRange").addEventListener("input", (e) => {
      item.scale = parseFloat(e.target.value);
      const lbl = document.getElementById("scaleLabel");
      if (lbl) lbl.textContent = `拡大縮小 (${Math.round(item.scale * 100)}%)`;
      Yonkoma.Render.renderSelectedPanel();
      setSelectedObj({ ...selectedObj });
    });
    document.getElementById("scaleRange").addEventListener("change", Yonkoma.Storage.autoSave);

    if (isImage) {
      const btnFlipX = document.getElementById("btnFlipX");
      if (btnFlipX) {
        btnFlipX.addEventListener("click", () => {
          item.flipX = !item.flipX;
          Yonkoma.Render.renderSelectedPanel();
          renderProps();
          Yonkoma.Storage.autoSave();
        });
      }
    }

    bindZIndexEvents(item, selectedObj.type, objPanel);

    document.getElementById("btnDelete").addEventListener("click", () => {
      if (selectedObj.type === "stickman") {
        objPanel.stickmen = objPanel.stickmen.filter(x => x.id !== item.id);
      } else if (selectedObj.type === "manpu") {
        objPanel.manpu = objPanel.manpu.filter(x => x.id !== item.id);
      } else {
        objPanel.images = objPanel.images.filter(x => x.id !== item.id);
      }
      setSelectedObj(null);
      Yonkoma.Render.renderSelectedPanel();
      renderProps();
      Yonkoma.Storage.autoSave();
    });
  }

  function renderBubbleProps(propsContent, objPanel, selectedObj) {
    const bubble = objPanel.bubbles.find(x => x.id === selectedObj.id);
    if (!bubble) { propsContent.innerHTML = ""; return; }
    if (bubble.fontSize == null) bubble.fontSize = 14;
    if (!bubble.tailSide || bubble.tailSide.includes("-")) bubble.tailSide = "bottom";
    if (bubble.tailPos == null) bubble.tailPos = 0.5;

    const sideButtonsHtml = BUBBLE_SIDES.map(side =>
      `<button type="button" class="side-btn" data-side="${side}" style="flex:1;padding:6px;background:${bubble.tailSide === side ? "#2563eb" : "#334155"};color:#fff;border:none;border-radius:4px;cursor:pointer">${BUBBLE_SIDE_LABELS[side]}</button>`
    ).join("");

    propsContent.innerHTML = `
      <div class="section">
        <strong>吹き出し（縦書き）</strong>
        <label>テキスト</label>
        <textarea id="bubbleText">${bubble.text || ""}</textarea>
        <label>文字サイズ (${bubble.fontSize}px)</label>
        <input type="range" id="fontSizeRange" min="10" max="36" step="1" value="${bubble.fontSize}">
        <label>しっぽの方向</label>
        <div style="display:flex;gap:4px;margin-bottom:8px">${sideButtonsHtml}</div>
        <label>辺上の位置 (${Math.round(bubble.tailPos * 100)}%)</label>
        <input type="range" id="tailPosRange" min="0.1" max="0.9" step="0.01" value="${bubble.tailPos}">
        <label>幅: ${bubble.w}px / 高さ: ${bubble.h}px</label>
        <p style="font-size:0.75rem;color:#94a3b8;margin:6px 0">※ 青い丸をドラッグして辺と位置を変更</p>
        ${renderZIndexHtml(getObjZIndex(bubble, "bubble"))}
        <button id="btnDelete">削除</button>
      </div>
    `;

    bindZIndexEvents(bubble, "bubble", objPanel);

    const textAreaEl = document.getElementById("bubbleText");
    textAreaEl.addEventListener("input", () => {
      bubble.text = textAreaEl.value;
      const el = document.querySelector(`.bubble[data-id="${bubble.id}"] .bubble-text`);
      if (el) el.textContent = bubble.text || "…";
    });
    textAreaEl.addEventListener("change", Yonkoma.Storage.autoSave);

    document.getElementById("fontSizeRange").addEventListener("input", (e) => {
      bubble.fontSize = parseInt(e.target.value, 10);
      const bubbleEl = document.querySelector(`.bubble[data-id="${bubble.id}"]`);
      if (bubbleEl) bubbleEl.style.setProperty("--font-size", bubble.fontSize + "px");
      e.target.previousElementSibling.textContent = `文字サイズ (${bubble.fontSize}px)`;
    });
    document.getElementById("fontSizeRange").addEventListener("change", Yonkoma.Storage.autoSave);

    document.getElementById("tailPosRange").addEventListener("input", (e) => {
      bubble.tailPos = parseFloat(e.target.value);
      const bubbleEl = document.querySelector(`.bubble[data-id="${bubble.id}"]`);
      if (bubbleEl) Yonkoma.Interactions.applyTailVisual(bubbleEl, bubble);
      e.target.previousElementSibling.textContent = `辺上の位置 (${Math.round(bubble.tailPos * 100)}%)`;
    });
    document.getElementById("tailPosRange").addEventListener("change", Yonkoma.Storage.autoSave);

    document.querySelectorAll(".side-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        bubble.tailSide = btn.dataset.side;
        Yonkoma.Render.renderSelectedPanel();
        renderProps();
        Yonkoma.Storage.autoSave();
      });
    });

    document.getElementById("btnDelete").addEventListener("click", () => {
      objPanel.bubbles = objPanel.bubbles.filter(x => x.id !== bubble.id);
      setSelectedObj(null);
      Yonkoma.Render.renderSelectedPanel();
      renderProps();
      Yonkoma.Storage.autoSave();
    });
  }

  function renderProps(targetFocus) {
    const propsContent = document.getElementById("propsContent");
    if (!propsContent) return;

    const selectedObj = getSelectedObj();
    const selectedPanel = getSelectedPanel();
    const state = getState();

    if (!selectedObj) {
      renderCaptionEditor(propsContent, state.panels[selectedPanel], selectedPanel, targetFocus);
      return;
    }

    const objPanel = state.panels[selectedObj.panel];
    if (selectedObj.type === "model") {
      renderModel3DProps(propsContent, objPanel, selectedObj);
    } else if (selectedObj.type === "stickman" || selectedObj.type === "manpu" || selectedObj.type === "image") {
      renderMediaObjectProps(propsContent, objPanel, selectedObj);
    } else if (selectedObj.type === "bubble") {
      renderBubbleProps(propsContent, objPanel, selectedObj);
    }
  }

  Yonkoma.Props = {
    renderProps,
    showActivePanelCaption,
    renderZIndexHtml,
    bindZIndexEvents,
    handleLayerShortcut
  };
})(window.Yonkoma);
