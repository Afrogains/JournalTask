import { cors, createShare, preflight } from '../lib/shares.mjs';

export async function OPTIONS(request) {
  return preflight(request);
}

export async function POST(request) {
  return cors(await createShare(request), request);
}
