// Autenticação e autorização por JWT guardado em cookie.
import jwt from 'jsonwebtoken';

// Nome do cookie que guarda o token. Usado também no login e no logout.
export const COOKIE_NAME = 'token';

// Exige um usuário logado. Lê o cookie, valida o JWT e preenche req.user = { id, role }.
// 401: não há token, ou ele é inválido/expirado.
export function requireAuth(req, res, next) {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) {
    return res.status(401).json({ erro: 'Autenticação necessária' });
  }

  try {
    // Verifica a assinatura com JWT_SECRET e aceita só o algoritmo HS256.
    const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    req.user = { id: Number(payload.sub), role: payload.role };
    next();
  } catch {
    res.status(401).json({ erro: 'Sessão inválida ou expirada' });
  }
}

// Exige perfil de administrador. Use SEMPRE depois do requireAuth, porque depende de req.user.
// 403: está logado, mas não tem permissão.
export function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ erro: 'Acesso restrito a administradores' });
  }
  next();
}

// Opcional: preenche req.user se houver sessão válida. Sem token, ou com token inválido,
// segue em frente com req.user = null. Usado em rotas públicas que mudam quando há login.
export function optionalAuth(req, res, next) {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) {
    req.user = null;
    return next();
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    req.user = { id: Number(payload.sub), role: payload.role };
  } catch {
    req.user = null;
  }
  next();
}
