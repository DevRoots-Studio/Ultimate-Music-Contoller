interface ImportMetaEnv {
  /** Where the dashboard is, for example https://music.example. */
  readonly PUBLIC_DASHBOARD_URL?: string;
  /** Where people can get a code: a Discord invite, a shop or a mailto: link. */
  readonly PUBLIC_CONTACT_URL?: string;
}

declare namespace App {
  interface Locals {
    /** How many bot faces the page has so far. */
    faces?: number;
  }
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
