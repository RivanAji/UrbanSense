# PRD — UrbanSense Desktop (Lokal, Lintas Platform, Ukuran Minimal)

| | |
|---|---|
| **Versi dokumen** | 0.3 |
| **Tanggal** | 29 Oktober 2026 |
| **Pemilik produk** | Rivan Aji |
| **Status** | MVP berjalan di macOS (arm64). Build Windows/Linux menunggu CI (bagian 0.3) |
| **Basis kode acuan** | Repo `UrbanSense` (frontend React/Vite/MapLibre + backend FastAPI + `libs/ZenSVI-main` + `libs/streetlevel`) |

---

## 0. Ringkasan

UrbanSense saat ini adalah prototipe WebGIS: frontend web dan backend Python yang menjalankan deep learning (segmentasi dan persepsi visual jalan). Menjalankannya sebagai layanan web/cloud sulit dikembangkan dan dirawat sendiri.

Produk ini mengubah UrbanSense menjadi **aplikasi desktop yang diinstal lokal** di **Windows, macOS, dan Linux**, dengan prinsip:

1. **Satu installer per OS, tanpa setup manual.** Pengguna tidak memasang Python, pip, CUDA, atau library apa pun.
2. **Inti (core) sekecil mungkin.** Hanya membawa yang benar-benar dipakai untuk *menjalankan* model (inferensi), bukan untuk melatih model.
3. **Library populer tetap bisa dipakai, sebagai pilihan.** Pengguna yang ingin memakai ZenSVI penuh/PyTorch dapat memasang "engine opsional". Tanpa engine itu, UrbanSense tetap berjalan penuh.

**Arah tampilan:** minimalis dan native di tiap OS. Peta mengisi jendela, warna hanya dipakai untuk data (Lampiran A).

**Target ukuran:** installer inti **≤ 300 MB**, terpasang **≤ 500 MB** (perkiraan, diukur di MVP). Angka ini sudah termasuk downloader ZenSVI beserta library geospasialnya. Sebagai perbandingan, konfigurasi backend sekarang (PyTorch + transformers + geopandas + ZenSVI) jika dibungkus apa adanya diperkirakan 2–4 GB.

### 0.1 Keputusan pemilik produk (28 Oktober 2026)

| Topik | Keputusan |
|---|---|
| Prioritas | **Aplikasi berjalan di Windows, macOS, Linux secepatnya.** Optimasi ukuran dan penyempurnaan menyusul |
| Model bisnis | **Freemium.** v1 gratis untuk mahasiswa. Nanti analisis wilayah luas dibatasi untuk versi berbayar (mekanisme belum ditentukan, di luar lingkup v1) |
| Downloader ZenSVI | **Tetap dipakai** di core untuk Mapillary, KartaView, dll. Hanya modul `zensvi.download` yang dibawa; modul `zensvi.cv` (PyTorch) tidak |
| Model analisis | Boleh diganti model lain asalkan berjalan. Akurasi dibandingkan dan dilaporkan, tetapi tidak menghalangi rilis MVP |
| Model tambahan | Berupa **paket model (plugin)** yang diunduh saat dibutuhkan dan disimpan di folder data pengguna |
| Google Street View | **Tetap dipakai** melalui `streetlevel` untuk v1 (risiko diterima, lihat R2) |
| Shell desktop | Electron (bagian 5.2). Peta 3D tetap didukung (bagian 5.5) |
| Code signing | v1 **tanpa biaya**: tidak ditandatangani + panduan instalasi. Bayar sertifikat saat masuk tahap berbayar (bagian 12) |

### 0.2 Keputusan lanjutan (29 Oktober 2026)

| Topik | Keputusan |
|---|---|
| Build Windows/Linux dan rilis model | Ditunda. Pengujian lokal di macOS dulu sebelum push ke GitHub |
| Simpan/buka proyek | **Tidak dibuat.** Hasil disimpan dengan ekspor CSV/GeoJSON |
| Tombol batal | **Tidak dibuat.** Proses panjang dibiarkan berjalan sampai selesai |
| API key Mapillary | Diketik pengguna, dengan opsi "ingat di komputer ini" yang dienkripsi oleh keychain OS |
| Unggah data | GeoJSON (dan CSV) cukup. **Shapefile tidak dibuat** |
| Folder foto sendiri | **Dibuat** sebagai menu "Photo Folder" di panel kanan. Tidak butuh koordinat; hasil berupa tabel + ekspor CSV |
| Ukuran aplikasi | Melebihi target diterima untuk v1; rincian di bagian 9 |
| Desain GUI | Mengikuti Lampiran A (minimalis, terasa native). Code signing tetap tidak dipakai |
| Peta 3D | **Dibuat.** Tombol 2D/3D di kanvas peta, gedung 3D dari OpenFreeMap (gratis, tanpa key) |

### 0.3 Status implementasi (29 Oktober 2026)

| Bagian | Status | Catatan |
|---|---|---|
| Shell Electron + sidecar FastAPI (PyInstaller) | Selesai (macOS arm64) | Port acak di `127.0.0.1`, token per peluncuran |
| OSM bangunan/jalan | Selesai | Sumber `Auto`: Overpass (mirror cepat) lalu otomatis Geofabrik. Jalan **tidak dipotong** di batas area (seperti QuickOSM) |
| Geofabrik | Selesai | Region terkecil yang memuat area diunduh sekali (`data/osm`), hasil per area di-cache |
| Google Street View (`streetlevel` 0.12.13) | Selesai | 4 unduhan paralel, radius cari 10/25/50 m, panorama ganda dibuang, maks. 1.000 titik per job |
| Transformasi | Selesai | Panorama 2:1, perspektif 4 arah, fisheye, **kiri/kanan jalan** (mengikuti arah jalan dari Point Along Line) |
| Mapillary / KartaView (ZenSVI) | Selesai | Perbaikan 29 Okt: metadata paket ikut dibundel sehingga modul downloader termuat di aplikasi beku |
| Segmentasi GVI/BVI/SVI/RVI | Selesai | SegFormer-B2 INT8 ONNX (28,5 MB, dibundel). Gambar kecil tidak diperbesar (3,8× lebih cepat) |
| Persepsi 6 dimensi | Selesai | ResNet-50 Place Pulse ONNX. macOS: paket CoreML FP32 (±20× lebih cepat); OS lain: INT8 (boring/depressing FP16) |
| Photo Folder | Selesai | `POST /api/import/folder`; foto disalin ke job sementara lalu dianalisis seperti biasa |
| Progres langsung | Selesai | Status bar bawah satu baris: langkah/batch yang sedang berjalan + spinner |
| Simpan API key | Selesai | Electron `safeStorage` (Keychain / DPAPI / libsecret), ciphertext di `userData/secrets.json` |
| GUI Lampiran A | Sebagian | Token warna, font sistem, mode gelap, title bar menyatu, status bar, panel datar. **Belum:** rail alur kerja 5 langkah, inspector kanan, command palette |
| Peta 3D | Selesai | Gedung OpenFreeMap + kemiringan 60°, rotasi aktif hanya di mode 3D |
| Model di GitHub Release `models-v1` | Belum | Tanpa ini, pengguna lain tidak bisa mengunduh model persepsi (bagian 7.6) |
| Build Windows/Linux (CI) | Belum dijalankan | Workflow `.github/workflows/desktop.yml` sudah ada |
| Model Manager / Pengaturan | Belum | Model diunduh otomatis saat pertama dipakai |

---

## 1. Latar belakang dan masalah

### 1.1 Kondisi sekarang (hasil audit kode)

| Komponen | Isi | Catatan |
|---|---|---|
| Frontend | React 19, Vite, MapLibre GL, Turf (`src/`) | Ringan, siap dibungkus apa adanya |
| Backend | FastAPI, ±1.500 baris (`backend/app/`) | Logika inti sederhana: sampling, impor imagery, analisis, ekspor |
| Analisis segmentasi | `zensvi.cv.Segmenter` → Mask2Former Swin-Tiny (Cityscapes) | Butuh torch + transformers |
| Analisis persepsi | `zensvi.cv.ClassifierPerception` → **6 model ResNet-50 terpisah** (safety, lively, wealthy, beautiful, boring, depressing) | Tiap model ±105 MB → **±630 MB** hanya untuk persepsi |
| Unduh imagery | `streetlevel` (Google Street View, tidak resmi), ZenSVI `MLYDownloader` (Mapillary), `KVDownloader` (KartaView), `GSDownloader` (Global Streetscapes) | Downloader ZenSVI menarik geopandas, osmnx, shapely, dll. |
| Konfigurasi | `mock_processing=True` default, data temp di `backend/tmp/` | Harus diubah untuk desktop |

