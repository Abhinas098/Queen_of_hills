import useAuth from '../hooks/useAuth';

export default function Logo() {
  // App name follows the company's modules (2026-10-02): any company with the Hotel module (alone or
  // with Restaurant/Banquet/Take Away) is "Hotel Management"; a company with ONLY the Restaurant side
  // (no Hotel) is "Restaurant Management". When modules aren't known (logged out / not an array) or
  // the mix is anything else, it stays "Hotel Management" exactly as before.
  const { modules } = useAuth();
  const isRestaurantOnly = Array.isArray(modules) && modules.includes('restaurant') && !modules.includes('hotel');
  const appTitle = isRestaurantOnly ? 'Restaurant' : 'Hotel';

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 16,
        padding: '4px 0'
      }}
    >
      {/* Premium Accent Bar */}
      <div
        style={{
          width: 4,
          height: 36,
          borderRadius: 4,
          background: 'linear-gradient(180deg, #f97316 0%, #fbbf24 100%)',
          boxShadow: '0 4px 12px rgba(249, 115, 22, 0.2)'
        }}
      />

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center'
        }}
      >
        <span
          style={{
            fontSize: 24,
            fontWeight: 900,
            color: '#0f172a',
            letterSpacing: '-0.03em',
            lineHeight: 1,
            marginBottom: 2,
            fontFamily: "'Inter', sans-serif"
          }}
        >
          {appTitle}
        </span>
        <span
          style={{
            fontSize: 10,
            fontWeight: 800,
            color: '#64748b',
            letterSpacing: '0.25em',
            textTransform: 'uppercase',
            lineHeight: 1,
            opacity: 0.9
          }}
        >
          Management
        </span>
      </div>
    </div>
  );
}
