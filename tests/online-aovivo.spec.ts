// Ao vivo online (transporte local): na vez de cada um, quem desenha vê o personagem e os outros veem os traços
// chegando ao vivo e chutam o nome. Chute errado aparece pra todos, "quase" só pra quem chutou, acerto sem o nome;
// quem já acertou conversa só com quem sabe. Pontos: 10, 8... pra quem acerta e +2 por acerto pra quem desenha.
// Todos acertaram: revela; depois de 5 s, a vez passa sozinha.
import { test, expect, type Page } from '@playwright/test';
import { entrar, muitosTracos, rabiscar, sala, tinta } from './online-quadro';

const Q = '#onAvQuadro';
/** O que a dica mostra no começo: cada letra ou número vira "_", o resto fica (separados por espaço). */
const dicaVazia = (nome: string) => [...nome].map(c => (/[\p{L}\p{N}]/u.test(c) ? '_' : c)).join(' ');
/** Um chute "quase": o nome sem acento nem espaço, com a última letra trocada (uma letra de diferença). */
function quaseDe(nome: string): string {
  const n = nome.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return n.slice(0, -1) + (n.endsWith('x') ? 'y' : 'x');
}
const msgs = (p: Page) => p.locator('#onAvChat .vv-msgs li');
const pontos = (p: Page, nome: string) => p.locator(`#onVvPlacar li[data-nome="${nome}"] b`);

