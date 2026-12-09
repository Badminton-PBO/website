/**
 * Mailadressen uit de site-instellingen: een lijst die beheerders aanvullen en inkorten. De footer toont de
 * contactadressen (`contact`), met hun naam.
 * Pagina's die naar één adres verwijzen (ranking → jeugdcup, vacatures → voorzitter, ...) kiezen het op rol.
 * Elke rol hoort bij hoogstens één adres; secretariaat is verplicht en vangt een ontbrekende rol op.
 * Een rol bestaat enkel als een pagina ernaar verwijst (`mail.<rol>`): een adres dat alleen in de footer staat
 * (bv. de sportcommissie) heeft er geen nodig. `waar` staat in het beheer achter de rol: gelijk houden met de pagina's.
 * Gedeeld door het schema (src/content.config.ts) en het beheer (src/scripts/admin-controle.ts).
 */
export const mailRollen = [
  { rol: 'secretariaat', label: 'Secretariaat', waar: 'competitie, PK, bestuur, recreanten, nieuws' },
  { rol: 'jeugdcup', label: 'Jeugdcup', waar: 'ranking, kalender, jeugdcuptour, jeugdnieuws' },
  { rol: 'recreanten', label: 'Recreanten & G-sport', waar: 'nieuws over recreanten' },
  { rol: 'voorzitter', label: 'Voorzitter', waar: 'vacatures' },
] as const;

export type MailRol = (typeof mailRollen)[number]['rol'];

export interface Mailadres {
  naam: string;
  adres: string;
  rol?: MailRol;
  /** Contactadres: in de footer onder "Contact". */
  contact?: boolean;
}

/** Wat de site niet kan bouwen: een rol bij twee adressen, of geen adres voor het secretariaat. */
export function mailFouten(lijst: Partial<Mailadres>[]): string[] {
  const fouten: string[] = [];
  for (const { rol, label } of mailRollen) {
    const n = lijst.filter((m) => m.rol === rol).length;
    if (n > 1) fouten.push(`De rol ${label} staat bij ${n} mailadressen; kies ze bij één adres.`);
  }
  if (!lijst.some((m) => m.rol === 'secretariaat'))
    fouten.push('Geef één mailadres de rol Secretariaat: de site verwijst ernaar op meerdere pagina\'s.');
  return fouten;
}

/** Het adres per rol; een rol zonder adres krijgt dat van het secretariaat. */
export function mailPerRol(lijst: Mailadres[]): Record<MailRol, string> {
  const van = (rol: MailRol) => lijst.find((m) => m.rol === rol)?.adres;
  const secretariaat = van('secretariaat');
  if (!secretariaat) throw new Error(mailFouten(lijst).join(' '));
  return Object.fromEntries(mailRollen.map(({ rol }) => [rol, van(rol) ?? secretariaat])) as Record<MailRol, string>;
}
