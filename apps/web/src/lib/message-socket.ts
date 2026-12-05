/** Fixed sub-protocol the Admin message endpoint negotiates. It is a plain name, not a credential. */
export const MESSAGE_SOCKET_AUTH_PROTOCOL = 'continew.auth.v1'

const BEARER_PROTOCOL_PREFIX = 'Bearer.'

/**
 * The message WebSocket endpoint URL. It never carries a query string: browsers cannot set request
 * headers on a WebSocket, so the access token travels as a sub-protocol item instead of in the URL.
 */
export function messageSocketUrl(apiBaseUrl: string, pageHref: string): string {
  const url = new URL(`${apiBaseUrl}/websocket`, pageHref)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  return url.href
}

/**
 * Sub-protocols for the message socket: the fixed name first, then the access token as one
 * `Bearer.<base64url>` item (URL-safe alphabet, no padding, token encoded as UTF-8).
 */
export function messageSocketProtocols(accessToken: string): string[] {
  const bytes = new TextEncoder().encode(accessToken)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  const encoded = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return [MESSAGE_SOCKET_AUTH_PROTOCOL, `${BEARER_PROTOCOL_PREFIX}${encoded}`]
}
