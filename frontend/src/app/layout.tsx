import type { Metadata } from 'next';
import './globals.css';
import { AuthProvider } from '@/context/AuthContext';

const PROD_URL = 'https://frontend-two-chi-cbbg7s5f68.vercel.app';

export const metadata: Metadata = {
  metadataBase: new URL(PROD_URL),
  title: 'MindForge AI — Adaptive Learning Platform',
  description:
    'MindForge AI diagnoses student misconceptions, traces prerequisite knowledge gaps, delivers multilingual Gemini explanations, and adapts daily study plans.',
  alternates: {
    canonical: '/',
  },
  openGraph: {
    title: 'MindForge AI — Adaptive Learning Platform',
    description:
      'Others show what you got wrong. MindForge AI shows why, and what to study next.',
    url: PROD_URL,
    siteName: 'MindForge AI',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'MindForge AI — Adaptive Learning Platform',
    description:
      'Others show what you got wrong. MindForge AI shows why, and what to study next.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('mindforge_theme');if(t==='light'){document.documentElement.classList.remove('dark');}else{document.documentElement.classList.add('dark');}}catch(e){}})();`,
          }}
        />
      </head>
      <body className="antialiased" suppressHydrationWarning>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
