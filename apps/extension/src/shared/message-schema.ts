/**
 * Schemas for every message that reaches the background from a web page's process (content script)
 * or from the in-page card. A payload that does not fit is refused; unknown keys are dropped, so a
 * handler only ever sees the fields listed here.
 */

import { FORM_KINDS, type MessageMap, type MessageType } from './messages';

type Check = (v: unknown) => unknown;
/** Marks a value that does not fit. */
const BAD = Symbol('bad');

const str = (max: number): Check => (v) => (typeof v === 'string' && v.length <= max ? v : BAD);
const bool: Check = (v) => (typeof v === 'boolean' ? v : BAD);
const num: Check = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : BAD);
const oneOf = (...values: readonly string[]): Check => (v) => (typeof v === 'string' && values.includes(v) ? v : BAD);
const nullable = (c: Check): Check => (v) => (v === null ? null : c(v));
const optional = (c: Check): Check => (v) => (v === undefined ? undefined : c(v));
const list = (c: Check, max: number): Check => (v) => {
  if (!Array.isArray(v) || v.length > max) return BAD;
  const out = v.map(c);
  return out.includes(BAD) ? BAD : out;
};
const obj = (shape: Record<string, Check>): Check => (v) => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return BAD;
  const out: Record<string, unknown> = {};
  for (const [key, check] of Object.entries(shape)) {
    const value = check(Object.hasOwn(v, key) ? (v as Record<string, unknown>)[key] : undefined);
    if (value === BAD) return BAD;
    if (value !== undefined) out[key] = value;
  }
  return out;
};

const none = obj({});
const uuid = str(64);
const username = str(512);
const password = str(1024);
const master = str(4096);
const b64 = str(8192);
const formKind = oneOf(...FORM_KINDS);

const createOptions = obj({
  rp: obj({ id: optional(str(255)), name: str(1024) }),
  user: obj({ id: str(256), name: str(1024), displayName: str(1024) }),
  challenge: b64,
  pubKeyCredParams: list(obj({ alg: num }), 64),
  excludeCredentials: list(obj({ id: str(2048) }), 256),
});
const getOptions = obj({
  rpId: optional(str(255)),
  challenge: b64,
  allowCredentials: list(obj({ id: str(2048) }), 256),
  mediation: str(32),
});

const SCHEMAS: { readonly [K in MessageType]?: Check } = {
  'inline:check': obj({ otp: optional(bool), newPassword: optional(bool), login: optional(bool) }),
  'content:policy': none,
  'content:show': obj({ mode: nullable(oneOf('fill', 'otp', 'generate', 'menu')), field: optional(oneOf('login', 'new', 'otp')) }),
  'content:capture': obj({ username, password, kind: formKind, currentPassword: optional(password) }),
  'content:outcome': obj({ verdict: oneOf('success', 'failure') }),
  'content:arrived': obj({ form: nullable(formKind), error: bool, challenge: bool }),
  'content:followup': none,
  'content:webauthn': (v) => {
    const kind = (v as { kind?: unknown } | null)?.kind;
    if (kind !== 'create' && kind !== 'get') return BAD;
    return obj({ requestId: str(128), kind: oneOf(kind), options: kind === 'create' ? createOptions : getOptions })(v);
  },
  'content:webauthn-abort': obj({ requestId: str(128) }),
  'content:qr-region': obj({ rect: obj({ x: num, y: num, w: num, h: num }), viewportWidth: num, viewportHeight: num }),
  'content:qr-cancel': none,

  'inline:state': none,
  'inline:unlock': obj({ masterPassword: master }),
  'inline:fill': obj({ entryId: uuid }),
  'inline:create': obj({ username, password, entryId: optional(uuid) }),
  'inline:close': obj({ forSite: bool, done: optional(bool) }),
  'inline:pending': none,
  'inline:save': obj({
    action: oneOf('save', 'dismiss', 'never'),
    masterPassword: optional(master),
    edits: optional(obj({ title: optional(str(4096)), username: optional(str(4096)), email: optional(str(4096)) })),
    vaultId: optional(str(64)),
    entryId: optional(uuid),
  }),
  'inline:passkey-state': none,
  'inline:passkey-respond': obj({
    action: oneOf('approve', 'fallback', 'cancel'),
    credentialId: optional(str(2048)),
    masterPassword: optional(master),
    vaultId: optional(str(64)),
    entryId: optional(uuid),
  }),
  'inline:otp-state': none,
  'inline:otp-fill': obj({ entryId: uuid }),
  'inline:generate-fill': obj({ password }),
};

/** The cleaned payload, or null when the message has no schema or does not fit it. */
export function parsePayload<K extends MessageType>(type: K, payload: unknown): MessageMap[K]['req'] | null {
  if (!Object.hasOwn(SCHEMAS, type)) return null;
  const value = SCHEMAS[type]!(payload);
  return value === BAD ? null : (value as MessageMap[K]['req']);
}
