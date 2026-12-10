"use strict";
/*
 * Browser inference for YOLO11 detection models exported to ONNX.
 *
 * Pipeline for one photo and one model:
 *   1. letterbox  - fit the photo or camera frame inside a size x size square, pad with gray
 *   2. tensor     - RGB, values 0..1, layout [1, 3, size, size]
 *   3. run        - ONNX Runtime Web (WebAssembly)
 *   4. decode     - read [x, y, w, h, class scores...] for every candidate
 *   5. filter     - keep the best class per candidate above the threshold
 *   6. NMS        - drop overlapping boxes of the same class
 *   7. map back   - undo padding and scaling to original photo pixels
 */
const Detector = (() => {
  const sessions = new Map();

  function getSession(model) {
    if (!sessions.has(model.id)) {
      const opening = ort.InferenceSession.create(model.file, { executionProviders: ["wasm"] });
      sessions.set(model.id, opening);
      opening.catch(() => sessions.delete(model.id)); // allow a retry after a failure
    }
    return sessions.get(model.id);
  }

  // One reusable canvas per model size, so a live camera does not create a new
  // canvas for every frame. (The pixel buffer is new each time: when inference
  // runs in a worker the buffer is handed over to it and cannot be reused.)
  const boards = new Map();
  function board(size) {
    if (!boards.has(size)) {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      boards.set(size, { ctx: canvas.getContext("2d", { willReadFrequently: true }) });
    }
    return boards.get(size);
  }

  // "photo" can be an <img> (photo mode) or a <video> (live camera).
  function letterbox(photo, size) {
    const w = photo.videoWidth || photo.naturalWidth;
    const h = photo.videoHeight || photo.naturalHeight;
    const scale = Math.min(size / w, size / h);
    const drawW = Math.max(1, Math.round(w * scale));
    const drawH = Math.max(1, Math.round(h * scale));
    const padX = Math.floor((size - drawW) / 2);
    const padY = Math.floor((size - drawH) / 2);

    const { ctx } = board(size);
    ctx.fillStyle = "rgb(114,114,114)";
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(photo, padX, padY, drawW, drawH);

    const rgba = ctx.getImageData(0, 0, size, size).data;
    const plane = size * size;
    const data = new Float32Array(3 * plane);
    for (let i = 0; i < plane; i++) {
      data[i] = rgba[i * 4] / 255;
      data[plane + i] = rgba[i * 4 + 1] / 255;
      data[2 * plane + i] = rgba[i * 4 + 2] / 255;
    }
    return {
      tensor: new ort.Tensor("float32", data, [1, 3, size, size]),
      padX, padY, drawW, drawH, w, h
    };
  }

  function iou(a, b) {
    const iw = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const ih = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (iw <= 0 || ih <= 0) return 0;
    const inter = iw * ih;
    const area = r => (r.right - r.left) * (r.bottom - r.top);
    return inter / (area(a) + area(b) - inter);
  }

  function nms(candidates, limit) {
    const kept = [];
    const sorted = candidates.slice().sort((a, b) => b.score - a.score);
    for (const box of sorted) {
      if (kept.every(k => k.cls !== box.cls || iou(k, box) <= limit)) kept.push(box);
    }
    return kept;
  }

  function decode(output, model, lb, minScore, nmsLimit) {
    const classes = model.labels.length;
    const channels = 4 + classes;
    const dims = output.dims;
    if (dims.length !== 3 || dims[0] !== 1) {
      throw new Error("Unexpected output shape [" + dims.join(", ") + "].");
    }
    // Ultralytics exports [1, channels, N]. Accept [1, N, channels] as well.
    const channelFirst = dims[1] === channels;
    const channelLast = dims[2] === channels;
    if (!channelFirst && !channelLast) {
      throw new Error("Output shape [" + dims.join(", ") + "] does not match " + classes + " label(s). Check the labels in models.json.");
    }
    const count = channelFirst ? dims[2] : dims[1];
    const at = (c, i) => channelFirst ? output.data[c * count + i] : output.data[i * channels + c];
    const clamp = (v, max) => Math.max(0, Math.min(v, max));

    const found = [];
    for (let i = 0; i < count; i++) {
      let cls = 0, score = at(4, i);
      for (let c = 1; c < classes; c++) {
        const s = at(4 + c, i);
        if (s > score) { score = s; cls = c; }
      }
      if (!(score >= minScore)) continue;
      const cx = at(0, i), cy = at(1, i), bw = at(2, i), bh = at(3, i);
      const scale = lb.drawW / lb.w;               // same factor on both axes
      const left = clamp((cx - bw / 2 - lb.padX) / scale, lb.w);
      const right = clamp((cx + bw / 2 - lb.padX) / scale, lb.w);
      const top = clamp((cy - bh / 2 - lb.padY) / scale, lb.h);
      const bottom = clamp((cy + bh / 2 - lb.padY) / scale, lb.h);
      // Optional per-model guard (models.json "maxBoxArea"): ignore a box that covers
      // almost the whole frame, a mistake the eraser model makes on plain backgrounds.
      if (model.maxBoxArea && (right - left) * (bottom - top) > model.maxBoxArea * lb.w * lb.h) continue;
      if (right > left && bottom > top) {
        found.push({ left, top, right, bottom, cls, score, label: model.labels[cls], model: model.title });
      }
    }
    return nms(found, nmsLimit);
  }

  async function run(photo, model, minScore, nmsLimit = 0.45) {
    const session = await getSession(model);
    const lb = letterbox(photo, model.size);
    const results = await session.run({ [session.inputNames[0]]: lb.tensor });
    return decode(results[session.outputNames[0]], model, lb, minScore, nmsLimit);
  }

  return { run };
})();
