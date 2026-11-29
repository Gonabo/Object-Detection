"use strict";

const $ = id => document.getElementById(id);
const picker = $("photo"), canvas = $("result"), selector = $("detector");
let models = [], photo = null, busy = false, ticket = 0, detected = false, photoName = "photo";

/* ---------- colors: one fixed color per target object ---------- */
const COLORS = { "baseball bat": "#e0932f", "volleyball": "#3f7df0", "eraser": "#ee5a85" };
const FALLBACK = ["#2aa68a", "#8f63e8", "#d4553a", "#2a9fc4"];
const normal = text => String(text).toLowerCase().replace(/[_-]+/g, " ").trim();
function colorOf(label) {
  const key = normal(label);
  if (COLORS[key]) return COLORS[key];
  return FALLBACK[Array.from(key).reduce((a, c) => a + c.codePointAt(0), 0) % FALLBACK.length];
}
function textOn(hex) {
  const n = parseInt(hex.slice(1), 16);
  const luminance = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return luminance > 0.6 ? "#14233a" : "#ffffff";
}

/* ---------- control state ---------- */
function refresh() {
  const usable = models.filter(m => !m.missing);
  selector.disabled = busy || !usable.length;
  picker.disabled = $("confidence").disabled = busy;
  $("detect").disabled = busy || !usable.length || !photo;
  $("save").disabled = busy || !detected;
  $("samples").querySelectorAll("button").forEach(b => b.disabled = busy);
  $("tabs").querySelectorAll("button").forEach(b => b.disabled = busy || b.classList.contains("missing"));
}

/* ---------- drawing and result list ---------- */
function show(boxes) {
  $("list").replaceChildren();
  $("count").textContent = boxes.length + (boxes.length === 1 ? " object" : " objects");
  if (!photo) return;

  const shrink = Math.min(1, 1600 / Math.max(photo.naturalWidth, photo.naturalHeight));
  canvas.width = Math.max(1, Math.round(photo.naturalWidth * shrink));
  canvas.height = Math.max(1, Math.round(photo.naturalHeight * shrink));
  const ctx = canvas.getContext("2d");
  ctx.drawImage(photo, 0, 0, canvas.width, canvas.height);

  const kx = canvas.width / photo.naturalWidth, ky = canvas.height / photo.naturalHeight;
  const font = Math.max(15, Math.round(Math.max(canvas.width, canvas.height) / 35));
  ctx.font = "bold " + font + "px sans-serif";
  ctx.lineWidth = Math.max(3, font / 5);

  for (const box of boxes) {
    const ink = colorOf(box.label);
    const percent = Math.round(box.score * 100) + "%";
    const tag = box.label + " " + percent;
    const x = box.left * kx, y = box.top * ky;
    ctx.strokeStyle = ink;
    ctx.strokeRect(x, y, (box.right - box.left) * kx, (box.bottom - box.top) * ky);
    const tagWidth = ctx.measureText(tag).width + 10;
    const tx = Math.max(0, Math.min(x, canvas.width - tagWidth));
    const ty = Math.max(0, y - font - 7);
    ctx.fillStyle = ink;
    ctx.fillRect(tx, ty, tagWidth, font + 6);
    ctx.fillStyle = textOn(ink);
    ctx.fillText(tag, tx + 5, ty + font);

    const li = document.createElement("li");
    const dot = document.createElement("span");
    dot.className = "dot"; dot.style.backgroundColor = ink;
    const name = document.createElement("span");
    name.className = "name"; name.textContent = box.label;
    li.append(dot, name);
    if (models.length > 1 && normal(box.model) !== normal(box.label)) {
      const from = document.createElement("span");
      from.className = "model-name"; from.textContent = "from " + box.model;
      li.append(from);
    }
    const score = document.createElement("strong");
    score.textContent = percent;
    const bar = document.createElement("span");
    bar.className = "bar";
    const fill = document.createElement("i");
    fill.style.width = percent; fill.style.backgroundColor = ink;
    bar.append(fill);
    li.append(score, bar);
    $("list").append(li);
  }
}

function clearResults(message) {
  detected = false;
  if (photo) show([]);
  if (message) $("status").textContent = message;
  refresh();
}

/* ---------- loading a photo ---------- */
async function loadPhoto(url, label, revoke = false) {
  const mine = ++ticket;
  photo = null; detected = false;
  canvas.hidden = true; $("empty").hidden = false;
  show([]); refresh();
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (mine !== ticket) return;
    photo = image; photoName = label.replace(/\.[^.]+$/, "") || "photo";
    canvas.hidden = false; $("empty").hidden = true;
    $("file-name").textContent = label;
    show([]);
    $("status").textContent = "Photo ready. Select Detect objects.";
  } catch {
    if (mine === ticket) $("status").textContent = "This image could not be opened. Choose a JPG, PNG or WebP.";
  } finally {
    if (revoke) URL.revokeObjectURL(url);
    refresh();
  }
}

