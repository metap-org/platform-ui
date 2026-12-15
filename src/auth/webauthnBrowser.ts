/**
 * The browser side of WebAuthn: the server speaks the WebAuthn JSON form (base64url strings, the
 * same shape `PublicKeyCredential.parse*FromJSON` and `credential.toJSON()` use), `navigator.credentials`
 * wants ArrayBuffers. The native helpers are used when the browser has them; the conversion below
 * is the fallback for the browsers that do not (roadmap 130 and 131).
 */

/** What the server hands out: `{ publicKey: {...}, mediation?: ... }`. */
export type CredentialOptionsJSON = {
  publicKey: Record<string, unknown>;
  mediation?: CredentialMediationRequirement;
};

/** What goes back: the credential in WebAuthn JSON form. */
export type CredentialJSON = Record<string, unknown>;

export function isWebAuthnSupported(): boolean {
  return typeof window !== "undefined" && typeof window.PublicKeyCredential !== "undefined";
}

/** Whether the browser can offer passkeys in the email field's autofill (`mediation: "conditional"`). */
export async function isConditionalMediationAvailable(): Promise<boolean> {
  if (!isWebAuthnSupported()) return false;
  const pkc = window.PublicKeyCredential as typeof PublicKeyCredential & {
    isConditionalMediationAvailable?: () => Promise<boolean>;
  };
  return (await pkc.isConditionalMediationAvailable?.()) === true;
}

/** Whether this device has a built-in authenticator (Touch ID, Windows Hello, a phone). */
export async function isPlatformAuthenticatorAvailable(): Promise<boolean> {
  if (!isWebAuthnSupported()) return false;
  return (
    (await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()) === true
  );
}

const B64 = /-/g;
const B64_ = /_/g;

export function base64UrlToBytes(value: string): ArrayBuffer {
  const padded = value
    .replace(B64, "+")
    .replace(B64_, "/")
    .padEnd(Math.ceil(value.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

export function bytesToBase64Url(buffer: ArrayBuffer | null | undefined): string {
  if (!buffer) return "";
  let binary = "";
  for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

type Descriptor = { id: string; type: string; transports?: string[] };

function descriptors(list: unknown): PublicKeyCredentialDescriptor[] | undefined {
  if (!Array.isArray(list)) return undefined;
  return (list as Descriptor[]).map((d) => ({
    id: base64UrlToBytes(d.id),
    type: d.type as PublicKeyCredentialType,
    ...(d.transports ? { transports: d.transports as AuthenticatorTransport[] } : {}),
  }));
}

function creationOptions(json: Record<string, unknown>): PublicKeyCredentialCreationOptions {
  const native = (
    window.PublicKeyCredential as unknown as {
      parseCreationOptionsFromJSON?: (o: unknown) => PublicKeyCredentialCreationOptions;
    }
  ).parseCreationOptionsFromJSON;
  if (native) return native(json);
  const user = json.user as { id: string; name: string; displayName: string };
  return {
    ...(json as unknown as PublicKeyCredentialCreationOptions),
    challenge: base64UrlToBytes(json.challenge as string),
    user: { ...user, id: base64UrlToBytes(user.id) },
    excludeCredentials: descriptors(json.excludeCredentials),
  };
}

function requestOptions(json: Record<string, unknown>): PublicKeyCredentialRequestOptions {
  const native = (
    window.PublicKeyCredential as unknown as {
      parseRequestOptionsFromJSON?: (o: unknown) => PublicKeyCredentialRequestOptions;
    }
  ).parseRequestOptionsFromJSON;
  if (native) return native(json);
  return {
    ...(json as unknown as PublicKeyCredentialRequestOptions),
    challenge: base64UrlToBytes(json.challenge as string),
    allowCredentials: descriptors(json.allowCredentials),
  };
}

function attestationToJSON(credential: PublicKeyCredential): CredentialJSON {
  const native = (credential as unknown as { toJSON?: () => CredentialJSON }).toJSON;
  if (native) return native.call(credential);
  const response = credential.response as AuthenticatorAttestationResponse;
  return {
    id: credential.id,
    rawId: bytesToBase64Url(credential.rawId),
    type: credential.type,
    authenticatorAttachment: credential.authenticatorAttachment ?? undefined,
    clientExtensionResults: credential.getClientExtensionResults(),
    response: {
      clientDataJSON: bytesToBase64Url(response.clientDataJSON),
      attestationObject: bytesToBase64Url(response.attestationObject),
      transports: response.getTransports?.() ?? [],
    },
  };
}

function assertionToJSON(credential: PublicKeyCredential): CredentialJSON {
  const native = (credential as unknown as { toJSON?: () => CredentialJSON }).toJSON;
  if (native) return native.call(credential);
  const response = credential.response as AuthenticatorAssertionResponse;
  return {
    id: credential.id,
    rawId: bytesToBase64Url(credential.rawId),
    type: credential.type,
    authenticatorAttachment: credential.authenticatorAttachment ?? undefined,
    clientExtensionResults: credential.getClientExtensionResults(),
    response: {
      clientDataJSON: bytesToBase64Url(response.clientDataJSON),
      authenticatorData: bytesToBase64Url(response.authenticatorData),
      signature: bytesToBase64Url(response.signature),
      userHandle: response.userHandle ? bytesToBase64Url(response.userHandle) : undefined,
    },
  };
}

/** Asks the authenticator to make a key from the server's creation options. Rejects with the
 *  browser's `DOMException` (`NotAllowedError` when the person cancelled or it timed out,
 *  `InvalidStateError` when the authenticator already holds a key for this account). */
export async function createCredential(options: CredentialOptionsJSON): Promise<CredentialJSON> {
  if (!isWebAuthnSupported()) throw new WebAuthnUnsupportedError();
  const credential = await navigator.credentials.create({
    publicKey: creationOptions(options.publicKey),
  });
  if (!(credential instanceof PublicKeyCredential)) throw new WebAuthnUnsupportedError();
  return attestationToJSON(credential);
}

/** Asks the authenticator to sign the server's request options. `signal` aborts a pending
 *  conditional (autofill) request when the person types a password instead. */
export async function getCredential(
  options: CredentialOptionsJSON,
  extra: { signal?: AbortSignal; mediation?: CredentialMediationRequirement } = {},
): Promise<CredentialJSON> {
  if (!isWebAuthnSupported()) throw new WebAuthnUnsupportedError();
  const credential = await navigator.credentials.get({
    publicKey: requestOptions(options.publicKey),
    mediation: extra.mediation ?? options.mediation,
    signal: extra.signal,
  });
  if (!(credential instanceof PublicKeyCredential)) throw new WebAuthnUnsupportedError();
  return assertionToJSON(credential);
}

/** This browser has no WebAuthn (or the page is not a secure context). */
export class WebAuthnUnsupportedError extends Error {
  constructor() {
    super("WebAuthn is not available in this browser");
    this.name = "WebAuthnUnsupportedError";
  }
}

/** The person closed the prompt or it timed out: not an error to show loudly. */
export function isWebAuthnCancelled(err: unknown): boolean {
  return (
    err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "AbortError")
  );
}

/** The authenticator already holds a key registered for this account. */
export function isWebAuthnAlreadyRegistered(err: unknown): boolean {
  return err instanceof DOMException && err.name === "InvalidStateError";
}
