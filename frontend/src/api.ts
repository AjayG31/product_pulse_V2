type UnauthorizedHandler = () => void;

let authenticated = false;
let expiryHandled = false;
let sessionController = new AbortController();
let unauthorizedHandler: UnauthorizedHandler | null = null;

export function registerUnauthorizedHandler(handler: UnauthorizedHandler): () => void {
  unauthorizedHandler = handler;
  return () => {
    if (unauthorizedHandler === handler) unauthorizedHandler = null;
  };
}

export function beginAuthenticatedApiSession(): void {
  sessionController = new AbortController();
  authenticated = true;
  expiryHandled = false;
}

export function endAuthenticatedApiSession(): void {
  authenticated = false;
  if (!sessionController.signal.aborted) sessionController.abort();
  sessionController = new AbortController();
  expiryHandled = false;
}

function requestSignal(requestSignal: AbortSignal | null | undefined, sessionSignal: AbortSignal): AbortSignal {
  if (!requestSignal) return sessionSignal;
  if (requestSignal.aborted) return requestSignal;
  return AbortSignal.any([sessionSignal, requestSignal]);
}

/** Fetch once within the current session scope; this function never retries a request. */
export async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const usesActiveSession = authenticated;
  if (!usesActiveSession && unauthorizedHandler) {
    throw new DOMException("No active authenticated session", "AbortError");
  }
  const requestSession = sessionController;
  const signal = usesActiveSession
    ? requestSignal(init.signal, requestSession.signal)
    : init.signal ?? undefined;
  const response = await fetch(input, {
    ...init,
    credentials: init.credentials ?? "include",
    ...(signal ? { signal } : {}),
  });

  if (
    response.status === 401
    && usesActiveSession
    && authenticated
    && sessionController === requestSession
    && !expiryHandled
  ) {
    expiryHandled = true;
    authenticated = false;
    requestSession.abort();
    unauthorizedHandler?.();
  }

  return response;
}