### 1.2 Masalah

- **Ukuran membengkak karena library pelatihan, bukan karena fitur.** PyTorch membawa autograd, operator training, dan dukungan CUDA yang tidak dipakai saat inferensi.
- **Dependensi yang tidak terpakai ikut terbawa.** `geopandas`, `osmnx`, `networkx`, `shapely`, `turfpy`, `mercantile`, `pandas`, `scikit-learn`, `pytorch-lightning`, dll. tidak dipanggil langsung oleh `backend/app/`. Library ini hanya masuk karena ZenSVI.
- **Pengemasan lintas OS sulit.** Library geospasial (GDAL/PROJ/GEOS) dan PyTorch adalah sumber utama kegagalan build di Windows/macOS/Linux.
- **Model diunduh ke dalam folder library** (`libs/ZenSVI-main/models`). Di aplikasi terpasang, folder program bersifat read-only (terutama macOS), sehingga ini akan gagal.

---

## 2. Tujuan dan non-tujuan

### 2.1 Tujuan

| ID | Tujuan | Ukuran keberhasilan |
|---|---|---|
| G1 | Berjalan native di 3 OS | Installer resmi untuk Windows x64, macOS (Apple Silicon + Intel), Linux x64 |
| G2 | Instalasi tanpa setup | Pengguna awam bisa install → buka → jalankan analisis pertama tanpa terminal |
| G3 | Ukuran minimal | Installer inti ≤ 300 MB; terpasang ≤ 500 MB tanpa engine opsional |
| G4 | Fitur setara prototipe | Semua alur di bagian 4 "Must" berjalan |
| G5 | Engine dapat dipilih | Engine opsional dapat dipasang/dilepas tanpa merusak core |
| G6 | Data tetap lokal | Tidak ada data pengguna dikirim ke server UrbanSense (tidak ada server UrbanSense) |

### 2.2 Non-tujuan (versi 1)

- Versi web/cloud, akun pengguna, sinkronisasi antarperangkat.
- Pelatihan (training) atau fine-tuning model di dalam aplikasi.
- Aplikasi mobile (Android/iOS).
- Mode sepenuhnya offline. Unduh imagery dan basemap tetap butuh internet; analisis atas gambar yang sudah ada dapat berjalan offline.
- Wajib GPU. Semua fitur harus berjalan di CPU.

---

## 3. Pengguna dan skenario

**Persona utama:** perencana kota, peneliti, dan mahasiswa urban planning. Mereka paham GIS (QGIS, shapefile, GeoJSON), tetapi tidak terbiasa dengan Python environment atau terminal.

**Skenario inti:**

1. Pengguna membuka UrbanSense, menggambar radius atau mengunggah titik sampel (CSV/GeoJSON).
2. Mengunduh citra jalan (Mapillary/KartaView/…) untuk titik-titik tersebut.
3. Menjalankan **segmentasi** → mendapat Green View Index (GVI), Building (BVI), Sky (SVI), Road (RVI) per titik.
4. (Opsional) Menjalankan **persepsi** → skor safety, lively, dll.
5. Melihat hasil di peta (titik, heatmap), membaca ringkasan, lalu **ekspor CSV/GeoJSON** untuk dipakai di QGIS atau laporan.

---

## 4. Lingkup fitur

Prioritas: **Must** (wajib v1), **Should** (sebaiknya v1), **Could** (setelah v1).

### 4.1 Sampling dan data masukan

| Fitur | Prioritas | Kondisi sekarang | Catatan desktop |
|---|---|---|---|
| Buat batas radius dari titik pusat | Must | Ada (`/api/sampling/radius`) | Tetap |
| Unggah titik CSV (`id, lat, lon`) | Must | Ada | Dialog file native |
| Unggah GeoJSON (titik/garis/poligon) | Must | Ada | Tetap |
| Unggah Shapefile (.zip / .shp) | ~~Should~~ Tidak dibuat | — | Keputusan 0.2: GeoJSON cukup |
| Drag-and-drop file ke jendela | Should | — | Fitur desktop |

### 4.2 Sumber data (provider)

| Provider | Prioritas | Cara sekarang | Cara di core desktop |
|---|---|---|---|
| OSM bangunan/jalan | Must | `urllib` langsung | Overpass (beberapa mirror) + cadangan ekstrak Geofabrik (`pyosmium`). Fitur tidak dipotong di batas area |
| Mapillary | Must | ZenSVI `MLYDownloader` | **Tetap** ZenSVI `MLYDownloader`. Butuh API key pengguna |
| KartaView | Should | ZenSVI `KVDownloader` | **Tetap** ZenSVI `KVDownloader` |
| Google Street View | Should | `streetlevel` (API tidak resmi), nonaktif secara default | **Tetap** `streetlevel`, diaktifkan di build desktop. Risiko R2 diterima untuk v1 |
| Downloader ZenSVI lain (mis. `AMSDownloader`, `GSVDownloader`) | Could | Tersedia di `zensvi.download` | Ikut terbawa karena satu modul; diaktifkan di UI bila dibutuhkan |
| Global Streetscapes (dataset) | Could | ZenSVI `GSDownloader` | Tersedia, tetapi dataset sangat besar; beri peringatan ukuran sebelum unduh |
| Folder gambar lokal milik pengguna | Should | Selesai | Menu "Photo Folder": tanpa koordinat, hasil berupa tabel + CSV. Geotag EXIF menyusul (Could) |

### 4.3 Transformasi citra

| Fitur | Prioritas | Catatan |
|---|---|---|
| Panorama (resize) | Must | Sudah ada di `provider_adapters.py` (numpy + OpenCV) |
| Perspektif 4 arah (0/90/180/270°) | Must | Sudah ada; FOV vertikal dihitung dari rasio gambar agar tidak gepeng |
| Kiri/kanan jalan | Must | Selesai: dua tampilan tegak lurus arah jalan (`road_bearing`) |
| Fisheye (bird-eye) | Should | Sudah ada |
| Pilihan resolusi & FOV | Must | Sudah ada |

### 4.4 Analisis

| Fitur | Prioritas | Engine core | Keluaran |
|---|---|---|---|
| Segmentasi semantik → GVI, BVI, SVI, RVI, other | Must | ONNX Runtime + model segmentasi terkuantisasi | Nilai per titik + gambar overlay |
| Persepsi visual (6 dimensi) | Should | ONNX Runtime + 6 model terkuantisasi, masing-masing **paket model yang diunduh saat pertama dipakai** (bagian 7.6) | Skor per dimensi |
| Figure-ground | Must | Frontend (Turf), sudah ada | Rasio massa bangunan |
| Catchment area | Must | Frontend, sudah ada | Metrik area |
| Heatmap hasil | Must | Frontend (MapLibre), sudah ada | Layer peta |

### 4.5 Hasil dan ekspor

| Fitur | Prioritas | Catatan |
|---|---|---|
| Ringkasan (rata-rata indeks, jumlah gagal) | Must | Sudah ada (`/api/report`) |
| Ekspor CSV / GeoJSON | Must | Simpan melalui dialog "Save As" native |
| Ekspor GeoPackage | Could | Hindari GDAL; pertimbangkan penulis GPKG berbasis SQLite murni |
| Simpan/buka proyek (`.urbansense`) | ~~Should~~ Tidak dibuat | Keputusan 0.2: hasil disimpan lewat ekspor |
| Ekspor gambar peta (PNG) | Could | — |

### 4.6 Fitur khusus desktop

| Fitur | Prioritas |
|---|---|
| **Model Manager**: daftar model, ukuran, status (terpasang/belum), unduh, hapus | Must |
| **Engine Manager**: pasang/lepas engine opsional (bagian 8) | Should |
| Halaman Pengaturan: folder data, batas titik, perangkat (CPU/GPU) | Should (API key sudah tersimpan terenkripsi langsung di panel Mapillary) |
| Indikator progres langsung (status bar) | Must, selesai. Tombol batal tidak dibuat (keputusan 0.2) |
| Pembersihan otomatis file sementara (TTL) | Must |
| Pembaruan otomatis aplikasi | Should |

---

## 5. Arsitektur

### 5.1 Gambaran

