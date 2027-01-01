export function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="40" height="40" rx="10" style={{ fill: 'var(--ws-brand, #6B1228)' }} />
      <path
        d="M9.5 27V13H13.4L17 20.6L20.6 13H24.5V27H21.2V18.8L18 25.4H16L12.8 18.8V27H9.5Z"
        fill="#FFFFFF"
      />
      <path
        d="M27 13H30.2C32.4 13 33.8 14.3 33.8 16.5V23.5C33.8 25.7 32.4 27 30.2 27H27V13ZM30.1 24.3C30.6 24.3 30.8 24 30.8 23.4V16.6C30.8 16 30.6 15.7 30.1 15.7H29.8V24.3H30.1Z"
        style={{ fill: 'var(--ws-brand-badge, #F8D8DF)' }}
      />
    </svg>
  );
}
