import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tu opinión me importa",
  description: "Gestiona opiniones y escucha a tus clientes.",
  icons: { icon: "/images/ico.png" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
