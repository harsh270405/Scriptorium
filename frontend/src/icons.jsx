const Icon = ({ children }) => (
  <svg className="icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

export const ArrowRight = () => <Icon><path d="M4 10h12M11 5l5 5-5 5" /></Icon>;
export const ArrowLeft = () => <Icon><path d="M16 10H4M9 5l-5 5 5 5" /></Icon>;
export const Play = () => <Icon><path d="M6.5 4.2v11.6L16 10Z" fill="currentColor" /></Icon>;
export const Fork = () => (
  <Icon>
    <circle cx="5.5" cy="4.5" r="2" /><circle cx="14.5" cy="4.5" r="2" /><circle cx="10" cy="15.5" r="2" />
    <path d="M5.5 6.5c0 3 4.5 3 4.5 7M14.5 6.5c0 3-4.5 3-4.5 7" />
  </Icon>
);
export const LinkIcon = () => (
  <Icon>
    <path d="M8.5 11.5a3 3 0 0 0 4.2 0l2.9-2.9a3 3 0 0 0-4.2-4.2l-1 1" />
    <path d="M11.5 8.5a3 3 0 0 0-4.2 0l-2.9 2.9a3 3 0 0 0 4.2 4.2l1-1" />
  </Icon>
);
export const Check = () => <Icon><path d="m4.5 10.5 3.7 3.7 7.3-8" /></Icon>;
export const Replay = () => <Icon><path d="M4.5 10a5.5 5.5 0 1 0 1.8-4.1M4.3 3.8v3h3" /></Icon>;

export const Logo = () => (
  <span className="logo"><img src="/logo2.svg" alt="" width="30" height="30" />Scriptorium</span>
);
