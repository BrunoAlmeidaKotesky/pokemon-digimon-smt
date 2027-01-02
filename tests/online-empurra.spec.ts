// Empurra-empurra com 2 participantes (transporte local): configurar, escolher, a rodada rodando no host, os comandos do
// outro aparelho, encerrar, trocar de personagem, cair da sala e voltar, entrar no meio e o placar.
import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { mockApis, seedRandom } from './helpers';

test.use({ reducedMotion: 'reduce' });

async function abrir(ctx: BrowserContext, n: number, sala?: string) {
  const p = await ctx.newPage();
  await p.goto(`./?transporte=local&jogador=${n}${sala ? '&sala=' + sala : ''}`);
  await expect(p.locator('#status')).not.toContainText('carregando', { timeout: 15000 });
  return p;
}
/** Sem WebGL: a cena 3D sem placa de vídeo come o processador inteiro, e aqui o que se testa é a sala. */
const semCena = (ctx: BrowserContext) => ctx.addInitScript(() => {
  const g = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, t: string, o?: unknown) => RenderingContext | null;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, t: string, o?: unknown) {
    return t.startsWith('webgl') ? null : g.call(this, t, o);
  } as typeof HTMLCanvasElement.prototype.getContext;
});
async function entrar(ctx: BrowserContext, n: number, nome: string, codigo: string) {
  const p = await abrir(ctx, n, codigo);
  await p.locator('#onName').fill(nome);
  await p.locator('#onJoin').click();
  await expect(p.locator('#onPlayers')).toContainText(nome);
  return p;
}
/** Host "Ana" cria a sala no Empurra-empurra (2 rodadas) e "Beto" entra pelo link. */
async function salaEmpurra(ctx: BrowserContext): Promise<[Page, Page, string]> {
  await mockApis(ctx);
  await semCena(ctx);
  await seedRandom(ctx, 7);
  const ana = await abrir(ctx, 1);
  await ana.locator('nav button', { hasText: 'Online' }).click();
  await ana.locator('#onName').fill('Ana');
  await ana.locator('#onCreate').click();
  await expect(ana.locator('#onRoomCode')).toHaveText(/^[A-Z]{4}$/);
  const codigo = (await ana.locator('#onRoomCode').textContent())!;
  const beto = await entrar(ctx, 2, 'Beto', codigo);
  await ana.locator('#onLobby [data-modo="empurra"]').click();
  await ana.locator('#onEmpRodadas').fill('2');
  return [ana, beto, codigo];
}
const carta = (p: Page, i: number) => p.locator('#onEmpGrade [data-nome]').nth(i);

