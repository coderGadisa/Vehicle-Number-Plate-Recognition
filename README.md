# Vehicle Number Plate Detection and Recognition System

> **BSc Computer Science Final-Year Project**<br>
> Design and Implementation of a Vehicle Number Plate Detection and Recognition System for Intelligent Transportation

[![Python](https://img.shields.io/badge/Python-3.14-blue)](https://www.python.org/)
[![Node](https://img.shields.io/badge/Node.js-18%2B-green)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-18-61dafb)](https://react.dev/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.168-009688)](https://fastapi.tiangolo.com/)
[![YOLOv8](https://img.shields.io/badge/YOLOv8n-fine--tuned-orange)](https://docs.ultralytics.com/)

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Key Features](#2-key-features)
3. [Screenshots](#3-screenshots)
4. [Technology Stack](#4-technology-stack)
5. [System Architecture](#5-system-architecture)
6. [Project Structure](#6-project-structure)
7. [Prerequisites](#7-prerequisites)
8. [Setup and Installation](#8-setup-and-installation)
9. [Required Model Files](#9-required-model-files)
10. [Environment Configuration](#10-environment-configuration)
11. [Starting the Application](#11-starting-the-application)
12. [Application Pages](#12-application-pages)
13. [API Reference](#13-api-reference)
14. [Testing the Application](#14-testing-the-application)
15. [Troubleshooting](#15-troubleshooting)
16. [Academic Limitations and Disclaimer](#16-academic-limitations-and-disclaimer)
17. [Future Improvements](#17-future-improvements)
18. [Author](#18-author)

---

## 1. Project Overview

This system detects and reads Ethiopian-style vehicle number plates from still images and live camera feeds. It is built as a full-stack web application across three communicating services: a React frontend, a Node.js/Express API gateway, and a Python/FastAPI AI inference service.

The detector is a YOLOv8n model fine-tuned on a combination of synthetic Ethiopian plates and real-world Open Images data. Recognition uses EasyOCR with custom post-processing supporting Ethiopian standard plates (`AA 00000`), Ethiopian diplomatic plates (`CD 1234`), and generic international alphanumeric formats.

> **Dataset disclaimer:** The initial training dataset consists entirely of computer-generated synthetic plates. Evaluation metrics on this dataset reflect synthetic-benchmark performance and **cannot** be used to claim real-world recognition accuracy. See [Section 16](#16-academic-limitations-and-disclaimer) for the full disclaimer.

---

## 2. Key Features

| Feature | Description |
|---------|-------------|
| **Image Upload** | Upload a JPEG or PNG and receive instant plate detection and OCR |
| **Live Camera** | Use your device camera for automatic real-time plate detection (no button press needed after start) |
| **Multi-Format Support** | Recognises Ethiopian standard (`AA 00000`), diplomatic (`CD 1234`), and generic international plates |
| **Detection History** | All detections are persisted in a local SQLite database with search, filter, sort, and pagination |
| **Vehicle Registry** | Register, search, update, and delete vehicle records linked to plate numbers |
| **Dashboard** | Live session statistics, system health indicators, and recent activity |
| **Dark-Navy UI** | Professional responsive dark-theme interface with sidebar navigation |
| **CPU-only inference** | No GPU or CUDA installation required |
| **Security** | Helmet headers, CORS allowlist, rate limiting (60 req/min on detect endpoints) |

---

## 3. Screenshots

### Live Camera Detection (physical plate test)

The screenshot below was taken during a physical camera test. A real Ethiopian-style plate showing **AA 12345** was held in front of a laptop camera. The system correctly detected the plate, filtered out the decorative "ETHIOPIA" header text, and recognised the registration number.

![Live camera detection showing AA 12345 recognized at 97.9% OCR confidence](docs/phase14_camera_success.png)

| Metric | Value |
|--------|-------|
| Recognized text | AA 12345 |
| Detection confidence | 79.9% |
| OCR confidence | 97.9% |
| Total processing time | 254.6 ms |

> This image was captured using a printed or on-screen test plate. No real vehicle registration data is included.

### Synthetic Dataset Sample

The dataset was generated entirely in software. Each image is a 640×640 px scene with a randomly positioned, rotated, and lit plate.

![Synthetic dataset contact sheet](docs/phase4a_contact_sheet.png)

---

## 4. Technology Stack

| Layer | Technology | Version | Purpose |
|-------|-----------|---------|---------|
| Frontend | React | 18.3.1 | UI framework |
| Frontend | Vite | 5.4.2 | Build tool and dev server |
| Frontend | React Router | 7.18.8 | Client-side routing |
| Frontend | Axios | 1.6.0 | HTTP requests |
| Frontend | Lucide React | 1.96.0 | Icons |
| API Gateway | Node.js | ≥ 18 | JavaScript runtime |
| API Gateway | Express | 4.19.0 | HTTP framework |
| API Gateway | better-sqlite3 | 13.2.0 | SQLite database driver |
| API Gateway | Helmet | 9.0.0 | HTTP security headers |
| API Gateway | Multer | 1.4.5 | File upload handling |
| AI Service | Python | 3.14.x | Runtime |
| AI Service | FastAPI | 0.168.4 | Async REST framework |
| AI Service | Uvicorn | 0.58.0 | ASGI server |
| AI Service | YOLOv8n | Ultralytics 8.4.255 | Plate detection |
| AI Service | EasyOCR | 1.7.2 | Plate text recognition |
| AI Service | PyTorch | 2.16.0 (CPU) | Deep learning runtime |
| AI Service | OpenCV headless | 5.1.0.95 | Image processing |
| Database | SQLite | (via better-sqlite3) | Detection history + vehicle registry |

---

## 5. System Architecture

The application consists of three independent services that communicate over HTTP. All three must be running for full functionality.

```
┌─────────────────────────────────────────────────────────────────┐
│  Browser  (http://localhost:5173)                               │
│  React 18 + Vite — 6 pages with sidebar navigation             │
│  Vite proxies /api/* → Express :3001                           │
└───────────────────────┬─────────────────────────────────────────┘
                        │ HTTP  /api/*
┌───────────────────────▼─────────────────────────────────────────┐
│  Express API Gateway  (http://localhost:3001)                   │
│  Handles file upload, routing, rate limiting, security headers  │
│  Persists detections to SQLite (backend/data/vnpr.db)          │
│  Serves detection history + vehicle registry CRUD              │
└──────────┬────────────────────────────────────────────────────-─┘
           │ HTTP  POST /detect/image
┌──────────▼──────────────────────────────────────────────────────┐
│  FastAPI AI Service  (http://localhost:8000)                    │
│  YOLOv8n detector (conf=0.45) → crop → preprocess              │
│  EasyOCR recognition → format classification → response        │
│  Verifies model SHA-256 on startup; refuses inference if check  │
│  fails (fail-closed design)                                     │
└─────────────────────────────────────────────────────────────────┘
```

**Data flow for image upload:**
1. User uploads a JPEG/PNG via the browser
2. Vite proxies the request to Express on port 3001
3. Express validates the file, forwards it to FastAPI
4. FastAPI detects the plate (YOLOv8n), crops it, runs EasyOCR
5. The recognition result is returned to Express
6. Express saves the result to SQLite and returns it to the browser
7. The browser displays the result with a bounding-box overlay

---

## 6. Project Structure

```
Vehicle-Number-Plate-Recognition/
│
├── ai_service/                   ← FastAPI AI service
│   ├── .venv/                    ← Python virtual environment (not in Git)
│   ├── models/
│   │   ├── plate_yolov8n.pt      ← Production model (NOT in Git — see §9)
│   │   ├── plate_yolov8n_meta.json
│   │   └── ocr_meta.json
│   ├── routers/
│   │   ├── detect.py             ← POST /detect/image endpoint
│   │   └── health.py             ← GET /health endpoint
│   ├── services/
│   │   ├── detector.py           ← YOLO + OCR pipeline orchestration
│   │   └── ocr.py                ← EasyOCR wrapper with header filter
│   ├── utils/
│   │   ├── plate_parser.py       ← Multi-format plate classifier
│   │   └── image_utils.py        ← Preprocessing (CLAHE, resize, pad)
│   ├── main.py                   ← FastAPI app entry point
│   ├── train_yolo.py             ← Model helpers (imported by detector.py)
│   └── requirements.txt
│
├── backend/                      ← Express API gateway
│   ├── src/
│   │   ├── app.js                ← Express entry point
│   │   ├── database/db.js        ← SQLite singleton (auto-creates tables)
│   │   ├── routes/
│   │   │   ├── imageRoutes.js    ← POST /api/detect/image
│   │   │   ├── videoRoutes.js    ← POST /api/detect/frame
│   │   │   ├── detectionRoutes.js← GET/POST/DELETE /api/detections
│   │   │   └── vehicleRoutes.js  ← CRUD /api/vehicles
│   │   ├── middleware/
│   │   │   ├── upload.js         ← Multer memory-storage
│   │   │   └── errorHandler.js   ← Global error handler
│   │   └── services/
│   │       └── inferenceClient.js← Axios client for FastAPI
│   ├── data/
│   │   └── vnpr.db               ← SQLite database (auto-created, not in Git)
│   ├── package.json
│   └── .env                      ← Environment variables (NOT in Git — see §10)
│
├── frontend/                     ← React frontend
│   ├── src/
│   │   ├── pages/                ← DashboardPage, CameraPage, UploadPage, etc.
│   │   ├── components/           ← UI components (CameraPanel, PlateCard, etc.)
│   │   ├── services/             ← API client modules
│   │   ├── context/              ← DetectionHistoryContext
│   │   └── App.jsx               ← React Router + AppShell
│   ├── package.json
│   └── vite.config.js            ← Proxy: /api → localhost:3001
│
├── dataset/                      ← Synthetic training dataset
│   ├── generation/               ← Scripts to regenerate the dataset
│   ├── dataset.yaml              ← YOLO dataset config
│   └── [raw/, labels/, splits/   ← Generated files, not in Git]
│
├── docs/                         ← Phase reports, API docs, screenshots
├── tests/                        ← Unit and integration tests
├── notebooks/                    ← Jupyter exploration notebooks
└── README.md
```

---

## 7. Prerequisites

Install the following before cloning the repository.

### 7.1 Python 3.14

The AI service virtual environment was built with Python 3.14.x.

1. Download Python 3.14 from https://www.python.org/downloads/
2. During installation, check **"Add Python to PATH"**
3. Verify in PowerShell:

```powershell
python --version
# Expected: Python 3.14.x
```

> **Note:** Python 3.14 is a recent release. Using an earlier version (e.g. 3.11, 3.12) may cause dependency conflicts with the pinned package versions in `requirements.txt`.

### 7.2 Node.js ≥ 18

The backend uses `--watch` and native `fetch` which require Node 18 or later.

1. Download from https://nodejs.org/ (LTS version recommended)
2. Verify:

```powershell
node --version
# Expected: v18.x.x or higher
npm --version
```

### 7.3 Git

```powershell
git --version
```

If not installed, download from https://git-scm.com/.

### 7.4 Disk space

| Component | Approximate size |
|-----------|-----------------|
| Python virtual environment | ~1.3 GB |
| Node.js dependencies (both services) | ~140 MB |
| EasyOCR English model weights (auto-download) | ~100 MB |
| Repository files | ~50 MB |
| **Total** | **~1.6 GB** |

---

## 8. Setup and Installation

Open **Windows PowerShell** (or Windows Terminal). All commands use PowerShell syntax.

### 8.1 Clone the repository

```powershell
git clone https://github.com/coderGadisa/Vehicle-Number-Plate-Recognition.git
cd Vehicle-Number-Plate-Recognition
```

### 8.2 Set up the Python virtual environment

Run these commands from the **project root**:

```powershell
# Create the virtual environment inside ai_service/
python -m venv ai_service\.venv

# Verify the venv was created
Test-Path ai_service\.venv\Scripts\python.exe
# Expected: True
```

### 8.3 Install Python dependencies

> **Important:** Install `torch` and `torchvision` before `easyocr` to avoid version conflicts. The `requirements.txt` file is ordered correctly — install it in one command.

```powershell
# Install all AI service dependencies (run from project root)
ai_service\.venv\Scripts\pip install -r ai_service\requirements.txt
```

This installs PyTorch (CPU build), Ultralytics, OpenCV headless, EasyOCR, FastAPI, and Uvicorn. Installation may take several minutes.

Verify:

```powershell
ai_service\.venv\Scripts\python.exe -c "import torch, ultralytics, easyocr, fastapi; print('All packages OK')"
# Expected: All packages OK
```

### 8.4 Install backend dependencies

```powershell
cd backend
npm install
cd ..
```

### 8.5 Install frontend dependencies

```powershell
cd frontend
npm install
cd ..
```

---

## 9. Required Model Files

> ⚠️ **This is the most important setup step.** The production YOLO model is excluded from the Git repository because it is a large binary file (~6 MB). The AI service will **refuse to start** without it.

### What is needed

The following file must exist before starting the AI service:

```
ai_service/
└── models/
    └── plate_yolov8n.pt       ← REQUIRED — not in Git
```

The other metadata files (`plate_yolov8n_meta.json`, `ocr_meta.json`) are included in the repository and do not need manual setup.

### How to obtain the model file

**Contact the author directly:**

The model file is a YOLOv8n checkpoint fine-tuned on Open Images V7 vehicle registration plate data. It is not publicly downloadable from any URL.

📧 **Contact:** See [Section 18](#18-author) for the author's GitHub profile.
📁 **What to request:** The file `plate_yolov8n.pt` and its expected SHA-256 hash for verification.

**Expected SHA-256 (for integrity verification after transfer):**
```
26e2839b6b6365c93bc42456c09066c2670c82925af9a140cbb66acc40ee1924
```

Verify after copying the file:

```powershell
(Get-FileHash -LiteralPath "ai_service\models\plate_yolov8n.pt" -Algorithm SHA256).Hash.ToLower()
# Must match the hash above exactly
```

If the hash does not match, the file is corrupt or incomplete — request it again.

### EasyOCR model weights (automatic download)

EasyOCR downloads its English recognition model weights (~98 MB) automatically the first time the AI service starts. No manual step is needed. The download goes to `%USERPROFILE%\.EasyOCR\model\`.

Ensure your machine has internet access on the first startup. Subsequent startups are offline.

---

## 10. Environment Configuration

### 10.1 Backend `.env` file

The `.env` file is excluded from Git. Create it manually:

```powershell
# From the project root
New-Item -Path "backend\.env" -ItemType File -Force
```

Then open `backend\.env` in any text editor and paste the following:

```env
PORT=3001
AI_SERVICE_URL=http://localhost:8000
DB_PATH=./data/vnpr.db
RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX=60
```

| Variable | Description | Default if missing |
|----------|-------------|-------------------|
| `PORT` | Express server port | 3001 |
| `AI_SERVICE_URL` | FastAPI service base URL | http://localhost:8000 |
| `DB_PATH` | SQLite database file path | `./data/vnpr.db` |
| `RATE_LIMIT_WINDOW_MS` | Rate limit window in milliseconds | 60000 (1 minute) |
| `RATE_LIMIT_MAX` | Maximum detect requests per window | 60 |

> The backend falls back to these defaults if `.env` is absent, so the service will start even without the file. Creating it explicitly is recommended.

### 10.2 Database

The SQLite database (`backend/data/vnpr.db`) is created automatically when the backend starts for the first time. No manual setup is needed.

---

## 11. Starting the Application

All three services must run simultaneously, each in its own terminal window.

### Terminal 1 — FastAPI AI Service

```powershell
cd ai_service
.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```

**Expected output:**
```
INFO:     Started server process
INFO:     Waiting for application startup.
INFO:     Application startup complete.
INFO:     Uvicorn running on http://127.0.0.1:8000
```

If you see `MODEL_VERIFICATION_FAILED`, the model file is missing or corrupt — see [Section 9](#9-required-model-files).

### Terminal 2 — Express Backend Gateway

```powershell
cd backend
node src/app.js
```

**Expected output:**
```
[db] SQLite database ready: ...\backend\data\vnpr.db
Gateway running on http://localhost:3001
```

### Terminal 3 — React Frontend

```powershell
cd frontend
npm run dev
```

**Expected output:**
```
  VITE v5.x.x  ready in xxx ms

  ➜  Local:   http://localhost:5173/
  ➜  Network: use --host to expose
```

Open **http://localhost:5173** in your browser.

> All three services must be running. The frontend will load even if the AI service is offline, but detection requests will show an error message.

### Stopping the services

Press `Ctrl + C` in each terminal window to stop the respective service.

---

## 12. Application Pages

Navigate using the left sidebar.

| Page | URL | Description |
|------|-----|-------------|
| **Dashboard** | `/` | Session statistics, system health status, recent detections |
| **Live Camera** | `/camera` | Real-time plate detection from your device camera. Auto-detects every 2 seconds once started. |
| **Image Upload** | `/upload` | Upload a JPEG or PNG image for detection |
| **History** | `/history` | Persistent detection history with search, filters, and pagination |
| **Vehicle Registry** | `/registry` | Register and manage vehicles by plate number |
| **About** | `/about` | Project overview, technology stack, development phases |

---

## 13. API Reference

### FastAPI AI Service (port 8000)

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Returns model load status and verification flags |
| `POST` | `/detect/image` | Detects and reads a plate from a JPEG or PNG image |

**POST `/detect/image` — Request:**
- Content-Type: `multipart/form-data`
- Field: `image` (JPEG or PNG, max 10 MB)

**POST `/detect/image` — Response:**
```json
{
  "success": true,
  "status": "ok",
  "plates": [
    {
      "text": "AA 12345",
      "plate_format": "ethiopian_standard",
      "status": "recognized",
      "format_valid": true,
      "det_conf": 0.799,
      "ocr_conf": 0.979,
      "box_norm": [0.52, 0.45, 0.38, 0.19],
      "box_px": [126, 237, 368, 342],
      "detection_confidence_advisory": false
    }
  ],
  "timing_ms": {
    "detect": 66.6,
    "prep": 2.1,
    "ocr": 290.4,
    "total": 359.1
  }
}
```

### Express Gateway (port 3001)

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/health` | Gateway liveness (does not call FastAPI) |
| `GET` | `/api/health/ai` | Passes through FastAPI /health |
| `POST` | `/api/detect/image` | Image upload → FastAPI → response (auto-saved to DB) |
| `POST` | `/api/detect/frame` | Camera JPEG frame → FastAPI → response (auto-saved to DB) |
| `GET` | `/api/detections` | Paginated detection history (`?page`, `?limit`, `?search`, `?status`, `?source`) |
| `GET` | `/api/detections/stats/summary` | Total, recognized, unrecognized, success rate |
| `GET` | `/api/detections/:id` | Single detection record |
| `DELETE` | `/api/detections/:id` | Delete one record |
| `DELETE` | `/api/detections?confirm=true` | Clear all detection records |
| `POST` | `/api/vehicles` | Register a vehicle (`plate_number`, `owner_name` required) |
| `GET` | `/api/vehicles` | List vehicles (`?search`, `?page`, `?limit`) |
| `GET` | `/api/vehicles/plate/:plate_number` | Look up by plate number |
| `GET` | `/api/vehicles/:id` | Single vehicle record |
| `PUT` | `/api/vehicles/:id` | Update vehicle details |
| `DELETE` | `/api/vehicles/:id` | Delete vehicle record |

**Plate status values:**

| Status | Meaning |
|--------|---------|
| `recognized` | Text matched a supported plate format (Ethiopian or generic alphanumeric) |
| `invalid_format` | Readable text that does not match any supported pattern |
| `unreadable_text` | OCR produced no usable text |

**Supported plate formats:**

| Format | Pattern | Example |
|--------|---------|---------|
| `ethiopian_standard` | Two uppercase letters, space, five digits | `AA 12345` |
| `ethiopian_diplomatic` | `CD` prefix, 2–5 digits | `CD 1234` |
| `generic_alphanumeric` | Letters + digits + hyphens/spaces, 3–17 chars | `21-C 25167` |
| `unknown` | Anything else | `ETH` |

---

## 14. Testing the Application

### Image Upload

1. Navigate to **Image Upload** (`/upload`)
2. Drag and drop or click to select a JPEG or PNG file
3. Click **Detect plate**
4. The result card shows:
   - Green badge **"Recognized"** with format subtitle for valid plates
   - Red badge **"Not a Valid Plate"** for readable but unrecognised text
   - Amber badge **"Unreadable"** when OCR finds nothing

**Useful test images:**
- Any photo of a vehicle showing its registration plate
- A printed or on-screen Ethiopian plate in `AA 00000` format
- An image with no vehicle (expected result: `no_detection`)

### Live Camera

1. Navigate to **Live Camera** (`/camera`)
2. Click **▶ Start Camera** and allow camera permission when prompted
3. Auto-detection starts immediately — frames are captured every 2 seconds
4. Point the camera at a plate; results appear below the preview within 1–2 seconds
5. Use the **⬤ Auto-detect ON / ○ Auto-detect OFF** toggle to pause auto-detection
6. Click **■ Stop Camera** when finished

### Running the Automated Tests

```powershell
# Python unit tests (plate format classifier + OCR parser)
ai_service\.venv\Scripts\python.exe tests\ai_service\test_plate_parser.py
# Expected: Ran 55 tests ... OK

# Backend JavaScript syntax check
node --check backend\src\app.js
node --check backend\src\routes\detectionRoutes.js
node --check backend\src\routes\vehicleRoutes.js

# Frontend production build (confirms no compile errors)
cd frontend
npm run build
# Expected: ✓ built in X.XXs
cd ..
```

---

## 15. Troubleshooting

### "MODEL_VERIFICATION_FAILED" on FastAPI startup

The model file `ai_service/models/plate_yolov8n.pt` is missing or its SHA-256 hash does not match. See [Section 9](#9-required-model-files).

### FastAPI starts but returns 503 on every detection request

Same as above — the service starts in a degraded state but refuses inference when model verification fails.

### EasyOCR download fails on first startup

The first FastAPI start downloads ~98 MB of English model weights from GitHub. If your network blocks this:
- Ensure internet access is available
- Or download the two files manually from https://github.com/JaidedAI/EasyOCR and place them in `%USERPROFILE%\.EasyOCR\model\`

### "Cannot find module 'better-sqlite3'"

```powershell
cd backend
npm install
```

If `npm install` itself fails with a native build error, ensure you have Node ≥ 18 and try:
```powershell
npm install --ignore-scripts
```
`better-sqlite3` ships pre-built binaries for common Node versions; build tools are usually not needed.

### Port already in use

| Error | Fix |
|-------|-----|
| Port 8000 in use | Stop any other FastAPI/Python server on that port |
| Port 3001 in use | Change `PORT=3002` in `backend/.env` and update Vite proxy in `frontend/vite.config.js` |
| Port 5173 in use | Vite will automatically try the next available port |

### Camera permission denied in browser

- Open browser settings → Privacy → Camera
- Allow `localhost:5173` to access the camera
- Refresh the page and try again
- `getUserMedia()` requires a secure context — `localhost` qualifies; `http://` on other hosts does not

### SQLite database locked

The database file `backend/data/vnpr.db` is locked when two backend instances run simultaneously. Stop all backend processes and restart one:

```powershell
# Check for existing Node processes on port 3001
netstat -ano | Select-String ":3001"
# Stop the process if found, then restart
```

### "torch not found" or import errors

Ensure you are using the project venv, not the system Python:

```powershell
# Correct
ai_service\.venv\Scripts\python.exe -m uvicorn main:app ...

# Incorrect — do not use
python -m uvicorn ...
```

---

## 16. Academic Limitations and Disclaimer

> **This section is required reading for anyone evaluating or citing results from this project.**

### Synthetic dataset

The initial training data consists entirely of computer-generated synthetic images. Known differences from real-world conditions:

1. **Background** — Synthetic scenes use solid colours and noise. Real scenes contain roads, vegetation, buildings, and other vehicles.
2. **Lighting** — Synthetic lighting uses scalar multipliers. Real plates experience glare, shadows, and uneven illumination.
3. **Font** — Plates use Arial Bold and Courier New (freely available Windows fonts), not the official Ethiopian registration typeface.
4. **Plate condition** — Synthetic plates are always clean and undamaged.
5. **Camera optics** — No barrel distortion, motion blur, or depth-of-field effects.
6. **Resolution** — All images are 640×640 px JPEG. Real photographs vary widely.

**Consequence:** Metrics evaluated on the synthetic test set are **synthetic-benchmark results only** and cannot be used to claim real-world detection or recognition accuracy.

### Real-world fine-tuning

The production model was fine-tuned on real vehicle images from Open Images V7 (CC BY 2.0 licence). This improves generalisation but does not eliminate the synthetic-to-real domain gap. No independent evaluation on Ethiopian real-world plates has been conducted.

### OCR accuracy

The EasyOCR English model was not trained on Ethiopian plate typography. Character-level confusion (for example, `C` being read as a similar-looking character under poor lighting) is possible. The 97.9% OCR confidence in the camera test represents one physical test under good conditions and is not a statistical accuracy estimate.

### Not production software

This is a final-year academic project. It does not include:
- Authentication or access control
- Encrypted storage of personal data
- Compliance with data protection regulations
- Hardened production deployment configuration

---

## 17. Future Improvements

| Improvement | Description |
|-------------|-------------|
| Real-world Ethiopian plate dataset | Collect and annotate real vehicle images for robust evaluation |
| Continuous-capture optimisation | Adaptive frame-rate based on inference latency |
| User authentication | Login and per-user detection history |
| Export functionality | CSV/PDF export of detection records |
| Fleet management | Group vehicles and track entry/exit events |
| Multi-language OCR | Add Arabic or Amharic model weights for mixed-script plates |
| Mobile app | React Native wrapper for dedicated mobile capture |
| Deployment guide | Docker Compose configuration for production deployment |

---

## 18. Author

**Gadisa Asefa**<br>
BSc Computer Science — Final-Year Project<br>
GitHub: [@coderGadisa](https://github.com/coderGadisa)<br>
Repository: [https://github.com/coderGadisa/Vehicle-Number-Plate-Recognition](https://github.com/coderGadisa/Vehicle-Number-Plate-Recognition)

To obtain the production model file (`plate_yolov8n.pt`), contact the author through GitHub.

---

## Licence

This project is an academic submission. The source code is shared for educational purposes. The fine-tuned model weights and synthetic dataset are not released under an open licence without the author's permission.

Third-party components are subject to their respective licences:
- YOLOv8 / Ultralytics — AGPL-3.0
- EasyOCR — Apache 2.0
- Open Images V7 training images — CC BY 2.0
- React, FastAPI, Express — MIT / BSD
