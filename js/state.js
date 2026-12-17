window.Yonkoma = window.Yonkoma || {};

((Yonkoma) => {
  const { DEFAULT_Z_INDEX, PANEL_COUNT, DEFAULT_CAPTION_COLOR } = Yonkoma.Constants;
  const { uid } = Yonkoma.Utils;

  function createEmptyPanel() {
    return {
      stickmen: [],
      manpu: [],
      images: [],
      models: [],
      bubbles: [],
      topCaption: "",
      bottomCaption: "",
      topCaptionColor: DEFAULT_CAPTION_COLOR,
      bottomCaptionColor: DEFAULT_CAPTION_COLOR
    };
  }

  function createInitialState() {
    const panels = [];
    for (let i = 0; i < PANEL_COUNT; i++) {
      panels.push(createEmptyPanel());
    }
    return { panels };
  }

  let state = createInitialState();
  let selectedPanel = 0;
  let selectedObj = null;

  function normalizePanelFields(panel) {
    if (!panel.stickmen) panel.stickmen = [];
    if (!panel.manpu) panel.manpu = [];
    if (!panel.images) panel.images = [];
    if (!panel.models) panel.models = [];
    if (!panel.bubbles) panel.bubbles = [];
    if (panel.topCaption == null) panel.topCaption = "";
    if (panel.bottomCaption == null) panel.bottomCaption = "";
    if (!panel.topCaptionColor) panel.topCaptionColor = DEFAULT_CAPTION_COLOR;
    if (!panel.bottomCaptionColor) panel.bottomCaptionColor = DEFAULT_CAPTION_COLOR;
  }

  function migratePanels(rawState) {
    if (!Array.isArray(rawState?.panels)) return createInitialState();
    rawState.panels.forEach(normalizePanelFields);
    while (!rawState.panels.length || rawState.panels.length % PANEL_COUNT !== 0) {
      rawState.panels.push(createEmptyPanel());
    }
    return rawState;
  }

  function getStripStart(panelIndex) {
    return panelIndex - panelIndex % PANEL_COUNT;
  }

  function panelLabel(panelIndex, panelCount = state.panels.length) {
    const strip = Math.floor(panelIndex / PANEL_COUNT) + 1;
    const prefix = panelCount > PANEL_COUNT ? `${strip}枠目・` : "";
    return `${prefix}${panelIndex % PANEL_COUNT + 1}コマ目`;
  }

  function setState(newState) {
    state = migratePanels(newState);
    selectedPanel = 0;
    selectedObj = null;
  }

  function appendClonedStrip() {
    const panels = state.panels.slice(0, PANEL_COUNT).map(clonePanelData);
    selectedPanel = state.panels.length;
    selectedObj = null;
    state.panels.push(...panels);
  }

  function removeSelectedStrip() {
    const start = getStripStart(selectedPanel);
    if (start === 0) return [];
    const removed = state.panels.splice(start, PANEL_COUNT);
    selectedPanel = Math.min(start, state.panels.length - PANEL_COUNT);
    selectedObj = null;
    return removed;
  }

  function getObjZIndex(obj, type) {
    if (obj && typeof obj.zIndex === "number" && !isNaN(obj.zIndex)) {
      return obj.zIndex;
    }
    return DEFAULT_Z_INDEX[type] !== undefined ? DEFAULT_Z_INDEX[type] : DEFAULT_Z_INDEX.default;
  }

  function getPanelObjects(panel) {
    const groupsInTieBreakOrder = [
      { type: "model", items: panel.models },
      { type: "stickman", items: panel.stickmen },
      { type: "manpu", items: panel.manpu },
      { type: "image", items: panel.images },
      { type: "bubble", items: panel.bubbles }
    ];
    const panelObjects = [];
    groupsInTieBreakOrder.forEach(({ type, items }) => {
      (items || []).forEach(obj => {
        panelObjects.push({ type, obj, z: getObjZIndex(obj, type) });
      });
    });
    return panelObjects;
  }

  function findObjectListInPanel(panel, type) {
    switch (type) {
      case "stickman": return panel.stickmen;
      case "manpu": return panel.manpu;
      case "image": return panel.images;
      case "model": return panel.models;
      case "bubble": return panel.bubbles;
      default: return null;
    }
  }

  function clonePanelItems(items) {
    return (items || []).map(item => ({
      ...JSON.parse(JSON.stringify(item)),
      id: uid()
    }));
  }

  function clonePanelData(sourcePanel) {
    const cloned = {
      stickmen: clonePanelItems(sourcePanel && sourcePanel.stickmen),
      manpu: clonePanelItems(sourcePanel && sourcePanel.manpu),
      images: clonePanelItems(sourcePanel && sourcePanel.images),
      models: clonePanelItems(sourcePanel && sourcePanel.models),
      bubbles: clonePanelItems(sourcePanel && sourcePanel.bubbles),
      topCaption: (sourcePanel && sourcePanel.topCaption) || "",
      bottomCaption: (sourcePanel && sourcePanel.bottomCaption) || "",
      topCaptionColor: (sourcePanel && sourcePanel.topCaptionColor) || DEFAULT_CAPTION_COLOR,
      bottomCaptionColor: (sourcePanel && sourcePanel.bottomCaptionColor) || DEFAULT_CAPTION_COLOR
    };
    normalizePanelFields(cloned);
    return cloned;
  }

  function isPanelEmpty(panel) {
    if (!panel) return true;
    const hasObjects =
      (panel.stickmen && panel.stickmen.length > 0) ||
      (panel.manpu && panel.manpu.length > 0) ||
      (panel.images && panel.images.length > 0) ||
      (panel.models && panel.models.length > 0) ||
      (panel.bubbles && panel.bubbles.length > 0);
    return !hasObjects && !panel.topCaption && !panel.bottomCaption;
  }

  Yonkoma.State = {
    getState: () => state,
    setState,
    resetState: () => setState(createInitialState()),
    getStripStart,
    panelLabel,
    appendClonedStrip,
    removeSelectedStrip,
    getSelectedPanel: () => selectedPanel,
    setSelectedPanel: (idx) => {
      selectedPanel = idx;
    },
    getSelectedObj: () => selectedObj,
    setSelectedObj: (obj) => {
      selectedObj = obj ? { ...obj } : null;
    },
    getPanel: (idx) => state.panels[idx],
    createEmptyPanel,
    normalizePanelFields,
    migratePanels,
    getObjZIndex,
    getPanelObjects,
    findObjectListInPanel,
    clonePanelData,
    isPanelEmpty
  };
})(window.Yonkoma);
