// Encaminha erros de funções async para o tratador de erros do Express.
// Sem isso, uma exceção dentro de uma rota async não chegaria ao tratador de erros.
// Uso: router.get('/x', asyncHandler(async (req, res) => { ... }))
export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);