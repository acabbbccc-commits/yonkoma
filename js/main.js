window.Yonkoma = window.Yonkoma || {};

((Yonkoma) => {
  const { uid, setStatus, fileToDataUrl } = Yonkoma.Utils;
  const { PANEL_COUNT } = Yonkoma.Constants;
  const { getState, getSelectedPanel, setSelectedObj, panelLabel, appendClonedStrip, removeSelectedStrip } = Yonkoma.State;

  const MODEL_FILE_PATTERN = /\.(glb|gltf)$/i;
  const PLACED_OBJECT_SELECTOR = ".stickman, .manpu, .custom-img, .model-3d, .bubble";

  function clonePreviousPanel(targetIdx = getSelectedPanel()) {
    const state = getState();
    if (!Number.isInteger(targetIdx) || targetIdx < 0 || targetIdx >= state.panels.length || targetIdx % PANEL_COUNT === 0) {
      setStatus("1コマ目には上のコマがありません");
      return;
    }

    const sourceIdx = targetIdx - 1;
    const sourcePanel = state.panels[sourceIdx];
    Yonkoma.Storage.applyClonedPanelToTarget(
      sourcePanel,
      targetIdx,
      `${panelLabel(sourceIdx)}を${panelLabel(targetIdx)}にクローンしました`
    );
  }

  function saveActivePanelFromInput() {
    const nameInput = document.getElementById("panelSaveName");
    const customName = nameInput ? nameInput.value : "";
    Yonkoma.Storage.savePanelTemplate(getSelectedPanel(), customName);
    if (nameInput) nameInput.value = "";
  }

  function selectPanelForEditing(idx) {
    Yonkoma.Render.selectPanel(idx);
    setSelectedObj(null);
    Yonkoma.Render.updateSelectionUI();
    Yonkoma.Props.renderProps();
  }

  function commitStripChange(message) {
    Yonkoma.Export.clearPngDownloads();
    Yonkoma.Render.renderAll();
    Yonkoma.Render.revealSelectedPanel();
    Yonkoma.Props.renderProps();
    Yonkoma.Storage.autoSave();
    setStatus(message);
  }

  function bindPanelSelectionEvents() {
    document.getElementById("stage").addEventListener("click", (e) => {
      const panel = e.target.closest(".panel");
      if (!panel || e.target.closest(PLACED_OBJECT_SELECTOR)) return;
      const idx = Number(panel.dataset.idx);
      if (e.target.closest(".panel-clone-btn")) clonePreviousPanel(idx);
      else if (e.target.closest(".panel-label")) Yonkoma.Props.showActivePanelCaption(idx);
      else selectPanelForEditing(idx);
    });

    document.getElementById("stripSelect").addEventListener("change", (e) => {
      selectPanelForEditing(Number(e.target.value) + getSelectedPanel() % PANEL_COUNT);
      Yonkoma.Render.revealSelectedPanel();
    });

    document.getElementById("btnAddStrip").addEventListener("click", () => {
      appendClonedStrip();
      commitStripChange(`1枠目を複製して${getState().panels.length / PANEL_COUNT}枠目を追加しました`);
    });

    document.getElementById("btnRemoveStrip").addEventListener("click", () => {
      const number = Math.floor(getSelectedPanel() / PANEL_COUNT) + 1;
      if (number === 1 || !confirm(`${number}枠目の4コマを削除しますか？`)) return;
      const removed = removeSelectedStrip();
      removed.forEach(panel => panel.models.forEach(model => Yonkoma.Model3D.disposeModelResources(model.id)));
      commitStripChange(`${number}枠目を削除しました`);
    });
  }

  function addDefaultBubbleToActivePanel() {
    const selPanel = getSelectedPanel();
    const { bubbles } = getState().panels[selPanel];
    const usedZ = new Set(bubbles.map(b => Yonkoma.State.getObjZIndex(b, "bubble")));
    let zIndex = Math.max(0, 30 - bubbles.length);
    while (zIndex > 0 && usedZ.has(zIndex)) zIndex--;

    const bubble = {
      id: uid(),
      zIndex,
      text: "セリフ",
      x: 120,
      y: 30,
      w: 70,
      h: 100,
      tailSide: "bottom",
      tailPos: 0.5,
      fontSize: 14
    };
    bubbles.push(bubble);
    setSelectedObj({ type: "bubble", id: bubble.id, panel: selPanel });

    Yonkoma.Render.renderSelectedPanel();
    Yonkoma.Props.renderProps();
    Yonkoma.Storage.autoSave();
    setStatus("吹き出しを追加しました");
  }

  async function importFilesIntoActivePanel(files, allowUnsupportedFeedback) {
    for (const file of files) {
      if (file.name.match(MODEL_FILE_PATTERN)) {
        await Yonkoma.Model3D.addCustomGlb(file);
      } else if (file.type && file.type.startsWith("image/")) {
        try {
          const dataUrl = await fileToDataUrl(file);
          Yonkoma.Gallery.addCustomImage(dataUrl);
        } catch (err) {
          if (allowUnsupportedFeedback) setStatus("画像以外のファイルはスキップしました");
        }
      } else if (allowUnsupportedFeedback) {
        setStatus("対応していないファイル形式です");
      }
    }
  }

  function bindHeaderActions() {
    const clickHandlers = [
      ["btnAddBubble", addDefaultBubbleToActivePanel],
      ["btnEditCaption", () => Yonkoma.Props.showActivePanelCaption(getSelectedPanel())],
      ["btnSideEditCaption", () => Yonkoma.Props.showActivePanelCaption(getSelectedPanel())],
      ["btnClonePrevPanel", () => clonePreviousPanel(getSelectedPanel())],
      ["btnSaveList", Yonkoma.Storage.saveCurrentProject],
      ["btnSavePanel", saveActivePanelFromInput],
      ["btnSave", Yonkoma.Storage.downloadProjectJson],
      ["btnClear", Yonkoma.Storage.clearAll],
      ["btnExport", Yonkoma.Export.exportPng],
      ["btnExportSinglePanel", Yonkoma.Export.exportSinglePanelPng],
      ["btnExportJson", Yonkoma.Export.exportJsonTexts],
      ["btnExportKomawari", Yonkoma.Export.exportKomawariJson]
    ];

    clickHandlers.forEach(([id, handler]) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener("click", handler);
    });

    const importImageEl = document.getElementById("importImage");
    if (importImageEl) {
      importImageEl.addEventListener("change", async (e) => {
        const files = [...(e.target.files || [])];
        e.target.value = "";
        for (const file of files) {
          try {
            const dataUrl = await fileToDataUrl(file);
            Yonkoma.Gallery.addCustomImage(dataUrl);
          } catch (err) {
            setStatus("画像以外のファイルはスキップしました");
          }
        }
      });
    }

    const importGlbEl = document.getElementById("importGlb");
    if (importGlbEl) {
      importGlbEl.addEventListener("change", async (e) => {
        const files = [...(e.target.files || [])];
        e.target.value = "";
        for (const file of files) {
          if (file.name.match(MODEL_FILE_PATTERN)) {
            await Yonkoma.Model3D.addCustomGlb(file);
          } else {
            setStatus("GLB/GLTFファイルを選択してください");
          }
        }
      });
    }

    const loadFileEl = document.getElementById("loadFile");
    if (loadFileEl) {
      loadFileEl.addEventListener("change", (e) => {
        Yonkoma.Storage.loadProjectJson(e.target.files[0]);
        e.target.value = "";
      });
    }

    const panelSaveNameEl = document.getElementById("panelSaveName");
    if (panelSaveNameEl) {
      panelSaveNameEl.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          saveActivePanelFromInput();
        }
      });
    }
  }

  function bindFileDropAndPasteEvents() {
    document.addEventListener("paste", async (e) => {
      if (e.target && (e.target.tagName === "TEXTAREA" || e.target.tagName === "INPUT")) return;
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;

      for (const item of items) {
        if (item.type && item.type.startsWith("image/")) {
          e.preventDefault();
          const file = item.getAsFile();
          if (!file) continue;
          try {
            const dataUrl = await fileToDataUrl(file);
            Yonkoma.Gallery.addCustomImage(dataUrl);
          } catch (err) {}
          break;
        }
      }
    });

    const stageWrap = document.querySelector(".stage-wrap");
    if (stageWrap) {
      stageWrap.addEventListener("dragover", (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      });
      stageWrap.addEventListener("drop", async (e) => {
        e.preventDefault();
        const panel = e.target.closest(".panel");
        if (panel) selectPanelForEditing(Number(panel.dataset.idx));
        const files = [...(e.dataTransfer.files || [])];
        await importFilesIntoActivePanel(files, false);
      });
    }
  }

  function initApp() {
    bindPanelSelectionEvents();
    bindHeaderActions();
    bindFileDropAndPasteEvents();
    window.addEventListener("keydown", Yonkoma.Props.handleLayerShortcut);

    Yonkoma.Gallery.buildGallery();
    Yonkoma.Gallery.setupGalleryTabs();
    Yonkoma.Render.renderAll();
    Yonkoma.Storage.loadFromStorage();
    Yonkoma.Storage.refreshPanelSaveList();
    Yonkoma.Props.renderProps();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initApp);
  } else {
    initApp();
  }

  Yonkoma.init = initApp;
  Yonkoma.clonePreviousPanel = clonePreviousPanel;
})(window.Yonkoma);
