const tabSlugs = {
  Overview: "overview",
  Analytics: "analytics",
  Members: "members",
  Subscriptions: "subscriptions",
  Finance: "finance",
  Attendance: "attendance",
  "Door simulator": "door-simulator",
  "Staff & backup": "staff-backup",
} as const;

export type DeskTab = keyof typeof tabSlugs;

export function deskTabHref(tab: DeskTab) {
  return tab === "Overview" ? "/" : `/?tab=${tabSlugs[tab]}`;
}

export function deskTabFromSlug(slug: string | undefined): DeskTab | undefined {
  return (Object.keys(tabSlugs) as DeskTab[]).find((tab) => tabSlugs[tab] === slug);
}
