import { getEntry } from 'astro:content';

export const clubTypes = [
  { id: 'competitie', label: 'Competitie' },
  { id: 'recreanten', label: 'Recreanten' },
] as const;

/** Sorteersleutel: zonder "BC", "badmintonclub", lidwoord en apostrof vooraan, zodat "'t Broeksken" onder B staat. */
const sleutel = (naam: string) =>
  naam
    .toLowerCase()
    .replace(/^(bc|badmintonclub|the|de|het|'t)\s+/, '')
    .replace(/[^a-z0-9 ]/g, '')
    .trim();

/** Alle clubs, alfabetisch (beheerders voegen toe in eender welke volgorde: src/content/clubs/clubs.yaml). */
export async function alleClubs() {
  const entry = await getEntry('clubs', 'clubs');
  if (!entry) throw new Error('src/content/clubs/clubs.yaml ontbreekt');
  return [...entry.data.clubs].sort((a, b) => sleutel(a.naam).localeCompare(sleutel(b.naam), 'nl'));
}

export type Club = Awaited<ReturnType<typeof alleClubs>>[number];

/**
 * De gemeenten van de zalen, uit de vrije tekst van het adres: wat na de postcode staat ("…, 9910 Aalter (Knesselare)" → "Aalter").
 * Een zaal zonder postcode telt niet mee (zoeken doorzoekt wel de hele tekst, zie zoekTekst).
 */
export function gemeenten(club: Pick<Club, 'zalen'>) {
  const namen = (club.zalen ?? []).flatMap((zaal) => {
    const m = /\b\d{4}\s+([^,()]+)/.exec(zaal);
    if (!m) return [];
    const g = m[1].trim();
    // "MALDEGEM" → "Maldegem"
    return [g === g.toUpperCase() ? g.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (s) => s.toUpperCase()) : g];
  });
  return [...new Set(namen)];
}

/** Waarop het zoekveld zoekt: naam en zalen (gemeente, postcode, naam van de sporthal). */
export const zoekTekst = (club: Pick<Club, 'naam' | 'zalen'>) => [club.naam, ...(club.zalen ?? [])].join(' ');

/** Route in Google Maps: naar de plaats op de kaart, anders naar het adres van de eerste zaal. */
export function routeLink(club: Pick<Club, 'lat' | 'lng' | 'zalen'>) {
  const doel = club.lat != null && club.lng != null ? `${club.lat},${club.lng}` : club.zalen?.[0];
  return doel ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(doel)}` : undefined;
}

/** Voor de weergave: "https://www.bcgavere.be/" → "bcgavere.be". */
export const siteNaam = (link: string) => new URL(link).hostname.replace(/^www\./, '');