test('Ao vivo com 3 jogadores: traços ao vivo, chutes, pontos, revelação e a vez que passa sozinha', async ({ context }) => {
  test.setTimeout(180_000);
  const todos = await sala(context, ['Ana', 'Beto', 'Caio'], 'aovivo');
  const [ana, beto, caio] = todos as [Page, Page, Page];
  // só Pokémon: todo nome tem 5 letras ou mais (dá pra chutar "quase")
  await ana.locator('#onDes_digimon').uncheck();
  await ana.locator('#onDesRodadasMenos').click(); // 2 -> 1 rodada (uma partida de Ao vivo: cada um desenha uma vez)
  await expect(caio.locator('#onStartBar .resumo b')).toHaveText('Desenho · Ao vivo · Pokémon · 1 rodada · 90 s pra desenhar');
  await expect(caio.locator('#onAvDicas')).toBeDisabled();
  await ana.locator('#onStart').click();

  // ---- vez 1: Ana (a primeira da sala) desenha; ela vê o nome e a imagem, os outros só a dica
  for (const p of todos) {
    await expect(p.locator('#onAv')).toHaveAttribute('data-passo', 'desenhar');
    await expect(p.locator('#onAvRodada')).toHaveText('vez de Ana');
  }
  await expect(ana.locator('#onAvPedido')).toContainText('Desenhe:');
  await expect(ana.locator('#onAvRef')).toBeVisible();
  const alvo = (await ana.locator('#onAvPedido b').textContent())!.trim();
  expect(alvo.length).toBeGreaterThan(2);
  for (const p of [beto, caio]) {
    await expect(p.locator('#onAvDica .vv-dica')).toHaveText(dicaVazia(alvo));
    await expect(p.locator('#onAvDica .vv-fr')).toHaveText('Pokémon');
    await expect(p.locator('#onAvPedido')).toHaveCount(0);
    await expect(p.locator('#onAvRef')).toHaveCount(0);
    await expect(p.locator('#onAv')).not.toContainText(alvo);
    // quem assiste só olha: sem ferramentas
    await expect(p.locator(`${Q}.so-ver`)).toHaveCount(1);
    await expect(p.locator(`${Q} .qd-barras`)).toHaveCount(0);
  }
  await expect(ana.locator(`${Q} .qd-barras`)).toHaveCount(1);
  await expect(msgs(beto).first()).toHaveText('Ana está desenhando.');

  // os traços da Ana chegam no quadro de quem assiste
  for (const p of [beto, caio]) expect(await tinta(p, Q)).toBe(0);
  await rabiscar(ana, Q);
  expect(await tinta(ana, Q)).toBeGreaterThan(100);
  for (const p of [beto, caio]) await expect.poll(() => tinta(p, Q), { timeout: 10_000 }).toBeGreaterThan(100);

  // a referência de quem desenha amplia no clique (Esc fecha)
  await ana.locator('#onAvRef').click();
  await expect(ana.locator('#refAmpliada')).toContainText(alvo);
  await ana.keyboard.press('Escape');
  await expect(ana.locator('#refAmpliada')).toHaveCount(0);
  // chutando, os nomes da franquia aparecem como sugestão (Esc fecha a lista e o Enter manda o texto como está)
  await caio.locator('#onAvChute').fill(alvo.slice(0, 3));
  await expect(caio.locator('#onAvChuteLista li[role=option]').first()).toBeVisible();
  await caio.locator('#onAvChute').press('Escape');
  await expect(caio.locator('#onAvChuteLista')).toHaveCount(0);
  await caio.locator('#onAvChute').fill('');

  // "quase" (uma letra de diferença): só quem chutou vê
  const quase = quaseDe(alvo);
  await beto.locator('#onAvChute').fill(quase);
  await beto.locator('#onAvChute').press('Enter');
  await expect(msgs(beto).last()).toHaveClass(/quase/);
  await expect(msgs(beto).last()).toContainText(quase);
  await expect(msgs(beto).last().locator('.tag')).toHaveText('quase!');
  // chute errado: aparece pra todos, com o nome de quem chutou
  await caio.locator('#onAvChute').fill('abacaxi voador');
  await caio.locator('#onAvChute').press('Enter');
  for (const p of todos) {
    await expect(msgs(p).last()).toHaveClass(/chute/);
    await expect(msgs(p).last()).toHaveText('Caio abacaxi voador');
  }
  // o "quase" veio antes do chute errado: se fosse pra Ana ou pro Caio, já teria chegado
  for (const p of [ana, caio]) await expect(p.locator('#onAvChat')).not.toContainText(quase);

  // Beto acerta pela sugestão (Enter usa a primeira): todos veem que ele acertou, mas não o nome; ele passa a ver o
  // nome no lugar da dica
  await beto.locator('#onAvChute').fill(alvo.toLowerCase());
  await expect(beto.locator('#onAvChuteLista li[role=option]').first()).toHaveAttribute('data-nome', alvo);
  await beto.locator('#onAvChute').press('Enter');
  for (const p of todos) await expect(msgs(p).last()).toHaveText('Beto acertou! (+10)');
  for (const p of [ana, caio]) await expect(p.locator('#onAvChat')).not.toContainText(alvo);
  await expect(beto.locator('#onAvDica .vv-dica')).toHaveText(alvo);
  await expect(caio.locator('#onAvDica .vv-dica')).toHaveText(dicaVazia(alvo));
  await expect(pontos(caio, 'Beto')).toHaveText('10');
  await expect(pontos(caio, 'Ana')).toHaveText('2');
  await expect(caio.locator('#onVvPlacar li[data-nome="Beto"] .tag.ok')).toHaveText('✓ acertou');
  await expect(ana.locator('#onAv')).toHaveAttribute('data-passo', 'desenhar');

  // quem já acertou conversa só com quem sabe (a desenhista e quem acertou); a desenhista também
  await beto.locator('#onAvChute').fill('essa foi moleza');
  await beto.locator('#onAvChute').press('Enter');
  for (const p of [ana, beto]) {
    await expect(msgs(p).last()).toHaveClass(/sabe/);
    await expect(msgs(p).last()).toContainText('essa foi moleza');
    await expect(msgs(p).last().locator('.tag')).toHaveText('só quem sabe vê');
  }
  await ana.locator('#onAvChute').fill('capricha no próximo');
  await ana.locator('#onAvChute').press('Enter');
  await expect(msgs(beto).last()).toHaveClass(/sabe/);
  await expect(msgs(beto).last()).toContainText('Ana capricha no próximo');
  await caio.locator('#onAvChute').fill('mais um chute');
  await caio.locator('#onAvChute').press('Enter');
  await expect(msgs(caio).last()).toHaveText('Caio mais um chute');
  for (const t of ['essa foi moleza', 'capricha no próximo']) await expect(caio.locator('#onAvChat')).not.toContainText(t);

  // Caio acerta (o segundo vale 8): todos acertaram, revela
  await caio.locator('#onAvChute').fill(`acho que é ${alvo}`);
  await caio.locator('#onAvChute').press('Enter');
  for (const p of todos) {
    await expect(p.locator('#onAv')).toHaveAttribute('data-passo', 'revelar');
    await expect(p.locator('#onAvEra')).toContainText(`Era ${alvo}`);
    await expect(p.locator('#onAvEra')).toContainText('2 de 2 acertaram');
    await expect(p.locator('#onAvRef')).toBeVisible();
  }
  await expect(msgs(beto).filter({ hasText: 'Caio acertou! (+8)' })).toHaveCount(1);
  await expect(msgs(beto).last()).toHaveText(`Era ${alvo}.`);
  // 10 e 8 pra quem acertou; 2 por acerto pra quem desenhou
  for (const [nome, n] of [['Beto', '10'], ['Caio', '8'], ['Ana', '4']] as const) await expect(pontos(beto, nome)).toHaveText(n);
  await expect(ana.locator('#onAvPular')).toHaveText('Próxima vez');

  // ---- vez 2: passa sozinha depois de 5 s, pro Beto, num quadro limpo
  for (const p of todos) await expect(p.locator('#onAv')).toHaveAttribute('data-turno', '2', { timeout: 12_000 });
  for (const p of todos) await expect(p.locator('#onAvRodada')).toHaveText('vez de Beto');
  await expect(beto.locator('#onAvPedido')).toContainText('Desenhe:');
  const alvo2 = (await beto.locator('#onAvPedido b').textContent())!.trim();
  await expect(ana.locator('#onAvDica .vv-dica')).toHaveText(dicaVazia(alvo2));
  await expect(ana.locator('#onAvPedido')).toHaveCount(0);
  await expect.poll(() => tinta(caio, Q)).toBe(0);
  // os traços de um convidado chegam no host e no outro convidado
  await rabiscar(beto, Q, { cx: 0.4, cy: 0.6, r: 0.15 });
  for (const p of [ana, caio]) await expect.poll(() => tinta(p, Q), { timeout: 10_000 }).toBeGreaterThan(50);

  // o host revela antes da hora (ninguém acertou) e passa a vez; a do Caio também
  await ana.locator('#onAvPular').click();
  await expect(caio.locator('#onAvEra')).toContainText(`Era ${alvo2}`);
  await expect(caio.locator('#onAvEra')).toContainText('0 de 2 acertaram');
  await expect(ana.locator('#onAvPular')).toHaveText('Próxima vez');
  await ana.locator('#onAvPular').click();
  await expect(caio.locator('#onAvRodada')).toHaveText('vez de Caio');
  await expect(caio.locator('#onAvPedido')).toContainText('Desenhe:');
  await expect(ana.locator('#onAvPular')).toHaveText('Revelar agora');
  await ana.locator('#onAvPular').click();
  await expect(ana.locator('#onAvPular')).toHaveText('Próxima vez');
  await ana.locator('#onAvPular').click();

  // fim da partida de Ao vivo: o que foi desenhado; o host segue pro placar final do Desenho (os pontos são os mesmos)
  for (const p of todos) {
    await expect(p.locator('#onAvFinal h3')).toHaveText('Todo mundo desenhou: fim do Ao vivo nesta partida.');
    await expect(p.locator('#onAv .vv-hist .card')).toHaveCount(3);
  }
  expect(await beto.locator('#onVvPlacar li b').allTextContents()).toEqual(['10', '8', '4']);
  await expect(beto.locator('#onAvProxima')).toHaveCount(0);
  await expect(ana.locator('#onAvProxima')).toHaveText('Ver o placar final');
  await ana.locator('#onAvProxima').click();
  for (const p of todos) {
    await expect(p.locator('#onDes')).toHaveAttribute('data-passo', 'fim');
    await expect(p.locator('#onDesFinal h3')).toHaveText('Beto venceu com 10 pontos!');
  }
  expect(await beto.locator('#onDesPlacar li b').allTextContents()).toEqual(['10', '8', '4']);
});

