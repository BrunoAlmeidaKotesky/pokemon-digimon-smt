// Ferramenta Texto do quadro (editor em src/components/desenho), no Telefone sem fio e no Desenho:
// - digitar não tira a folha do lugar (o campo escondido do Fabric fica no cursor do texto, dentro da folha, e nada
//   rola o quadro), no computador e no celular;
// - o texto ainda em edição já conta pra ligar o "Enviar", e mandar com ele em edição fica "✓ Enviado" (não volta pra
//   "Mandar a versão nova" na hora).
import { test, expect, type Page } from '@playwright/test';
import { sala, tracar } from './online-quadro';

const TEL = '#onTelQuadro';

/** Começa um Telefone sem limite de tempo com Ana (host) e Beto; devolve as duas páginas. */
async function telefone(context: Parameters<typeof sala>[0]): Promise<[Page, Page]> {
  const [ana, beto] = await sala(context, ['Ana', 'Beto'], 'telefone') as [Page, Page];
  await ana.locator('#onDesRodadasMenos').click();
  await ana.locator('#onDesTempo button[data-n="0"]').click();
  await ana.locator('#onStart').click();
  for (const p of [ana, beto]) await expect(p.locator('#onTel')).toHaveAttribute('data-etapa', '0');
  return [ana, beto];
}

/** Com a ferramenta Texto, clica num ponto da folha (frações dela) e digita. */
async function escrever(p: Page, quadro: string, texto: string, [fx, fy] = [0.3, 0.3]): Promise<void> {
  await p.bringToFront();
  await expect(p.locator(`${quadro}[data-pronto]`)).toHaveCount(1, { timeout: 15000 });
  await p.locator(`${quadro} button[aria-label="Texto"]`).click();
  const b = (await p.locator(`${quadro} .qd-folha`).boundingBox())!;
  await p.mouse.click(b.x + b.width * fx, b.y + b.height * fy);
  await expect(p.locator(`${quadro} textarea`)).toBeFocused();
  await p.keyboard.type(texto);
}

/** Onde estão a folha, o canvas e o campo escondido do texto, e quanto a página e o quadro estão rolados. */
const medir = (p: Page, quadro: string) => p.evaluate((sel) => {
  const tela = document.querySelector<HTMLElement>(`${sel} .qd-tela`)!;
  const folhaEl = document.querySelector<HTMLElement>(`${sel} .qd-folha`)!;
  const folha = folhaEl.getBoundingClientRect();
  const canvas = document.querySelector<HTMLElement>(`${sel} .upper-canvas`)!.getBoundingClientRect();
  const ta = document.querySelector<HTMLTextAreaElement>(`${sel} textarea`);
  return {
    pagina: Math.round(window.scrollY),
    rolagem: [tela.scrollLeft, tela.scrollTop, folhaEl.scrollLeft, folhaEl.scrollTop],
    folha: [Math.round(folha.left), Math.round(folha.top)],
    canvasNaFolha: [Math.round(canvas.left - folha.left), Math.round(canvas.top - folha.top)],
    lado: Math.round(folha.width),
    campo: ta ? [parseFloat(ta.style.left), parseFloat(ta.style.top)] : null,
  };
}, quadro);

for (const [nome, vp] of [['computador', { width: 1280, height: 900 }], ['celular', { width: 390, height: 844 }]] as const) {
  test(`digitar um texto no quadro não tira a folha do lugar (${nome})`, async ({ context }) => {
    test.setTimeout(90_000);
    const [ana] = await telefone(context);
    await ana.setViewportSize(vp);
    await ana.bringToFront();
    await expect(ana.locator(`${TEL}[data-pronto]`)).toHaveCount(1, { timeout: 15000 });
    await ana.locator(`${TEL} .qd-folha`).evaluate(el => el.scrollIntoView({ block: 'center' }));
    const antes = await medir(ana, TEL);
    expect(antes.rolagem).toEqual([0, 0, 0, 0]);
    expect(antes.canvasNaFolha).toEqual([0, 0]);

    await escrever(ana, TEL, 'Oi', [0.5, 0.6]);
    const digitando = await medir(ana, TEL);
    await ana.keyboard.type(' tudo bem?');
    const depois = await medir(ana, TEL);
    for (const m of [digitando, depois]) {
      // nada rolou: nem o quadro, nem a página; a folha e o canvas estão onde estavam
      expect(m.rolagem).toEqual([0, 0, 0, 0]);
      expect(m.canvasNaFolha).toEqual([0, 0]);
      expect(m.pagina).toBe(antes.pagina);
      expect(m.folha).toEqual(antes.folha);
      // o campo escondido fica dentro da folha (perto do cursor do texto), não na posição dela na página
      const [x, y] = m.campo!;
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(m.lado);
      expect(y).toBeLessThanOrEqual(m.lado);
    }
    expect(depois.campo![0]).toBeGreaterThan(digitando.campo![0]); // acompanha o cursor
    await ana.keyboard.press('Escape');
    expect((await medir(ana, TEL)).rolagem).toEqual([0, 0, 0, 0]);
  });
}

