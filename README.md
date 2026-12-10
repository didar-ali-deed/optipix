# OptiPix: Free Online Image Compressor, Resizer & Converter

![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.165-009688?logo=fastapi&logoColor=white)
![Pillow](https://img.shields.io/badge/Pillow-13-3776AB)
![Frontend](https://img.shields.io/badge/Frontend-Vercel-000000?logo=vercel&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-f97316.svg)

**OptiPix** is a free, privacy-focused online image optimization platform designed to make image compression, resizing, cropping, and format conversion simple, fast, and accessible.

Built with **Python, FastAPI, and Pillow**, OptiPix combines a lightweight, responsive frontend with a dedicated image-processing API. It supports modern image formats, batch processing, customizable compression settings, and high-quality resizing.

The platform can run as a static frontend and FastAPI function on **Vercel**, or as a static frontend on Vercel with an independent API on **Render or Hugging Face Spaces**.

No paid APIs, no mandatory subscriptions, and no unnecessary complexity.

---

## Table of Contents

- [Features](#features)
- [Supported Image Formats](#supported-image-formats)
- [Technology Stack](#technology-stack)
- [Project Architecture](#project-architecture)
- [Getting Started](#getting-started)
- [API Reference](#api-reference)
- [Deployment](#deployment)
- [Security and Privacy](#security-and-privacy)
- [SEO and Performance](#seo-and-performance)
- [Testing](#testing)
- [License](#license)

---

## Features

### 1. Image Compression

Optimize images without unnecessarily sacrificing visual quality.

- Lossy and lossless compression options.
- Adjustable quality settings from 10 to 100.
- JPEG, PNG, WebP, and AVIF support.
- Original and optimized file-size comparison.
- Automatic compression statistics.
- Interactive before-and-after comparison slider.
- Download optimized images instantly.

**API:** `/api/compress`

### 2. Image Resizing

Resize images with precise dimensions and flexible scaling options.

- Custom width and height.
- Percentage-based resizing.
- Maintain original aspect ratio.
- Preset dimensions for popular social platforms.
- Multiple resampling algorithms:
  - Lanczos
  - Bicubic
  - Bilinear
  - Nearest Neighbor

**Included presets:**
- Instagram Square
- Instagram Portrait
- Instagram Story
- YouTube Thumbnail
- X (Twitter) Header
- LinkedIn Banner
- Open Graph Images

**API:** `/api/resize`

### 3. Image Format Conversion

Convert images between commonly used formats while maintaining image quality.

Supported formats:

- JPG / JPEG
- PNG
- WebP
- AVIF

Additional capabilities:

- PNG transparency preservation where supported.
- RGBA image handling.
- Automatic white-background compositing for JPEG exports.
- Configurable output quality.
- Optimized output file downloads.

**API:** `/api/convert`

### 4. Interactive Image Cropper

Crop images directly in the browser using an interactive selection interface.

- Drag-to-select cropping.
- Live crop coordinates.
- Custom crop dimensions.
- Automatic EXIF orientation correction.
- Preview before processing.
- Download cropped results.

**API:** `/api/crop`

### 5. Bulk Image Processing

Optimize multiple images in a single workflow.

- Upload up to 15 images per batch, up to 4 MB each on the default Vercel deployment.
- Process multiple files with bounded concurrency.
- Individual image optimization results.
- Per-file compression statistics.
- Download individual images.
- Download all processed images in a ZIP archive.

**API:** `/api/batch`

### 6. Responsive Image Optimization Studio

A clean and intuitive interface designed for desktop, tablet, and mobile devices.

- Light and dark themes.
- Drag-and-drop uploads.
- Interactive image previews.
- Real-time processing feedback.
- Responsive layouts.
- Simple download management.
- Clear error messages and notifications.

---

## Supported Image Formats

| Format     | Compression | Resizing | Conversion | Transparency |
| ---------- | ----------- | -------- | ---------- | ------------ |
| JPEG / JPG | Yes         | Yes      | Yes        | No           |
| PNG        | Yes         | Yes      | Yes        | Yes          |
| WebP       | Yes         | Yes      | Yes        | Yes          |
| AVIF       | Yes         | Yes      | Yes        | Yes          |

AVIF encoding and decoding are built into Pillow 11.3 and later, so no separate AVIF plugin is required. Actual encoding capabilities still depend on the codec support in the installed Pillow build.

---

## Technology Stack

| Component         | Technologies                                    |
| ----------------- | ----------------------------------------------- |
| Backend           | Python 3.11+, FastAPI, Uvicorn                  |
| Image Processing  | Pillow 13 (native AVIF support)                 |
| Configuration     | Pydantic Settings                               |
| Frontend          | HTML5, CSS3, Vanilla JavaScript                 |
| Styling           | Tailwind CSS                                    |
| Icons             | Lucide Icons                                    |
| API Communication | Fetch API                                       |
| Testing           | Pytest, HTTPX                                   |
| Frontend Hosting  | Vercel                                          |
| Backend Hosting   | Vercel Functions / Render / Hugging Face Spaces |
| Version Control   | Git and GitHub                                  |

---

## Project Architecture

OptiPix separates its frontend from its FastAPI image-processing API. They can share a Vercel project or run on separate hosts.

```text
optipix/
│
├── api/
│   └── index.py
│
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── config.py
│   │   │
│   │   ├── routers/
│   │   │   ├── health.py
│   │   │   ├── compressor.py
│   │   │   ├── resizer.py
│   │   │   ├── converter.py
│   │   │   ├── cropper.py
│   │   │   └── batch.py
│   │   │
│   │   ├── services/
│   │   │   ├── compression.py
│   │   │   ├── resizing.py
│   │   │   ├── conversion.py
│   │   │   └── validation.py
│   │   │
│   │   └── utils/
│   │       ├── cleanup.py
│   │       └── rate_limiter.py
│   │
│   ├── tests/
│   ├── requirements.txt
│   ├── .env.example
│   ├── render.yaml
│   ├── Procfile
│   └── Dockerfile
│
├── frontend/
│   ├── index.html
│   ├── compress-image.html
│   ├── resize-image.html
│   ├── jpg-to-webp.html
│   ├── png-to-webp.html
│   ├── webp-to-png.html
│   ├── crop-image.html
│   ├── image-converter.html
│   ├── social-media-resizer.html
│   │
│   ├── css/
│   │   └── styles.css
│   │
│   ├── js/
│   │   ├── api.js
│   │   ├── ui.js
│   │   └── studio.js
│   │
│   ├── scripts/
│   │   └── inject-env.js
│   │
│   ├── config.js
│   ├── package.json
│   ├── vercel.json
│   ├── robots.txt
│   └── sitemap.xml
│
├── .gitignore
├── README.md
├── requirements.txt
└── vercel.json
```

### Architecture Overview

**Frontend:** Provides the user interface, image previews, upload handling, and interaction with the backend API.

**Backend:** Handles image validation, compression, resizing, cropping, format conversion, and batch processing.

**Processing pipeline:** Uses Pillow and supporting libraries to process uploaded images in volatile memory.

**Deployment:** The frontend and backend operate independently, communicating through HTTP REST APIs.

---

## Getting Started

### Prerequisites

Install the following:

- Python 3.11 or later
- Node.js and npm
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/didar-ali-deed/optipix.git

cd optipix
```

### 2. Configure the Backend

```bash
cd backend

python -m venv venv
```

Activate the environment.

**Windows:**

```powershell
venv\Scripts\activate
```

**Linux / macOS:**

```bash
source venv/bin/activate
```

Install dependencies:

```bash
pip install -r requirements.txt
```

### 3. Configure Environment Variables

Create a `.env` file using `.env.example` as a template.

Configure settings such as:

- Maximum upload size.
- Maximum image dimensions and pixel count.
- Allowed CORS origins.
- In-memory upload processing and upload handle closure.
- Rate-limiting settings.

### 4. Start the FastAPI Server

```bash
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Access the API documentation:

- API documentation: `http://127.0.0.1:8000/docs`
- Alternative documentation: `http://127.0.0.1:8000/redoc`

### 5. Start the Frontend

Open the frontend directory and configure its API endpoint to point to your local backend.

Use a local static development server to serve the frontend. On `localhost` the frontend automatically sends API requests to `http://127.0.0.1:8000`. For a separate production API, set `API_BASE_URL` in `frontend/config.js`.

```bash
cd frontend

npx serve .
```

Open the local URL provided by the development server.

---

## API Reference

| Method | Endpoint        | Description              |
| ------ | --------------- | ------------------------ |
| GET    | `/api/health`   | Check API availability   |
| POST   | `/api/compress` | Compress uploaded images |
| POST   | `/api/resize`   | Resize images            |
| POST   | `/api/convert`  | Convert image formats    |
| POST   | `/api/crop`     | Crop images              |
| POST   | `/api/batch`    | Process multiple images  |

All image-processing endpoints accept uploaded image data and return processed files or structured batch results, depending on the operation.

Interactive API documentation is available through FastAPI Swagger UI at `/docs`.

---

## Deployment

OptiPix is designed to run using free-tier hosting options, subject to each provider's current usage limits, resource restrictions, and availability.

### Vercel: Frontend and API

1. Import the repository into Vercel and keep the project root at the repository root.
2. Deploy with the included root `vercel.json`. It serves `frontend/` as static output with extensionless URLs (`.html` and trailing-slash URLs redirect with a 308), routes `/api/*`, `/health`, `/docs`, `/redoc` and `/openapi.json` to the FastAPI function in `api/index.py`, and adds security headers, asset caching, and `no-store` on API responses. Python dependencies come from the root `requirements.txt`.
3. The Hobby plan accepts request bodies up to 4.5 MB, so OptiPix limits each image to 4 MB. Multiple files are processed one at a time; the ZIP is assembled in browser memory.
4. Vercel Hobby is free for personal, non-commercial use and has monthly usage limits. See [Vercel's Hobby plan](https://vercel.com/docs/plans/hobby).

### Optional separate backend: Render

Use this option if you need uploads larger than the Vercel request limit.

1. Create a new Web Service using the included `render.yaml`.
2. Connect the GitHub repository.
3. Set the root directory to `backend`.
4. Configure the Python build command:

```bash
pip install -r requirements.txt
```

5. Configure the start command:

```bash
uvicorn app.main:app --host 0.0.0.0 --port $PORT
```

6. Add the required environment variables, including your frontend origin in the CORS settings.
7. Deploy the service.
8. Set `API_BASE_URL` in `frontend/config.js` to the service URL.

The API must expose `X-Original-Size`, `X-Processed-Size`, `X-Saved-Percent`, `X-Width`, `X-Height`, `X-Output-Format` and `Content-Disposition` through CORS (`expose_headers`), otherwise the browser cannot read them on a cross-origin request.

### Alternative: Hugging Face Spaces

The backend can also be deployed using a Docker-based Hugging Face Space.

The included Dockerfile provides the container configuration, with the application configured to listen on the required Spaces port.

**Important:** Free hosting availability, sleep behavior, execution limits, and resource quotas can change. Render's free web services sleep when idle and can take about a minute to wake.

---

## Security and Privacy

Privacy is a core design principle of OptiPix.

The application is designed around temporary image processing rather than permanent image storage.

Security measures include:

- File signature (magic-byte) validation.
- Strict allowed-format checks.
- File size restrictions.
- Image pixel-count limits.
- Protection against decompression bombs.
- In-memory multipart handling and explicit upload closure.
- Configurable CORS restrictions.
- API rate limiting.
- Secure HTTP response headers.
- Pinned dependencies. Pillow 13 or newer is required for the 2026 image-parsing security fixes.
- No dependency on paid third-party image-processing APIs.

### Zero-Retention Processing

Uploaded images stay in volatile memory for processing, and upload handles close after their contents are read. The app does not write originals, results, or batch archives to persistent storage. Batch ZIP files are assembled in browser memory. Temporary browser data is cleared after download starts; the downloaded file remains in the visitor's own download location.

OptiPix does not require a permanent image library or user account for its core processing features.

Actual zero-retention behavior must be verified across application memory, temporary files, hosting logs, backups, and provider infrastructure before making an absolute privacy guarantee.

---

## SEO and Performance

OptiPix is designed with search-engine visibility and performance in mind.

### Dedicated SEO Landing Pages

The platform includes dedicated pages targeting image-related search queries:

- Online Image Compressor
- Free Image Resizer
- JPG to WebP Converter
- PNG to WebP Converter
- WebP to PNG Converter
- Online Image Cropper
- Image Format Converter
- Social Media Image Resizer

### Technical SEO

- Unique page titles.
- Descriptive meta descriptions.
- Canonical URLs.
- Open Graph metadata.
- Twitter Card metadata.
- Structured data using JSON-LD.
- WebApplication schema.
- FAQPage schema where appropriate.
- BreadcrumbList schema.
- Organization schema.
- XML sitemap.
- Robots.txt configuration.
- Semantic HTML.
- Mobile-friendly layouts.

### Performance Optimization

- Lightweight frontend architecture.
- Optimized image previews.
- Efficient API communication.
- Browser-side interaction handling.
- Static page delivery through Vercel CDN.
- Appropriate caching headers.

---

## Testing

Run the backend test suite using:

```bash
cd backend

pytest -v
```

The test suite should cover:

- Image compression.
- Image resizing.
- Format conversion.
- Image cropping.
- Batch processing.
- Invalid file uploads.
- Unsupported image formats.
- Oversized uploads.
- Corrupted image files.
- Temporary file cleanup.
- API error handling.

---

## License

This project is licensed under the **MIT License**.

You are free to use, modify, distribute, and build upon this project in accordance with the license terms.

---

**OptiPix: Optimize Images. Preserve Quality. Protect Privacy.**

Built with Python and FastAPI.