test('do começo ao fim: configurar, escolher, encerrar, trocar de personagem e o placar', async ({ context }) => {
  test.setTimeout(120_000);
  const [ana, beto] = await salaEmpurra(context);
  const todos = [ana, beto];
  await ana.locator('#onEmpTamanho [data-n="grande"]').click();
  await ana.locator('#onEmpRitmo [data-n="calmo"]').click();
  await ana.locator('#onEmpCpus').fill('2');
  await ana.locator('#onEmpNivel [data-n="calmo"]').click();
  await expect(beto.locator('#onStartBar .resumo b')).toHaveText('Empurra-empurra · 2 rodadas · arena grande · 2 do computador · Pokémon, Digimon');
  await expect(beto.locator('#onEmpCpus')).toBeDisabled();
  await ana.locator('#onStart').click();
  for (const p of todos) await expect(p.locator('#onEmpJanela')).toBeVisible();
  await carta(ana, 2).click();
  const daAna = (await carta(ana, 2).getAttribute('data-nome'))!;
  await ana.locator('#onEmpPronto').click();
  await expect(beto.locator('#onPlayers [data-nome="Ana"]')).toContainText('✓ pronto');
  // o Beto não escolhe: o host começa e ele joga com um sorteado
  await ana.locator('#onEmpSeguir').click();
  for (const p of todos) {
    await expect(p.locator('#onEmp')).toHaveAttribute('data-passo', 'jogar');
    await expect(p.locator('#onEmpJanela')).toHaveCount(0);
    await expect(p.locator('.bol-palco')).toHaveCount(1);
    await expect(p.locator('#onEmpDePe')).toHaveText('4 de 4 de pé');
    await expect(p.locator('#onPlayers [data-nome="Beto"]')).toContainText('de pé');
  }
  await expect(beto.locator('#onEmpEncerrar')).toHaveCount(0);
  await ana.locator('#onEmpEncerrar').click();
  for (const p of todos) {
    await expect(p.locator('#onEmpOrdem li')).toHaveCount(4);
    await expect(p.locator('#onEmpOrdem [data-nome="Ana"]')).toContainText(daAna);
    await expect(p.locator('#onEmpEmpate')).toBeVisible();
    await expect(p.locator('#onEmpPodio li')).toHaveCount(3);
  }
  await beto.locator('#onEmpTrocar').click();
  const novo = (await carta(beto, 4).getAttribute('data-nome'))!;
  await carta(beto, 4).click();
  await expect(beto.locator('#onEmpMarcados')).toContainText(novo);
  await beto.locator('#onEmpPronto').click();
  await expect(beto.locator('#onEmpProxima')).toContainText(`Você joga a próxima com ${novo}`);
  await ana.locator('#onEmpSeguir').click();
  for (const p of todos) await expect(p.locator('#onEmp')).toHaveAttribute('data-rodada', '2');
  await ana.locator('#onEmpEncerrar').click();
  await expect(ana.locator('#onEmpOrdem [data-nome="Beto"]')).toContainText(novo);
  await expect(beto.locator('#onEmpProxima')).toHaveCount(0);
  await ana.locator('#onEmpSeguir').click();
  for (const p of todos) {
    await expect(p.locator('#onBolVencedor')).toBeVisible();
    await expect(p.locator('#onEmpFim .bol-palpites li')).toHaveCount(2);
  }
  await ana.locator('#onLobbyBtn').click();
  for (const p of todos) await expect(p.locator('#onLobby [data-modo="empurra"]')).toHaveClass(/on/);
});

test('a rodada acaba sozinha; quem entra no meio assiste e quem cai volta', async ({ context }) => {
  test.setTimeout(150_000);
  const [ana, beto, codigo] = await salaEmpurra(context);
  await ana.locator('#onEmpTamanho [data-n="pequena"]').click();
  await ana.locator('#onEmpRitmo [data-n="rapido"]').click();
  await ana.locator('#onEmpCpus').fill('3');
  await ana.locator('#onStart').click();
  await carta(ana, 0).click();
  await ana.locator('#onEmpPronto').click();
  await ana.locator('#onEmpSeguir').click();
  await expect(beto.locator('#onEmpDePe')).toBeVisible();
  const caio = await entrar(context, 3, 'Caio', codigo);
  await expect(caio.locator('#onEmpPlateia')).toHaveText('Você entrou no meio: joga a próxima.');
  await expect(ana.locator('#onPlayers [data-nome="Caio"]')).toContainText('assistindo');
  // recarregar no meio: a bolinha continua lá, e o Beto volta pra rodada
  await beto.reload();
  await expect(beto.locator('#onEmpDePe, #onEmpResultado')).toBeVisible({ timeout: 20_000 });
  // ninguém mexe: todos caem (empurrados ou com o chão) e o resultado abre sem ninguém clicar
  for (const p of [ana, caio]) await expect(p.locator('#onEmpOrdem li')).toHaveCount(5, { timeout: 90_000 });
  await ana.locator('#onEmpSeguir').click();
  await expect(caio.locator('#onEmpDePe')).toHaveText(/de 6 de pé$/);
  await expect(caio.locator('#onEmpPlateia')).toHaveCount(0);
});
