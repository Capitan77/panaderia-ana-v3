export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
export function safePath(path, fallback = '/carta') {
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || /[\\\r\n]/.test(path)) return fallback;
  try { const u = new URL(path, 'https://ana.invalid'); return u.origin === 'https://ana.invalid' ? u.pathname + u.search : fallback; } catch { return fallback; }
}
export function distanceKm(aLat, aLng, bLat, bLng) {
  const r = Math.PI / 180;
  const a = Math.sin((bLat-aLat)*r/2)**2 + Math.cos(aLat*r)*Math.cos(bLat*r)*Math.sin((bLng-aLng)*r/2)**2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}
export function inCoverage(zone, address) {
  if (!zone?.active || zone.id !== address.zone_id) return false;
  if (zone.coverage === 'district') return true;
  const coords = [zone.lat,zone.lng,address.lat,address.lng];
  if (coords.some(x => typeof x !== 'number' || !Number.isFinite(x))) return false;
  return distanceKm(zone.lat,zone.lng,address.lat,address.lng) <= zone.radius_km;
}
// Fecha ISO de calendario en Lima, independiente del navegador.
export function limaDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
  const part = type => parts.find(p=>p.type===type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
// Estimaciones de preparación/entrega, no reservas de agenda ni condiciones de apertura.
export const DEFAULT_ETA = Object.freeze({delivery:40,pickup:15});
export function validEtaMinutes(value) { return Number.isInteger(value)&&value>=1&&value<=1440; }
export function fulfillmentMinutes(settings, delivery) {
  if (delivery !== 'delivery' && delivery !== 'pickup') throw new Error('Modalidad no válida.');
  const value=settings?.[`${delivery}_eta_minutes`];
  return validEtaMinutes(value)?value:DEFAULT_ETA[delivery];
}
export function fulfillmentEstimate(settings, delivery, now = new Date()) {
  const minutes=fulfillmentMinutes(settings,delivery);
  return {minutes,at:new Date(now.getTime()+minutes*60000).toISOString()};
}
// Agrega las nuevas preferencias a las bases existentes sin modificar pedidos anteriores.
export function withFulfillmentDefaults(settings) {
  return {...settings,delivery_eta_minutes:fulfillmentMinutes(settings,'delivery'),pickup_eta_minutes:fulfillmentMinutes(settings,'pickup')};
}
export function canTransition(from, to, delivery) {
  const next = { paid:['preparing'], preparing:[delivery==='pickup'?'ready':'out_for_delivery'], ready:['completed'], out_for_delivery:['completed'] };
  return (next[from] ?? []).includes(to);
}
export function paymentEnvironmentAllowed(appEnv, paymentEnv, dbEnv) {
  if (!['development','staging','production'].includes(appEnv) || !['live','sandbox'].includes(paymentEnv)) return false;
  return paymentEnv===dbEnv && (appEnv==='production' ? paymentEnv==='live' : paymentEnv==='sandbox');
}

// Solo para mostrar fielmente los comprobantes históricos de la edición 2.5.
export function formatDeliveryWindow(window) {
  if (!window?.start || !window?.end) return 'No registrado';
  const fmt = new Intl.DateTimeFormat('es-PE',{timeZone:'America/Lima',hour:'2-digit',minute:'2-digit',hour12:true});
  return `${fmt.format(new Date(window.start))} – ${fmt.format(new Date(window.end))}`;
}
