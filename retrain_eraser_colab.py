# ===== Colab: retrain ONLY the eraser detector (paste each block in its own cell) =====
# Why it failed: the app ran the eraser at 320x320, where a small eraser is only a few pixels.
# Fix: more varied photos + train/export at 640.

# --- Cell 1: install + dataset (use your existing dataset path / Roboflow download) ---
!pip -q install ultralytics
from ultralytics import YOLO
# DATA = "/content/eraser-dataset/data.yaml"   # <- your data.yaml (1 class: eraser)

# --- Cell 2: train (start from your earlier weights if you have them, else yolo11n.pt) ---
model = YOLO("yolo11n.pt")          # or YOLO("/content/runs/detect/train/weights/best.pt")
model.train(
    data=DATA, imgsz=640, epochs=120, batch=16, patience=30,
    degrees=10, scale=0.6, fliplr=0.5, mosaic=1.0, mixup=0.1,
    hsv_h=0.02, hsv_s=0.6, hsv_v=0.4, close_mosaic=15,
)

# --- Cell 3: check quality BEFORE exporting. Want mAP50 > 0.7 and recall > 0.7 ---
best = YOLO(model.trainer.best)
m = best.val(data=DATA, imgsz=640)
print("mAP50:", m.box.map50, " recall:", m.box.mr, " precision:", m.box.mp)

# --- Cell 4: export at 640 (static shape, same as the website expects) ---
best.export(format="onnx", imgsz=640, opset=12, simplify=True, dynamic=False)
# Download best.onnx -> rename to eraser.onnx -> put in public/models/
# Then in models.json set the eraser entry: "size": 640
