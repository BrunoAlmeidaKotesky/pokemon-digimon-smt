// Camiseta online (transporte local), com 3 jogadores: cada um desenha 2 desenhos (cada um com o personagem da ideia que
// estava na tela) e faz 2 perguntas; cada um recebe as perguntas dos outros (nunca as próprias) e responde; na
// montagem, cada um recebe uma mistura dos desenhos (com o original do lado) e das respostas (com a pergunta) dos
// outros e estampa 2 camisetas; as 6 camisetas fazem o desafio (quem vence fica); as campeãs da rodada fazem a final, e
// a campeã aparece com o original e os créditos (desenho, resposta, pergunta e montagem).
// Com CAM_SHOTS=<pasta>, grava screenshots de cada fase (desenhar, perguntar, responder, prévia, duelo, campeãs e fim) em
// 1280 e 390, nos temas claro e escuro.
import { test, expect, type Page } from '@playwright/test';
import { rabiscar, sala } from './online-quadro';

const Q = '#onCamQuadro';
const cam = (p: Page) => p.locator('#onCam');
const SHOTS = process.env.CAM_SHOTS;
const NOMES = '(Ana|Beto|Caio)';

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

/** "desenho de Ana · resposta de Beto (pergunta de Caio) · montada por Ana": quem respondeu não fez a pergunta. */
async function confereCreditos(texto: string | null, inicio = 'desenho') {
  const m = new RegExp(`^${inicio} de ${NOMES} · resposta de ${NOMES} \\(pergunta de ${NOMES}\\) · montada por ${NOMES}$`).exec(texto ?? '');
  expect(m, texto ?? '').not.toBeNull();
  expect(m![2], 'respondeu a própria pergunta').not.toBe(m![3]);
}

