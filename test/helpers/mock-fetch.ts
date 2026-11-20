type RouteHandler = (
  url: URL,
  init?: RequestInit,
) => Promise<Response> | Response;

interface Route {
  match: (url: URL) => boolean;
  handler: RouteHandler;
}

const originalFetch = globalThis.fetch;
let routes: Route[] = [];

export function route(pathIncludes: string, handler: RouteHandler): Route {
  return {
    match: (url) =>
      url.href.includes(pathIncludes) || url.pathname.includes(pathIncludes),
    handler,
  };
}

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export function textResponse(body: string, status = 200): Response {
  return new Response(body, { status });
}

export function mockFetch(nextRoutes: Route[]): void {
  routes = nextRoutes;
  globalThis.fetch = (async (
    input: string | URL | Request,
    init?: RequestInit,
  ) => {
    const url = new URL(
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url,
    );
    for (const r of routes) {
      if (r.match(url)) return r.handler(url, init);
    }
    throw new Error(`Unexpected fetch: ${url.href}`);
  }) as typeof fetch;
}

export function restoreMockFetch(): void {
  globalThis.fetch = originalFetch;
  routes = [];
}
