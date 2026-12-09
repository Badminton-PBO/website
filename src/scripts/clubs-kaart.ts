import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import provincie from '../data/oost-vlaanderen.json';

interface KaartClub {
  naam: string;
  type: 'competitie' | 'recreanten';
  website?: string;
  lat: number;
  lng: number;
}

/** Clubs op dezelfde plaats (zelfde sporthal) delen één punt, met alle namen in het venstertje. */
export function maakKaart(el: HTMLElement, clubs: KaartClub[]) {
  const kaart = L.map(el, { scrollWheelZoom: false, zoomControl: true, minZoom: 8 });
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
  const grens = L.polygon(gaten, { color: '#005E44', weight: 2, fill: true, fillColor: '#DCF7C8', fillOpacity: 0.25, interactive: false }).addTo(kaart);
  kaart.setMaxBounds(grens.getBounds().pad(0.4));

  const perPlaats = new Map<string, KaartClub[]>();
  for (const c of clubs) {
    const sleutel = `${c.lat.toFixed(4)},${c.lng.toFixed(4)}`;
    perPlaats.set(sleutel, [...(perPlaats.get(sleutel) ?? []), c]);
  }

  const punten = [...perPlaats.values()].map((groep) => {
    const { lat, lng } = groep[0];
    const heeftCompetitie = groep.some((c) => c.type === 'competitie');
    const heeftRecreanten = groep.some((c) => c.type === 'recreanten');
    // Competitie: donkergroene bol. Recreanten: limoenen ruit. Beide 16px en licht doorzichtig, zodat de kaart erdoor blijft zichtbaar.
    const vorm = heeftCompetitie
      ? 'border-radius:9999px;background:#005E44;border:2px solid #fff'
      : 'border-radius:3px;transform:rotate(45deg) scale(.85);background:#A1F16B;border:2px solid #005E44';
    const maat = groep.length > 1 ? 22 : 16;
    const icoon = L.divIcon({
      className: '',
      iconSize: [maat, maat],
      iconAnchor: [maat / 2, maat / 2],
      html: `<span style="display:grid;place-items:center;width:${maat}px;height:${maat}px;box-sizing:border-box;opacity:.8;${vorm};color:${heeftCompetitie ? '#fff' : '#0C2A20'};font:700 11px/1 sans-serif;box-shadow:0 1px 3px rgba(0,0,0,.35)"><span style="${vorm.includes('rotate') ? 'transform:rotate(-45deg)' : ''}">${groep.length > 1 ? groep.length : ''}</span></span>`,
    });
    const marker = L.marker([lat, lng], { icon: icoon, title: groep.map((c) => c.naam).join(', '), keyboard: true });

    const inhoud = document.createElement('div');
    for (const c of groep) {
      const blok = document.createElement('div');
      blok.style.margin = '0 0 6px';
      const titel = document.createElement('strong');
      titel.textContent = c.naam;
      blok.append(titel, document.createElement('br'));
      const soort = document.createElement('span');
      soort.textContent = c.type === 'competitie' ? 'Competitie' : 'Recreanten';
      blok.append(soort);
      for (const [tekst, href] of [
        ['Website', c.website],
        ['Route', `https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lng}`],
      ] as const) {
        if (!href) continue;
        const a = document.createElement('a');
        a.href = href;
        a.textContent = tekst;
        a.target = '_blank';
        a.rel = 'noopener';
        a.style.marginLeft = '10px';
        a.style.color = '#005E44';
        blok.append(a);
      }
      inhoud.append(blok);
    }
    if (heeftCompetitie && heeftRecreanten) marker.options.title += ' (competitie en recreanten)';
    marker.bindPopup(inhoud);
    return { marker, namen: groep.map((c) => c.naam) };
  });

  const passend = (toonbaar: typeof punten) => {
    if (toonbaar.length) kaart.fitBounds(L.latLngBounds(toonbaar.map((p) => p.marker.getLatLng())), { padding: [30, 30], maxZoom: 12 });
  };
  punten.forEach((p) => p.marker.addTo(kaart));
  passend(punten);

  return {
    toon(namen: Set<string>) {
      const toonbaar = punten.filter((p) => p.namen.some((n) => namen.has(n)));
      for (const p of punten) {
        if (toonbaar.includes(p)) p.marker.addTo(kaart);
        else p.marker.remove();
      }
      passend(toonbaar);
    },
  };
}
