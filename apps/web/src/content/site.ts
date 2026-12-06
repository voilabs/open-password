// All copy for the SEO pages lives here. Every claim comes from the product
// description: no invented numbers, features or quotes.

export type Section = { h: string; p: string };
export type Faq = [question: string, answer: string];

export type Item = {
  slug: string;
  title: string; // menu and card label
  short: string; // one line under the label in menus and cards
  metaTitle: string;
  metaDescription: string;
  h1: string;
  lead: string;
  sections: Section[];
  faq: Faq[];
};

export type Art = "key" | "shield" | "rack" | "phone" | "eye";

export type GroupHead = Omit<Group, "items">;

export type Group = {
  slug: string;
  title: string;
  menuIntro: string; // the short line in the mega menu's first column
  metaTitle: string;
  metaDescription: string;
  h1: string;
  lead: string;
  art: Art;
  items: Item[];
  labels?: Record<string, string>; // a group\'s own small words, e.g. the migration pages\' "what comes over" table
};

export const SITE = {
  name: "Open Password",
  // the public address; NEXT_PUBLIC_SITE_URL overrides it for previews
  url: (process.env.NEXT_PUBLIC_SITE_URL || "https://www.open-password.com").replace(/\/$/, ""),
  description:
    "Open Password ücretsiz ve açık kaynak bir şifre yöneticisi. Şifreleri, passkey'leri ve 2FA kodlarını cihazında şifreler; arkasında sunucu ya da hesap sistemi yoktur.",
};

// The copy itself lives in content/site/<locale>/groups/<slug>.json, one file per group, in this order.
export const GROUP_SLUGS = ["features", "security", "storage", "platforms", "migrate", "tools"] as const;

// the drawing each group uses in its hero and mega menu card (not translated)
export const GROUP_ART: Record<string, Art> = { features: "key", security: "shield", storage: "rack", platforms: "phone", migrate: "key", tools: "eye" };


// the four groups the navbar opens as mega menus; the migration guides sit inside the features menu
export const NAV_GROUPS = ["features", "security", "storage", "platforms", "tools"] as const;

export const pagePath = (group: string, item?: string) => (item ? `/${group}/${item}` : `/${group}`);
