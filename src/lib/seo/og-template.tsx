import { ImageResponse } from 'next/og';

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_CONTENT_TYPE = 'image/png';

/**
 * Shared social card. Satori (behind ImageResponse) understands a subset of CSS and no Tailwind,
 * so every value here is an inline style. The card uses flat solid surfaces and a solid brand
 * accent bar; it intentionally contains no CSS color ramps.
 */
export function createOgImage(title: string, subtitle: string) {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          background: '#f8fafc',
          color: '#0f172a',
          fontFamily: 'sans-serif',
          padding: '56px 72px 48px',
          position: 'relative',
        }}
      >
        <div
          style={{
            display: 'flex',
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: 18,
            background: '#0284c7',
          }}
        />

        <div style={{ display: 'flex', alignItems: 'center', marginTop: 12 }}>
          <div
            style={{
              display: 'flex',
              width: 84,
              height: 84,
              borderRadius: 20,
              background: '#0284c7',
              alignItems: 'center',
              justifyContent: 'center',
              marginRight: 24,
            }}
          >
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none">
              <path
                d="M12 2.5C12 2.5 5.5 10.1 5.5 15a6.5 6.5 0 0 0 13 0C18.5 10.1 12 2.5 12 2.5Z"
                fill="#ffffff"
              />
            </svg>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div
              style={{
                display: 'flex',
                fontSize: 40,
                fontWeight: 700,
                letterSpacing: '-0.02em',
                color: '#0f172a',
              }}
            >
              TubigWatch
            </div>
            <div
              style={{
                display: 'flex',
                fontSize: 22,
                fontWeight: 500,
                color: '#475569',
                marginTop: 4,
              }}
            >
              Metro Manila water outages
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flex: 1,
            flexDirection: 'column',
            justifyContent: 'center',
            paddingTop: 24,
            paddingBottom: 24,
            paddingRight: 90,
          }}
        >
          <div
            style={{
              display: 'flex',
              fontSize: title.length > 32 ? 64 : 76,
              fontWeight: 800,
              lineHeight: 1.08,
              letterSpacing: '-0.03em',
              color: '#0f172a',
            }}
          >
            {title}
          </div>
          <div
            style={{
              display: 'flex',
              fontSize: 32,
              lineHeight: 1.35,
              color: '#475569',
              marginTop: 24,
            }}
          >
            {subtitle}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '2px solid #cbd5e1',
            paddingTop: 24,
            fontSize: 24,
            fontWeight: 500,
            color: '#475569',
          }}
        >
          <span style={{ display: 'flex' }}>Maynilad &amp; Manila Water advisories</span>
          <span style={{ display: 'flex', color: '#0284c7', fontWeight: 700 }}>
            tubigwatch.vercel.app
          </span>
        </div>
      </div>
    ),
    OG_SIZE,
  );
}
