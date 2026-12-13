(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FixFlowAuth = api;
})(globalThis, function () {
  'use strict';

  const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
  const CSRF_ERROR = 'Token CSRF ausente ou inválido.';

  class ApiError extends Error {
    constructor(message, status = 0, payload = {}) {
      super(message);
      this.name = 'ApiError';
      this.status = status;
      this.payload = payload;
    }
  }

  function createAuthClient({ fetchImpl = (...args) => globalThis.fetch(...args), onUnauthorized = () => {} } = {}) {
    let csrfToken = null;
    let authenticated = false;

    async function fetchJson(url, options) {
      let response;
      try {
        response = await fetchImpl(url, {
          ...options,
          credentials: 'same-origin'
        });
      } catch {
        throw new ApiError('Não foi possível acessar a API. Confirme que o backend está iniciado.');
      }

      let payload = null;
      try {
        payload = await response.json();
      } catch {
        if (response.ok) throw new ApiError('A API retornou uma resposta inválida.', 502);
      }

      if (!response.ok) {
        throw new ApiError(
          payload.mensagem || payload.erro || `A API respondeu com HTTP ${response.status}.`,
          response.status,
          payload
        );
      }
      return payload;
    }

    async function obterTokenCsrf() {
      const resultado = await fetchJson('/api/auth/csrf', { method: 'GET' });
      if (typeof resultado.csrfToken !== 'string' || !resultado.csrfToken) {
        throw new ApiError('A API não retornou um token CSRF válido.', 502);
      }
      csrfToken = resultado.csrfToken;
      return csrfToken;
    }

    function notificarSessaoExpirada() {
      const eraAutenticado = authenticated;
      authenticated = false;
      csrfToken = null;
      if (eraAutenticado) onUnauthorized();
    }

    async function request(url, options = {}) {
      const method = String(options.method || 'GET').toUpperCase();
      const mutacao = !SAFE_METHODS.has(method);
      const caminho = new URL(url, globalThis.location?.origin || 'http://localhost').pathname;

      async function enviar(tentativaCsrf = false) {
        if (mutacao && !csrfToken) await obterTokenCsrf();

        const headers = new Headers(options.headers || {});
        if (options.body && !headers.has('content-type')) {
          headers.set('content-type', 'application/json');
        }
        if (mutacao) headers.set('x-csrf-token', csrfToken);

        try {
          return await fetchJson(url, { ...options, headers, credentials: 'same-origin' });
        } catch (erro) {
          if (erro.status === 403 && erro.message === CSRF_ERROR && mutacao && !tentativaCsrf) {
            csrfToken = null;
            await obterTokenCsrf();
            return enviar(true);
          }
          if (erro.status === 401 &&
              caminho !== '/api/auth/login' &&
              caminho !== '/api/auth/me' &&
              caminho !== '/api/auth/csrf') {
            notificarSessaoExpirada();
          }
          throw erro;
        }
      }

      const resultado = await enviar();
      if (caminho === '/api/auth/login') {
        if (!resultado.usuario || typeof resultado.csrfToken !== 'string' || !resultado.csrfToken) {
          throw new ApiError('A resposta de login não contém os dados de sessão esperados.', 502);
        }
        csrfToken = resultado.csrfToken;
        authenticated = true;
      } else if (caminho === '/api/auth/logout') {
        authenticated = false;
        csrfToken = null;
      }
      return resultado;
    }

    async function restoreSession() {
      await obterTokenCsrf();
      try {
        const resultado = await request('/api/auth/me');
        if (!resultado.usuario) throw new ApiError('A API não retornou os dados da sessão.', 502);
        authenticated = true;
        return resultado.usuario;
      } catch (erro) {
        if (erro.status === 401) return null;
        throw erro;
      }
    }

    async function login(credentials) {
      if (!csrfToken) await obterTokenCsrf();
      return request('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(credentials)
      });
    }

    async function logout() {
      return request('/api/auth/logout', { method: 'POST' });
    }

    function clear() {
      authenticated = false;
      csrfToken = null;
    }

    return { request, restoreSession, login, logout, clear };
  }

  return { ApiError, createAuthClient };
});
