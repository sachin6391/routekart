import { ImageResponse } from 'next/og';

/**
 * Link preview image (WhatsApp, SMS apps). The same for every order: nothing about the order
 * is in the image, so a forwarded preview leaks nothing. Text only, no emoji (the built-in
 * font has none).
 */
export const alt = 'Track your delivery live on RouteKart';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function Image() {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        padding: 80,
        background: 'linear-gradient(135deg, #18181b 0%, #3f3f46 100%)',
        color: '#fff',
      }}
    >
      <div style={{ display: 'flex', fontSize: 36, color: '#fbbf24', fontWeight: 700 }}>
        RouteKart
      </div>
      <div style={{ display: 'flex', fontSize: 84, fontWeight: 800, marginTop: 24 }}>
        Track your order live
      </div>
      <div style={{ display: 'flex', fontSize: 40, color: '#d4d4d8', marginTop: 24 }}>
        See your rider live on the map, with time to arrival.
      </div>
    </div>,
    size,
  );
}
