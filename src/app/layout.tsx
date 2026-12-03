import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Barbería Booya | Citas",
  description: "Consulta los horarios y reserva tu cita en Barbería Booya.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es-MX" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
