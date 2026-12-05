import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "SIGED — Sistema de Gestión Editorial de Libros y Revistas Científicas · Universidad Simón Bolívar",
    short_name: "SIGED",
    description:
      "Sistema de Gestión Editorial de Libros y Revistas Científicas del Departamento de Publicaciones de la Universidad Simón Bolívar.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#FAFBFC",
    theme_color: "#063B27",
    lang: "es-CO",
    icons: [
      {
        src: "/siged-logo.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/boletin/monograma-unisimon.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/favicon.ico",
        sizes: "any",
        type: "image/x-icon",
      },
    ],
  };
}
