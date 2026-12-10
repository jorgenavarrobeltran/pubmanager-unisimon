# Manifiesto de Logos y Activos Institucionales Intocables (`Fase 0`)

> **Regla global inquebrantable:** Ningún archivo listado en este manifiesto puede ser eliminado, movido, renombrado, recoloreado ni modificado durante la migración a `@juanarenas31/metrik-ui`. Los componentes UI pueden colocar un logo existente dentro de un contenedor nuevo, pero el activo y su bloque de marca permanecen intactos.

## 1. Archivos estáticos congelados (con hash `SHA-256` inicial)

| Ruta relativa | Tamaño | Hash `SHA-256` (16 hex) | Rol institucional |
|---|---:|---|---|
| `public/boletin/header-unisimon-alta-calidad.png` | 148,803 B | `20E279DCB34BD2D5` | Cabezote Universidad Simón Bolívar + Acreditación Alta Calidad |
| `public/boletin/logo-dpto-publicaciones.png` | 15,824 B | `5947FBD903DF21EF` | Logo oficial Departamento de Publicaciones |
| `public/boletin/monograma-unisimon.png` | 89,675 B | `AEB950415154456C` | Monograma oficial Unisimón |
| `public/boletin/qr-bonga.svg` | 1,504 B | `00205A9C747606A6` | QR oficial Repositorio Institucional Bonga |
| `public/boletin/qr-revistas.svg` | 1,509 B | `5853F169D64534AF` | QR oficial Portal OJS de Revistas Unisimón |
| `public/downloads/firma_luis_ortiz.png` | 24,627 B | `C3468F1FF398F69B` | Firma institucional Vicerrectoría (certificados) |
| `public/downloads/footer_image4.png` | 103,291 B | `EF5C000888B45521` | Pie de página oficial certificados USB |
| `public/downloads/header_image1.jpeg` | 769,367 B | `7E5C6839B231830A` | Membrete carta oficial certificados USB |
| `public/editors-school/brochure_cover.png` | 939,340 B | `E9ABC32BB8031533` | Portada oficial Escuela de Editoras y Editores |
| `public/editors-school/team/team_p9_img2.png` | 15,824 B | `5947FBD903DF21EF` | Emblema Dpto. Publicaciones (Escuela Editores) |
| `public/editors-school/team/team_p10_img2.png` | 15,824 B | `5947FBD903DF21EF` | Emblema Dpto. Publicaciones (Escuela Editores) |
| `public/jornadas/edicion-3/invitacion-oficial.png` | 832,675 B | `3651E52730AD58B4` | Afiche oficial 3.ª Jornada de Publicaciones |
| `src/app/favicon.ico` | 25,931 B | `2B8AD2D33455A8F7` | Favicon oficial de la aplicación |

## 2. Identidad oficial del software (`SIGED`) y bloques de marca

- **Nombre oficial corto:** `SIGED`
- **Denominación oficial completa:** `Sistema de Gestión Editorial de Libros y Revistas Científicas de la Universidad Simón Bolívar` (propiedad 100 % del Departamento de Publicaciones — Universidad Simón Bolívar).
- **Activos vectoriales oficiales `SIGED`:** `public/siged-logo.svg`, `src/app/icon.svg` y `src/components/SigedLogo.tsx` (Isotipo *Portal E-Book / Tablet Editorial + Libro Abierto y Píxeles de Ciencia Abierta*).
- `src/components/Sidebar.tsx` — `<SigedLogo />` + `SIGED` + `Universidad Simón Bolívar`
- `src/app/login/page.tsx` — `<SigedLogo />` + `SIGED` + `Sistema de Gestión Editorial de Libros y Revistas Científicas · Universidad Simón Bolívar`
- `src/components/BoletinEditorial2026.tsx:578-621, 1166-1174, 1345-1350, 1995-2002` — Monograma, cabezote Alta Calidad y QRs oficiales (intocable además por reglas `@media print` en `342-389`)
- `src/components/CertificateSignatureModal.tsx:1315-1328, 1481-1549` — Membrete y sello de verificación de certificados
- `src/lib/certificateGenerator.ts:714-731, 915-933` — Generador PDF con membrete oficial USB

## 3. Comando de comprobación obligatoria (Fase 4 y Fase 5)

```powershell
git diff --stat -- public/boletin public/downloads public/editors-school public/jornadas src/app/favicon.ico
```
Resultado exigido: **vacío (`0 files changed`)**.