```
┌──────────────────────────────────────────────────────────────┐
│  UrbanSense.app / UrbanSense.exe / UrbanSense.AppImage       │
│                                                              │
│  ┌─────────────────────────────┐                             │
│  │ Electron (jendela aplikasi) │  main process:              │
│  │  └─ Frontend React/MapLibre │   • menjalankan & menghentikan sidecar
│  │     (kode src/ yang sama)   │   • dialog file, menu, update
│  └──────────────┬──────────────┘   • memberi port + token ke frontend
│                 │ HTTP 127.0.0.1:<port acak> + token          │
│  ┌──────────────▼──────────────┐                             │
│  │ Sidecar "urbansense-core"   │  Python dibekukan (PyInstaller)
│  │  FastAPI (backend/app)      │   • sampling, provider, transform
│  │  onnxruntime + numpy + cv2  │   • inferensi ONNX
│  └──────────────┬──────────────┘                             │
│                 │ (opsional, hanya jika dipasang)             │
│  ┌──────────────▼──────────────┐                             │
│  │ Engine opsional             │  Python env terpisah di folder data
│  │  mis. ZenSVI + PyTorch      │   pengguna, dipasang via `uv`
│  └─────────────────────────────┘                             │
└──────────────────────────────────────────────────────────────┘

Folder data pengguna (bukan folder program):
  models/   engines/   jobs/ (temp, TTL)   projects/   settings.json   logs/
```

### 5.2 Keputusan teknologi

| Lapisan | Pilihan | Alasan | Alternatif yang ditolak (v1) |
|---|---|---|---|
| Jendela aplikasi | **Electron** | Satu bahasa (TypeScript) dengan frontend; mesin render Chromium identik di 3 OS sehingga WebGL MapLibre konsisten; ekosistem dan dokumentasi paling luas | **Tauri**: installer lebih kecil (~10 MB vs ~90 MB), tetapi butuh Rust dan WebView Linux (WebKitGTK) berisiko untuk WebGL. Dievaluasi ulang di Fase 5 karena frontend & sidecar tidak perlu diubah |
| Frontend | React + Vite + MapLibre (yang sudah ada) | Tidak perlu ditulis ulang | — |
| Backend | FastAPI (yang sudah ada), dibekukan dengan **PyInstaller** (`--onedir`) | Kode backend dipakai ulang; `--onedir` lebih cepat start dan lebih jarang dicurigai antivirus daripada `--onefile` | Nuitka (build lebih lama, lebih rumit); menulis ulang backend ke Node.js (lihat 5.3) |
| Inferensi | **ONNX Runtime (CPU)** | ±15–25 MB per OS, tanpa PyTorch; mendukung CoreML (macOS) & DirectML (Windows) untuk akselerasi opsional tanpa CUDA | PyTorch CPU (±200–300 MB), TensorFlow Lite |
| Pengolahan citra | numpy + `opencv-python-headless` | Kode transform sudah memakainya | Dapat diganti numpy murni + Pillow di Fase 5 untuk memangkas ±40 MB |
| Engine opsional | **`uv`** (pengelola Python) memasang env terpisah | Satu binary kecil, andal di 3 OS, bisa mengunduh Python sendiri | conda (berat), pip di Python sistem (tidak dapat diandalkan) |
| Pengemasan | **electron-builder** | Menghasilkan `.exe` (NSIS), `.dmg`, `.AppImage`, `.deb`; mendukung auto-update & code signing | Electron Forge (setara; pilih salah satu) |
| CI/CD | **GitHub Actions** matrix (windows-latest, macos-14, macos-13, ubuntu-22.04) | PyInstaller tidak bisa cross-compile; tiap OS dibangun di OS-nya | — |

### 5.3 Catatan alternatif "tanpa Python"

Core sebenarnya bisa ditulis seluruhnya dalam TypeScript (Electron + `onnxruntime-node` + `sharp`) sehingga tidak ada Python sama sekali. Ini menghemat ±60–90 MB dan menghapus satu toolchain. **Tidak dipilih untuk v1** karena:

- backend yang sudah teruji harus ditulis ulang (transform citra, provider, job store);
- engine opsional seperti ZenSVI tetap Python, jadi jembatan ke Python tetap dibutuhkan.

Opsi ini dicatat untuk dipertimbangkan setelah v1 stabil.

### 5.4 Keamanan sidecar

- Sidecar hanya mendengarkan `127.0.0.1` (bukan `0.0.0.0` seperti `railway_start.sh` sekarang), pada port acak.
- Electron membangkitkan **token acak** per sesi; setiap request wajib membawa header `X-UrbanSense-Token`. Ini mencegah situs web lain di browser pengguna memanggil API lokal.
- CORS dibatasi ke origin aplikasi.
- API key (Mapillary, dll.) disimpan lewat penyimpanan kredensial OS (Electron `safeStorage`), tidak dalam teks polos.

### 5.5 Peta 3D

Peta 3D (bangunan diekstrusi, terrain, kamera miring) didukung di Electron maupun Tauri karena keduanya hanya menampilkan WebGL. Dua pilihan:

| Pilihan | Biaya | Catatan |
|---|---|---|
| **MapLibre GL (yang dipakai sekarang)** | Gratis, open source, tanpa token | Sudah mendukung bangunan 3D (`fill-extrusion`), terrain 3D, dan globe. **Direkomendasikan**: tidak perlu ganti library |
| Mapbox GL JS v3 | Butuh access token; gratis sampai kuota tertentu, lalu berbayar per pemakaian | Gaya peta 3D siap pakai lebih banyak (Mapbox Standard). Lisensi proprietary: periksa ketentuan penggunaan di aplikasi desktop sebelum dipakai |

API MapLibre dan Mapbox hampir sama, jadi beralih di kemudian hari tidak memerlukan penulisan ulang besar. Ini juga alasan tambahan memilih Electron: mesin WebGL-nya sama di 3 OS, sehingga tampilan 3D konsisten.

---

## 6. Audit dependensi: yang dibawa, diganti, dibuang

Ini inti permintaan "hanya bawa yang dibutuhkan". Status berdasarkan pemakaian nyata di `backend/app/` dan jalur kode yang dipanggil.

### 6.1 Backend Python

| Paket | Dipakai oleh | Keputusan core | Alasan |
|---|---|---|---|
| fastapi, uvicorn, pydantic, pydantic-settings, python-multipart | `backend/app` | **Bawa** | Kerangka API |
| numpy | transform citra | **Bawa** | — |
| opencv-python-headless | transform citra (remap, resize) | **Bawa** (v1) | Kandidat diganti di Fase 5 |
| Pillow | streetlevel, simpan gambar | **Bawa** | Kecil |
| requests | provider | **Bawa** | — |
| onnxruntime | — (baru) | **Tambah** | Menggantikan torch untuk inferensi |
| pytest, httpx | tes | **Dev saja** | Tidak masuk installer |
| torch, torchvision | ZenSVI CV | **Buang dari core** → engine opsional | Diganti ONNX |
| transformers, safetensors | Mask2Former via ZenSVI | **Buang dari core** | Diganti ONNX |
| huggingface_hub | unduh model persepsi; `GSDownloader` | **Bawa** (kecil, ±5 MB) | Dipakai juga oleh downloader Global Streetscapes |
| pandas, geopandas, Shapely, pyproj, networkx, osmnx | `zensvi.download` (Mapillary, KartaView) | **Bawa** | Keputusan 0.1: downloader ZenSVI tetap dipakai. Gunakan wheel biner resmi (GEOS/PROJ sudah di dalam wheel); jangan pasang `fiona`/GDAL sistem |
| mercantile, mapbox-vector-tile, vt2geojson, haversine, turfpy, geojson, requests-toolbelt, tenacity, tqdm | `zensvi.download` | **Bawa** | Kecil; dibutuhkan downloader |
| scipy, scikit-learn, pytorch-lightning | `zensvi.cv` | **Buang dari core** | Tidak dipakai jalur download |
| aiohttp, protobuf | `streetlevel` (Google) | **Bawa** | Keputusan 0.1: Google tetap dipakai |
| pyfrpc | `streetlevel.mapy` | **Buang** | Provider Mapy tidak dipakai |
| `libs/streetlevel` | Google SV | **Bawa sebagian** (`streetview/` + modul bersama) | Modul lain (kakao, naver, yandex, …) tidak dipakai |
| `libs/ZenSVI-main` | segmentasi, persepsi, downloader | **Bawa `zensvi.download` + `zensvi.utils` saja**; `zensvi.cv` dikecualikan (`--exclude-module torch torchvision transformers`) | `zensvi/__init__.py` tidak mengimpor `cv`, jadi downloader bisa dipakai tanpa PyTorch. `zensvi.cv` dipakai saat ekspor model (sekali, di mesin pengembang) dan sebagai engine opsional |

### 6.2 Frontend

| Paket | Keputusan |
|---|---|
| react, react-dom, maplibre-gl | Bawa |
| @turf/turf | Ganti dengan modul spesifik (`@turf/area`, `@turf/circle`, …) agar bundle lebih kecil |
| geist (font) | Bawa, sertakan file font lokal (tidak bergantung CDN) |
| Basemap `tile.openstreetmap.org`, glyph `demotiles.maplibre.org` | Ganti — lihat R4 |

