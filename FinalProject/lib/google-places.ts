export type GooglePlace = { id: string; name: string; address: string; lat: number; lng: number; description?: string; cityNames?: string[]; countryCode?: string };
export function normalizeGooglePlace(value: unknown): GooglePlace | null {
  const p = value as { addressComponents?: { longText?: string; shortText?: string; types?: string[] }[]; id?: unknown; displayName?: { text?: unknown }; formattedAddress?: unknown; editorialSummary?: { text?: unknown }; location?: { latitude?: unknown; longitude?: unknown } } | null;
  if (!p || typeof p.id !== 'string' || !/^[A-Za-z0-9_-]{1,255}$/.test(p.id) || typeof p.displayName?.text !== 'string' || typeof p.formattedAddress !== 'string') return null;
  const lat = p.location?.latitude, lng = p.location?.longitude;
  if (typeof lat !== 'number' || !Number.isFinite(lat) || Math.abs(lat) > 90 || typeof lng !== 'number' || !Number.isFinite(lng) || Math.abs(lng) > 180) return null;
  const components = Array.isArray(p.addressComponents) ? p.addressComponents : [];
  const cityNames = components.filter(c => c.types?.some(t => ['locality', 'administrative_area_level_2', 'administrative_area_level_1'].includes(t))).flatMap(c => [c.longText, c.shortText]).filter((n): n is string => typeof n === 'string' && !!n.trim());
  const countryCode = components.find(c => c.types?.includes('country'))?.shortText;
  return { cityNames: [...new Set(cityNames)], countryCode, id: p.id, name: p.displayName.text, address: p.formattedAddress, lat, lng, ...(typeof p.editorialSummary?.text === 'string' && p.editorialSummary.text.trim() ? { description: p.editorialSummary.text } : {}) };
}
export function googlePlaceLink(id: string) {
  return `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: 'Place', query_place_id: id })}`;
}

export function googleDirectionsLink(id: string, name: string) {
  return `https://www.google.com/maps/dir/?${new URLSearchParams({ api: '1', destination: name, destination_place_id: id })}`;
}
