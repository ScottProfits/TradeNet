// Hosts the image optimizer is allowed to resize (see next.config.js).
const RESIZABLE = /^https:\/\/(nxcjjpfiubjrnlribnma\.supabase\.co\/storage\/v1\/object\/public\/|img\.clerk\.com\/|images\.clerk\.dev\/)/;

// Avatars are stored at full size (uploaded photos, sign-up photos), so a
// 40px circle was downloading a large original — that's why they popped in
// seconds after everything else. Serve a small, edge-cached copy instead.
export function avatarSrc(src: string) {
  return RESIZABLE.test(src) ? `/_next/image?url=${encodeURIComponent(src)}&w=256&q=70` : src;
}
