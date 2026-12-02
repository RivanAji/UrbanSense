# Memasang UrbanSense

UrbanSense berjalan di Windows, macOS, dan Linux. Tidak perlu memasang Python atau library apa pun.

Unduh installer untuk komputer Anda dari halaman [Releases](https://github.com/RivanAji/UrbanSense/releases):

| Komputer | File |
|---|---|
| Windows 10/11 | `UrbanSense-<versi>-win-x64.exe` |
| Mac Apple Silicon (M1/M2/M3/M4) | `UrbanSense-<versi>-mac-arm64.dmg` |
| Mac Intel | `UrbanSense-<versi>-mac-x64.dmg` |
| Linux (Ubuntu, Debian, Fedora, dll.) | `UrbanSense-<versi>-linux-x86_64.AppImage` atau `.deb` |

Belum yakin Mac Anda yang mana? Klik logo Apple → **About This Mac**. Jika tertulis "Chip Apple M…", pilih arm64; jika "Processor Intel", pilih x64.

UrbanSense versi ini belum ditandatangani secara digital, jadi Windows dan macOS menampilkan peringatan **sekali** saat pertama dibuka. Ini normal untuk aplikasi gratis dari pengembang independen.

## Windows

1. Jalankan file `.exe`.
2. Jika muncul **"Windows protected your PC"**, klik **More info**, lalu **Run anyway**.
3. Ikuti langkah instalasi, lalu buka UrbanSense dari Start menu.

## macOS

1. Buka file `.dmg`, lalu seret **UrbanSense** ke folder **Applications**.
2. Buka UrbanSense dari Applications. macOS akan menampilkan pesan bahwa aplikasi tidak dapat diverifikasi. Klik **Done** (atau **Cancel**).
3. Buka **System Settings → Privacy & Security**, gulir ke bawah, lalu klik **Open Anyway** di samping pesan tentang UrbanSense. Masukkan password Mac Anda jika diminta.
4. Buka UrbanSense lagi dan klik **Open**.

Langkah 2–4 hanya perlu dilakukan sekali.

## Linux

**AppImage** (semua distro):

1. Klik kanan file `.AppImage` → **Properties → Permissions** → centang **Allow executing file as program**.
2. Klik dua kali untuk membuka.

Jika tidak mau terbuka di Ubuntu 22.04 ke atas, pasang `libfuse2`:

```bash
sudo apt install libfuse2
```

**.deb** (Ubuntu/Debian):

```bash
sudo apt install ./UrbanSense-<versi>-linux-amd64.deb
```

## Pertama kali dibuka

- Layar "Menyiapkan mesin analisis…" bisa muncul sampai **1–2 menit** pada pembukaan pertama, karena sistem operasi memeriksa file aplikasi. Pembukaan berikutnya jauh lebih cepat.
- Model segmentasi (Green/Building/Sky/Road View Index) sudah termasuk di dalam aplikasi.
- Model persepsi (Safety, Lively, dll.) diunduh otomatis saat pertama Anda menjalankan analisis persepsi (25–50 MB per dimensi). Butuh koneksi internet saat itu saja.
- Mapillary membutuhkan API key gratis dari [mapillary.com/dashboard/developers](https://www.mapillary.com/dashboard/developers).

## Lokasi data

Data sementara, model yang diunduh, dan log disimpan di:

| OS | Folder |
|---|---|
| Windows | `%APPDATA%\UrbanSense\` |
| macOS | `~/Library/Application Support/UrbanSense/` |
| Linux | `~/.config/UrbanSense/` |

Citra jalan mentah dihapus otomatis 60 menit setelah job dibuat. Jika aplikasi bermasalah, kirim file `sidecar.log` dari folder di atas saat melaporkan.
