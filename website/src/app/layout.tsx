import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Siaga Irigasi — Portal Admin & Pengelola',
  description:
    'Sistem Monitoring Telemetri Curah Hujan dan Tinggi Muka Air untuk Rekomendasi Bukaan Pintu Irigasi Berbasis AI',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
