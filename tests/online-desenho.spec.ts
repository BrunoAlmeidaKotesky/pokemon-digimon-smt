// Desenho online (transporte local): numa rodada com os três tipos (Tema, Narração e Memória), todo mundo desenha o
// mesmo personagem e vota no melhor desenho, anônimo e valendo votar no próprio; o original aparece já na votação.
// Na Narração, o nome que o narrador escreve some do chat; na Memória, a imagem some depois de uns segundos; quando o
// host encerra, o desenho de quem não apertou "Enviar" vai sozinho.
import { test, expect, type Page } from '@playwright/test';
import { rabiscar, sala } from './online-quadro';

const Q = '#onDesQuadro';
const passo = (p: Page) => p.locator('#onDes');
const tiles = (p: Page) => p.locator('#onDesQuadros button.des-tile');
const pontos = (p: Page, nome: string) => p.locator(`#onDesPlacar li[data-nome="${nome}"] b`);
/** A chave anônima do desenho do próprio jogador na votação. */
async function chaveDoMeu(p: Page): Promise<string> {
  await expect(p.locator('#onDesQuadros button.des-tile.meu')).toHaveCount(1);
  return (await p.locator('#onDesQuadros button.des-tile.meu').getAttribute('data-chave'))!;
}

test('Desenho com 3 jogadores: Tema, Narração e Memória numa rodada, votação anônima e o placar', async ({ context }) => {
  test.setTimeout(180_000);
  const todos = await sala(context, ['Ana', 'Beto', 'Caio'], 'desenho');
  const [ana, beto, caio] = todos as [Page, Page, Page];
  await ana.locator('#onDesTipos [data-tipo="narracao"]').click();
  await ana.locator('#onDesTipos [data-tipo="memoria"]').click();
  await ana.locator('#onDesRodadasMenos').click(); // 1 rodada = 3 partidas
  await ana.locator('#onDesTempo button[data-n="0"]').click();
  await ana.locator('#onDesOlhar button[data-n="3"]').click();
  await expect(caio.locator('#onStartBar .resumo b')).toHaveText('Desenho · Tema + Narração + Memória · Pokémon + Digimon · 1 rodada (3 partidas) · sem limite de tempo');
  await expect(caio.locator('#onDesTipos [data-tipo="tema"]')).toBeDisabled();
  await ana.locator('#onStart').click();

  // ---- partida 1: Tema (todos veem só o nome e desenham)
  for (const p of todos) {
    await expect(passo(p)).toHaveAttribute('data-passo', 'desenhar');
    await expect(passo(p)).toHaveAttribute('data-tipo', 'tema');
    await expect(p.locator('#onDesPartida')).toHaveText('Partida 1 de 3 · Tema');
  }
  const tema = (await beto.locator('#onDesPedido b').textContent())!.trim();
  for (const p of [ana, caio]) await expect(p.locator('#onDesPedido b')).toHaveText(tema);
  await expect(beto.locator('#onDesEnviar')).toBeDisabled(); // nada desenhado ainda
  await rabiscar(ana, Q);
  await ana.locator('#onDesEnviar').click();
  await expect(beto.locator('#onDesStatus')).toContainText('Mandaram 1 de 3');
  // depois de mandar, o botão fica "✓ Enviado" (parado) até mexer de novo; aí manda a versão nova
  await expect(ana.locator('#onDesEnviar')).toHaveText('✓ Enviado');
  await expect(ana.locator('#onDesEnviar')).toBeDisabled();
  await expect(ana.locator('#onDesEnviado')).toContainText('✓ Enviado');
  await rabiscar(ana, Q, { cx: 0.62, cy: 0.62, r: 0.08 });
  await expect(ana.locator('#onDesEnviar')).toHaveText('Mandar a versão nova');
  await expect(ana.locator('#onDesEnviado')).toContainText('mande de novo pra valer');
  await ana.locator('#onDesEnviar').click();
  await expect(ana.locator('#onDesEnviado')).toContainText('Versão 2 enviada');
  await expect(ana.locator('#onDesEnviar')).toHaveText('✓ Enviado');
  await rabiscar(beto, Q, { cx: 0.45, cy: 0.55, r: 0.25 });
  await beto.locator('#onDesEnviar').click();
  // chat o tempo todo
  await caio.locator('#onDesChatCampo').fill('o meu vai ficar lindo');
  await caio.locator('#onDesChatEnviar').click();
  await expect(ana.locator('#onDesChat .des-msgs li').last()).toContainText('o meu vai ficar lindo');
  await rabiscar(caio, Q, { cx: 0.55, cy: 0.45, r: 0.15 });
  await caio.locator('#onDesEnviar').click();

  // votação: as imagens chegaram em todos, anônimas; o original aparece já aqui, pra comparar
  for (const p of todos) {
    await expect(passo(p)).toHaveAttribute('data-passo', 'votar');
    await expect(tiles(p).locator('img')).toHaveCount(3);
    await expect(p.locator('#onDesOriginal img')).toBeVisible();
    await expect(p.locator('#onDesQuadros')).not.toContainText(/Ana|Beto|Caio/);
  }
  // todos votam no desenho da Ana, inclusive ela (vale votar no próprio)
  const daAna = await chaveDoMeu(ana);
  for (const p of todos) await p.locator(`#onDesQuadros button.des-tile[data-chave="${daAna}"]`).click();
  for (const p of todos) await expect(passo(p)).toHaveAttribute('data-passo', 'resultado');
  await expect(beto.locator('#onDesVencedor')).toHaveText('O desenho de Ana venceu com 3 votos (+2).');
  await expect(beto.locator('#onDesEra')).toContainText(`Era ${tema}`);
  await expect(pontos(caio, 'Ana')).toHaveText('5');
  await expect(caio.locator('#onDesProxima')).toHaveCount(0);
  await ana.locator('#onDesProxima').click();

  // ---- partida 2: Narração (Ana narra: vê o personagem grande, no lugar do quadro, e descreve no chat)
  for (const p of todos) {
    await expect(passo(p)).toHaveAttribute('data-tipo', 'narracao');
    await expect(passo(p)).toHaveAttribute('data-passo', 'desenhar');
  }
  await expect(ana.locator(Q)).toHaveCount(0);
  await expect(ana.locator('#onDesNarrado')).toBeVisible();
  const alvo = (await ana.locator('#onDesPedido b').first().textContent())!.trim();
  for (const p of [beto, caio]) {
    await expect(p.locator('#onDesPedido')).toHaveText('Desenhe o que Ana descrever no chat.');
    await expect(p.locator('#onDesNarrado')).toHaveCount(0);
    await expect(p.locator('#onDes')).not.toContainText(alvo);
  }
  await expect(beto.locator('#onDesStatus')).toContainText('Mandaram 0 de 2');
  // o nome que o narrador escreve some, pra todos (inclusive pra ele)
  await ana.locator('#onDesChatCampo').fill(`é o ${alvo} e é bem redondo`);
  await ana.locator('#onDesChatEnviar').click();
  for (const p of todos) {
    const msg = p.locator('#onDesChat .des-msgs li.narrador').last();
    await expect(msg).toContainText('é bem redondo');
    await expect(msg).toContainText('•••');
    await expect(msg).not.toContainText(alvo);
    await expect(msg.locator('.tag')).toHaveText('narrador');
  }
  await rabiscar(beto, Q);
  await beto.locator('#onDesEnviar').click();
  await rabiscar(caio, Q, { r: 0.3 });
  await caio.locator('#onDesEnviar').click();
  for (const p of todos) {
    await expect(passo(p)).toHaveAttribute('data-passo', 'votar');
    await expect(tiles(p).locator('img')).toHaveCount(2);
    await expect(p.locator('#onDesOriginal img')).toBeVisible();
  }
  // o narrador também vota; 2 a 1 pro Caio
  await expect(ana.locator('#onDesVoto')).toContainText('Votaram 0 de 3.');
  const doCaio = await chaveDoMeu(caio);
  await ana.locator(`#onDesQuadros button.des-tile[data-chave="${doCaio}"]`).click();
  await caio.locator(`#onDesQuadros button.des-tile[data-chave="${doCaio}"]`).click();
  await beto.locator(`#onDesQuadros button.des-tile:not([data-chave="${doCaio}"])`).click();
  await expect(caio.locator('#onDesVencedor')).toHaveText('O desenho de Caio venceu com 2 votos (+2).');
  await expect(caio.locator('#onDesEra')).toContainText(`Era ${alvo}`);
  // placar: Ana 3 + 2; Caio 2 + 2; Beto 1
  for (const [nome, n] of [['Ana', '5'], ['Caio', '4'], ['Beto', '1']] as const) await expect(pontos(beto, nome)).toHaveText(n);
  await ana.locator('#onDesProxima').click();

  // ---- partida 3: Memória (a imagem aparece pra todos e some sozinha)
  for (const p of todos) await expect(passo(p)).toHaveAttribute('data-passo', 'olhar');
  await expect(caio.locator('#onDesOlhar img')).toBeVisible();
  // o clique amplia; quando a imagem some, a ampliada fecha junto
  await caio.locator('#onDesOlhar img').click();
  await expect(caio.locator('#refAmpliada img')).toBeVisible();
  await expect(caio.locator(Q)).toHaveCount(0);
  for (const p of todos) await expect(passo(p)).toHaveAttribute('data-passo', 'desenhar', { timeout: 8000 });
  await expect(caio.locator('#onDesOlhar')).toHaveCount(0);
  await expect(caio.locator('#refAmpliada')).toHaveCount(0);
  await expect(caio.locator('#onDesPedido')).toHaveText('Desenhe o que você viu!');
  // Beto desenha e não aperta "Enviar"; Caio manda; Ana não desenha nada. O host encerra: o do Beto vai sozinho
  await rabiscar(beto, Q);
  await expect(beto.locator('#onDesEnviar')).toBeEnabled();
  await rabiscar(caio, Q);
  await caio.locator('#onDesEnviar').click();
  await expect(ana.locator('#onDesStatus')).toContainText('Mandaram 1 de 3');
  await ana.locator('#onDesEncerrar').click();
  await expect(beto.locator('#onDesDesenhar .des-aviso')).toHaveText('O host encerrou: mande o que fez!');
  await expect(ana.locator('#onDesEncerrar')).toHaveText('Encerrando…');
  for (const p of todos) await expect(passo(p)).toHaveAttribute('data-passo', 'votar', { timeout: 15_000 });
  for (const p of todos) await expect(tiles(p).locator('img')).toHaveCount(2);
  await expect(beto.locator('#onDesOriginal img')).toBeVisible();
  const doBeto = await chaveDoMeu(beto);
  await expect(ana.locator('#onDesQuadros button.des-tile.meu')).toHaveCount(0);
  for (const p of todos) await p.locator(`#onDesQuadros button.des-tile[data-chave="${doBeto}"]`).click();
  await expect(ana.locator('#onDesVencedor')).toHaveText('O desenho de Beto venceu com 3 votos (+2).');
  await expect(ana.locator('#onDesProxima')).toHaveText('Ver o placar final');
  await ana.locator('#onDesProxima').click();

  // fim: Ana 5, Beto 1 + 5, Caio 4; os vencedores de cada partida na galeria
  for (const p of todos) await expect(passo(p)).toHaveAttribute('data-passo', 'fim');
  await expect(beto.locator('#onDesFinal h3')).toHaveText('Beto venceu com 6 pontos!');
  expect(await caio.locator('#onDesPlacar li b').allTextContents()).toEqual(['6', '5', '4']);
  await expect(beto.locator('#onDesGaleria .des-par')).toHaveCount(3);
  await expect(beto.locator('#onDesGaleria .des-par img').first()).toHaveAttribute('src', /^data:image\//);
  expect(await beto.locator('#onDesGaleria figcaption').allTextContents()).toEqual(['Tema · de Ana', 'Narração · de Caio', 'Memória · de Beto']);
});
