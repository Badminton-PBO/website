import { existsSync } from 'node:fs';
import { basename } from 'node:path';
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { nieuwsCategorieen } from './lib/nieuws-labels';
import { reeksen, type ReeksSleutel } from './lib/jeugdcup-labels';
import { inschrijfFouten } from './lib/toernooi';
import { mailFouten, mailRollen } from './lib/mail';

/** YAML leest 2026-09-26 als datum; Decap schrijft soms een string. Altijd terug naar YYYY-MM-DD. */
const isoDatum = z
  .union([z.string().regex(/^\d{4}-\d{2}-\d{2}/), z.date()])
  .transform((d) => (typeof d === 'string' ? d.slice(0, 10) : d.toISOString().slice(0, 10)));

/** Decap schrijft een leeggemaakt veld als ''. */
const leeg = (v: unknown) => (v === '' || v === null ? undefined : v);

/**
 * Een toernooi heeft twee data: de speeldag (`datum`) en de laatste dag om in te schrijven (`inschrijvenTot`).
 * Met een toernooilink is die laatste verplicht: zonder weet de site niet tot wanneer de knop "Inschrijven" klopt.
 * Het beheer houdt dezelfde fouten al tegen bij het publiceren (inschrijfFouten in src/lib/toernooi.ts).
 */
function inschrijving(wie: string, t: { datum: string; toernooilink?: string; inschrijvenTot?: string }, ctx: z.RefinementCtx) {
  for (const fout of inschrijfFouten(t)) ctx.addIssue({ code: 'custom', path: ['inschrijvenTot'], message: `${wie}: ${fout}` });
}

/** Eén halte van de jeugdcuptour. Het id (<datum>-<club>) leidt src/lib/jeugdcup.ts af. */
const halte = z
  .object({
    datum: isoDatum,
    club: z.string(),
    sporthal: z.preprocess(leeg, z.string().optional()),
    /** Straat en gemeente, voor de routelink. Zonder adres zoekt de link op sporthal en club. */
    adres: z.preprocess(leeg, z.string().optional()),
    /** Beginuur zoals het op de site komt, bv. "9.00 uur". */
    start: z.preprocess(leeg, z.string().optional()),
    /** Toernooipagina (tournamentsoftware): eerst inschrijven, dan wedstrijden, na de halte uitslagen. */
    toernooilink: z.preprocess(leeg, z.url().optional()),
    /** Laatste dag om in te schrijven, verplicht bij een toernooilink. Daarna heet de toernooilink "Wedstrijden". */
    inschrijvenTot: z.preprocess(leeg, isoDatum.optional()),
    prijsuitreiking: z.boolean().optional(),
  })
  .superRefine((h, ctx) => inschrijving(`Halte ${h.club} (${h.datum})`, h, ctx));

/** Eén bestand per seizoen met een lijst haltes, zodat beheerders ze in bulk toevoegen en schrappen. */
const kalender = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/kalender' }),
  schema: z.object({ seizoen: z.string(), haltes: z.array(halte).default([]) }),
});

/** Provinciaal kampioenschap: één bestand dat beheerders elk jaar bijwerken. Met `tonen` staat het op de home. */
const pk = defineCollection({
  loader: glob({ pattern: 'pk.md', base: './src/content/pk' }),
  schema: z
    .object({
      tonen: z.boolean().default(false),
      /** Zonder naam: "Provinciaal kampioenschap". Het jaar komt uit de datum. */
      naam: z.preprocess(leeg, z.string().default('Provinciaal kampioenschap')),
      datum: isoDatum,
      /** Tweede speeldag; leeg bij een PK van één dag. */
      datumTot: z.preprocess(leeg, isoDatum.optional()),
      plaats: z.string(),
      sporthal: z.preprocess(leeg, z.string().optional()),
      adres: z.preprocess(leeg, z.string().optional()),
      organisatie: z.preprocess(leeg, z.string().optional()),
      /** Zelfde toernooipagina als bij een halte: inschrijven, wedstrijden, uitslagen. */
      toernooilink: z.preprocess(leeg, z.url().optional()),
      /** Laatste dag om in te schrijven, verplicht bij een toernooilink. Voor de eerste speeldag. */
      inschrijvenTot: z.preprocess(leeg, isoDatum.optional()),
      affiche: z.preprocess(leeg, z.string().optional()),
    })
    .superRefine((p, ctx) => inschrijving('PK', p, ctx)),
});

/** Eén geplakte stand (tekst uit Excel). Een reeks die niet geplakt is, blijft leeg. */
const stand = z.preprocess(leeg, z.string().optional());

/**
 * Eén bestand per toernooi met de standen erna. De site leest ze uit de pdf (src/lib/stand-pdf.ts); `geplakt` is de
 * uitweg per reeks ("u13-jongens") als dat niet lukt, en gaat voor op de pdf.
 */
const rankings = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/rankings' }),
  schema: z.object({
    /** Id van de halte (<datum>-<club>). Vindt de site dat id niet, dan zoekt ze op de datum. */
    toernooi: z.string(),
    pdf: z.preprocess(leeg, z.string().optional()),
    geplakt: z.preprocess(leeg, z.object(Object.fromEntries(reeksen.map((r) => [r.sleutel, stand])) as Record<ReeksSleutel, typeof stand>).optional()),
  }),
});

// Zonder bestand toont de site "Nog niet online".
const document = z.object({ titel: z.string(), tekst: z.string().optional(), bestand: z.string().optional() });

/** Geboortejaren van één categorie. Zonder `tot`: "of later". Decap schrijft een leeg getalveld als ''. */
const jaren = z
  .object({ van: z.number().int(), tot: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.number().int().optional()) })
  .refine((j) => j.tot === undefined || j.tot >= j.van, '"Tot en met" ligt voor "van"');

