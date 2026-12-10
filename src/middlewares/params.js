// Validação de parâmetros de rota e de paginação, compartilhada pelos roteadores.

// Cria um validador de parâmetro de rota que aceita só inteiros positivos.
// nome: como aparece na mensagem de erro. prop: em qual propriedade de req o número é guardado.
// Devolve 400 se o valor não for um inteiro positivo de até 9 dígitos.
function paramInteiroPositivo(nome, prop) {
  return (req, res, next, valor) => {
    if (!/^\d{1,9}$/.test(valor) || Number(valor) < 1) {
      return res.status(400).json({ erro: `${nome} deve ser um número inteiro positivo` });
    }
    req[prop] = Number(valor);
    next();
  };
}

// Use com router.param('igdbId', paramIgdbId): garante um inteiro positivo
// e deixa o número em req.igdbId.
export const paramIgdbId = paramInteiroPositivo('igdbId', 'igdbId');

// Use com router.param('id', paramId): inteiro positivo em req.recursoId.
export const paramId = paramInteiroPositivo('id', 'recursoId');

// Validadores para os outros parâmetros de rota. Cada um guarda o número em uma propriedade própria.
export const paramUserId = paramInteiroPositivo('userId', 'targetUserId');
export const paramPostId = paramInteiroPositivo('postId', 'postId');
export const paramInviteId = paramInteiroPositivo('inviteId', 'inviteId');

// Lê limit e offset da URL e confere os limites.
// limitePadrao: valor quando limit não é enviado. limiteMax: maior limit aceito.
// offsetMax: maior offset aceito. Devolve { limite, offset } ou { erro }.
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
