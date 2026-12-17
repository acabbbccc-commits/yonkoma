window.Yonkoma = window.Yonkoma || {};

((Yonkoma) => {
  const DEFAULT_STATUS_DURATION_MS = 2500;
  const BASE64_CHUNK_SIZE = 32768;

  function uid() {
    return Math.random().toString(36).slice(2, 10);
  }

  function setStatus(message, durationMs = DEFAULT_STATUS_DURATION_MS) {
    const statusEl = document.getElementById("status");
    if (!statusEl) return;
    statusEl.textContent = message;
    setTimeout(() => {
      if (statusEl.textContent === message) {
        statusEl.textContent = "";
      }
    }, durationMs);
  }

  function escapeXml(text) {
    return String(text || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function roundRect(ctx, x, y, width, height, radius) {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + width, y, x + width, y + height, radius);
    ctx.arcTo(x + width, y + height, x, y + height, radius);
    ctx.arcTo(x, y + height, x, y, radius);
    ctx.arcTo(x, y, x + width, y, radius);
    ctx.closePath();
  }

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith("image/")) {
        reject(new Error("画像ファイルではありません"));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function arrayBufferToBase64(buffer) {
    let binary = "";
    const bytes = new Uint8Array(buffer);
    const totalLength = bytes.byteLength;
    for (let offset = 0; offset < totalLength; offset += BASE64_CHUNK_SIZE) {
      const chunk = bytes.subarray(offset, Math.min(offset + BASE64_CHUNK_SIZE, totalLength));
      binary += String.fromCharCode.apply(null, chunk);
    }
    return window.btoa(binary);
  }

  function dataUrlToArrayBuffer(dataUrl) {
    const base64 = dataUrl.split(",")[1];
    const binary = window.atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function formatDate(isoString) {
    try {
      const date = new Date(isoString);
      const padTwo = (num) => String(num).padStart(2, "0");
      return (
        date.getFullYear() + "/" +
        padTwo(date.getMonth() + 1) + "/" +
        padTwo(date.getDate()) + " " +
        padTwo(date.getHours()) + ":" +
        padTwo(date.getMinutes()) + ":" +
        padTwo(date.getSeconds())
      );
    } catch (e) {
      return isoString;
    }
  }

  function triggerBlobDownload(blob, filename) {
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(blob);
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(anchor.href);
  }

  Yonkoma.Utils = {
    uid,
    setStatus,
    escapeXml,
    roundRect,
    fileToDataUrl,
    arrayBufferToBase64,
    dataUrlToArrayBuffer,
    clamp,
    formatDate,
    triggerBlobDownload
  };
})(window.Yonkoma);
