import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

/*
 * Mapa pequeño de solo lectura con varios puntos (Leaflet + OpenStreetMap).
 *   puntos: [{ lat, lon, color, texto, tipo: 'relleno' | 'anillo' }]
 *   linea:  [[lat, lon], [lat, lon]]  (opcional, se dibuja punteada)
 */
/** Leaflet inserta el texto del tooltip como HTML: se escapa para que nombres de comercio o ciudad no ejecuten código. */
const escaparHtml = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

export default function MiniMapa({ puntos, linea, alto = 260 }) {
  const contenedor = useRef(null)
  const validos = puntos.filter((p) => p.lat != null && p.lon != null)
  const clave = JSON.stringify([validos, linea])

  useEffect(() => {
    if (!validos.length) return undefined
    const m = L.map(contenedor.current, { scrollWheelZoom: false, attributionControl: true })
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m)

    if (linea) {
      L.polyline(linea, { color: '#d0343c', weight: 2, dashArray: '6 6', opacity: 0.8 }).addTo(m)
    }
    validos.forEach((p) => {
      const anillo = p.tipo === 'anillo'
      L.circleMarker([p.lat, p.lon], {
        radius: anillo ? 11 : 7,
        color: anillo ? p.color : '#fff',
        weight: anillo ? 3 : 2,
        fillColor: p.color,
        fillOpacity: anillo ? 0.15 : 1,
      }).bindTooltip(escaparHtml(p.texto), { direction: 'top', offset: [0, -8] }).addTo(m)
    })

    const limites = L.latLngBounds(validos.map((p) => [p.lat, p.lon]))
    if (validos.length > 1 && limites.getNorthEast().distanceTo(limites.getSouthWest()) > 50) {
      m.fitBounds(limites, { padding: [36, 36], maxZoom: 15 })
    } else {
      m.setView([validos[0].lat, validos[0].lon], 14)
    }
    const t = setTimeout(() => m.invalidateSize(), 80)
    return () => { clearTimeout(t); m.remove() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave])

  if (!validos.length) return <div className="mini-mapa mini-mapa-vacio" style={{ height: alto }}>Sin coordenadas para mostrar</div>
  return <div ref={contenedor} className="mini-mapa" style={{ height: alto }} />
}
