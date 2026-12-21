import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import provincie from '../data/oost-vlaanderen.json';

interface KaartClub {
  naam: string;
  type: 'competitie' | 'recreanten';
  website?: string;
  plaats?: string;
  route?: string;
  lat: number;
  lng: number;
}

const BRAND = '#005E44';
const RING = '#4A5852';
const INK = '#0C2A20';

/**
 * Eén punt per plaats. Competitie: volle groene bol. Recreanten: ring (vorm, niet enkel kleur; ≥3:1 op de kaart).
 * Een plaats met meer clubs toont het aantal. Het klikvlak is 44px, ook al is de bol kleiner.
 */
function icoon(groep: KaartClub[]) {
  const competitie = groep.some((c) => c.type === 'competitie');
  const maat = groep.length > 1 ? 24 : 18;
  const vorm = competitie ? `background:${BRAND};border:2px solid #fff;color:#fff` : `background:#fff;border:4px solid ${RING};color:${INK}`;
  return L.divIcon({
    className: 'clubs-marker',
    iconSize: [44, 44],
    iconAnchor: [22, 22],
    popupAnchor: [0, -10],
    html: `<span class="clubs-punt" style="width:${maat}px;height:${maat}px;${vorm}">${groep.length > 1 ? groep.length : ''}</span>`,
  });
}

const titel = (groep: KaartClub[]) => {
  const soorten = new Set(groep.map((c) => c.type));
  const soort = soorten.size > 1 ? 'competitie en recreanten' : soorten.has('competitie') ? 'competitie' : 'recreanten';
  return `${groep.map((c) => c.naam).join(', ')} (${soort})`;
};

function popup(groep: KaartClub[]) {
  const inhoud = document.createElement('div');
  for (const c of groep) {
    const blok = document.createElement('div');
    blok.className = 'clubs-popup';
    const naam = document.createElement('strong');
    naam.textContent = c.naam;
    const soort = document.createElement('span');
    const teken = document.createElement('i');
    teken.className = `teken ${c.type}`;
    teken.setAttribute('aria-hidden', 'true');
    soort.append(teken, [c.type === 'competitie' ? 'Competitie' : 'Recreanten', c.plaats].filter(Boolean).join(' · '));
    const links = document.createElement('nav');
    links.setAttribute('aria-label', `Links van ${c.naam}`);
    for (const [tekst, href] of [
      ['Website', c.website],
      ['Route', c.route],
    ] as const) {
      if (!href) continue;
      const a = document.createElement('a');
      a.href = href;
      a.textContent = tekst;
      a.target = '_blank';
      a.rel = 'noopener';
      links.append(a);
    }
    blok.append(naam, soort, links);
    inhoud.append(blok);
  }
  return inhoud;
}

