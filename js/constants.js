window.Yonkoma = window.Yonkoma || {};

((Yonkoma) => {
  const STICKMEN_DIR = "./stickmen_all/";
  const MANPU_DIR = "./manpu/";
  const STICKMEN_PAIR_COUNT = 100;
  const PANEL_COUNT = 4;
  const DEFAULT_CAPTION_COLOR = "#111111";

  function buildStickmenFileList() {
    const list = [];
    for (let i = 0; i < STICKMEN_PAIR_COUNT; i++) {
      const paddedIndex = String(i).padStart(3, "0");
      list.push(`image-7_${paddedIndex}.png`);
      list.push(`image-8_${paddedIndex}.png`);
    }
    return list;
  }

  const STICKMEN = buildStickmenFileList();

  const MANPU = [
    "vein", "angry_cloud", "shock_cloud", "zzz", "sweat_drop",
    "idea", "speed_lines_tri", "speed_lines_h", "sparkle_cross", "speed_lines_v",
    "burst", "exclaim", "exclaim_question", "heart_pair", "dizzy",
    "heart_tail", "star_tail", "hearts", "stars", "broken_heart",
    "scribble", "notes"
  ];

  const DEFAULT_Z_INDEX = {
    model: 0,
    stickman: 2,
    image: 3,
    manpu: 5,
    bubble: 10,
    default: 1
  };

  const PRESET_COLORS = [
    { color: "#111111", name: "黒" },
    { color: "#ffffff", name: "白" },
    { color: "#dc2626", name: "赤" },
    { color: "#2563eb", name: "青" },
    { color: "#16a34a", name: "緑" },
    { color: "#d97706", name: "黄/橙" },
    { color: "#9333ea", name: "紫" }
  ];

  function resolveStickmanSource(name) {
    if (window.STICKMEN_DATA && window.STICKMEN_DATA[name]) {
      return window.STICKMEN_DATA[name];
    }
    return STICKMEN_DIR + name;
  }

  function resolveManpuSource(name) {
    if (window.MANPU_DATA && window.MANPU_DATA[name]) {
      return window.MANPU_DATA[name];
    }
    return MANPU_DIR + name + ".png";
  }

  Yonkoma.Constants = {
    STICKMEN_DIR,
    MANPU_DIR,
    STICKMEN,
    MANPU,
    DEFAULT_Z_INDEX,
    PRESET_COLORS,
    PANEL_COUNT,
    DEFAULT_CAPTION_COLOR,
    stickSrc: resolveStickmanSource,
    manpuSrc: resolveManpuSource
  };
})(window.Yonkoma);
