const dashboard = (import.meta.env.PUBLIC_DASHBOARD_URL || "http://localhost:3001").replace(
  /\/$/,
  "",
);

export const LINKS = {
  dashboard,
  redeem: `${dashboard}/redeem`,
  contact: import.meta.env.PUBLIC_CONTACT_URL || null,
};