---

## 7. Model AI

### 7.1 Inventaris sekarang

| Fungsi | Model | Parameter | Ukuran (fp32) | Lisensi data latih |
|---|---|---|---|---|
| Segmentasi | `facebook/mask2former-swin-tiny-cityscapes-semantic` | ±47 jt | ±190 MB | Cityscapes: **non-komersial** |
| Persepsi ×6 | `seshing/placepulse` (ResNet-50 + FC) | ±26 jt × 6 | ±105 MB × 6 ≈ **630 MB** | Place Pulse 2.0: cek |

### 7.2 Strategi core

1. **Ekspor ke ONNX sekali, di mesin pengembang** (bukan di komputer pengguna). Skrip ekspor disimpan di repo (`tools/export_models/`), memakai ZenSVI + PyTorch.
2. **Kuantisasi INT8** (dynamic/static quantization ONNX Runtime): ukuran turun ±4×, akurasi biasanya turun < 1–2 poin. Wajib divalidasi (7.4).
3. **Model tidak dimasukkan ke installer** kecuali model segmentasi default. Model lain diunduh dari GitHub Releases/Hugging Face saat pertama dipakai, diverifikasi SHA-256, dan disimpan di `models/` folder data pengguna.

### 7.3 Kandidat model segmentasi core

| Kandidat | Perkiraan ukuran INT8 | Ekspor ONNX | Catatan |
|---|---|---|---|
| A. Mask2Former Swin-Tiny Cityscapes (yang sekarang) | ±50 MB | **Berisiko** (multi-scale deformable attention) | Hasil identik dengan prototipe jika ekspor berhasil |
| B. SegFormer-B2 Cityscapes (`nvidia/segformer-b2-finetuned-cityscapes-1024-1024`) | ±30 MB | Mudah, didukung resmi | Kelas Cityscapes sama → GVI/BVI/SVI/RVI tetap dihitung dengan cara yang sama |
| C. SegFormer-B0 Cityscapes | ±4 MB | Mudah | Sangat kecil dan cepat, akurasi lebih rendah |

**Rencana (diperbarui sesuai keputusan 0.1):** MVP langsung memakai **B (SegFormer-B2)** sebagai default karena ekspornya paling mudah dan cepat; C sebagai mode "cepat". Kandidat A (Mask2Former) hanya dicoba setelah MVP rilis. Pengelompokan kelas (`group_segmentation_ratios`) tidak berubah karena ketiganya memakai label Cityscapes.

### 7.4 Kriteria validasi model

Gunakan set uji minimal 100 gambar jalan (campuran Indonesia dan internasional). Model ONNX lolos jika dibandingkan model PyTorch asli:

- selisih rata-rata absolut GVI, BVI, SVI, RVI **≤ 0,02** (2 poin persentase) per gambar;
- korelasi Pearson per indeks **≥ 0,95**;
- persepsi: selisih skor rata-rata **≤ 0,3** (skala 0–10) dan korelasi **≥ 0,95**.

Hasil validasi disimpan di repo sebagai laporan, agar dapat dikutip dalam publikasi.

Untuk MVP, kriteria ini **dilaporkan, bukan syarat rilis** (keputusan 0.1). Jika hasilnya di bawah kriteria, aplikasi tetap rilis dan perbedaannya dicantumkan di catatan rilis serta di metadata ekspor.

### 7.5 Persepsi

- 6 model diekspor dan dikuantisasi → perkiraan ±27 MB per model, ±160 MB total.
- Diunduh **per dimensi** saat dipilih. Pengguna yang hanya butuh "safety" cukup mengunduh ±27 MB.
- Masa depan (Could): satu backbone bersama + 6 kepala (distilasi), perkiraan ±35 MB untuk keenam dimensi.

### 7.6 Paket model (plugin)

Setiap model selain segmentasi default adalah **paket model** terpisah. Cara kerjanya untuk pengguna:

1. Pengguna memilih analisis, misalnya "Persepsi: Safety".
2. Jika paketnya belum ada, aplikasi menampilkan "Model Safety belum terpasang (27 MB)" + tombol **Unduh model**.
3. Paket diunduh, diperiksa keasliannya (SHA-256), lalu disimpan di `models/<id-paket>/` dalam folder data pengguna (bagian 10.1).
4. Paket bisa dihapus dari Model Manager untuk menghemat ruang. Analisis yang membutuhkannya akan meminta unduh ulang.

Isi satu paket:

```
models/perception-safety/
  model.onnx          # bobot model
  manifest.json       # id, versi, tugas, label/dimensi, ukuran input, lisensi, sumber, sha256
```

```jsonc
// manifest.json
{
  "id": "perception-safety",
  "version": "1.0.0",
  "task": "perception",
  "outputs": ["safety"],
  "input": { "width": 384, "height": 384, "mean": [0.485, 0.456, 0.406], "std": [0.229, 0.224, 0.225] },
  "license": "lihat sumber",
  "source": "https://huggingface.co/seshing/placepulse",
  "sha256": "<diisi saat rilis>"
}
```

Daftar paket yang tersedia dibaca dari satu file katalog (`catalog.json`) di GitHub Releases, sehingga model baru dapat ditambahkan **tanpa merilis ulang aplikasi**. Paket model berbeda dari engine opsional (bagian 8): paket model hanya berisi file model untuk Engine Core (kecil), sedangkan engine opsional berisi library Python lengkap (besar).

---

## 8. Engine opsional (memilih library populer)

### 8.1 Konsep

UrbanSense punya **Engine Core** bawaan (ONNX) yang selalu ada. Di atasnya, pengguna dapat memasang **engine opsional** dari Engine Manager, misalnya:

| Engine | Isi | Perkiraan ukuran | Kegunaan |
|---|---|---|---|
| **ZenSVI Full** | ZenSVI + PyTorch CPU + transformers | 1–2 GB | Semua model ZenSVI: Mapillary Vistas, panoptic, depth, object detection, places365, cuaca, dll. |
| **ZenSVI Full (GPU NVIDIA)** | sama, PyTorch CUDA (Windows/Linux) | 3–5 GB | Proses ratusan–ribuan gambar |
| Engine lain (Could) | mis. Ultralytics YOLO untuk deteksi objek | bervariasi | — |

### 8.2 Aturan wajib

1. **Core tidak pernah bergantung pada engine opsional.** Jika engine gagal dipasang, rusak, atau dihapus, semua fitur "Must" tetap berjalan dengan Engine Core.
2. Engine dipasang di `engines/<nama>/` folder data pengguna menggunakan `uv`, dengan versi paket terkunci (lockfile) agar hasil dapat direproduksi.
3. Engine berjalan sebagai **proses terpisah**; crash engine tidak menjatuhkan aplikasi.
4. Hasil selalu mencatat engine, model, dan versi yang dipakai (metadata ekspor) untuk keperluan sitasi ilmiah.

### 8.3 Kontrak engine

Setiap engine menyediakan manifest dan satu titik masuk CLI:

```jsonc
// engines/zensvi-full/engine.json
{
  "id": "zensvi-full",
  "version": "1.0.0",
  "capabilities": [
    { "task": "segmentation", "models": ["cityscapes-semantic", "mapillary-semantic"] },
    { "task": "perception", "dimensions": ["safety", "lively", "wealthy", "beautiful", "boring", "depressing"] }
  ],
  "entrypoint": "python -m urbansense_engine"
}
```

```
urbansense_engine run --task segmentation --model mapillary-semantic \
    --input <folder gambar> --output <folder hasil> --device cpu
```

Keluaran wajib: `results.json` berisi `{ "<sample_id>": { "<label>": <rasio>, ... } }` (segmentasi) atau `{ "<sample_id>": { "<dimensi>": <skor> } }` (persepsi), ditambah gambar overlay opsional. Backend core memetakan keluaran ini dengan fungsi yang sama dengan Engine Core.

---

## 9. Anggaran ukuran

Semua angka adalah **perkiraan** dan diukur ulang di Fase 0.

