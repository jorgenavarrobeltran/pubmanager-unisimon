import type { Metadata } from "next";
import "../globals.css";

export const metadata: Metadata = {
  title: "Iniciar sesión — SIGED Unisimón",
  description: "Inicia sesión en SIGED, Sistema de Gestión Editorial de Libros y Revistas Científicas de la Universidad Simón Bolívar.",
};

export default function LoginLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
