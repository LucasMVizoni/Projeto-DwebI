// Validação de parâmetros de rota compartilhada pelos roteadores.

// Use com router.param('igdbId', paramIgdbId): garante um inteiro positivo
// e deixa o número em req.igdbId.
export function paramIgdbId(req, res, next, valor) {
  if (!/^\d{1,9}$/.test(valor) || Number(valor) < 1) {
    return res.status(400).json({ erro: 'igdbId deve ser um número inteiro positivo' });
  }
  req.igdbId = Number(valor);
  next();
}

// Use com router.param('id', paramId): inteiro positivo em req.recursoId.
export function paramId(req, res, next, valor) {
  if (!/^\d{1,9}$/.test(valor) || Number(valor) < 1) {
    return res.status(400).json({ erro: 'id deve ser um número inteiro positivo' });
  }
  req.recursoId = Number(valor);
  next();
}

// Lê limit e offset da URL. Devolve { limite, offset } ou { erro }.
export function lerPaginacao(query, { limitePadrao, limiteMax, offsetMax = Infinity }) {
  let limite = limitePadrao;
  if (query.limit !== undefined) {
    limite = Number(query.limit);
    if (!Number.isInteger(limite) || limite < 1 || limite > limiteMax) {
      return { erro: `limit deve ser um inteiro de 1 a ${limiteMax}` };
    }
  }

  let offset = 0;
  if (query.offset !== undefined) {
    offset = Number(query.offset);
    if (!Number.isInteger(offset) || offset < 0 || offset > offsetMax) {
      return { erro: 'offset inválido' };
    }
  }

  return { limite, offset };
}