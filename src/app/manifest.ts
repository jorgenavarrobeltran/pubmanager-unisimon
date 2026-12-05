import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PubManager 360° — Universidad Simón Bolívar",
    short_name: "PubManager",
    description:
      "Sistema integral de gestión editorial, producción científica Scopus, apoyos APC, traducciones y analítica 360° de la Universidad Simón Bolívar.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#FAFBFC",
    theme_color: "#063B27",
    lang: "es-CO",
    icons: [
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
