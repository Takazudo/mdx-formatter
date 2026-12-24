const DOC_ORIGIN = 'https://mdx-formatter.zudolab.dev';
const LEGACY_DOC_HOST = 'mdx-formatter.takazudomodular.com';
const PARENT_SITE_HOST = 'takazudomodular.com';
const LEGACY_PATH_PREFIX = '/pj/mdx-formatter';
const DOC_HOSTS = new Set([new URL(DOC_ORIGIN).hostname, LEGACY_DOC_HOST]);

export function getLegacyRedirect(requestUrl) {
  const url = new URL(requestUrl);

  if (!DOC_HOSTS.has(url.hostname) && url.hostname !== PARENT_SITE_HOST) {
    return null;
  }

  const isLegacyPath =
    url.pathname === LEGACY_PATH_PREFIX || url.pathname.startsWith(`${LEGACY_PATH_PREFIX}/`);

  if (!isLegacyPath && url.hostname !== LEGACY_DOC_HOST) {
    return null;
  }

  const destination = new URL(DOC_ORIGIN);
  destination.pathname = isLegacyPath
    ? url.pathname.slice(LEGACY_PATH_PREFIX.length)
    : url.pathname;
  destination.search = url.search;

  return destination.toString();
}

export default {
  fetch(request, env) {
    const redirectLocation = getLegacyRedirect(request.url);

    if (redirectLocation) {
      return Response.redirect(redirectLocation, 301);
    }

    // This Worker is layered over the parent site's origin only for the
    // legacy docs route. Defer any non-matching request to that origin.
    if (new URL(request.url).hostname === PARENT_SITE_HOST) {
      return fetch(request);
    }

    return env.ASSETS.fetch(request);
  },
};
