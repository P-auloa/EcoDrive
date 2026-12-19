import { authorizeWrite } from '../../lib/auth';
import { jsonResponse } from '../../lib/http';
import type { Env, PagesFunction } from '../../types';

export const onRequestDelete: PagesFunction<Env> = async ({ request, env, params }) => {
  const unauthorized = authorizeWrite(request, env);
  if (unauthorized) return unauthorized;

  const rawId = params.id;
  if (typeof rawId !== 'string' || !/^[1-9]\d*$/.test(rawId)) {
    return jsonResponse({ success: false, message: 'ID inválido.' }, 400);
  }

  const id = Number(rawId);
  if (!Number.isSafeInteger(id)) {
    return jsonResponse({ success: false, message: 'ID inválido.' }, 400);
  }

  try {
    const result = await env.DB
      .prepare('DELETE FROM fuel_records WHERE id = ?')
      .bind(id)
      .run();

    if (result.meta.changes === 0) {
      return jsonResponse({ success: false, message: 'Registro não encontrado.' }, 404);
    }

    return jsonResponse({ success: true, message: 'Registro excluído com sucesso.' });
  } catch (error) {
    console.error('[api/abastecimento/:id] Falha ao excluir no D1:', error);
    return jsonResponse({ error: 'Falha ao excluir dados.' }, 500);
  }
};
