import L from 'leaflet'

export function createSeverityIcon(level: string | null | undefined): L.DivIcon {
  const normalized = (level || 'UNKNOWN').toUpperCase()

  let color = '#6b7280'
  if (normalized === 'CRITICAL') color = '#dc2626'
  else if (normalized === 'HIGH') color = '#ea580c'
  else if (normalized === 'MEDIUM') color = '#d97706'
  else if (normalized === 'LOW') color = '#16a34a'

  return L.divIcon({
    className: 'crashlink-severity-marker',
    html: `
      <div style="
        width: 22px;
        height: 22px;
        background: ${color};
        border: 3px solid #ffffff;
        border-radius: 9999px;
        box-shadow: 0 2px 8px rgba(0,0,0,0.45);
        transform: translate(-50%, -50%);
      "></div>
    `,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  })
}

export function createUserLocationIcon(): L.DivIcon {
  return L.divIcon({
    className: 'crashlink-user-marker',
    html: `
      <div style="
        width: 18px;
        height: 18px;
        background: #2563eb;
        border: 3px solid #ffffff;
        border-radius: 9999px;
        box-shadow: 0 0 0 4px rgba(37, 99, 235, 0.3);
      "></div>
    `,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  })
}