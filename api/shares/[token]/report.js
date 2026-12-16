import { cors, preflight, reportShare, reportTokenFromPath } from '../../../../lib/shares.mjs';

function tokenOf(request) {
  return reportTokenFromPath(new URL(request.url).pathname);
}

export async function OPTIONS(request) {
  return preflight(request);
}

export async function POST(request) {
  return cors(await reportShare(request, tokenOf(request)), request);
}
