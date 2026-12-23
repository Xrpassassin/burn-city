// Derive the visible base from the server's occupied tile rectangle. Do not
// register a second collision shape: client and server already use this grid.
export function solidFootprint(layout, [c0,c1,r0,r1]) {
  const { cell, gw, gh } = layout;
  return {
    x0:(c0-gw/2)*cell, x1:(c1+1-gw/2)*cell,
    z0:(r0-gh/2)*cell, z1:(r1+1-gh/2)*cell,
  };
}

export function fitSolidDressing(size, width, depth, yaw) {
  const c=Math.abs(Math.cos(yaw)), s=Math.abs(Math.sin(yaw));
  const w=c*size.x+s*size.z, d=s*size.x+c*size.z;
  return Math.min(width*.86/Math.max(w,.01), depth*.86/Math.max(d,.01), 1.9/Math.max(size.y,.01));
}
