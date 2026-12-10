const publicCatalogRoute = /^\/(?:index\.html|courses\/[A-Z0-9-]{1,24})?$/;
const authRoute = /^\/(?:login|register)\/?$/;
const protectedRoute = /^\/(?:profile|history|saved-exams|review-mistakes|exam-details|checkin|test-center|system-test|exam(?:\/(?:agreement|tutorial|review|revoked))?|report\/[a-zA-Z0-9-]{1,80}|admin-cert(?:\/(?:exams|users|activity|audit))?)\/?$/;

export const isPublicCatalogPath = (path: string) => publicCatalogRoute.test(path.replace(/\/$/, '') || '/');
export const isAuthPath = (path: string) => authRoute.test(path);
export const isProtectedPracticePath = (path: string) => protectedRoute.test(path);

export function loginPath(destination: string) {
  return `/login?${new URLSearchParams({ next: destination })}`;
}

export function loginDestination(search: string, origin: string) {
  const candidate = new URLSearchParams(search).get('next');
  if (!candidate?.startsWith('/') || candidate.length > 250) return undefined;
  let url: URL;
  try { url = new URL(candidate, origin); } catch { return undefined; }
  if (url.origin !== origin || !isProtectedPracticePath(url.pathname)) return undefined;
  return url;
}
