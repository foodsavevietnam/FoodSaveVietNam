(function (root) {
  "use strict";

  const DEFAULT_MAX_DIM = 1200;
  const DEFAULT_MAX_BYTES = 200 * 1024; // 204800 bytes
  const QUALITY_STEPS = [0.82, 0.7, 0.58, 0.46];

  function isCompressibleImage(file) {
    if (!file || typeof file !== "object") return false;
    const type = String(file.type || "").toLowerCase();
    if (!type.startsWith("image/")) return false;
    if (type === "image/svg+xml" || type === "image/gif") return false;
    return true;
  }

  function replaceExtension(filename, mimeType) {
    const ext = mimeType === "image/webp" ? ".webp" : ".jpg";
    const base = String(filename || "upload").replace(/\.[^.]+$/, "");
    return `${base || "upload"}${ext}`;
  }

  function scaledDimensions(width, height, maxDim) {
    if (!width || !height) return { width: maxDim, height: maxDim };
    if (width <= maxDim && height <= maxDim) return { width, height };
    const ratio = Math.min(maxDim / width, maxDim / height);
    return {
      width: Math.max(1, Math.round(width * ratio)),
      height: Math.max(1, Math.round(height * ratio))
    };
  }

  async function loadImageSource(file) {
    if (typeof root.createImageBitmap === "function") {
      const bitmap = await root.createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup() {
          if (typeof bitmap.close === "function") bitmap.close();
        }
      };
    }

    if (typeof root.Image === "function" && root.URL && typeof root.URL.createObjectURL === "function") {
      const objectUrl = root.URL.createObjectURL(file);
      try {
        const image = await new Promise((resolve, reject) => {
          const img = new root.Image();
          img.onload = () => resolve(img);
          img.onerror = (err) => reject(err || new Error("Failed to decode image"));
          img.src = objectUrl;
        });
        return {
          source: image,
          width: image.naturalWidth || image.width,
          height: image.naturalHeight || image.height,
          cleanup() {
            if (root.URL && typeof root.URL.revokeObjectURL === "function") {
              root.URL.revokeObjectURL(objectUrl);
            }
          }
        };
      } catch (err) {
        if (root.URL && typeof root.URL.revokeObjectURL === "function") {
          root.URL.revokeObjectURL(objectUrl);
        }
        throw err;
      }
    }

    throw new Error("Image decoding API is unavailable");
  }

  function createCanvas(width, height) {
    if (typeof root.OffscreenCanvas === "function") {
      return new root.OffscreenCanvas(width, height);
    }
    if (root.document && typeof root.document.createElement === "function") {
      const canvas = root.document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      return canvas;
    }
    throw new Error("Canvas API is unavailable");
  }

  function canvasToBlob(canvas, mimeType, quality) {
    if (typeof canvas.convertToBlob === "function") {
      return canvas.convertToBlob({ type: mimeType, quality });
    }
    if (typeof canvas.toBlob === "function") {
      return new Promise((resolve, reject) => {
        try {
          canvas.toBlob(
            (blob) => (blob ? resolve(blob) : reject(new Error("Canvas toBlob returned null"))),
            mimeType,
            quality
          );
        } catch (err) {
          reject(err);
        }
      });
    }
    return Promise.reject(new Error("Canvas blob export is unavailable"));
  }

  function blobToFile(blob, originalName, mimeType) {
    const type = (blob && blob.type) || mimeType || "image/jpeg";
    const name = replaceExtension(originalName, type);
    if (typeof root.File === "function") {
      return new root.File([blob], name, { type, lastModified: Date.now() });
    }
    if (blob && typeof blob === "object") {
      try {
        blob.name = name;
      } catch (_) {
        // ignore read-only property
      }
    }
    return blob;
  }

  async function compressImage(file, options) {
    const opts = options && typeof options === "object" ? options : {};
    const maxDim = Number(opts.maxDim) > 0 ? Number(opts.maxDim) : DEFAULT_MAX_DIM;
    const maxBytes = Number(opts.maxBytes) > 0 ? Number(opts.maxBytes) : DEFAULT_MAX_BYTES;

    if (!isCompressibleImage(file)) return file;
    if (typeof file.size === "number" && file.size > 0 && file.size <= maxBytes) {
      return file;
    }

    let decoded = null;
    try {
      decoded = await loadImageSource(file);
      const target = scaledDimensions(decoded.width, decoded.height, maxDim);
      const canvas = createCanvas(target.width, target.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) return file;

      ctx.drawImage(decoded.source, 0, 0, target.width, target.height);

      let bestBlob = null;
      const preferredMimes = ["image/webp", "image/jpeg"];

      for (const mime of preferredMimes) {
        let mimeSupported = true;
        for (const quality of QUALITY_STEPS) {
          let blob = null;
          try {
            blob = await canvasToBlob(canvas, mime, quality);
          } catch (_) {
            mimeSupported = false;
            break;
          }
          if (!blob || typeof blob.size !== "number") continue;
          if (mime === "image/webp" && blob.type && blob.type !== "image/webp") {
            mimeSupported = false;
            break;
          }
          if (!bestBlob || blob.size < bestBlob.size) {
            bestBlob = blob;
          }
          if (blob.size <= maxBytes) {
            return blobToFile(blob, file.name, mime);
          }
        }
        if (mimeSupported && bestBlob && bestBlob.size <= maxBytes) {
          break;
        }
      }

      if (!bestBlob) return file;
      if (typeof file.size === "number" && file.size > 0 && bestBlob.size >= file.size) {
        return file;
      }
      return blobToFile(bestBlob, file.name, bestBlob.type || "image/jpeg");
    } catch (_) {
      return file;
    } finally {
      if (decoded && typeof decoded.cleanup === "function") {
        try {
          decoded.cleanup();
        } catch (_) {
          // ignore cleanup errors
        }
      }
    }
  }

  root.FoodSaveImageCompress = {
    compressImage,
    DEFAULT_MAX_DIM,
    DEFAULT_MAX_BYTES
  };
})(typeof window !== "undefined" ? window : globalThis);