| Komponen | Terpasang | Masuk installer? |
|---|---|---|
| Electron runtime | 90–110 MB | Ya |
| Frontend (React + MapLibre + font) | 3–5 MB | Ya |
| Python runtime (dibekukan) | 15–20 MB | Ya |
| numpy | 20–30 MB | Ya |
| opencv-python-headless | 40–60 MB | Ya |
| onnxruntime (CPU) | 15–25 MB | Ya |
| FastAPI + pydantic + uvicorn + requests + Pillow | 15–20 MB | Ya |
| Downloader ZenSVI + pandas, geopandas, shapely, pyproj, networkx, osmnx, dll. | 120–180 MB | Ya (keputusan 0.1) |
| `streetlevel` + aiohttp + protobuf | 10–15 MB | Ya |
| Model segmentasi default (SegFormer-B2 INT8) | ±30 MB | Ya |
| **Total core terpasang** | **±360–480 MB** | Installer terkompresi ±200–300 MB |
| Paket persepsi (6 model INT8) | +±160 MB | Tidak, diunduh saat dipakai |
| Engine ZenSVI Full | +1–2 GB | Tidak, opsional |

**Aturan anggaran:** CI gagal jika installer core melebihi **300 MB** atau ukuran terpasang melebihi **500 MB**. Ini mencegah library besar (terutama PyTorch) ikut masuk tanpa disadari.

### 9.1 Ukuran terukur (build macOS arm64, 29 Oktober 2026)

| Bagian | Terpasang | Penjelasan |
|---|---|---|
| Electron (Chromium + Node.js) | 265 MB | "Browser" yang dibawa aplikasi. Ukurannya tetap, berapa pun fitur aplikasi |
| Frontend (`app.asar`) | 96 MB → 1,4 MB | Library JS sebelumnya ikut terbawa dua kali. Diperbaiki 29 Okt (dependensi dipindah ke `devDependencies`, font Geist dihapus) |
| OpenCV (`cv2`) | 118 MB | Baca/tulis/transformasi gambar panorama |
| ONNX Runtime | 70 MB | Mesin inferensi model AI (pengganti PyTorch ±2 GB) |
| `pyogrio` (GDAL) | 59 MB | Ikut terbawa oleh `geopandas` yang dibutuhkan downloader ZenSVI |
| SciPy | 32 MB | Dibutuhkan `streetlevel` (Google Street View) |
| Model segmentasi | 27 MB | Dibundel agar segmentasi langsung jalan tanpa internet |
| Python, pandas, pyproj, numpy, Pillow, dll. | ±90 MB | Runtime Python dan library data |
| **Total terpasang** | **821 MB → 718 MB** | dmg 308 MB → 286 MB setelah perbaikan frontend |

Aplikasi lain bisa jauh lebih kecil karena (a) memakai komponen bawaan OS, bukan membawa Chromium sendiri, dan (b) tidak membawa mesin AI dan library geospasial. Penghematan berikutnya, urut dari yang paling besar: tulis ulang downloader Mapillary/KartaView dengan `requests` sehingga `geopandas`/`pyogrio` tidak terbawa (−80 MB), OpenCV versi minimal (−60 MB), atau pindah ke Tauri (−250 MB, bagian 5.3).

**Ruang optimasi setelah MVP:** library geospasial adalah porsi terbesar. Jika nanti dibutuhkan, downloader Mapillary/KartaView dapat ditulis ulang dengan `requests` saja untuk menghemat ±120–180 MB.

---

## 10. Data, privasi, dan penyimpanan

### 10.1 Lokasi data

