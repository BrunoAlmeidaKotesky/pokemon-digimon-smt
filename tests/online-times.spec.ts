// Time dos sonhos online (transporte local): cada um monta o time na grade com busca, um personagem por papel; os times
// se enfrentam num mata-mata anônimo, com todo mundo votando; empate vai pra roleta; no fim, o campeão com o dono, a
// chave, a galeria e o placar. E os casos de sala: quem entra no meio vota, quem sai volta com o time, quem é removido
// perde por W.O.
import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { mockApis, seedRandom } from './helpers';
import { abrir } from './online-quadro';

test.use({ reducedMotion: 'reduce' });

/** Sala com os jogadores (o primeiro é o host), já no modo Time dos sonhos. */
async function sala(context: BrowserContext, nomes: string[]): Promise<Page[]> {
  await mockApis(context);
  await seedRandom(context, 5);
  const host = await abrir(context, 1);
  await host.locator('nav button', { hasText: 'Online' }).click();
  await host.locator('#onName').fill(nomes[0]!);
  await host.locator('#onCreate').click();
  await expect(host.locator('#onRoomCode')).toHaveText(/^[A-Z]{4}$/);
  const code = (await host.locator('#onRoomCode').textContent())!;
  const ps = [host];
  for (let i = 1; i < nomes.length; i++) {
    const p = await abrir(context, i + 1, code);
    await p.locator('#onName').fill(nomes[i]!);
    await p.locator('#onJoin').click();
    ps.push(p);
  }
  await expect(host.locator('#onPlayers .chip')).toHaveCount(nomes.length);
  await host.locator('#onLobby [data-modo="times"]').click();
  return ps;
}
const chip = (p: Page, nome: string) => p.locator(`#onPlayers [data-nome="${nome}"]`);
const papelVez = (p: Page) => p.locator('#onTimPapelVez');
const cheios = (p: Page) => p.locator('#onTimChips .tim-chip.cheio');
const nomesDaGrade = (p: Page) => p.locator('#onTimGrade [data-nome]').evaluateAll(els => els.map(e => (e as HTMLElement).dataset.nome!));
/** Preenche os papéis vazios na ordem, clicando nos personagens da grade a partir de `de` (um diferente por papel). */
async function preencher(p: Page, de: number, quantos = 6) {
  const nomes = await nomesDaGrade(p);
  const antes = await cheios(p).count();
  for (let i = 0; i < quantos; i++) {
    await p.locator(`#onTimGrade [data-nome="${nomes[de + i]}"]`).click();
    await expect(cheios(p)).toHaveCount(antes + i + 1);
  }
}
/** Time completo: "Dar nome ao time" fecha a janela e põe o cursor no nome; dali, "Confirmar time". */
async function confirmar(p: Page) {
  await p.locator('#onTimJanelaNome').click();
  await expect(p.locator('#onTimJanela')).toHaveCount(0);
  await expect(p.locator('#onTimNome')).toBeFocused();
  await p.locator('#onTimConfirmar').click();
}
const ficha = (p: Page, lado: 0 | 1) => p.locator(`#onFxDuelo .fx-ficha[data-lado="${lado}"]`);
const votar = (p: Page, lado: 0 | 1) => p.locator(`#onFxDuelo .fx-votar[data-lado="${lado}"]`).click();

