window.Yonkoma = window.Yonkoma || {};

((Yonkoma) => {
  const { escapeXml, setStatus, roundRect, triggerBlobDownload, fileToDataUrl } = Yonkoma.Utils;
  const { stickSrc, manpuSrc, PANEL_COUNT, DEFAULT_CAPTION_COLOR } = Yonkoma.Constants;
  const { getState, getObjZIndex, getPanelObjects, getSelectedPanel, panelLabel } = Yonkoma.State;

  const EXPORT_PIXEL_SCALE = 2;
  const DEFAULT_PANEL_WIDTH = 400;
  const DEFAULT_PANEL_HEIGHT = 225;
  const PANEL_BORDER_WIDTH = 3;
  const CAPTION_LINE_HEIGHT = 16;
  const CAPTION_INSET = 8;
  const VISIBLE_BUBBLE_OUTLINE_WIDTH = 2;
  const MAX_PANEL_PNG_BYTES = 4 * 1024 * 1024;
  const MAX_KOMAWARI_LAYERS = 128;
  const BITMAP_EXPORT_SETTINGS = {
    stickman: {
      className: "stickman",
      getSource: item => stickSrc(item.src),
      defaultWidth: 60,
      defaultHeight: 80
    },
    manpu: {
      className: "manpu",
      getSource: item => manpuSrc(item.src),
      defaultWidth: 50,
      defaultHeight: 50
    },
    image: {
      className: "custom-img",
      getSource: item => item.dataUrl,
      defaultWidth: 100,
      defaultHeight: 100
    }
  };
  const EXPORT_ITEM_LABELS = {
    model: "3Dモデル",
    stickman: "棒人間",
    manpu: "漫符",
    image: "画像",
    bubble: "吹き出し"
  };
  let exporting = false;

  function drawVerticalRlText(ctx, text, x, y, width, height, fontSize) {
    const resolvedFontSize = fontSize || 14;
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '">' +
      '<foreignObject width="100%" height="100%">' +
      '<div xmlns="http://www.w3.org/1999/xhtml" style="' +
        "width:" + width + "px;height:" + height + "px;margin:0;padding:8px 10px;box-sizing:border-box;" +
        "display:flex;align-items:center;justify-content:center;" +
        "font-family:sans-serif;font-size:" + resolvedFontSize + "px;line-height:1.4;color:#111;" +
        "writing-mode:vertical-rl;text-orientation:mixed;" +
        "white-space:pre-wrap;word-break:break-all;overflow-wrap:anywhere;overflow:hidden;" +
      '">' + escapeXml(text).replace(/\n/g, "<br/>") + "</div>" +
      "</foreignObject></svg>";

    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try { ctx.drawImage(img, x, y, width, height); } catch (e) {}
        resolve();
      };
      img.onerror = () => resolve();
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    });
  }

  function appendWrappedTokenLines(ctx, token, maxWidth, lines) {
    let fragment = "";
    for (const character of token) {
      if (ctx.measureText(fragment + character).width > maxWidth && fragment) {
        lines.push(fragment);
        fragment = character;
      } else {
        fragment += character;
      }
    }
    return fragment;
  }

  function wrapCaptionLines(ctx, text, maxWidth) {
    const lines = [];
    for (const paragraph of String(text || "").split("\n")) {
      if (paragraph === "") {
        lines.push("");
        continue;
      }
      const tokens = paragraph.match(/\S+\s*|\s+/g) || [paragraph];
      let currentLine = "";
      for (const token of tokens) {
        const combinedLine = currentLine + token;
        if (ctx.measureText(combinedLine).width > maxWidth) {
          if (currentLine) lines.push(currentLine.trimEnd());
          currentLine = ctx.measureText(token).width > maxWidth
            ? appendWrappedTokenLines(ctx, token, maxWidth, lines)
            : token;
        } else {
          currentLine = combinedLine;
        }
      }
      if (currentLine) lines.push(currentLine.trimEnd());
    }
    return lines.length ? lines : [""];
  }

  function getPanelCaptions(panel) {
    return [
      { position: "top", text: panel.topCaption, color: panel.topCaptionColor },
      { position: "bottom", text: panel.bottomCaption, color: panel.bottomCaptionColor }
    ];
  }

  function exportJsonTexts() {
    const state = getState();
    const bubbles = [];
    const captions = [];

    state.panels.forEach((panel, panelIndex) => {
      const panelNumber = panelIndex + 1;
      for (const { position, text, color } of getPanelCaptions(panel)) {
        if (!text || !text.trim()) continue;
        captions.push({
          type: "caption",
          panel: panelNumber,
          position,
          text,
          color: color || DEFAULT_CAPTION_COLOR
        });
      }
      (panel.bubbles || []).forEach((bubble, bubbleIndex) => {
        bubbles.push({
          type: "bubble",
          panel: panelNumber,
          index: bubbleIndex + 1,
          id: bubble.id,
          text: bubble.text || "",
          tailSide: bubble.tailSide || "bottom",
          tailPos: bubble.tailPos != null ? bubble.tailPos : 0.5
        });
      });
    });

    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      captions,
      bubbles,
      bubbleTexts: bubbles.map(bubble => bubble.text)
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    triggerBlobDownload(blob, "yonkoma_texts.json");
    setStatus("文字列JSONを書き出しました");
  }

  async function drawModelItemOnCanvas(ctx, model, panelIndex, offsetY, width, height) {
    const previewCanvas = document.querySelector(`.panel[data-idx="${panelIndex}"] .model-3d[data-id="${model.id}"] canvas`);
    const canvas = previewCanvas || document.createElement("canvas");
    try {
      if (canvas._renderPromise) {
        await canvas._renderPromise;
      } else if (!canvas._threeRenderer) {
        await Yonkoma.Model3D.renderModel3DCanvas(model, canvas, width, height);
      }
      const renderer = canvas._threeRenderer;
      if (!renderer || !canvas._threeScene || !canvas._threeCamera) {
        throw new Error("3Dの描画を準備できませんでした。");
      }
      const previousPixelRatio = renderer.getPixelRatio();
      const previousSize = renderer.getSize(new THREE.Vector2());
      try {
        renderer.setPixelRatio(EXPORT_PIXEL_SCALE);
        renderer.setSize(width, height, false);
        Yonkoma.Model3D.updateModel3DTransform(model, canvas);
        ctx.drawImage(canvas, model.x, offsetY + model.y, width, height);
      } finally {
        if (previewCanvas) {
          renderer.setPixelRatio(previousPixelRatio);
          renderer.setSize(previousSize.x, previousSize.y, false);
          const currentModel = getState().panels[panelIndex]?.models.find(item => item.id === model.id);
          Yonkoma.Model3D.updateModel3DTransform(currentModel || model, canvas);
        }
      }
    } finally {
      if (!previewCanvas) Yonkoma.Model3D.disposeCanvasRenderer(canvas);
    }
  }

  function drawImageWithOptionalFlip(ctx, img, x, y, width, height, flipX) {
    ctx.save();
    try {
      if (flipX) {
        ctx.translate(x + width, y);
        ctx.scale(-1, 1);
        ctx.drawImage(img, 0, 0, width, height);
      } else {
        ctx.drawImage(img, x, y, width, height);
      }
    } finally {
      ctx.restore();
    }
  }

  async function drawBitmapItemOnCanvas(ctx, domSelector, fallbackSrc, x, y, width, height, flipX = false) {
    const previewImage = document.querySelector(domSelector);
    if (previewImage?.complete && previewImage.naturalWidth > 0) {
      drawImageWithOptionalFlip(ctx, previewImage, x, y, width, height, flipX);
      return;
    }
    const image = new Image();
    image.src = fallbackSrc;
    await image.decode();
    drawImageWithOptionalFlip(ctx, image, x, y, width, height, flipX);
  }

  function getBubbleTailPoints(x, y, width, height, side, position) {
    const halfBaseWidth = 8;
    const tipLength = 14;
    const overlapIntoBody = 3;

    if (side === "bottom") {
      const centerX = x + width * position;
      return {
        baseStart: { x: centerX - halfBaseWidth, y: y + height },
        tip: { x: centerX, y: y + height + tipLength },
        baseEnd: { x: centerX + halfBaseWidth, y: y + height },
        overlap: { x: centerX, y: y + height - overlapIntoBody }
      };
    }
    if (side === "top") {
      const centerX = x + width * position;
      return {
        baseStart: { x: centerX - halfBaseWidth, y },
        tip: { x: centerX, y: y - tipLength },
        baseEnd: { x: centerX + halfBaseWidth, y },
        overlap: { x: centerX, y: y + overlapIntoBody }
      };
    }
    if (side === "left") {
      const centerY = y + height * position;
      return {
        baseStart: { x, y: centerY - halfBaseWidth },
        tip: { x: x - tipLength, y: centerY },
        baseEnd: { x, y: centerY + halfBaseWidth },
        overlap: { x: x + overlapIntoBody, y: centerY }
      };
    }
    const centerY = y + height * position;
    return {
      baseStart: { x: x + width, y: centerY - halfBaseWidth },
      tip: { x: x + width + tipLength, y: centerY },
      baseEnd: { x: x + width, y: centerY + halfBaseWidth },
      overlap: { x: x + width - overlapIntoBody, y: centerY }
    };
  }

  function traceBubbleTailEdges(ctx, { baseStart, tip, baseEnd }) {
    ctx.beginPath();
    ctx.moveTo(baseStart.x, baseStart.y);
    ctx.lineTo(tip.x, tip.y);
    ctx.lineTo(baseEnd.x, baseEnd.y);
  }

  function drawBubbleShape(ctx, x, y, width, height, tail) {
    ctx.save();
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = "#222";
    ctx.lineWidth = 2 * VISIBLE_BUBBLE_OUTLINE_WIDTH;

    roundRect(ctx, x, y, width, height, 10);
    ctx.stroke();
    traceBubbleTailEdges(ctx, tail);
    ctx.stroke();

    roundRect(ctx, x, y, width, height, 10);
    ctx.fill();
    traceBubbleTailEdges(ctx, tail);
    ctx.lineTo(tail.overlap.x, tail.overlap.y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawBubbleOnCanvas(ctx, bubble, offsetY) {
    const { x, w: width, h: height, tailSide, tailPos, text, fontSize } = bubble;
    const y = offsetY + bubble.y;
    const side = (!tailSide || tailSide.includes("-")) ? "bottom" : tailSide;
    const tail = getBubbleTailPoints(x, y, width, height, side, tailPos ?? 0.5);

    drawBubbleShape(ctx, x, y, width, height, tail);
    return drawVerticalRlText(ctx, text || "", x, y, width, height, fontSize);
  }

  function drawPanelCaptionsOnCanvas(ctx, panel, panelWidth, panelHeight, offsetY) {
    ctx.font = "bold 13px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const maxCaptionWidth = panelWidth - 2 * CAPTION_INSET;
    for (const { text, color, position } of getPanelCaptions(panel)) {
      if (!text) continue;
      ctx.fillStyle = color || "#111";
      const lines = wrapCaptionLines(ctx, text, maxCaptionWidth);
      const firstLineY = position === "top"
        ? offsetY + CAPTION_INSET
        : offsetY + panelHeight - CAPTION_INSET - lines.length * CAPTION_LINE_HEIGHT;
      lines.forEach((line, lineIndex) => {
        ctx.fillText(line, panelWidth / 2, firstLineY + lineIndex * CAPTION_LINE_HEIGHT);
      });
    }
    ctx.textAlign = "start";
    ctx.textBaseline = "alphabetic";
  }

  function exportItemSize(type, obj) {
    const settings = BITMAP_EXPORT_SETTINGS[type];
    const scale = obj.scale || 1;
    const width = (obj.baseW || (settings?.defaultWidth ?? 160)) * scale;
    const height = (obj.baseH || (settings?.defaultHeight ?? 160)) * scale;
    return type === "model" ? { width: Math.round(width), height: Math.round(height) } : { width, height };
  }

  function drawExportItem(ctx, { type, obj }, panelIndex, offsetY) {
    if (type === "bubble") return drawBubbleOnCanvas(ctx, obj, offsetY);
    const { width, height } = exportItemSize(type, obj);
    if (type === "model") return drawModelItemOnCanvas(ctx, obj, panelIndex, offsetY, width, height);

    const { className, getSource } = BITMAP_EXPORT_SETTINGS[type];
    return drawBitmapItemOnCanvas(
      ctx,
      `.panel[data-idx="${panelIndex}"] .${className}[data-id="${obj.id}"] img`,
      getSource(obj),
      obj.x,
      offsetY + obj.y,
      width,
      height,
      Boolean(obj.flipX)
    );
  }

  async function renderPanelToExportCanvas(ctx, panel, panelIndex, panelWidth, panelHeight, {
    offsetY = (panelIndex % PANEL_COUNT) * panelHeight, includeBubbles = true, failOnItemError = false, includeFrame = true
  } = {}) {
    const inset = includeFrame ? PANEL_BORDER_WIDTH : 0;
    ctx.save();
    try {
      ctx.beginPath();
      ctx.rect(inset, offsetY + inset, panelWidth - 2 * inset, panelHeight - 2 * inset);
      ctx.clip();

      const layers = getPanelObjects(panel).sort((first, second) => first.z - second.z);
      for (const layer of layers) {
        const { type, obj } = layer;
        if (type === "bubble" && !includeBubbles) continue;
        try {
          await drawExportItem(ctx, layer, panelIndex, offsetY);
        } catch (error) {
          if (failOnItemError) {
            const name = obj.name || (type === "image" ? obj.id : obj.src || obj.id);
            throw new Error(`${EXPORT_ITEM_LABELS[type]}（${name}）を描画できませんでした。`, { cause: error });
          }
          console.error("Export item failed:", type, error);
        }
      }

      drawPanelCaptionsOnCanvas(ctx, panel, panelWidth, panelHeight, offsetY);
    } finally {
      ctx.restore();
    }

    if (includeFrame) drawPanelBorder(ctx, panelWidth, panelHeight, offsetY);
  }

  function drawPanelBorder(ctx, panelWidth, panelHeight, offsetY) {
    const borderWidth = PANEL_BORDER_WIDTH;
    ctx.strokeStyle = "#222";
    ctx.lineWidth = borderWidth;
    const borderCenter = borderWidth / 2;
    ctx.strokeRect(borderCenter, offsetY + borderCenter, panelWidth - borderWidth, panelHeight - borderWidth);
  }

  function showExportHelp() {
    setStatus("書き出し失敗");
    alert("PNG書き出しに失敗しました。\nページを再読み込みしてから再度お試しください。\n（assets-data.js が同じフォルダにあるか確認してください）");
  }

  function createExportCanvas(width, height) {
    const canvas = document.createElement("canvas");
    canvas.width = width * EXPORT_PIXEL_SCALE;
    canvas.height = height * EXPORT_PIXEL_SCALE;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.scale(EXPORT_PIXEL_SCALE, EXPORT_PIXEL_SCALE);
    return { canvas, ctx };
  }

  function canvasToPng(canvas) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(blob => {
        if (blob) resolve(blob);
        else reject(new Error("PNG画像を生成できませんでした。"));
      }, "image/png");
    });
  }

  function clearPngDownloads() {
    document.getElementById("pngDownloads").replaceChildren();
  }

  function showPngDownloads(files) {
    const bar = document.getElementById("pngDownloads");
    bar.textContent = "直前のPNGを個別に保存";
    files.forEach(({ blob, filename }, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = `${index + 1}枠目`;
      button.title = filename;
      button.addEventListener("click", () => triggerBlobDownload(blob, filename));
      bar.appendChild(button);
    });
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "閉じる";
    close.addEventListener("click", clearPngDownloads);
    bar.appendChild(close);
  }

  async function exportPng() {
    if (exporting) return;
    exporting = true;
    setStatus("書き出し中…");
    clearPngDownloads();
    try {
      const [firstPanelElement] = Yonkoma.Render.getPanelsElements();
      const panels = getState().panels.map(snapshotPanelForExport);
      const stripCount = panels.length / PANEL_COUNT;
      const panelWidth = firstPanelElement.offsetWidth || DEFAULT_PANEL_WIDTH;
      const panelHeight = firstPanelElement.offsetHeight || DEFAULT_PANEL_HEIGHT;
      const comicHeight = panelHeight * PANEL_COUNT;
      const { canvas, ctx } = createExportCanvas(panelWidth, comicHeight);
      const files = [];

      for (let strip = 0; strip < stripCount; strip++) {
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, panelWidth, comicHeight);
        for (let row = 0; row < PANEL_COUNT; row++) {
          const panelIndex = strip * PANEL_COUNT + row;
          await renderPanelToExportCanvas(ctx, panels[panelIndex], panelIndex, panelWidth, panelHeight);
        }
        const filename = stripCount === 1 ? "yonkoma.png" : `yonkoma-${strip + 1}.png`;
        files.push({ blob: await canvasToPng(canvas), filename });
      }

      files.forEach(({ blob, filename }) => triggerBlobDownload(blob, filename));
      if (stripCount > 1) showPngDownloads(files);
      setStatus(stripCount === 1 ? "PNGを書き出しました" : `PNGを${stripCount}枚書き出しました`);
    } catch (error) {
      console.error(error);
      showExportHelp();
    } finally {
      exporting = false;
    }
  }

  function parseAspectRatio(value, panelWidth, panelHeight) {
    if (!value || value === "original") return panelWidth / panelHeight;
    const parts = String(value).split(":");
    const w = Number(parts[0]);
    const h = Number(parts[1]);
    if (w > 0 && h > 0) return w / h;
    return panelWidth / panelHeight;
  }

  async function exportSinglePanelPng() {
    if (exporting) return;
    exporting = true;
    setStatus("1コマPNGを書き出し中…");
    try {
      const state = getState();
      const panelIndex = getSelectedPanel();
      const panel = snapshotPanelForExport(state.panels[panelIndex]);
      const panelElements = Yonkoma.Render.getPanelsElements();
      const panelElement = panelElements[panelIndex] || panelElements[0];
      const panelWidth = (panelElement && panelElement.offsetWidth) || DEFAULT_PANEL_WIDTH;
      const panelHeight = (panelElement && panelElement.offsetHeight) || DEFAULT_PANEL_HEIGHT;

      const aspectSelect = document.getElementById("singlePanelAspectRatio");
      const ratioValue = aspectSelect ? aspectSelect.value : "1:1";
      const targetAspect = parseAspectRatio(ratioValue, panelWidth, panelHeight);

      let outWidth = Math.max(panelWidth, Math.round(panelHeight * targetAspect));
      let outHeight = Math.round(outWidth / targetAspect);
      if (outHeight < panelHeight) {
        outHeight = panelHeight;
        outWidth = Math.round(panelHeight * targetAspect);
      }

      const { canvas, ctx } = createExportCanvas(outWidth, outHeight);
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, outWidth, outHeight);

      const offsetX = Math.round((outWidth - panelWidth) / 2);
      const offsetY = Math.round((outHeight - panelHeight) / 2);
      ctx.save();
      ctx.translate(offsetX, 0);
      await renderPanelToExportCanvas(ctx, panel, panelIndex, panelWidth, panelHeight, {
        offsetY, includeFrame: false
      });
      ctx.restore();

      const ratioLabel = ratioValue === "original" ? "original" : ratioValue.replace(":", "x");
      const prefix = state.panels.length > PANEL_COUNT ? `yonkoma-${Math.floor(panelIndex / PANEL_COUNT) + 1}` : "yonkoma";
      triggerBlobDownload(await canvasToPng(canvas), `${prefix}-panel-${panelIndex % PANEL_COUNT + 1}-${ratioLabel}.png`);
      setStatus(`${panelLabel(panelIndex)}のPNGを書き出しました`);
    } catch (error) {
      console.error(error);
      showExportHelp();
    } finally {
      exporting = false;
    }
  }

  function snapshotPanelForExport(panel) {
    return {
      ...panel,
      stickmen: panel.stickmen.map(item => ({ ...item })),
      manpu: panel.manpu.map(item => ({ ...item })),
      images: panel.images.map(item => ({ ...item })),
      models: panel.models.map(model => ({ ...model })),
      bubbles: panel.bubbles.map(bubble => ({ ...bubble }))
    };
  }

  async function renderKomawariPanel(canvas, ctx, panel, panelIndex) {
    const parts = [];
    const items = getPanelObjects(panel).filter(item => item.type !== "bubble").sort((a,b) => a.z - b.z);
    for (const item of items) {
      const { type, obj } = item;
      const name = EXPORT_ITEM_LABELS[type] + " " + (obj.name || obj.src || obj.id);
      const { width, height } = exportItemSize(type, obj);
      const x = Math.floor(obj.x), y = Math.floor(obj.y);
      const w = Math.max(1, Math.ceil(obj.x + width) - x);
      const h = Math.max(1, Math.ceil(obj.y + height) - y);
      if (Math.max(w,h) * EXPORT_PIXEL_SCALE > 4096)
        throw new Error(name + " は縦・横それぞれ4096ピクセルまでです。");
      const part = createExportCanvas(w,h);
      part.ctx.translate(-x,-y);
      try {
        await drawExportItem(part.ctx, item, panelIndex, 0);
      } catch (error) {
        throw new Error(name + " を描画できませんでした。", { cause: error });
      }
      const blob = await canvasToPng(part.canvas);
      if (blob.size > MAX_PANEL_PNG_BYTES) throw new Error(name + " は4 MiBまでです。");
      parts.push({name, x:x*EXPORT_PIXEL_SCALE, y:y*EXPORT_PIXEL_SCALE, png:await fileToDataUrl(blob)});
    }
    ctx.clearRect(0,0,DEFAULT_PANEL_WIDTH,DEFAULT_PANEL_HEIGHT);
    drawPanelCaptionsOnCanvas(ctx, panel, DEFAULT_PANEL_WIDTH, DEFAULT_PANEL_HEIGHT, 0);
    drawPanelBorder(ctx, DEFAULT_PANEL_WIDTH, DEFAULT_PANEL_HEIGHT, 0);
    parts.push({name:"枠・固定字幕", x:0, y:0, png:await fileToDataUrl(await canvasToPng(canvas))});
    ctx.fillStyle = "#fff";
    ctx.fillRect(0,0,DEFAULT_PANEL_WIDTH,DEFAULT_PANEL_HEIGHT);
    const png = await canvasToPng(canvas);

    // Reverse drawing order so the frontmost bubble comes first, even at equal z-index.
    const captions = [...panel.bubbles]
      .sort((first, second) => getObjZIndex(first, "bubble") - getObjZIndex(second, "bubble"))
      .reverse()
      .map(bubble => String(bubble.text ?? "").replace(/\r\n?/g, "\n").trim())
      .filter(Boolean);
    return { png: await fileToDataUrl(png), captions, parts };
  }

  async function exportKomawariJson() {
    if (exporting) return;
    exporting = true;
    const button = document.getElementById("btnExportKomawari");
    button.disabled = true;
    setStatus("komawari用の書き出し中…");
    try {
      const sourcePanels = getState().panels.map(snapshotPanelForExport);
      const layerCount = sourcePanels.reduce((total, panel) =>
        total + 2 + panel.stickmen.length + panel.manpu.length + panel.images.length + panel.models.length, 0);
      if (layerCount > MAX_KOMAWARI_LAYERS) {
        throw new Error(`白地と枠を含めて全体で${MAX_KOMAWARI_LAYERS}レイヤーまでです（現在${layerCount}）。`);
      }
      const { canvas, ctx } = createExportCanvas(DEFAULT_PANEL_WIDTH, DEFAULT_PANEL_HEIGHT);
      const panels = [];
      for (const [panelIndex, panel] of sourcePanels.entries()) {
        try {
          panels.push(await renderKomawariPanel(canvas, ctx, panel, panelIndex));
        } catch (error) {
          throw new Error(`${panelLabel(panelIndex, sourcePanels.length)}・${error.message}`, { cause: error });
        }
      }
      const payload = { format: "yonkoma-komawari", version: 2, panels };
      const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
      if (blob.size > 130 * 1024 * 1024) throw new Error("連携JSONは130 MiBまでです。");
      triggerBlobDownload(blob, "yonkoma-komawari.json");
      setStatus("komawari用JSONを書き出しました");
    } catch (error) {
      console.error(error);
      setStatus(`書き出しに失敗しました。 ${error.message}`, 6000);
    } finally {
      button.disabled = false;
      exporting = false;
    }
  }

  Yonkoma.Export = {
    clearPngDownloads,
    drawVerticalRlText,
    wrapCaptionLines,
    exportJsonTexts,
    exportPng,
    exportSinglePanelPng,
    exportKomawariJson
  };
})(window.Yonkoma);
