// AWS Lambda entry point for an API Gateway HTTP API (payload format 2.0).
// Note: the in-memory store does not survive across Lambda instances; a deployment would back Store with DynamoDB.
import { makeHandler } from "./app.js";
import { Store } from "./store.js";

const handle = makeHandler(new Store());

export async function handler(event) {
  const headers = Object.fromEntries(Object.entries(event.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
  const body = event.body ? (event.isBase64Encoded ? Buffer.from(event.body, "base64").toString() : event.body) : null;
  const res = await handle({
    method: event.requestContext?.http?.method ?? "GET",
    path: event.rawPath ?? "/",
    query: event.rawQueryString ?? "",
    headers, body,
  });
  return { statusCode: res.status, headers: res.headers, body: res.body };
}
