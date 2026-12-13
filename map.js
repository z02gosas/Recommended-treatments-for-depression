// ---------- Proyección Equal Earth (EPSG:8857, sobre esfera) ----------
const A1 = 1.340264, A2 = -0.081106, A3 = 0.000893, A4 = 0.003796;
const M = Math.sqrt(3) / 2;
const RAD = Math.PI / 180;
const MAX_X = Math.PI / (M * A1); // borde del mundo en el ecuador
const MAX_Y = 1.3173627;          // polos
 
const poly = t => t * (A1 + A2 * t ** 2 + t ** 6 * (A3 + A4 * t ** 2));
const dPoly = t => A1 + 3 * A2 * t ** 2 + t ** 6 * (7 * A3 + 9 * A4 * t ** 2);
 
const EqualEarth = {
  bounds: L.bounds([-MAX_X, -MAX_Y], [MAX_X, MAX_Y]),
 
  project(latlng) {
    const t = Math.asin(M * Math.sin(latlng.lat * RAD));
    return L.point(latlng.lng * RAD * Math.cos(t) / (M * dPoly(t)), poly(t));
  },
 
  unproject(point) {
    const y = Math.max(-MAX_Y, Math.min(MAX_Y, point.y));
    let t = y;
    for (let i = 0; i < 12; i++) t -= (poly(t) - y) / dPoly(t); // Newton
    const lat = Math.asin(Math.min(1, Math.max(-1, Math.sin(t) / M))) / RAD;
    const lng = M * point.x * dPoly(t) / Math.cos(t) / RAD;
    return L.latLng(lat, lng);
  }
};
 
const k = 1 / (2 * MAX_X);
const CRS_EqualEarth = L.extend({}, L.CRS.Earth, {
  code: 'EPSG:8857',
  projection: EqualEarth,
  transformation: new L.Transformation(k, 0.5, -k, 0.5),
  wrapLng: null
});
 
// ---------- Mapa ----------
const map = L.map('map', {
  crs: CRS_EqualEarth,
  minZoom: 1,
  maxZoom: 8,
  attributionControl: true
}).setView([0, 0], 1);
 
// ---------- Estilo ----------
map.getContainer().style.background = '#fff';
 
// Contorno del globo (océano)
const outline = [];
for (let lat = -90; lat <= 90; lat += 2) outline.push([lat, 180]);
for (let lat = 90; lat >= -90; lat -= 2) outline.push([lat, -180]);
L.polygon(outline, {
  color: '#c4cbce', weight: 1, fillColor: '#d4dadc', fillOpacity: 1, interactive: false
}).addTo(map);
 
// Países (vectoriales: los mosaicos Mercator no sirven en esta proyección)
const NE = 'https://cdn.jsdelivr.net/gh/nvkelso/natural-earth-vector@v5.1.2/geojson/';
 
// Nombres de países en español; aparecen según el nivel de zoom
map.createPane('nombres').style.zIndex = 420;
map.getPane('nombres').style.pointerEvents = 'none';
const names = L.layerGroup().addTo(map);
let countries = [];
 
function drawNames() {
  names.clearLayers();
  countries.forEach(({ properties: p }) => {
    if (p.MIN_LABEL > map.getZoom() + 0.5) return;
    L.marker([p.LABEL_Y, p.LABEL_X], {
      pane: 'nombres', interactive: false, keyboard: false,
      icon: L.divIcon({ className: 'pais', html: `<span>${p.NAME_ES}</span>`, iconSize: [0, 0] })
    }).addTo(names);
  });
}
map.on('zoomend', drawNames);
 
document.head.insertAdjacentHTML('beforeend', `<style>
  .pais span { position: absolute; transform: translate(-50%, -50%); white-space: nowrap;
    font: 11px system-ui, sans-serif; color: #6b6f73; text-shadow: 0 0 3px #fff, 0 0 3px #fff; }
</style>`);
 
fetch(NE + 'ne_50m_admin_0_countries.geojson')
  .then(res => {
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  })
  .then(geo => {
    L.geoJSON(geo, {
      interactive: false,
      attribution: 'Natural Earth',
      style: { color: '#c9c9c9', weight: 0.7, fillColor: '#fafaf8', fillOpacity: 1 }
    }).addTo(map);
    countries = geo.features;
    drawNames();
 
    // Lagos, encima de los países
    fetch(NE + 'ne_50m_lakes.geojson')
      .then(res => res.json())
      .then(lakes => L.geoJSON(lakes, {
        interactive: false,
        style: { color: '#c4cbce', weight: 0.5, fillColor: '#d4dadc', fillOpacity: 1 }
      }).addTo(map))
      .catch(err => console.error('No se pudieron cargar los lagos:', err));
  })
  .catch(err => console.error('No se pudieron cargar los países:', err));
 
// ---------- Marcadores ----------
const markers = L.layerGroup().addTo(map);
 
// fitBounds solo mira las esquinas; en Equal Earth hay que proyectar cada punto
function fitToRecords(records, padding = 30) {
  const px = L.bounds(records.map(r => map.project([r.lat, r.lng], 0)));
  const size = map.getSize().subtract([2 * padding, 2 * padding]);
  const box = px.getSize();
  const zoom = Math.floor(Math.log2(Math.min(size.x / box.x, size.y / box.y)));
  const safeZoom = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), zoom));
  map.setView(map.unproject(px.getCenter(), 0), safeZoom);
}
 
fetch('data.json')
  .then(res => res.json())
  .then(records => {
    records.forEach(rec => {
      L.marker([rec.lat, rec.lng]).bindPopup(rec.text).addTo(markers);
    });
    if (records.length > 0) fitToRecords(records);
  })
  .catch(err => console.error('Failed to load data.json:', err));
 