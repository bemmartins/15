// Camada de pagamentos.
//
// Hoje funciona no modo "demo": gera um código Pix de demonstração (no formato
// BR Code, mas que NÃO cobra de verdade) e permite simular o pagamento pelo app.
//
// Para ligar num gateway real (Mercado Pago ou Asaas):
//   1. Defina PAGAMENTOS_PROVEDOR=mercadopago (ou asaas) e o token do gateway
//      (MERCADOPAGO_ACCESS_TOKEN / ASAAS_API_KEY) nas variáveis de ambiente.
//   2. Implemente criarCobranca() do provedor abaixo chamando a API dele.
//   3. Cadastre no painel do gateway a URL de webhook:
//        https://SEU-DOMINIO/api/webhooks/pagamentos/mercadopago   (ou /asaas)
//   4. Implemente interpretarWebhook() do provedor: validar a assinatura e
//      devolver { txid, pago }. O resto (marcar a mensalidade como paga e
//      avisar o responsável) já é feito aqui por confirmarCobranca().
const crypto = require('crypto');
const QRCode = require('qrcode');
const { db, getConfig } = require('../db');
const rules = require('../rules');
const { erro } = require('../utils');

const PROVEDOR = (process.env.PAGAMENTOS_PROVEDOR || 'demo').toLowerCase();

// ------------------------------------------------------------- BR Code (Pix)
function campo(id, valor) {
  return `${id}${String(valor.length).padStart(2, '0')}${valor}`;
}

function crc16(payload) {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
    crc &= 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function semAcentos(s) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 ]/g, '').toUpperCase();
}

function montarBrCode({ chave, valorCentavos, nome, cidade, txid }) {
  const conta = campo('00', 'br.gov.bcb.pix') + campo('01', chave) + campo('02', 'DEMONSTRACAO - NAO PAGAR');
  let p = campo('00', '01')
    + campo('26', conta)
    + campo('52', '0000')
    + campo('53', '986')
    + campo('54', (valorCentavos / 100).toFixed(2))
    + campo('58', 'BR')
    + campo('59', semAcentos(nome).slice(0, 25))
    + campo('60', semAcentos(cidade).slice(0, 15))
    + campo('62', campo('05', txid.slice(0, 25)));
  p += '6304';
  return p + crc16(p);
}

// ------------------------------------------------------------- Provedores
const provedores = {
  demo: {
    async criarCobranca({ mensalidade, txid }) {
      const cfg = getConfig();
      return {
        txid,
        copia_cola: montarBrCode({ chave: cfg.chave_pix, valorCentavos: mensalidade.valor, nome: cfg.nome_escola, cidade: 'SAO PAULO', txid }),
      };
    },
    interpretarWebhook(body) {
      // No modo demo o "webhook" é chamado pelo botão "Simular pagamento".
      return { txid: body.txid, pago: body.status === 'pago' };
    },
  },

  mercadopago: {
    async criarCobranca() {
      // TODO: POST https://api.mercadopago.com/v1/payments
      //   headers: Authorization: Bearer MERCADOPAGO_ACCESS_TOKEN, X-Idempotency-Key: txid
      //   body: { transaction_amount, payment_method_id: 'pix', payer: { email }, external_reference: txid, notification_url }
      //   resposta: point_of_interaction.transaction_data.qr_code (copia e cola)
      throw erro('Integração com o Mercado Pago ainda não configurada.', 501);
    },
    interpretarWebhook() {
      // TODO: validar o cabeçalho x-signature, buscar o pagamento por data.id
      // e devolver { txid: external_reference, pago: status === 'approved' }
      throw erro('Webhook do Mercado Pago ainda não configurado.', 501);
    },
  },

  asaas: {
    async criarCobranca() {
      // TODO: POST https://api.asaas.com/v3/payments  (billingType: 'PIX', externalReference: txid)
      //   depois GET /v3/payments/{id}/pixQrCode -> payload (copia e cola) e encodedImage
      throw erro('Integração com o Asaas ainda não configurada.', 501);
    },
    interpretarWebhook() {
      // TODO: validar o cabeçalho asaas-access-token e devolver
      // { txid: payment.externalReference, pago: event === 'PAYMENT_RECEIVED' }
      throw erro('Webhook do Asaas ainda não configurado.', 501);
    },
  },
};

