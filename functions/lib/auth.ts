import type { Env } from '../types';
import { jsonResponse } from './http';

export function authorizeWrite(request: Request, env: Env): Response | null {
  if (env.ADMIN_TOKEN === undefined) {
    return null;
  }

  if (request.headers.get('Authorization') !== `Bearer ${env.ADMIN_TOKEN}`) {
    return jsonResponse({ error: 'Não autorizado.' }, 401);
  }

  return null;
}
