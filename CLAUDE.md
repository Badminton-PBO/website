# PBO vzw – nieuwe website (Astro)

Herbouw van badminton-pbo.be (nu WordPress 6.7 op `testsite.badminton-pbo.be`) als statische Astro-site.
Taal van de site: Nederlands (Vlaams). Doelgroep: jeugdspelers en hun ouders, clubs, competitiespelers.

## Kernvereiste

Een **gewone user** mag enkel **uitslagen/rankings van de jeugdcuptour** toevoegen. Al de rest (nieuws, pagina's) beheert een beheerder.

## Stack

- Astro (static output), Tailwind CSS
- Content collections (Markdown/YAML in de repo, geen database)
- Decap CMS (git-based, GitHub-backend) op `/admin` voor beheerders, `/admin/jeugdcup` voor gewone users (enkel rankings). Login met een GitHub-account via een PHP-OAuth-helper op de hosting (`public/admin/auth/`).
- Pagefind voor zoeken in nieuws (client-side)
- Productie: shared hosting (Apache + PHP) op `www.badminton-pbo.be`. Een GitHub Action bouwt en zet de site via (S)FTP online. Redirects staan in `public/.htaccess`.
- Testversie: GitHub Pages op `https://badminton-pbo.github.io/website/` (repo `Badminton-PBO/website`), via `.github/workflows/deploy.yml` bij elke push naar `main`. De workflow zet `SITE_URL` en `BASE_PATH`; testversies krijgen `noindex`.
- Interne links en bestanden uit `public/` altijd via `u('/pad')` uit `src/lib/url.ts`, anders breken ze onder het basispad `/website`.

## Contentmodel

```
src/content/
  nieuws/<slug>.md          title, date, category, excerpt, legacyUrl?
  nieuws/archief/<slug>.md  berichten ouder dan zes maanden: op de site, niet in het beheer (`npm run archiveer`)
  kalender/<seizoen>.yaml   seizoen, haltes: datum, club, sporthal?, adres?, start?, toernooilink?, inschrijvenTot?, prijsuitreiking?
                            (één bestand per seizoen, zodat beheerders haltes in bulk toevoegen en schrappen;
                            id van een halte = <datum>-<club> in slug-vorm, seizoen volgt uit de datum)
  rankings/<toernooi-id>.yaml
                            toernooi, pdf (de site leest er de tien standen uit), geplakt?: per reeks (minibad-jongens,
                            u13-meisjes, ...) een stand geplakt uit Excel, als uitweg
                            (één bestand per toernooi: een user kiest het toernooi, uploadt de pdf en publiceert)
  paginas/<pagina>.md       vaste pagina's: title, lead, description, lijsten (bestuur, documenten, ...) + lopende tekst
  pk/pk.md                  provinciaal kampioenschap: tonen (blok op de home, tot twee weken na het PK), datum, datumTot?, plaats, sporthal?,
                            adres?, organisatie?, toernooilink?, inschrijvenTot?, affiche? + tekst (reeksen, uurschema)
  instellingen/site.yaml    mailadressen, sociale media, sponsors en partners (lijsten met logo), competitielinks
                            (gelezen via src/data/site.ts; menu en Google-agenda blijven in de code)
                            mail: lijst { naam, adres, rol?, contact? }; de footer toont die met contact (met hun naam),
                            pagina's kiezen op rol (secretariaat verplicht en terugval, elke rol hoogstens één keer:
                            src/lib/mail.ts). Een rol bestaat enkel als een pagina ernaar verwijst.
```

- Decap haalt elk bericht in `nieuws/` apart op bij GitHub en slaat submappen over; met alle 809 berichten duurde de lijst minuten. `scripts/archiveer-nieuws.mjs` verplaatst daarom oude berichten naar `nieuws/archief/`. Het id van een bericht is de bestandsnaam, in beide mappen (`nieuwsId` in `src/content.config.ts`), dus het adres `/nieuws/<slug>` verandert niet. Scripts die nieuws lezen, lezen beide mappen (`legacyUrls()`).
- Een ranking is de **tussenstand** na dat toernooi, zoals berekend in Excel. De site telt niets op: per categorie, jongens en meisjes apart, toont ze de stand van het laatste toernooi in dat kalenderjaar.
- De standen komen uit de pdf van het toernooi (Excel, opgeslagen als pdf; `pdf`, in `public/documenten/jeugdcuptour/`). `src/lib/stand-pdf.ts` leest ze met pdf.js op de plaats van elke cel: de reeks rechtsboven op de pagina ("Jongens U13"), per rij positie, naam, club en het totaal in de laatste kolom. De build leest de pdf (`alleStanden()` in `src/lib/jeugdcup.ts`), het beheer ook (`src/scripts/admin-pdf.ts`), met dezelfde lezer. Hangt af van het Excel-sjabloon van de jeugdcup: getest op alle pdf's van 2025 en 2026; de pdf's van 2023 en 2024 hebben een andere opmaak en lukken niet. De pdf staat ook als downloadlink bij elke tabel.
- Uitweg per reeks: `geplakt.<reeks>` is tekst met tabs (rechtstreeks geplakt uit Excel): positie, naam, club, punten. Getallen tussen club en totaal (lidnummer, punten per halte) negeert de parser, dus de hele Excel-rij mag mee. Eén speler per rij (geen dubbels). Parser: `src/lib/stand.ts`. Een geplakte stand gaat voor op de pdf. Plakken uit een pdf werkt niet (geen tabs, en naam en club zijn dan niet te scheiden).
- Een reeks die nergens staat (of zonder herkende rijen) telt niet mee: de site toont dan de stand van het toernooi ervoor. Een pdf die ontbreekt of niet te lezen is, breekt de build niet. Twee bestanden voor hetzelfde toernooi (Decap maakt `<id>-1.yaml`): het laatste wint per reeks (`alleStanden()`).
- De stand komt meestal enkele dagen na de halte. Is er sinds de laatste stand al een halte gespeeld, dan zegt de site "De stand na … volgt nog" in plaats van "De volgende stand komt na …" (`volgendeStandZin()`, `wachtOpStand()`).
- Een stand vindt haar halte op id, en anders op datum (een verbeterde clubnaam verandert het id).
- "Eerdere standen" op de rankingpagina (`RankingArchief.astro`, `eerdereStanden()`): "Eerder in <jaar>" met de tussenstanden van dat jaar op datum (haltes met een pdf voor de laatste stand, plus items uit `archief` in `paginas/jeugdcuptour.md` met een `datum`), en "Andere jaren" met de rankingpagina's van andere jaren en de eindstanden (items zonder `datum`).
- Elk toernooi (halte of PK) heeft twee data: `datum` (speeldag) en `inschrijvenTot` (laatste dag om in te schrijven). `toernooilink` is de tournamentsoftware-pagina; met een link is `inschrijvenTot` verplicht (schema in `src/content.config.ts`). De knop heet "Inschrijven tot ..." tot en met `inschrijvenTot`, dan "Wedstrijden" tot en met de speeldag, en daarna "Uitslagen". Zonder inschrijfdatum nooit "Inschrijven". Op de home staan de latere haltes waarvoor inschrijven open is (`tijdlijn().inschrijven`) naast de volgende halte (telefoon: eronder), met een potloodstip op het lijnplan (`lijnStatussen()`) en in "Daarna" een markering (`toernooiLink()` in `src/lib/toernooi.ts`, gedeeld door jeugdcup en PK; het PK hangt niet af van `jeugdcup.ts`).
- Regels en zinnen van de jeugdcup die op meerdere pagina's staan (volgende halte, volgende stand, rankingjaar, `tijdlijn()` voor de home) staan in `src/lib/jeugdcup.ts`, niet in de pagina's.
- Wat van de datum afhangt, moet ook kloppen als er dagen geen build is. De build zet elke toestand die nog komt in de HTML met `<Periode van tot>` (`src/components/Periode.astro`), en een inline script in `BaseLayout` toont in de browser die van vandaag. Zo werken de hero, "Inschrijvingen open", het lijnplan, "Daarna" en de rankingzin op de home, `ToernooiKnop` (home, /pk, kalender), de intro "Volgende halte: …" (kalender, /jeugd/jeugdcuptour; `PageIntro` neemt als `lead` ook een lijst `{ tekst, van, tot }`) en de kalenderpagina: per halte een rij per toestand (later, volgende, gespeeld uit `statussen()`, dezelfde als het lijnplan). Het id `halte-<id>` blijft op de `li`, de toestanden staan erin. Nog op de builddatum: het seizoen in de titel van de kalender (wisselt eens per jaar, een nieuw seizoen vraagt toch een build) en de rankingpagina ("de volgende stand komt na …").
- Decap-config wordt bij de build gegenereerd uit `src/lib/cms.ts` (`/admin/config.yml`, `/admin/jeugdcup/config.yml`). Velden daar en in `src/content.config.ts` gelijk houden. Handleiding: `docs/beheer.md`.
- Een mislukte build laat de vorige versie online. Het beheer maakt dat zichtbaar: `src/scripts/admin-status.ts` toont linksonder de laatste publicatie (gelukt, bezig, mislukt) uit de publieke GitHub-API, met de reden die de workflow doorgeeft (`scripts/build-fout.mjs` → annotatie "Publiceren mislukt"). Foutmeldingen in het schema en in `src/lib/` daarom in het Nederlands, voor een beheerder. `src/scripts/admin-controle.ts` weigert bij het publiceren al wat het schema zou afkeuren aan een toernooi (`inschrijfFouten()` in `src/lib/toernooi.ts`, gedeeld met het schema).
- Na `astro build` geeft `scripts/afbeeldingen.mjs` elke `<img>` uit `public/` (uploads, wp-content) afmetingen en lazy loading, en een grote afbeelding een verkleinde WebP in `dist/_verkleind/`. Het origineel blijft op zijn pad. Beheerders uploaden dus onverkleind.
- Decap laadt van unpkg met `integrity` (`src/components/DecapAdmin.astro`: bij een update de hash vervangen) en logt in met scope `public_repo` (de repo is publiek).
- De lijst met rankings toont in Decap het id van de halte; `src/scripts/admin-toernooien.ts` zet er de naam voor in de plaats ("Standen na BC De Mintons, 26 september 2026").
- Het voorbeeld rechts in Decap (nieuws en standen) komt uit `src/scripts/admin-preview.ts`, met de stijl van de site (`src/styles/admin-preview.css`). Collecties zonder eigen sjabloon tonen geen voorbeeld (`editor: { preview: false }`).
- Bij een ranking leest het voorbeeld de pdf zodra hij gekozen is, nog voor het publiceren: een melding bovenaan (aantal standen gevonden, verkeerd toernooi als de titel "Na ..." in de pdf niet bij de gekozen halte past, geen standen gevonden) en de tien reeksen met aantal spelers en leider, open te klappen tot de volledige stand. `getAsset` van Decap geeft in het voorbeeld enkel het pad: `pdfBronnen()` haalt de pas gekozen pdf uit het concept (`entry.mediaFiles`), en anders van de site of van GitHub. `admin-controle.ts` weigert een ranking met een pdf zonder standen en zonder geplakte stand. In het beheer is de pdf verplicht, in het schema niet.
- `/admin/jeugdcup/punten` berekent de punten van één halte uit het TP-bestand (Tournament Planner, een Access-database) en geeft de csv voor de Excel van de ranking. Vervangt de Azure-functie uit `Badminton-PBO/pbo-jeugdcupranking` (Java). Geen Decap, wel de login van Decap: `src/scripts/admin-login.ts` leest `decap-cms-user` uit localStorage en vraagt GitHub of dat account naar de repo mag pushen (dezelfde controle als Decap; lokaal volstaat de login van `decap-server`). Een slot in de browser, de code is publiek. Pas na de login laadt de rekenmodule; alles gebeurt in de browser (`src/scripts/admin-punten.ts`), het bestand wordt nergens heen gestuurd. `src/lib/tp-lezer.ts` leest het bestand met mdb-reader, `src/lib/jeugdcup-punten.ts` bevat de regels, ongewijzigd overgenomen uit de Java-versie en nagekeken met de ranking na BC Landegem 2026 (110 van 110 spelers gelijk). mdb-reader vraagt een globale `Buffer` (pakket `buffer`, geladen als `buffer/`) en twee aliassen in `astro.config.mjs` voor zijn crypto-pakketten. Een TP-bestand bevat adressen en geboortedata van spelers: **nooit in de repo zetten** (de repo is publiek), ook niet als testbestand. De link in het beheer komt uit `src/scripts/admin-punten-link.ts`.
- Markdown draait op Sätteri (Astro 7). `src/lib/markdown-basis.mjs` zet het basispad voor interne links in Markdown.

- Nieuwscategorieën: `jeugd`, `selectie`, `evenement` (+ eventueel `competitie`, `recreanten`; WordPress-categorieën nog mappen)
- Categorieën jeugdcup: `minibad`, `u11`, `u13`, `u15`, `u17-u19`
- Ranking per categorie, apart voor `jongens` en `meisjes` (zo staat het in de Excel van de jeugdcup; geen aparte stand per discipline). Tien standen per halte.
- Geboortejaren kalenderjaar 2026: Minibad 2017 of later, U11 2016, U13 2014–2015, U15 2012–2013, U17+U19 2008–2011. Staan in `paginas/jeugdcuptour.md` (`geboortejaren`, voor één jaar ingevuld); `src/lib/jeugdcup.ts` schuift ze op naar andere jaren.
- Ranking loopt per **kalenderjaar**, niet per seizoen

## Routes

```
/                                   home
/nieuws, /nieuws/[slug], /nieuws/archief/[jaar]
/jeugd, /jeugd/jeugdcuptour, /jeugd/jeugdcuptour/kalender, /jeugd/jeugdcuptour/ranking
/bestuur, /competitie, /pk, /recreanten, /vacatures, /visie
/privacy, /cookies                  privacy- en cookiebeleid (link in de footer)
/admin, /admin/jeugdcup             Decap CMS (beheerders, gewone users)
/admin/jeugdcup/punten              punten van een halte uit het TP-bestand (geen Decap, geen login)
```

## Migratie en redirects

- Nieuws: WordPress-berichten (ca. 80 pagina's, 2011–2026) omzetten naar Markdown met `node scripts/migreer-wordpress.mjs` (WP REST API), of via de workflow "Nieuws migreren uit WordPress" (GitHub Actions kan wel aan de WordPress-site). Het script schrijft `scripts/uitvoer/migratie-rapport.md`; categorieën en paginalinks mappen in het script (`CATEGORIE_REGELS`, `PAGINA_MAP`).
- Oude URL's `/YYYY/MM/DD/<slug>/` → `/nieuws/<slug>` via `public/.htaccess` (301).
- `/jeugd/jeugdcup/pbo-jeugdcuptour-ranking/` → `/jeugd/jeugdcuptour/ranking`, idem voor `pbo-jeugdcuptour-kalender`.
- Uit `wp-content/uploads/` staan in `public/` enkel 2026 en de oudere bestanden waar een vaste pagina naar verwijst, **op hetzelfde pad** (december 2026: de rest geschrapt, ze zitten nog in de git-geschiedenis). Oudere berichten hebben daardoor geen afbeeldingen en bijlagen meer. De migratie opnieuw draaien haalt alles terug. Archiefrankings 2011–2025 blijven voorlopig pdf.
- Oude links naar `pbo.kwal.org` (paden onder `/pbo/wp/`) zijn dood: van die site is er geen back-up. `node scripts/dode-links.mjs` toont dode interne links en afbeeldingen in `src/content`; met `--verwijder` haalt het ze weg (de linktekst blijft) en schrijft het `scripts/uitvoer/dode-links.md`. Na een nieuwe migratie opnieuw draaien.
- De WordPress-site zelf niet aanpassen.
- `dist/.htaccess` wordt bij elke build gegenereerd door `scripts/htaccess.mjs` (301's, https/www, 404). Na een deploy: `node scripts/controleer-redirects.mjs --site <url>`.
- Stappenplan voor de switch: `docs/domeinswitch.md`.

## Externe links (behouden)

- Competitieagenda: `https://competitie.badminton-pbo.be/agenda/`. De rest van de PBO-competitie-app (o.a. `/opstelling`) is buiten gebruik: niet meer linken. Uitslagen en standen staan bij Badminton Vlaanderen.
- Google Calendar-embed van `secretariaat@badminton-pbo.be` (zelfde agenda's als nu)
- Badman App: `https://badman.app/` (ploegopstelling, wedstrijden, ranking), op de home in de kaart "Competitie". De link staat in `src/pages/index.astro`, niet in de site-instellingen.
- Mail: `secretariaat@badminton-pbo.be`, `jeugdcup@badminton-pbo.be`
- Facebook `PBO.Badminton`, Instagram `pbobadminton`, X `pbo_badm`
- Sponsor: Mobi-sports (logo in huidige header)
- Nieuws van Badminton Vlaanderen op de home (`src/components/NieuwsVlaanderen.astro`): de browser van de bezoeker haalt de drie laatste berichten op uit hun WordPress-API (`badminton.vlaanderen/wp-json/wp/v2/posts`), alle categorieën, zoals op hun nieuwspagina. Antwoordt die site niet, dan blijft de link naar hun nieuwspagina over. Vermeld op `/cookies`.

## Design

Referentieontwerp staat in `design/*.dc.html` (exports van een designcanvas; niet uitvoerbaar, `support.js` ontbreekt bewust). Gebruik ze voor layout, componenten en copy. Schermen: `Main` (home desktop), `HomeMobile`, `Ranking`, `Nieuws` (overzicht + artikel), `Invoer` (beheerscherm).

De ontwerpen gebruiken nog voorlopige kleuren (donkerblauw). De site gebruikt de PBO-huisstijl: logogroen en het limoengroen uit de huidige header. Tokens staan in `src/styles/global.css` (Tailwind `@theme`):

| token | waarde | gebruik |
|---|---|---|
| ink | `#0C2A20` | diepgroen: tekst, hero, footer, donkere knoppen |
| ground | `#F3F4EF` | pagina-achtergrond |
| paper | `#FFFFFF` | kaarten |
| accent | `#A1F16B` | limoen: primaire knop op donker, rankingkaart |
| accent-soft | `#DCF7C8` | icoonvlakken, zachte kaders |
| brand | `#005E44` | logogroen: labels, links, actieve nav op licht |
| muted | `#4A5852` | secundaire tekst op licht |
| mist | `#BFD3C8` | secundaire tekst op diepgroen |
| line / wash | `#D3D9CF` / `#ECEEE6` | randen, scheidingslijnen |

- Logo: `src/assets/logo/pbo-mark.png` (kleur, transparant) en `pbo-mark-light.png` (wit en limoen, voor diepgroen). Gemaakt uit `wp-content/uploads/2011/05/LOGOKLEU.jpg` (enkel nog in de git-geschiedenis).
- Sponsors staan in de header van elke pagina (`src/components/Sponsors.astro`), zoals op de oude site: vanaf tablet rechts naast het PBO-logo, op de telefoon als strook onder het menu. Het hoofdmenu staat op desktop op een eigen rij eronder. Niet meer in de footer.
- Home, onder de hero: links de rankingkaart (twee derde), rechts een kolom met het nieuws van Badminton Vlaanderen en daaronder de kaart "Competitie" (competitieagenda, uitslagen en standen, Badman App). Op de telefoon staan ze onder elkaar, boven Nieuws.
- Partners (Badminton Vlaanderen, Sport Vlaanderen: federatie en overheid, geen sponsors) staan in de footer van elke pagina, als kolom naast "Volg ons" (`src/components/Partners.astro`; niet meer op de home): een klein logo in de eigen kleuren op een wit vlakje, met de naam ernaast.
- Footer (`src/components/SiteFooter.astro`): "Contact" (de mailadressen met `contact`, met hun naam), "Juridisch" (`/privacy`, `/cookies`) en "Volg ons" (sociale media, met een icoon voor Facebook, Instagram en X). Bestuur, Vacatures, PBO-kalender en de competitielinks staan er niet meer: Vacatures bereik je via `/bestuur` en `/recreanten`.

- Fonts: Bricolage Grotesque (titels, 700/800), Instrument Sans (tekst, 400–600)
- Radius: kaarten 24–32px, knoppen en filters volledig rond
- Touch targets minstens 44px; contrast minstens 4.5:1
- Iconen: inline stroke-SVG, geen emoji in de UI
- Mobiel eerst: menu klapt open, knoppen op volle breedte

## Copy-regels

- Vlaams, je-vorm, kort en concreet: data, plaatsen en clubs noemen
- Geen slogans of opvulzinnen ("samen sterker", "alles op één plek")
- Schrijf voor wie iets zoekt: "Zoek je naam bij U13", "Volgende halte: Gentse BC op 11 oktober"

## Werkwijze

- Werk per fase, één commit per fase. Na elke fase moet `npm run build` slagen.
- `npx astro check` (`@astrojs/check`) controleert de types in `.astro`- en `.ts`-bestanden; de build doet dat niet. Draai het voor je pusht: het moet zonder fouten eindigen.
- Fasen:
  1. Astro-skelet, layout, navigatie, home en statische pagina's
  2. Content collections + jeugdcuptour (kalender en ranking met filters)
  3. Decap CMS met beperkte collectie voor gewone users
  4. Nieuwsmigratie uit WordPress + Pagefind
  5. Redirects, pdf's, domeinswitch

## Beslissingen (oktober 2026)

- Ranking: tabel uit data, met optionele pdf per toernooi. Archief 2011–2025 blijft pdf.
- Aanlevering: de pdf met de rankings uploaden; de site leest er de tien standen uit (november 2026: tien keer plakken was te veel werk, en plakken uit de pdf mislukte). In het beheer één item per toernooi. Plakken uit Excel per reeks blijft als uitweg.
- Login: GitHub-account voor iedereen. Gewone users publiceren rechtstreeks, zonder goedkeuring (geen editorial workflow). Het team is klein en niet technisch: geen complexe flows.
- Meerdere beheerders met dezelfde rechten beheren nieuws en vaste pagina's.
- Recreanten & G-sport: inhoud van de huidige site, herschreven.
- Alle nieuws 2011–2026 migreren. Van de uploads blijven enkel 2026 en de bestanden van de vaste pagina's in de repo (december 2026).
- Wat er met WordPress gebeurt bij de domeinswitch is nog open (zie `docs/domeinswitch.md`).

## Persoonlijke voorkeuren

Dit bestand geldt voor iedereen die aan de repo werkt. Eigen voorkeuren voor Claude (antwoordtaal, stijl) horen in `CLAUDE.local.md` (staat in `.gitignore`) of in `~/.claude/CLAUDE.md`, niet hier.
