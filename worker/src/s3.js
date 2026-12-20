// Minimal AWS Signature V4 for an S3-compatible store (Backblaze B2), using WebCrypto only.
const enc = new TextEncoder();

function hex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function sha256Hex(data) {
  return hex(await crypto.subtle.digest("SHA-256", typeof data === "string" ? enc.encode(data) : data));
}
async function hmac(key, data) {
  const k = await crypto.subtle.importKey("raw", typeof key === "string" ? enc.encode(key) : key,
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", k, enc.encode(data));
}
// RFC 3986 encoding, as S3 expects for each path segment.
function encodeSeg(s) {
  return encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
}

// Returns { url, headers } for a signed request. Body is not hashed (UNSIGNED-PAYLOAD).
export async function signS3({ method, endpoint, region, bucket, key, accessKeyId, secretAccessKey, now, extraHeaders, bucketACL = false }) {
  const host = endpoint.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const scheme = /^http:\/\//.test(endpoint) ? "http" : "https";
  const path = "/" + [bucket].concat(key.split("/")).map(encodeSeg).join("/");
  if (bucketACL && (method !== "GET" || key !== "")) throw new TypeError("Invalid bucket ACL request");
  const query = bucketACL ? "acl=" : "";
  const d = now || new Date();
  const amzDate = d.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const date = amzDate.slice(0, 8);
  const payload = "UNSIGNED-PAYLOAD";
  const h = Object.assign({}, extraHeaders || {}, { host, "x-amz-content-sha256": payload, "x-amz-date": amzDate });
  const names = Object.keys(h).map((n) => n.toLowerCase()).sort();
  const lower = {};
  Object.keys(h).forEach((n) => { lower[n.toLowerCase()] = String(h[n]).trim().replace(/\s+/g, " "); });
  const canonicalHeaders = names.map((n) => n + ":" + lower[n] + "\n").join("");
  const signedHeaders = names.join(";");
  const canonical = [method, path, query, canonicalHeaders, signedHeaders, payload].join("\n");
  const scope = date + "/" + region + "/s3/aws4_request";
  const toSign = ["AWS4-HMAC-SHA256", amzDate, scope, await sha256Hex(canonical)].join("\n");
  let k = await hmac("AWS4" + secretAccessKey, date);
  k = await hmac(k, region);
  k = await hmac(k, "s3");
  k = await hmac(k, "aws4_request");
  const sig = hex(await hmac(k, toSign));
  const headers = {};
  names.forEach((n) => { if (n !== "host") headers[n] = lower[n]; });
  headers.authorization = "AWS4-HMAC-SHA256 Credential=" + accessKeyId + "/" + scope +
    ", SignedHeaders=" + signedHeaders + ", Signature=" + sig;
  return { url: scheme + "://" + host + path + (query ? "?" + query : ""), headers };
}

export { sha256Hex };
