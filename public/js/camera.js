// Driver's eye is defined in car coordinates (metres, +Z forward).
// The fallback matches the helmet position of the supplied formula models.
export const FALLBACK_EYE = Object.freeze({ x: 0, y: .81, z: .375 });
export const COCKPIT_PITCH = -3 * Math.PI / 180;

// The visor is in front of the driver's eyes. Move the eye back 4.5 cm
// from the rear extent of the visor rather than sitting on top of the helmet.
export function eyeFromVisor(bounds) {
  if (!bounds || bounds.isEmpty()) return FALLBACK_EYE;
  return {
    x: (bounds.min.x + bounds.max.x) / 2,
    y: (bounds.min.y + bounds.max.y) / 2,
    z: bounds.min.z - .045,
  };
}

export function cockpitPose(car, eye = FALLBACK_EYE, bump = 0) {
  const s = Math.sin(car.heading), c = Math.cos(car.heading);
  const x = car.pos.x + c * eye.x + s * eye.z;
  const y = (car.pos.y || 0) + eye.y + bump;
  const z = car.pos.z - s * eye.x + c * eye.z;
  // Look toward the horizon, not a fixed point relative to the car origin.
  return {
    position: { x, y, z },
    target: { x: x + s * 20, y: y + Math.tan(COCKPIT_PITCH) * 20, z: z + c * 20 },
  };
}
