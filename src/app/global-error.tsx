'use client';

type GlobalErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

const pageStyle = {
  margin: 0,
  minHeight: '70vh',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '16px',
  background: '#f8fafc',
  color: '#0f172a',
  fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
};

const cardStyle = {
  width: '100%',
  maxWidth: '576px',
  padding: '32px',
  textAlign: 'center' as const,
  background: '#ffffff',
  border: '1px solid #cbd5e1',
  borderRadius: '16px',
  boxShadow: '0 1px 3px rgba(15, 23, 42, 0.08)',
};

const actionStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  minHeight: '44px',
  minWidth: '44px',
  padding: '10px 16px',
  borderRadius: '12px',
  fontWeight: 700,
  fontSize: '16px',
  textDecoration: 'none',
};

export default function GlobalError({ reset }: GlobalErrorProps) {
  return (
    <html lang="en">
      <body style={pageStyle}>
        <main style={cardStyle} role="alert">
          <h1 style={{ margin: '0 0 12px', fontSize: '30px' }}>Something went wrong</h1>
          <p style={{ margin: '0 0 24px', color: '#475569', fontSize: '18px', lineHeight: 1.6 }}>
            We could not load TubigWatch right now. Try again, or return to the dashboard.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', justifyContent: 'center' }}>
            <button
              type="button"
              onClick={reset}
              style={{ ...actionStyle, border: '0', background: '#1d4ed8', color: '#ffffff', cursor: 'pointer' }}
            >
              Try again
            </button>
            <a href="/" style={{ ...actionStyle, border: '1px solid #cbd5e1', background: '#ffffff', color: '#0f172a' }}>
              Back to Dashboard
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
