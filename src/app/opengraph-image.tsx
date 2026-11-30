import { ImageResponse } from 'next/og';

export const alt = 'Ventro — AI Investment Intelligence';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: 'linear-gradient(135deg, #0B1220 0%, #101B30 100%)',
          padding: '72px',
          color: '#F4F8FF',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ width: 14, height: 14, borderRadius: 999, background: '#4CC38A' }} />
          <div style={{ fontSize: 30, letterSpacing: 6, color: '#F4F8FF', fontWeight: 700 }}>VENTRO</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ fontSize: 30, letterSpacing: 4, color: '#4CC38A', fontWeight: 600 }}>
            LIVE MARKET INTAKE
          </div>
          <div style={{ fontSize: 84, lineHeight: 1.05, fontWeight: 700, maxWidth: 900 }}>
            Follow the money. See the demand.
          </div>
          <div style={{ fontSize: 34, color: '#94A3B8', maxWidth: 860 }}>
            Verified AI funding rounds, investor theses, and patterns with inspectable evidence.
          </div>
        </div>
      </div>
    ),
    size,
  );
}