| OS | Folder data pengguna |
|---|---|
| Windows | `%APPDATA%\UrbanSense\data\` |
| macOS | `~/Library/Application Support/UrbanSense/data/` |
| Linux | `~/.config/UrbanSense/data/` (folder `userData` bawaan Electron) |

Isi folder `data/`:

| Subfolder | Isi | Sifat |
|---|---|---|
| `urbansense/job_*/` | Citra, tampilan hasil transformasi, overlay segmentasi, `job.json` | Sementara. Dihapus setelah 60 menit, saat job baru dibuat |
| `models/` | Paket model ONNX yang diunduh | Permanen sampai dihapus |
| `osm/` | File `.osm.pbf` Geofabrik + cache hasil per area | Permanen (cache) |

API key yang diingat disimpan terenkripsi di `secrets.json`, satu tingkat di atas `data/`.

Folder ini menggantikan `backend/tmp/urbansense` dan `libs/ZenSVI-main/models`. Pengguna dapat memindahkannya (mis. ke drive eksternal) dari Pengaturan.

### 10.2 Kebijakan data

- **Citra mentah = data sementara** (sesuai prinsip README sekarang). Dihapus otomatis setelah TTL (default 60 menit setelah job selesai, dapat diatur) dan saat aplikasi ditutup jika pengguna memilih.
- **Hasil turunan (indeks, skor) = data permanen** dan disimpan dalam proyek/ekspor.
- Tidak ada telemetri secara default. Laporan crash hanya dikirim jika pengguna mengizinkan (opt-in).
- Panggilan jaringan hanya ke: provider imagery yang dipilih, Overpass, server basemap, sumber unduhan model/engine, dan server pembaruan.

---

## 11. Kebutuhan non-fungsional

| Aspek | Kebutuhan |
|---|---|
| OS | Windows 10/11 x64; macOS 12+ (Apple Silicon & Intel); Ubuntu 22.04+ / Debian 12+ / Fedora 39+ x64 (AppImage universal + `.deb`) |
| Perangkat minimum | CPU 4 core, RAM 8 GB, ruang kosong 1 GB (core + cache) |
| Waktu buka aplikasi | ≤ 5 detik hingga peta tampil; sidecar siap ≤ 10 detik |
| Kecepatan segmentasi (CPU, gambar 1024×512) | ≤ 2 detik/gambar pada laptop 4 core 2020-an (target, diukur di Fase 0) |
| Batas default | 200 titik per job (sesuai `max_points_per_job`), dapat dinaikkan di Pengaturan |
| Ketahanan | Proses analisis dapat dibatalkan; crash sidecar terdeteksi dan sidecar dijalankan ulang otomatis; error ditampilkan dalam bahasa yang dipahami pengguna |
| Akselerasi | Opsional (Could): ONNX Runtime CoreML (macOS) & DirectML (Windows) |
| Bahasa antarmuka | Indonesia & Inggris (Should) |
| Aksesibilitas | Navigasi keyboard dasar dan kontras teks memenuhi WCAG AA (Should) |

---

## 12. Pengemasan, distribusi, dan pembaruan

| OS | Format | Penandatanganan | Catatan untuk pemilik produk |
|---|---|---|---|
| Windows | `.exe` (NSIS installer) | Sertifikat code signing (OV/EV) atau Azure Trusted Signing | Tanpa tanda tangan, Windows SmartScreen menampilkan peringatan "unrecognized app". Pengguna masih bisa memasang via "More info → Run anyway" |
| macOS | `.dmg` (build terpisah arm64 & x64, atau universal) | Apple Developer ID + notarization (USD 99/tahun) | Tanpa ini, macOS menampilkan peringatan dan pengguna harus membuka lewat Privacy & Security. Untuk v1 cukup dengan panduan (12.1) |
| Linux | `.AppImage` + `.deb` | Tidak wajib | AppImage berjalan di hampir semua distro tanpa instalasi |

### 12.1 Strategi tanpa biaya untuk v1 (keputusan 0.1)

Biaya penandatanganan **bukan karena Electron**. Aturan ini berlaku sama untuk Tauri, Qt, Python, atau teknologi apa pun, karena yang memeriksa adalah macOS dan Windows. Yang perlu diketahui:

- **Mengembangkan dan menjalankan di komputer sendiri: gratis**, di semua OS, tanpa akun apa pun.
- **Membagikan ke orang lain tanpa tanda tangan: bisa**, tetapi pengguna melihat peringatan sekali saat pertama membuka:

| OS | Yang dilihat pengguna | Cara membuka (masuk ke panduan instalasi) |
|---|---|---|
| macOS | "UrbanSense tidak dapat dibuka karena pengembangnya tidak dapat diverifikasi" | Klik kanan aplikasi → Open. Di macOS 15 ke atas: System Settings → Privacy & Security → **Open Anyway** |
| Windows | "Windows protected your PC" (SmartScreen) | Klik **More info** → **Run anyway** |
| Linux | Tidak ada peringatan | AppImage: centang "Allow executing as program" |

Rencana:

1. **v1 (mahasiswa, gratis):** rilis tanpa tanda tangan + halaman panduan instalasi bergambar untuk tiap OS. Biaya: Rp 0.
2. **Opsi gratis untuk Windows:** SignPath Foundation menyediakan code signing gratis untuk proyek open source. Hanya berlaku jika kode UrbanSense dipublikasikan sebagai open source (Q6).
3. **Saat masuk tahap berbayar:** daftar Apple Developer Program (USD 99/tahun) untuk notarization macOS, dan Azure Trusted Signing (±USD 10/bulan) untuk Windows. Konfigurasi CI disiapkan sejak awal sehingga cukup menambahkan kredensial.

### 12.2 Pembaruan

- **Pembaruan otomatis:** `electron-updater` dengan GitHub Releases sebagai sumber (gratis).
- **Pipeline rilis:** tag `v*` di GitHub → Actions membangun sidecar (PyInstaller) di tiap OS → electron-builder mengemas → uji asap otomatis (buka aplikasi, panggil `/api/health`, jalankan segmentasi pada 3 gambar contoh) → unggah ke Releases. Langkah tanda tangan dilewati otomatis jika kredensial belum diisi.

---

## 13. Kontrak API internal

Endpoint yang sudah ada **dipertahankan** agar frontend tidak perlu banyak diubah:

```
GET    /api/health
POST   /api/sampling/radius
POST   /api/sampling/upload-csv
POST   /api/sampling/upload-geojson
POST   /api/import/provider
GET    /api/imagery/preview/{job_id}/{sample_id}
POST   /api/analysis/segmentation
GET    /api/analysis/segmentation/preview/{job_id}/{sample_id}
POST   /api/analysis/perception
GET    /api/report/{job_id}
GET    /api/export/{job_id}.geojson | .csv
DELETE /api/jobs/{job_id}
```

Endpoint **baru**:

```
GET    /api/jobs/{job_id}/progress        # persen, langkah, bisa dibatalkan
POST   /api/jobs/{job_id}/cancel
GET    /api/models                        # daftar model, ukuran, status terpasang
POST   /api/models/{model_id}/download    # dengan progres
DELETE /api/models/{model_id}
GET    /api/engines                       # core + engine opsional terpasang
POST   /api/engines/{engine_id}/install
DELETE /api/engines/{engine_id}
GET    /api/settings | PUT /api/settings
```

Perubahan perilaku:

- `analysis/segmentation` dan `analysis/perception` menerima parameter `engine` (default `core`) dan `model`.
- Proses panjang berjalan di background worker; respons awal mengembalikan `job_id`, lalu frontend memantau `/progress`. Sekarang prosesnya sinkron dan dapat time-out pada data besar.
- `mock_processing` default **false** di build desktop; mode mock hanya untuk pengembangan dan tes.

---

## 14. Roadmap

### 14.0 Jalur cepat MVP (prioritas sekarang)

Karena waktu mepet, MVP memotong lingkup ke hal minimum agar **aplikasi bisa dipasang dan dipakai mahasiswa di 3 OS**. Semua yang tidak ada di daftar "Masuk MVP" menunggu fase berikutnya.

| Masuk MVP | Ditunda |
|---|---|
| Electron + sidecar FastAPI (PyInstaller) di Windows, macOS, Linux | Engine opsional (bagian 8) |
| Frontend yang sudah ada, dengan API URL dari Electron + token Lampiran A, title bar menyatu, status bar | Rail alur kerja, inspector, command palette (Lampiran A.2) |
| Sampling: radius, CSV, GeoJSON; folder foto lokal | — (Shapefile dan simpan proyek dibatalkan, keputusan 0.2) |
| Provider: OSM, Mapillary & KartaView (ZenSVI), Google (`streetlevel`) | Global Streetscapes, AMS |
| Segmentasi: SegFormer-B2 ONNX, dibundel | Mask2Former ONNX, akselerasi GPU |
| Persepsi: 6 paket model ONNX yang diunduh saat dipakai | Model Manager lengkap (MVP: unduh otomatis + daftar sederhana di Pengaturan) |
| Ekspor CSV / GeoJSON lewat dialog Save native | GeoPackage, PNG peta, laporan PDF |
| Folder data pengguna + pembersihan TTL | Auto-update |
| Build CI 3 OS, tanpa tanda tangan + panduan instalasi; peta 2D/3D | Code signing, Tauri |

**Urutan kerja MVP:**

1. **Model:** ekspor SegFormer-B2 dan 6 model persepsi ke ONNX (sekali, di Mac pengembang). Unggah ke GitHub Releases.
2. **Backend:** ganti `run_zensvi_segmentation`/`run_zensvi_perception` dengan inferensi ONNX; pindahkan folder data ke folder pengguna; `mock_processing=false`; bind `127.0.0.1` + token. Downloader tetap memanggil ZenSVI.
3. **Bekukan backend** dengan PyInstaller di macOS (kecualikan torch/transformers), pastikan semua endpoint berjalan.
4. **Shell Electron:** jalankan sidecar, kirim port + token ke frontend, matikan sidecar saat aplikasi ditutup.
5. **CI GitHub Actions:** build Windows, macOS (arm64 + x64), Linux; uji asap; unggah installer ke Releases.
6. **Panduan instalasi** (bagian 12.1) + uji di satu mesin bersih per OS.

**Selesai jika:** kriteria penerimaan 15.1 terpenuhi di ketiga OS.

### 14.1 Fase lanjutan

Setiap fase punya kriteria selesai. Fase berikutnya dimulai setelah kriteria terpenuhi. Pekerjaan yang sudah selesai di MVP dilewati.

### Fase 0 — Spike dan validasi teknis
- Ekspor Mask2Former (kandidat A) dan SegFormer-B2 (kandidat B) ke ONNX + INT8.
- Ekspor 1 model persepsi ke ONNX + INT8.
- Jalankan validasi 7.4 pada ≥ 100 gambar.
- Bekukan backend minimal (FastAPI + onnxruntime) dengan PyInstaller di macOS; ukur ukuran.

**Selesai jika:** perbandingan model terhadap kriteria 7.4 terdokumentasi, dan sidecar beku ≤ 350 MB berjalan di macOS.

### Fase 1 — Core backend ramping
- Engine Core ONNX untuk segmentasi dan persepsi (menggantikan `run_zensvi_*`).
- Downloader Mapillary & KartaView tetap lewat `zensvi.download` (keputusan 0.1).
- Folder data pengguna, TTL cleanup, background job + progress + cancel.
- `requirements-core.txt` baru (tanpa torch/transformers); requirements CV lama dipindah ke engine opsional.

**Selesai jika:** seluruh tes backend lulus tanpa torch/transformers terpasang, dan alur skenario inti (bagian 3) berjalan end-to-end di mode dev.

### Fase 2 — Aplikasi desktop
- Shell Electron: menjalankan/menghentikan sidecar, port acak + token, deteksi crash.
- Dialog file native, Pengaturan, Model Manager.
- Frontend: URL API dari Electron (bukan `VITE_URBANSENSE_API_URL`), layar "menyiapkan mesin analisis".
- Terapkan tata letak dan token desain dari Lampiran A (panel alur kerja, inspector, status bar, command palette, mode terang/gelap).

**Selesai jika:** aplikasi berjalan dari folder build lokal di macOS tanpa Python terpasang di sistem.

### Fase 3 — Pengemasan 3 OS
- GitHub Actions matrix, electron-builder, pemeriksaan anggaran ukuran.
- Code signing macOS (notarization) dan Windows saat tier berbayar dimulai (12.1). Sebelum itu, rilis tanpa tanda tangan + panduan instalasi.
- Uji asap otomatis di tiap OS.

**Selesai jika:** installer untuk Windows, macOS, dan Linux terpasang dan menjalankan segmentasi di mesin bersih (VM) tanpa langkah manual.

### Fase 4 — Engine opsional dan persepsi lengkap
- Engine Manager + pemasangan `uv`.
- Engine "ZenSVI Full" dengan kontrak bagian 8.3.
- Paket 6 model persepsi yang diunduh per dimensi.

**Selesai jika:** pengguna dapat memasang, memakai, dan menghapus ZenSVI Full, dan core tetap berjalan normal setelah engine dihapus.

### Fase 5 — Penyempurnaan
- Auto-update, simpan/buka proyek, impor Shapefile, folder foto lokal.
- Akselerasi CoreML/DirectML.
- Evaluasi: ganti OpenCV dengan numpy murni; evaluasi Tauri; basemap offline (PMTiles).

---

## 15. Kriteria penerimaan v1

### 15.1 MVP

1. Di mesin Windows, macOS, dan Linux yang bersih, pengguna dapat: install (mengikuti panduan 12.1) → buka → unggah `sample data/csv_POI_sample.csv` → unduh imagery Mapillary → jalankan segmentasi → ekspor CSV, **tanpa membuka terminal dan tanpa memasang Python**.
2. Persepsi berjalan setelah paket modelnya diunduh dari dalam aplikasi.
3. ~~Installer core ≤ 300 MB, terpasang ≤ 500 MB.~~ Dilonggarkan untuk v1 (keputusan 0.2); ukuran terukur dicatat di bagian 9.1.
4. Tidak ada citra mentah tersisa setelah TTL habis.
5. Sidecar tidak dapat diakses dari luar `127.0.0.1` dan menolak request tanpa token.

### 15.2 v1 lengkap

Semua kriteria MVP, ditambah:

1. Hasil GVI/BVI/SVI/RVI memenuhi kriteria validasi 7.4, atau perbedaannya terdokumentasi.
2. Menghapus engine opsional tidak memengaruhi fitur core.
3. GUI mengikuti Lampiran A.

---

## 16. Risiko dan mitigasi

| ID | Risiko | Dampak | Mitigasi |
|---|---|---|---|
| R1 | **Lisensi model:** Cityscapes dan Mapillary Vistas hanya untuk penggunaan non-komersial | Rendah untuk v1 gratis (mahasiswa); **tinggi saat tier berbayar dimulai** | v1 gratis: aman. Sebelum tier berbayar: ganti model segmentasi dengan yang data latihnya mengizinkan penggunaan komersial, atau latih ulang. Tampilkan lisensi tiap model di `manifest.json` |
| R2 | **Google Street View via `streetlevel`** memakai API tidak resmi dan melanggar Ketentuan Layanan Google | Sedang untuk v1; tinggi saat berbayar. Google dapat memblokir akses kapan saja | **Diterima untuk v1** (keputusan 0.1). Isolasi di adapter tersendiri supaya mudah dinonaktifkan atau diganti Street View Static API resmi sebelum tier berbayar |
| R3 | Ekspor ONNX Mask2Former gagal atau hasil menyimpang | Sedang | Kandidat B/C (SegFormer) sudah disiapkan; diputuskan di Fase 0 |
| R4 | **Kebijakan tile OSM:** `tile.openstreetmap.org` melarang penggunaan berat oleh aplikasi; glyph dari `demotiles.maplibre.org` tidak untuk produksi | Sedang: basemap bisa diblokir | Pakai penyedia basemap dengan paket gratis yang mengizinkan aplikasi (mis. OpenFreeMap, MapTiler, Stadia) atau PMTiles; sertakan atribusi |
| R5 | Antivirus Windows menandai binary PyInstaller | Sedang | Mode `--onedir`, code signing, laporkan false positive ke vendor |
| R6 | Tanpa tanda tangan, sebagian pengguna ragu atau gagal membuka aplikasi | Sedang | Panduan instalasi bergambar (12.1); tanda tangan saat tier berbayar dimulai |
| R7 | Akurasi INT8 di bawah kriteria | Sedang | Gunakan FP16 atau FP32 untuk model yang gagal (ukuran naik, tetap jauh di bawah PyTorch) |
| R8 | Perubahan API Mapillary/KartaView | Sedang | Adapter provider terisolasi, tes kontrak dengan respons rekaman |
| R9 | `libs/streetlevel` tidak menyertakan file LICENSE | Rendah | Tambahkan lisensi upstream saat vendoring |

---

## 17. Pertanyaan terbuka (perlu keputusan pemilik produk)

| ID | Pertanyaan | Dampak |
|---|---|---|
| Q1 | ~~Gratis atau komersial?~~ **Terjawab:** freemium; v1 gratis | — |
| Q2 | ~~Google Street View?~~ **Terjawab:** tetap via `streetlevel` untuk v1 | — |
| Q3 | ~~Apple Developer?~~ **Terjawab:** ditunda sampai tahap berbayar (12.1) | — |
| Q4 | ~~Persepsi v1?~~ **Terjawab:** masuk MVP sebagai paket model | — |
| Q7 | Mekanisme tier berbayar: batas luas wilayah, jumlah titik, atau jumlah job per bulan? Bagaimana lisensi diperiksa (kunci lisensi offline atau aktivasi online)? | Di luar MVP, tetapi memengaruhi desain Pengaturan dan batas `max_points_per_job` / `max_radius_km` |
| Q5 | Bahasa antarmuka default: Indonesia atau Inggris? | Teks UI dan dokumentasi |
| Q6 | Lisensi kode UrbanSense sendiri (MIT, GPL, tertutup)? | Kompatibilitas dengan ZenSVI (MIT) dan model |

---

## 18. Glosarium

| Istilah | Arti |
|---|---|
| **Inferensi** | Menjalankan model yang sudah dilatih untuk menghasilkan prediksi. UrbanSense hanya butuh ini |
| **Training** | Melatih model dari data. Butuh PyTorch penuh; tidak dilakukan di aplikasi |
| **ONNX** | Format file model standar yang bisa dijalankan tanpa PyTorch |
| **ONNX Runtime** | Program kecil (±20 MB) untuk menjalankan model ONNX |
| **Kuantisasi INT8** | Menyimpan bobot model dengan angka 8-bit, bukan 32-bit; ukuran ±4× lebih kecil |
| **Sidecar** | Program pendamping yang dijalankan aplikasi utama di belakang layar (di sini: backend Python) |
| **Electron** | Kerangka untuk membuat aplikasi desktop dari teknologi web |
| **PyInstaller** | Alat yang membekukan program Python beserta library-nya menjadi satu program yang bisa dijalankan tanpa Python |
| **`uv`** | Alat kecil untuk memasang Python dan paketnya secara otomatis (dipakai untuk engine opsional) |
| **Code signing / notarization** | Tanda tangan digital agar Windows/macOS mempercayai aplikasi |
| **TTL** | *Time to live*: berapa lama file sementara disimpan sebelum dihapus otomatis |
| **GVI / BVI / SVI / RVI** | Green / Building / Sky / Road View Index: proporsi piksel vegetasi, bangunan, langit, jalan dalam citra |

---

## Lampiran A — Rekomendasi desain GUI

Arah: **minimalis, bersih, terasa seperti aplikasi desktop modern** (referensi pola: Linear, Things, Raycast, Figma). Prinsip utamanya: antarmuka diam dan rapi, **peta dan data yang bicara**.

### A.1 Prinsip

1. **Peta adalah halaman.** Peta mengisi seluruh jendela. Panel lain melayang di atasnya dan bisa disembunyikan. Tidak ada layout "dashboard" (sidebar + kartu statistik + grafik) karena tugas utama pengguna adalah membaca pola spasial, bukan memantau angka.
2. **Warna hanya untuk data.** Bingkai aplikasi (panel, tombol, teks) hampir monokrom. Warna dipakai untuk satu hal: kelas segmentasi dan skor di peta. Saat pengguna melihat hijau, artinya selalu vegetasi.
3. **Alur kerja terlihat sebagai urutan.** Proses UrbanSense memang berurutan (Area → Citra → Analisis → Hasil → Ekspor), jadi penomoran langkah di panel kiri memang berisi informasi, bukan dekorasi.
4. **Terasa native di tiap OS.** Title bar menyatu dengan jendela (traffic light macOS, tombol jendela Windows), mengikuti mode terang/gelap OS, memakai font sistem, dan pintasan keyboard standar (`Cmd`/`Ctrl`).
5. **Setiap state punya arah.** Kosong, memuat, dan gagal selalu menjelaskan penyebab dan langkah berikutnya.

### A.2 Tata letak jendela utama

```
┌──────────────────────────────────────────────────────────────────────────┐
│ ● ● ●   Proyek: Koridor Sudirman            [ Cari atau perintah  ⌘K ]   │  title bar menyatu
├───────────────┬──────────────────────────────────────────┬───────────────┤
│ 1 Area      ✓ │                                          │ Titik P014    │
│   Radius 800 m│                                          │ ───────────── │
│               │                                          │ [ citra 360 ] │
│ 2 Citra     ✓ │                                          │ [ overlay   ] │
│   Mapillary   │              P E T A                     │               │
│   86 titik    │        (titik berwarna sesuai            │ Vegetasi  0,31│
│               │         indeks yang dipilih)             │ Bangunan  0,24│
│ 3 Analisis  ◐ │                                          │ Langit    0,18│
│   Segmentasi  │                                          │ Jalan     0,21│
│   41 / 86     │                                          │ Lainnya   0,06│
│               │                                          │               │
│ 4 Hasil       │   ┌──────────────────────┐               │ Buka citra    │
│ 5 Ekspor      │   │ Indeks: Vegetasi  ▾  │  legenda      │               │
│               │   │ ▁▂▃▅▇  0,05 – 0,48   │               │               │
├───────────────┴───┴──────────────────────┴───────────────┴───────────────┤
│ ● Mesin siap · CPU · SegFormer-B2   │ Segmentasi 41/86   [Batalkan]  │ -6.2088, 106.8456 │
└──────────────────────────────────────────────────────────────────────────┘
  panel kiri 280 px       peta (fleksibel)                   inspector 320 px
