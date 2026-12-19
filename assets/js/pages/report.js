// Reportar / Sugestão: formulário próprio (assets/js/report-form.js), no lugar do Google Form
import { mountReportForm } from '../report-form.js?v=gw-c87419a1';

export function initReportPage(root, params) {
  const box = root.querySelector('#report-form');
  if (!box) return;
  mountReportForm(box, {
    site: 'gw2',
    kind: params.get('tipo') === 'sugestao' ? 'idea' : 'bug',
    page: params.get('pagina') || ''
  });
}