/* ---------- detector tabs mirror the hidden <select> ---------- */
function markTab(value) {
  $("tabs").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.value === value)));
}
function addTab(value, title, note, accent, missing = false) {
  const button = document.createElement("button");
  button.type = "button"; button.className = "tab" + (missing ? " missing" : "");
  button.dataset.value = value;
  button.style.setProperty("--c", accent);
  const text = document.createElement("span");
  text.textContent = title;
  const small = document.createElement("small");
  small.textContent = note;
  text.append(small); button.append(text);
  button.addEventListener("click", () => {
    selector.value = value; markTab(value);
    const m = models.find(x => x.id === value);
    const conf = (m && m.conf) || 25;
    $("confidence").value = conf; $("threshold").textContent = conf + "%";
    clearResults(photo ? "Select Detect objects to apply this setting." : "");
  });
  $("tabs").append(button);
}

/* ---------- events ---------- */
picker.addEventListener("change", () => {
  const file = picker.files[0];
  if (file) loadPhoto(URL.createObjectURL(file), file.name, true);
});
selector.addEventListener("change", () => {
  markTab(selector.value);
  clearResults(photo ? "Select Detect objects to apply this setting." : "");
});
$("confidence").addEventListener("input", () => {
  $("threshold").textContent = $("confidence").value + "%";
  clearResults(photo ? "Select Detect objects to apply this setting." : "");
});

const zone = $("preview");
zone.addEventListener("click", () => { if (!busy && !photo) picker.click(); });
["dragenter", "dragover"].forEach(t => zone.addEventListener(t, e => { e.preventDefault(); if (!busy) zone.classList.add("drag"); }));
["dragleave", "drop"].forEach(t => zone.addEventListener(t, e => { e.preventDefault(); zone.classList.remove("drag"); }));
zone.addEventListener("drop", e => {
  const file = e.dataTransfer && e.dataTransfer.files[0];
  if (busy || !file || !/^image\/(jpeg|png|webp)$/.test(file.type)) return;
  loadPhoto(URL.createObjectURL(file), file.name, true);
});

$("detect").addEventListener("click", async () => {
  if (busy || !photo) return;
  busy = true; detected = false; refresh(); show([]);
  const usable = models.filter(m => !m.missing);
  const chosen = selector.value === "*" ? usable : usable.filter(m => m.id === selector.value);
  const threshold = Number($("confidence").value) / 100;
  try {
    const boxes = [];
    const started = performance.now();
    for (const model of chosen) {
      $("status").textContent = "Running " + model.title + " model…";
      boxes.push(...await Detector.run(photo, model, threshold));
    }
    const seconds = ((performance.now() - started) / 1000).toFixed(1);
    boxes.sort((a, b) => b.score - a.score);
    show(boxes);
    detected = true;
    const hint = $("hint");
    hint.hidden = boxes.length > 0;
    hint.textContent = boxes.length ? "" : "Nothing found. Try a lower confidence (10-20%), a clearer photo with the object fully visible, or check you picked the matching detector.";
    $("status").textContent = boxes.length
      ? "Detection complete in " + seconds + " s."
      : "No objects met this threshold (" + seconds + " s). Try a lower value.";
  } catch (error) {
    $("status").textContent = "Detection failed. " + error.message;
  } finally {
    busy = false; refresh();
  }
});

$("save").addEventListener("click", () => {
  if (!detected) return;
  canvas.toBlob(blob => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = photoName + "-detected.png";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }, "image/png");
});

/* ---------- start ---------- */
async function start() {
  try {
    if (!globalThis.ort) throw new Error("The browser runtime is missing from /vendor/.");
    ort.env.wasm.wasmPaths = "/vendor/";
    ort.env.wasm.numThreads = 1;

    const response = await fetch("/api/models");
    if (!response.ok) throw new Error("The model list could not be loaded (/api/models).");
    models = await response.json();
    if (!Array.isArray(models) || !models.length) throw new Error("The model list is empty.");

    // Check that each ONNX file really exists, so a missing upload is easy to spot.
    await Promise.all(models.map(async m => {
      try { m.missing = !(await fetch(m.file, { method: "HEAD" })).ok; }
      catch { m.missing = true; }
    }));

    const usable = models.filter(m => !m.missing);
    if (usable.length > 1) {
      selector.add(new Option("All detectors", "*"));
      addTab("*", "All " + usable.length + " detectors", "Run every model on the photo", "#17335a");
    }
    for (const m of models) {
      if (!m.missing) selector.add(new Option(m.title, m.id));
      addTab(m.id, m.title, m.missing ? "Model file not found: " + m.file : "Looks for: " + m.labels.join(", "), colorOf(m.labels[0]), m.missing);
    }
    markTab(selector.value);

    const missing = models.filter(m => m.missing);
    $("status").textContent = !usable.length
      ? "No model files were found. Add the .onnx files to public/models/."
      : missing.length
        ? missing.length + " model file(s) missing. Choose a photo to use the others."
        : "Choose a photo to begin.";

    const sampleResponse = await fetch("/samples.json");
    if (sampleResponse.ok) {
      const samples = await sampleResponse.json();
      for (const sample of samples) {
        const button = document.createElement("button");
        button.type = "button"; button.textContent = sample.title;
        button.onclick = () => { picker.value = ""; loadPhoto(sample.file, sample.description); };
        $("samples").append(button);
      }
      $("sample-block").hidden = !samples.length;
    }
  } catch (error) {
    $("status").textContent = error.message;
  }
  refresh();
}
start();