/** Sala de 2 no Ao vivo, 1 rodada, com o tempo pedido; devolve quem desenha a primeira vez, quem chuta e o personagem. */
async function comecar(context: Parameters<typeof sala>[0], tempo: number) {
  const [ana, beto] = await sala(context, ['Ana', 'Beto'], 'aovivo') as [Page, Page];
  await ana.locator('#onDesRodadasMenos').click();
  await ana.locator(`#onDesTempo button[data-n="${tempo}"]`).click();
  const code = (await ana.locator('#onRoomCode').textContent())!;
  await ana.locator('#onStart').click();
  for (const p of [ana, beto]) await expect(p.locator('#onAv')).toHaveAttribute('data-passo', 'desenhar');
  // a primeira vez é da Ana (a primeira da sala)
  await expect(ana.locator('#onAvPedido')).toContainText('Desenhe:');
  const alvo = (await ana.locator('#onAvPedido b').textContent())!.trim();
  return { ana, beto, code, alvo };
}

test('quem entra no meio da vez depois de mais de 200 traços vê o quadro inteiro', async ({ context }) => {
  test.setTimeout(240_000);
  const { ana, beto, code } = await comecar(context, 180);
  await muitosTracos(ana, Q, 210);
  await expect.poll(() => tinta(beto, Q), { timeout: 15_000 }).toBeGreaterThan(1000);
  const caio = await entrar(context, 3, code, 'Caio');
  await expect(caio.locator('#onAv')).toHaveAttribute('data-passo', 'desenhar');
  await expect(caio.locator(`${Q}[data-pronto]`)).toHaveCount(1, { timeout: 15_000 });
  const doBeto = await tinta(beto, Q);
  await expect.poll(() => tinta(caio, Q), { timeout: 10_000 }).toBeGreaterThan(doBeto * 0.97);
  // e os traços seguintes chegam pra ele também
  const antes = await tinta(caio, Q);
  await rabiscar(ana, Q, { cx: 0.5, cy: 0.5, r: 0.3 });
  await expect.poll(() => tinta(caio, Q), { timeout: 10_000 }).toBeGreaterThan(antes);
});