/** Clubs op dezelfde plaats (zelfde sporthal) delen één punt; filter en zoekterm passen punt, aantal en venstertje aan. */
export function maakKaart(el: HTMLElement, clubs: KaartClub[]) {
  // Op een touchscherm verschuift één vinger de pagina, niet de kaart, tot je zelf inzoomt (knoppen of knijpen).
  const touch = matchMedia('(pointer: coarse)').matches;
  // zoomSnap .25: de provincie vult ook een smalle kaart (telefoon), in plaats van een hele zoomstap te klein.
  const kaart = L.map(el, { scrollWheelZoom: false, zoomControl: false, minZoom: 8, zoomSnap: 0.25, dragging: !touch });
  // Zoomknoppen linksonder: een venstertje opent boven zijn punt en schuift dan niet onder de knoppen.
  L.control.zoom({ position: 'bottomleft', zoomInTitle: 'Inzoomen', zoomOutTitle: 'Uitzoomen' }).addTo(kaart);
  // Knoppen liggen boven de popups (aparte laag): weg zolang er een venstertje open is.
  kaart.on('popupopen', () => el.classList.add('popup-open')).on('popupclose', () => el.classList.remove('popup-open'));
  kaart.attributionControl.setPrefix(false);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18,
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(kaart);

  // Enkel Oost-Vlaanderen in kleur: de rest van de wereld krijgt een dekkend lichtgrijs-groen vlak (wereld met een gat), de grens een lijn.
  const ring = (provincie.geometry.coordinates as number[][][][] | number[][][]).flat(Number(provincie.geometry.type === 'MultiPolygon')) as number[][][];
  const gaten = ring.map((r) => r.map(([x, y]) => [y, x] as [number, number]));
  const wereld: [number, number][] = [[-85, -180], [-85, 180], [85, 180], [85, -180]];
  L.polygon([wereld, ...gaten], { stroke: false, fillColor: '#ECEEE6', fillOpacity: 0.85, interactive: false }).addTo(kaart);
  const grens = L.polygon(gaten, { color: BRAND, weight: 2, fill: true, fillColor: '#DCF7C8', fillOpacity: 0.25, interactive: false }).addTo(kaart);
  // Ruim genoeg om een venstertje bij een club aan de rand helemaal in beeld te schuiven.
  kaart.setMaxBounds(grens.getBounds().pad(1));

  const perPlaats = new Map<string, KaartClub[]>();
  for (const c of clubs) {
    const sleutel = `${c.lat.toFixed(4)},${c.lng.toFixed(4)}`;
    perPlaats.set(sleutel, [...(perPlaats.get(sleutel) ?? []), c]);
  }

  // Niet in de tabvolgorde (keyboard: false): de lijst erboven bevat dezelfde clubs, met website en route.
  const punten = [...perPlaats.values()].map((groep) => {
    const marker = L.marker([groep[0].lat, groep[0].lng], { icon: icoon(groep), title: titel(groep), keyboard: false });
    marker.bindPopup(popup(groep), {
      maxWidth: 220,
      minWidth: 160,
      autoPanPaddingTopLeft: L.point(16, 16),
      autoPanPaddingBottomRight: L.point(16, 16),
    });
    return { marker, groep, getoond: groep };
  });

  // Inzoomen door het script (filter, zoeken) zet slepen niet aan; inzoomen met de hand wel.
  let automatisch = false;
  const pas = (grenzen: L.LatLngBounds) => {
    automatisch = true;
    // Links extra ruimte voor de zoomknoppen, zodat er geen bol onder valt.
    kaart.fitBounds(grenzen, { paddingTopLeft: [64, 24], paddingBottomRight: [24, 24], maxZoom: 12, animate: false });
    automatisch = false;
  };
  if (touch) kaart.on('zoomend', () => !automatisch && kaart.dragging.enable());

  punten.forEach((p) => p.marker.addTo(kaart));
  pas(L.latLngBounds(punten.map((p) => p.marker.getLatLng())));

  let vorige = '';
  return {
    toon(namen: Set<string>) {
      // Zelfde clubs als vorige keer (bv. "Toon alle" op de telefoon): kaart laten zoals de bezoeker ze zette.
      const sleutel = [...namen].join('|'); // namen komen altijd in de volgorde van de lijst
      if (sleutel === vorige) return;
      vorige = sleutel;
      const zichtbaar: L.LatLng[] = [];
      for (const p of punten) {
        const groep = p.groep.filter((c) => namen.has(c.naam));
        if (!groep.length) {
          p.marker.remove();
          continue;
        }
        // Enkel opnieuw tekenen als de clubs op dat punt veranderden (anders sluit een open venstertje bij elke toets).
        if (groep.length !== p.getoond.length || groep.some((c, i) => c !== p.getoond[i])) {
          p.getoond = groep;
          p.marker.options.title = titel(groep);
          p.marker.setIcon(icoon(groep));
          p.marker.setPopupContent(popup(groep));
          // setIcon hergebruikt het element van een divIcon en laat de oude title staan.
          p.marker.getElement()?.setAttribute('title', titel(groep));
        }
        p.marker.addTo(kaart);
        zichtbaar.push(p.marker.getLatLng());
      }
      // Geen treffers: terug naar de hele provincie, niet blijven hangen bij de vorige zoekopdracht.
      pas(zichtbaar.length ? L.latLngBounds(zichtbaar) : grens.getBounds());
    },
  };
}
