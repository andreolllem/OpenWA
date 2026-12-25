import { WhatsAppWebJsAdapter } from './whatsapp-web-js.adapter';

type Sent = { to: string };

function adapterWith(sent: Sent[]) {
  const adapter = Object.create(WhatsAppWebJsAdapter.prototype) as WhatsAppWebJsAdapter;
  Object.assign(adapter, {
    ensureReady: () => undefined,
    client: {
      getNumberId: (n: string) => Promise.resolve(n === '111' ? { _serialized: '999@lid' } : null),
      // A biblioteca pode enviar e não devolver a mensagem.
      sendMessage: (to: string) => {
        sent.push({ to });
        return Promise.resolve(undefined);
      },
    },
  });
  return adapter;
}

describe('sendImageMessage', () => {
  it('resolves a phone number like text does, and sends groups and lids directly', async () => {
    const sent: Sent[] = [];
    const adapter = adapterWith(sent);
    const media = { mimetype: 'image/jpeg', data: 'AAAA' };
    for (const id of ['111@c.us', '222@c.us', '333@g.us', '444@lid']) {
      const result = await adapter.sendImageMessage(id, media);
      expect(result.id).toBe('');
    }
    await adapter.sendTextMessage('111@c.us', 'oi');
    expect(sent.map((s) => s.to)).toEqual(['999@lid', '222@c.us', '333@g.us', '444@lid', '999@lid']);
  });
});
