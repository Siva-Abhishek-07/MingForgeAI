import { ImageResponse } from 'next/og';

export const runtime = 'edge';
export const alt = 'MindForge AI — Adaptive Learning Platform';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px',
          backgroundColor: '#09090b',
          color: '#f4f4f5',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '12px',
              backgroundColor: '#f97316',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '26px',
              fontWeight: 800,
              color: '#ffffff',
            }}
          >
            M
          </div>
          <span style={{ fontSize: '28px', fontWeight: 700 }}>MindForge AI</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          <div style={{ fontSize: '54px', fontWeight: 800, lineHeight: 1.12 }}>
            Others show what you got wrong.{' '}
            <span style={{ color: '#fb923c' }}>MindForge AI shows why, and what to study next.</span>
          </div>
          <div style={{ fontSize: '24px', color: '#a1a1aa' }}>
            DIAGNOSE → TRACE → EXPLAIN → PLAN → ADAPT
          </div>
        </div>

        <div style={{ fontSize: '18px', color: '#71717a' }}>
          Team StudySync • Adaptive AI Tutoring Platform
        </div>
      </div>
    ),
    { ...size }
  );
}