test('2 jogadores: papéis do lobby, montar com a busca, trocar de papel, nome, confirmar, voto anônimo e o campeão', async ({ context }) => {
  test.setTimeout(120_000);
  const [ana, beto] = await sala(context, ['Ana', 'Beto']) as [Page, Page];
  // os papéis: o host edita, o outro só vê
  await expect(beto.locator('#onTimPapeis li')).toHaveText(['Líder', 'Braço direito', 'Faz tudo', 'Suporte', 'Atirador', 'Gostosinha da equipe']);
  await expect(beto.locator('#onTimPapeis input')).toHaveCount(0);
  const campo = (i: number) => ana.locator(`#onTimPapeis input[data-i="${i}"]`);
  await campo(4).fill('Sniper');
  await campo(4).press('Enter');
  await expect(beto.locator('#onTimPapeis li').nth(4)).toHaveText('Sniper');
  await campo(0).fill('suporte');
  await campo(0).blur();
  await expect(ana.locator('#onTimPapeisAviso')).toHaveText('Já tem “suporte” na lista.');
  await expect(campo(0)).toHaveValue('Líder');
  await ana.locator('#onTimPapeisMais').click();
  await expect(beto.locator('#onTimPapeis li')).toHaveCount(7);
  await ana.locator('#onTimPapeis button[aria-label="Tirar Novo papel"]').click();
  await expect(beto.locator('#onTimPapeis li')).toHaveCount(6);
  await ana.locator('#onTimTempo button[data-n="0"]').click();
  await expect(beto.locator('#onStartBar .resumo b')).toHaveText('Time dos sonhos · 6 papéis · Pokémon, Digimon · sem limite de tempo');

  await ana.locator('#onStart').click();
  // a janela abre sozinha no primeiro papel, pra todos
  for (const p of [ana, beto]) {
    await expect(p.locator('#onTimJanela')).toBeVisible();
    await expect(papelVez(p)).toHaveText('Líder');
    await expect(p.locator('#onTimGrade [data-nome]')).toHaveCount(40);
  }
  // busca: o nome inteiro vem primeiro; escolher pula pro próximo papel
  const nomes = await nomesDaGrade(ana);
  await ana.locator('#onTimBusca').fill(nomes[7]!.toLowerCase());
  await expect(ana.locator('#onTimGrade [data-nome]').first()).toHaveAttribute('data-nome', nomes[7]!);
  await ana.locator(`#onTimGrade [data-nome="${nomes[7]}"]`).click();
  await expect(papelVez(ana)).toHaveText('Braço direito');
  await expect(ana.locator('#onTimChips [data-papel="0"] .nm')).toHaveText(nomes[7]!);
  await ana.locator('#onTimLimpar').click();
  // o Beto não vê o que a Ana escolheu, só quantos
  await expect(chip(beto, 'Ana')).toContainText('montando… 1/6');
  await expect(beto.locator('#onTimChips .tim-chip.cheio')).toHaveCount(0);
  // o líder, escolhido de novo no braço direito, troca de papel (não fica repetido)
  await expect(ana.locator(`#onTimGrade [data-nome="${nomes[7]}"]`)).toHaveAttribute('data-tag', 'Líder');
  await ana.locator(`#onTimGrade [data-nome="${nomes[7]}"]`).click();
  await expect(ana.locator('#onTimChips [data-papel="1"] .nm')).toHaveText(nomes[7]!);
  await expect(ana.locator('#onTimChips [data-papel="0"] .nm')).toHaveText('—');
  await expect(papelVez(ana)).toHaveText('Faz tudo');
  // o resto, inclusive o líder, que ficou vazio
  await preencher(ana, 0, 5);
  await expect(ana.locator('#onTimJanelaNome')).toHaveText('Dar nome ao time →');
  await ana.locator('#onTimVer').click();
  await expect(ana.locator('#onTimJanela')).toHaveCount(0);
  await expect(ana.locator('#onTimMeu .card')).toHaveCount(6);
  await expect(ana.locator('#onTimTitulo')).toHaveText('Time completo! Dê um nome e confirme');
  // o dado gera um nome que já vale; cada clique traz outro
  const padrao = await ana.locator('#onTimNomeValendo').textContent();
  await ana.locator('#onTimGerar').click();
  const gerado = await ana.locator('#onTimNome').inputValue();
  expect(gerado.length).toBeGreaterThan(0);
  expect(gerado.length).toBeLessThanOrEqual(30);
  expect(gerado).not.toBe(padrao);
  await expect(ana.locator('#onTimNomeValendo')).toHaveText(gerado);
  await ana.locator('#onTimGerar').click();
  await expect(ana.locator('#onTimNome')).not.toHaveValue(gerado);
  await expect(ana.locator('#onTimNomeValendo')).toHaveText(await ana.locator('#onTimNome').inputValue());
  await ana.locator('#onTimNome').fill('Os Brabos');
  await ana.locator('#onTimNome').press('Enter');
  await expect(ana.locator('#onTimNomeValendo')).toHaveText('Os Brabos');
  await ana.locator('#onTimConfirmar').click();
  await expect(chip(beto, 'Ana')).toContainText('✓ pronto');
  await expect(ana.locator('#onTimFaltam')).toContainText('1 de 2 prontos. Falta: Beto.');

  // o Beto escolhe da Digimon e confirma na janela
  await beto.locator('#onTimJanela [data-aba="digimon"]').click();
  await preencher(beto, 2);
  await confirmar(beto);

  // 2 times: a final direto; sem dono na tela
  for (const p of [ana, beto]) {
    await expect(p.locator('#onTim')).toHaveAttribute('data-passo', 'duelo');
    await expect(p.locator('#onTimEtapa')).toHaveText('Final');
    await expect(p.locator('#onFxDuelo .fx-ficha')).toHaveCount(2);
    await expect(p.locator('#onFxDuelo .fx-item .card')).toHaveCount(12);
  }
  await expect(beto.locator('#onFxDuelo .fx-nome')).toContainText(['Os Brabos']);
  await expect(beto.locator('#onFxDuelo')).not.toContainText('Ana');
  // só o dono vê "seu time"
  await expect(ana.locator('#onFxDuelo .fx-meu')).toHaveCount(1);
  await expect(beto.locator('#onFxDuelo .fx-ficha', { hasText: 'Os Brabos' }).locator('.fx-meu')).toHaveCount(0);
  const ladoBrabos = (await ficha(ana, 0).locator('.fx-nome').textContent()) === 'Os Brabos' ? 0 : 1;
  await votar(ana, ladoBrabos);
  await votar(beto, ladoBrabos);
  await expect(ana.locator('#onFxResultado')).toHaveText(/^Os Brabos venceu com 2 votos\./);
  await expect(beto.locator('#onFxProximo')).toHaveCount(0);
  await ana.locator('#onFxProximo').click();
  for (const p of [ana, beto]) {
    await expect(p.locator('#onTim')).toHaveAttribute('data-passo', 'fim');
    await expect(p.locator('#onFxCampeaoNome')).toHaveText('Os Brabos');
    await expect(p.locator('#onFxCampeaoDono')).toHaveText('Ana');
    await expect(p.locator('#onFxCampeao .card')).toHaveCount(6);
    await expect(p.locator('#onFxGaleria section')).toHaveCount(2);
    await expect(p.locator('#onFxChave .fx-fase')).toHaveCount(1);
  }
  // 1 duelo vencido + 2 do campeão
  await expect(beto.locator('#onFxPlacar li').first()).toContainText('Ana');
  await expect(beto.locator('#onFxPlacar li').first()).toContainText('3 pontos');
  await expect(chip(beto, 'Ana')).toContainText('3 pontos');
});

