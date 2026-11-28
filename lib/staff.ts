export type Role = "owner" | "front_desk" | "finance";
export type Staff = {
  email: string;
  name: string;
  role: Exclude<Role, "owner">;
  enabled: number;
};
export const staffLabels = {
  owner: "Owner",
  front_desk: "Front desk",
  finance: "Finance",
} as const;
