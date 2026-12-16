// Quadro no dedo (toques de verdade pelo CDP, Input.dispatchTouchEvent): a pinça dá zoom com o pincel e também com a
// ferramenta Mão, em que o primeiro dedo já começa a arrastar a vista (o segundo dedo troca o arraste pela pinça).
import { test, expect, type Page } from '@playwright/test';
import { sala } from './online-quadro';

const Q = '#onTelQuadro';
const zoom = async (p: Page) => parseInt((await p.locator(`${Q} .qd-zoom`).textContent()) ?? '', 10);

/** Pinça no meio da folha: um dedo, depois o segundo, e os dois se afastam (abrir) ou se aproximam (fechar). */
async function pinca(p: Page, abrir: boolean): Promise<void> {
  await p.locator(`${Q} .qd-folha`).evaluate(el => el.scrollIntoView({ block: 'center' }));
  const cdp = await p.context().newCDPSession(p);
  const b = (await p.locator(`${Q} .qd-folha`).boundingBox())!;
  const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
  const d0 = abrir ? 30 : 120, d1 = abrir ? 120 : 30;
  const pts = (d: number) => [{ x: cx - d, y: cy, id: 1 }, { x: cx + d, y: cy, id: 2 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pts(d0)[0]!] });
  await p.waitForTimeout(60);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(d0) });
  for (let i = 1; i <= 10; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(d0 + ((d1 - d0) * i) / 10) });
    await p.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await p.waitForTimeout(150);
  await cdp.detach();
}

test.describe('no dedo', () => {
  test.use({ hasTouch: true, viewport: { width: 420, height: 900 } });

  test('a pinça dá zoom com o pincel e com a Mão (com e sem a folha ampliada)', async ({ context }) => {
    test.setTimeout(90_000);
    const [ana] = await sala(context, ['Ana', 'Beto'], 'telefone') as [Page, Page];
    await ana.locator('#onDesRodadasMenos').click();
    await ana.locator('#onDesTempo button[data-n="0"]').click();
    await ana.locator('#onStart').click();
    await expect(ana.locator('#onTel')).toHaveAttribute('data-etapa', '0');
    await ana.bringToFront();
    await expect(ana.locator(`${Q}[data-pronto]`)).toHaveCount(1, { timeout: 15000 });
    expect(await zoom(ana)).toBe(100);

    // pincel: a pinça já funcionava (abre 4×, fecha 4×)
    await pinca(ana, true);
    expect(await zoom(ana)).toBe(400);
    await pinca(ana, false);
    expect(await zoom(ana)).toBe(100);

    // Mão: o primeiro dedo começa a arrastar a vista; com o segundo, vira pinça
    await ana.locator(`${Q} button[aria-label="Mover a vista"]`).click();
    await expect(ana.locator(`${Q} button[aria-label="Mover a vista"]`)).toHaveAttribute('aria-pressed', 'true');
    await pinca(ana, true);
    expect(await zoom(ana)).toBe(400);
    // ampliada pelo botão, a pinça fecha
    await ana.locator(`${Q} .qd-zoom`).click(); // ajustar (100%)
    await ana.locator(`${Q} button[aria-label="Aproximar"]`).click();
    await ana.locator(`${Q} button[aria-label="Aproximar"]`).click();
    expect(await zoom(ana)).toBe(156);
    await pinca(ana, false);
    expect(await zoom(ana)).toBe(39);
    // o arraste que virou pinça acabou junto
    await expect(ana.locator(`${Q} .qd-tela`)).not.toHaveAttribute('data-arrastando');
  });
});
