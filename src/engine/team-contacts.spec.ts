import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { mergeCandidates, parseVcard, TeamContacts } from './team-contacts';

describe('cartão de contato da Equipe', () => {
  it('lê o nome e o waid do cartão do WhatsApp', () => {
    const card = 'BEGIN:VCARD\nVERSION:3.0\nN:Souza;Carolina;;;\nFN:Carolina Souza\nTEL;type=CELL;type=VOICE;waid=5547999990000:+55 47 99999-0000\nEND:VCARD';
    expect(parseVcard(card)).toEqual({ name: 'Carolina Souza', number: '5547999990000' });
  });
  it('sem waid usa o TEL; sem FN usa o N; sem número fica só o nome', () => {
    expect(parseVcard('BEGIN:VCARD\nN:Lima;Ana\nitem1.TEL:+55 (48) 98888-7777\nEND:VCARD')).toEqual({ name: 'Ana Lima', number: '5548988887777' });
    expect(parseVcard('BEGIN:VCARD\nFN:Vagner\nEND:VCARD')).toEqual({ name: 'Vagner' });
    expect(parseVcard('BEGIN:VCARD\nTEL:123\nEND:VCARD')).toBeNull();
  });
  it('guarda pelo código só com número, troca o número do mesmo nome e tira', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tc-')), 'team.json');
    const store = new TeamContacts(file);
    const t = store.holdCard({ name: 'Carolina', number: '5547999990000' });
    expect(t).toMatch(/^[a-z]{12}$/);
    expect(store.takeCard('outro')).toBeNull();
    expect(store.takeCard(t)?.number).toBe('5547999990000');
    expect(store.takeCard(t)).toBeNull();
    expect(store.takeCard(store.holdCard({ name: 'Vagner' }))).toBeNull();
    store.save('Carolina', '5547999990000@c.us', []);
    store.save('Carolina', '5547911112222@c.us', ['9@lid']);
    expect(store.candidates()).toEqual([{ id: '5547911112222@c.us', labels: ['Carolina'], aliases: ['9@lid'] }]);
    store.addAlias('5547911112222@c.us', '7@lid');
    store.addAlias('5547911112222@c.us', '7@lid');
    expect(store.candidates()[0].aliases).toEqual(['9@lid', '7@lid']);
    expect(store.remove('carolina')).toBe(true);
    expect(store.remove('Carolina')).toBe(false);
  });
  it('quem já está no grupo não entra duas vezes', () => {
    const merged = mergeCandidates([{ id: '1@lid', labels: ['Fátima'], aliases: ['55@c.us'] }], [{ id: '55@c.us', labels: ['Fátima'] }, { id: '66@c.us', labels: ['Carolina'] }]);
    expect(merged.map((c) => c.labels[0])).toEqual(['Fátima', 'Carolina']);
  });
});
