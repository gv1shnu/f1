// Hysteresis prevents switching geometry every frame near a distance boundary.
export function opponentDetail(distance, previous='near') {
  if (distance > 260 || (previous==='hidden' && distance>235)) return 'hidden';
  if (distance > 95 || (previous==='far' && distance>75)) return 'far';
  return 'near';
}