/**
 * Vaste pagina's: titel, intro en de lopende tekst (Markdown) plus de lijsten die beheerders zelf aanpassen.
 * De opmaak rond die inhoud (kaarten, zijbalken) blijft in src/pages/.
 */
const paginas = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/paginas' }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      lead: z.string(),
      description: z.string(),
      documenten: z.array(document).default([]),
      // bestuur
      bestuurders: z.array(z.object({ naam: z.string(), rol: z.string(), foto: image().optional() })).default([]),
      medewerkers: z.array(z.object({ naam: z.string(), rol: z.string(), vacant: z.boolean().default(false) })).default([]),
      bijdragen: z.array(z.object({ type: z.string(), perSpeler: z.string(), minimum: z.string() })).default([]),
      // jeugd
      trainers: z.array(z.object({ naam: z.string(), diploma: z.string() })).default([]),
      // jeugdcuptour
      /** Met `datum` (speeldag van de halte): een tussenstand van dat jaar. Zonder: een eindstand. */
      archief: z.array(z.object({ label: z.string(), bestand: z.string(), datum: z.preprocess(leeg, isoDatum.optional()) })).default([]),
      /** Ingevuld voor één kalenderjaar; src/lib/jeugdcup.ts schuift ze op naar andere jaren. */
      geboortejaren: z
        .object({ jaar: z.number().int(), minibad: jaren, u11: jaren, u13: jaren, u15: jaren, 'u17-u19': jaren })
        .optional(),
      // vacatures
      vacatures: z.array(z.object({ titel: z.string(), tekst: z.string() })).default([]),
    }),
});

/**
 * Het id van een bericht is de bestandsnaam, ook in archief/ (scripts/archiveer-nieuws.mjs): zo blijft het adres
 * /nieuws/<id> na het archiveren. Krijgt een nieuw bericht de naam van een gearchiveerd bericht (Decap ziet het
 * archief niet), dan houdt het oude zijn adres en krijgt het nieuwe een volgnummer.
 */
function nieuwsId({ entry, base }: { entry: string; base: URL }) {
  const naam = basename(entry, '.md');
  let id = naam;
  if (!entry.includes('/')) for (let n = 2; existsSync(new URL(`archief/${id}.md`, base)); n++) id = `${naam}-${n}`;
  return id;
}

/** Nieuws. Berichten uit WordPress hebben een legacyUrl (oude adres, voor redirects). */
const nieuws = defineCollection({
  loader: glob({ pattern: '{,archief/}*.md', base: './src/content/nieuws', generateId: nieuwsId }),
  schema: z.object({
    title: z.string(),
    date: isoDatum,
    category: z.enum(nieuwsCategorieen.map((c) => c.id)),
    excerpt: z.string(),
    /** Bovenaan het nieuwsoverzicht en de home: blok onder de volgende jeugdcuphalte, of de hero als er geen volgende halte is. */
    uitgelicht: z.boolean().default(false),
    /** Kortere titel voor de home, bv. "Nieuw reglement voor de recreantencompetitie". Het PK heeft een eigen blok. */
    kort: z.string().optional(),
    legacyUrl: z.string().optional(),
  }),
});

const https = z.url({ protocol: /^https$/ });

/** Eén bestand (site.yaml): mailadressen, sociale media, sponsors, partners en competitielinks. Gelezen via src/data/site.ts. */
const instellingen = defineCollection({
  loader: glob({ pattern: 'site.yaml', base: './src/content/instellingen' }),
  schema: ({ image }) =>
    z.object({
      // Een lijst die beheerders aanvullen; pagina's kiezen een adres op rol (src/lib/mail.ts).
      mail: z
        .array(
          z.object({
            naam: z.string(),
            adres: z.email(),
            rol: z.preprocess(leeg, z.enum(mailRollen.map((r) => r.rol)).optional()),
            contact: z.boolean().default(false),
          }),
        )
        .superRefine((lijst, ctx) => {
          for (const fout of mailFouten(lijst)) ctx.addIssue({ code: 'custom', message: `Mailadressen: ${fout}` });
        }),
      social: z.array(z.object({ naam: z.string(), link: https })).default([]),
      sponsors: z.array(z.object({ naam: z.string(), link: https, logo: image() })).default([]),
      partners: z.array(z.object({ naam: z.string(), link: https, logo: image() })).default([]),
      competitie: z.object({ agenda: https, uitslagen: https }),
    }),
});

/** Eén bestand (clubs.yaml) met alle clubs van PBO. De home toont ze gesorteerd op naam (src/lib/clubs.ts). */
const clubs = defineCollection({
  loader: glob({ pattern: 'clubs.yaml', base: './src/content/clubs' }),
  schema: z.object({
    clubs: z
      .array(
        z.object({
          naam: z.string(),
          type: z.enum(['competitie', 'recreanten']),
          website: z.preprocess(leeg, z.url({ protocol: /^https?$/ }).optional()),
          /** Locatie van de (eerste) sporthal, in graden (WGS84). */
          lat: z.number().min(-90).max(90).optional(),
          lng: z.number().min(-180).max(180).optional(),
          /** Vrije tekst, zoals de club ze doorgaf: naam en adres van de sporthal. */
          zalen: z.array(z.string()).default([]),
        }),
      )
      .superRefine((lijst, ctx) => {
        const gezien = new Set<string>();
        for (const c of lijst) {
          const sleutel = c.naam.trim().toLowerCase();
          if (gezien.has(sleutel)) ctx.addIssue({ code: 'custom', message: `Clubs: ${c.naam} staat er twee keer in` });
          gezien.add(sleutel);
        }
      }),
  }),
});

export const collections = { kalender, rankings, paginas, pk, nieuws, instellingen, clubs };
