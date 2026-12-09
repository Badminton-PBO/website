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

/** Voor de weergave: "https://www.bcgavere.be/" → "bcgavere.be". */
export const siteNaam = (link: string) => new URL(link).hostname.replace(/^www\./, '');
