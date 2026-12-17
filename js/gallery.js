window.Yonkoma = window.Yonkoma || {};

((Yonkoma) => {
  const { STICKMEN, MANPU, stickSrc, manpuSrc } = Yonkoma.Constants;
  const { uid, setStatus } = Yonkoma.Utils;
  const { getState, getSelectedPanel, setSelectedObj } = Yonkoma.State;

  function commitAddedObject(panel, listKey, item, objType, statusMessage) {
    if (!panel[listKey]) panel[listKey] = [];
    panel[listKey].push(item);
    setSelectedObj({ type: objType, id: item.id, panel: getSelectedPanel() });

    Yonkoma.Render.renderSelectedPanel();
    Yonkoma.Props.renderProps();
    Yonkoma.Storage.autoSave();
    setStatus(statusMessage);
  }

  function addStickman(src) {
    const img = new Image();
    img.onload = () => {
      const baseW = Math.min(90, Math.max(40, img.naturalWidth / 2.5));
      const baseH = Math.min(90, img.naturalHeight * (baseW / img.naturalWidth));
      const stickman = {
        id: uid(),
        src,
        x: 40 + Math.random() * 80,
        y: 40 + Math.random() * 60,
        scale: 1,
        baseW,
        baseH
      };
      commitAddedObject(getState().panels[getSelectedPanel()], "stickmen", stickman, "stickman", "棒人間を追加しました");
    };
    img.src = stickSrc(src);
  }

  function addManpu(src) {
    const img = new Image();
    img.onload = () => {
      const baseW = Math.min(70, Math.max(30, img.naturalWidth));
      const baseH = Math.min(70, img.naturalHeight * (baseW / img.naturalWidth));
      const manpu = {
        id: uid(),
        src,
        x: 50 + Math.random() * 100,
        y: 30 + Math.random() * 80,
        scale: 1,
        baseW,
        baseH
      };
      commitAddedObject(getState().panels[getSelectedPanel()], "manpu", manpu, "manpu", "漫符を追加しました");
    };
    img.src = manpuSrc(src);
  }

  function addCustomImage(dataUrl, panel = getState().panels[getSelectedPanel()]) {
    const img = new Image();
    img.onload = () => {
      if (panel !== getState().panels[getSelectedPanel()]) {
        setStatus("コマが変わったため、画像をもう一度選択してください");
        return;
      }
      const maxSide = 160;
      let baseW = img.naturalWidth;
      let baseH = img.naturalHeight;
      if (baseW > maxSide || baseH > maxSide) {
        const ratio = Math.min(maxSide / baseW, maxSide / baseH);
        baseW = Math.round(baseW * ratio);
        baseH = Math.round(baseH * ratio);
      }
      const customImage = {
        id: uid(),
        dataUrl,
        x: 40 + Math.random() * 60,
        y: 30 + Math.random() * 40,
        scale: 1,
        flipX: false,
        baseW,
        baseH
      };
      commitAddedObject(getState().panels[getSelectedPanel()], "images", customImage, "image", "画像を追加しました");
    };
    img.onerror = () => setStatus("画像の読み込みに失敗しました");
    img.src = dataUrl;
  }

  function populateGalleryGrid(container, items, resolveSrc, onSelect) {
    if (!container) return;
    container.innerHTML = "";
    items.forEach(name => {
      const itemEl = document.createElement("div");
      itemEl.className = "gallery-item";
      itemEl.title = name;
      const img = document.createElement("img");
      img.src = resolveSrc(name);
      img.loading = "lazy";
      img.alt = name;
      itemEl.appendChild(img);
      itemEl.addEventListener("click", () => onSelect(name));
      container.appendChild(itemEl);
    });
  }

  const pngSrc = name => "./png/" + encodeURIComponent(name);
  let localBundle;

  async function addPng(name) {
    const panel = getState().panels[getSelectedPanel()];
    try {
      if (location.protocol === "file:") {
        localBundle ??= new Promise((resolve, reject) => {
          const script = document.createElement("script");
          script.src = "./png-local.js";
          script.onload = resolve;
          script.onerror = () => { localBundle = null; reject(new Error(script.src)); };
          document.head.appendChild(script);
        });
        await localBundle;
        addCustomImage(window.PNG_LOCAL[name], panel);
      } else {
        const response = await fetch(pngSrc(name));
        if (!response.ok) throw new Error(response.statusText);
        addCustomImage(await Yonkoma.Utils.fileToDataUrl(await response.blob()), panel);
      }
    } catch (error) {
      console.error(error);
      setStatus(name + " を読み込めませんでした");
    }
  }

  function buildGallery() {
    populateGalleryGrid(document.getElementById("galleryPng"), window.PNG_FILES || [], pngSrc, addPng);
    populateGalleryGrid(document.getElementById("galleryStickmen"), STICKMEN, stickSrc, addStickman);
    populateGalleryGrid(document.getElementById("galleryManpu"), MANPU, manpuSrc, addManpu);
  }

  function setupGalleryTabs() {
    const stickmenGrid = document.getElementById("galleryStickmen");
    const pngGrid = document.getElementById("galleryPng");
    const manpuGrid = document.getElementById("galleryManpu");
    const tabButtons = document.querySelectorAll(".gallery-tabs button");

    tabButtons.forEach(btn => {
      btn.addEventListener("click", () => {
        tabButtons.forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        const tab = btn.dataset.tab;
        if (stickmenGrid) stickmenGrid.classList.toggle("hidden", tab !== "stickmen");
        if (pngGrid) pngGrid.classList.toggle("hidden", tab !== "png");
        if (manpuGrid) manpuGrid.classList.toggle("hidden", tab !== "manpu");
      });
    });
  }

  Yonkoma.Gallery = {
    buildGallery,
    setupGalleryTabs,
    addStickman,
    addManpu,
    addCustomImage
  };
})(window.Yonkoma);
