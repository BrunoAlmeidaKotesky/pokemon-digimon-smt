// Camiseta online (transporte local), com 3 jogadores: cada um desenha 2 desenhos e escreve 2 frases; na montagem,
// cada um recebe uma mistura dos desenhos e frases dos outros e estampa 2 camisetas (3 jogadores: 2 cada); as 6
// camisetas fazem o desafio (quem vence fica); as campeãs da rodada fazem a final, e a campeã aparece com os créditos.
// Com CAM_SHOTS=<pasta>, grava screenshots de cada fase (desenhar, escrever, prévia, duelo, campeãs e fim) em 1280 e
// 390, nos temas claro e escuro.
import { test, expect, type Page } from '@playwright/test';
import { rabiscar, sala } from './online-quadro';

const Q = '#onCamQuadro';
const cam = (p: Page) => p.locator('#onCam');
const SHOTS = process.env.CAM_SHOTS;

/** Com CAM_SHOTS, a tela em 1280 e 390, clara e escura; volta pra 1280 clara no fim. */
async function fotos(p: Page, nome: string) {
  if (!SHOTS) return;
  await p.bringToFront();
  for (const [w, h] of [[1280, 800], [390, 844]] as const) {
    for (const tema of ['light', 'dark'] as const) {
      await p.setViewportSize({ width: w, height: h });
      await p.emulateMedia({ colorScheme: tema, reducedMotion: 'reduce' });
      await p.mouse.move(0, 0);
      await p.waitForFunction(() => [...document.images].every(i => i.complete));
      await p.waitForTimeout(300);
      await p.screenshot({ path: `${SHOTS}/camiseta-${nome}-${w}-${tema === 'light' ? 'claro' : 'escuro'}.png`, fullPage: true });
    }
  }
  await p.setViewportSize({ width: 1280, height: 800 });
  await p.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
}