test('Telefone: mandar com um texto em edição fica "✓ Enviado", e o texto em edição sozinho já liga o "Enviar"', async ({ context }) => {
  test.setTimeout(90_000);
  const [ana, beto] = await telefone(context);
  await expect(ana.locator('#onTelEnviar')).toBeDisabled();
  // um traço e um texto ainda em edição: o Enviar manda os dois e fica "✓ Enviado" (não pede a versão nova na hora)
  await tracar(ana, TEL, [0.2, 0.8], [0.6, 0.8]);
  await escrever(ana, TEL, 'Pikachu');
  await ana.locator('#onTelEnviar').click();
  await expect(ana.locator('#onTelEnviar')).toHaveText('✓ Enviado');
  await expect(ana.locator('#onTelEnviar')).toBeDisabled();
  await expect(ana.locator('#onTelEnviado')).toContainText('dá pra mexer e mandar de novo');
  await expect(beto.locator('#onTelStatus')).toHaveText('Mandaram 1 de 2.');
  // mexer no texto de novo (o clique em cima dele volta a editar): aí sim pede a versão nova
  await escrever(ana, TEL, 'Raichu', [0.31, 0.31]);
  await expect(ana.locator('#onTelEnviar')).toHaveText('Mandar a versão nova');
  await expect(ana.locator('#onTelEnviar')).toBeEnabled();

  // limpa tudo: sem nada, não dá pra mandar; um texto ainda em edição (sem sair dele) já liga o Enviar
  await ana.locator(`${TEL} button[aria-label="Limpar tudo"]`).click();
  await ana.locator(`${TEL} button[aria-label="Confirmar: apagar o desenho todo"]`).click();
  await expect(ana.locator('#onTelEnviar')).toBeDisabled();
  await escrever(ana, TEL, 'Mew', [0.6, 0.4]);
  await expect(ana.locator(`${TEL} textarea`)).toBeFocused();
  await expect(ana.locator('#onTelEnviar')).toBeEnabled();
  // apagou as letras (ainda editando): volta a não dar
  for (let i = 0; i < 3; i++) await ana.keyboard.press('Backspace');
  await expect(ana.locator('#onTelEnviar')).toBeDisabled();
});

test('Desenho (Tema): mandar com um texto em edição fica "✓ Enviado"', async ({ context }) => {
  test.setTimeout(90_000);
  const Q = '#onDesQuadro';
  const [ana, beto] = await sala(context, ['Ana', 'Beto'], 'desenho') as [Page, Page];
  await ana.locator('#onDesRodadasMenos').click();
  await ana.locator('#onDesTempo button[data-n="0"]').click();
  await ana.locator('#onStart').click();
  for (const p of [ana, beto]) await expect(p.locator('#onDes')).toHaveAttribute('data-passo', 'desenhar');
  await expect(ana.locator('#onDesEnviar')).toBeDisabled();
  await escrever(ana, Q, 'Pikachu');
  await expect(ana.locator('#onDesEnviar')).toBeEnabled();
  await ana.locator('#onDesEnviar').click();
  await expect(ana.locator('#onDesEnviar')).toHaveText('✓ Enviado');
  await expect(ana.locator('#onDesEnviado')).toContainText('dá pra mexer e mandar de novo');
  await expect(beto.locator('#onDesStatus')).toContainText('Mandaram 1 de 2');
});