function provedorAtual() {
  const p = provedores[PROVEDOR];
  if (!p) throw new Error(`Provedor de pagamento desconhecido: ${PROVEDOR}`);
  return p;
}

// ------------------------------------------------------------- API da camada
// Cria (ou reaproveita) uma cobrança Pix para a mensalidade.
async function criarCobrancaPix(mensalidadeId) {
  const mensalidade = db.prepare('SELECT * FROM mensalidades WHERE id = ?').get(mensalidadeId);
  if (!mensalidade) throw erro('Mensalidade não encontrada.', 404);
  if (mensalidade.status === 'paga') throw erro('Esta mensalidade já está paga. 💖');

  let cobranca = db.prepare(`SELECT * FROM cobrancas WHERE mensalidade_id = ? AND status = 'pendente' AND provedor = ? ORDER BY id DESC`)
    .get(mensalidadeId, PROVEDOR);
  if (!cobranca) {
    const txid = `BELLA${mensalidadeId}${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    const r = await provedorAtual().criarCobranca({ mensalidade, txid });
    db.prepare('INSERT INTO cobrancas (mensalidade_id, provedor, txid, copia_cola) VALUES (?, ?, ?, ?)')
      .run(mensalidadeId, PROVEDOR, r.txid, r.copia_cola);
    cobranca = db.prepare('SELECT * FROM cobrancas WHERE txid = ?').get(r.txid);
  }
  return {
    txid: cobranca.txid,
    copia_cola: cobranca.copia_cola,
    qr_code: await QRCode.toDataURL(cobranca.copia_cola, { margin: 1, width: 280, color: { dark: '#5A1E3A', light: '#FFFFFF' } }),
    valor: mensalidade.valor,
    provedor: PROVEDOR,
    demonstracao: PROVEDOR === 'demo',
  };
}

// Marca a cobrança e a mensalidade como pagas (usado pelo webhook e pela simulação).
function confirmarCobranca(txid) {
  const cobranca = db.prepare('SELECT * FROM cobrancas WHERE txid = ?').get(txid);
  if (!cobranca) throw erro('Cobrança não encontrada.', 404);
  if (cobranca.status === 'paga') return { ja_paga: true };
  db.prepare(`UPDATE cobrancas SET status = 'paga', pago_em = datetime('now','localtime') WHERE id = ?`).run(cobranca.id);
  rules.confirmarPagamento(cobranca.mensalidade_id, 'pix');
  return { ja_paga: false, mensalidade_id: cobranca.mensalidade_id };
}

// Recebe a notificação do gateway.
function processarWebhook(provedor, body, headers) {
  const p = provedores[provedor];
  if (!p) throw erro('Provedor de pagamento desconhecido.', 404);
  if (provedor === 'demo' && PROVEDOR !== 'demo') throw erro('Modo de demonstração desativado.', 403);
  const { txid, pago } = p.interpretarWebhook(body, headers);
  if (!txid) throw erro('Notificação sem identificação da cobrança.');
  if (!pago) return { ignorado: true };
  return confirmarCobranca(txid);
}

// Só no modo demo: simula o banco avisando que o Pix caiu.
function simularPagamento(txid) {
  if (PROVEDOR !== 'demo') throw erro('A simulação só existe no modo de demonstração.', 403);
  return processarWebhook('demo', { txid, status: 'pago' }, {});
}

module.exports = { criarCobrancaPix, confirmarCobranca, processarWebhook, simularPagamento, PROVEDOR };
