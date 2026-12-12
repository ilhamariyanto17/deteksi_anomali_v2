import { MapContainer, TileLayer, Polygon, Marker, Popup } from 'react-leaflet'
import L from 'leaflet'

const vertexIcon = (active) => L.divIcon({
  className: '',
  html: `<div style="width:14px;height:14px;border-radius:50%;background:${active ? '#2563EB' : '#ffffff'};border:2.5px solid #2563EB;box-shadow:0 1px 3px rgba(0,0,0,.4)"></div>`,
  iconSize: [14, 14],
  iconAnchor: [7, 7],
})

export default function GeometryEditor({ vertices, referenceVertices, onDragVertex, selectedIndex, onSelectVertex, center, zoom = 18 }) {
  return (
    <MapContainer center={center} zoom={zoom} className="h-full w-full" scrollWheelZoom>
      <TileLayer
        attribution='&copy; Esri'
        url="/tiles/esri/{z}/{x}/{y}"
      />

      {referenceVertices?.length > 2 && (
        <Polygon positions={referenceVertices} pathOptions={{ color: '#FBBF24', weight: 1.5, dashArray: '4 3', fillOpacity: 0.05 }} />
      )}

      {vertices.length > 2 && (
        <Polygon positions={vertices} pathOptions={{ color: '#22C55E', weight: 2.5, fillColor: '#22C55E', fillOpacity: 0.15 }} />
      )}

      {vertices.map((v, i) => (
        <Marker
          key={i}
          position={v}
          draggable
          icon={vertexIcon(i === selectedIndex)}
          eventHandlers={{
            click: () => onSelectVertex(i),
            dragend: (e) => onDragVertex(i, [e.target.getLatLng().lat, e.target.getLatLng().lng]),
          }}
        >
          <Popup>Vertex #{i + 1}</Popup>
        </Marker>
      ))}
    </MapContainer>
  )
}
