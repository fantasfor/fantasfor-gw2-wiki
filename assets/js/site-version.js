// Versão do site: o ?v= do main.js no index.html (e nas páginas de entrada), que o tools/build_seo.py troca
// sozinho a cada mudança nos arquivos (gw-<impressão digital do conteúdo>), igual ao site-version.js do StreamFantas.
// Os imports entre módulos já levam a mesma versão no endereço (o build_seo.py escreve nos arquivos .js), e
// as páginas, o menu e os dados buscados por fetch usam withVersion(): assim quem já tinha o site aberto
// recebe tudo da versão nova junto, sem misturar um arquivo antigo do cache com um novo.
function readVersion() {
  if (!globalThis.document) return '';
  const s = document.querySelector('script[type="module"][src*="main.js?v="]');
  if (!s) return '';
  try { return new URL(s.src, location.href).searchParams.get('v') || ''; } catch (e) { return ''; }
}

export const SITE_VERSION = readVersion();

/** Endereço com ?v=<versão do site> (ou &v= se já tiver parâmetros). */
export function withVersion(path) {
  if (!SITE_VERSION) return path;
  return `${path}${path.includes('?') ? '&' : '?'}v=${encodeURIComponent(SITE_VERSION)}`;
}