test('as letras da dica aparecem com o tempo, sem ninguém fazer nada', async ({ context }) => {
  test.setTimeout(120_000);
  const { beto, alvo } = await comecar(context, 45);
  const dica = beto.locator('#onAvDica .vv-dica');
  await expect(dica).toHaveText(dicaVazia(alvo));
  // na metade do tempo (22,5 s) aparece uma letra, sem ninguém mandar nada (as escondidas são "_")
  const abertas = async () => [...((await dica.textContent()) ?? '')].filter(c => /[\p{L}\p{N}]/u.test(c)).length;
  expect(await abertas()).toBe(0);
  await expect.poll(abertas, { timeout: 30_000, intervals: [1000] }).toBeGreaterThan(0);
  expect(await beto.locator('#onAvTempoResta').innerText()).toMatch(/^(2[0-3]|1\d) s$/);
});

test('o traço que estava no meio quando a vez foi revelada chega pra todos', async ({ context }) => {
  test.setTimeout(120_000);
  const { ana, beto, alvo } = await comecar(context, 180);
  await expect(ana.locator(`${Q}[data-pronto]`)).toHaveCount(1, { timeout: 15_000 });
  expect(await tinta(beto, Q)).toBe(0);
  // a Ana começa um traço e não solta
  await ana.bringToFront();
  const b = (await ana.locator(`${Q} .qd-folha`).boundingBox())!;
  await ana.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.5);
  await ana.mouse.down();
  await ana.mouse.move(b.x + b.width * 0.8, b.y + b.height * 0.55, { steps: 15 });
  // o Beto acerta (sem trazer a aba dele pra frente): todos acertaram, a vez é revelada no meio do traço
  await beto.locator('#onAvChute').fill(alvo);
  await beto.locator('#onAvChute').press('Enter');
  await expect(beto.locator('#onAv')).toHaveAttribute('data-passo', 'revelar');
  await expect(ana.locator('#onAv')).toHaveAttribute('data-passo', 'revelar');
  await expect.poll(() => tinta(beto, Q), { timeout: 10_000 }).toBeGreaterThan(100);
  expect(await tinta(ana, Q)).toBeGreaterThan(100);
  await ana.mouse.up();
});