test('3 jogadores e quem entra no meio: tempo acaba e o sorteio completa, um passa direto, todos votam e o campeão', async ({ context }) => {
  test.setTimeout(150_000);
  const [ana, beto, caio] = await sala(context, ['Ana', 'Beto', 'Caio']) as [Page, Page, Page];
  await ana.locator('#onStart').click();
  await preencher(ana, 0);
  await confirmar(ana);
  await preencher(beto, 6);
  await confirmar(beto);
  // o Caio escolhe só 2 e não confirma
  await preencher(caio, 12, 2);
  await expect(chip(ana, 'Caio')).toContainText('montando… 2/6');
  // a Duda entra no meio: assiste e vota
  const duda = await abrir(context, 4, (await ana.locator('#onRoomCode').textContent())!);
  await duda.locator('#onName').fill('Duda');
  await duda.locator('#onJoin').click();
  await expect(duda.locator('#onTimPlateia')).toBeVisible();
  await expect(chip(ana, 'Duda')).toContainText('assistindo');
  await expect(caio.locator('#onTimEncerrar')).toHaveCount(0);
  await ana.locator('#onTimEncerrar').click();

  // 3 times: um duelo e um passa direto; o time do Caio veio completado
  const todos = [ana, beto, caio, duda];
  for (const p of todos) await expect(p.locator('#onTim')).toHaveAttribute('data-passo', 'duelo');
  await expect(ana.locator('#onTimEtapa')).toHaveText('Semifinal');
  await expect(ana.locator('#onFxChave .fx-fase li.mute')).toContainText('passou direto');
  await expect(duda.locator('#onFxDuelo .fx-votar').first()).toBeEnabled();
  for (let duelo = 0; duelo < 2; duelo++) {
    for (const p of todos) await expect(p.locator('#onFxDuelo .fx-votar[data-lado="0"]')).toBeEnabled();
    for (const p of todos) await votar(p, 0);
    await expect(ana.locator('#onFxResultado')).toContainText('venceu com 4 votos');
    await ana.locator('#onFxProximo').click();
  }
  for (const p of todos) await expect(p.locator('#onTim')).toHaveAttribute('data-passo', 'fim');
  await expect(duda.locator('#onFxGaleria section')).toHaveCount(3);
  // o time do Caio: 4 papéis sorteados, marcados
  await expect(duda.locator('#onFxGaleria section', { hasText: 'de Caio' }).locator('.fx-sorteado')).toHaveCount(4);
  await expect(duda.locator('#onFxCampeao .crown')).toBeVisible();
  // pontos: 2 duelos vencidos (1 cada) e o campeão (2)
  const total = (await duda.locator('#onFxPlacar li b').allTextContents()).reduce((n, x) => n + parseInt(x, 10), 0);
  expect(total).toBe(4);
});

