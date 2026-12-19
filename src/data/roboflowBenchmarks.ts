// Verified Roboflow Playground & computer-vision ecosystem benchmarks (Phase 1 slices #3, #4, #5).
// Zero fabricated browser FPS numbers, zero bundled model weights, and explicit commercial licensing flags.

export type VisionTaskKey = "lift_vbt" | "jump_rsi" | "sprint";

export type ModelFamily =
  | "rf-detr"
  | "yolo"
  | "rt-detr"
  | "efficientdet"
  | "ssd-mobilenet"
  | "mediapipe-pose"
  | "movenet";

export type MetricType =
  | "coco_ap50_95"
  | "coco_mask_ap"
  | "coco_map50_95"
  | "coco_oks_map"
  | "pck_0_2";

export interface RoboflowBenchmarkModel {
  id: string;
  name: string;
  family: ModelFamily;
  cocoMapOrMetric: string;
  metricType: MetricType;
  inputSizePx: number | null;
  paramsM: number | null;
  /** Verified reference latency (ms) on the hardware stated in `latencyHardware`, or null if unverified/not published. */
  latencyMs: number | null;
  latencyHardware: string;
  browserLatencyStatus: string;
  /** Single verified primary artifact size (MB) where published; null when only a range or unverified. */
  onnxSizeMb: number | null;
  /** Exact published export/bundle footprint breakdown across precisions. */
  artifactFootprint: string;
  license: string;
  /** True only when weights are safe to self-host/bundle inside a closed-source commercial paid PWA. */
  commercialSafe: boolean;
  /** True when eligible for commercial use via Roboflow hosted Cloud APIs/Workflows (free or paid tiers). */
  hostedCommercialAllowed: boolean;
  /** True only for compact permissive Apache 2.0 models suitable for optional opt-in offline caching (never eager precache). */
  offlinePwaReady: boolean;
  bestFor: VisionTaskKey[];
  notes: string;
}

