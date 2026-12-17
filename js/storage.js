window.Yonkoma = window.Yonkoma || {};

((Yonkoma) => {
  const { uid, setStatus, formatDate, escapeXml, triggerBlobDownload, dataUrlToArrayBuffer } = Yonkoma.Utils;
  const {
    getState,
    setState,
    resetState,
    getSelectedPanel,
    getStripStart,
    panelLabel,
    setSelectedObj,
    clonePanelData,
    isPanelEmpty
  } = Yonkoma.State;
  const { PANEL_COUNT } = Yonkoma.Constants;

  const lfDraft = (typeof localforage !== "undefined")
    ? localforage.createInstance({ name: "yonkoma", storeName: "draft" })
    : null;
  const lfSaves = (typeof localforage !== "undefined")
    ? localforage.createInstance({ name: "yonkoma", storeName: "saves" })
    : null;
  const lfPanelSaves = (typeof localforage !== "undefined")
    ? localforage.createInstance({ name: "yonkoma", storeName: "panelSaves" })
    : null;
  const lfModelBlobs = (typeof localforage !== "undefined")
    ? localforage.createInstance({ name: "yonkoma", storeName: "modelBlobs" })
    : null;
  const SAVES_KEY = "list";
  const PANEL_SAVES_KEY = "list";
  const DRAFT_KEY = "yonkoma_state";
  const SAVE_ITEM_PREFIX = "item_";

  async function computeModelBlobKey(buffer) {
    const size = buffer.byteLength;
    if (typeof crypto !== "undefined" && crypto.subtle && typeof crypto.subtle.digest === "function") {
      try {
        const hashBuf = await crypto.subtle.digest("SHA-256", buffer);
        const hashArr = Array.from(new Uint8Array(hashBuf));
        const hex = hashArr.slice(0, 16).map(b => b.toString(16).padStart(2, "0")).join("");
        return `glb_${size}_${hex}`;
      } catch (e) {}
    }
    const view = new Uint8Array(buffer);
    let h1 = 0x811c9dc5;
    let h2 = 0x811c9dc5;
    const step = Math.max(1, Math.floor(size / 4096));
    for (let i = 0; i < size; i += step) {
      h1 = Math.imul(h1 ^ view[i], 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ view[size - 1 - i], 0x01000193) >>> 0;
    }
    return `glb_${size}_${h1.toString(16)}_${h2.toString(16)}`;
  }

  async function saveModelBlob(buffer) {
    if (!lfModelBlobs || !(buffer instanceof ArrayBuffer)) return null;
    const key = await computeModelBlobKey(buffer);
    const keys = await lfModelBlobs.keys();
    if (!keys.includes(key)) {
      await lfModelBlobs.setItem(key, buffer);
    }
    return key;
  }

  async function getModelBlob(blobKey) {
    if (!lfModelBlobs || !blobKey) return null;
    return await lfModelBlobs.getItem(blobKey);
  }

  async function externalizeModelBlobsInPanel(panel) {
    if (!panel || !Array.isArray(panel.models) || !lfModelBlobs) return false;
    let changed = false;
    for (const model of panel.models) {
      if (!model) continue;
      if (!model.blobKey && model._rawBuffer instanceof ArrayBuffer) {
        model.blobKey = await saveModelBlob(model._rawBuffer);
        changed = true;
      }
      if (!model.blobKey && model.dataUrl) {
        try {
          const buffer = dataUrlToArrayBuffer(model.dataUrl);
          model.blobKey = await saveModelBlob(buffer);
          changed = true;
        } catch (e) {
          console.error("Failed to migrate model dataUrl:", e);
        }
      }
      if (model.blobKey && model.dataUrl) {
        delete model.dataUrl;
        changed = true;
      }
    }
    return changed;
  }

  async function externalizeModelBlobsInState(st) {
    if (!st || !Array.isArray(st.panels)) return false;
    let changed = false;
    for (const panel of st.panels) {
      if (await externalizeModelBlobsInPanel(panel)) {
        changed = true;
      }
    }
    return changed;
  }

  function collectBlobKeysFromPanel(panel, usedKeys) {
    if (!panel || !Array.isArray(panel.models)) return;
    panel.models.forEach(model => {
      if (model && model.blobKey) usedKeys.add(model.blobKey);
    });
  }

  function collectBlobKeysFromState(st, usedKeys) {
    if (!st || !Array.isArray(st.panels)) return;
    st.panels.forEach(panel => collectBlobKeysFromPanel(panel, usedKeys));
  }

  async function cleanupUnusedModelBlobs() {
    if (!lfModelBlobs) return;
    try {
      const usedKeys = new Set();
      collectBlobKeysFromState(getState(), usedKeys);

      if (lfDraft) {
        const draft = await lfDraft.getItem(DRAFT_KEY);
        collectBlobKeysFromState(draft, usedKeys);
      }
      if (lfSaves) {
        const saves = await getSaveList();
        for (const item of saves) {
          const st = await lfSaves.getItem(SAVE_ITEM_PREFIX + item.id);
          collectBlobKeysFromState(st, usedKeys);
        }
      }
      if (lfPanelSaves) {
        const panelSaves = await getPanelSaveList();
        for (const item of panelSaves) {
          const panel = await lfPanelSaves.getItem(SAVE_ITEM_PREFIX + item.id);
          collectBlobKeysFromPanel(panel, usedKeys);
        }
      }

      const allKeys = await lfModelBlobs.keys();
      for (const key of allKeys) {
        if (!usedKeys.has(key)) {
          await lfModelBlobs.removeItem(key);
        }
      }
    } catch (e) {
      console.warn("Model blob cleanup skipped:", e);
    }
  }

  function autoSave() {
    if (!lfDraft) return;
    lfDraft.setItem(DRAFT_KEY, getState()).catch(() => {});
  }

  function displayProject(project) {
    const previous = getState();
    if (project) setState(project);
    else resetState();
    previous.panels.forEach(panel => {
      panel.models.forEach(model => Yonkoma.Model3D.disposeModelResources(model.id));
    });
    Yonkoma.Export.clearPngDownloads();
    Yonkoma.Render.renderAll();
    Yonkoma.Render.revealSelectedPanel();
    Yonkoma.Props.renderProps();
  }

  async function migrateLegacyLocalStorageDraft() {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      await lfDraft.setItem(DRAFT_KEY, parsed);
      return parsed;
    } catch (e) {
      return null;
    }
  }

  async function loadFromStorage() {
    if (!lfDraft) return;
    try {
      const saved = (await lfDraft.getItem(DRAFT_KEY)) || (await migrateLegacyLocalStorageDraft());
      if (saved) {
        const migrated = await externalizeModelBlobsInState(saved);
        displayProject(saved);
        if (migrated) autoSave();
        setStatus("前回の状態を復元しました");
      }
    } catch (e) {}
    await refreshSaveList();
    await refreshPanelSaveList();
  }

  function previewNote(st) {
    try {
      const parts = [];
      (st.panels || []).forEach(panel => {
        if (panel.topCaption) parts.push(panel.topCaption);
        if (panel.bottomCaption) parts.push(panel.bottomCaption);
        (panel.bubbles || []).forEach(bubble => {
          if (bubble.text) parts.push(bubble.text);
        });
      });
      const joined = parts.join(" / ").replace(/\s+/g, " ").trim();
      const stripCount = st.panels.length / PANEL_COUNT;
      const prefix = stripCount > 1 ? `${stripCount}枠 ・ ` : "";
      return prefix + (joined ? joined.slice(0, 40) : "(空の作品)");
    } catch (e) {
      return "(作品)";
    }
  }

  async function getSaveList() {
    if (!lfSaves) return [];
    const list = (await lfSaves.getItem(SAVES_KEY)) || [];
    if (!Array.isArray(list)) return [];

    let migrated = false;
    const nextList = [];
    for (const item of list) {
      if (!item || !item.id) continue;
      if (item.state) {
        await externalizeModelBlobsInState(item.state);
        await lfSaves.setItem(SAVE_ITEM_PREFIX + item.id, item.state);
        nextList.push({
          id: item.id,
          createdAt: item.createdAt,
          note: item.note || ""
        });
        migrated = true;
      } else {
        nextList.push(item);
      }
    }
    if (migrated) {
      await setSaveList(nextList);
    }
    return nextList;
  }

  async function setSaveList(list) {
    if (!lfSaves) return;
    await lfSaves.setItem(SAVES_KEY, list);
  }

  async function loadSaveEntryState(item) {
    if (item && item.state) return item.state;
    if (!lfSaves || !item || !item.id) return null;
    return await lfSaves.getItem(SAVE_ITEM_PREFIX + item.id);
  }

  function createSaveItemRow(item, containerEl) {
    const row = document.createElement("div");
    row.className = "save-item";
    row.innerHTML = `
      <div class="save-meta" title="クリックで読み込み">
        <div class="save-date">${formatDate(item.createdAt)}</div>
        <div class="save-note">${escapeXml(item.note || "")}</div>
      </div>
      <button type="button" class="del">削除</button>
      <div class="save-toast">
        <div class="toast-msg"></div>
        <div class="toast-actions">
          <button type="button" class="ok">実行</button>
          <button type="button" class="cancel">キャンセル</button>
        </div>
      </div>
    `;

    const toastMsg = row.querySelector(".toast-msg");
    const okBtn = row.querySelector(".ok");
    const cancelBtn = row.querySelector(".cancel");

    const closeToast = () => {
      row.classList.remove("confirming");
      okBtn.classList.remove("danger");
      okBtn.textContent = "実行";
      okBtn.onclick = null;
    };

    cancelBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      closeToast();
    });

    const showConfirmToast = (message, isDanger, onConfirm) => {
      containerEl.querySelectorAll(".save-item.confirming").forEach(r => r.classList.remove("confirming"));
      toastMsg.textContent = message;
      okBtn.classList.toggle("danger", Boolean(isDanger));
      okBtn.textContent = isDanger ? "削除する" : "読み込む";
      okBtn.onclick = async (e) => {
        e.stopPropagation();
        closeToast();
        await onConfirm();
      };
      row.classList.add("confirming");
    };

    row.querySelector(".save-meta").addEventListener("click", () => {
      showConfirmToast("この作品を読み込みますか？（現在の編集は上書き）", false, async () => {
        const savedState = await loadSaveEntryState(item);
        if (!savedState) {
          setStatus("セーブデータの読み込みに失敗しました");
          return;
        }
        await externalizeModelBlobsInState(savedState);
        displayProject(savedState);
        autoSave();
        setStatus("保存データを読み込みました");
      });
    });

    row.querySelector(".del").addEventListener("click", (e) => {
      e.stopPropagation();
      showConfirmToast("このセーブを削除しますか？", true, async () => {
        if (lfSaves) {
          await lfSaves.removeItem(SAVE_ITEM_PREFIX + item.id);
        }
        const nextList = (await getSaveList()).filter(x => x.id !== item.id);
        await setSaveList(nextList);
        await refreshSaveList();
        cleanupUnusedModelBlobs();
        setStatus("削除しました");
      });
    });

    return row;
  }

  async function refreshSaveList() {
    const containerEl = document.getElementById("saveList");
    if (!containerEl) return;

    const list = await getSaveList();
    list.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));

    if (!list.length) {
      containerEl.innerHTML = '<div class="save-empty">まだありません。「セーブ」で追加</div>';
      return;
    }

    containerEl.innerHTML = "";
    list.forEach(item => {
      containerEl.appendChild(createSaveItemRow(item, containerEl));
    });
  }

  async function saveCurrentProject() {
    try {
      const curState = getState();
      await externalizeModelBlobsInState(curState);
      const id = uid() + "_" + Date.now();
      const createdAt = new Date().toISOString();
      const clonedState = JSON.parse(JSON.stringify(curState));
      if (lfSaves) {
        await lfSaves.setItem(SAVE_ITEM_PREFIX + id, clonedState);
      }
      const list = await getSaveList();
      list.push({
        id,
        createdAt,
        note: previewNote(curState)
      });
      await setSaveList(list);
      await refreshSaveList();
      setStatus("セーブしました（" + formatDate(createdAt) + "）");
    } catch (err) {
      console.error("Save failed:", err);
      setStatus("セーブに失敗しました（容量不足またはエラー）");
    }
  }

  async function getPanelSaveList() {
    if (!lfPanelSaves) return [];
    const list = (await lfPanelSaves.getItem(PANEL_SAVES_KEY)) || [];
    if (!Array.isArray(list)) return [];

    let migrated = false;
    const nextList = [];
    for (const item of list) {
      if (!item || !item.id) continue;
      if (item.panel) {
        await externalizeModelBlobsInPanel(item.panel);
        await lfPanelSaves.setItem(SAVE_ITEM_PREFIX + item.id, item.panel);
        nextList.push({
          id: item.id,
          createdAt: item.createdAt,
          name: item.name || "",
          note: item.note || ""
        });
        migrated = true;
      } else {
        nextList.push(item);
      }
    }
    if (migrated) {
      await setPanelSaveList(nextList);
    }
    return nextList;
  }

  async function setPanelSaveList(list) {
    if (!lfPanelSaves) return;
    await lfPanelSaves.setItem(PANEL_SAVES_KEY, list);
  }

  async function loadPanelSaveEntry(item) {
    if (item && item.panel) return item.panel;
    if (!lfPanelSaves || !item || !item.id) return null;
    return await lfPanelSaves.getItem(SAVE_ITEM_PREFIX + item.id);
  }

  function panelPreviewNote(panel) {
    if (!panel) return "(空のコマ)";
    const counts = [];
    if (panel.stickmen && panel.stickmen.length) counts.push(`棒×${panel.stickmen.length}`);
    if (panel.models && panel.models.length) counts.push(`3D×${panel.models.length}`);
    if (panel.images && panel.images.length) counts.push(`画×${panel.images.length}`);
    if (panel.manpu && panel.manpu.length) counts.push(`漫×${panel.manpu.length}`);
    if (panel.bubbles && panel.bubbles.length) counts.push(`吹×${panel.bubbles.length}`);

    const texts = [];
    if (panel.topCaption) texts.push(panel.topCaption);
    if (panel.bottomCaption) texts.push(panel.bottomCaption);
    (panel.bubbles || []).forEach(bubble => {
      if (bubble.text) texts.push(bubble.text);
    });
    const textSummary = texts.join(" / ").replace(/\s+/g, " ").trim().slice(0, 24);
    const countSummary = counts.join(" ");

    if (countSummary && textSummary) return `${countSummary} ・ ${textSummary}`;
    if (countSummary) return countSummary;
    if (textSummary) return textSummary;
    return "(空のコマ)";
  }

  function attachRowToastController(row, containerEl) {
    const toastMsg = row.querySelector(".toast-msg");
    const okBtn = row.querySelector(".ok");
    const cancelBtn = row.querySelector(".cancel");

    const closeToast = () => {
      row.classList.remove("confirming");
      okBtn.classList.remove("danger");
      okBtn.textContent = "実行";
      okBtn.onclick = null;
    };

    cancelBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      closeToast();
    });

    return (message, confirmLabel, isDanger, onConfirm) => {
      containerEl.querySelectorAll(".save-item.confirming").forEach(r => r.classList.remove("confirming"));
      toastMsg.textContent = message;
      okBtn.classList.toggle("danger", Boolean(isDanger));
      okBtn.textContent = confirmLabel || "実行";
      okBtn.onclick = async (e) => {
        e.stopPropagation();
        closeToast();
        await onConfirm();
      };
      row.classList.add("confirming");
    };
  }

  function applyClonedPanelToTarget(sourcePanel, targetIdx, statusMessage) {
    const state = getState();
    const targetPanel = state.panels[targetIdx];
    if (!sourcePanel || !targetPanel) return;

    (targetPanel.models || []).forEach(model => {
      Yonkoma.Model3D.disposeModelResources(model.id);
    });

    state.panels[targetIdx] = clonePanelData(sourcePanel);
    setSelectedObj(null);
    Yonkoma.Render.selectPanel(targetIdx);
    Yonkoma.Render.updateSelectionUI();
    Yonkoma.Render.renderSelectedPanel();
    Yonkoma.Render.revealSelectedPanel();
    Yonkoma.Props.renderProps();
    autoSave();
    setStatus(statusMessage);
  }

  function createPanelSaveItemRow(item, containerEl) {
    const row = document.createElement("div");
    row.className = "save-item panel-save-item";

    const targetButtonsHtml = Array.from({ length: PANEL_COUNT }, (_, idx) =>
      `<button type="button" class="panel-target-btn" data-target="${idx}" title="選択中の枠の${idx + 1}コマ目にクローン">${idx + 1}</button>`
    ).join("");

    row.innerHTML = `
      <div class="panel-save-head">
        <div class="save-meta" title="クリックで選択中のコマにクローン">
          <div class="save-date">${escapeXml(item.name || formatDate(item.createdAt))}</div>
          <div class="save-note">${escapeXml(item.note || "")}</div>
        </div>
        <button type="button" class="del">削除</button>
      </div>
      <div class="panel-save-targets">
        <span class="targets-label">選択中の枠</span>
        ${targetButtonsHtml}
      </div>
      <div class="save-toast">
        <div class="toast-msg"></div>
        <div class="toast-actions">
          <button type="button" class="ok">実行</button>
          <button type="button" class="cancel">キャンセル</button>
        </div>
      </div>
    `;

    const showConfirmToast = attachRowToastController(row, containerEl);

    const requestCloneToPanel = (targetIdx) => {
      const targetPanel = getState().panels[targetIdx];
      if (!targetPanel) return;
      const label = item.name || formatDate(item.createdAt);
      const executeClone = async () => {
        const savedPanel = await loadPanelSaveEntry(item);
        if (!savedPanel) {
          setStatus("保存コマの読み込みに失敗しました");
          return;
        }
        await externalizeModelBlobsInPanel(savedPanel);
        if (getState().panels[targetIdx] !== targetPanel) return;
        applyClonedPanelToTarget(savedPanel, targetIdx, `「${label}」を${panelLabel(targetIdx)}にクローンしました`);
      };
      if (isPanelEmpty(targetPanel)) {
        executeClone();
        return;
      }
      showConfirmToast(`${panelLabel(targetIdx)}にクローンしますか？（現在の内容は上書き）`, "クローンする", false, executeClone);
    };

    row.querySelector(".save-meta").addEventListener("click", () => {
      requestCloneToPanel(getSelectedPanel());
    });

    row.querySelectorAll(".panel-target-btn").forEach(btn => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        requestCloneToPanel(getStripStart(getSelectedPanel()) + Number(btn.dataset.target));
      });
    });

    row.querySelector(".del").addEventListener("click", (e) => {
      e.stopPropagation();
      showConfirmToast("この保存コマを削除しますか？", "削除する", true, async () => {
        if (lfPanelSaves) {
          await lfPanelSaves.removeItem(SAVE_ITEM_PREFIX + item.id);
        }
        const nextList = (await getPanelSaveList()).filter(x => x.id !== item.id);
        await setPanelSaveList(nextList);
        await refreshPanelSaveList();
        cleanupUnusedModelBlobs();
        setStatus("保存コマを削除しました");
      });
    });

    return row;
  }

  async function refreshPanelSaveList() {
    const containerEl = document.getElementById("panelSaveList");
    if (!containerEl) return;

    const list = await getPanelSaveList();
    list.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));

    if (!list.length) {
      containerEl.innerHTML = '<div class="save-empty">まだありません。「このコマを保存」で追加</div>';
      return;
    }

    containerEl.innerHTML = "";
    list.forEach(item => {
      containerEl.appendChild(createPanelSaveItemRow(item, containerEl));
    });
  }

  async function savePanelTemplate(panelIdx = getSelectedPanel(), customName = "") {
    try {
      const state = getState();
      const sourcePanel = state.panels[panelIdx];
      if (!sourcePanel) return;

      await externalizeModelBlobsInPanel(sourcePanel);
      const id = uid() + "_" + Date.now();
      const createdAt = new Date().toISOString();
      const trimmedName = String(customName || "").trim();
      const name = trimmedName || `${panelLabel(panelIdx)} (${formatDate(createdAt).slice(5, 16)})`;
      const clonedPanel = clonePanelData(sourcePanel);

      if (lfPanelSaves) {
        await lfPanelSaves.setItem(SAVE_ITEM_PREFIX + id, clonedPanel);
      }

      const list = await getPanelSaveList();
      list.push({
        id,
        createdAt,
        name,
        note: panelPreviewNote(sourcePanel)
      });
      await setPanelSaveList(list);
      await refreshPanelSaveList();
      setStatus(`${panelLabel(panelIdx)}を保存しました（${name}）`);
    } catch (err) {
      console.error("Panel save failed:", err);
      setStatus("コマの保存に失敗しました");
    }
  }

  function downloadProjectJson() {
    const blob = new Blob([JSON.stringify(getState(), null, 2)], { type: "application/json" });
    triggerBlobDownload(blob, "yonkoma_project.json");
    setStatus("JSONをダウンロードしました");
  }

  function loadProjectJson(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(reader.result);
        await externalizeModelBlobsInState(parsed);
        displayProject(parsed);
        autoSave();
        setStatus("プロジェクトを読み込みました");
      } catch (err) {
        alert("読み込みに失敗しました");
      }
    };
    reader.readAsText(file);
  }

  function clearAll() {
    if (!confirm("すべての編集枠をクリアして空の1枠に戻しますか？")) return;
    displayProject(null);
    autoSave();
    cleanupUnusedModelBlobs();
    setStatus("クリアしました");
  }

  Yonkoma.Storage = {
    autoSave,
    loadFromStorage,
    refreshSaveList,
    refreshPanelSaveList,
    saveCurrentProject,
    savePanelTemplate,
    applyClonedPanelToTarget,
    downloadProjectJson,
    loadProjectJson,
    clearAll,
    saveModelBlob,
    getModelBlob,
    externalizeModelBlobsInState
  };
})(window.Yonkoma);
