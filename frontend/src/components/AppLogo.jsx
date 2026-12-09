export const APP_NAME = "Connectify";

export function AppLogo({ className = "", size = 32, alt = APP_NAME }) {
  return (
    <img
      src="/connectify-logo.jpg"
      alt={alt}
      width={size}
      height={size}
      className={`shrink-0 rounded-xl object-cover select-none ${className}`}
      draggable={false}
    />
  );
}