export const ROBOFLOW_BENCHMARK_MODELS: readonly RoboflowBenchmarkModel[] = [
  // --- RF-DETR Core (Apache 2.0, self-hostable) ---
  {
    id: "rf-detr-n",
    name: "RF-DETR Nano (N)",
    family: "rf-detr",
    cocoMapOrMetric: "48.4 AP50:95 (67.6 AP50)",
    metricType: "coco_ap50_95",
    inputSizePx: 384,
    paramsM: 30.5,
    latencyMs: 2.32,
    latencyHardware: "NVIDIA T4 (TensorRT FP16, BS=1)",
    browserLatencyStatus: "Unknown / unpublished for WASM & WebGPU",
    onnxSizeMb: 108,
    artifactFootprint: "FP32 108 MB · FP16 55 MB · INT8/16 35 MB · Q8 29 MB · Q8F16 31 MB · yd-q4 18–19 MB",
    license: "Apache 2.0",
    commercialSafe: true,
    hostedCommercialAllowed: true,
    offlinePwaReady: false,
    bestFor: ["lift_vbt", "sprint"],
    notes:
      "NMS-free transformer detector (DINOv2 backbone); strong custom fine-tuning target for gym plates via Roboflow Serverless API. COCO-80 has no barbell/bumper-plate class out of the box, and 30.5M params / 18–108 MB is too heavy for offline mobile precache.",
  },
  {
    id: "rf-detr-s",
    name: "RF-DETR Small (S)",
    family: "rf-detr",
    cocoMapOrMetric: "53.0 AP50:95 (72.1 AP50)",
    metricType: "coco_ap50_95",
    inputSizePx: 512,
    paramsM: 32.1,
    latencyMs: 3.52,
    latencyHardware: "NVIDIA T4 (TensorRT FP16, BS=1)",
    browserLatencyStatus: "Unknown / unpublished for WASM & WebGPU",
    onnxSizeMb: 115,
    artifactFootprint: "FP32 ~115 MB (QAI Hub ~110 MB) · FP16 ~58 MB · INT8/16 ~37 MB · Q8/Q4 ~19–33 MB",
    license: "Apache 2.0",
    commercialSafe: true,
    hostedCommercialAllowed: true,
    offlinePwaReady: false,
    bestFor: ["lift_vbt", "sprint"],
    notes:
      "Replaces deprecated RFDETRBase. Bind ONNX outputs by tensor name ('dets', 'labels'), not shape. Best used as an optional fine-tuned cloud detector.",
  },
  {
    id: "rf-detr-m",
    name: "RF-DETR Medium (M)",
    family: "rf-detr",
    cocoMapOrMetric: "54.7 AP50:95 (73.6 AP50)",
    metricType: "coco_ap50_95",
    inputSizePx: 576,
    paramsM: 33.7,
    latencyMs: 4.52,
    latencyHardware: "NVIDIA T4 (TensorRT FP16, BS=1)",
    browserLatencyStatus: "Unknown / unpublished for WASM & WebGPU",
    onnxSizeMb: null,
    artifactFootprint: "Exact standalone unverified (HF N/M/L/Seg-N range ~121–131 MB FP32, ~61–66 MB FP16, ~38–42 MB INT8, ~21–24 MB Q4)",
    license: "Apache 2.0",
    commercialSafe: true,
    hostedCommercialAllowed: true,
    offlinePwaReady: false,
    bestFor: ["lift_vbt", "sprint"],
    notes:
      "Cloud/server-oriented accuracy step-up with NMS-free output. Too large for offline PWA precache; requires custom fine-tuning to detect 450 mm bumper plates.",
  },
  {
    id: "rf-detr-l",
    name: "RF-DETR Large (L, 2026)",
    family: "rf-detr",
    cocoMapOrMetric: "56.5 AP50:95 (75.1 AP50)",
    metricType: "coco_ap50_95",
    inputSizePx: 704,
    paramsM: 33.9,
    latencyMs: 6.8,
    latencyHardware: "NVIDIA T4 (TensorRT FP16, BS=1)",
    browserLatencyStatus: "Unknown / unpublished for WASM & WebGPU",
    onnxSizeMb: 122,
    artifactFootprint: "FP32 122 MB · FP16 62 MB · INT8/16 40 MB · Q8 34 MB · Q8F16 36 MB · yd-q4 21–22 MB",
    license: "Apache 2.0",
    commercialSafe: true,
    hostedCommercialAllowed: true,
    offlinePwaReady: false,
    bestFor: ["lift_vbt"],
    notes:
      "2026 Large architecture (replaces legacy 128M RFDETRLargeDeprecated). High accuracy for optional server/cloud 1-shot plate seeding, unsuitable for offline mobile bundles.",
  },
  {
    id: "rf-detr-seg-n",
    name: "RF-DETR Seg-N",
    family: "rf-detr",
    cocoMapOrMetric: "40.1 mask AP (40.3 alt)",
    metricType: "coco_mask_ap",
    inputSizePx: 312,
    paramsM: 33.6,
    latencyMs: 3.4,
    latencyHardware: "NVIDIA T4 (TensorRT FP16, BS=1)",
    browserLatencyStatus: "Unknown / unpublished for WASM & WebGPU",
    onnxSizeMb: null,
    artifactFootprint: "Exact standalone unverified (HF Seg-N/S range ~115–124 MB FP32, ~37–39 MB INT8, ~20–22 MB light-quant)",
    license: "Apache 2.0",
    commercialSafe: true,
    hostedCommercialAllowed: true,
    offlinePwaReady: false,
    bestFor: ["jump_rsi", "lift_vbt"],
    notes:
      "Instance segmentation masks can refine feet/bar contact server-side, but no ankle/hip/toe keypoints and too large for mobile PWA precache.",
  },
  {
    id: "rf-detr-seg-s",
    name: "RF-DETR Seg-S",
    family: "rf-detr",
    cocoMapOrMetric: "42.9 / 43.0 mask AP",
    metricType: "coco_mask_ap",
    inputSizePx: 384,
    paramsM: 33.7,
    latencyMs: 4.4,
    latencyHardware: "NVIDIA T4 (TensorRT FP16, BS=1)",
    browserLatencyStatus: "Unknown / unpublished for WASM & WebGPU",
    onnxSizeMb: null,
    artifactFootprint: "Exact standalone unverified (HF Seg-N/S range ~115–124 MB FP32, ~37–39 MB INT8, ~20–22 MB light-quant)",
    license: "Apache 2.0",
    commercialSafe: true,
    hostedCommercialAllowed: true,
    offlinePwaReady: false,
    bestFor: ["jump_rsi", "lift_vbt"],
    notes:
      "Higher mask AP than Seg-N; still server-side only due to bundle size and missing browser WASM benchmarks.",
  },
  {
    id: "rf-detr-seg-m",
    name: "RF-DETR Seg-M",
    family: "rf-detr",
    cocoMapOrMetric: "44.9 mask AP",
    metricType: "coco_mask_ap",
    inputSizePx: 432,
    paramsM: 35.7,
    latencyMs: 5.9,
    latencyHardware: "NVIDIA T4 (TensorRT FP16, BS=1)",
    browserLatencyStatus: "Unknown / unpublished for WASM & WebGPU",
    onnxSizeMb: null,
    artifactFootprint: "ONNX footprint unknown / unpublished",
    license: "Apache 2.0",
    commercialSafe: true,
    hostedCommercialAllowed: true,
    offlinePwaReady: false,
    bestFor: ["jump_rsi"],
    notes:
      "Mid-tier Apache 2.0 segmentation model (Seg-L: 46.4 mask AP, 8.8 ms; Seg-XL: 48.5, 13.5 ms; Seg-2XL: 49.7, 21.8 ms on T4). Cloud/server use only.",
  },
  {
    id: "rf-detr-seg-l",
    name: "RF-DETR Seg-L",
    family: "rf-detr",
    cocoMapOrMetric: "46.4 mask AP",
    metricType: "coco_mask_ap",
    inputSizePx: 504,
    paramsM: 36.2,
    latencyMs: 8.8,
    latencyHardware: "NVIDIA T4 (TensorRT FP16, BS=1)",
    browserLatencyStatus: "Unknown / unpublished for WASM & WebGPU",
    onnxSizeMb: null,
    artifactFootprint: "ONNX footprint unknown / unpublished",
    license: "Apache 2.0",
    commercialSafe: true,
    hostedCommercialAllowed: true,
    offlinePwaReady: false,
    bestFor: ["jump_rsi"],
    notes:
      "Server-grade Apache 2.0 segmentation option for offline post-processing servers if ever needed; too heavy for browser mobile PWA.",
  },

  // --- RF-DETR+ Nano Edge Variants (PML 1.0 Restricted!) ---
  {
    id: "rf-detr-atto",
    name: "RF-DETR Atto (rfdetr[plus])",
    family: "rf-detr",
    cocoMapOrMetric: "30.7 FP32 / 30.4 INT8 AP",
    metricType: "coco_ap50_95",
    inputSizePx: 380,
    paramsM: 7.4,
    latencyMs: 1.0,
    latencyHardware: "NVIDIA T4 TRT FP16 (~12.5 ms AMD EPYC 4-core CPU)",
    browserLatencyStatus: "Unknown / unpublished for browser WASM/WebGPU",
    onnxSizeMb: 7.1,
    artifactFootprint: "Compact CPU ONNX (export_cpu_onnx()) ~7.1 MB",
    license: "PML 1.0 (Roboflow Enterprise required for self-hosting)",
    commercialSafe: false,
    hostedCommercialAllowed: true,
    offlinePwaReady: false,
    bestFor: ["lift_vbt", "sprint"],
    notes:
      "RESTRICTED (PML 1.0): Do NOT self-host or bundle Atto ONNX in a paid closed-source PWA without a Roboflow Enterprise license. Free commercial use applies only via Roboflow hosted platform.",
  },
  {
    id: "rf-detr-femto",
    name: "RF-DETR Femto (rfdetr[plus])",
    family: "rf-detr",
    cocoMapOrMetric: "37.6 FP32 / 37.4 INT8 AP",
    metricType: "coco_ap50_95",
    inputSizePx: 384,
    paramsM: 7.9,
    latencyMs: 1.4,
    latencyHardware: "NVIDIA T4 TRT FP16 (~21.2 ms AMD EPYC 4-core CPU)",
    browserLatencyStatus: "Unknown / unpublished for browser WASM/WebGPU",
    onnxSizeMb: 11.8,
    artifactFootprint: "Compact CPU ONNX ~11.8 MB",
    license: "PML 1.0 (Roboflow Enterprise required for self-hosting)",
    commercialSafe: false,
    hostedCommercialAllowed: true,
    offlinePwaReady: false,
    bestFor: ["lift_vbt", "sprint"],
    notes:
      "RESTRICTED (PML 1.0): Commercial use allowed via Roboflow hosted platform only unless holding Enterprise licensing. Never bundle in FA Zone client assets.",
  },
  {
    id: "rf-detr-pico",
    name: "RF-DETR Pico (rfdetr[plus])",
    family: "rf-detr",
    cocoMapOrMetric: "41.7 FP32 / 41.0 INT8 AP",
    metricType: "coco_ap50_95",
    inputSizePx: 560,
    paramsM: 8.4,
    latencyMs: 1.7,
    latencyHardware: "NVIDIA T4 TRT FP16 (~28.6 ms AMD EPYC 4-core CPU)",
    browserLatencyStatus: "Unknown / unpublished for browser WASM/WebGPU",
    onnxSizeMb: 13.1,
    artifactFootprint: "Compact CPU ONNX ~13.1 MB",
    license: "PML 1.0 (Roboflow Enterprise required for self-hosting)",
    commercialSafe: false,
    hostedCommercialAllowed: true,
    offlinePwaReady: false,
    bestFor: ["lift_vbt", "sprint"],
    notes:
      "RESTRICTED (PML 1.0): Strong accuracy per MB, but cannot be self-hosted/bundled commercially without Roboflow Enterprise license.",
  },

  // --- YOLO Family (AGPL-3.0 / Non-commercial weights — DO NOT BUNDLE) ---
  {
    id: "yolo11n",
    name: "YOLO11n",
    family: "yolo",
    cocoMapOrMetric: "39.5% mAP50–95",
    metricType: "coco_map50_95",
    inputSizePx: 640,
    paramsM: 2.6,
    latencyMs: 1.5,
    latencyHardware: "NVIDIA T4 TRT FP16 (56.1 ms legacy CPU ONNX FP32)",
    browserLatencyStatus: "Unknown / unpublished official cross-device table",
    onnxSizeMb: null,
    artifactFootprint: "FP32 ONNX ~10.2–11 MB (FP16 ≈ ~50% smaller)",
    license: "AGPL-3.0",
    commercialSafe: false,
    hostedCommercialAllowed: true,
    offlinePwaReady: false,
    bestFor: ["lift_vbt", "sprint"],
    notes:
      "BLOCKED for closed-source client bundling: AGPL-3.0 applies even after exporting .pt to .onnx. Technically best YOLO CNN balance if run via user-supplied Roboflow Cloud API key.",
  },
  {
    id: "yolo11s",
    name: "YOLO11s",
    family: "yolo",
    cocoMapOrMetric: "47.0% mAP50–95",
    metricType: "coco_map50_95",
    inputSizePx: 640,
    paramsM: 9.4,
    latencyMs: 2.5,
    latencyHardware: "NVIDIA T4 TRT FP16 (90.0 ms legacy CPU ONNX FP32)",
    browserLatencyStatus: "Unknown / unpublished official cross-device table",
    onnxSizeMb: 38,
    artifactFootprint: "FP32 ONNX ~38 MB",
    license: "AGPL-3.0",
    commercialSafe: false,
    hostedCommercialAllowed: true,
    offlinePwaReady: false,
    bestFor: ["lift_vbt", "sprint"],
    notes:
      "BLOCKED for client bundling (AGPL-3.0). Usable commercially via Roboflow hosted Serverless API / Workflows with a user-supplied key.",
  },
  {
    id: "yolo11m",
    name: "YOLO11m",
    family: "yolo",
    cocoMapOrMetric: "51.5% mAP50–95",
    metricType: "coco_map50_95",
    inputSizePx: 640,
    paramsM: 20.1,
    latencyMs: 4.7,
    latencyHardware: "NVIDIA T4 TRT FP16 (183.2 ms legacy CPU ONNX FP32)",
    browserLatencyStatus: "Unknown / unpublished (too heavy for mobile WASM)",
    onnxSizeMb: null,
    artifactFootprint: "FP32 ONNX ~80–81 MB",
    license: "AGPL-3.0",
    commercialSafe: false,
    hostedCommercialAllowed: true,
    offlinePwaReady: false,
    bestFor: ["lift_vbt"],
    notes:
      "BLOCKED for client bundling (AGPL-3.0) and ~80 MB FP32 is far too heavy for offline mobile PWAs.",
  },
  {
    id: "yolov12n",
    name: "YOLOv12n",
    family: "yolo",
    cocoMapOrMetric: "40.6% mAP50–95",
    metricType: "coco_map50_95",
    inputSizePx: 640,
    paramsM: 2.6,
    latencyMs: 1.64,
    latencyHardware: "NVIDIA T4 TRT FP16 (CPU ONNX slower warning)",
    browserLatencyStatus: "Unknown / unpublished (attention blocks hurt CPU/WASM)",
    onnxSizeMb: null,
    artifactFootprint: "FP32 ONNX ~10.6–11 MB",
    license: "AGPL-3.0",
    commercialSafe: false,
    hostedCommercialAllowed: true,
    offlinePwaReady: false,
    bestFor: ["lift_vbt"],
    notes:
      "BLOCKED for client bundling (AGPL-3.0). Area Attention / FlashAttention blocks degrade CPU/WASM throughput; Ultralytics recommends YOLO11 for production.",
  },
  {
    id: "yolov12s",
    name: "YOLOv12s",
    family: "yolo",
    cocoMapOrMetric: "48.0% mAP50–95",
    metricType: "coco_map50_95",
    inputSizePx: 640,
    paramsM: 9.3,
    latencyMs: 2.61,
    latencyHardware: "NVIDIA T4 TRT FP16 (CPU ONNX slower warning)",
    browserLatencyStatus: "Unknown / unpublished (attention blocks hurt CPU/WASM)",
    onnxSizeMb: null,
    artifactFootprint: "FP32 ONNX ~35.6–36.5 MB",
    license: "AGPL-3.0",
    commercialSafe: false,
    hostedCommercialAllowed: true,
    offlinePwaReady: false,
    bestFor: ["lift_vbt"],
    notes:
      "BLOCKED for client bundling (AGPL-3.0) and unsuitable for mobile WASM due to attention overhead.",
  },
  {
    id: "yolov8n",
    name: "YOLOv8n",
    family: "yolo",
    cocoMapOrMetric: "37.3% mAP50–95",
    metricType: "coco_map50_95",
    inputSizePx: 640,
    paramsM: 3.2,
    latencyMs: 1.47,
    latencyHardware: "NVIDIA T4 TRT FP16 (80.4 ms legacy CPU ONNX FP32)",
    browserLatencyStatus: "Unknown / unpublished official cross-device table",
    onnxSizeMb: null,
    artifactFootprint: "FP32 ONNX ~12–13 MB",
    license: "AGPL-3.0",
    commercialSafe: false,
    hostedCommercialAllowed: true,
    offlinePwaReady: false,
    bestFor: ["lift_vbt", "sprint"],
    notes:
      "BLOCKED for client bundling (AGPL-3.0). Superseded by YOLO11n on both accuracy and CPU speed; hosted Roboflow Cloud remains commercially allowed.",
  },
  {
    id: "yolov8s",
    name: "YOLOv8s",
    family: "yolo",
    cocoMapOrMetric: "44.9% mAP50–95",
    metricType: "coco_map50_95",
    inputSizePx: 640,
    paramsM: 11.2,
    latencyMs: 2.66,
    latencyHardware: "NVIDIA T4 TRT FP16 (128.4 ms legacy CPU ONNX FP32)",
    browserLatencyStatus: "Unknown / unpublished official cross-device table",
    onnxSizeMb: null,
    artifactFootprint: "FP32 ONNX ~44–45 MB",
    license: "AGPL-3.0",
    commercialSafe: false,
    hostedCommercialAllowed: true,
    offlinePwaReady: false,
    bestFor: ["lift_vbt", "sprint"],
    notes:
      "BLOCKED for client bundling (AGPL-3.0) and ~44–45 MB FP32 ONNX footprint.",
  },
  {
    id: "yolov10n",
    name: "YOLOv10n",
    family: "yolo",
    cocoMapOrMetric: "38.5% e2e (39.5% w/ NMS) mAP50–95",
    metricType: "coco_map50_95",
    inputSizePx: 640,
    paramsM: 2.3,
    latencyMs: 1.84,
    latencyHardware: "NVIDIA T4 TRT FP16 e2e (1.79 ms fwd; 9.08 ms EPYC 9655 CPU doc)",
    browserLatencyStatus: "Unknown / unpublished official cross-device table",
    onnxSizeMb: 9.4,
    artifactFootprint: "FP32 ONNX ~9.4 MB",
    license: "AGPL-3.0",
    commercialSafe: false,
    hostedCommercialAllowed: true,
    offlinePwaReady: false,
    bestFor: ["lift_vbt", "sprint"],
    notes:
      "BLOCKED for client bundling (AGPL-3.0). Smallest YOLO params (2.3M) with NMS-free end-to-end output; usable via Roboflow hosted Cloud APIs only.",
  },
  {
    id: "yolo-nas-s",
    name: "YOLO-NAS-S",
    family: "yolo",
    cocoMapOrMetric: "47.50% FP16 / 47.03% INT8 mAP50–95",
    metricType: "coco_map50_95",
    inputSizePx: 640,
    paramsM: 19.0,
    latencyMs: 3.21,
    latencyHardware: "NVIDIA T4 TRT FP16 (2.36 ms INT8)",
    browserLatencyStatus: "Unknown / unpublished",
    onnxSizeMb: null,
    artifactFootprint: "FP32 ONNX ~70–76 MB (INT8 ~18–20 MB)",
    license: "Apache 2.0 code / Non-commercial weights (LICENSE.YOLONAS.md)",
    commercialSafe: false,
    hostedCommercialAllowed: true,
    offlinePwaReady: false,
    bestFor: ["lift_vbt"],
    notes:
      "BLOCKED: Official pre-trained weights are non-commercial research only, and SuperGradients maintenance stalled after NVIDIA's Deci acquisition (May 2024). Also too heavy (~70–76 MB FP32) for offline PWA precache.",
  },

  // --- RT-DETR (Apache 2.0 upstream Baidu; bbox-only, cloud/server) ---
  {
    id: "rt-detr-r18",
    name: "RT-DETR-R18",
    family: "rt-detr",
    cocoMapOrMetric: "46.5% AP (63.8% AP50; 49.2% w/ Obj365)",
    metricType: "coco_ap50_95",
    inputSizePx: 640,
    paramsM: 20.0,
    latencyMs: 4.61,
    latencyHardware: "NVIDIA T4 TRT FP16 (217 FPS published; ms derived as 1000/217)",
    browserLatencyStatus: "Unknown / not officially benchmarked",
    onnxSizeMb: null,
    artifactFootprint: "FP32 ONNX ~75–90 MB (~40–50 MB FP16, ~20–25 MB INT8 est.)",
    license: "Apache 2.0 (upstream Baidu; do NOT bundle via Ultralytics AGPL wrapper)",
    commercialSafe: true,
    hostedCommercialAllowed: true,
    offlinePwaReady: false,
    bestFor: ["lift_vbt"],
    notes:
      "Bounding-box only (no heel/toe/joint keypoints — unsuitable for jump/RSI or sprint GCT). Reserve for optional cloud/server inference.",
  },
  {
    id: "rt-detr-r50",
    name: "RT-DETR-R50",
    family: "rt-detr",
    cocoMapOrMetric: "53.1% AP (55.3% w/ Obj365)",
    metricType: "coco_ap50_95",
    inputSizePx: 640,
    paramsM: 42.0,
    latencyMs: 9.26,
    latencyHardware: "NVIDIA T4 TRT FP16 (108 FPS published; ms derived as 1000/108)",
    browserLatencyStatus: "Unknown / not officially benchmarked",
    onnxSizeMb: null,
    artifactFootprint: "FP32 ONNX ~160–180 MB (~45 MB q8 web)",
    license: "Apache 2.0 (upstream Baidu; do NOT bundle via Ultralytics AGPL wrapper)",
    commercialSafe: true,
    hostedCommercialAllowed: true,
    offlinePwaReady: false,
    bestFor: ["lift_vbt"],
    notes:
      "Server/cloud-only Apache 2.0 detector; bbox-only and far too large for mobile PWA offline caching.",
  },

  // --- Lightweight Apache 2.0 Edge Detectors (bbox-only) ---
  {
    id: "efficientdet-lite0",
    name: "EfficientDet-Lite0",
    family: "efficientdet",
    cocoMapOrMetric: "25.69%–26.10% mAP (COCO)",
    metricType: "coco_map50_95",
    inputSizePx: 320,
    paramsM: null,
    latencyMs: 37,
    latencyHardware: "Pixel 4 CPU 4T (Pixel 6 MediaPipe: 29.31 ms INT8 CPU / 27.97 ms FP16 GPU)",
    browserLatencyStatus: "Unknown / unpublished for browser WASM",
    onnxSizeMb: 4.4,
    artifactFootprint: "INT8 TFLite ~4.4–4.6 MB (~13.8 MB FP32)",
    license: "Apache 2.0",
    commercialSafe: true,
    hostedCommercialAllowed: true,
    offlinePwaReady: true,
    bestFor: ["sprint"],
    notes:
      "Compact Apache 2.0 bbox detector viable only for coarse sprint-gate boxes (inferior to hip keypoints or zero-dep Canvas2D tripwire). Unsuitable for Jump/RSI or GCT (no ankle/heel/toe).",
  },
  {
    id: "efficientdet-lite2",
    name: "EfficientDet-Lite2",
    family: "efficientdet",
    cocoMapOrMetric: "33.97%–34.69% mAP (COCO)",
    metricType: "coco_map50_95",
    inputSizePx: 448,
    paramsM: null,
    latencyMs: 69,
    latencyHardware: "Pixel 4 CPU 4T",
    browserLatencyStatus: "Unknown / unpublished for browser WASM",
    onnxSizeMb: 7.2,
    artifactFootprint: "INT8 TFLite ~7.2 MB",
    license: "Apache 2.0",
    commercialSafe: true,
    hostedCommercialAllowed: true,
    offlinePwaReady: true,
    bestFor: ["sprint"],
    notes:
      "Bbox-only Apache 2.0 detector; ~69 ms on Pixel 4 CPU makes it slower than Canvas2D tripwire and unsuitable for jump/GCT kinematics.",
  },
  {
    id: "ssd-mobilenet-v2-lite",
    name: "SSD MobileNet v2 (lite_mobilenet_v2)",
    family: "ssd-mobilenet",
    cocoMapOrMetric: "~22%–24% mAP (COCO)",
    metricType: "coco_map50_95",
    inputSizePx: 320,
    paramsM: null,
    latencyMs: null,
    latencyHardware: "Browser WebGL community range ~15–30 FPS (no official single-device table)",
    browserLatencyStatus: "Community estimate ~15–30 FPS WebGL (25–45+ desktop GPU)",
    onnxSizeMb: 18.6,
    artifactFootprint: "TF.js shards ~18.6 MB (TFLite INT8 ~4–7 MB)",
    license: "Apache 2.0",
    commercialSafe: true,
    hostedCommercialAllowed: true,
    offlinePwaReady: false,
    bestFor: ["sprint"],
    notes:
      "Low COCO mAP (~22–24%), bbox-only (no joints/feet), and pulls in TF.js runtime + ~18.6 MB shard payload. Avoid as primary kinematics model.",
  },

  // --- Pose / Keypoint Models (Apache 2.0) ---
  {
    id: "mediapipe-pose-lite",
    name: "MediaPipe Pose Landmarker Lite",
    family: "mediapipe-pose",
    cocoMapOrMetric: "PCK@0.2: 90.2% Yoga / 92.5% Dance / 93.5% HIIT",
    metricType: "pck_0_2",
    inputSizePx: 256,
    paramsM: null,
    latencyMs: 22.7,
    latencyHardware: "Pixel 3 CPU XNNPACK (~44 FPS published; GPU ~49 FPS; mid-range ~20–31 ms)",
    browserLatencyStatus: "Approx. 20–31 ms (30–50+ FPS GPU/WASM on mid-range mobile)",
    onnxSizeMb: 5.78,
    artifactFootprint: "FP16 .task bundle ~5.78 MB (5,777,746 B) + WASM runtime ~13.99 MB (~2.5–3 MB gzip)",
    license: "Apache 2.0",
    commercialSafe: true,
    hostedCommercialAllowed: true,
    offlinePwaReady: true,
    bestFor: ["jump_rsi", "sprint"],
    notes:
      "BEST live framing / low-end pose pick (33 2D/3D landmarks including heel 29/30 and toe/foot_index 31/32). Store in isolated 'fazone-ml-v1' opt-in Cache API bucket — NEVER precache in sw.js; requires CSP 'wasm-unsafe-eval' + blob workers if enabled.",
  },
  {
    id: "mediapipe-pose-full",
    name: "MediaPipe Pose Landmarker Full",
    family: "mediapipe-pose",
    cocoMapOrMetric: "PCK@0.2: 95.5% Yoga / 96.3% Dance / 95.7% HIIT",
    metricType: "pck_0_2",
    inputSizePx: 256,
    paramsM: null,
    latencyMs: 25,
    latencyHardware: "Pixel 3 GPU (~40 FPS; CPU ~18 FPS; mid-range mobile ~25–33 ms)",
    browserLatencyStatus: "Approx. 25–33 ms (~30 FPS mid-range mobile)",
    onnxSizeMb: 9.4,
    artifactFootprint: "FP16 .task bundle ~9.40 MB (9,398,198 B) + WASM runtime ~13.99 MB (~2.5–3 MB gzip)",
    license: "Apache 2.0",
    commercialSafe: true,
    hostedCommercialAllowed: true,
    offlinePwaReady: true,
    bestFor: ["jump_rsi", "sprint"],
    notes:
      "TOP recommended Tier 1 pose pack for recorded-video frame-by-frame Jump/RSI, L/R asymmetry, and sprint analysis (only model family here with heel 29/30 + toe 31/32). For sprint GCT (<150 ms) and DJ RSI, record at >=120 fps; 30–60 fps introduces ±16.7–33.3 ms edge quantization.",
  },
  {
    id: "movenet-lightning",
    name: "MoveNet Lightning",
    family: "movenet",
    cocoMapOrMetric: "COCO OKS mAP: 57.4% INT8 / 63.0% FP16",
    metricType: "coco_oks_map",
    inputSizePx: 192,
    paramsM: null,
    latencyMs: 28,
    latencyHardware: "Pixel 5 TFLite INT8 GPU (52 ms CPU; FP16 25 ms GPU / 60 ms CPU)",
    browserLatencyStatus: "TF.js WebGL/WebGPU 30+ FPS (50–100+ desktop)",
    onnxSizeMb: 4.8,
    artifactFootprint: "TFLite INT8 ~2.9 MB / FP16 ~4.8 MB",
    license: "Apache 2.0",
    commercialSafe: true,
    hostedCommercialAllowed: true,
    offlinePwaReady: true,
    bestFor: ["sprint"],
    notes:
      "17 keypoints only — stops at ankles (15/16) with NO heel/toe landmarks, which degrades jump takeoff/landing and sprint GCT precision while requiring TF.js. Good only for live hip-midpoint gate crossing.",
  },
  {
    id: "movenet-thunder",
    name: "MoveNet Thunder",
    family: "movenet",
    cocoMapOrMetric: "COCO OKS mAP: 68.9% INT8 / 72.0% FP16",
    metricType: "coco_oks_map",
    inputSizePx: 256,
    paramsM: null,
    latencyMs: 52,
    latencyHardware: "Pixel 5 TFLite INT8 GPU (100 ms CPU; FP16 45 ms GPU / 155 ms CPU)",
    browserLatencyStatus: "TF.js WebGL/WebGPU 30+ FPS",
    onnxSizeMb: 12.6,
    artifactFootprint: "TFLite INT8 ~7.1 MB / FP16 ~12.6 MB",
    license: "Apache 2.0",
    commercialSafe: true,
    hostedCommercialAllowed: true,
    offlinePwaReady: true,
    bestFor: ["sprint"],
    notes:
      "Higher keypoint accuracy than Lightning, but still lacks heel/toe landmarks (17 kps only) and adds TF.js weight. MediaPipe Pose Full/Lite is preferred for jump/RSI and sprint footstrike.",
  },
] as const;

