# Vehicle Number Plate Recognition

A three-tier web application that detects and reads fictional Ethiopian-style
number plates from uploaded images and prerecorded video files.

> **Dataset disclaimer:** All vehicle images and number plates are entirely synthetic.
> Plate designs are fictional. No real vehicle data is used.
> Results cannot establish real-world accuracy.

---

## Architecture

| Layer | Technology | Port |
|---|---|---|
| Frontend | React 18 + Vite | 5173 |
| API Gateway | Node.js + Express | 3001 |
| AI Service | Python + FastAPI | 8000 |

## Folder structure

```
frontend/       React + Vite UI
backend/        Express API gateway
ai_service/     FastAPI + YOLOv8 + EasyOCR
dataset/        Synthetic training data (1,000 images)
docs/           Architecture and API documentation
notebooks/      Jupyter exploration notebooks
tests/          Unit and integration tests
```

## Development status

This project is being built incrementally across 10 phases.
See `docs/architecture.md` for the full plan.

## Running the project

> Instructions updated as each phase is completed.

### AI service
```powershell
ai_service\.venv\Scripts\activate
uvicorn ai_service.main:app --reload --port 8000
```

### Backend gateway
```powershell
cd backend
npm install
npm run dev
```

### Frontend
```powershell
cd frontend
npm install
npm run dev
```

## Academic context

BSc Computer Science final-year project — medium difficulty.
All synthetic data. Results are demonstrative only.

---

## Synthetic-to-real domain gap

> This section is required reading for anyone evaluating or citing results from this project.

This dataset is entirely computer-generated. The following known differences exist between the synthetic training data and real-world vehicle photographs:

1. **Background simplicity.** Synthetic scenes use solid colours, gradients, and Gaussian noise. Real scenes contain road markings, vegetation, other vehicles, buildings, and complex textures not present in the training data.

2. **Lighting.** Brightness and contrast are approximated with scalar multipliers. Real plates experience specular glare from reflective surfaces, cast shadows, uneven illumination, and lens flare — none of which are modelled here.

3. **Font.** Plate text is rendered using Arial Bold and Courier New, which are freely available Windows fonts. Real Ethiopian vehicle registration plates use a specific official typeface that is not replicated here. Character recognition accuracy may differ on real plates.

4. **Plate condition.** Synthetic plates are always clean, undamaged, and fully visible. Real plates may be dirty, scratched, bent, or partially obscured by other objects.

5. **Camera optics.** Real images exhibit barrel distortion, motion blur, chromatic aberration, and depth-of-field bokeh. None of these optical effects are present in the synthetic images.

6. **Resolution and compression.** All images are 640 × 640 px JPEG at 75–97 quality. Real photographs vary in resolution, aspect ratio, and compression artefacts.

**Consequence:** Models trained on this dataset will show inflated evaluation metrics on the synthetic test split and lower performance on real-world images. All reported results must be described as *synthetic-dataset benchmarks* and must not be used to claim real-world detection or recognition accuracy.

This limitation is inherent to the project scope (BSc final year, no access to real vehicle datasets) and is acceptable provided it is clearly documented in the project report and presentation.
