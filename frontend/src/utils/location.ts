import type { LocationType } from "../api/client";

export const LOCATION_OPTIONS: { value: LocationType; label: string; placeholder: string }[] = [
  { value: "video", label: "Video call", placeholder: "https://meet.google.com/abc-defg-hij" },
  { value: "phone", label: "Phone call", placeholder: "+1 555 123 4567" },
  { value: "in_person", label: "In person", placeholder: "Street, city" },
];

export function locationLabel(type: LocationType | null | undefined) {
  return LOCATION_OPTIONS.find((o) => o.value === type)?.label ?? null;
}
