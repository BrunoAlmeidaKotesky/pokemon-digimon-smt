// Trocar o personagem nos modos de desenho da sala (transporte local), pra quando parece impossível de desenhar.
// Ao vivo: quem desenha troca sozinho, enquanto ninguém acertou; o quadro limpa pra todos, a dica e o tempo recomeçam.
// Tema: cada um pede e troca quando mais da metade pede; os quadros limpam. Telefone: cada um troca o da própria
// corrente antes de mandar. Monstro: a votação troca o quadro e o recorte. No máximo 2 trocas (por vez, no Ao vivo).
import { test, expect, type Page } from '@playwright/test';
import { rabiscar, sala, tinta } from './online-quadro';

/** O que a dica mostra no começo: cada letra ou número vira "_", o resto fica (separados por espaço). */
const dicaVazia = (nome: string) => [...nome].map(c => (/[\p{L}\p{N}]/u.test(c) ? '_' : c)).join(' ');
const segundos = async (p: Page, sel: string) => parseInt((await p.locator(sel).textContent()) ?? '0', 10);

test('Ao vivo: quem desenha troca o personagem; o quadro limpa pra todos e a dica e o tempo recomeçam', async ({ context }) => {
  test.setTimeout(150_000);
  const todos = await sala(context, ['Ana', 'Beto', 'Caio'], 'aovivo');
  const [ana, beto, caio] = todos as [Page, Page, Page];
  const Q = '#onAvQuadro';
  await ana.locator('#onDes_digimon').uncheck();
  await ana.locator('#onDesRodadasMenos').click();
  await ana.locator('#onStart').click();
  for (const p of todos) await expect(p.locator('#onAvRodada')).toHaveText('vez de Ana');

  // só quem desenha vê o botão
  await expect(ana.locator('#onAvTroca')).toHaveText(/Trocar personagem$/);
  for (const p of [beto, caio]) await expect(p.locator('#onAvTroca')).toHaveCount(0);
  const antes = (await ana.locator('#onAvPedido b').textContent())!.trim();
  await rabiscar(ana, Q);
  for (const p of [beto, caio]) await expect.poll(() => tinta(p, Q), { timeout: 10_000 }).toBeGreaterThan(100);
  // deixa o tempo andar um pouco
  await expect.poll(() => segundos(ana, '#onAvTempoResta'), { timeout: 10_000 }).toBeLessThanOrEqual(86);

  await ana.locator('#onAvTroca').click();
  await expect(ana.locator('#onAvPedido b')).not.toHaveText(antes);
  const novo = (await ana.locator('#onAvPedido b').textContent())!.trim();
  expect(await segundos(ana, '#onAvTempoResta')).toBeGreaterThanOrEqual(88);
  for (const p of todos) {
    // quadro novo, limpo, pra todos
    await expect.poll(() => tinta(p, Q), { timeout: 10_000 }).toBe(0);
    await expect(p.locator('#onAvChat .vv-msgs li').last()).toHaveText('Ana trocou o personagem: quadro e dica do começo.');
  }
  for (const p of [beto, caio]) {
    await expect(p.locator('#onAvDica .vv-dica')).toHaveText(dicaVazia(novo));
    await expect(p.locator('#onAv')).not.toContainText(novo);
  }
  await expect(ana.locator('#onAvRef')).toBeVisible();
  await expect(ana.locator('#onAvTrocaStatus')).toHaveText('sobra 1 troca');

  // o traço novo chega no quadro novo dos outros
  await rabiscar(ana, Q, { cx: 0.4, cy: 0.6, r: 0.15 });
  for (const p of [beto, caio]) await expect.poll(() => tinta(p, Q), { timeout: 10_000 }).toBeGreaterThan(50);

  // a 2ª troca é a última da vez
  await ana.locator('#onAvTroca').click();
  await expect(ana.locator('#onAvPedido b')).not.toHaveText(novo);
  await expect(ana.locator('#onAvTroca')).toHaveText('Sem trocas nesta vez');
  await expect(ana.locator('#onAvTroca')).toBeDisabled();
  await expect.poll(() => tinta(beto, Q), { timeout: 10_000 }).toBe(0);

  // alguém acertou: o botão some
  const terceiro = (await ana.locator('#onAvPedido b').textContent())!.trim();
  await beto.locator('#onAvChute').fill(terceiro);
  await beto.locator('#onAvChute').press('Escape');
  await beto.locator('#onAvEnviar').click();
  await expect(ana.locator('#onAvChat .vv-msgs li').last()).toHaveText('Beto acertou! (+10)');
  await expect(ana.locator('#onAvTroca')).toHaveCount(0);
});

