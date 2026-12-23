/** Serves the stand-in Supabase over HTTP for the browser tests: node tests/helpers/supabase-server.mts <port> */
import { createServer } from "node:http";
import { startSupabase } from "./supabase.ts";

const port = Number(process.argv[2]);
const stub = await startSupabase();
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*, authorization, apikey, content-type, x-client-info, x-supabase-api-version, prefer, accept-profile, content-profile", "Access-Control-Allow-Methods": "*" };

createServer(async (req, res) => {
  if (req.method === "OPTIONS" || req.url === "/health") return void res.writeHead(200, cors).end();
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const headers = new Headers(Object.entries(req.headers).flatMap(([k, v]) => (typeof v === "string" ? [[k, v] as [string, string]] : [])));
  const response = await stub.handle(new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined }));
  res.writeHead(response.status, { ...cors, "Content-Type": "application/json" }).end(await response.text());
}).listen(port, () => console.log(`Stand-in Supabase on ${port}`));
