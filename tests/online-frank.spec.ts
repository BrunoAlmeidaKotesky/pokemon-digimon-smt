// Frankenstein online (transporte local): cada um monta a criatura escolhendo, em cada atributo, uma das opções sorteadas
// só pra ele; dá um nome; desenha a criatura no quadro (com as partes do lado) e as criaturas se enfrentam num mata-mata
// anônimo, com todo mundo votando; empate vai pra roleta; no fim, a campeã com o desenho e o dono, a galeria, a chave e o
// placar. E os casos de sala: quem entra no meio vota, quem sai volta com a criatura (e o desenho), quem é removido perde
// por W.O., e o celular sem rolagem de lado.
import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { mockApis, seedRandom } from './helpers';
import { abrir, entrar, rabiscar, tinta } from './online-quadro';

test.use({ reducedMotion: 'reduce' });

/** Sala com os jogadores (o primeiro é o host), já no modo Frankenstein, sem limite de tempo. */
async function sala(context: BrowserContext, nomes: string[]): Promise<Page[]> {
  await mockApis(context);
  await seedRandom(context, 7);
  const host = await abrir(context, 1);
  await host.locator('nav button', { hasText: 'Online' }).click();
  await host.locator('#onName').fill(nomes[0]!);
  await host.locator('#onCreate').click();
  await expect(host.locator('#onRoomCode')).toHaveText(/^[A-Z]{4}$/);
  const code = (await host.locator('#onRoomCode').textContent())!;
  const ps = [host];
  for (let i = 1; i < nomes.length; i++) ps.push(await entrar(context, i + 1, code, nomes[i]!));
  await expect(host.locator('#onPlayers .chip')).toHaveCount(nomes.length);
  await host.locator('#onLobby [data-modo="frank"]').click();
  await host.locator('#onFrkTempo button[data-n="0"]').click();
  await host.locator('#onFrkTempoDesenho button[data-n="0"]').click();
  return ps;
}
const chip = (p: Page, nome: string) => p.locator(`#onPlayers [data-nome="${nome}"]`);
const atributo = (p: Page, i: number) => p.locator(`#onFrkAtributos [data-atributo="${i}"]`);
const opcao = (p: Page, i: number, j: number) => atributo(p, i).locator(`[data-opcao="${j}"] .card`);
/** Escolhe a opção `op` nos atributos de `de` até `ate` (exclusive), esperando o host confirmar cada uma. */
async function montar(p: Page, op = 0, de = 0, ate = 6) {
  for (let i = de; i < ate; i++) {
    await opcao(p, i, op).click();
    await expect(atributo(p, i).locator('li.on')).toHaveAttribute('data-opcao', String(op));
  }
}
const ficha = (p: Page, lado: 0 | 1) => p.locator(`#onFxDuelo .fx-ficha[data-lado="${lado}"]`);
const votar = (p: Page, lado: 0 | 1) => p.locator(`#onFxDuelo .fx-votar[data-lado="${lado}"]`).click();
/** Desenha e manda (`ultimo`: é o último a mandar, então a fase fecha e vem o duelo). */
async function desenhar(p: Page, { cx = 0.5, ultimo = false } = {}) {
  await rabiscar(p, '#onFrkQuadro', { cx, cy: 0.5, r: 0.2 });
  await expect(p.locator('#onFrkEnviar')).toBeEnabled();
  await p.locator('#onFrkEnviar').click();
  if (ultimo) await expect(p.locator('#onFrk')).toHaveAttribute('data-passo', 'duelo');
  else await expect(p.locator('#onFrkEnviar')).toHaveText('✓ Enviado');
}
/** A imagem do desenho na ficha: carregou e é uma imagem embutida. */
async function temDesenho(f: ReturnType<Page['locator']>) {
  const img = f.locator('img.frk-desenho');
  await expect(img).toBeVisible();
  await expect(img).toHaveAttribute('src', /^data:image\/(webp|png|jpeg);base64,/);
  await expect.poll(() => img.evaluate(i => (i as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
}

test('2 jogadores: atributos do lobby, ofertas, trocar, nome, confirmar, desenhar de verdade, voto anônimo e a campeã', async ({ context }) => {
  test.setTimeout(150_000);
  const [ana, beto] = await sala(context, ['Ana', 'Beto']) as [Page, Page];
  // os atributos: o host edita, o outro só vê
  await expect(beto.locator('#onFrkAtributos li')).toHaveText(['Força', 'Velocidade', 'Poder', 'Sorte', 'Traje', 'Arma']);
  await expect(beto.locator('#onFrkAtributos input')).toHaveCount(0);
  const campo = (i: number) => ana.locator(`#onFrkAtributos input[data-i="${i}"]`);
  await campo(5).fill('Arma secreta');
  await campo(5).press('Enter');
  await expect(beto.locator('#onFrkAtributos li').nth(5)).toHaveText('Arma secreta');
  await campo(0).fill('sorte');
  await campo(0).blur();
  await expect(ana.locator('#onFrkAtributosAviso')).toHaveText('Já tem “sorte” na lista.');
  await ana.locator('#onFrkX button[data-n="2"]').click();
  await expect(beto.locator('#onStartBar .resumo b')).toHaveText('Frankenstein · 6 atributos · 2 opções · Pokémon, Digimon, JoJo · sem limite de tempo');

  await ana.locator('#onStart').click();
  for (const p of [ana, beto]) {
    await expect(p.locator('#onFrk')).toHaveAttribute('data-passo', 'montar');
    await expect(p.locator('#onFrkAtributos [data-atributo]')).toHaveCount(6);
    await expect(p.locator('#onFrkAtributos [data-opcao]')).toHaveCount(12);
    await expect(p.locator('#onFrkConfirmar')).toBeDisabled();
  }
  // as 12 ofertas de cada um: ninguém repete
  const nomes = await ana.locator('#onFrkAtributos .card .name').allTextContents();
  expect(new Set(nomes).size).toBe(12);
  // escolher e trocar; o Beto só vê quantos
  await opcao(ana, 0, 0).click();
  await expect(atributo(ana, 0).locator('li.on')).toHaveAttribute('data-opcao', '0');
  await expect(chip(beto, 'Ana')).toContainText('montando… 1/6');
  await opcao(ana, 0, 1).click();
  await expect(atributo(ana, 0).locator('li.on')).toHaveAttribute('data-opcao', '1');
  await expect(atributo(ana, 0).locator('li.on .frk-check')).toHaveText('✓ escolhido');
  await expect(atributo(ana, 0).locator('.frk-escolhido')).toHaveText(nomes[1]!);
  await montar(ana, 0, 1);
  await ana.locator('#onFrkNome').fill('Fera do Brejo');
  await ana.locator('#onFrkNome').press('Enter');
  await expect(ana.locator('#onFrkNomeValendo')).toHaveText('Fera do Brejo');
  await expect(ana.locator('#onFrkConta')).toContainText('6 de 6');
  await ana.locator('#onFrkConfirmar').click();
  await expect(chip(beto, 'Ana')).toContainText('✓ pronto');
  await expect(ana.locator('#onFrkFaltam')).toContainText('1 de 2 prontos. Falta: Beto.');
  await montar(beto, 1);
  await beto.locator('#onFrkConfirmar').click();

  // desenhar: o quadro, e do lado de onde veio cada atributo (o clique amplia)
  for (const p of [ana, beto]) {
    await expect(p.locator('#onFrk')).toHaveAttribute('data-passo', 'desenhar');
    await expect(p.locator('#onFrkPartes .frk-parte')).toHaveCount(6);
  }
  await expect(ana.locator('#onFrkNomeDesenho')).toHaveText('Fera do Brejo');
  await expect(ana.locator('#onFrkPartes .frk-parte').first()).toContainText(nomes[1]!);
  await expect(ana.locator('#onFrkPartes .frk-rotulo').last()).toHaveText('Arma secreta');
  await ana.locator('#onFrkPartes .ref-botao').first().click();
  await expect(ana.locator('#refAmpliada')).toBeVisible();
  await ana.keyboard.press('Escape');
  await expect(ana.locator('#refAmpliada')).toHaveCount(0);
  await expect(ana.locator('#onFrkEnviar')).toBeDisabled();
  await desenhar(ana, { cx: 0.4 });
  await expect(chip(beto, 'Ana')).toContainText('✓ enviou');
  await expect(beto.locator('#onFrkStatus')).toHaveText('Mandaram 1 de 2.');
  await desenhar(beto, { cx: 0.6, ultimo: true });

  // 2 criaturas: a final direto; os desenhos de verdade; sem dono na tela
  for (const p of [ana, beto]) {
    await expect(p.locator('#onFrk')).toHaveAttribute('data-passo', 'duelo');
    await expect(p.locator('#onFrkEtapa')).toHaveText('Final');
    await expect(p.locator('#onFxDuelo .fx-item .card')).toHaveCount(12);
    for (const lado of [0, 1] as const) await temDesenho(ficha(p, lado));
  }
  await expect(beto.locator('#onFxDuelo .fx-nome')).toContainText(['Fera do Brejo']);
  await expect(beto.locator('#onFxDuelo')).not.toContainText('Ana');
  await expect(beto.locator('#onFxDuelo .fx-ficha', { hasText: 'Fera do Brejo' }).locator('.fx-meu')).toHaveCount(0);
  await expect(ana.locator('#onFxDuelo .fx-ficha', { hasText: 'Fera do Brejo' }).locator('.fx-meu')).toHaveText('sua criatura');
  const lado = (await ficha(ana, 0).locator('.fx-nome').textContent()) === 'Fera do Brejo' ? 0 : 1;
  await votar(ana, lado);
  await votar(beto, lado);
  await expect(ana.locator('#onFxResultado')).toHaveText(/^Fera do Brejo venceu com 2 votos\./);
  await ana.locator('#onFxProximo').click();
  for (const p of [ana, beto]) {
    await expect(p.locator('#onFrk')).toHaveAttribute('data-passo', 'fim');
    await expect(p.locator('#onFxCampeaoNome')).toHaveText('Fera do Brejo');
    await expect(p.locator('#onFxCampeaoDono')).toHaveText('Ana');
    await temDesenho(p.locator('#onFxCampeao'));
    await expect(p.locator('#onFxCampeao .card')).toHaveCount(6);
    await expect(p.locator('#onFxGaleria section')).toHaveCount(2);
    await expect(p.locator('#onFxGaleria img.frk-desenho')).toHaveCount(2);
  }
  // 1 duelo vencido + 2 da campeã
  await expect(beto.locator('#onFxPlacar li').first()).toContainText('Ana');
  await expect(beto.locator('#onFxPlacar li').first()).toContainText('3 pontos');
  await expect(chip(beto, 'Ana')).toContainText('3 pontos');
});

test('3 jogadores e quem entra no meio: o host encerra, o sorteio completa, o desenho vai sozinho no fim e todos votam', async ({ context }) => {
  test.setTimeout(180_000);
  const [ana, beto, caio] = await sala(context, ['Ana', 'Beto', 'Caio']) as [Page, Page, Page];
  await ana.locator('#onStart').click();
  await montar(ana, 0);
  await ana.locator('#onFrkConfirmar').click();
  await montar(beto, 1);
  await beto.locator('#onFrkConfirmar').click();
  // o Caio escolhe só 2 e não confirma
  await montar(caio, 2, 0, 2);
  await expect(chip(ana, 'Caio')).toContainText('montando… 2/6');
  // a Duda entra no meio: assiste e vota
  const duda = await entrar(context, 4, (await ana.locator('#onRoomCode').textContent())!, 'Duda');
  await expect(duda.locator('#onFrkPlateia')).toBeVisible();
  await expect(chip(ana, 'Duda')).toContainText('assistindo');
  await expect(caio.locator('#onFrkEncerrar')).toHaveCount(0);
  await ana.locator('#onFrkEncerrar').click();

  // a criatura do Caio veio completada: 4 atributos sorteados, marcados do lado do quadro
  await expect(caio.locator('#onFrk')).toHaveAttribute('data-passo', 'desenhar');
  await expect(caio.locator('#onFrkPartes .frk-parte-fr', { hasText: 'sorteado' })).toHaveCount(4);
  await expect(duda.locator('#onFrkPlateia')).toBeVisible();
  await expect(chip(ana, 'Duda')).toContainText('assistindo');
  await desenhar(ana);
  await desenhar(beto);
  // o Caio desenha e não manda: vai sozinho quando o host encerra
  await rabiscar(caio, '#onFrkQuadro');
  await expect(caio.locator('#onFrkEnviar')).toHaveText('Enviar desenho');
  await expect(caio.locator('#onFrkEnviar')).toBeEnabled();
  await ana.bringToFront();
  await ana.locator('#onFrkEncerrar').click();
  await expect(caio.locator('.frk-aviso')).toHaveText('O host encerrou: mande o que fez!');
  await expect(ana.locator('#onFrkEncerrar')).toHaveText('Encerrando…');
  // o do Caio chega no fim do aviso, e com todos os desenhos a fase fecha
  const todos = [ana, beto, caio, duda];
  for (const p of todos) await expect(p.locator('#onFrk')).toHaveAttribute('data-passo', 'duelo', { timeout: 15_000 });
  await expect(duda.locator('#onFxDuelo img.frk-desenho')).toHaveCount(2);

  // 3 criaturas: um duelo e uma passa direto
  await expect(ana.locator('#onFrkEtapa')).toHaveText('Semifinal');
  await expect(ana.locator('#onFxChave .fx-fase li.mute')).toContainText('passou direto');
  for (let duelo = 0; duelo < 2; duelo++) {
    for (const p of todos) await expect(p.locator('#onFxDuelo .fx-votar[data-lado="0"]')).toBeEnabled();
    for (const p of todos) await votar(p, 0);
    await expect(ana.locator('#onFxResultado')).toContainText('venceu com 4 votos');
    await ana.locator('#onFxProximo').click();
  }
  for (const p of todos) await expect(p.locator('#onFrk')).toHaveAttribute('data-passo', 'fim');
  await expect(duda.locator('#onFxGaleria section')).toHaveCount(3);
  await expect(duda.locator('#onFxGaleria img.frk-desenho')).toHaveCount(3);
  await expect(duda.locator('#onFxGaleria section', { hasText: 'de Caio' }).locator('.fx-sorteado')).toHaveCount(4);
  // pontos: 2 duelos vencidos (1 cada) e a campeã (2)
  const total = (await duda.locator('#onFxPlacar li b').allTextContents()).reduce((n, x) => n + parseInt(x, 10), 0);
  expect(total).toBe(4);
});

test.describe('roleta', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('empate vai pra roleta, e a chave não entrega a vencedora enquanto ela gira', async ({ context }) => {
    test.setTimeout(120_000);
    const [ana, beto] = await sala(context, ['Ana', 'Beto']) as [Page, Page];
    await ana.locator('#onStart').click();
    await montar(ana, 0);
    await ana.locator('#onFrkConfirmar').click();
    await montar(beto, 1);
    await beto.locator('#onFrkConfirmar').click();
    // ninguém desenha: o host encerra, e as criaturas entram sem desenho
    await expect(ana.locator('#onFrk')).toHaveAttribute('data-passo', 'desenhar');
    await ana.locator('#onFrkEncerrar').click();
    await expect(beto.locator('#onFrk')).toHaveAttribute('data-passo', 'duelo', { timeout: 15_000 });
    await expect(beto.locator('#onFxDuelo [data-desenho="nenhum"]')).toHaveCount(2);
    await votar(ana, 0);
    await votar(beto, 1);
    await expect(beto.locator('#onFxGirando')).toHaveText('Empate! A roleta decide…');
    await expect(beto.locator('#onFxChave .w')).toHaveCount(0);
    await expect(beto.locator('#onFxResultado')).toContainText('venceu na roleta, depois de um empate.', { timeout: 15000 });
    await expect(beto.locator('#onFxChave .w')).toHaveCount(1);
  });
});

test('quem sai no meio volta com a criatura e o desenho; removido nos duelos perde por W.O.', async ({ context }) => {
  test.setTimeout(150_000);
  const [ana, beto, caio] = await sala(context, ['Ana', 'Beto', 'Caio']) as [Page, Page, Page];
  const code = (await ana.locator('#onRoomCode').textContent())!;
  await ana.locator('#onStart').click();
  await montar(beto, 1, 0, 3);
  await beto.locator('#onFrkNome').fill('Bicho Torto');
  await beto.locator('#onFrkNome').press('Enter');
  await expect(beto.locator('#onFrkNomeValendo')).toHaveText('Bicho Torto');
  // "Sair" no meio conta como cair: o lugar e a criatura ficam
  await beto.locator('#onLeave').click();
  await expect(chip(ana, 'Beto')).toHaveClass(/off/);
  await expect(ana.locator('#onPlayers .chip')).toHaveCount(3);
  await beto.locator('#onCode').fill(code);
  await beto.locator('#onJoin').click();
  await expect(chip(ana, 'Beto')).not.toHaveClass(/off/);
  await expect(beto.locator('#onFrkAtributos li.on')).toHaveCount(3);
  await expect(beto.locator('#onFrkNomeValendo')).toHaveText('Bicho Torto');
  await montar(beto, 1, 3);
  await beto.locator('#onFrkConfirmar').click();
  await montar(ana, 0);
  await ana.locator('#onFrkConfirmar').click();
  await montar(caio, 2);
  await caio.locator('#onFrkConfirmar').click();

  // o Beto manda o desenho, sai e volta: o desenho volta pro quadro, valendo
  await desenhar(beto);
  const antes = await tinta(beto, '#onFrkQuadro');
  expect(antes).toBeGreaterThan(50);
  await beto.locator('#onLeave').click();
  await beto.locator('#onCode').fill(code);
  await beto.locator('#onJoin').click();
  await expect(beto.locator('#onFrk')).toHaveAttribute('data-passo', 'desenhar');
  await expect(beto.locator('#onFrkEnviar')).toHaveText('✓ Enviado');
  await expect.poll(() => tinta(beto, '#onFrkQuadro'), { timeout: 15_000 }).toBeGreaterThan(antes / 2);
  await desenhar(ana);
  await desenhar(caio, { ultimo: true });

  // o host remove um dos donos do duelo da vez: o outro passa por W.O.
  const nomes = await ana.locator('#onFxDuelo .fx-nome').allTextContents();
  const donoDe = async (p: Page) => (await p.locator('#onFxDuelo .fx-meu').count()) > 0;
  const fora = (await donoDe(beto)) ? 'Beto' : 'Caio';
  const quem = fora === 'Beto' ? beto : caio;
  const ladoFora = (await quem.locator('#onFxDuelo .fx-ficha[data-lado="0"] .fx-meu').count()) > 0 ? 0 : 1;
  const remover = chip(ana, fora).locator('.x');
  await remover.click();
  await remover.click();
  await expect(quem.locator('#onEnded')).toContainText('O host removeu você da sala.');
  await expect(ana.locator('#onFxResultado')).toHaveText(`${nomes[1 - ladoFora]} passou: quem montou a outra criatura saiu da sala.`);
  await ana.locator('#onFxProximo').click();
  await expect(ana.locator('#onFrkEtapa')).toHaveText('Final');
  await expect(ana.locator('#onFxChave .fx-fase').first()).toContainText('(W.O.)');
});

test('celular: montar, desenhar e o duelo cabem na largura, sem rolagem de lado', async ({ context }) => {
  test.setTimeout(120_000);
  const [ana, beto] = await sala(context, ['Ana', 'Beto']) as [Page, Page];
  await beto.setViewportSize({ width: 390, height: 844 });
  const sobra = () => beto.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await ana.locator('#onStart').click();
  await expect(beto.locator('#onFrkAtributos [data-opcao]')).toHaveCount(18);
  expect(await sobra()).toBe(0);
  // as 3 opções de um atributo lado a lado
  const tops = await atributo(beto, 0).locator('[data-opcao]').evaluateAll(ls => ls.map(l => Math.round(l.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);
  await montar(ana, 0);
  await ana.locator('#onFrkConfirmar').click();
  await montar(beto, 1);
  await beto.locator('#onFrkConfirmar').click();
  await expect(beto.locator('#onFrkQuadro')).toBeVisible();
  await expect(beto.locator('#onFrkPartes .frk-parte')).toHaveCount(6);
  expect(await sobra()).toBe(0);
  await desenhar(beto);
  await desenhar(ana, { ultimo: true });
  await expect(beto.locator('#onFxDuelo .fx-ficha')).toHaveCount(2);
  await temDesenho(ficha(beto, 0));
  const m = await beto.evaluate(() => {
    const [a, b] = [...document.querySelectorAll('#onFxDuelo .fx-ficha')].map(x => x.getBoundingClientRect());
    return { empilhado: b!.top >= a!.bottom, sobra: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  expect(m).toEqual({ empilhado: true, sobra: 0 });
});
