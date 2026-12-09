import { cors, deleteShare, preflight, readShare, tokenFromPath, updateShare } from '../../../lib/shares.mjs';

function tokenOf(request) {
  return tokenFromPath(new URL(request.url).pathname);
}

export async function OPTIONS(request) {
  return preflight(request);
}

export async function GET(request) {
  return cors(await readShare(tokenOf(request)), request);
}

export async function PUT(request) {
  return cors(await updateShare(request, tokenOf(request)), request);
}

export async function DELETE(request) {
  return cors(await deleteShare(request, tokenOf(request)), request);
}