export interface RecommendedStackTier {
  tier: "tier_0" | "tier_1" | "tier_2";
  label: string;
  bundleImpact: string;
  offlineSupport: string;
  cspImpact: string;
  models: string[];
  role: string;
}

export interface RecommendedStackSummary {
  headline: string;
  rationale: string;
  tiers: readonly RecommendedStackTier[];
  licensingGuardrails: readonly string[];
  captureCaveats: readonly string[];
}

export const RECOMMENDED_STACK_SUMMARY: RecommendedStackSummary = {
  headline:
    "Tier 0 Zero-Dep Canvas2D (offline default) + MediaPipe Pose Full/Lite guidance (future opt-in) + optional BYO Roboflow Serverless key (1-shot seed)",
  rationale:
    "FA Zone is a commercial offline-first PWA currently at 4.28 MB dist / zero ML dependencies under strict CSP (no 'wasm-unsafe-eval', no blob workers, no COOP/COEP). Bundling AGPL-3.0 YOLO ONNX weights or PML 1.0 RF-DETR+ edge weights violates licensing for a closed-source paid app, and COCO-80 lacks barbell/bumper-plate classes anyway. Defaulting to pure TypeScript Canvas2D keeps cold-start offline capture instant with 0 MB overhead, while documenting MediaPipe Pose Landmarker Full/Lite (Apache 2.0, heel+toe landmarks) as the future opt-in Tier 1 pack and optional user-supplied Roboflow Serverless (rf_ publishable key) as a 1-shot plate/athlete auto-seeder.",
  tiers: [
    {
      tier: "tier_0",
      label: "Tier 0 — Zero-Dep Canvas2D (Default, Always-On)",
      bundleImpact: "0 MB deps / 0 MB WASM / 0 MB weights",
      offlineSupport: "Yes — day 1, cold start, no download required",
      cspImpact: "None — works under strict self-only CSP and without COOP/COEP",
      models: ["canvas2d-plate-tracker-v1", "canvas2d-jump-silhouette-v1", "canvas2d-sprint-gate-v1"],
      role: "Default offline tracker for 450 mm bumper-plate VBT, vertical jump / RSI motion & floor-plane events, and virtual dual-gate sprint timing.",
    },
    {
      tier: "tier_1",
      label: "Tier 1 — MediaPipe Pose Landmarker (Opt-In Future Pack)",
      bundleImpact: "Lite ~5.78 MB / Full ~9.40 MB (.task FP16) + ~13.99 MB WASM (~2.5–3 MB gzip)",
      offlineSupport: "Yes after opt-in download into isolated 'fazone-ml-v1' cache (excluded from sw.js PRECACHE_URLS)",
      cspImpact: "Requires CSP 'wasm-unsafe-eval' and worker-src 'self' blob: if enabled in a later phase",
      models: ["mediapipe-pose-full", "mediapipe-pose-lite"],
      role: "Recommended ML upgrade for recorded-video frame-by-frame Jump/RSI, L/R asymmetry, and sprint mechanics — the only evaluated model family with heel (29/30) and toe/foot_index (31/32) landmarks under Apache 2.0.",
    },
    {
      tier: "tier_2",
      label: "Tier 2 — Optional User-Supplied Roboflow Serverless Key",
      bundleImpact: "0 MB client bundle (REST POST to https://serverless.roboflow.com)",
      offlineSupport: "Online only (1-shot seed, 4 s timeout, instant Tier 0 fallback when offline/401/timeout)",
      cspImpact: "Requires connect-src allowlist for https://serverless.roboflow.com (detect.roboflow.com is deprecated)",
      models: ["rf-detr-n", "rf-detr-s", "Custom fine-tuned gym plate/barbell model ID"],
      role: "Optional 1-shot auto-seed (max 1 call per clip, never per-frame 60 fps loop) using the athlete's own rf_ Publishable Key stored locally in browser localStorage only.",
    },
  ],
  licensingGuardrails: [
    "Never bundle YOLOv8/v10/v11/v12 ONNX weights in client assets — Ultralytics treats exported ONNX weights as AGPL-3.0 copyleft.",
    "Never self-host or bundle RF-DETR Atto/Femto/Pico (rfdetr[plus]) — restricted under PML 1.0 unless holding Roboflow Enterprise.",
    "Never bundle YOLO-NAS-S pre-trained weights — non-commercial research license (LICENSE.YOLONAS.md).",
    "Never commit or bundle any FA Zone Roboflow API key in source code or VITE_* env vars; accept only user-supplied rf_ Publishable Keys locally.",
    "Note: Running RF-DETR, YOLO, or custom fine-tuned detectors via Roboflow hosted Cloud APIs includes commercial use on Roboflow tiers, subject to user-owned key/credits (10 free credits/mo).",
  ],
  captureCaveats: [
    "30 fps (±33.3 ms/edge) and 60 fps (±16.7 ms/edge) cannot reliably measure 80–135 ms sprint GCT or sub-250 ms Drop Jump GCT — record at >=120–240 fps for high-confidence GCT.",
    "Keep camera perpendicular and level to the lift plate plane (for 450 mm scale calibration) or 10–15+ m back perpendicular to the sprint lane midpoint to minimize parallax.",
    "Note PCK@0.2 (MediaPipe) and COCO OKS mAP (MoveNet) are different benchmark scales and must not be compared directly as identical numbers.",
  ],
};

export function getBenchmarksForTask(task: VisionTaskKey): RoboflowBenchmarkModel[] {
  return ROBOFLOW_BENCHMARK_MODELS.filter((model) => model.bestFor.includes(task));
}

export function getCommercialSafeBenchmarks(): RoboflowBenchmarkModel[] {
  return ROBOFLOW_BENCHMARK_MODELS.filter((model) => model.commercialSafe);
}

export function getBenchmarkById(id: string): RoboflowBenchmarkModel | undefined {
  return ROBOFLOW_BENCHMARK_MODELS.find((model) => model.id === id);
}