test('Camiseta com 3 jogadores: desenhar, perguntar, responder, montar com o original, o desafio, a final e a campeã com os créditos', async ({ context }) => {
  test.setTimeout(300_000);
  const todos = await sala(context, ['Ana', 'Beto', 'Caio'], 'camiseta');
  const [ana, beto, caio] = todos as [Page, Page, Page];
  const jogadores = [['Ana', ana], ['Beto', beto], ['Caio', caio]] as const;
  // 1 rodada e todas as fases sem limite de tempo: o teste anda pelo "Terminei" e pela montagem de todos
  await ana.locator('#onCamRodadasMenos').click();
  for (const id of ['#onCamTempoDesenho', '#onCamTempoPergunta', '#onCamTempoResposta', '#onCamTempoMontar']) await ana.locator(`${id} button[data-n="0"]`).click();
  await expect(caio.locator('#onStartBar .resumo b')).toHaveText(
    'Camiseta · ideias de Pokémon + Digimon · 1 rodada · desenhar sem limite, perguntar sem limite, responder sem limite, montar sem limite');
  await expect(caio.locator('#onCamRodadas')).toBeDisabled();
  await ana.locator('#onStart').click();

  // ---- desenhar: ideias com personagens sorteados; quantos desenhos quiser. O personagem de cada desenho é o original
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
  // os personagens das ideias que estavam na tela quando cada desenho foi guardado
  const originais = new Set<string>();
  for (const [i, p] of todos.entries()) {
    for (let k = 0; k < 2; k++) {
      await expect(p.locator('#onCamGuardar')).toBeDisabled();
      await rabiscar(p, Q, { cx: 0.35 + 0.25 * k, r: 0.12 + 0.04 * i });
      // cada desenho guardado traz a ideia seguinte (outro personagem)
      const antes = (await p.locator('#onCamIdeiaTexto').textContent())!;
      originais.add((await p.locator('#onCamIdeia .ref-botao').getAttribute('aria-label'))!.replace(/^Ampliar: /, ''));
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

  // ---- perguntar: de 1 a 3 perguntas livres; repetida não vai; sem pergunta, não dá pra terminar
  const perguntas = {
    Ana: ['Qual é o pior presente de aniversário?', 'O que tem na sua geladeira agora?'],
    Beto: ['Qual seria o nome da sua banda?', 'O que você grita quando perde?'],
    Caio: ['Qual é o seu lema de vida?', 'O que nunca falta na mochila?'],
  };
  const todasPerguntas = Object.values(perguntas).flat();
  for (const [nome, p] of jogadores) {
    await expect(cam(p)).toHaveAttribute('data-passo', 'perguntar');
    await expect(p.locator('#onCamEtapa')).toHaveText('Faça perguntas');
    await expect(p.locator('#onCamIdeiaPerguntaTexto')).not.toBeEmpty();
    await expect(p.locator('#onCamPronto')).toBeDisabled();
    for (const [k, f] of perguntas[nome].entries()) {
      await p.locator('#onCamPergunta').fill(f);
      await p.locator('#onCamPergunta').press('Enter');
      await expect(p.locator('#onCamMinhasPerguntas li')).toHaveCount(k + 1);
      await expect(p.locator('#onCamPergunta')).toHaveValue('');
    }
    await p.locator('#onCamPergunta').fill(perguntas[nome][0]!.toUpperCase());
    await expect(p.locator('#onCamGuardarPergunta')).toBeDisabled();
    await p.locator('#onCamPergunta').fill('');
    if (nome === 'Caio') await fotos(p, 'perguntar');
    await p.locator('#onCamPronto').click();
  }

  // ---- responder: cada um recebe as 4 perguntas dos outros (nunca as próprias) e responde quantas conseguir
  const respostas = {
    Ana: ['Uma meia furada', 'Só gelo', 'Os Sem Wi-Fi', 'Revanche!'],
    Beto: ['Um vale-abraço', 'Meio limão', 'Banda Larga', 'Foi sorte sua!'],
    Caio: ['Um pente', 'Ketchup vencido', 'Os Atrasados', 'Não valeu!'],
  };
  const quantas = { Ana: 2, Beto: 4, Caio: 2 };
  for (const [nome, p] of jogadores) {
    await expect(cam(p)).toHaveAttribute('data-passo', 'responder');
    await expect(p.locator('#onCamEtapa')).toHaveText('Responda');
    await expect(p.locator('.cam-resp')).toHaveCount(4);
    const recebidas = await p.locator('.cam-resp-texto').allTextContents();
    expect(recebidas.sort()).toEqual(todasPerguntas.filter(q => !perguntas[nome].includes(q)).sort());
    for (let k = 0; k < quantas[nome]; k++) {
      // o cursor anda sozinho pro próximo campo que falta
      const campo = p.locator('.cam-resp input').first();
      if (k > 0) await expect(campo).toBeFocused();
      await campo.fill(respostas[nome][k]!);
      await campo.press('Enter');
      await expect(p.locator('.cam-resp.feita')).toHaveCount(k + 1);
      await expect(p.locator('.cam-resp.feita .cam-resp-feita').nth(k)).toHaveText(`✓ “${respostas[nome][k]}”`);
    }
    await expect(p.locator('#onCamRespondidas')).toHaveText(`${quantas[nome]} de 4 respondidas`);
    if (nome === 'Beto') {
      // respondeu todas: terminou sozinho
      await expect(p.locator('#onCamRespondeuTudo')).toBeVisible();
      await expect(ana.locator('#onPlayers .chip[data-nome="Beto"] .tag.dr')).toHaveText('✓ pronto');
    } else {
      if (nome === 'Caio') await fotos(p, 'responder');
      await p.locator('#onCamPronto').click();
    }
  }
  const minhasRespostas = (nome: keyof typeof respostas) => respostas[nome].slice(0, quantas[nome]);

  // ---- montar: a mistura dos outros (cada desenho com o original; cada resposta com a pergunta), a prévia e o estampar
  for (const [nome, p] of jogadores) {
    await expect(cam(p)).toHaveAttribute('data-passo', 'montar');
    await expect(p.locator('.cam-qual')).toHaveText('Camiseta 1 de 2');
    await expect(p.locator('#onCamDesenhos [role=radio]')).toHaveCount(3);
    await expect(p.locator('#onCamDesenhos .cam-opcao img')).toHaveCount(3);
    // o original do lado de cada desenho: a imagem, o nome e a franquia
    await expect(p.locator('#onCamDesenhos .cam-original')).toHaveCount(3);
    await expect(p.locator('#onCamDesenhos .cam-original img')).toHaveCount(3);
    for (const n of await p.locator('#onCamDesenhos .cam-original-nome').allTextContents()) expect(originais).toContain(n);
    await expect(p.locator('#onCamDesenhos .cam-original .cam-fr').first()).toHaveText(/^(Pokémon|Digimon)$/);
    // as respostas: dos outros, cada uma com a pergunta que ela responde
    const textos = (await p.locator('#onCamFrases .cam-op-resposta').allTextContents()).map(t => t.replace(/[“”]/g, ''));
    expect(textos).toHaveLength(3);
    for (const t of textos) expect(minhasRespostas(nome)).not.toContain(t);
    for (const q of await p.locator('#onCamFrases .cam-op-pergunta').allTextContents()) expect(todasPerguntas).toContain(q);
  }
  // o original amplia no clique
  await ana.locator('#onCamDesenhos .cam-original .ref-botao').first().click();
  await expect(ana.locator('#refAmpliada')).toBeVisible();
  await ana.keyboard.press('Escape');
  await expect(ana.locator('#refAmpliada')).toHaveCount(0);
  // Ana escolhe o 2º desenho, a 2ª resposta, a cor e a frase em cima; pede outra mistura e estampa
  await ana.locator('#onCamDesenhos [role=radio]').nth(1).click();
  await ana.locator('#onCamFrases [role=radio]').nth(1).click();
  await ana.locator('#onCamCores [data-cor="verde"]').click();
  await ana.locator('#onCamPos button[data-n="cima"]').click();
  const escolhida = (await ana.locator('#onCamFrases .cam-op-resposta').nth(1).textContent())!.replace(/[“”]/g, '');
  const pergunta = (await ana.locator('#onCamFrases .cam-op-pergunta').nth(1).textContent())!;
  const original = (await ana.locator('#onCamDesenhos .cam-op-des').nth(1).locator('.cam-original-nome').textContent())!;
  await expect(ana.locator('#onCamPrevia')).toHaveAttribute('data-cor', 'verde');
  await expect(ana.locator('#onCamPrevia .cam-estampa.cima .cam-frase')).toHaveText(escolhida);
  // a prévia com a pergunta em cima e o original embaixo
  await expect(ana.locator('.cam-previa-col .cam-pergunta')).toHaveText(`pergunta: ${pergunta}`);
  await expect(ana.locator('#onCamPreviaOriginal')).toHaveText(`inspirado em: ${original}`);
  await expect(ana.locator('#onCamPreviaOriginal img')).toHaveAttribute('src', /.+/);
  // o desenho na camiseta já sem o fundo branco (png com transparência)
  await expect(ana.locator('#onCamPrevia .cam-arte img')).toHaveAttribute('src', /^data:image\/png/);
  await fotos(ana, 'previa');
  await ana.locator('#onCamMistura').click();
  await expect(ana.locator('#onCamMisturaConta')).toHaveText('Resta 1 de 2');
  await ana.locator('#onCamEstampar').click();
  await expect(ana.locator('.cam-qual')).toHaveText('Camiseta 2 de 2');
  await expect(ana.locator('#onCamMinhas .cam')).toHaveCount(1);
  await expect(ana.locator('#onCamMinhas .cam').first()).toHaveAttribute('data-cor', 'verde');
  await expect(ana.locator('#onCamMinhas .cam-inspirado')).toHaveCount(1);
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

  // ---- desafio: 6 camisetas, 5 duelos; a que vence fica. Anônimo: sem créditos, mas com a pergunta e o original
  // a desafiante vence o 1º e o 5º; no meio, a que defende vence: a do 1º faz 4 vitórias seguidas
  const lados = [1, 0, 0, 0, 1] as const;
  for (const [i, lado] of lados.entries()) {
    for (const p of todos) {
      await expect(cam(p)).toHaveAttribute('data-passo', 'duelo');
      await expect(p.locator('#onCamEtapa')).toHaveText(`Duelo ${i + 1} de 5`);
      await expect(p.locator('#onCamDuelo .cam-arte img')).toHaveCount(2);
      await expect(p.locator('#onCamDuelo .cam-creditos')).toHaveCount(0);
      await expect(p.locator('#onCamDuelo .cam-pergunta')).toHaveCount(2);
      await expect(p.locator('#onCamDuelo .cam-inspirado')).toHaveCount(2);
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
    await confereCreditos(await p.locator('#onCamDesafio .cam-creditos').textContent());
    await expect(p.locator('#onCamDesafio .cam-inspirado')).toContainText('inspirado em:');
    await expect(p.locator('#onCamDesafio .cam-pts')).toHaveText('+2 pra quem montou, +1 pra quem desenhou, +1 pra quem respondeu, +1 pra quem perguntou');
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
    await expect(p.locator('#onCamDuelo .cam-inspirado')).toHaveCount(2);
  }
  await ana.locator('#onCamDuelo .cam-lado[data-lado="0"]').click();
  await beto.locator('#onCamDuelo .cam-lado[data-lado="1"]').click();
  await expect(ana.locator('#onCamVoto')).toContainText('Votaram 2 de 3.');
  await ana.locator('#onCamFechar').click();
  await expect(caio.locator('#onCamResultadoDuelo')).toContainText('venceu na roleta, depois de um empate', { timeout: 20_000 });
  await expect(ana.locator('#onCamProximo')).toHaveText('Ver a campeã', { timeout: 20_000 });
  await ana.locator('#onCamProximo').click();

  // ---- fim: a campeã com a pergunta, o original e os créditos, as campeãs da rodada, todas as camisetas e o placar
  for (const p of todos) {
    await expect(cam(p)).toHaveAttribute('data-passo', 'fim');
    await expect(p.locator('#onCamRodada')).toHaveText('Fim de jogo');
    await expect(p.locator('#onCamCampea .cam-arte img')).toHaveCount(1);
    await expect(p.locator('#onCamCampea .cam-pergunta')).toHaveText(new RegExp(`^pergunta: (${todasPerguntas.map(q => q.replace(/\?/g, '\\?')).join('|')})$`));
    await expect(p.locator('#onCamCampeaOriginal')).toHaveText(/^inspirado em: .+/);
    expect(originais).toContain((await p.locator('#onCamCampeaOriginal b').textContent())!);
    await confereCreditos(await p.locator('#onCamCreditos').textContent(), 'Desenho');
    await expect(p.locator('#onCamCampeasRodadas .cam-item')).toHaveCount(2);
    await expect(p.locator('#onCamTodas summary')).toHaveText('Todas as camisetas (6)');
  }
  // pontos: 5 duelos (2 + 1 + 1 cada), 2 campeãs da rodada (2 + 1 + 1, e 1 pra quem perguntou), 1 duelo da final e a
  // campeã da final (4 + 2 + 2, e 1 pra quem perguntou)
  const pontos = await caio.locator('#onCamPlacar li').evaluateAll(ls => ls.map(l => Number(l.getAttribute('data-pontos'))));
  expect(pontos.reduce((a, b) => a + b, 0)).toBe(5 * 4 + 2 * 5 + 4 + 9);
  await expect(caio.locator('#onCamFinal h3')).toContainText(/venceu com|Empate entre/);
  await fotos(caio, 'fim');
});