```

| Area | Isi | Perilaku |
|---|---|---|
| Panel kiri (Alur kerja) | 5 langkah. Langkah aktif terbuka, sisanya satu baris ringkasan | Bisa diciutkan (`Cmd/Ctrl+\`) |
| Peta | Basemap netral abu-abu + layer data berwarna | Selalu penuh; panel tidak menggeser peta |
| Inspector kanan | Muncul hanya saat titik/fitur dipilih: citra, overlay segmentasi, nilai indeks, skor persepsi | `Esc` menutup |
| Status bar | Status mesin analisis, perangkat (CPU/GPU), model aktif, progres job + Batalkan, koordinat kursor | Titik status hanya untuk state nyata: hijau = siap, kuning = memuat model, merah = mesin berhenti |
| Command palette | Semua aksi: "Jalankan segmentasi", "Ekspor CSV", "Buka pengaturan" | `Cmd/Ctrl+K` |

Layar lain: **pertama kali dibuka** (cek dan unduh model default, pilih folder data), **Model Manager**, **Engine Manager**, **Pengaturan**, dan **Ekspor** (dialog dengan pratinjau kolom). Semuanya memakai satu pola: panel/sheet di atas peta, bukan halaman terpisah.

### A.3 Token desain

**Warna bingkai (mode terang / gelap)**

| Token | Terang | Gelap | Pemakaian |
|---|---|---|---|
| `--surface` | `#FFFFFF` | `#17191A` | Panel |
| `--canvas` | `#F3F4F2` | `#0F1112` | Latar di belakang panel, status bar |
| `--ink` | `#1B1E1D` | `#E8EAE8` | Teks utama |
| `--ink-muted` | `#6A6F6C` | `#9AA09C` | Teks sekunder, label |
| `--line` | `#E3E5E1` | `#2A2D2C` | Garis pemisah, border 1 px |
| `--action` | `#1B1E1D` | `#E8EAE8` | Tombol utama (solid, teks kontras) |
| `--focus` | `#2F6FB0` | `#7FB2E5` | Cincin fokus keyboard saja |