test('Camiseta com 3 jogadores: desenhar, escrever, montar, o desafio, a final e a campeã com os créditos', async ({ context }) => {
  test.setTimeout(300_000);
  const todos = await sala(context, ['Ana', 'Beto', 'Caio'], 'camiseta');
  const [ana, beto, caio] = todos as [Page, Page, Page];
  // 1 rodada e todas as fases sem limite de tempo: o teste anda pelo "Terminei" e pela montagem de todos
  await ana.locator('#onCamRodadasMenos').click();
  for (const id of ['#onCamTempoDesenho', '#onCamTempoFrase', '#onCamTempoMontar']) await ana.locator(`${id} button[data-n="0"]`).click();
  await expect(caio.locator('#onStartBar .resumo b')).toHaveText('Camiseta · ideias de Pokémon + Digimon · 1 rodada · desenhar sem limite, escrever sem limite, montar sem limite');
  await expect(caio.locator('#onCamRodadas')).toBeDisabled();
  await ana.locator('#onStart').click();

  // ---- desenhar: ideias com personagens sorteados; quantos desenhos quiser
  for (const p of todos) {
    await expect(cam(p)).toHaveAttribute('data-passo', 'desenhar');
    await expect(p.locator('#onCamEtapa')).toHaveText('Desenhe');
    await expect(p.locator('#onCamIdeiaTexto')).not.toBeEmpty();
    await expect(p.locator('#onCamIdeia img')).toHaveAttribute('src', /.+/);
  }
  const ideia = (await ana.locator('#onCamIdeiaTexto').textContent())!;
  await ana.locator('#onCamIdeiaOutra').click();
  await expect(ana.locator('#onCamIdeiaTexto')).not.toHaveText(ideia);
  await expect(caio.locator('#onPlayers .chip[data-nome="Beto"] .tag.dr')).toHaveText('desenhando…');
  for (const [i, p] of todos.entries()) {
    for (let k = 0; k < 2; k++) {
      await expect(p.locator('#onCamGuardar')).toBeDisabled();
      await rabiscar(p, Q, { cx: 0.35 + 0.25 * k, r: 0.12 + 0.04 * i });
      // cada desenho guardado traz a ideia seguinte (outro personagem)
      const antes = (await p.locator('#onCamIdeiaTexto').textContent())!;
      await p.locator('#onCamGuardar').click();
      await expect(p.locator('#onCamMeus')).toHaveText(`${k + 1} de 6 desenhos guardados`);
      await expect(p.locator('#onCamIdeiaTexto')).not.toHaveText(antes);
    }
    await expect(p.locator('#onCamMiniaturas img')).toHaveCount(2);
  }
  await fotos(caio, 'desenhar');
  await beto.locator('#onCamPronto').click();
  await expect(beto.locator('#onCamPronto')).toHaveText('✓ Terminei · voltar a desenhar');
  await expect(caio.locator('#onPlayers .chip[data-nome="Beto"] .tag.dr')).toHaveText('✓ pronto');
  await expect(caio.locator('#onCamStatus')).toHaveText('Terminaram 1 de 3');
  await ana.locator('#onCamPronto').click();
  await caio.locator('#onCamPronto').click();

  // ---- escrever: quantas frases quiser; repetida não vai
  const frases = {
    Ana: ['Segunda de novo?', 'Só vim pelo lanche'],
    Beto: ['Hoje não, amanhã talvez', 'Treino é treino'],
    Caio: ['Modo soneca ligado', 'Perdi o ônibus de novo'],
  };
  for (const [nome, p] of [['Ana', ana], ['Beto', beto], ['Caio', caio]] as const) {
    await expect(cam(p)).toHaveAttribute('data-passo', 'escrever');
    await expect(p.locator('#onCamIdeiaFraseTexto')).not.toBeEmpty();
    for (const [k, f] of frases[nome].entries()) {
      await p.locator('#onCamFrase').fill(f);
      await p.locator('#onCamFrase').press('Enter');
      await expect(p.locator('#onCamMinhasFrases li')).toHaveCount(k + 1);
      await expect(p.locator('#onCamFrase')).toHaveValue('');
    }
    await p.locator('#onCamFrase').fill(frases[nome][0]!);
    await expect(p.locator('#onCamGuardarFrase')).toBeDisabled();
    await p.locator('#onCamFrase').fill('');
    if (nome === 'Caio') await fotos(p, 'escrever');
    await p.locator('#onCamPronto').click();
  }

  // ---- montar: a mistura dos outros, a prévia e o estampar (2 camisetas cada)
  for (const [nome, p] of [['Ana', ana], ['Beto', beto], ['Caio', caio]] as const) {
    await expect(cam(p)).toHaveAttribute('data-passo', 'montar');
    await expect(p.locator('.cam-qual')).toHaveText('Camiseta 1 de 2');
    await expect(p.locator('#onCamDesenhos [role=radio]')).toHaveCount(3);
    await expect(p.locator('#onCamDesenhos img')).toHaveCount(3);
    const textos = await p.locator('#onCamFrases [role=radio]').allTextContents();
    expect(textos).toHaveLength(3);
    // sem as próprias frases (com 3 jogadores, sobra dos outros)
    for (const t of textos) expect(frases[nome].map(f => `“${f}”`)).not.toContain(t);
  }
  // Ana escolhe o 2º desenho, a 2ª frase, a cor e a frase em cima; pede outra mistura e estampa
  await ana.locator('#onCamDesenhos [role=radio]').nth(1).click();
  await ana.locator('#onCamFrases [role=radio]').nth(1).click();
  await ana.locator('#onCamCores [data-cor="verde"]').click();
  await ana.locator('#onCamPos button[data-n="cima"]').click();
  const escolhida = (await ana.locator('#onCamFrases [role=radio]').nth(1).textContent())!.replace(/[“”]/g, '');
  await expect(ana.locator('#onCamPrevia')).toHaveAttribute('data-cor', 'verde');
  await expect(ana.locator('#onCamPrevia .cam-estampa.cima .cam-frase')).toHaveText(escolhida);
  // o desenho na camiseta já sem o fundo branco (png com transparência)
  await expect(ana.locator('#onCamPrevia .cam-arte img')).toHaveAttribute('src', /^data:image\/png/);
  await fotos(ana, 'previa');
  await ana.locator('#onCamMistura').click();
  await expect(ana.locator('#onCamMisturaConta')).toHaveText('Resta 1 de 2');
  await ana.locator('#onCamEstampar').click();
  await expect(ana.locator('.cam-qual')).toHaveText('Camiseta 2 de 2');
  await expect(ana.locator('#onCamMinhas .cam')).toHaveCount(1);
  await expect(ana.locator('#onCamMinhas .cam').first()).toHaveAttribute('data-cor', 'verde');
  // a mistura volta a ter 2 outras misturas pra camiseta nova
  await expect(ana.locator('#onCamMisturaConta')).toHaveText('Restam 2 de 2');
  await ana.locator('#onCamEstampar').click();
  await expect(ana.locator('#onCamPronta')).toHaveText('Pronto! Espere os outros terminarem de montar.');
  // um de cada vez (com 3 jogadores as misturas se cruzam): cada um espera ver o anterior pronto
  for (const [p, antes] of [[beto, 'Ana'], [caio, 'Beto']] as const) {
    await expect(p.locator(`#onPlayers .chip[data-nome="${antes}"] .tag.dr`)).toHaveText('✓ montou');
    await p.locator('#onCamEstampar').click();
    await expect(p.locator('.cam-qual')).toHaveText('Camiseta 2 de 2');
    await p.locator('#onCamEstampar').click();
  }

  // ---- desafio: 6 camisetas, 5 duelos; a que vence fica. Anônimo: sem créditos
  // a desafiante vence o 1º e o 5º; no meio, a que defende vence: a do 1º faz 4 vitórias seguidas
  const lados = [1, 0, 0, 0, 1] as const;
  for (const [i, lado] of lados.entries()) {
    for (const p of todos) {
      await expect(cam(p)).toHaveAttribute('data-passo', 'duelo');
      await expect(p.locator('#onCamEtapa')).toHaveText(`Duelo ${i + 1} de 5`);
      await expect(p.locator('#onCamDuelo .cam-arte img')).toHaveCount(2);
      await expect(p.locator('#onCamDuelo .cam-creditos')).toHaveCount(0);
    }
    if (i === 3) await expect(caio.locator('#onCamDuelo .cam-lado[data-lado="0"] .cam-selo')).toHaveText('♛ 3 vitórias seguidas');
    if (i === 0) await fotos(beto, 'duelo');
    for (const p of todos) await p.locator(`#onCamDuelo .cam-lado[data-lado="${lado}"]`).click();
    for (const p of todos) await expect(p.locator('#onCamResultadoDuelo')).toContainText(`venceu com 3 votos e ${i < 4 ? 'fica pro próximo duelo' : 'é a última de pé'}.`);
    await expect(ana.locator('#onCamProximo')).toHaveText(i < 4 ? 'Próximo duelo' : 'Ver as campeãs da rodada');
    await ana.locator('#onCamProximo').click();
  }

  // ---- campeãs da rodada: a última de pé e a de mais vitórias seguidas, com os créditos
  for (const p of todos) {
    await expect(cam(p)).toHaveAttribute('data-passo', 'resultado');
    await expect(p.locator('#onCamDesafio figcaption')).toContainText('A última de pé');
    await expect(p.locator('#onCamSequencia figcaption')).toContainText('Mais vitórias seguidas (4)');
    await expect(p.locator('#onCamDesafio .cam-creditos')).toHaveText(/^desenho de (Ana|Beto|Caio) · frase de (Ana|Beto|Caio) · montada por (Ana|Beto|Caio)$/);
    await expect(p.locator('#onCamGaleria .cam-item')).toHaveCount(6);
  }
  await expect(beto.locator('#onCamProxima')).toHaveCount(0);
  await fotos(beto, 'resultado');
  await expect(ana.locator('#onCamProxima')).toHaveText('Ir pra final das campeãs');
  await ana.locator('#onCamProxima').click();

  // ---- final: as duas campeãs, já com os créditos; empate vai pra roleta
  for (const p of todos) {
    await expect(cam(p)).toHaveAttribute('data-passo', 'final');
    await expect(p.locator('#onCamRodada')).toContainText('Final das campeãs · Final · duelo 1 de 1');
    await expect(p.locator('#onCamDuelo .cam-creditos')).toHaveCount(2);
  }
  await ana.locator('#onCamDuelo .cam-lado[data-lado="0"]').click();
  await beto.locator('#onCamDuelo .cam-lado[data-lado="1"]').click();
  await expect(ana.locator('#onCamVoto')).toContainText('Votaram 2 de 3.');
  await ana.locator('#onCamFechar').click();
  await expect(caio.locator('#onCamResultadoDuelo')).toContainText('venceu na roleta, depois de um empate', { timeout: 20_000 });
  await expect(ana.locator('#onCamProximo')).toHaveText('Ver a campeã', { timeout: 20_000 });
  await ana.locator('#onCamProximo').click();

  // ---- fim: a campeã com os créditos, as campeãs da rodada, todas as camisetas e o placar
  for (const p of todos) {
    await expect(cam(p)).toHaveAttribute('data-passo', 'fim');
    await expect(p.locator('#onCamRodada')).toHaveText('Fim de jogo');
    await expect(p.locator('#onCamCampea .cam-arte img')).toHaveCount(1);
    await expect(p.locator('#onCamCreditos')).toHaveText(/^Desenho de (Ana|Beto|Caio) · frase de (Ana|Beto|Caio) · montada por (Ana|Beto|Caio)$/);
    await expect(p.locator('#onCamCampeasRodadas .cam-item')).toHaveCount(2);
    await expect(p.locator('#onCamTodas summary')).toHaveText('Todas as camisetas (6)');
  }
  // pontos: 5 duelos (2 + 1 + 1 cada), 2 campeãs da rodada (2 + 1 + 1), 1 duelo da final e a campeã da final (4 + 2 + 2)
  const pontos = await caio.locator('#onCamPlacar li').evaluateAll(ls => ls.map(l => Number(l.getAttribute('data-pontos'))));
  expect(pontos.reduce((a, b) => a + b, 0)).toBe(5 * 4 + 2 * 4 + 4 + 8);
  await expect(caio.locator('#onCamFinal h3')).toContainText(/venceu com|Empate entre/);
  await fotos(caio, 'fim');
});
