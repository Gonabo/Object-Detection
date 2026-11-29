# Bat, ball and eraser detector

A Node.js website that detects a **baseball bat**, a **volleyball** and an **eraser** in a photo. Three separately trained YOLO11n models (exported to ONNX) run in the browser with ONNX Runtime Web. Each result shows the bounding box, the class label and the confidence score.

## How it works
- `api/models.js` is a Node.js function (`GET /api/models`) that returns the model list from `models.json`.
- `public/detector.js` letterboxes the photo to 320 x 320, runs the ONNX model, decodes the boxes and applies non-maximum suppression.
- `public/app.js` and `public/index.html` provide the upload page, the detector tabs, the confidence slider and the results list.
- `server-local.js` serves the site on your computer. On Vercel, `public/` is served as static files and `api/models.js` runs as a function.

## Folder layout
```
api/models.js
public/
  index.html  style.css  app.js  detector.js  credits.html  samples.json
  models/     baseball-bat.onnx  volleyball.onnx  eraser.onnx   <- add these
  vendor/     ONNX Runtime Web files
models.json
package.json
server-local.js
vercel.json
```

## Run locally (Node.js 24)
```
npm start
```
Open http://localhost:3000. Check http://localhost:3000/api/models to see the model list.

## Add your trained models
1. Run the Colab notebook `train_three_detectors.ipynb`. It trains the three detectors and creates `baseball-bat.onnx`, `volleyball.onnx`, `eraser.onnx` and `models.json`.
2. Put the three `.onnx` files in `public/models/` and replace `models.json` in the project root.
3. Restart `npm start`.

## Deploy on Vercel
Upload the contents of this folder to a GitHub repository, then import it in Vercel with these settings: Framework Preset **Other**, Root Directory `./`, Output Directory `public`, no build command, no environment variables. After the deployment is Ready, open `/api/models` on the live URL and test a photo.

## Licenses
Models are trained with Ultralytics YOLO11 (AGPL-3.0). Browser inference uses ONNX Runtime Web 1.22.0 (MIT).