test('Tema: a sala vota pra trocar; com mais da metade, todos os quadros limpam e o tempo recomeça', async ({ context }) => {
  test.setTimeout(150_000);
  const todos = await sala(context, ['Ana', 'Beto', 'Caio'], 'desenho');
  const [ana, beto, caio] = todos as [Page, Page, Page];
  const Q = '#onDesQuadro';
  await ana.locator('#onDesRodadasMenos').click();
  await ana.locator('#onStart').click();
  for (const p of todos) {
    await expect(p.locator('#onDes')).toHaveAttribute('data-passo', 'desenhar');
    await expect(p.locator('#onDesTroca')).toHaveText(/Pedir outro personagem$/);
  }
  const tema = (await beto.locator('#onDesPedido b').textContent())!.trim();
  // Ana desenha e manda; Beto desenha e não manda
  await rabiscar(ana, Q);
  await ana.locator('#onDesEnviar').click();
  await expect(caio.locator('#onDesStatus')).toContainText('Mandaram 1 de 3');
  await rabiscar(beto, Q);
  await expect.poll(() => segundos(ana, '#onDesTempoResta'), { timeout: 10_000 }).toBeLessThanOrEqual(86);

  // Ana pede: todos veem a contagem; ela pode desistir
  await ana.locator('#onDesTroca').click();
  await expect(ana.locator('#onDesTroca')).toHaveText(/Desistir do pedido$/);
  for (const p of todos) await expect(p.locator('#onDesTrocaStatus')).toHaveText('1 de 3 pediu outro · troca com 2');
  await ana.locator('#onDesTroca').click();
  for (const p of todos) await expect(p.locator('#onDesTrocaStatus')).toHaveCount(0);
  await ana.locator('#onDesTroca').click();
  await expect(caio.locator('#onDesTrocaStatus')).toHaveText('1 de 3 pediu outro · troca com 2');
  await expect(beto.locator('#onDesPedido b')).toHaveText(tema);

  // Beto pede também: 2 de 3, troca
  await beto.locator('#onDesTroca').click();
  for (const p of todos) {
    await expect(p.locator('#onDesPedido b')).not.toHaveText(tema);
    await expect(p.locator('#onDesChat .des-msgs li.sistema').last()).toHaveText('2 de 3 pediram outro: personagem trocado (1 de 2).');
    await expect(p.locator('#onDesTrocaStatus')).toHaveCount(0);
    await expect(p.locator('#onDesTroca')).toHaveText(/Pedir outro personagem$/);
    await expect(p.locator('#onDesStatus')).toContainText('Mandaram 0 de 3');
    // o quadro de cada um recomeça limpo
    await expect.poll(() => tinta(p, Q), { timeout: 10_000 }).toBe(0);
  }
  const tema2 = (await caio.locator('#onDesPedido b').textContent())!.trim();
  for (const p of [ana, beto]) await expect(p.locator('#onDesPedido b')).toHaveText(tema2);
  expect(await segundos(beto, '#onDesTempoResta')).toBeGreaterThanOrEqual(88);
  await expect(ana.locator('#onDesEnviar')).toHaveText('Enviar desenho');
  await expect(ana.locator('#onDesEnviar')).toBeDisabled();

  // desenhar o novo vale
  await rabiscar(caio, Q);
  await caio.locator('#onDesEnviar').click();
  await expect(ana.locator('#onDesStatus')).toContainText('Mandaram 1 de 3');

  // a 2ª troca é a última da partida
  await caio.locator('#onDesTroca').click();
  await ana.locator('#onDesTroca').click();
  for (const p of todos) {
    await expect(p.locator('#onDesPedido b')).not.toHaveText(tema2);
    await expect(p.locator('#onDesTroca')).toHaveText('Sem trocas nesta partida');
    await expect(p.locator('#onDesTroca')).toBeDisabled();
    await expect(p.locator('#onDesStatus')).toContainText('Mandaram 0 de 3');
  }
});