Netralnya sedikit kehijauan-abu (bukan krem hangat dan bukan biru) supaya harmonis dengan basemap kartografi dan warna vegetasi.

**Warna data (bagian paling "berani" dari desain)**

| Kelas / skala | Warna | Catatan |
|---|---|---|
| Vegetasi (GVI) | `#4C8C55` | |
| Bangunan (BVI) | `#A0715A` | |
| Langit (SVI) | `#6EA6CF` | |
| Jalan (RVI) | `#7C7F86` | |
| Lainnya | `#CFCFC9` | |
| Skala sekuensial (satu indeks) | 5 tingkat dari warna kelas, terang → gelap | Untuk mewarnai titik/heatmap |
| Skala divergen (persepsi) | `#B5533C` ← `#EDEDE8` → `#3E7CA8` | Rendah ← netral → tinggi |

Overlay segmentasi di inspector memakai warna kelas yang sama dengan peta, sehingga pengguna langsung menghubungkan gambar dengan angka. Semua warna data diuji kontras minimal 3:1 terhadap basemap terang dan gelap, dan diuji untuk buta warna (vegetasi vs bangunan dibedakan juga oleh kecerahan).

**Tipografi**

| Peran | Font | Alasan |
|---|---|---|
| UI dan teks | Font sistem: SF Pro (macOS), Segoe UI Variable (Windows), Cantarell/Noto Sans (Linux) | Terasa native di tiap OS dan **0 MB** tambahan ke installer, sejalan dengan target ukuran |
| Angka | Font yang sama dengan `font-variant-numeric: tabular-nums` | Kolom angka rata dan tidak "melompat" saat progres berubah |
| Koordinat, ID titik | `ui-monospace` (font mono sistem) | Hanya untuk data yang memang dibaca per karakter |
| Judul laporan ekspor (PDF/PNG) | Satu serif yang dibundel, mis. Newsreader (±100 KB) | Laporan dicetak dan dibaca di luar aplikasi, jadi harus sama di semua OS |

Skala ukuran: 12 (label kecil) · 13 (teks UI) · 15 (judul panel) · 20 (judul layar). Gunakan *sentence case* untuk semua label; hindari label HURUF BESAR dengan spasi lebar.

Ini mengganti setup sekarang (`Geist Sans`, `Geist Mono`, `Geist Pixel Square` di `src/styles/tokens.css`), yang menambah ukuran dan membuat tampilan seragam dengan banyak aplikasi lain yang dibuat AI.

**Bentuk, garis, bayangan**

| Elemen | Aturan |
|---|---|
| Radius | 4 px (input, tombol kecil) · 8 px (panel, kartu) · 0 (peta). Bentuk pil hanya untuk tag status kecil |
| Border | 1 px `--line`. Panel dipisahkan oleh garis, bukan bayangan |
| Bayangan | Hanya untuk elemen yang benar-benar melayang di atas peta (menu, popover, command palette): `0 4px 16px rgb(0 0 0 / 8%)`. Bayangan panel besar sekarang (`0 24px 70px … 16%`) dihapus |
| Transparansi | Panel solid. Blur hanya pada title bar macOS (bawaan OS) |
| Ikon | Satu set: **Phosphor** (weight Regular, 16/20 px), di-*tree-shake* agar hanya ikon terpakai yang masuk bundle. Ikon hanya jika memperjelas aksi; label teks tetap ada |

### A.4 Komponen kunci

| Komponen | Spesifikasi |
|---|---|
| Tombol utama | Solid `--action`, teks kontras, radius 4 px, tinggi 32 px. Satu tombol utama per panel. Label menyebut aksi persisnya: "Jalankan segmentasi", bukan "Proses" |
| Tombol sekunder | Transparan, border 1 px, teks `--ink` |
| Langkah alur kerja | Nomor + nama + ringkasan satu baris. State: belum (abu), aktif (tebal), selesai (tanda centang), berjalan (cincin progres), gagal (teks merah + aksi "Coba lagi") |
| Tabel hasil | Kolom dipilih dari keputusan pengguna: ID titik, indeks yang dipilih, status. Klik baris → peta zoom ke titik + inspector terbuka |
| Legenda | Melayang di kiri bawah peta; skala warna + rentang nilai nyata dari data |
| Progres job | Di status bar dan di langkah aktif: "Segmentasi 41 dari 86 gambar · sisa ±1 menit" + Batalkan |
| Toast | Kanan bawah, hilang sendiri 4 detik, kecuali error (tetap sampai ditutup) |

### A.5 Teks untuk state (contoh)

| State | Teks |
|---|---|
| Belum ada area | "Belum ada area studi. Gambar radius di peta atau impor CSV/GeoJSON." + tombol **Impor file** |
| Mesin analisis memuat | "Menyiapkan mesin analisis…" (status bar kuning) |
| Model belum terunduh | "Model persepsi Safety belum terpasang (27 MB)." + tombol **Unduh model** |
| Mapillary tanpa key | "Mapillary butuh API key. Tambahkan di Pengaturan → Sumber data." + tombol **Buka pengaturan** |
| Sebagian titik gagal | "5 dari 86 titik tidak punya citra dalam radius 50 m. Titik ini dilewati." + **Lihat titik** |
| Mesin berhenti | "Mesin analisis berhenti. Data Anda aman." + **Mulai ulang mesin** |

Tidak ada emoji, tidak ada ilustrasi dekoratif, dan tidak ada angka contoh palsu di layar.

### A.6 Gerak

- Panel inspector masuk/keluar: geser 160 ms, `ease-out`.
- Peta `flyTo` saat memilih titik dari tabel: 600 ms.
- Progres dan cincin langkah berjalan hanya selama job berjalan.
- Tidak ada animasi berulang tanpa pemicu, tidak ada efek muncul saat scroll. Semua gerak dimatikan jika OS meminta *reduce motion*.

### A.7 Aksesibilitas dan kualitas minimum

- Semua aksi bisa dilakukan dengan keyboard; cincin fokus `--focus` selalu terlihat.
- Kontras teks ≥ 4,5:1 (WCAG AA) di mode terang dan gelap.
- Ukuran jendela minimum 1024 × 680; di bawah 1280 px lebar, inspector menimpa panel kiri, bukan menyempitkan peta.
- Teks UI tersedia dalam Bahasa Indonesia dan Inggris (Should, bagian 11).

### A.8 Hal yang sengaja dihindari

Gradient biru-ungu, efek glow, kartu statistik dengan angka besar, bento grid, glassmorphism di semua panel, label huruf besar berjarak lebar, badge "AI Powered", dan bayangan tebal di setiap panel. Pola-pola ini membuat aplikasi terlihat generik, dan tidak membantu pengguna membaca kota.
