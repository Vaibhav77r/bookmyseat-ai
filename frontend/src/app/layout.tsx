import type { Metadata } from 'next';
import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import './globals.css';
import { Providers } from '@/components/Providers';
import { Navbar } from '@/components/Navbar';

export const metadata: Metadata = {
  title: 'BookMySeat AI — Movies, Concerts & Live Events',
  description: 'Dark cinema booking platform with concurrent seat locking, Razorpay Standard Checkout, anti-counterfeit QR/PDF passes, and explainable AI.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="font-sans antialiased bg-[#0b0b10] text-[#faf9fc]">
        <Providers>
          <Navbar />
          <main className="mx-auto w-full max-w-[1240px] px-4 py-6 pb-20 sm:px-6">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
