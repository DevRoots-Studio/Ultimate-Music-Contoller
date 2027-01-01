const { DEV, PUBLIC_CONTACT_URL, PUBLIC_DASHBOARD_URL } = import.meta.env;

// Without an address there are no links to the dashboard: visitors can't open our localhost.
const dashboard =
  (PUBLIC_DASHBOARD_URL || (DEV ? "http://localhost:3001" : "")).replace(/\/$/, "") || null;

export const LINKS = {
  dashboard,
  redeem: dashboard && `${dashboard}/redeem`,
  contact: PUBLIC_CONTACT_URL || null,
};

/** The team behind this project. */
export const DEVROOTS = {
  home: "https://github.com/DevRoots-Studio",
  selfhost: "https://github.com/DevRoots-Studio/SelfHost-Helper",
};
