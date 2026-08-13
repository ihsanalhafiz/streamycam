import CryptoJS from 'crypto-js';
import { XMLParser } from 'fast-xml-parser';

export interface OnvifCredentials {
  username: string;
  password: string;
}

export class SoapError extends Error {
  raw?: string;
  constructor(message: string, raw?: string) {
    super(message);
    this.name = 'SoapError';
    this.raw = raw;
  }
}

export function escapeXml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Generates a WordArray of random bytes without going through CryptoJS's own
 * `random()` helper. CryptoJS insists on a native `crypto.getRandomValues`/
 * `crypto.randomBytes` source and throws if it can't find one - which is the
 * case in plain React Native/Hermes. This nonce isn't a security boundary
 * (it's exchanged with a device on the local network purely for WS-Security
 * replay-uniqueness), so Math.random() is an acceptable source here.
 */
function randomWordArray(byteCount: number): CryptoJS.lib.WordArray {
  const words: number[] = [];
  for (let i = 0; i < byteCount; i += 4) {
    words.push((Math.random() * 0x100000000) | 0);
  }
  return CryptoJS.lib.WordArray.create(words, byteCount);
}

/**
 * Builds a WS-Security UsernameToken header using the "PasswordDigest"
 * profile that ONVIF devices expect:
 *   digest = Base64(SHA1(nonce + created + password))
 */
function buildSecurityHeader(creds: OnvifCredentials): string {
  const nonceWords = randomWordArray(16);
  const nonceBase64 = CryptoJS.enc.Base64.stringify(nonceWords);
  const created = new Date().toISOString();

  const digestSource = nonceWords
    .clone()
    .concat(CryptoJS.enc.Utf8.parse(created))
    .concat(CryptoJS.enc.Utf8.parse(creds.password));
  const passwordDigest = CryptoJS.enc.Base64.stringify(CryptoJS.SHA1(digestSource));

  return `
    <Security xmlns="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd" soap:mustUnderstand="1">
      <UsernameToken>
        <Username>${escapeXml(creds.username)}</Username>
        <Password Type="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-username-token-profile-1.0#PasswordDigest">${passwordDigest}</Password>
        <Nonce EncodingType="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-soap-message-security-1.0#Base64Binary">${nonceBase64}</Nonce>
        <Created xmlns="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd">${created}</Created>
      </UsernameToken>
    </Security>`;
}

function buildEnvelope(body: string, creds?: OnvifCredentials): string {
  const security = creds ? buildSecurityHeader(creds) : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope" xmlns:tt="http://www.onvif.org/ver10/schema">
  <soap:Header>${security}</soap:Header>
  <soap:Body>${body}</soap:Body>
</soap:Envelope>`;
}

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  removeNSPrefix: true,
});

export function parseXml(xml: string): any {
  return xmlParser.parse(xml);
}

export function findFault(parsed: any): string | null {
  const fault = parsed?.Envelope?.Body?.Fault;
  if (!fault) return null;
  const text = fault?.Reason?.Text;
  const reason = typeof text === 'string' ? text : text?.['#text'] ?? fault?.faultstring;
  return typeof reason === 'string' ? reason : 'The camera rejected the request (unknown ONVIF fault).';
}

/** POSTs a SOAP envelope to an ONVIF endpoint and returns the parsed response body. */
export async function soapCall(
  url: string,
  body: string,
  creds?: OnvifCredentials,
  timeoutMs = 8000
): Promise<any> {
  const envelope = buildEnvelope(body, creds);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  let text: string;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/soap+xml; charset=utf-8' },
      body: envelope,
      signal: controller.signal,
    });
    text = await res.text();
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new SoapError(`Timed out contacting the camera at ${url}`);
    }
    throw new SoapError(`Could not reach the camera at ${url}: ${err?.message ?? err}`);
  } finally {
    clearTimeout(timer);
  }

  const parsed = parseXml(text);
  const fault = findFault(parsed);
  if (fault) {
    throw new SoapError(fault, text);
  }
  if (!res.ok) {
    throw new SoapError(`ONVIF request failed (HTTP ${res.status})`, text);
  }
  return parsed?.Envelope?.Body;
}
