window.Yonkoma = window.Yonkoma || {};

((Yonkoma) => {
  const { uid, setStatus, arrayBufferToBase64, dataUrlToArrayBuffer } = Yonkoma.Utils;
  const { getState, getSelectedPanel, setSelectedObj } = Yonkoma.State;

  const DEFAULT_CAMERA_DISTANCE = 3.2;
  const NORMALIZED_MODEL_EXTENT = 2.0;
  const DEFAULT_ROTATION = { x: 15, y: -30, z: 0 };

  const gltfLoader = (typeof THREE !== "undefined" && THREE.GLTFLoader) ? new THREE.GLTFLoader() : null;
  const parsedModelCache = new Map();

  function disposeMaterialTextures(material) {
    if (!material) return;
    Object.keys(material).forEach(prop => {
      const value = material[prop];
      if (value && typeof value.dispose === "function" && value instanceof THREE.Texture) {
        value.dispose();
      }
    });
    material.dispose();
  }

  function disposeSceneNode(node) {
    if (!node) return;
    if (node.geometry) {
      node.geometry.dispose();
    }
    if (node.material) {
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      materials.forEach(disposeMaterialTextures);
    }
    if (node.children) {
      node.children.forEach(disposeSceneNode);
    }
  }

  function disposeModelResources(modelId) {
    if (!parsedModelCache.has(modelId)) return;
    const { normGroup, originalGltf } = parsedModelCache.get(modelId);
    disposeSceneNode(normGroup);
    if (originalGltf && originalGltf.scene) {
      disposeSceneNode(originalGltf.scene);
    }
    parsedModelCache.delete(modelId);
  }

  function disposeCanvasRenderer(canvas) {
    if (!canvas) return;
    if (canvas._threeScene) {
      disposeSceneNode(canvas._threeScene);
      canvas._threeScene = null;
    }
    if (canvas._threeRenderer) {
      canvas._threeRenderer.dispose();
      canvas._threeRenderer.forceContextLoss();
      canvas._threeRenderer = null;
    }
    canvas._threeRoot = null;
    canvas._threeCamera = null;
    canvas._renderPromise = null;
  }

  function createNormalizedModelGroup(modelScene) {
    const boundingBox = new THREE.Box3().setFromObject(modelScene);
    const center = boundingBox.getCenter(new THREE.Vector3());
    const size = boundingBox.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z) || 1;

    const normGroup = new THREE.Group();
    modelScene.position.set(-center.x, -center.y, -center.z);
    const normScale = NORMALIZED_MODEL_EXTENT / maxDim;
    normGroup.scale.set(normScale, normScale, normScale);
    normGroup.add(modelScene);
    return normGroup;
  }

  async function loadModelBuffer(model) {
    if (model._rawBuffer instanceof ArrayBuffer) {
      return model._rawBuffer;
    }
    if (model.blobKey && Yonkoma.Storage && typeof Yonkoma.Storage.getModelBlob === "function") {
      const storedBuffer = await Yonkoma.Storage.getModelBlob(model.blobKey);
      if (storedBuffer instanceof ArrayBuffer) {
        return storedBuffer;
      }
    }
    if (model.dataUrl) {
      return dataUrlToArrayBuffer(model.dataUrl);
    }
    return null;
  }

  async function getOrParseModel(model) {
    if (parsedModelCache.has(model.id)) {
      return parsedModelCache.get(model.id);
    }
    if (!gltfLoader) {
      throw new Error("Three.js or GLTFLoader not loaded");
    }

    const buffer = await loadModelBuffer(model);
    if (!buffer) {
      throw new Error("No model data available");
    }

    return new Promise((resolve, reject) => {
      gltfLoader.parse(buffer, "", (gltf) => {
        const parsedData = {
          normGroup: createNormalizedModelGroup(gltf.scene),
          originalGltf: gltf
        };
        parsedModelCache.set(model.id, parsedData);
        if (model.blobKey && model._rawBuffer) {
          model._rawBuffer = null;
        }
        resolve(parsedData);
      }, reject);
    });
  }

  function createInitialModelRecord(file, blobKey, dataUrl, buffer) {
    const model = {
      id: uid(),
      name: file.name,
      blobKey: blobKey || null,
      x: 40 + Math.random() * 40,
      y: 30 + Math.random() * 30,
      baseW: 160,
      baseH: 160,
      scale: 1,
      rotX: DEFAULT_ROTATION.x,
      rotY: DEFAULT_ROTATION.y,
      rotZ: DEFAULT_ROTATION.z,
      zoom: 1,
      panX: 0,
      panY: 0,
      panZ: 0,
      interactionMode: "rotate"
    };
    if (dataUrl) {
      model.dataUrl = dataUrl;
    }
    Object.defineProperty(model, "_rawBuffer", {
      value: buffer,
      writable: true,
      configurable: true,
      enumerable: false
    });
    return model;
  }

  async function addCustomGlb(file) {
    if (!gltfLoader) {
      setStatus("Three.js の読み込みに失敗しています");
      return;
    }
    setStatus("3Dモデル読み込み中…");
    try {
      const buffer = await file.arrayBuffer();
      const blobKey = (Yonkoma.Storage && typeof Yonkoma.Storage.saveModelBlob === "function")
        ? await Yonkoma.Storage.saveModelBlob(buffer)
        : null;
      const fallbackDataUrl = blobKey ? null : ("data:model/gltf-binary;base64," + arrayBufferToBase64(buffer));
      const model = createInitialModelRecord(file, blobKey, fallbackDataUrl, buffer);

      const selPanel = getSelectedPanel();
      const panel = getState().panels[selPanel];
      if (!panel.models) panel.models = [];
      panel.models.push(model);
      setSelectedObj({ type: "model", id: model.id, panel: selPanel });

      Yonkoma.Render.renderSelectedPanel();
      Yonkoma.Props.renderProps();
      Yonkoma.Storage.autoSave();
      setStatus(`3Dモデル「${file.name}」を追加しました`);
    } catch (err) {
      console.error(err);
      setStatus("3Dモデルの読み込みに失敗しました");
    }
  }

  function createLitThreeScene(normGroup, width, height) {
    const scene = new THREE.Scene();
    scene.add(new THREE.AmbientLight(0xffffff, 1.3));

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.0);
    keyLight.position.set(3, 5, 4);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xffffff, 0.6);
    fillLight.position.set(-3, -2, -3);
    scene.add(fillLight);

    const root = new THREE.Group();
    root.add(normGroup.clone());
    scene.add(root);

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(0, 0, DEFAULT_CAMERA_DISTANCE);

    return { scene, root, camera };
  }

  function renderModel3DCanvas(model, canvas, width, height) {
    const renderPromise = getOrParseModel(model).then(({ normGroup }) => {
      if (canvas._renderPromise !== renderPromise) return;
      if (!canvas._threeRenderer) {
        canvas._threeRenderer = new THREE.WebGLRenderer({
          canvas,
          alpha: true,
          antialias: true,
          preserveDrawingBuffer: true
        });
      }
      canvas._threeRenderer.setSize(width, height, false);
      canvas._threeRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

      if (!canvas._threeScene) {
        const { scene, root, camera } = createLitThreeScene(normGroup, width, height);
        canvas._threeScene = scene;
        canvas._threeRoot = root;
        canvas._threeCamera = camera;
      }

      updateModel3DTransform(model, canvas);
      return canvas;
    }).catch(err => {
      console.error("3D render error:", err);
      throw err;
    });

    canvas._renderPromise = renderPromise;
    return renderPromise;
  }

  function resolveModelCanvas(modelId) {
    const selectedObj = Yonkoma.State.getSelectedObj();
    const panelIdx = selectedObj ? selectedObj.panel : Yonkoma.State.getSelectedPanel();
    const panelEl = Yonkoma.Render.getPanelsElements()[panelIdx];
    return panelEl ? panelEl.querySelector(`.model-3d[data-id="${modelId}"] canvas`) : null;
  }

  function updateModel3DTransform(model, canvas) {
    const targetCanvas = canvas || resolveModelCanvas(model.id);
    if (!targetCanvas || !targetCanvas._threeRenderer || !targetCanvas._threeRoot || !targetCanvas._threeCamera) {
      return;
    }

    const root = targetCanvas._threeRoot;
    const camera = targetCanvas._threeCamera;
    const degreesToRadians = Math.PI / 180;

    root.position.set(model.panX || 0, model.panY || 0, model.panZ || 0);
    root.rotation.order = "YXZ";
    root.rotation.y = (model.rotY || 0) * degreesToRadians;
    root.rotation.x = (model.rotX || 0) * degreesToRadians;
    root.rotation.z = (model.rotZ || 0) * degreesToRadians;

    const zoom = Math.max(0.1, model.zoom || 1);
    camera.position.set(0, 0, DEFAULT_CAMERA_DISTANCE / zoom);
    camera.lookAt(0, 0, 0);

    targetCanvas._threeRenderer.render(targetCanvas._threeScene, camera);
  }

  function syncPropsUI(model) {
    const bindings = [
      ["rotYRange", "valRotY", model.rotY || 0, v => Math.round(v) + "°"],
      ["rotXRange", "valRotX", model.rotX || 0, v => Math.round(v) + "°"],
      ["rotZRange", "valRotZ", model.rotZ || 0, v => Math.round(v) + "°"],
      ["zoomRange", "valZoom", model.zoom || 1, v => Math.round(v * 100) + "%"],
      ["panXRange", "valPanX", model.panX || 0, v => Number(v).toFixed(2)],
      ["panYRange", "valPanY", model.panY || 0, v => Number(v).toFixed(2)],
      ["panZRange", "valPanZ", model.panZ || 0, v => Number(v).toFixed(2)]
    ];

    bindings.forEach(([rangeId, valId, value, format]) => {
      const rangeEl = document.getElementById(rangeId);
      if (rangeEl) rangeEl.value = value;
      const valEl = document.getElementById(valId);
      if (valEl) valEl.textContent = format(value);
    });
  }

  Yonkoma.Model3D = {
    getOrParseModel,
    addCustomGlb,
    renderModel3DCanvas,
    updateModel3DTransform,
    syncPropsUI,
    disposeModelResources,
    disposeCanvasRenderer
  };
})(window.Yonkoma);
