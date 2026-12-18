// Ajudantes dos testes dos modos online de desenho (Desenho, Ao vivo, Telefone sem fio, Monstro em partes e Camiseta): a sala
// com várias abas no transporte local, rabiscos no quadro (arrastando o mouse sobre a folha) e a tinta contada no
// canvas de baixo do Fabric, onde fica o desenho em si.
import { expect, type BrowserContext, type Page } from '@playwright/test';
import { mockApis } from './helpers';

export async function abrir(ctx: BrowserContext, n: number, sala?: string): Promise<Page> {
  const p = await ctx.newPage();
  await p.goto(`./?transporte=local&jogador=${n}${sala ? '&sala=' + sala : ''}`);
  await expect(p.locator('#status')).not.toContainText('carregando', { timeout: 15000 });
  return p;
}

/**
 * Sala com os jogadores (o primeiro é o host), já no modo pedido. Ao vivo, Telefone e Monstro são tipos do Desenho:
 * entra pelo Desenho, marca o tipo e desmarca o Tema (o padrão). A Camiseta é um modo próprio.
 */
export async function sala(context: BrowserContext, nomes: string[], modo: 'desenho' | 'aovivo' | 'telefone' | 'partes' | 'camiseta'): Promise<Page[]> {
  await mockApis(context);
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
  if (modo === 'desenho' || modo === 'camiseta') await host.locator(`#onLobby [data-modo="${modo}"]`).click();
  else {
    await host.locator('#onLobby [data-modo="desenho"]').click();
    await host.locator(`#onDesTipos [data-tipo="${modo}"]`).click();
    await host.locator('#onDesTipos [data-tipo="tema"]').click();
    await expect(host.locator('#onDesTipos [aria-checked="true"]')).toHaveCount(1);
  }
  return ps;
}

/**
 * Traz a aba pra frente (em segundo plano, os quadros de animação ficam freados e cada movimento do mouse demora),
 * espera o editor do quadro carregar e devolve como achar um ponto da folha (em frações dela) na tela.
 */
async function folha(p: Page, quadro: string) {
  await p.bringToFront();
  await expect(p.locator(`${quadro}[data-pronto]`)).toHaveCount(1, { timeout: 15000 });
  const f = p.locator(`${quadro} .qd-folha`);
  await f.scrollIntoViewIfNeeded();
  const b = (await f.boundingBox())!;
  return { x: (k: number) => b.x + b.width * k, y: (k: number) => b.y + b.height * k };
}

/** Rabisca: um círculo torto e um traço atravessado, com centro e raio em frações da folha (o padrão é no meio). */
export async function rabiscar(p: Page, quadro: string, { cx = 0.5, cy = 0.5, r = 0.2 } = {}): Promise<void> {
  const { x, y } = await folha(p, quadro);
  await p.mouse.move(x(cx + r), y(cy));
  await p.mouse.down();
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    await p.mouse.move(x(cx + r * Math.cos(a)), y(cy + r * 0.9 * Math.sin(a)));
  }
  await p.mouse.up();
  await p.mouse.move(x(cx - r), y(cy + r * 0.3));
  await p.mouse.down();
  await p.mouse.move(x(cx + r), y(cy - r * 0.2), { steps: 12 });
  await p.mouse.up();
}

/** Um traço reto de `de` até `ate` (frações da folha). */
export async function tracar(p: Page, quadro: string, de: [number, number], ate: [number, number]): Promise<void> {
  const { x, y } = await folha(p, quadro);
  await p.mouse.move(x(de[0]), y(de[1]));
  await p.mouse.down();
  await p.mouse.move(x(ate[0]), y(ate[1]), { steps: 12 });
  await p.mouse.up();
}

/** Pedaço do canvas em frações: [x0, y0, x1, y1]. */
export type Regiao = [number, number, number, number];

/**
 * Pixels de tinta escura (o preto do pincel) no canvas de baixo do Fabric, que tem só a folha e o desenho (a borda, o
 * véu fora da área e as divisões vão num canvas por cima). -1 se o quadro ainda não existe. Traz a aba pra frente: em
 * segundo plano, o Fabric demora a redesenhar o que chegou.
 */
export async function tinta(p: Page, quadro: string, regiao: Regiao = [0, 0, 1, 1]): Promise<number> {
  await p.bringToFront();
  return p.evaluate(({ sel, r }) => {
    const c = document.querySelector<HTMLCanvasElement>(`${sel} canvas.lower-canvas`);
    const ctx = c?.getContext('2d');
    if (!c || !ctx || !c.width || !c.height) return -1;
    const l = Math.floor(c.width * r[0]), t = Math.floor(c.height * r[1]);
    const w = Math.max(1, Math.floor(c.width * r[2]) - l), h = Math.max(1, Math.floor(c.height * r[3]) - t);
    const d = ctx.getImageData(l, t, w, h).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3]! > 200 && d[i]! < 80 && d[i + 1]! < 80 && d[i + 2]! < 80) n++;
    return n;
  }, { sel: quadro, r: regiao });
}

/** Entra numa sala aberta (aba nova, a `n`-ésima do navegador) com o apelido. */
export async function entrar(ctx: BrowserContext, n: number, code: string, nome: string): Promise<Page> {
  const p = await abrir(ctx, n, code);
  await p.locator('#onName').fill(nome);
  await p.locator('#onJoin').click();
  return p;
}

/**
 * Muitos traços curtos (cada um vira uma operação 'add'), em grade dentro da região da folha (frações). Bom pra passar
 * dos limites de uma mensagem (MAX_OPS operações).
 */
export async function muitosTracos(p: Page, quadro: string, n: number, [x0, y0, x1, y1]: Regiao = [0.1, 0.1, 0.9, 0.9]): Promise<void> {
  const { x, y } = await folha(p, quadro);
  const cols = Math.ceil(Math.sqrt(n * (x1 - x0) / (y1 - y0))), linhas = Math.ceil(n / cols);
  const dx = (x1 - x0) / cols, dy = (y1 - y0) / linhas;
  for (let i = 0; i < n; i++) {
    const cx = x0 + dx * (i % cols) + dx * 0.2, cy = y0 + dy * Math.floor(i / cols) + dy * 0.2;
    await p.mouse.move(x(cx), y(cy));
    await p.mouse.down();
    await p.mouse.move(x(cx + dx * 0.6), y(cy + dy * 0.6), { steps: 3 });
    await p.mouse.up();
  }
}

/**
 * A rede da aba cai (`fora`) ou volta: as mensagens que ela manda (envelopes 'msg' do transporte local) somem; o
 * aperto de mão passa, então ela tenta reconectar e só consegue quando a rede volta.
 */
export async function semRede(p: Page, fora = true): Promise<void> {
  await p.evaluate(f => {
    const w = window as unknown as { __semRede?: boolean };
    if (w.__semRede === undefined) {
      const orig = BroadcastChannel.prototype.postMessage;
      BroadcastChannel.prototype.postMessage = function (this: BroadcastChannel, m: unknown) {
        if (w.__semRede && (m as { k?: string } | null)?.k === 'msg') return;
        return orig.call(this, m);
      };
    }
    w.__semRede = f;
  }, fora);
}