test.describe('roleta', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('empate vai pra roleta, e a chave não entrega o vencedor enquanto ela gira', async ({ context }) => {
    test.setTimeout(90_000);
    const [ana, beto] = await sala(context, ['Ana', 'Beto']) as [Page, Page];
    await ana.locator('#onStart').click();
    await preencher(ana, 0);
    await confirmar(ana);
    await preencher(beto, 10);
    await confirmar(beto);
    await expect(beto.locator('#onTim')).toHaveAttribute('data-passo', 'duelo');
    await votar(ana, 0);
    await votar(beto, 1);
    await expect(beto.locator('#onFxGirando')).toHaveText('Empate! A roleta decide…');
    await expect(beto.locator('#onFxChave .w')).toHaveCount(0);
    await expect(beto.locator('#onFxResultado')).toContainText('venceu na roleta, depois de um empate.', { timeout: 15000 });
    await expect(beto.locator('#onFxChave .w')).toHaveCount(1);
  });
});

test('quem sai no meio volta com o time; removido nos duelos perde por W.O.', async ({ context }) => {
  test.setTimeout(120_000);
  const [ana, beto, caio] = await sala(context, ['Ana', 'Beto', 'Caio']) as [Page, Page, Page];
  const code = (await ana.locator('#onRoomCode').textContent())!;
  await ana.locator('#onStart').click();
  await preencher(beto, 3, 3);
  // "Sair" no meio conta como cair: o lugar e o time ficam
  await beto.locator('#onTimFechar').click();
  await beto.locator('#onLeave').click();
  await expect(chip(ana, 'Beto')).toHaveClass(/off/);
  await expect(ana.locator('#onPlayers .chip')).toHaveCount(3);
  await beto.locator('#onCode').fill(code);
  await beto.locator('#onJoin').click();
  await expect(chip(ana, 'Beto')).not.toHaveClass(/off/);
  await expect(beto.locator('#onTimMeu .card')).toHaveCount(3);
  // de volta, a janela abre sozinha no primeiro papel vazio
  await expect(papelVez(beto)).toHaveText('Suporte');
  await preencher(beto, 6, 3);
  await confirmar(beto);
  await preencher(ana, 0);
  await confirmar(ana);
  await preencher(caio, 20);
  await confirmar(caio);
  await expect(ana.locator('#onTim')).toHaveAttribute('data-passo', 'duelo');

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
  await expect(ana.locator('#onFxResultado')).toHaveText(`${nomes[1 - ladoFora]} passou: quem montou o outro time saiu da sala.`);
  await ana.locator('#onFxProximo').click();
  await expect(ana.locator('#onTimEtapa')).toHaveText('Final');
  await expect(ana.locator('#onFxChave .fx-fase').first()).toContainText('(W.O.)');
});

test('celular: o duelo empilha os times, sem rolagem de lado', async ({ context }) => {
  const [ana, beto] = await sala(context, ['Ana', 'Beto']) as [Page, Page];
  await ana.locator('#onStart').click();
  await preencher(ana, 0);
  await confirmar(ana);
  await preencher(beto, 6);
  await confirmar(beto);
  await beto.setViewportSize({ width: 390, height: 844 });
  await expect(beto.locator('#onFxDuelo .fx-ficha')).toHaveCount(2);
  const m = await beto.evaluate(() => {
    const [a, b] = [...document.querySelectorAll('#onFxDuelo .fx-ficha')].map(x => x.getBoundingClientRect());
    return { empilhado: b!.top >= a!.bottom, sobra: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  expect(m).toEqual({ empilhado: true, sobra: 0 });
});
