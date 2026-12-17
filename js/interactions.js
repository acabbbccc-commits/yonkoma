window.Yonkoma = window.Yonkoma || {};

((Yonkoma) => {
  const { clamp } = Yonkoma.Utils;
  const { setSelectedObj } = Yonkoma.State;

  const MIN_BUBBLE_SIZE = 40;
  const TAIL_EDGE_THRESHOLD = -12;
  const TAIL_POS_MIN = 0.1;
  const TAIL_POS_MAX = 0.9;

  function selectTargetObject(panelIdx, type, id) {
    Yonkoma.Render.selectPanel(panelIdx);
    setSelectedObj({ type, id, panel: panelIdx });
    Yonkoma.Render.updateSelectionUI();
    Yonkoma.Props.renderProps();
  }

  function makeDraggable(el, obj, type, panelIdx) {
    el.addEventListener("mousedown", (e) => {
      if (e.target.classList.contains("resize-handle") || e.target.classList.contains("tail-handle")) return;
      e.preventDefault();
      e.stopPropagation();

      selectTargetObject(panelIdx, type, obj.id);

      const startX = e.clientX;
      const startY = e.clientY;
      const origX = obj.x;
      const origY = obj.y;
      let moved = false;

      function onMove(ev) {
        ev.preventDefault();
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) moved = true;
        obj.x = Math.round(origX + dx);
        obj.y = Math.round(origY + dy);
        el.style.left = obj.x + "px";
        el.style.top = obj.y + "px";
      }

      function onUp() {
        document.removeEventListener("mousemove", onMove);
        document.removeEventListener("mouseup", onUp);
        if (moved) Yonkoma.Storage.autoSave();
      }

      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onUp);
    });
  }

  function makeResizable(handle, el, obj) {
    handle.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();

      const startX = e.clientX;
      const startY = e.clientY;
      const origW = obj.w;
      const origH = obj.h;

      function onMove(ev) {
        ev.preventDefault();
        obj.w = Math.max(MIN_BUBBLE_SIZE, Math.round(origW + (ev.clientX - startX)));
        obj.h = Math.max(MIN_BUBBLE_SIZE, Math.round(origH + (ev.clientY - startY)));
        el.style.width = obj.w + "px";
        el.style.height = obj.h + "px";
      }

      function onUp() {
        document.removeEventListener("mousemove", onMove);
        document.removeEventListener("mouseup", onUp);
        Yonkoma.Storage.autoSave();
        Yonkoma.Props.renderProps();
      }

      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onUp);
    });
  }

  function applyTailVisual(bubbleEl, bubble) {
    const side = bubble.tailSide || "bottom";
    const pos = bubble.tailPos != null ? bubble.tailPos : 0.5;
    bubbleEl.style.setProperty("--tail-pos", (pos * 100) + "%");
    const tailEl = bubbleEl.querySelector(".tail");
    const handleEl = bubbleEl.querySelector(".tail-handle");
    if (tailEl) tailEl.className = "tail tail-" + side;
    if (handleEl) handleEl.className = "tail-handle handle-" + side;
  }

  function computeTailPlacement(rect, pointerX, pointerY, fallbackSide) {
    const relX = (pointerX - rect.left) / rect.width;
    const relY = (pointerY - rect.top) / rect.height;

    const distances = {
      bottom: pointerY - rect.bottom,
      top: rect.top - pointerY,
      left: rect.left - pointerX,
      right: pointerX - rect.right
    };
    const [closestSide, closestDistance] = Object.entries(distances).sort((a, b) => b[1] - a[1])[0];
    const side = closestDistance < TAIL_EDGE_THRESHOLD ? (fallbackSide || "bottom") : closestSide;
    const rawPos = (side === "bottom" || side === "top") ? relX : relY;

    return {
      side,
      pos: clamp(rawPos, TAIL_POS_MIN, TAIL_POS_MAX)
    };
  }

  function makeTailDraggable(handle, bubbleEl, bubble, panelIdx) {
    handle.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();

      selectTargetObject(panelIdx, "bubble", bubble.id);

      function onMove(ev) {
        ev.preventDefault();
        const rect = bubbleEl.getBoundingClientRect();
        const placement = computeTailPlacement(rect, ev.clientX, ev.clientY, bubble.tailSide);
        bubble.tailSide = placement.side;
        bubble.tailPos = placement.pos;
        applyTailVisual(bubbleEl, bubble);
      }

      function onUp() {
        document.removeEventListener("mousemove", onMove);
        document.removeEventListener("mouseup", onUp);
        Yonkoma.Storage.autoSave();
        Yonkoma.Props.renderProps();
      }

      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onUp);
    });
  }

  function bindModel3DResizeHandle(div, resizeHandle, model, panelIdx) {
    resizeHandle.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();

      selectTargetObject(panelIdx, "model", model.id);

      const startX = e.clientX;
      const startScale = model.scale || 1;

      const onMove = (ev) => {
        const newScale = clamp(startScale + (ev.clientX - startX) / 150, 0.2, 4);
        model.scale = newScale;
        const w = Math.round((model.baseW || 160) * newScale);
        const h = Math.round((model.baseH || 160) * newScale);
        div.style.width = w + "px";
        div.style.height = h + "px";

        const canvas = div.querySelector("canvas");
        if (canvas) {
          canvas.width = w;
          canvas.height = h;
          if (canvas._threeRenderer) {
            canvas._threeRenderer.setSize(w, h, false);
            if (canvas._threeCamera) {
              canvas._threeCamera.aspect = w / h;
              canvas._threeCamera.updateProjectionMatrix();
            }
          }
          Yonkoma.Model3D.updateModel3DTransform(model, canvas);
        }

        const scaleRangeEl = document.getElementById("scaleRange");
        if (scaleRangeEl) scaleRangeEl.value = newScale;
        const scaleValEl = document.getElementById("valScale");
        if (scaleValEl) scaleValEl.textContent = Math.round(newScale * 100) + "%";
      };

      const onUp = () => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
        Yonkoma.Storage.autoSave();
      };

      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    });
  }

  function bindModel3DDrag(div, model, panelIdx) {
    div.addEventListener("mousedown", (e) => {
      if (e.target.classList.contains("resize-handle")) return;
      e.preventDefault();
      e.stopPropagation();

      selectTargetObject(panelIdx, "model", model.id);

      const startX = e.clientX;
      const startY = e.clientY;
      const startObjX = model.x;
      const startObjY = model.y;
      const startRotX = model.rotX || 0;
      const startRotY = model.rotY || 0;
      const startPanX = model.panX || 0;
      const startPanY = model.panY || 0;

      const isPan = e.button === 2 || (e.button === 0 && e.shiftKey);
      const is2DMove = (model.interactionMode === "move" && e.button === 0 && !e.shiftKey) || e.altKey;

      const onMove = (ev) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;

        if (isPan) {
          model.panX = startPanX + dx * 0.01;
          model.panY = startPanY - dy * 0.01;
          Yonkoma.Model3D.updateModel3DTransform(model);
          Yonkoma.Model3D.syncPropsUI(model);
        } else if (is2DMove) {
          model.x = startObjX + dx;
          model.y = startObjY + dy;
          div.style.left = model.x + "px";
          div.style.top = model.y + "px";
        } else {
          model.rotY = ((startRotY + dx * 0.8 + 180) % 360) - 180;
          model.rotX = clamp(startRotX + dy * 0.8, -90, 90);
          Yonkoma.Model3D.updateModel3DTransform(model);
          Yonkoma.Model3D.syncPropsUI(model);
        }
      };

      const onUp = () => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
        Yonkoma.Storage.autoSave();
      };

      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    });
  }

  function bindModel3DWheel(div, model, panelIdx) {
    div.addEventListener("wheel", (e) => {
      e.preventDefault();
      e.stopPropagation();

      selectTargetObject(panelIdx, "model", model.id);

      const zoomFactor = e.deltaY < 0 ? 1.08 : 0.92;
      model.zoom = clamp((model.zoom || 1) * zoomFactor, 0.1, 5);
      Yonkoma.Model3D.updateModel3DTransform(model);
      Yonkoma.Model3D.syncPropsUI(model);
      Yonkoma.Storage.autoSave();
    }, { passive: false });
  }

  function setupModel3DInteractions(div, resizeHandle, model, panelIdx) {
    bindModel3DResizeHandle(div, resizeHandle, model, panelIdx);
    bindModel3DDrag(div, model, panelIdx);
    div.addEventListener("contextmenu", (e) => e.preventDefault());
    bindModel3DWheel(div, model, panelIdx);
  }

  Yonkoma.Interactions = {
    makeDraggable,
    makeResizable,
    applyTailVisual,
    makeTailDraggable,
    setupModel3DInteractions
  };
})(window.Yonkoma);