test('Telefone: cada um troca o personagem da própria corrente antes de mandar; Monstro: a votação troca o quadro', async ({ context }) => {
  test.setTimeout(150_000);
  const todos = await sala(context, ['Ana', 'Beto'], 'telefone');
  const [ana, beto] = todos as [Page, Page];
  // Telefone e depois Monstro, numa rodada
  await ana.locator('#onDesTipos [data-tipo="partes"]').click();
  await ana.locator('#onDesRodadasMenos').click();
  await ana.locator('#onDesTempo button[data-n="0"]').click();
  await ana.locator('#onStart').click();

  // ---- Telefone: Ana troca o da corrente dela; o do Beto não muda
  for (const p of todos) await expect(p.locator('#onTelTroca')).toHaveText(/Trocar personagem$/);
  const daAna = (await ana.locator('#onTelBase b').textContent())!.trim();
  const doBeto = (await beto.locator('#onTelBase b').textContent())!.trim();
  await rabiscar(ana, '#onTelQuadro');
  await ana.locator('#onTelTroca').click();
  await expect(ana.locator('#onTelBase b')).not.toHaveText(daAna);
  await expect(ana.locator('#onTelBase b')).not.toHaveText(doBeto);
  await expect(beto.locator('#onTelBase b')).toHaveText(doBeto);
  // o quadro dela recomeça limpo, com o personagem novo do lado
  await expect.poll(() => tinta(ana, '#onTelQuadro'), { timeout: 10_000 }).toBe(0);
  await expect(ana.locator('#onTelEnviar')).toBeDisabled();
  // mandou: não troca mais
  await rabiscar(ana, '#onTelQuadro');
  await ana.locator('#onTelEnviar').click();
  await expect(ana.locator('#onTelTroca')).toHaveCount(0);
  await expect(beto.locator('#onTelStatus')).toHaveText('Mandaram 1 de 2.');
  await rabiscar(beto, '#onTelQuadro');
  await beto.locator('#onTelEnviar').click();
  // etapa de texto: sem troca
  for (const p of todos) {
    await expect(p.locator('#onTel')).toHaveAttribute('data-etapa', '1');
    await expect(p.locator('#onTelTroca')).toHaveCount(0);
  }
  for (const [p, t] of [[ana, 'um sapo'], [beto, 'uma nuvem']] as const) {
    await p.locator('#onTelTexto').fill(t);
    await p.locator('#onTelTexto').press('Escape');
    await p.locator('#onTelEnviar').click();
  }
  for (let i = 0; i < 4; i++) {
    await ana.locator('#onTelProximo').click();
  }
  await expect(ana.locator('#onTel')).toHaveAttribute('data-passo', 'fim');
  // a corrente da Ana começou com o personagem trocado
  await expect(beto.locator('.vv-corrente[data-corrente="0"] .vv-inicio')).not.toContainText(daAna);
  await ana.locator('#onTelProxima').click();

  // ---- Monstro: os dois pedem; quadro novo e recorte novo
  for (const p of todos) await expect(p.locator('#onPt')).toHaveAttribute('data-passo', 'desenhar');
  await expect(ana.locator('#onPtTroca')).toHaveText(/Pedir outro personagem$/);
  const recorte = await ana.locator('#onPtRecorte img').getAttribute('src');
  await rabiscar(ana, '#onPtQuadro', { cx: 0.5, cy: 0.5, r: 0.1 });
  await expect.poll(() => tinta(ana, '#onPtQuadro'), { timeout: 10_000 }).toBeGreaterThan(0);
  await ana.locator('#onPtTroca').click();
  await expect(beto.locator('#onPtTrocaStatus')).toHaveText('1 de 2 pediu outro · troca com 2');
  await beto.locator('#onPtTroca').click();
  for (const p of todos) {
    await expect(p.locator('#onPtTrocaStatus')).toHaveCount(0);
    await expect.poll(() => tinta(p, '#onPtQuadro'), { timeout: 10_000 }).toBe(0);
  }
  await expect(ana.locator('#onPtRecorte img')).not.toHaveAttribute('src', recorte!);
});
