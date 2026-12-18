const centers = {
  head: [0,1.66,-.04],
  body: [0,1.16,0],
  la: [-.33,1.19,-.06],
  ra: [.33,1.19,-.06],
  ll: [-.135,.425,0],
  rl: [.135,.425,0]
}
export function aim(shooter, target, zone, eye=1.6) {
  const [x,y,z] = Array.isArray(zone) ? zone : centers[zone]
  const c=Math.cos(target.yaw), s=Math.sin(target.yaw)
  const dx = x*c + z*s + target.x - shooter.x
  const dz = -x*s + z*c + target.z - shooter.z
  const dy = y - eye
  return {yaw: Math.atan2(-dx,-dz), pitch: Math.atan2(dy,Math.hypot(dx,dz))}
}
