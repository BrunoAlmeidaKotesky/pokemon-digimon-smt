// Telefone sem fio online (transporte local), com 3 jogadores: cada um começa uma corrente desenhando um personagem
// sorteado; o desenho vai pro próximo, que escreve o que acha que é; o seguinte desenha o texto. No fim, o host mostra
// cada corrente passo a passo. A corrente c, na etapa k, é de jogadores[(c + k) % 3] (Ana, Beto, Caio).
import { test, expect, type Page } from '@playwright/test';
import { abrir, rabiscar, sala } from './online-quadro';

const Q = '#onTelQuadro';
const tel = (p: Page) => p.locator('#onTel');

test('Telefone sem fio com 3 jogadores: desenho, texto e desenho, e a apresentação de cada corrente até o fim', async ({ context }) => {
  test.setTimeout(180_000);
  const todos = await sala(context, ['Ana', 'Beto', 'Caio'], 'telefone');
  const [ana, beto, caio] = todos as [Page, Page, Page];
  await ana.locator('#onDesRodadasMenos').click(); // 2 -> 1 rodada (um Telefone)
  await ana.locator('#onDesTempo button[data-n="0"]').click();
  // com o Desenho sem limite, o tempo de escrever também fica sem limite (e travado)
  await expect(ana.locator('#onTelTempoTextoNota')).toHaveText('Sem limite, como o tempo de desenhar.');
  await expect(ana.locator('#onTelTempoTexto button[data-n="0"]')).toHaveAttribute('aria-checked', 'true');
  await expect(caio.locator('#onStartBar .resumo b')).toHaveText('Desenho · Telefone sem fio · Pokémon + Digimon · 1 rodada · sem limite de tempo');
  await expect(caio.locator('#onTelTempoTexto button[data-n="0"]')).toBeDisabled();
  await ana.locator('#onStart').click();

  // ---- etapa 1 (desenho): cada um vê o seu personagem (nome e imagem), um diferente pra cada corrente
  const alvos: string[] = [];
  for (const p of todos) {
    await expect(tel(p)).toHaveAttribute('data-etapa', '0');
    await expect(p.locator('#onTelEtapa')).toHaveText('Etapa 1 de 3 · desenhe');
    // o personagem fica do lado do quadro; o clique amplia
    await expect(p.locator('#onTelRef')).toBeVisible();
    await expect(p.locator('#onTelBase')).toContainText('Desenhe:');
    alvos.push((await p.locator('#onTelBase b').textContent())!.trim());
  }
  expect(new Set(alvos).size).toBe(3);
  await ana.locator('#onTelRef').click();
  await expect(ana.locator('#refAmpliada')).toContainText(alvos[0]!);
  await ana.keyboard.press('Escape');
  await expect(ana.locator('#refAmpliada')).toHaveCount(0);
  for (const [i, p] of todos.entries()) {
    await rabiscar(p, Q, { cx: 0.4 + 0.1 * i, r: 0.15 + 0.05 * i });
    await p.locator('#onTelEnviar').click();
    if (i < 2) await expect(caio.locator('#onTelStatus')).toHaveText(`Mandaram ${i + 1} de 3.`);
  }

  // ---- etapa 2 (texto): cada um vê o desenho de quem estava antes na corrente (a imagem chega) e escreve
  const textos = { Ana: 'um sapo de cartola', Beto: 'uma nuvem brava', Caio: 'um dragão de meia' };
  for (const p of todos) {
    await expect(tel(p)).toHaveAttribute('data-etapa', '1');
    await expect(p.locator('#onTelEtapa')).toHaveText('Etapa 2 de 3 · escreva o que é');
    await expect(p.locator('#onTelBase img')).toHaveAttribute('src', /^data:image\//);
    await expect(p.locator('#onTelBase')).toContainText('O que é isso? Escreva embaixo.');
    await expect(p.locator(Q)).toHaveCount(0);
  }
  // cada um recebe um desenho diferente (o de quem estava antes na corrente)
  const srcs = await Promise.all(todos.map(p => p.locator('#onTelBase img').getAttribute('src')));
  expect(new Set(srcs).size).toBe(3);
  // os nomes das franquias aparecem como sugestão; a escolhida vai pro campo, sem mandar
  await beto.locator('#onTelTexto').fill(alvos[0]!.slice(0, 3));
  await expect(beto.locator('#onTelTextoLista li[role=option]').first()).toBeVisible();
  const primeira = await beto.locator('#onTelTextoLista li[role=option]').first().getAttribute('data-nome');
  await beto.locator('#onTelTexto').press('Enter');
  await expect(beto.locator('#onTelTextoLista')).toHaveCount(0);
  await expect(beto.locator('#onTelTexto')).toHaveValue(primeira!);
  await expect(beto.locator('#onTelEnviado')).toHaveCount(0);
  // Ana manda e troca: o texto que vale aparece, e o botão diz se já foi
  await ana.locator('#onTelTexto').fill('um sapo de chapéu');
  await ana.locator('#onTelTexto').press('Enter');
  await expect(ana.locator('#onTelEnviado')).toContainText('Valendo: “um sapo de chapéu”');
  await expect(ana.locator('#onTelEnviar')).toHaveText('✓ Enviado');
  await ana.locator('#onTelTexto').fill(textos.Ana);
  await expect(ana.locator('#onTelEnviar')).toHaveText('Trocar');
  await ana.locator('#onTelEnviar').click();
  await expect(ana.locator('#onTelEnviado')).toContainText(`Valendo: “${textos.Ana}”`);
  await expect(ana.locator('#onTelEnviar')).toHaveText('✓ Enviado');
  for (const [nome, p] of [['Beto', beto], ['Caio', caio]] as const) {
    await p.locator('#onTelTexto').fill(textos[nome]);
    await p.locator('#onTelTexto').press('Enter');
  }

  // ---- etapa 3 (desenho): cada um desenha o texto de quem estava antes na corrente
  for (const [p, de] of [[ana, 'Caio'], [beto, 'Ana'], [caio, 'Beto']] as const) {
    await expect(tel(p)).toHaveAttribute('data-etapa', '2');
    await expect(p.locator('#onTelBase')).toHaveText(`Desenhe isto: “${textos[de]}”`);
  }
  for (const p of todos) {
    await rabiscar(p, Q);
    await p.locator('#onTelEnviar').click();
  }

  // ---- apresentação: o host mostra passo a passo; os outros acompanham
  for (const p of todos) await expect(tel(p)).toHaveAttribute('data-passo', 'mostrar');
  await expect(beto.locator('#onTel')).toContainText('O host vai mostrando cada passo…');
  await expect(beto.locator('#onTelProximo')).toHaveCount(0);
  const ordem = ['Ana', 'Beto', 'Caio'];
  for (let c = 0; c < 3; c++) {
    for (let k = 0; k < 3; k++) {
      for (const p of [ana, caio]) {
        await expect(p.locator('#onTel .draft-round')).toHaveText(`Corrente ${c + 1} de 3`);
        await expect(p.locator('.vv-corrente')).toHaveCount(1);
        await expect(p.locator('.vv-corrente .vv-passos li')).toHaveCount(k + 1);
      }
      const autor = ordem[(c + k) % 3]!;
      const passo = caio.locator('.vv-corrente .vv-passos li').nth(k);
      if (k === 1) {
        await expect(passo).toHaveClass('texto');
        await expect(passo.locator('.vv-fala')).toHaveText(`“${textos[autor as keyof typeof textos]}”`);
        await expect(passo).toContainText(`texto de ${autor}`);
      } else {
        await expect(passo).toHaveClass('desenho');
        await expect(passo.locator('img')).toHaveAttribute('src', /^data:image\//);
        await expect(passo).toContainText(`desenho de ${autor}`);
      }
      const ultimo = c === 2 && k === 2;
      await expect(ana.locator('#onTelProximo')).toHaveText(k < 2 ? 'Mostrar o próximo' : ultimo ? 'Ver todas' : 'Próxima corrente');
      await ana.locator('#onTelProximo').click();
    }
  }

  // fim: todas as correntes, cada uma com os 3 passos
  for (const p of todos) {
    await expect(tel(p)).toHaveAttribute('data-passo', 'fim');
    await expect(p.locator('#onTel .draft-round')).toHaveText('As correntes');
    // dentro do Desenho: o host segue pro placar final
    await expect(p.locator('#onTelProxima, #onTel .mute').filter({ hasText: /placar final|Esperando o host/ })).toHaveCount(1);
    await expect(p.locator('.vv-corrente')).toHaveCount(3);
    for (let c = 0; c < 3; c++) {
      const corrente = p.locator(`.vv-corrente[data-corrente="${c}"]`);
      await expect(corrente.locator('.vv-inicio')).toContainText(`Corrente de ${ordem[c]}: começou com ${alvos[c]}`);
      await expect(corrente.locator('.vv-passos li')).toHaveCount(3);
      await expect(corrente.locator('.vv-passos li.desenho img')).toHaveCount(2);
      // o primeiro desenho da corrente é o que o seguinte (jogador c + 1) recebeu pra escrever na etapa 2
      expect(await corrente.locator('.vv-passos li.desenho img').first().getAttribute('src') === srcs[(c + 1) % 3]).toBe(true);
    }
  }
  await expect(ana.locator('#onTelProximo')).toHaveCount(0);
});

test('Telefone com tempo: na folga depois do prazo o relógio fica em 0 s e o quadro travado; o texto em edição vai no fim do tempo', async ({ context }) => {
  test.setTimeout(180_000);
  const todos = await sala(context, ['Ana', 'Beto', 'Caio'], 'telefone');
  const [ana, beto, caio] = todos as [Page, Page, Page];
  await ana.locator('#onDesRodadasMenos').click();
  await ana.locator('#onDesTempo button[data-n="45"]').click();
  await ana.locator('#onStart').click();
  for (const p of todos) await expect(tel(p)).toHaveAttribute('data-etapa', '0');
  await rabiscar(ana, Q);
  await ana.locator('#onTelEnviar').click();
  // Beto só escreve um texto no quadro, sem sair da edição; Caio não faz nada (segura a etapa até o tempo acabar)
  await beto.bringToFront();
  await expect(beto.locator(`${Q}[data-pronto]`)).toHaveCount(1, { timeout: 15000 });
  await beto.locator(`${Q} button[aria-label="Texto"]`).click();
  const b = (await beto.locator(`${Q} .qd-folha`).boundingBox())!;
  await beto.mouse.click(b.x + b.width * 0.3, b.y + b.height * 0.3);
  await beto.keyboard.type('Pikachu');

  // o tempo acaba: 0 s e o quadro travado
  await expect(caio.locator('#onTelTempoResta')).toHaveText('0 s', { timeout: 60_000 });
  await expect(caio.locator(Q)).toHaveAttribute('data-travado', 'true');
  // na folga pros envios do último segundo, o host manda a visão de novo (uma mensagem no chat): nada destrava
  await ana.locator('#onDesChatCampo').fill('oi');
  await ana.locator('#onDesChatCampo').press('Enter');
  await expect(caio.locator('#onDesChat .des-msgs li').last()).toContainText('oi');
  await expect(tel(caio)).toHaveAttribute('data-etapa', '0');
  for (const p of [caio, beto]) {
    await expect(p.locator('#onTelTempoResta')).toHaveText('0 s');
    await expect(p.locator(Q)).toHaveAttribute('data-travado', 'true');
    await expect(p.locator('#onTelEnviar')).toBeDisabled();
  }

  // a etapa fecha: o desenho do Beto (só o texto, que foi sozinho no fim do tempo) chegou pro Caio descrever
  for (const p of todos) await expect(tel(p)).toHaveAttribute('data-etapa', '1', { timeout: 10_000 });
  await expect(caio.locator('#onTelBase img')).toHaveAttribute('src', /^data:image\//);
  await expect(ana.locator('#onTelBase')).toContainText('Quem estava antes não desenhou nada');
});

test('Telefone: espaço repetido e texto invisível, quem entra depois vê a etapa certa e o "Mandaram" só conta quem está no ar', async ({ context }) => {
  test.setTimeout(180_000);
  const todos = await sala(context, ['Ana', 'Beto', 'Caio'], 'telefone');
  const [ana, beto, caio] = todos as [Page, Page, Page];
  const code = (await ana.locator('#onRoomCode').textContent())!;
  await ana.locator('#onDesRodadasMenos').click();
  await ana.locator('#onDesTempo button[data-n="0"]').click();
  await ana.locator('#onStart').click();
  for (const p of todos) await expect(tel(p)).toHaveAttribute('data-etapa', '0');
  for (const p of todos) {
    await rabiscar(p, Q);
    await p.locator('#onTelEnviar').click();
  }
  for (const p of todos) await expect(tel(p)).toHaveAttribute('data-etapa', '1');

  // Dani entra na etapa de texto: assiste, e o rótulo é o da etapa (escrever), não "desenhe"
  const dani = await abrir(context, 4, code);
  await dani.locator('#onName').fill('Dani');
  await dani.locator('#onJoin').click();
  await expect(tel(dani)).toHaveAttribute('data-etapa', '1');
  await expect.soft(dani.locator('#onTelEtapa')).toHaveText('Etapa 2 de 3 · escreva o que é');
  await expect.soft(dani.locator('#onTel .note')).toContainText('Você entrou depois de começar');
  await expect.soft(ana.locator('#onTelStatus')).toHaveText('Mandaram 0 de 3.'); // quem entrou depois não faz a etapa

  // espaço repetido: o host guarda "um sapo", e o campo com "um  sapo" já é o que vale (nada de "Trocar" preso)
  await ana.locator('#onTelTexto').fill('um  sapo');
  await ana.locator('#onTelTexto').press('Escape'); // fecha as sugestões
  await ana.locator('#onTelTexto').press('Enter');
  await expect.soft(ana.locator('#onTelEnviado')).toHaveText('✓ Valendo: “um sapo”');
  await expect.soft(ana.locator('#onTelEnviar')).toHaveText('✓ Enviado');
  await expect.soft(ana.locator('#onTelEnviar')).toBeDisabled();

  // só caracteres invisíveis (largura zero, Braille vazio, preenchimento do hangul): não dá pra mandar
  await beto.locator('#onTelTexto').fill('\u200B\u2800\u3164');
  await expect.soft(beto.locator('#onTelEnviar')).toBeDisabled();
  await beto.locator('#onTelTexto').press('Enter');
  await expect.soft(ana.locator('#onTelStatus')).toHaveText('Mandaram 1 de 3.');
  await expect.soft(beto.locator('#onTelEnviado')).toHaveCount(0);

  // Caio cai: o "Mandaram" conta só quem faz a etapa e está no ar
  await caio.close();
  await expect.soft(ana.locator('#onTelStatus')).toHaveText('Mandaram 1 de 2.', { timeout: 15_000 });
  await beto.locator('#onTelTexto').fill('uma nuvem brava');
  await beto.locator('#onTelTexto').press('Escape');
  await beto.locator('#onTelTexto').press('Enter');
  // os dois no ar mandaram: a etapa fecha; na de desenho, quem entrou depois lê "desenhe"
  for (const p of [ana, beto, dani]) await expect(tel(p)).toHaveAttribute('data-etapa', '2');
  await expect.soft(dani.locator('#onTelEtapa')).toHaveText('Etapa 3 de 3 · desenhe');
  await expect.soft(ana.locator('#onTelStatus')).toHaveText('Mandaram 0 de 2.');
});
